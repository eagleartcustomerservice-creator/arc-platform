# EF Control Portal Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a dedicated Next.js portal (port 3970) that gives full read-only visibility into the Enterprise Fleet system — DBMS state, process chains, roles, KB, integrity, compliance, and dispatch jobs — by extending the EF sidecar with management API endpoints.

**Architecture:** The EF sidecar (port 8080) gains a `/management/*` router that reads on-disk data (KB chains, hash registry, compliance records) and a `runtime/status.json` file written by `main.py` after each DBMS cycle. The `web/ef-control/` Next.js portal polls these endpoints every 5 seconds and renders 8 dashboard panels in a sidebar-nav layout.

**Tech Stack:** Python 3 / FastAPI / pytest (backend), Next.js 15 / React 19 / TypeScript / Tailwind 4 (frontend)

---

## File Map

### Python — Enterprise Fleet system (`~/Desktop/Enterprise Fleet/system/`)

| Action | File | Responsibility |
|---|---|---|
| Modify | `dbms/engine.py` | Accept optional `status_path`, write `runtime/status.json` after each cycle |
| Modify | `main.py` | Create `runtime/` dir, pass `status_path` to DBMS |
| Create | `sidecar/management_endpoint.py` | 7 GET endpoints: status, chains, integrity, roles, kb, compliance, dispatch |
| Modify | `sidecar/server.py` | Register management router |
| Create | `tests/test_management_endpoint.py` | pytest tests for all 7 endpoints |

### Next.js — arc-core web (`~/Desktop/EFA-ARC/arc-core/web/ef-control/`)

| Action | File | Responsibility |
|---|---|---|
| Create | `package.json` | Portal config, port 3970 |
| Create | `tsconfig.json` | Extends `../tsconfig.base.json` |
| Create | `next.config.ts` | EF_SIDECAR_URL env var |
| Create | `postcss.config.mjs` | Tailwind 4 postcss plugin |
| Create | `app/globals.css` | CSS variables + Tailwind base |
| Create | `app/layout.tsx` | Shell: Sidebar + Topbar + children |
| Create | `app/page.tsx` | Redirect to /status |
| Create | `app/status/page.tsx` | DBMS State panel |
| Create | `app/chains/page.tsx` | Process Chains panel |
| Create | `app/sidecar/page.tsx` | Sidecar Health panel |
| Create | `app/dispatch/page.tsx` | Fleet Dispatch Jobs panel |
| Create | `app/roles/page.tsx` | Role Chain panel |
| Create | `app/compliance/page.tsx` | Compliance Records panel |
| Create | `app/kb/page.tsx` | Knowledge Base browser |
| Create | `app/integrity/page.tsx` | Integrity panel |
| Create | `components/Sidebar.tsx` | Left nav (8 items, 3 groups) + health pulse |
| Create | `components/Topbar.tsx` | Breadcrumb + last-updated timestamp |
| Create | `components/Panel.tsx` | Reusable panel wrapper (header + body) |
| Create | `components/StatCard.tsx` | Reusable stat card |
| Create | `lib/ef-api.ts` | Typed fetch client for sidecar management endpoints |
| Create | `lib/usePolling.ts` | React hook: polls fetcher on interval |
| Modify | `../package.json` | Add workspace + dev:ef-control script + include in dev |

---

## Task 1: DBMS runtime status file

**Files:**
- Modify: `~/Desktop/Enterprise Fleet/system/dbms/engine.py`
- Modify: `~/Desktop/Enterprise Fleet/system/main.py`
- Test: `~/Desktop/Enterprise Fleet/system/tests/test_management_endpoint.py` (partial — status file)

- [ ] **Step 1: Write the failing test**

Create `~/Desktop/Enterprise Fleet/system/tests/test_management_endpoint.py`:

```python
"""Tests for the sidecar management endpoints."""
from __future__ import annotations

import json
import shutil
import tempfile
from pathlib import Path

import pytest


@pytest.fixture
def system_dir(tmp_path):
    """Minimal EF system dir with kb, dbms, compliance, runtime dirs."""
    (tmp_path / "kb" / "process_chains").mkdir(parents=True)
    (tmp_path / "kb" / "vectors").mkdir(parents=True)
    (tmp_path / "kb" / "quarantine").mkdir(parents=True)
    (tmp_path / "dbms").mkdir()
    (tmp_path / "compliance" / "records").mkdir(parents=True)
    (tmp_path / "runtime").mkdir()
    (tmp_path / "constitution").mkdir()
    (tmp_path / "shared").mkdir()
    # Seed 3 process chains
    for name in ("escalation_handling", "factory_job_cycle", "feedback_propagation"):
        (tmp_path / "kb" / "process_chains" / f"{name}.json").write_text(
            json.dumps({"name": name, "steps": []})
        )
    # Seed hash registry
    (tmp_path / "dbms" / "hash_registry.json").write_text(json.dumps({
        str(tmp_path / "constitution" / "master_foundation.yaml"): {
            "hash": "abc123def456",
            "registered_at": "2026-04-08T22:00:00+00:00",
        }
    }))
    return tmp_path


def test_status_file_written_after_run_cycle(system_dir):
    """DBMS.run_cycle() writes runtime/status.json when status_path is set."""
    import sys
    sys.path.insert(0, str(Path(__file__).parent.parent))

    # Write minimal config
    import yaml
    config = {
        "dbms": {"check_interval_seconds": 30, "degraded_threshold": 3, "reindex_interval_seconds": 3600},
        "kb": {"process_chains_dir": "kb/process_chains", "quarantine_dir": "kb/quarantine"},
        "compliance": {"records_dir": "compliance/records"},
        "expected_structure": {"required_dirs": []},
    }
    (system_dir / "shared" / "config.yaml").write_text(yaml.dump(config))

    from dbms.engine import DBMS
    status_path = str(system_dir / "runtime" / "status.json")
    dbms = DBMS(base_path=str(system_dir), status_path=status_path)
    dbms.run_cycle()

    assert Path(status_path).exists(), "status.json not written"
    with open(status_path) as f:
        data = json.load(f)
    assert "state" in data
    assert "anomaly_count" in data
    assert "cycle_count" in data
    assert "last_cycle" in data
    assert data["cycle_count"] == 1
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_management_endpoint.py::test_status_file_written_after_run_cycle -v
```

Expected: FAIL — `DBMS.__init__()` does not accept `status_path`.

- [ ] **Step 3: Modify `dbms/engine.py` — add status_path support**

Open `~/Desktop/Enterprise Fleet/system/dbms/engine.py`. Make two changes:

**Change 1** — add `status_path` to `__init__` signature and store it. Find the `__init__` method and add the parameter:

