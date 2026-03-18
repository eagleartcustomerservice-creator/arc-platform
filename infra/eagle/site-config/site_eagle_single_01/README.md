# Eagle Site Configuration Pack v1

Canonical single-site EFOS deployment pack for `site_eagle_single_01`.

## Files
- `site.yaml`: site identity, lane isolation, security and media policy.
- `topology.json`: printers + dispatch queues for `/v1/eagle/config/sites/topology`.
- `queues.json`: RIP/dispatch queue mapping and routing blocks/scoring.
- `workers.yaml`: worker pool limits and checksum/idempotency policy.
- `telemetry_adapters.yaml`: adapter hosts, automatic media sensing, and hard dispatch gates.
- `media_catalog.json`: canonical media SKU catalog.
- `device_media_alias_map.json`: normalized device media ID aliases.
- `media_lane_class_rules.json`: lane/class allow-list controls.
- `onyx_profile_map.json`: canonical media SKU to ONYX profile IDs.
- `preset_registry.json`: active locked preset bundles.
- `retention.yaml`: purge/retention and checksum controls.
- `slo.yaml`: operational SLOs and capacity/quarantine triggers.
- `smoke_tests.md`: go-live validation checklist.

## Deployment order
1. `media_catalog.json`
2. `device_media_alias_map.json`
3. `preset_registry.json` (bundle hashes must match computed canonical hash)
4. `topology.json`

Use `scripts/deploy-eagle-site-config.mjs` to apply this pack via EFOS APIs.
