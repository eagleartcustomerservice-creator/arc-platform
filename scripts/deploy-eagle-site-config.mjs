#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import process from 'node:process';
import { canonicalize } from 'json-canonicalize';

const DEFAULT_PACK_DIR = 'infra/eagle/site-config/site_eagle_single_01';
const DEFAULT_BASE_URL = process.env.EAGLE_CONFIG_API_BASE || 'http://localhost:3000/v1/eagle/config';
const DEFAULT_AUTH_URL = process.env.EAGLE_CONFIG_AUTH_URL || 'http://localhost:3000/v1/auth/token';

function usage() {
  console.log(`Usage: node scripts/deploy-eagle-site-config.mjs [options]\n\nOptions:\n  --pack <dir>         Site config pack directory (default: ${DEFAULT_PACK_DIR})\n  --base-url <url>     EFOS config API base URL (default: ${DEFAULT_BASE_URL})\n  --token <token>      Bearer token for API auth\n  --auth-url <url>     Auth endpoint for token minting (default: ${DEFAULT_AUTH_URL})\n  --person-id <id>     Optional login person_id for token minting\n  --password <value>   Optional login password for token minting\n  --dry-run            Validate and print actions without API writes\n  --help               Show this help\n`);
}

function parseArgs(argv) {
  const options = {
    packDir: DEFAULT_PACK_DIR,
    baseUrl: DEFAULT_BASE_URL,
    token: process.env.EAGLE_CONFIG_BEARER_TOKEN || '',
    authUrl: DEFAULT_AUTH_URL,
    personId: process.env.EAGLE_CONFIG_PERSON_ID || '',
    password: process.env.EAGLE_CONFIG_PASSWORD || '',
    dryRun: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      usage();
      process.exit(0);
    }
    if (arg === '--dry-run') {
      options.dryRun = true;
      continue;
    }
    if (arg === '--pack') {
      options.packDir = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg === '--base-url') {
      options.baseUrl = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg === '--token') {
      options.token = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg === '--auth-url') {
      options.authUrl = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg === '--person-id') {
      options.personId = argv[i + 1];
      i += 1;
      continue;
    }
    if (arg === '--password') {
      options.password = argv[i + 1];
      i += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }

  if (!options.packDir) throw new Error('--pack requires a value');
  if (!options.baseUrl) throw new Error('--base-url requires a value');

  return {
    ...options,
    baseUrl: options.baseUrl.replace(/\/+$/, ''),
    authUrl: options.authUrl.replace(/\/+$/, ''),
  };
}

async function readJson(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return JSON.parse(raw);
}

function bundlePayload(bundle) {
  const sortedMedia = [...(bundle.allowed_media_skus || [])]
    .map((value) => String(value))
    .sort((a, b) => a.localeCompare(b));

  const sortedProfileMap = Object.fromEntries(
    Object.entries(bundle.onyx_profile_map || {})
      .map(([key, value]) => [String(key), String(value)])
      .sort(([left], [right]) => left.localeCompare(right)),
  );

  return {
    preset_id: String(bundle.preset_id),
    lane: String(bundle.lane),
    printer_class: String(bundle.printer_class),
    version: Number(bundle.version),
    allowed_media_skus: sortedMedia,
    onyx_profile_map: sortedProfileMap,
    color_lock: {
      policy: String(bundle.color_lock?.policy ?? ''),
      working_space: String(bundle.color_lock?.working_space ?? ''),
      rendering_intent: String(bundle.color_lock?.rendering_intent ?? ''),
      black_point_compensation: Boolean(bundle.color_lock?.black_point_compensation),
    },
  };
}

function bundleHashFromPayload(payload) {
  const canonical = canonicalize(payload);
  return `sha256:${createHash('sha256').update(canonical, 'utf8').digest('hex')}`;
}

function authHeaders(token) {
  if (!token) return {};
  return { Authorization: `Bearer ${token}` };
}