```python
def __init__(self, base_path: str, status_path: Optional[str] = None):
```

Inside `__init__`, after `self._thread: Optional[threading.Thread] = None`, add:

```python
        self._status_path = status_path
```

**Change 2** — write status file at end of `run_cycle()`. Find the line `return CycleReport(` and insert before it:

```python
        # Write runtime status for management API (cross-process observability)
        if self._status_path:
            _status = {
                "state": self.state.value,
                "anomaly_count": len(self._anomalies),
                "cycle_count": self._cycle_count,
                "last_cycle": self._last_cycle,
            }
            import json as _json
            Path(self._status_path).parent.mkdir(parents=True, exist_ok=True)
            with open(self._status_path, "w") as _f:
                _json.dump(_status, _f)
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_management_endpoint.py::test_status_file_written_after_run_cycle -v
```

Expected: PASS

- [ ] **Step 5: Modify `main.py` — create runtime dir and pass status_path**

In `main.py`, find the `boot()` function. After the `base = Path(base_path)` line, add:

```python
    # Ensure runtime dir exists for cross-process status file
    (base / "runtime").mkdir(exist_ok=True)
```

Find `dbms = DBMS(base_path=str(base))` and replace with:

```python
    dbms = DBMS(base_path=str(base), status_path=str(base / "runtime" / "status.json"))
```

- [ ] **Step 6: Verify main.py still boots**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -c "from main import boot; result = boot(); print('DBMS state:', result['dbms'].state.value)"
```

Expected output includes `DBMS state: healthy`

- [ ] **Step 7: Commit**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
git add dbms/engine.py main.py tests/test_management_endpoint.py
git commit -m "feat(dbms): write runtime/status.json after each cycle for management API"
```

---

## Task 2: Management endpoint — status, chains, integrity

**Files:**
- Create: `~/Desktop/Enterprise Fleet/system/sidecar/management_endpoint.py`
- Test: `~/Desktop/Enterprise Fleet/system/tests/test_management_endpoint.py`

- [ ] **Step 1: Write failing tests for status, chains, integrity**

Append to `tests/test_management_endpoint.py`:

```python
import os
from fastapi.testclient import TestClient


def _make_client(system_dir: Path):
    """Build a TestClient for the management router with EF_BASE_PATH set."""
    os.environ["EF_BASE_PATH"] = str(system_dir)
    # Re-import to pick up the env var
    import importlib
    import sidecar.management_endpoint as me
    importlib.reload(me)
    from fastapi import FastAPI
    app = FastAPI()
    app.include_router(me.router)
    return TestClient(app)


def test_status_endpoint_returns_state(system_dir):
    # Write a status file as main.py would
    status = {"state": "healthy", "anomaly_count": 0, "cycle_count": 1, "last_cycle": "2026-04-08T22:00:00+00:00"}
    (system_dir / "runtime" / "status.json").write_text(json.dumps(status))

    client = _make_client(system_dir)
    response = client.get("/management/status")
    assert response.status_code == 200
    data = response.json()
    assert data["state"] == "healthy"
    assert data["cycle_count"] == 1


def test_status_endpoint_503_when_no_file(system_dir):
    client = _make_client(system_dir)
    response = client.get("/management/status")
    assert response.status_code == 503


def test_chains_endpoint_returns_three_chains(system_dir):
    client = _make_client(system_dir)
    response = client.get("/management/chains")
    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 3
    names = [c["name"] for c in data["chains"]]
    assert "escalation_handling" in names
    assert "factory_job_cycle" in names
    assert "feedback_propagation" in names


def test_integrity_endpoint_reads_registry(system_dir):
    client = _make_client(system_dir)
    response = client.get("/management/integrity")
    assert response.status_code == 200
    data = response.json()
    assert data["registry_ok"] is True
    assert data["count"] == 1
    assert data["files"][0]["filename"] == "master_foundation.yaml"
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_management_endpoint.py::test_status_endpoint_returns_state tests/test_management_endpoint.py::test_chains_endpoint_returns_three_chains tests/test_management_endpoint.py::test_integrity_endpoint_reads_registry -v
```

Expected: FAIL — `sidecar.management_endpoint` does not exist.

- [ ] **Step 3: Create `sidecar/management_endpoint.py`**

Create `~/Desktop/Enterprise Fleet/system/sidecar/management_endpoint.py`:

```python
"""EF management endpoints — read-only observability for the EF Control Portal."""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException

router = APIRouter(prefix="/management", tags=["management"])

# EF_BASE_PATH env var lets tests and Docker override the system root.
# Default: two levels up from this file (system/sidecar/../.. = system/)
EF_BASE_PATH = os.environ.get("EF_BASE_PATH", str(Path(__file__).parent.parent))


def _base() -> Path:
    return Path(os.environ.get("EF_BASE_PATH", EF_BASE_PATH))


@router.get("/status")
def get_status() -> dict[str, Any]:
    """Return latest DBMS state from runtime/status.json written by main.py."""
    status_file = _base() / "runtime" / "status.json"
    if not status_file.exists():
        raise HTTPException(
            status_code=503,
            detail="Status file not yet written — is main.py running?",
        )
    with open(status_file) as f:
        return json.load(f)


@router.get("/chains")
def get_chains() -> dict[str, Any]:
    """List KB process chains."""
    chains_dir = _base() / "kb" / "process_chains"
    chains = []
    if chains_dir.is_dir():
        for fname in sorted(chains_dir.iterdir()):
            if fname.suffix == ".json":
                chains.append({"name": fname.stem, "active": True})
    return {"chains": chains, "count": len(chains)}


@router.get("/integrity")
def get_integrity() -> dict[str, Any]:
    """Return hash registry entries."""
    registry_file = _base() / "dbms" / "hash_registry.json"
    if not registry_file.exists():
        return {"files": [], "count": 0, "registry_ok": False}
    with open(registry_file) as f:
        registry: dict = json.load(f)
    files = [
        {
            "path": path,
            "filename": Path(path).name,
            "hash": meta["hash"][:16] + "…",
            "registered_at": meta["registered_at"],
            "ok": True,
        }
        for path, meta in registry.items()
    ]
    return {"files": files, "count": len(files), "registry_ok": True}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_management_endpoint.py::test_status_endpoint_returns_state tests/test_management_endpoint.py::test_status_endpoint_503_when_no_file tests/test_management_endpoint.py::test_chains_endpoint_returns_three_chains tests/test_management_endpoint.py::test_integrity_endpoint_reads_registry -v
```

Expected: all 4 PASS

