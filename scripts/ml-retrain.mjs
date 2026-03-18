#!/usr/bin/env node
/**
 * ml-retrain.mjs
 *
 * Retrains ML models for the 4 ARC ML modules from the production database.
 * Skips modules that don't have enough training data (below minimum thresholds).
 *
 * Usage:
 *   node scripts/ml-retrain.mjs                    # retrain all modules
 *   node scripts/ml-retrain.mjs --module turnaround_prediction
 *   npm run ml:retrain
 *   npm run ml:retrain:turnaround
 *
 * Cold-start behavior: if a module has insufficient data, no weights are written.
 * The service continues to use rules-v1 as fallback.
 */

import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, '..');

const env = process.env.NODE_ENV || 'development';

if (env === 'production') {
  console.error('❌ FATAL: Cannot run ml:retrain directly in production — use the scheduler');
  process.exit(1);
}

// ─── Parse args ──────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const moduleIdx = args.indexOf('--module');
const targetModule = moduleIdx >= 0 ? args[moduleIdx + 1] : null;

const ALL_MODULES = ['defect_detection', 'preflight_risk', 'turnaround_prediction', 'recommendation_engine'];

const MIN_ROWS = {
  defect_detection: 100,
  preflight_risk: 200,
  turnaround_prediction: 100,
  recommendation_engine: 50,
};

if (targetModule && !ALL_MODULES.includes(targetModule)) {
  console.error(`❌ Unknown module: ${targetModule}`);
  console.error(`   Valid modules: ${ALL_MODULES.join(', ')}`);
  process.exit(1);
}

const modulesToRun = targetModule ? [targetModule] : ALL_MODULES;

// ─── DB setup ─────────────────────────────────────────────────────────────────

const dbPath = resolve(rootDir, 'db', 'arc.sqlite');
let db;
try {
  db = new Database(dbPath);
} catch (err) {
  console.error(`❌ Could not open database at ${dbPath}:`, err.message);
  process.exit(1);
}

// ─── Utility helpers ──────────────────────────────────────────────────────────

/** Fisher-Yates shuffle in place */
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** 80/20 train/test split */
function trainTestSplit(data) {
  const shuffled = shuffle([...data]);
  const splitAt = Math.floor(shuffled.length * 0.8);
  return { train: shuffled.slice(0, splitAt), test: shuffled.slice(splitAt) };
}

/** Save model weights to DB (deactivates old, inserts new) */
function saveWeights(module, version, weightsObj, trainingRows, metric, metricName) {
  const weightId = db.prepare('SELECT lower(hex(randomblob(16))) as id').get().id;

  const save = db.transaction(() => {
    db.prepare('UPDATE ml_model_weights SET is_active = 0 WHERE module = ? AND is_active = 1').run(module);
    db.prepare(
      `INSERT INTO ml_model_weights
         (weight_id, module, model_version, weights_json, training_rows,
          accuracy_metric, metric_name, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1)`
    ).run(weightId, module, version, JSON.stringify(weightsObj), trainingRows, metric, metricName);
  });

  save();
  return weightId;
}

// ─── Module trainers ──────────────────────────────────────────────────────────

/**
 * Defect Detection — Naive Bayes text classifier
 */
async function trainDefectDetection() {
  console.log('\n🔵 defect_detection: Extracting training data...');

  const rows = db.prepare(`
    SELECT dc.defect_category AS label, qr.defect_codes, qr.notes
    FROM defect_classifications dc
    JOIN print_qc_reports qr ON dc.qc_id = qr.qc_id
    WHERE dc.confidence >= 0.65
  `).all();

  console.log(`   Found ${rows.length} labeled rows (min: ${MIN_ROWS.defect_detection})`);

  if (rows.length < MIN_ROWS.defect_detection) {
    console.warn(`   ⚠️  Insufficient data — skipping (need ${MIN_ROWS.defect_detection - rows.length} more rows)`);
    return;
  }

  const { BayesClassifier } = await import('natural');
  const { train, test } = trainTestSplit(rows);

  const classifier = new BayesClassifier();

  for (const row of train) {
    const parts = [];
    if (row.defect_codes) {
      try { parts.push(...JSON.parse(row.defect_codes).map(c => c.toLowerCase())); } catch {}
    }
    if (row.notes) parts.push(row.notes.toLowerCase());
    if (parts.length > 0) {
      classifier.addDocument(parts.join(' '), row.label);
    }
  }

  classifier.train();

  // Evaluate on test set
  let correct = 0;
  for (const row of test) {
    const parts = [];
    if (row.defect_codes) {
      try { parts.push(...JSON.parse(row.defect_codes).map(c => c.toLowerCase())); } catch {}
    }
    if (row.notes) parts.push(row.notes.toLowerCase());
    if (parts.length > 0) {
      const predicted = classifier.classify(parts.join(' '));
      if (predicted === row.label) correct++;
    }
  }

  const f1Score = test.length > 0 ? correct / test.length : 0;
  const weightsObj = { classifier: classifier.toJSON() };

  saveWeights('defect_detection', 'ml-v1', weightsObj, train.length, f1Score, 'f1_score');
  console.log(`   ✓ Trained on ${train.length} rows | Accuracy: ${(f1Score * 100).toFixed(1)}% on ${test.length} test rows`);
}