async function requestJson({ method, url, body, token }) {
  const response = await fetch(url, {
    method,
    headers: {
      'content-type': 'application/json',
      ...authHeaders(token),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  const json = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(`${method} ${url} failed (${response.status}): ${text}`);
  }

  return json;
}

async function mintAccessToken(authUrl, personId, password) {
  const response = await requestJson({
    method: 'POST',
    url: authUrl,
    body: {
      person_id: personId,
      password,
    },
    token: '',
  });

  const accessToken = typeof response?.access_token === 'string'
    ? response.access_token
    : '';
  if (!accessToken) {
    throw new Error(`Auth response from ${authUrl} did not include access_token`);
  }
  return accessToken;
}

async function getPresetBundle(baseUrl, token, presetId, version) {
  const url = `${baseUrl}/preset-bundles?preset_id=${encodeURIComponent(presetId)}`;
  const json = await requestJson({ method: 'GET', url, token });
  const bundles = json?.data?.bundles;
  if (!Array.isArray(bundles)) return null;
  return bundles.find((row) => String(row.preset_id) === presetId && Number(row.version) === version) || null;
}

function toAliasItems(aliasMap) {
  const out = [];
  for (const row of aliasMap.aliases || []) {
    const canonical = String(row.canonical_media_sku);
    for (const deviceId of row.device_media_ids || []) {
      out.push({
        canonical_media_sku: canonical,
        device_media_id: String(deviceId),
        source: 'site_pack_v1',
      });
    }
  }
  return out;
}

function requireText(value, field) {
  const normalized = String(value ?? '').trim();
  if (!normalized) {
    throw new Error(`${field} is required`);
  }
  return normalized;
}

function toRipQueueItems(queueRegistry, siteId) {
  const rows = Array.isArray(queueRegistry?.rip_queues) ? queueRegistry.rip_queues : [];
  return rows.map((row, index) => ({
    rip_queue_id: requireText(row.id, `queues.rip_queues[${index}].id`),
    site_id: requireText(siteId, 'site_id'),
    lane: requireText(row.lane, `queues.rip_queues[${index}].lane`),
    printer_class: requireText(row.printer_class, `queues.rip_queues[${index}].printer_class`),
    hotfolder_root: requireText(row.hotfolder_root, `queues.rip_queues[${index}].hotfolder_root`),
    allowed_media_prefix: requireText(
      row.allowed_media_prefix,
      `queues.rip_queues[${index}].allowed_media_prefix`,
    ),
    state: 'active',
  }));
}

function parseYamlScalar(rawValue) {
  const trimmed = String(rawValue ?? '').trim();
  if (!trimmed) return '';
  const unquoted = trimmed.replace(/^['"]|['"]$/g, '');
  const normalized = unquoted.toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return unquoted;
}

function extractSiteMediaPolicyFromYaml(yamlText) {
  const lines = String(yamlText ?? '').split(/\r?\n/);
  let mediaPolicyIndent = null;
  const parsed = {};

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const indent = line.match(/^(\s*)/)?.[1]?.length ?? 0;

    if (mediaPolicyIndent === null) {
      if (trimmed === 'media_policy:') {
        mediaPolicyIndent = indent;
      }
      continue;
    }

    if (indent <= mediaPolicyIndent) {
      break;
    }

    const kv = trimmed.match(/^([A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    parsed[kv[1]] = parseYamlScalar(kv[2]);
  }

  if (Object.keys(parsed).length === 0) {
    return null;
  }

  const mode = String(parsed.mode ?? '').trim();
  const allowOperatorOverride = parsed.allow_operator_override;
  const unknownMediaPolicy = String(parsed.unknown_media_policy ?? '').trim();

  return {
    mode: mode || 'automatic_only',
    allow_operator_override: typeof allowOperatorOverride === 'boolean' ? allowOperatorOverride : false,
    unknown_media_policy: unknownMediaPolicy || 'hard_block',
  };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const packDir = path.resolve(process.cwd(), options.packDir);

  const [mediaCatalog, aliasMap, presetRegistry, topology, queueRegistry, siteYamlRaw] = await Promise.all([
    readJson(path.join(packDir, 'media_catalog.json')),
    readJson(path.join(packDir, 'device_media_alias_map.json')),
    readJson(path.join(packDir, 'preset_registry.json')),
    readJson(path.join(packDir, 'topology.json')),
    readJson(path.join(packDir, 'queues.json')),
    fs.readFile(path.join(packDir, 'site.yaml'), 'utf8').catch((err) => {
      if (err?.code === 'ENOENT') return '';
      throw err;
    }),
  ]);

  const mediaItems = Array.isArray(mediaCatalog.media) ? mediaCatalog.media : [];
  if (mediaItems.length === 0) throw new Error('media_catalog.json has no media entries');

  const aliasItems = toAliasItems(aliasMap);
  if (aliasItems.length === 0) throw new Error('device_media_alias_map.json has no alias entries');

  const bundles = Array.isArray(presetRegistry.active_bundles) ? presetRegistry.active_bundles : [];
  if (bundles.length === 0) throw new Error('preset_registry.json has no active bundles');

  const siteId = String(topology?.site?.site_id || '').trim();
  if (!siteId) throw new Error('topology.json missing site.site_id');
  const ripQueueItems = toRipQueueItems(queueRegistry, siteId);
  if (ripQueueItems.length === 0) throw new Error('queues.json has no rip_queues entries');

  const siteMediaPolicy = extractSiteMediaPolicyFromYaml(siteYamlRaw);
  const topologyPayload = {
    ...topology,
    site: {
      ...(topology.site || {}),
      ...(siteMediaPolicy ? { media_policy: siteMediaPolicy } : {}),
    },
    rip_queues: ripQueueItems,
  };

  for (const bundle of bundles) {
    const payload = bundlePayload(bundle);
    const computedHash = bundleHashFromPayload(payload);
    if (!bundle.hash) {
      throw new Error(`Missing hash for preset ${payload.preset_id} v${payload.version}`);
    }
    if (String(bundle.hash) !== computedHash) {
      throw new Error(`Preset hash mismatch for ${payload.preset_id} v${payload.version}: ${bundle.hash} != ${computedHash}`);
    }
  }

  console.log(`[eagle-config] pack=${packDir}`);
  console.log(`[eagle-config] baseUrl=${options.baseUrl}`);
  console.log(`[eagle-config] dryRun=${options.dryRun}`);

  let token = options.token;
  if (!token && options.personId && options.password) {
    token = await mintAccessToken(options.authUrl, options.personId, options.password);
    console.log(`[eagle-config] minted access token via ${options.authUrl} for ${options.personId}`);
  }

  if (options.dryRun) {
    console.log(`[eagle-config] would upsert media catalog items: ${mediaItems.length}`);
    console.log(`[eagle-config] would upsert media aliases: ${aliasItems.length}`);
    console.log(`[eagle-config] would ensure preset bundles: ${bundles.length}`);
    console.log(`[eagle-config] would upsert rip queues: ${ripQueueItems.length}`);
    console.log(`[eagle-config] would upsert site topology: ${siteId || 'unknown-site'}`);
    return;
  }

  await requestJson({
    method: 'POST',
    url: `${options.baseUrl}/media/catalog`,
    body: { items: mediaItems },
    token,
  });
  console.log(`[eagle-config] upserted media catalog (${mediaItems.length})`);

  await requestJson({
    method: 'POST',
    url: `${options.baseUrl}/media/aliases`,
    body: { items: aliasItems },
    token,
  });
  console.log(`[eagle-config] upserted media aliases (${aliasItems.length})`);

  for (const bundle of bundles) {
    const payload = bundlePayload(bundle);
    const existing = await getPresetBundle(options.baseUrl, token, payload.preset_id, payload.version);
    const computedHash = bundleHashFromPayload(payload);

    if (existing) {
      const existingHash = String(existing.bundle_hash || '');
      if (existingHash !== computedHash) {
        throw new Error(
          `Existing preset hash mismatch for ${payload.preset_id} v${payload.version}: ${existingHash} != ${computedHash}`,
        );
      }
      console.log(`[eagle-config] preset already present ${payload.preset_id} v${payload.version} (${computedHash})`);
      continue;
    }

    await requestJson({
      method: 'POST',
      url: `${options.baseUrl}/preset-bundles`,
      body: {
        ...payload,
        bundle_hash: computedHash,
      },
      token,
    });
    console.log(`[eagle-config] published preset ${payload.preset_id} v${payload.version} (${computedHash})`);
  }

  await requestJson({
    method: 'POST',
    url: `${options.baseUrl}/sites/topology`,
    body: topologyPayload,
    token,
  });
  console.log(`[eagle-config] upserted site topology (${siteId || 'unknown'})`);

  if (siteId) {
    await requestJson({
      method: 'GET',
      url: `${options.baseUrl}/sites/${encodeURIComponent(siteId)}/topology`,
      token,
    });
    console.log(`[eagle-config] verified topology readback for ${siteId}`);
  }

  console.log('[eagle-config] deployment completed');
}

main().catch((err) => {
  console.error(`[eagle-config] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