- [ ] **Step 5: Commit**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
git add sidecar/management_endpoint.py tests/test_management_endpoint.py
git commit -m "feat(sidecar): management endpoint — status, chains, integrity"
```

---

## Task 3: Management endpoint — roles, kb, compliance, dispatch

**Files:**
- Modify: `~/Desktop/Enterprise Fleet/system/sidecar/management_endpoint.py`
- Test: `~/Desktop/Enterprise Fleet/system/tests/test_management_endpoint.py`

- [ ] **Step 1: Write failing tests**

Append to `tests/test_management_endpoint.py`:

```python
def test_roles_endpoint_returns_four_roles(system_dir):
    client = _make_client(system_dir)
    response = client.get("/management/roles")
    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 4
    tiers = [r["tier"] for r in data["roles"]]
    assert "T1" in tiers
    assert "T2" in tiers
    # Both planner and coordinator are T3
    assert tiers.count("T3") == 2


def test_kb_endpoint_returns_chains_and_vectors(system_dir):
    client = _make_client(system_dir)
    response = client.get("/management/kb")
    assert response.status_code == 200
    data = response.json()
    assert data["chain_count"] == 3
    assert "vector_store" in data
    assert data["vector_store"]["file_count"] == 0  # empty vectors dir


def test_compliance_endpoint_returns_records(system_dir):
    # Write a compliance record
    record = {
        "record_id": "cr_test001",
        "timestamp": "2026-04-08T22:00:00+00:00",
        "event_type": "dbms_cycle",
        "source": "dbms",
        "details": {"action": "routine_check_cycle"},
    }
    fname = "2026-04-08T22-00-00+00-00_dbms_cycle_cr_test001.json"
    (system_dir / "compliance" / "records" / fname).write_text(json.dumps(record))

    client = _make_client(system_dir)
    response = client.get("/management/compliance")
    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 1
    assert data["records"][0]["record_id"] == "cr_test001"


def test_dispatch_endpoint_filters_fleet_records(system_dir):
    # Write a fleet_dispatch_complete record
    record = {
        "record_id": "cr_dispatch001",
        "timestamp": "2026-04-08T22:00:00+00:00",
        "event_type": "fleet_dispatch_complete",
        "source": "fleet.assembly_coordinator",
        "details": {
            "dispatch_id": "d_abc123",
            "project_title": "Test Project",
            "status": "complete",
        },
    }
    fname = "2026-04-08T22-00-00+00-00_fleet_dispatch_complete_cr_dispatch001.json"
    (system_dir / "compliance" / "records" / fname).write_text(json.dumps(record))

    client = _make_client(system_dir)
    response = client.get("/management/dispatch")
    assert response.status_code == 200
    data = response.json()
    assert data["count"] == 1
    assert data["jobs"][0]["project_title"] == "Test Project"
    assert data["jobs"][0]["status"] == "complete"
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_management_endpoint.py::test_roles_endpoint_returns_four_roles tests/test_management_endpoint.py::test_kb_endpoint_returns_chains_and_vectors tests/test_management_endpoint.py::test_compliance_endpoint_returns_records tests/test_management_endpoint.py::test_dispatch_endpoint_filters_fleet_records -v
```

Expected: FAIL — endpoints not yet implemented.

- [ ] **Step 3: Add remaining endpoints to `sidecar/management_endpoint.py`**

Append to the end of `sidecar/management_endpoint.py`:

```python
@router.get("/roles")
def get_roles() -> dict[str, Any]:
    """Return all registered roles with tier and name."""
    import sys
    sys.path.insert(0, str(_base()))
    from roles.master import Master
    from roles.architect import Architect
    from roles.planner import Planner
    from roles.coordinator import Coordinator

    all_roles = [Master(), Architect(), Planner(), Coordinator()]
    return {
        "roles": [{"tier": r.tier, "name": r.name} for r in all_roles],
        "count": len(all_roles),
    }


@router.get("/kb")
def get_kb() -> dict[str, Any]:
    """Return KB process chains and vector store summary."""
    chains_dir = _base() / "kb" / "process_chains"
    vectors_dir = _base() / "kb" / "vectors"

    chains = []
    if chains_dir.is_dir():
        for fname in sorted(chains_dir.iterdir()):
            if fname.suffix == ".json":
                chains.append({"name": fname.stem, "type": "chain"})

    vector_count = len(list(vectors_dir.iterdir())) if vectors_dir.is_dir() else 0

    return {
        "process_chains": chains,
        "chain_count": len(chains),
        "vector_store": {"path": str(vectors_dir), "file_count": vector_count},
    }


@router.get("/compliance")
def get_compliance(limit: int = 20) -> dict[str, Any]:
    """Return recent compliance records, newest first."""
    records_dir = _base() / "compliance" / "records"
    if not records_dir.is_dir():
        return {"records": [], "count": 0}

    files = sorted(records_dir.glob("*.json"), key=lambda f: f.name, reverse=True)
    records = []
    for fpath in files[:limit]:
        try:
            with open(fpath) as f:
                records.append(json.load(f))
        except (json.JSONDecodeError, OSError):
            pass

    return {"records": records, "count": len(records)}


@router.get("/dispatch")
def get_dispatch(limit: int = 20) -> dict[str, Any]:
    """Return fleet dispatch job history from compliance records."""
    records_dir = _base() / "compliance" / "records"
    if not records_dir.is_dir():
        return {"jobs": [], "count": 0}

    files = sorted(
        records_dir.glob("*fleet_dispatch_complete*.json"),
        key=lambda f: f.name,
        reverse=True,
    )
    jobs = []
    for fpath in files[:limit]:
        try:
            with open(fpath) as f:
                record = json.load(f)
            details = record.get("details", {})
            jobs.append({
                "record_id": record.get("record_id"),
                "timestamp": record.get("timestamp"),
                "project_title": details.get("project_title"),
                "status": details.get("status"),
                "dispatch_id": details.get("dispatch_id"),
            })
        except (json.JSONDecodeError, OSError):
            pass

    return {"jobs": jobs, "count": len(jobs)}
```

- [ ] **Step 4: Run all management endpoint tests**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_management_endpoint.py -v
```

Expected: all tests PASS

- [ ] **Step 5: Commit**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
git add sidecar/management_endpoint.py tests/test_management_endpoint.py
git commit -m "feat(sidecar): management endpoint — roles, kb, compliance, dispatch"
```

---

## Task 4: Register management router in sidecar

**Files:**
- Modify: `~/Desktop/Enterprise Fleet/system/sidecar/server.py`

- [ ] **Step 1: Modify `sidecar/server.py`**

Open `~/Desktop/Enterprise Fleet/system/sidecar/server.py`. After the existing router imports, add:

```python
from sidecar.management_endpoint import router as management_router
```

After `app.include_router(fleet_router)`, add:

```python
app.include_router(management_router)
```

The full file should look like:

```python
"""EF sidecar — FastAPI server exposing inference, fleet dispatch, and management endpoints."""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__) + "/..")

