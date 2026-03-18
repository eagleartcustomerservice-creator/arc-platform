# ARC Platform Architecture

## Overview

ARC is a monorepo with a Fastify backend and multiple Next.js frontend portals sharing a SQLite database and common type system.

## Directory Structure

```
arc-platform/
├── src/                    # Backend (Fastify 5 + TypeScript)
│   ├── routes/             # API route handlers
│   ├── services/           # Business logic services
│   ├── cortex/             # Cortex AI subsystem
│   │   ├── kernel/         # Capability registry, execution bus, policy gate
│   │   ├── brain/          # Intent routing, task planning, execution
│   │   ├── governance/     # Policy engine, audit spine, tool invoker
│   │   ├── memory/         # Memory storage and retrieval
│   │   ├── knowledge/      # Knowledge graph
│   │   └── adapters/       # External integrations (LLM, Gmail, etc.)
│   ├── cms/kernel/         # Color management (LUTs, proofing, halftoning)
│   ├── auth/               # JWT + CBAC authentication
│   └── trust/              # Provenance and forensic analysis
├── packages/
│   ├── efos/               # EFOS RIP engine
│   │   ├── src/efos/rip/   # Screening, dithering, tile generation
│   │   ├── src/efos/cmm/   # LCMS2 color management adapter
│   │   └── src/routes/     # Eagle print + config routes
│   └── shared/             # Shared types and utilities
├── web/                    # Frontend portals (Next.js 15 + React 19)
│   ├── cortex/             # Cortex AI portal (port 3960)
│   ├── cortex-lab/         # Cortex Lab (port 3965)
│   ├── chroma-portal/      # Chroma Master Studio (port 3970)
│   ├── eagle-portal/       # Eagle production portal (port 3980)
│   ├── eagle-customer/     # Customer portal
│   ├── marketplace/        # Discovery + gallery
│   └── shared/             # Shared components, hooks, API client
├── db/migrations/          # SQLite migrations (numbered, sequential)
├── data/icc/               # ICC color profiles
└── infra/                  # Kubernetes + CI/CD
```

## Key Patterns

- **Route registration:** Fastify plugins registered in `src/server.ts`
- **Service decoration:** Services decorated at root scope for cross-plugin visibility
- **Auth:** JWT tokens with Capability-Based Access Control (160+ capabilities)
- **Database:** SQLite with WAL mode, migrations run on boot
- **API client:** Shared typed client at `web/shared/lib/api-client.ts`

## Subsystems

### Cortex AI
Autonomous AI system with kernel (capability registry + execution bus), brain (intent routing + task planning), and governance (policy enforcement + audit trail).

### EFOS RIP
Deterministic raster image processor: color transform (LCMS2) → per-channel screening → tile generation. 8-gate policy enforcement ensures sealed color transforms.

### Chroma Master Studio
GPU-accelerated editor: 47 WebGL shaders in a multi-pass FBO chain, IndexedDB session persistence, ONNX-based subject detection.

### Trust Chain
AIx authenticity scoring → fingerprint stack → blockchain attestation → policy enforcement.