/**
 * Preflight Risk — Random Forest Classifier
 */
async function trainPreflightRisk() {
  console.log('\n🔵 preflight_risk: Extracting training data...');

  const rows = db.prepare(`
    SELECT prs.risk_score, mf.file_size_bytes, va.quality_signals,
           sps.width_inches * sps.height_inches AS print_area,
           CASE WHEN qr.passed = 1 THEN 0 ELSE 1 END AS actual_failure
    FROM preflight_risk_scores prs
    JOIN print_orders po ON prs.order_id = po.order_id
    JOIN print_queue pq ON prs.queue_id = pq.queue_id
    LEFT JOIN print_qc_reports qr ON qr.queue_id = prs.queue_id
    LEFT JOIN master_asset_media mam ON mam.master_id = prs.master_id
    LEFT JOIN media_files mf ON mf.file_id = mam.file_id
    LEFT JOIN vision_analysis va ON va.master_id = prs.master_id
    LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
    WHERE qr.qc_id IS NOT NULL
  `).all();

  console.log(`   Found ${rows.length} labeled rows (min: ${MIN_ROWS.preflight_risk})`);

  if (rows.length < MIN_ROWS.preflight_risk) {
    console.warn(`   ⚠️  Insufficient data — skipping (need ${MIN_ROWS.preflight_risk - rows.length} more rows)`);
    return;
  }

  const { RandomForestClassifier } = await import('ml-random-forest');

  const buildFeatures = (row) => {
    const fileSizeKb = (row.file_size_bytes ?? 0) / 1024;
    const fileSizeNorm = Math.min(fileSizeKb / 50000, 1);
    let sharpness = 0.5, glareBinary = 0, dynamicRange = 0.5;
    if (row.quality_signals) {
      try {
        const q = JSON.parse(row.quality_signals);
        if (typeof q.sharpness === 'number') sharpness = Math.max(0, Math.min(1, q.sharpness));
        if (q.glare_detected) glareBinary = q.glare_severity === 'high' ? 1 : 0.5;
        if (typeof q.dynamic_range === 'number') dynamicRange = Math.max(0, Math.min(1, q.dynamic_range));
      } catch {}
    }
    const areaNorm = Math.min((row.print_area ?? 0) / 2000, 1);
    return [fileSizeNorm, sharpness, glareBinary, dynamicRange, areaNorm, 0, 0];
  };

  const { train, test } = trainTestSplit(rows);
  const trainX = train.map(buildFeatures);
  const trainY = train.map(r => r.actual_failure ?? 0);

  const clf = new RandomForestClassifier({ nEstimators: 50, maxDepth: 6, seed: 42 });
  clf.train(trainX, trainY);

  // Evaluate
  const testX = test.map(buildFeatures);
  const testY = test.map(r => r.actual_failure ?? 0);
  const predictions = clf.predict(testX);
  const correct = predictions.filter((p, i) => p === testY[i]).length;
  const accuracy = test.length > 0 ? correct / test.length : 0;

  const weightsObj = { model: clf.toJSON() };
  saveWeights('preflight_risk', 'ml-v1', weightsObj, train.length, accuracy, 'accuracy');
  console.log(`   ✓ Trained on ${train.length} rows | Accuracy: ${(accuracy * 100).toFixed(1)}% on ${test.length} test rows`);
}

/**
 * Turnaround Prediction — Random Forest Regressor
 */