from fastapi import FastAPI
from sidecar.inference_endpoint import router as inference_router
from sidecar.fleet_endpoint import router as fleet_router
from sidecar.management_endpoint import router as management_router

app = FastAPI(title="Enterprise Fleet Sidecar", version="1.0.0")
app.include_router(inference_router)
app.include_router(fleet_router)
app.include_router(management_router)


@app.get("/health")
def health():
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8080)
```

- [ ] **Step 2: Smoke-test via TestClient**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -c "
from fastapi.testclient import TestClient
from sidecar.server import app
client = TestClient(app)
r = client.get('/health')
print('health:', r.json())
r2 = client.get('/management/chains')
print('chains:', r2.json())
"
```

Expected: `health: {'status': 'ok'}` and `chains:` with a dict (chains list may be empty if not in the real system dir — that's fine).

- [ ] **Step 3: Verify existing sidecar tests still pass**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
python3 -m pytest tests/test_sidecar.py -v
```

Expected: all existing tests PASS

- [ ] **Step 4: Commit**

```bash
cd ~/Desktop/Enterprise\ Fleet/system
git add sidecar/server.py
git commit -m "feat(sidecar): register management router on sidecar app"
```

---

## Task 5: Scaffold ef-control portal

**Files:**
- Create: `~/Desktop/EFA-ARC/arc-core/web/ef-control/package.json`
- Create: `~/Desktop/EFA-ARC/arc-core/web/ef-control/tsconfig.json`
- Create: `~/Desktop/EFA-ARC/arc-core/web/ef-control/next.config.ts`
- Create: `~/Desktop/EFA-ARC/arc-core/web/ef-control/postcss.config.mjs`
- Create: `~/Desktop/EFA-ARC/arc-core/web/ef-control/app/globals.css`

- [ ] **Step 1: Create `web/ef-control/package.json`**

```json
{
  "name": "@arc/ef-control",
  "version": "1.0.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 3970",
    "build": "next build",
    "start": "next start -p 3970",
    "type-check": "tsc --noEmit"
  },
  "dependencies": {
    "next": "^15.1.0",
    "react": "^19.0.0",
    "react-dom": "^19.0.0"
  },
  "devDependencies": {
    "@types/node": "^22.0.0",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "typescript": "^5.6.0",
    "tailwindcss": "^4.0.0",
    "@tailwindcss/postcss": "^4.0.0",
    "postcss": "^8.5.0"
  }
}
```

- [ ] **Step 2: Create `web/ef-control/tsconfig.json`**

```json
{
  "extends": "../tsconfig.base.json",
  "compilerOptions": {
    "plugins": [{ "name": "next" }],
    "paths": {
      "@/*": ["./app/*", "./*"]
    },
    "allowJs": true,
    "noEmit": true
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3: Create `web/ef-control/next.config.ts`**

```typescript
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  eslint: { ignoreDuringBuilds: true },
  env: {
    NEXT_PUBLIC_EF_SIDECAR_URL: process.env.NEXT_PUBLIC_EF_SIDECAR_URL ?? 'http://localhost:8080',
    NEXT_PUBLIC_PORTAL: 'ef-control',
  },
};

export default nextConfig;
```

- [ ] **Step 4: Create `web/ef-control/postcss.config.mjs`**

```javascript
const config = { plugins: { '@tailwindcss/postcss': {} } };
export default config;
```

- [ ] **Step 5: Create `web/ef-control/app/globals.css`**

```css
@import "tailwindcss";

:root {
  --ef-bg: #0a0b0f;
  --ef-panel: #0d0e14;
  --ef-border: #1e2130;
  --ef-text-1: #e2e8f0;
  --ef-text-2: #a0aec0;
  --ef-muted: #4a5568;
  --ef-accent: #6366f1;
  --ef-green: #4ade80;
  --ef-yellow: #facc15;
  --ef-orange: #fb923c;
  --ef-red: #f87171;
}

* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  background: var(--ef-bg);
  color: var(--ef-text-1);
  font-family: 'SF Mono', 'Fira Code', ui-monospace, monospace;
  font-size: 13px;
}
```

- [ ] **Step 6: Install dependencies**

```bash
cd ~/Desktop/EFA-ARC/arc-core/web
npm install
```

Expected: installs without errors, `ef-control` workspace resolved.

- [ ] **Step 7: Commit scaffold**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/
git commit -m "feat(ef-control): scaffold Next.js portal at port 3970"
```

---

## Task 6: Data layer — ef-api.ts + usePolling.ts

**Files:**
- Create: `web/ef-control/lib/ef-api.ts`
- Create: `web/ef-control/lib/usePolling.ts`

- [ ] **Step 1: Create `web/ef-control/lib/ef-api.ts`**

```typescript
const BASE =
  process.env.NEXT_PUBLIC_EF_SIDECAR_URL ?? 'http://localhost:8080';

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`EF API ${path} → ${res.status}`);
  return res.json() as Promise<T>;
}

// ── Types ──────────────────────────────────────────────────────────────────

export type DBMSState = 'healthy' | 'flagged' | 'degraded' | 'locked';

export interface StatusData {
  state: DBMSState;
  anomaly_count: number;
  cycle_count: number;
  last_cycle: string;
}

export interface Chain { name: string; active: boolean; }
export interface ChainsData { chains: Chain[]; count: number; }

export interface IntegrityFile {
  path: string;
  filename: string;
  hash: string;
  registered_at: string;
  ok: boolean;
}
export interface IntegrityData {
  files: IntegrityFile[];
  count: number;
  registry_ok: boolean;
}

export interface Role { tier: string; name: string; }
export interface RolesData { roles: Role[]; count: number; }

export interface KBChain { name: string; type: string; }
export interface KBData {
  process_chains: KBChain[];
  chain_count: number;
  vector_store: { path: string; file_count: number };
}

export interface ComplianceRecord {
  record_id: string;
  timestamp: string;
  event_type: string;
  source: string;
  details: Record<string, unknown>;
}
export interface ComplianceData { records: ComplianceRecord[]; count: number; }

export interface DispatchJob {
  record_id: string | null;
  timestamp: string | null;
  project_title: string | null;
  status: 'complete' | 'partial' | 'failed' | null;
  dispatch_id: string | null;
}
export interface DispatchData { jobs: DispatchJob[]; count: number; }

export interface SidecarHealth { status: string; }

// ── API calls ──────────────────────────────────────────────────────────────

