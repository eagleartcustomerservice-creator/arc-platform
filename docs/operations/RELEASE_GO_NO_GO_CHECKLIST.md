# Release Go/No-Go Checklist

## Purpose
Single operator checklist for release-candidate approval before customer-facing launch.

## Run the gate
From repository root:

```bash
npm run release:gate
```

Fast smoke mode:

```bash
npm run release:gate:smoke
```

## CI enforcement
- Pull requests targeting `main` or `release/**` run `release:gate:smoke` (with CI service-dependent checks skipped).
- Pushes to `main` or `release/**` run `release:gate` (with CI duplicate runtime/E2E/load checks skipped).
- Every CI run uploads `reports/release-gate/` artifacts and publishes `latest.md` in the job summary.

## Optional controls
- `RELEASE_GATE_INCLUDE_CHAIN=1` include smart-contract compile/tests.
- `RELEASE_GATE_SKIP_LOAD=1` skip load SLO gate.
- `RELEASE_GATE_SKIP_E2E=1` skip browser E2E.
- `RELEASE_GATE_SKIP_RUNTIME=1` skip live runtime endpoint/semantic checks.
- `RELEASE_GATE_FAIL_FAST=1` stop on first blocking failure.
- `--profile=smoke` or `--profile=full`.

Example:

```bash
RELEASE_GATE_INCLUDE_CHAIN=1 RELEASE_GATE_FAIL_FAST=1 npm run release:gate
```

## Evidence artifacts
Each run writes:
- `reports/release-gate/<run-id>/summary.md`
- `reports/release-gate/<run-id>/summary.json`
- `reports/release-gate/<run-id>/logs/*.log`

Latest pointers:
- `reports/release-gate/latest.md`
- `reports/release-gate/latest.json`
- `reports/release-gate/LATEST_RUN`

## Approval checklist
Release is **GO** only when all required checks pass in `summary.md`:
1. Root policy gates (`gate:all`) pass.
2. Backend build/tests pass.
3. Load SLO gate passes.
4. Web lint/typecheck/build/unit tests pass.
5. Cross-channel E2E pass.
6. Live runtime checks pass:
   - login routes return `200` for ports `3100/3200/3300/3400`
   - linked CSS assets return `200`
   - one primary `<h1>` on required routes.
7. No blocking failures in report.

## Final release decision
1. If `Decision: GO`, proceed with staged rollout.
2. If `Decision: NO-GO`, remediate blockers, rerun gate, and re-approve.
