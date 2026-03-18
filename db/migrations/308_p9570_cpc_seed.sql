-- Seed: P9570 Option A — RGB passthrough channelset + CPC
--
-- Provides the Color Pipeline Config (CPC) governance record for the
-- P9570 first print (Option A: RGB8 passthrough, no color management).
--
-- Channelset:  3-channel RGB passthrough (R/G/B)
-- CPC:         identity transform, no screening, AdobeRGB source = device
-- Status:      approved (pre-approved for FEP — no governance gate needed)

-- ── RGB Passthrough Channelset ──────────────────────────────────────

INSERT OR IGNORE INTO efos_channelsets (
  channelset_id, status, name, printer_family, ink_set,
  channelset_json, channelset_sha256,
  approved_at, approved_by, approval_note,
  created_at, updated_at
) VALUES (
  'cs_rgb_passthrough_v1',
  'approved',
  'RGB Passthrough (3-channel)',
  'Epson SC-P9500 Series',
  'RGB',
  '{"channel_count":3,"channels":[{"index":0,"ink_id":"R","name":"Red"},{"index":1,"ink_id":"G","name":"Green"},{"index":2,"ink_id":"B","name":"Blue"}]}',
  'ead5aee26e679223675ab8cbd9ca82efafe0f326d926ee15dbedaa32d0c70ae8',
  '2026-02-28T00:00:00.000Z',
  'system',
  'Pre-approved for Option A first print — RGB passthrough only',
  '2026-02-28T00:00:00.000Z',
  '2026-02-28T00:00:00.000Z'
);

-- ── P9570 Option A CPC ──────────────────────────────────────────────
--
-- Transform: source = device = AdobeRGB (identity round-trip)
-- Screening: dither_mode = 'none' (Option A passes RGB8 straight through)
-- Intent:    relative_colorimetric (irrelevant for identity, but required field)

INSERT OR IGNORE INTO efos_color_pipeline_configs (
  cpc_id, status, name, description,
  cpc_sha256, cpc_json,
  source_profile_sha256, device_profile_sha256, device_link_profile_sha256,
  channelset_id, channelset_sha256,
  screening_preset_id, screening_preset_sha256,
  intent, bpc, adaptation,
  transport_profile_id,
  created_by, created_at, updated_at,
  approved_at, approved_by, approval_note
) VALUES (
  'cpc_p9570_option_a_v1',
  'approved',
  'P9570 Option A — RGB Passthrough',
  'First print CPC for Epson P9570. Identity color transform (no ICC conversion), no screening. Option A path: RGB8 pixels pass through untouched to CUPS.',
  '0276411498555d9ec7797a023e9634f3014ef38be32f069e90f9f0ea823aa578',
  '{"schema_version":1,"screening":{"dither_mode":"none","params_json":{},"preset_id":"preset_rgb_passthrough_v1","preset_sha256":"5249f64169c77ac833bf6aa8503067411cafbbffb4666d9622d19d35b0d7faa9"},"transform":{"black_point_compensation":false,"channelset_ref":{"channelset_id":"cs_rgb_passthrough_v1","channelset_sha256":"ead5aee26e679223675ab8cbd9ca82efafe0f326d926ee15dbedaa32d0c70ae8"},"device_link_profile_sha256":null,"device_profile_sha256":"304f569a83c1e5eddaddac54e99ed03339333db013738bb499ab64f049887e28","intent":"relative_colorimetric","source_profile_sha256":"304f569a83c1e5eddaddac54e99ed03339333db013738bb499ab64f049887e28","white_point_adaptation":"none"},"transport_profile_id":"p9570_photo_17x22_300_v1"}',
  '304f569a83c1e5eddaddac54e99ed03339333db013738bb499ab64f049887e28',
  '304f569a83c1e5eddaddac54e99ed03339333db013738bb499ab64f049887e28',
  NULL,
  'cs_rgb_passthrough_v1',
  'ead5aee26e679223675ab8cbd9ca82efafe0f326d926ee15dbedaa32d0c70ae8',
  'preset_rgb_passthrough_v1',
  '5249f64169c77ac833bf6aa8503067411cafbbffb4666d9622d19d35b0d7faa9',
  'relative_colorimetric',
  0,
  'none',
  'p9570_photo_17x22_300_v1',
  'system',
  '2026-02-28T00:00:00.000Z',
  '2026-02-28T00:00:00.000Z',
  '2026-02-28T00:00:00.000Z',
  'system',
  'Pre-approved for Option A first print'
);