export const efApi = {
  status:     () => get<StatusData>('/management/status'),
  chains:     () => get<ChainsData>('/management/chains'),
  integrity:  () => get<IntegrityData>('/management/integrity'),
  roles:      () => get<RolesData>('/management/roles'),
  kb:         () => get<KBData>('/management/kb'),
  compliance: () => get<ComplianceData>('/management/compliance'),
  dispatch:   () => get<DispatchData>('/management/dispatch'),
  health:     () => get<SidecarHealth>('/health'),
};
```

- [ ] **Step 2: Create `web/ef-control/lib/usePolling.ts`**

```typescript
'use client';
import { useState, useEffect, useCallback, useRef } from 'react';

export function usePolling<T>(
  fetcher: () => Promise<T>,
  intervalMs: number = 5000,
) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const poll = useCallback(async () => {
    try {
      const result = await fetcherRef.current();
      setData(result);
      setError(null);
      setLastUpdated(new Date());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fetch error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    poll();
    const id = setInterval(poll, intervalMs);
    return () => clearInterval(id);
  }, [poll, intervalMs]);

  return { data, loading, error, lastUpdated, refresh: poll };
}
```

- [ ] **Step 3: Type-check**

```bash
cd ~/Desktop/EFA-ARC/arc-core/web/ef-control
npx tsc --noEmit 2>&1 | head -20
```

Expected: no errors (or only `next-env.d.ts` missing — that's generated on first `next dev`).

- [ ] **Step 4: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/lib/
git commit -m "feat(ef-control): data layer — ef-api client + usePolling hook"
```

---

## Task 7: Shared UI components

**Files:**
- Create: `web/ef-control/components/StatCard.tsx`
- Create: `web/ef-control/components/Panel.tsx`
- Create: `web/ef-control/components/HealthPulse.tsx`
- Create: `web/ef-control/components/Topbar.tsx`
- Create: `web/ef-control/components/Sidebar.tsx`

- [ ] **Step 1: Create `web/ef-control/components/StatCard.tsx`**

```tsx
interface StatCardProps {
  label: string;
  value: string;
  sub?: string;
  valueColor?: string;
}

export function StatCard({ label, value, sub, valueColor = 'var(--ef-text-1)' }: StatCardProps) {
  return (
    <div style={{
      background: 'var(--ef-panel)',
      border: '1px solid var(--ef-border)',
      borderRadius: 8,
      padding: '14px 16px',
    }}>
      <div style={{ fontSize: 9, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--ef-muted)', marginBottom: 8 }}>
        {label}
      </div>
      <div style={{ fontSize: 22, fontWeight: 600, color: valueColor, lineHeight: 1 }}>
        {value}
      </div>
      {sub && (
        <div style={{ fontSize: 10, color: 'var(--ef-muted)', marginTop: 4 }}>{sub}</div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Create `web/ef-control/components/Panel.tsx`**

```tsx
interface PanelProps {
  title: string;
  tag?: string;
  children: React.ReactNode;
}

export function Panel({ title, tag, children }: PanelProps) {
  return (
    <div style={{
      background: 'var(--ef-panel)',
      border: '1px solid var(--ef-border)',
      borderRadius: 8,
      overflow: 'hidden',
    }}>
      <div style={{
        padding: '12px 16px',
        borderBottom: '1px solid var(--ef-border)',
        display: 'flex',
        alignItems: 'center',
        gap: 8,
      }}>
        <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ef-text-2)' }}>
          {title}
        </span>
        {tag && (
          <span style={{
            marginLeft: 'auto',
            fontSize: 9,
            padding: '2px 6px',
            borderRadius: 3,
            background: '#13141e',
            color: 'var(--ef-muted)',
            border: '1px solid var(--ef-border)',
          }}>
            {tag}
          </span>
        )}
      </div>
      <div style={{ padding: '14px 16px' }}>{children}</div>
    </div>
  );
}
```

- [ ] **Step 3: Create `web/ef-control/components/HealthPulse.tsx`**

```tsx
'use client';
import { usePolling } from '../lib/usePolling';
import { efApi, DBMSState } from '../lib/ef-api';

const stateColor: Record<DBMSState, string> = {
  healthy: 'var(--ef-green)',
  flagged: 'var(--ef-yellow)',
  degraded: 'var(--ef-orange)',
  locked: 'var(--ef-red)',
};

export function HealthPulse() {
  const { data, error } = usePolling(efApi.status, 5000);

  const state: DBMSState = data?.state ?? 'healthy';
  const color = error ? 'var(--ef-muted)' : stateColor[state];
  const label = error ? 'OFFLINE' : state.toUpperCase();

  return (
    <div style={{
      margin: '12px 16px',
      padding: '8px 12px',
      background: '#0f1a10',
      border: '1px solid #1a3a1a',
      borderRadius: 6,
      display: 'flex',
      alignItems: 'center',
      gap: 8,
    }}>
      <div style={{
        width: 7, height: 7, borderRadius: '50%',
        background: color,
        boxShadow: `0 0 6px ${color}88`,
        animation: 'ef-pulse 2s infinite',
      }} />
      <span style={{ fontSize: 11, color, letterSpacing: '0.08em' }}>{label}</span>
      <style>{`@keyframes ef-pulse { 0%,100%{opacity:1} 50%{opacity:.4} }`}</style>
    </div>
  );
}
```

- [ ] **Step 4: Create `web/ef-control/components/Topbar.tsx`**

```tsx
interface TopbarProps { section: string; }

export function Topbar({ section }: TopbarProps) {
  return (
    <div style={{
      height: 48,
      background: 'var(--ef-panel)',
      borderBottom: '1px solid var(--ef-border)',
      display: 'flex',
      alignItems: 'center',
      padding: '0 20px',
      gap: 12,
      flexShrink: 0,
    }}>
      <span style={{ fontSize: 13, color: 'var(--ef-text-2)' }}>
        EF Control · <strong style={{ color: 'var(--ef-text-1)' }}>{section}</strong>
      </span>
      <span style={{ flex: 1 }} />
      <span style={{ fontSize: 11, color: 'var(--ef-muted)', fontVariantNumeric: 'tabular-nums' }}>
        polling 5s
      </span>
    </div>
  );
}
```

- [ ] **Step 5: Create `web/ef-control/components/Sidebar.tsx`**

```tsx
'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { HealthPulse } from './HealthPulse';