async function trainTurnaroundPrediction() {
  console.log('\n🔵 turnaround_prediction: Extracting training data...');

  const PAPER_TYPES = ['fine_art_matte','fine_art_smooth','glossy','satin','canvas','metallic','baryta','other'];

  const rows = db.prepare(`
    SELECT tp.queue_id, po.paper_type, po.print_size,
           sps.width_inches * sps.height_inches AS print_area,
           tp.actual_hours
    FROM turnaround_predictions tp
    JOIN print_orders po ON tp.order_id = po.order_id
    LEFT JOIN standard_print_sizes sps ON sps.size_name = po.print_size
    WHERE tp.actual_hours IS NOT NULL
      AND tp.actual_hours > 0
      AND tp.actual_hours < 500
  `).all();

  console.log(`   Found ${rows.length} labeled rows (min: ${MIN_ROWS.turnaround_prediction})`);

  if (rows.length < MIN_ROWS.turnaround_prediction) {
    console.warn(`   ⚠️  Insufficient data — skipping (need ${MIN_ROWS.turnaround_prediction - rows.length} more rows)`);
    return;
  }

  const { RandomForestRegression } = await import('ml-random-forest');

  const buildFeatures = (row) => {
    const areaNorm = Math.min((row.print_area ?? 0) / 2000, 1);
    const pt = (row.paper_type ?? '').toLowerCase().replace(/[- ]/g, '_');
    const idx = PAPER_TYPES.indexOf(pt);
    const effectiveIdx = idx >= 0 ? idx : PAPER_TYPES.indexOf('other');
    const oneHot = PAPER_TYPES.map((_, i) => (i === effectiveIdx ? 1 : 0));
    return [0, areaNorm, 0, ...oneHot];
  };

  const { train, test } = trainTestSplit(rows);
  const trainX = train.map(buildFeatures);
  const trainY = train.map(r => r.actual_hours);

  const rfr = new RandomForestRegression({ nEstimators: 50, maxDepth: 8, seed: 42 });
  rfr.train(trainX, trainY);

  // Evaluate MAE
  const testX = test.map(buildFeatures);
  const testY = test.map(r => r.actual_hours);
  const preds = rfr.predict(testX);
  const mae = test.length > 0
    ? preds.reduce((sum, p, i) => sum + Math.abs(p - testY[i]), 0) / test.length
    : 0;

  const weightsObj = { model: rfr.toJSON() };
  saveWeights('turnaround_prediction', 'ml-v1', weightsObj, train.length, mae, 'mae_hours');
  console.log(`   ✓ Trained on ${train.length} rows | MAE: ${mae.toFixed(2)}h on ${test.length} test rows`);
}

/**
 * Recommendation Engine — Item-Item Cosine Similarity Matrix
 */
async function trainRecommendationEngine() {
  console.log('\n🔵 recommendation_engine: Extracting interaction matrix...');

  const rows = db.prepare(`
    SELECT person_id, master_id, SUM(weight) AS total_weight
    FROM user_interactions
    WHERE created_at > datetime('now', '-180 days')
    GROUP BY person_id, master_id
  `).all();

  console.log(`   Found ${rows.length} interaction triples (min: ${MIN_ROWS.recommendation_engine})`);

  if (rows.length < MIN_ROWS.recommendation_engine) {
    console.warn(`   ⚠️  Insufficient data — skipping (need ${MIN_ROWS.recommendation_engine - rows.length} more rows)`);
    return;
  }

  // Build user-item matrix
  const userItems = {};
  const allItems = new Set();

  for (const row of rows) {
    if (!userItems[row.person_id]) userItems[row.person_id] = {};
    userItems[row.person_id][row.master_id] = row.total_weight;
    allItems.add(row.master_id);
  }

  const itemList = [...allItems];

  // Compute item-item cosine similarity
  const similarity = {};

  for (let i = 0; i < itemList.length; i++) {
    const itemA = itemList[i];
    similarity[itemA] = {};

    for (let j = 0; j < itemList.length; j++) {
      if (i === j) continue;
      const itemB = itemList[j];

      // Find users who interacted with both items
      let dotProduct = 0, normA = 0, normB = 0;

      for (const user of Object.keys(userItems)) {
        const wA = userItems[user][itemA] ?? 0;
        const wB = userItems[user][itemB] ?? 0;
        dotProduct += wA * wB;
        normA += wA * wA;
        normB += wB * wB;
      }

      const denom = Math.sqrt(normA) * Math.sqrt(normB);
      const sim = denom > 0 ? dotProduct / denom : 0;

      if (sim > 0.01) { // Only store meaningful similarities
        similarity[itemA][itemB] = Math.round(sim * 10000) / 10000;
      }
    }
  }

  // Compute hit_rate as coverage: % of items with at least one similar item
  const itemsWithSimilar = Object.values(similarity).filter(s => Object.keys(s).length > 0).length;
  const hitRate = itemList.length > 0 ? itemsWithSimilar / itemList.length : 0;

  const weightsObj = { item_similarity: similarity };
  saveWeights('recommendation_engine', 'ml-v1', weightsObj, rows.length, hitRate, 'hit_rate');
  console.log(`   ✓ Computed similarity for ${itemList.length} items | Hit rate: ${(hitRate * 100).toFixed(1)}%`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────

console.log('🤖 ARC ML Retrain Pipeline');
console.log(`   Database: ${dbPath}`);
console.log(`   Modules:  ${modulesToRun.join(', ')}\n`);

const TRAINERS = {
  defect_detection: trainDefectDetection,
  preflight_risk: trainPreflightRisk,
  turnaround_prediction: trainTurnaroundPrediction,
  recommendation_engine: trainRecommendationEngine,
};

let exitCode = 0;

for (const mod of modulesToRun) {
  try {
    await TRAINERS[mod]();
  } catch (err) {
    console.error(`\n❌ ${mod} failed:`, err.message);
    exitCode = 1;
  }
}

db.close();
console.log('\n✅ ML retrain pipeline complete\n');
process.exit(exitCode);
