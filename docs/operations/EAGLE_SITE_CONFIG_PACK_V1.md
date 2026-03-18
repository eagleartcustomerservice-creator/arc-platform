# Eagle Site Config Pack v1

Canonical EFOS site pack for `site_eagle_single_01` lives at:

- `infra/eagle/site-config/site_eagle_single_01`

This pack encodes the locked deployment policy:

- deterministic preset bundle hashes
- AQ/SOL lane isolation
- automatic media sensing only
- calibration age gate (24h all classes)
- queue and topology controls

## Pack contents

- `site.yaml`
- `topology.json`
- `queues.json`
- `workers.yaml`
- `telemetry_adapters.yaml`
- `retention.yaml`
- `slo.yaml`
- `media_catalog.json`
- `device_media_alias_map.json`
- `media_lane_class_rules.json`
- `onyx_profile_map.json`
- `preset_registry.json`
- `smoke_tests.md`

## Deployment order

1. Media catalog (`/media/catalog`)
2. Media aliases (`/media/aliases`)
3. Preset bundles (`/preset-bundles`)
4. Site topology (`/sites/topology`)

Use the deployment script to apply in the correct order.

## Commands

Dry-run validation:

```bash
npm run eagle:config:dry-run
```

Apply pack to local API (`http://localhost:3000/v1/eagle/config`):

```bash
npm run eagle:config:deploy
```

Apply pack to a different endpoint:

```bash
node scripts/deploy-eagle-site-config.mjs --base-url https://api.example.com/v1/eagle/config
```

Apply with bearer token:

```bash
node scripts/deploy-eagle-site-config.mjs --token "$EAGLE_CONFIG_BEARER_TOKEN"
```

Apply with login credentials (script mints token from `/v1/auth/token`):

```bash
node scripts/deploy-eagle-site-config.mjs \
  --person-id "<admin_person_id>" \
  --password "<admin_password>"
```

Use a different pack directory:

```bash
node scripts/deploy-eagle-site-config.mjs --pack infra/eagle/site-config/site_eagle_single_01
```

## Validation behavior

The script enforces preset determinism before publishing:

- rebuilds canonical preset payloads
- computes `sha256` hashes from canonical JSON
- fails if file hash and computed hash differ
- refuses to overwrite existing preset versions with different hashes

## Post-deploy checks

1. Confirm topology readback:
   - `GET /v1/eagle/config/sites/site_eagle_single_01/topology`
2. Confirm expected preset bundles exist:
   - `GET /v1/eagle/config/preset-bundles?preset_id=AQ44_PRESET_BUNDLE_STD`
   - `GET /v1/eagle/config/preset-bundles?preset_id=AQ64_PRESET_BUNDLE_STD`
3. Run smoke checks in `infra/eagle/site-config/site_eagle_single_01/smoke_tests.md`.