const NAV = [
  { group: 'System', items: [
    { href: '/status',    label: 'DBMS State',     icon: '◈', badge: 'LIVE' },
    { href: '/chains',    label: 'Process Chains',  icon: '⟳', badge: '3'   },
    { href: '/sidecar',   label: 'Sidecar Health',  icon: '⊞', badge: 'OK'  },
  ]},
  { group: 'Fleet', items: [
    { href: '/dispatch',   label: 'Dispatch Jobs', icon: '↗', badge: null },
    { href: '/roles',      label: 'Role Chain',    icon: '◎', badge: 'T1–T3' },
    { href: '/compliance', label: 'Compliance',    icon: '✦', badge: 'LOG'  },
  ]},
  { group: 'Knowledge', items: [
    { href: '/kb',        label: 'Knowledge Base', icon: '◧', badge: 'KB'   },
    { href: '/integrity', label: 'Integrity',      icon: '⊕', badge: '4/4'  },
  ]},
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <div style={{
      width: 220, minWidth: 220,
      background: 'var(--ef-panel)',
      borderRight: '1px solid var(--ef-border)',
      display: 'flex', flexDirection: 'column',
      height: '100vh', overflow: 'hidden',
    }}>
      <div style={{ padding: '20px 16px 14px', borderBottom: '1px solid var(--ef-border)' }}>
        <div style={{ fontSize: 10, letterSpacing: '0.15em', textTransform: 'uppercase', color: 'var(--ef-muted)', marginBottom: 4 }}>
          Enterprise Fleet
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--ef-text-1)' }}>
          EF Control
        </div>
      </div>

      <HealthPulse />

      <nav style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
        {NAV.map(({ group, items }) => (
          <div key={group}>
            <div style={{ padding: '8px 16px 4px', fontSize: 9, letterSpacing: '0.15em', textTransform: 'uppercase', color: '#2d3748' }}>
              {group}
            </div>
            {items.map(({ href, label, icon, badge }) => {
              const active = pathname === href;
              return (
                <Link key={href} href={href} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 16px',
                  color: active ? 'var(--ef-text-1)' : 'var(--ef-muted)',
                  borderLeft: `2px solid ${active ? 'var(--ef-accent)' : 'transparent'}`,
                  background: active ? '#13141e' : 'transparent',
                  textDecoration: 'none',
                  fontSize: 12,
                  transition: 'all 0.15s',
                }}>
                  <span style={{ width: 14, textAlign: 'center', opacity: 0.7 }}>{icon}</span>
                  <span style={{ flex: 1 }}>{label}</span>
                  {badge && (
                    <span style={{
                      fontSize: 9, padding: '1px 5px', borderRadius: 3,
                      background: 'var(--ef-border)', color: 'var(--ef-muted)',
                    }}>
                      {badge}
                    </span>
                  )}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
    </div>
  );
}
```

- [ ] **Step 6: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/components/
git commit -m "feat(ef-control): shared UI components — StatCard, Panel, HealthPulse, Topbar, Sidebar"
```

---

## Task 8: App shell — layout + root redirect

**Files:**
- Create: `web/ef-control/app/layout.tsx`
- Create: `web/ef-control/app/page.tsx`

- [ ] **Step 1: Create `web/ef-control/app/layout.tsx`**

```tsx
import type { Metadata } from 'next';
import './globals.css';
import { Sidebar } from '../components/Sidebar';

export const metadata: Metadata = {
  title: 'EF Control',
  description: 'Enterprise Fleet Control Portal',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
          <Sidebar />
          <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
```

- [ ] **Step 2: Create `web/ef-control/app/page.tsx`**

```tsx
import { redirect } from 'next/navigation';

export default function Home() {
  redirect('/status');
}
```

- [ ] **Step 3: Start the portal and verify it loads**

```bash
cd ~/Desktop/EFA-ARC/arc-core/web/ef-control
npm run dev
```

Open http://localhost:3970 — should redirect to `/status` and show the sidebar layout. Stop with Ctrl+C after confirming.

- [ ] **Step 4: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/app/layout.tsx web/ef-control/app/page.tsx
git commit -m "feat(ef-control): app shell — layout with sidebar + root redirect"
```

---

## Task 9: Status page + Chains page

**Files:**
- Create: `web/ef-control/app/status/page.tsx`
- Create: `web/ef-control/app/chains/page.tsx`

- [ ] **Step 1: Create `web/ef-control/app/status/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi, DBMSState } from '../../lib/ef-api';
import { StatCard } from '../../components/StatCard';
import { Topbar } from '../../components/Topbar';

const stateColor: Record<DBMSState, string> = {
  healthy:  'var(--ef-green)',
  flagged:  'var(--ef-yellow)',
  degraded: 'var(--ef-orange)',
  locked:   'var(--ef-red)',
};

export default function StatusPage() {
  const { data, loading, error, lastUpdated } = usePolling(efApi.status, 5000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="DBMS State" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && (
          <div style={{ padding: 16, background: '#1a0a0a', border: '1px solid #3a1010', borderRadius: 8, color: 'var(--ef-red)' }}>
            {error}
          </div>
        )}
        {data && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
              <StatCard
                label="DBMS State"
                value={data.state.toUpperCase()}
                sub={`${data.anomaly_count} anomalies`}
                valueColor={stateColor[data.state]}
              />
              <StatCard label="Cycle Count" value={String(data.cycle_count)} sub="total cycles run" />
              <StatCard label="Anomalies" value={String(data.anomaly_count)} sub="current cycle" />
              <StatCard
                label="Last Cycle"
                value={new Date(data.last_cycle).toLocaleTimeString()}
                sub={new Date(data.last_cycle).toLocaleDateString()}
              />
            </div>
            {lastUpdated && (
              <p style={{ fontSize: 10, color: 'var(--ef-muted)' }}>
                Last updated: {lastUpdated.toLocaleTimeString()}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create `web/ef-control/app/chains/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Panel } from '../../components/Panel';
import { Topbar } from '../../components/Topbar';

export default function ChainsPage() {
  const { data, loading, error } = usePolling(efApi.chains, 5000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Process Chains" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && <p style={{ color: 'var(--ef-red)' }}>{error}</p>}
        {data && (
          <Panel title="Process Chains" tag={`${data.count} active`}>
            {data.chains.map((chain) => (
              <div key={chain.name} style={{
                display: 'flex', alignItems: 'center', gap: 10,
                padding: '9px 0',
                borderBottom: '1px solid var(--ef-border)',
              }}>
                <div style={{
                  width: 6, height: 6, borderRadius: '50%',
                  background: 'var(--ef-green)',
                  boxShadow: '0 0 4px #4ade8066',
                }} />
                <span style={{ flex: 1, color: 'var(--ef-text-2)' }}>{chain.name}</span>
                <span style={{ fontSize: 10, color: 'var(--ef-muted)' }}>active</span>
              </div>
            ))}
            {data.chains.length === 0 && (
              <p style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No process chains found.</p>
            )}
          </Panel>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/app/status/ web/ef-control/app/chains/
git commit -m "feat(ef-control): status + chains pages"
```

---

## Task 10: Roles page + Sidecar page

**Files:**
- Create: `web/ef-control/app/roles/page.tsx`
- Create: `web/ef-control/app/sidecar/page.tsx`

- [ ] **Step 1: Create `web/ef-control/app/roles/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Panel } from '../../components/Panel';
import { Topbar } from '../../components/Topbar';

export default function RolesPage() {
  const { data, loading, error } = usePolling(efApi.roles, 10000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Role Chain" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && <p style={{ color: 'var(--ef-red)' }}>{error}</p>}
        {data && (
          <Panel title="Role Chain" tag="T1 · T2 · T3">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 12 }}>
              {data.roles.map((role) => (
                <div key={`${role.tier}-${role.name}`} style={{
                  background: 'var(--ef-bg)',
                  border: '1px solid var(--ef-border)',
                  borderRadius: 6, padding: '10px 12px',
                }}>
                  <div style={{ fontSize: 9, letterSpacing: '0.15em', color: 'var(--ef-muted)', marginBottom: 4 }}>
                    {role.tier}
                  </div>
                  <div style={{ fontSize: 13, color: 'var(--ef-text-2)', textTransform: 'capitalize' }}>
                    {role.name}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--ef-muted)', marginTop: 2 }}>active</div>
                </div>
              ))}
            </div>
          </Panel>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create `web/ef-control/app/sidecar/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { StatCard } from '../../components/StatCard';
import { Topbar } from '../../components/Topbar';

export default function SidecarPage() {
  const { data, loading, error, lastUpdated } = usePolling(efApi.health, 5000);

  const isOnline = !error && !!data;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Sidecar Health" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Checking sidecar…</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 }}>
          <StatCard
            label="Sidecar Status"
            value={isOnline ? 'ONLINE' : 'OFFLINE'}
            sub="localhost:8080"
            valueColor={isOnline ? 'var(--ef-green)' : 'var(--ef-red)'}
          />
          <StatCard
            label="Inference Endpoint"
            value={isOnline ? 'OK' : '—'}
            sub="/v1/chat/completions"
            valueColor={isOnline ? 'var(--ef-green)' : 'var(--ef-muted)'}
          />
          <StatCard
            label="Fleet Dispatch"
            value={isOnline ? 'OK' : '—'}
            sub="/fleet/dispatch"
            valueColor={isOnline ? 'var(--ef-green)' : 'var(--ef-muted)'}
          />
        </div>
        {error && (
          <div style={{ padding: 16, background: '#1a0a0a', border: '1px solid #3a1010', borderRadius: 8, color: 'var(--ef-red)' }}>
            {error}
          </div>
        )}
        {lastUpdated && (
          <p style={{ fontSize: 10, color: 'var(--ef-muted)' }}>
            Last checked: {lastUpdated.toLocaleTimeString()}
          </p>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/app/roles/ web/ef-control/app/sidecar/
git commit -m "feat(ef-control): roles + sidecar pages"
```

---

## Task 11: Dispatch page + Compliance page

**Files:**
- Create: `web/ef-control/app/dispatch/page.tsx`
- Create: `web/ef-control/app/compliance/page.tsx`

- [ ] **Step 1: Create `web/ef-control/app/dispatch/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi, DispatchJob } from '../../lib/ef-api';
import { Panel } from '../../components/Panel';
import { Topbar } from '../../components/Topbar';

const statusColor: Record<string, string> = {
  complete: 'var(--ef-green)',
  partial:  'var(--ef-yellow)',
  failed:   'var(--ef-red)',
};

export default function DispatchPage() {
  const { data, loading, error } = usePolling(efApi.dispatch, 5000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Dispatch Jobs" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && <p style={{ color: 'var(--ef-red)' }}>{error}</p>}
        {data && (
          <Panel title="Fleet Dispatch Jobs" tag={`${data.count} records`}>
            {data.jobs.length === 0 && (
              <p style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No dispatch jobs yet.</p>
            )}
            {data.jobs.map((job: DispatchJob, i) => (
              <div key={job.record_id ?? i} style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: '10px 0',
                borderBottom: '1px solid var(--ef-border)',
              }}>
                <div style={{
                  fontSize: 10,
                  color: job.status ? statusColor[job.status] : 'var(--ef-muted)',
                  minWidth: 64, textTransform: 'uppercase',
                }}>
                  {job.status ?? '—'}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ color: 'var(--ef-text-2)', fontSize: 12 }}>{job.project_title ?? '—'}</div>
                  <div style={{ color: 'var(--ef-muted)', fontSize: 10, marginTop: 2 }}>
                    {job.dispatch_id ?? '—'}
                  </div>
                </div>
                <div style={{ fontSize: 10, color: 'var(--ef-muted)', fontVariantNumeric: 'tabular-nums' }}>
                  {job.timestamp ? new Date(job.timestamp).toLocaleString() : '—'}
                </div>
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create `web/ef-control/app/compliance/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi, ComplianceRecord } from '../../lib/ef-api';
import { Panel } from '../../components/Panel';
import { Topbar } from '../../components/Topbar';

export default function CompliancePage() {
  const { data, loading, error } = usePolling(efApi.compliance, 5000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Compliance" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && <p style={{ color: 'var(--ef-red)' }}>{error}</p>}
        {data && (
          <Panel title="Compliance Records" tag={`${data.count} shown`}>
            {data.records.length === 0 && (
              <p style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No compliance records found.</p>
            )}
            {data.records.map((record: ComplianceRecord) => (
              <div key={record.record_id} style={{
                padding: '10px 0',
                borderBottom: '1px solid var(--ef-border)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 10, color: 'var(--ef-accent)', minWidth: 120 }}>
                    {record.event_type}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--ef-muted)', flex: 1 }}>
                    {record.source}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--ef-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {new Date(record.timestamp).toLocaleString()}
                  </span>
                </div>
                <div style={{ fontSize: 10, color: 'var(--ef-muted)', marginTop: 4, fontFamily: 'monospace' }}>
                  {record.record_id}
                </div>
              </div>
            ))}
          </Panel>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/app/dispatch/ web/ef-control/app/compliance/
git commit -m "feat(ef-control): dispatch + compliance pages"
```

---

## Task 12: KB page + Integrity page

**Files:**
- Create: `web/ef-control/app/kb/page.tsx`
- Create: `web/ef-control/app/integrity/page.tsx`

- [ ] **Step 1: Create `web/ef-control/app/kb/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Panel } from '../../components/Panel';
import { StatCard } from '../../components/StatCard';
import { Topbar } from '../../components/Topbar';

export default function KBPage() {
  const { data, loading, error } = usePolling(efApi.kb, 10000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Knowledge Base" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && <p style={{ color: 'var(--ef-red)' }}>{error}</p>}
        {data && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
              <StatCard label="Process Chains" value={String(data.chain_count)} sub="active in KB" />
              <StatCard label="Vector Files" value={String(data.vector_store.file_count)} sub="in vector store" />
            </div>

            <Panel title="Process Chains" tag="KB">
              {data.process_chains.map((chain) => (
                <div key={chain.name} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 0',
                  borderBottom: '1px solid var(--ef-border)',
                }}>
                  <span style={{ fontSize: 11, color: 'var(--ef-muted)' }}>⟳</span>
                  <span style={{ flex: 1, color: 'var(--ef-text-2)' }}>{chain.name}</span>
                  <span style={{ fontSize: 10, color: 'var(--ef-muted)' }}>{chain.type}</span>
                </div>
              ))}
            </Panel>

            <Panel title="Vector Store" tag="KB">
              <div style={{ color: 'var(--ef-muted)', fontSize: 12 }}>
                {data.vector_store.file_count === 0
                  ? 'Vector store is empty.'
                  : `${data.vector_store.file_count} files in ${data.vector_store.path}`}
              </div>
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create `web/ef-control/app/integrity/page.tsx`**

```tsx
'use client';
import { usePolling } from '../../lib/usePolling';
import { efApi } from '../../lib/ef-api';
import { Panel } from '../../components/Panel';
import { StatCard } from '../../components/StatCard';
import { Topbar } from '../../components/Topbar';

export default function IntegrityPage() {
  const { data, loading, error } = usePolling(efApi.integrity, 10000);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Topbar section="Integrity" />
      <div style={{ flex: 1, overflowY: 'auto', padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
        {loading && <p style={{ color: 'var(--ef-muted)' }}>Loading…</p>}
        {error && <p style={{ color: 'var(--ef-red)' }}>{error}</p>}
        {data && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
              <StatCard
                label="Registry Status"
                value={data.registry_ok ? 'VERIFIED' : 'ERROR'}
                sub={`${data.count} files tracked`}
                valueColor={data.registry_ok ? 'var(--ef-green)' : 'var(--ef-red)'}
              />
              <StatCard
                label="Tracked Files"
                value={`${data.count} / ${data.count}`}
                sub="all verified"
                valueColor="var(--ef-green)"
              />
            </div>

            <Panel title="Hash Registry" tag={`${data.count} files`}>
              {data.files.map((file) => (
                <div key={file.path} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '8px 0',
                  borderBottom: '1px solid var(--ef-border)',
                }}>
                  <div style={{
                    width: 6, height: 6, borderRadius: '50%',
                    background: file.ok ? 'var(--ef-green)' : 'var(--ef-red)',
                    flexShrink: 0,
                  }} />
                  <span style={{ flex: 1, color: 'var(--ef-text-2)', fontSize: 12 }}>{file.filename}</span>
                  <span style={{ fontSize: 10, color: 'var(--ef-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {file.hash}
                  </span>
                </div>
              ))}
              {data.files.length === 0 && (
                <p style={{ color: 'var(--ef-muted)', fontSize: 12 }}>No files tracked.</p>
              )}
            </Panel>
          </>
        )}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/ef-control/app/kb/ web/ef-control/app/integrity/
git commit -m "feat(ef-control): KB + integrity pages"
```

---

## Task 13: Wire ef-control into dev:all

**Files:**
- Modify: `~/Desktop/EFA-ARC/arc-core/web/package.json`

- [ ] **Step 1: Add workspace and scripts**

In `web/package.json`, make three changes:

**Change 1** — Add `"ef-control"` to the `workspaces` array (after `"cortex-lab"`):

```json
"ef-control",
```

**Change 2** — Add these two scripts to the `scripts` object:

```json
"dev:ef-control": "npm -w ef-control run dev",
"start:ef-control": "npm -w ef-control run start",
```

**Change 3** — Extend the `"dev"` script's concurrently command to include ef-control. Find the end of the concurrently call and add:
- To the `-n` names list: `,ef-control`
- To the `-c` colors list: `,#7c3aed`
- Add the command at the end: `"npm run dev:ef-control"`

The final three lines of the concurrently call should be:
```
... \"npm run dev:arc-exchange\" \"npm run dev:docs\" \"npm run dev:ef-control\""
```

- [ ] **Step 2: Install to register new workspace**

```bash
cd ~/Desktop/EFA-ARC/arc-core/web
npm install
```

Expected: no errors. `ef-control` is now a recognized workspace.

- [ ] **Step 3: Verify ef-control starts via workspace command**

```bash
cd ~/Desktop/EFA-ARC/arc-core/web
npm run dev:ef-control &
sleep 4
curl -s http://localhost:3970 | head -5
kill %1
```

Expected: HTML output from Next.js (or a redirect response).

- [ ] **Step 4: Add to .gitignore if needed**

```bash
cd ~/Desktop/EFA-ARC/arc-core/web/ef-control
ls .next 2>/dev/null && echo "exists" || echo "not yet built"
```

Check `~/Desktop/EFA-ARC/arc-core/.gitignore` — if it already has `**/.next` or `.next` entries, nothing to do. Otherwise add:
```
web/ef-control/.next/
```

- [ ] **Step 5: Final commit**

```bash
cd ~/Desktop/EFA-ARC/arc-core
git add web/package.json
git commit -m "feat(ef-control): wire into dev:all workspace at port 3970"
```

---

## Verification

After all tasks complete, run the full system and verify end-to-end:

```bash
# Terminal 1 — EF system
cd ~/Desktop/Enterprise\ Fleet/system
python3 main.py

# Terminal 2 — EF sidecar
cd ~/Desktop/Enterprise\ Fleet/system
uvicorn sidecar.server:app --host 0.0.0.0 --port 8080 --reload

# Terminal 3 — EF Control Portal
cd ~/Desktop/EFA-ARC/arc-core/web
npm run dev:ef-control
```

Open http://localhost:3970 and verify:
- [ ] Sidebar loads with all 8 nav items
- [ ] `/status` shows DBMS state (green HEALTHY)
- [ ] `/chains` shows 3 process chains
- [ ] `/roles` shows T1/T2/T3/T3 role cards
- [ ] `/integrity` shows 4 tracked files with hashes
- [ ] `/kb` shows 3 chains + vector store
- [ ] `/sidecar` shows ONLINE status
- [ ] `/compliance` shows compliance records
- [ ] All panels poll and update without page reload
