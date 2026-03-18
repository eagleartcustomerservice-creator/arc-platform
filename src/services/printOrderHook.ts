import { PrintSpecResolver } from './printSpecResolver.js';
import { DerivativeRenderingEngine } from './derivativeRenderingEngine.js';

/**
 * Order transition hook — triggers the print derivative pipeline.
 *
 * Called when an order transitions to READY_FOR_PRODUCTION.
 *
 * Process chain:
 *   order → resolve PrintSpec → hash spec → upsert order_print_derivatives → enqueue print.v1 job
 */
export async function onOrderReadyForProduction(
  orderId: string,
  db: any,
  logger?: any,
): Promise<{ jobId: string | null; specHash: string }> {
  const log = logger || console;

  // 1. Load order to get asset_id (master_id in print_orders)
  const order = db.prepare(
    'SELECT master_id FROM print_orders WHERE order_id = ?',
  ).get(orderId) as any;

  if (!order) {
    throw new Error(`Order not found: ${orderId}`);
  }

  const assetId = order.master_id;

  // Resolve master_sha256 from asset_master_facts → media_files chain
  let masterSha256 = '';
  try {
    const facts = db.prepare(
      'SELECT file_id FROM asset_master_facts WHERE master_id = ?',
    ).get(assetId) as any;
    if (facts?.file_id) {
      const mediaFile = db.prepare(
        'SELECT content_hash_sha256 FROM media_files WHERE file_id = ?',
      ).get(facts.file_id) as any;
      masterSha256 = mediaFile?.content_hash_sha256 || '';
    }
  } catch (_) { /* best-effort — sha256 not always available */ }

  // 2. Resolve PrintSpec
  const resolver = new PrintSpecResolver(db, log);
  const spec = resolver.resolve({
    orderId,
    assetId,
    masterSha256,
  });

  // 3. Hash the spec
  const specHash = resolver.computeSpecHash(spec);
  const specJson = JSON.stringify(spec);

  // 4. Upsert order_print_derivatives (idempotent via ON CONFLICT)
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO order_print_derivatives (
      order_id, asset_id, master_sha256, print_spec_json, print_spec_hash,
      renderer_version, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'queued', ?, ?)
    ON CONFLICT(order_id) DO UPDATE SET
      asset_id = excluded.asset_id,
      master_sha256 = excluded.master_sha256,
      print_spec_json = excluded.print_spec_json,
      print_spec_hash = excluded.print_spec_hash,
      renderer_version = excluded.renderer_version,
      status = 'queued',
      updated_at = excluded.updated_at
  `).run(
    orderId,
    assetId,
    masterSha256,
    specJson,
    specHash,
    spec.renderer_version,
    now,
    now,
  );

  // 5. Enqueue print job
  const engine = new DerivativeRenderingEngine(db, null, log);
  const jobId = engine.enqueuePrint({
    orderId,
    assetId,
    printSpecHash: specHash,
  });

  log.info?.({ order_id: orderId, job_id: jobId, spec_hash: specHash },
    'Order ready for production — print pipeline triggered');

  return { jobId, specHash };
}
