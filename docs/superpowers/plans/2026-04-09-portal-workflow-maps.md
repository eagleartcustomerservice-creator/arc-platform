# Portal Workflow Maps — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Workflows section to the ARC Platform Guide (port 4041) with visual SVG workflow diagrams for every major portal.

**Architecture:** New `scripts/workflow-data.mjs` defines all 12 portals and their ~28 workflows as structured data. `scripts/serve-docs.mjs` gains a `linearWorkflowSvg()` helper, 7 hand-crafted node-map SVG functions, two page renderers, and two new routes. Nav and CSS also updated inline.

**Tech Stack:** Node.js ESM, raw SVG, single-file HTTP server pattern (no build step)

---

## File Map

| File | Change |
|---|---|
| `scripts/workflow-data.mjs` | **Create** — PORTALS array with all portal + workflow metadata |
| `scripts/serve-docs.mjs` | **Modify** — import, CSS, nav, SVG functions, page renderers, routes |

---

## Task 1: Create `scripts/workflow-data.mjs`

**Files:**
- Create: `scripts/workflow-data.mjs`

- [ ] **Step 1: Write the file**

```js
// scripts/workflow-data.mjs
// Portal workflow definitions for /workflows pages in the ARC Platform Guide.
// Each portal has an id, cluster info, port, description, and a workflows array.
// Linear workflows include a steps[] array (rendered by linearWorkflowSvg).
// Node-map workflows reference an svgFn string (called from WORKFLOW_NODE_MAP_SVGS in serve-docs.mjs).

export const PORTALS = [

  // ── EAGLE + EFOS ────────────────────────────────────────────────────────────
  {
    id: 'eagle-customer',
    label: 'Eagle Customer',
    cluster: 'EAGLE + EFOS',
    clusterColor: '#f59e0b',
    port: 3800,
    desc: 'Customer-facing print ordering portal. Collectors and print buyers configure, proof, and order fine art prints from the ARC catalog.',
    workflows: [
      {
        id: 'print-order',
        name: 'Print Order',
        type: 'linear',
        stepCount: '6 steps',
        desc: 'Full order flow from art upload through checkout to production handoff. Blue = customer action, green = production.',
        steps: [
          { label: 'Upload',      sub: 'Art files + metadata',   role: 'user' },
          { label: 'Configure',   sub: 'Size, medium, framing',  role: 'user' },
          { label: 'Soft Proof',  sub: 'ICC preview + approve',  role: 'user' },
          { label: 'Checkout',    sub: 'Payment + address',      role: 'user' },
          { label: 'Production',  sub: 'Eagle Portal queued',    role: 'production' },
          { label: 'Fulfilled',   sub: 'Shipped + tracking',     role: 'production' },
        ],
      },
      {
        id: 'reorder',
        name: 'Reorder',
        type: 'linear',
        stepCount: '3 steps',
        desc: 'Re-purchase a previously configured print without re-uploading or re-proofing.',
        steps: [
          { label: 'Order History', sub: 'Select past order',   role: 'user' },
          { label: 'Confirm',       sub: 'Address + payment',   role: 'user' },
          { label: 'Production',    sub: 'Eagle Portal queued', role: 'production' },
        ],
      },
      {
        id: 'order-tracking',
        name: 'Order Tracking',
        type: 'linear',
        stepCount: '4 steps',
        desc: 'Monitor an active order from production queue through fulfillment.',
        steps: [
          { label: 'View Order',  sub: 'Order detail page',       role: 'user' },
          { label: 'Queued',      sub: 'Awaiting production',      role: 'system' },
          { label: 'Printing',    sub: 'EFOS RIP + print',         role: 'production' },
          { label: 'Shipped',     sub: 'Carrier tracking active',  role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'eagle-portal',
    label: 'Eagle Portal',
    cluster: 'EAGLE + EFOS',
    clusterColor: '#f59e0b',
    port: 3700,
    desc: 'Production floor portal for print operators. Manages the full print job lifecycle from RIP processing through quality control and fulfillment.',
    workflows: [
      {
        id: 'print-job',
        name: 'Print Job',
        type: 'node-map',
        stepCount: 'with QC loop',
        desc: 'Full production lifecycle: RIP processing, printing, QC inspection, and reject/reprint loop.',
        svgFn: 'eaglePortalPrintJobSvg',
      },
      {
        id: 'provider-job',
        name: 'Provider Job',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Dispatching a job to an external print provider and confirming receipt.',
        steps: [
          { label: 'Job Received',    sub: 'From print queue',       role: 'system' },
          { label: 'Assign Provider', sub: 'Select facility',        role: 'user' },
          { label: 'Job Sent',        sub: 'Provider API call',      role: 'system' },
          { label: 'Confirm Receipt', sub: 'Provider acknowledges',  role: 'system' },
          { label: 'Fulfilled',       sub: 'Shipped to customer',    role: 'production' },
        ],
      },
      {
        id: 'qc-review',
        name: 'QC Review',
        type: 'linear',
        stepCount: '4 steps',
        desc: 'Inspector review of a completed print — pass to ship or flag for reprint.',
        steps: [
          { label: 'Print Complete', sub: 'Job finished',          role: 'production' },
          { label: 'QC Inspection',  sub: 'Visual + spec check',   role: 'user' },
          { label: 'Decision',       sub: 'Pass or reject',        role: 'user' },
          { label: 'Ship / Reprint', sub: 'Routed accordingly',    role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'eagle-merch',
    label: 'Eagle Merch',
    cluster: 'EAGLE + EFOS',
    clusterColor: '#f59e0b',
    port: 3850,
    desc: 'Merchandise ordering portal. Customers design and order branded merchandise powered by the Eagle production pipeline.',
    workflows: [
      {
        id: 'merch-order',
        name: 'Merch Order',
        type: 'linear',
        stepCount: '6 steps',
        desc: 'Browse catalog, customize in Design Studio, configure, and submit to production.',
        steps: [
          { label: 'Browse',        sub: 'Catalog + filters',    role: 'user' },
          { label: 'Design Studio', sub: 'Customize product',    role: 'user' },
          { label: 'Configure',     sub: 'Size, qty, color',     role: 'user' },
          { label: 'Checkout',      sub: 'Payment + address',    role: 'user' },
          { label: 'Production',    sub: 'Merch job queued',     role: 'production' },
          { label: 'Fulfilled',     sub: 'Shipped + tracking',   role: 'production' },
        ],
      },
    ],
  },

  // ── Chroma ──────────────────────────────────────────────────────────────────
  {
    id: 'chroma-studio',
    label: 'Chroma Studio',
    cluster: 'Chroma',
    clusterColor: '#ec4899',
    port: 3500,
    desc: 'Operator-only professional capture-to-master pipeline: session scheduling, 30+ image editing tools, LUT baking, soft proofing, fingerprint verification, and optical certification.',
    workflows: [
      {
        id: 'capture-session',
        name: 'Capture Session',
        type: 'node-map',
        stepCount: 'with QA hold',
        desc: 'Full session lifecycle from scheduling through raw ingest to the QA gate and mastering handoff.',
        svgFn: 'chromaStudioCaptureSessionSvg',
      },
      {
        id: 'optical-certification',
        name: 'Optical Certification',
        type: 'node-map',
        stepCount: 'pass / fail branch',
        desc: 'Fingerprint verification, AIx authenticity scoring, and color transform lock — resulting in a certified master asset or a rejection.',
        svgFn: 'chromaStudioOpticalCertSvg',
      },
      {
        id: 'lut-bake-export',
        name: 'LUT Bake + Export',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'From draft LUT through final bake to soft proof and export into master_assets.',
        steps: [
          { label: 'Draft LUT',  sub: '17-node initial bake',    role: 'user' },
          { label: 'Review',     sub: 'Soft proof preview',      role: 'user' },
          { label: 'Final LUT',  sub: '33-node production bake', role: 'system' },
          { label: 'Soft Proof', sub: 'ICC render + approve',    role: 'user' },
          { label: 'Export',     sub: 'Sealed → master_assets',  role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'chroma-artist',
    label: 'Chroma Artist',
    cluster: 'Chroma',
    clusterColor: '#ec4899',
    port: 3510,
    desc: 'Artist-facing digital painting environment: full-screen canvas, 10 core tools, layer compositing, HSB color panel, auto-save via IndexedDB, and version history.',
    workflows: [
      {
        id: 'painting-session',
        name: 'Painting Session',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'A complete digital painting session from canvas open through version history to submission.',
        steps: [
          { label: 'Open Canvas', sub: 'New or load draft',          role: 'user' },
          { label: 'Paint',       sub: '10 tools + layer compose',   role: 'user' },
          { label: 'Auto-save',   sub: 'IndexedDB checkpoint',       role: 'system' },
          { label: 'Version',     sub: 'Snapshot + name',            role: 'user' },
          { label: 'Submit',      sub: 'Send to review queue',       role: 'production' },
        ],
      },
    ],
  },

  // ── Cortex ──────────────────────────────────────────────────────────────────
  {
    id: 'admin-console',
    label: 'Admin Console',
    cluster: 'Cortex',
    clusterColor: '#00d4ff',
    port: 3600,
    desc: 'Platform administration: user and capability management, IP whitelist enforcement, session monitoring, audit log review, and system diagnostics.',
    workflows: [
      {
        id: 'user-provisioning',
        name: 'User Provisioning',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Create a new platform user and set their identity type, role, and CBAC capabilities.',
        steps: [
          { label: 'Create Account', sub: 'Email + identity type',   role: 'user' },
          { label: 'Assign Role',    sub: 'Operator / Admin / etc.', role: 'user' },
          { label: 'Set Caps',       sub: 'CBAC capability grants',  role: 'user' },
          { label: 'Send Invite',    sub: 'Email + temp password',   role: 'system' },
          { label: 'Active',         sub: 'User logs in + resets',   role: 'production' },
        ],
      },
      {
        id: 'cbac-assignment',
        name: 'CBAC Assignment',
        type: 'linear',
        stepCount: '5 steps',
        desc: "Review and update a user's capability-based access control grants.",
        steps: [
          { label: 'Select User',  sub: 'Search by name / email',  role: 'user' },
          { label: 'Current Caps', sub: 'View granted caps',       role: 'system' },
          { label: 'Edit Grants',  sub: 'Add / revoke caps',       role: 'user' },
          { label: 'Review',       sub: 'Confirm changes',         role: 'user' },
          { label: 'Saved',        sub: 'Audit log entry written', role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'cortex-ai',
    label: 'Cortex AI',
    cluster: 'Cortex',
    clusterColor: '#00d4ff',
    port: 3960,
    desc: 'AI orchestration shell. Operators interact with autonomous agents via natural language; agents access the tool registry, capability-gated execution, and the SOC2 audit log.',
    workflows: [
      {
        id: 'chat-session',
        name: 'Chat Session',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'An operator prompt flows through auth, LLM, optional tool call, and back to the shell.',
        steps: [
          { label: 'Open Shell',   sub: 'Cortex AI :3960',       role: 'user' },
          { label: 'Auth Check',   sub: 'JWT + CBAC verify',     role: 'system' },
          { label: 'Prompt',       sub: 'Natural language input', role: 'user' },
          { label: 'LLM Response', sub: 'Claude generates reply', role: 'system' },
          { label: 'Output',       sub: 'Streamed to shell',     role: 'production' },
        ],
      },
      {
        id: 'agent-dispatch',
        name: 'Agent Dispatch',
        type: 'node-map',
        stepCount: 'tool + cap path',
        desc: 'When a response requires a tool call: intent parsing, agent selection, tool registry lookup, capability check, execution, and audit log write.',
        svgFn: 'cortexAiAgentDispatchSvg',
      },
    ],
  },

  // ── Commerce / Trust ─────────────────────────────────────────────────────────
  {
    id: 'marketplace',
    label: 'Marketplace',
    cluster: 'Commerce',
    clusterColor: '#8b5cf6',
    port: 3100,
    desc: "ARC's primary art marketplace. Collectors browse, discover, wishlist, and purchase certified artworks. Purchases feed into the Eagle print production pipeline.",
    workflows: [
      {
        id: 'discover-collect',
        name: 'Discover + Collect',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Browse and discover artworks, add to wishlist or cart, and proceed to checkout.',
        steps: [
          { label: 'Browse',       sub: 'Search + filter grid',    role: 'user' },
          { label: 'Asset Detail', sub: 'Provenance + price',      role: 'user' },
          { label: 'Wishlist',     sub: 'Save for later',          role: 'user' },
          { label: 'Add to Cart',  sub: 'Select print options',    role: 'user' },
          { label: 'Checkout',     sub: 'Payment + ship address',  role: 'production' },
        ],
      },
      {
        id: 'checkout',
        name: 'Checkout',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Cart review through payment confirmation and production handoff.',
        steps: [
          { label: 'Cart Review', sub: 'Items + pricing',       role: 'user' },
          { label: 'Shipping',    sub: 'Address + method',      role: 'user' },
          { label: 'Payment',     sub: 'Card / wallet',         role: 'user' },
          { label: 'Confirmed',   sub: 'Order ID issued',       role: 'system' },
          { label: 'Production',  sub: 'Eagle Portal queued',   role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'artist-portal',
    label: 'Artist Portal',
    cluster: 'Commerce',
    clusterColor: '#8b5cf6',
    port: 3200,
    desc: 'Artist-facing dashboard for asset uploads, optical certification requests, metadata editing, rights configuration, edition management, and revenue tracking.',
    workflows: [
      {
        id: 'asset-upload',
        name: 'Asset Upload',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Upload art files, add metadata, configure rights, and submit for operator review.',
        steps: [
          { label: 'Upload Files', sub: 'Hi-res + supporting',    role: 'user' },
          { label: 'Metadata',     sub: 'Title, medium, era',     role: 'user' },
          { label: 'Rights',       sub: 'License + restrictions', role: 'user' },
          { label: 'Submit',       sub: 'Send to review queue',   role: 'user' },
          { label: 'Published',    sub: 'Operator approved',      role: 'production' },
        ],
      },
      {
        id: 'certification-request',
        name: 'Certification Request',
        type: 'node-map',
        stepCount: 'approved / rejected',
        desc: 'Submit an asset for optical certification — fingerprint, AIx score, operator review, then master_assets or rejection.',
        svgFn: 'artistPortalCertificationRequestSvg',
      },
      {
        id: 'edition-setup',
        name: 'Edition Setup',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Configure a limited or open edition for a certified asset and publish it to the marketplace.',
        steps: [
          { label: 'Select Asset', sub: 'Certified master only',  role: 'user' },
          { label: 'Edition Size', sub: 'Limited or open',        role: 'user' },
          { label: 'Set Price',    sub: 'USD per print',          role: 'user' },
          { label: 'Rights',       sub: 'Configure entitlements', role: 'user' },
          { label: 'Publish',      sub: 'Live on marketplace',    role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'arc-exchange',
    label: 'Arc Exchange',
    cluster: 'Commerce',
    clusterColor: '#8b5cf6',
    port: 4400,
    desc: 'Fractional fine art marketplace. Investors buy, sell, and trade fractional shares in museum-grade artworks with real-time order books, governance voting, and dividend distributions.',
    workflows: [
      {
        id: 'ipo-participation',
        name: 'IPO Participation',
        type: 'node-map',
        stepCount: 'funded / refunded',
        desc: 'Browse active funding rounds, place a buy order at the fixed IPO price, and wait for the funding period to resolve.',
        svgFn: 'arcExchangeIpoSvg',
      },
      {
        id: 'secondary-trade',
        name: 'Secondary Trade',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Place a limit or market order on the live order book for a fully-funded artwork listing.',
        steps: [
          { label: 'Trade Page',  sub: 'Select listing',      role: 'user' },
          { label: 'Order Book',  sub: 'Review bids + asks',  role: 'user' },
          { label: 'Place Order', sub: 'Limit or market',     role: 'user' },
          { label: 'Confirm',     sub: '2.5% fee preview',    role: 'user' },
          { label: 'Matched',     sub: 'Executed or in book', role: 'production' },
        ],
      },
      {
        id: 'governance-vote',
        name: 'Governance Vote',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Vote on an active shareholder proposal — voting power is proportional to holdings.',
        steps: [
          { label: 'Governance', sub: 'Active proposals tab',    role: 'user' },
          { label: 'Select',     sub: 'Open proposal card',      role: 'user' },
          { label: 'Review',     sub: 'Terms + current votes',   role: 'user' },
          { label: 'Cast Vote',  sub: 'For / Against / Abstain', role: 'user' },
          { label: 'Quorum',     sub: 'Tallied on expiry',       role: 'production' },
        ],
      },
    ],
  },

  {
    id: 'licensing-portal',
    label: 'Licensing Portal',
    cluster: 'Commerce',
    clusterColor: '#8b5cf6',
    port: 4200,
    desc: 'Deal room for license negotiations: draft terms, counterparty review, e-signature orchestration, and rights ledger entry.',
    workflows: [
      {
        id: 'deal-room',
        name: 'Deal Room',
        type: 'node-map',
        stepCount: 'negotiation loop',
        desc: 'Open a deal room, draft licensing terms, iterate with counterparty, and reach agreement.',
        svgFn: 'licensingPortalDealRoomSvg',
      },
      {
        id: 'e-sign-ledger',
        name: 'E-Sign + Ledger',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'From signed agreement to an immutable rights ledger entry and active entitlement.',
        steps: [
          { label: 'Agreement',    sub: 'Deal terms finalized',   role: 'system' },
          { label: 'E-Sign Req',   sub: 'DocuSign / native',      role: 'system' },
          { label: 'Parties Sign', sub: 'Both sides sign',        role: 'user' },
          { label: 'Ledger Entry', sub: 'Append-only rights log', role: 'production' },
          { label: 'Active',       sub: 'Entitlement live',       role: 'production' },
        ],
      },
    ],
  },

  // ── Platform ─────────────────────────────────────────────────────────────────
  {
    id: 'developer-portal',
    label: 'Developer Portal',
    cluster: 'Platform',
    clusterColor: '#94a3b8',
    port: 4100,
    desc: 'API key management, webhook subscriptions, rate limit monitoring, and developer tier quota tracking for third-party integrators.',
    workflows: [
      {
        id: 'api-key-setup',
        name: 'API Key Setup',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Register as a developer, choose a subscription tier, generate an API key, and make your first call.',
        steps: [
          { label: 'Register',     sub: 'Developer account',   role: 'user' },
          { label: 'Choose Tier',  sub: 'Free / Starter / Pro', role: 'user' },
          { label: 'Generate Key', sub: 'API key issued',      role: 'system' },
          { label: 'Copy Key',     sub: 'Store securely',      role: 'user' },
          { label: 'Test Call',    sub: 'GET /v1/health',      role: 'production' },
        ],
      },
      {
        id: 'webhook-config',
        name: 'Webhook Config',
        type: 'linear',
        stepCount: '5 steps',
        desc: 'Create a webhook endpoint, subscribe to events, verify the HMAC handshake, and go live.',
        steps: [
          { label: 'Add Endpoint',  sub: 'HTTPS URL',            role: 'user' },
          { label: 'Select Events', sub: 'order.created etc.',   role: 'user' },
          { label: 'Set Secret',    sub: 'HMAC signing key',     role: 'user' },
          { label: 'Verify',        sub: 'Test delivery + 200',  role: 'system' },
          { label: 'Active',        sub: 'Events streaming',     role: 'production' },
        ],
      },
    ],
  },
];
```

- [ ] **Step 2: Verify the module imports cleanly**

```bash
cd /Users/marshallnorriscott/Desktop/EFA-ARC/arc-core
node --input-type=module -e "
import('./scripts/workflow-data.mjs').then(m => {
  const total = m.PORTALS.reduce((n, p) => n + p.workflows.length, 0);
  console.log(m.PORTALS.length + ' portals, ' + total + ' workflows — OK');
}).catch(e => { console.error(e); process.exit(1); });
"
```

Expected output: `12 portals, 28 workflows — OK`

- [ ] **Step 3: Commit**

```bash
git add scripts/workflow-data.mjs
git commit -m "feat(guide): add workflow-data.mjs with 12 portals and 28 workflows"
```

---

## Task 2: Add CSS + import to serve-docs.mjs

**Files:**
- Modify: `scripts/serve-docs.mjs` (lines 14, 414–416)

- [ ] **Step 1: Add the import** — insert after the last existing import (line 14, after `import { createRequire } from 'node:module';`)

```js
import { PORTALS } from './workflow-data.mjs';
```

The file currently has these imports at lines 10–14:
```js
import { createServer }                                    from 'node:http';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative, basename, extname, dirname }     from 'node:path';
import { fileURLToPath }                                   from 'node:url';
import { createRequire }                                   from 'node:module';
```

Use Edit to insert after line 14:

old_string:
```
import { createRequire }                                   from 'node:module';
```
new_string:
```
import { createRequire }                                   from 'node:module';
import { PORTALS }                                         from './workflow-data.mjs';
```

- [ ] **Step 2: Add workflow CSS** — insert before the closing backtick of the CSS string (line 416, currently `.tool-key { ... }\n\``)

old_string:
```
.tool-key { font-family: monospace; font-size: .63rem; background: var(--panel); border: 1px solid var(--dim); border-radius: 3px; padding: 1px 5px; color: var(--text); flex-shrink: 0; }
`;
```

new_string:
```
.tool-key { font-family: monospace; font-size: .63rem; background: var(--panel); border: 1px solid var(--dim); border-radius: 3px; padding: 1px 5px; color: var(--text); flex-shrink: 0; }

/* ── Workflows pages ── */
.wf-page { max-width: 1000px; margin: 0 auto; padding: 36px 40px 80px; }
.wf-page-hdr { margin-bottom: 32px; }
.wf-page-hdr h1 { font-size: 1.6rem; font-weight: 800; letter-spacing: -.025em; margin-bottom: 6px; }
.wf-page-hdr p { font-size: .87rem; color: var(--muted); }
.wf-portal-badge { display: inline-flex; align-items: center; font-size: .65rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; padding: 3px 10px; border-radius: 4px; margin-bottom: 8px; }
.wf-portal-title { font-size: 1.5rem; font-weight: 800; letter-spacing: -.02em; margin-bottom: 6px; }
.wf-portal-desc { font-size: .87rem; color: var(--muted); margin-bottom: 20px; line-height: 1.6; }
.wf-toc { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 28px; }
.wf-toc-chip { font-size: .75rem; padding: 4px 12px; background: var(--panel); border: 1px solid var(--border); border-radius: 20px; color: var(--muted); }
.wf-toc-chip:hover { border-color: var(--accent); color: var(--accent2); }
.wf-block { margin-bottom: 20px; background: var(--panel); border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.wf-block-hdr { display: flex; align-items: center; gap: 10px; padding: 12px 20px; border-bottom: 1px solid var(--border); }
.wf-block-name { font-size: .9rem; font-weight: 700; }
.wf-block-type { font-size: .65rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--dim); margin-left: auto; }
.wf-block-desc { padding: 10px 20px; font-size: .82rem; color: var(--muted); line-height: 1.6; border-bottom: 1px solid var(--border); }
.wf-block-diagram { padding: 20px; background: #111827; overflow-x: auto; }
.wf-block-diagram svg { display: block; width: 100%; height: auto; }
.wf-index-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
.wf-index-card { display: block; background: var(--panel); border: 1px solid var(--border); border-top: 3px solid transparent; border-radius: 12px; padding: 18px 20px; transition: border-color .15s; }
.wf-index-card:hover { border-color: var(--accent); background: var(--faint); }
.wf-index-card-cluster { font-size: .65rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; margin-bottom: 4px; }
.wf-index-card-name { font-size: .95rem; font-weight: 700; margin-bottom: 2px; }
.wf-index-card-port { font-family: monospace; font-size: .68rem; color: var(--dim); margin-bottom: 8px; }
.wf-index-card-desc { font-size: .8rem; color: var(--muted); line-height: 1.55; margin-bottom: 10px; }
.wf-index-card-count { font-size: .72rem; color: var(--dim); }
.wf-nav-cluster { padding: 5px 24px 1px; font-size: .6rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
`;
```

- [ ] **Step 3: Verify the server starts** (smoke test — no routes yet)

```bash
pkill -f "serve-docs.mjs" 2>/dev/null; sleep 1
node scripts/serve-docs.mjs &
sleep 2
curl -s -o /dev/null -w '%{http_code}' http://localhost:4041/
kill %1
```

Expected: `200`

- [ ] **Step 4: Commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add workflow CSS and workflow-data import to serve-docs.mjs"
```

---

## Task 3: Add Workflows nav section to `buildSidebar()`

**Files:**
- Modify: `scripts/serve-docs.mjs` (buildSidebar function, ~line 431)

The current nav `visSec` ends with:
```
      <a class="vis-link" href="/connections" data-path="/connections">Connections</a>
    </div>`;
```

- [ ] **Step 1: Replace that closing** to add the Workflows section

old_string:
```
      <a class="vis-link" href="/connections" data-path="/connections">Connections</a>
    </div>`;
```

new_string:
```
      <a class="vis-link" href="/connections" data-path="/connections">Connections</a>
      <a class="vis-link" href="/workflows" data-path="/workflows">Workflows</a>
      <div class="wf-nav-cluster" style="color:#f59e0b">EAGLE + EFOS</div>
      <a class="vis-link" href="/workflows/eagle-customer" data-path="/workflows/eagle-customer" style="padding-left:44px;font-size:.73rem">Eagle Customer</a>
      <a class="vis-link" href="/workflows/eagle-portal"   data-path="/workflows/eagle-portal"   style="padding-left:44px;font-size:.73rem">Eagle Portal</a>
      <a class="vis-link" href="/workflows/eagle-merch"    data-path="/workflows/eagle-merch"    style="padding-left:44px;font-size:.73rem">Eagle Merch</a>
      <div class="wf-nav-cluster" style="color:#ec4899">Chroma</div>
      <a class="vis-link" href="/workflows/chroma-studio"  data-path="/workflows/chroma-studio"  style="padding-left:44px;font-size:.73rem">Chroma Studio</a>
      <a class="vis-link" href="/workflows/chroma-artist"  data-path="/workflows/chroma-artist"  style="padding-left:44px;font-size:.73rem">Chroma Artist</a>
      <div class="wf-nav-cluster" style="color:#00d4ff">Cortex</div>
      <a class="vis-link" href="/workflows/admin-console"  data-path="/workflows/admin-console"  style="padding-left:44px;font-size:.73rem">Admin Console</a>
      <a class="vis-link" href="/workflows/cortex-ai"      data-path="/workflows/cortex-ai"      style="padding-left:44px;font-size:.73rem">Cortex AI</a>
      <div class="wf-nav-cluster" style="color:#8b5cf6">Commerce</div>
      <a class="vis-link" href="/workflows/marketplace"    data-path="/workflows/marketplace"    style="padding-left:44px;font-size:.73rem">Marketplace</a>
      <a class="vis-link" href="/workflows/artist-portal"  data-path="/workflows/artist-portal"  style="padding-left:44px;font-size:.73rem">Artist Portal</a>
      <a class="vis-link" href="/workflows/arc-exchange"   data-path="/workflows/arc-exchange"   style="padding-left:44px;font-size:.73rem">Arc Exchange</a>
      <a class="vis-link" href="/workflows/licensing-portal" data-path="/workflows/licensing-portal" style="padding-left:44px;font-size:.73rem">Licensing Portal</a>
      <div class="wf-nav-cluster" style="color:#94a3b8">Platform</div>
      <a class="vis-link" href="/workflows/developer-portal" data-path="/workflows/developer-portal" style="padding-left:44px;font-size:.73rem">Developer Portal</a>
    </div>`;
```

- [ ] **Step 2: Commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add Workflows nav section to sidebar"
```

---

## Task 4: Add `linearWorkflowSvg()` helper

**Files:**
- Modify: `scripts/serve-docs.mjs` — insert after the closing brace of `flowSvg()` (~line 991)

The current code after `flowSvg()` is:
```js
  return `<svg viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${defs}</defs>${arrows}${nodes}</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────
```

- [ ] **Step 1: Insert the helper** between the closing brace of flowSvg and the Data Flows comment

old_string:
```
  return `<svg viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${defs}</defs>${arrows}${nodes}</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────
```

new_string:
```
  return `<svg viewBox="0 0 ${totalW} ${totalH}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${defs}</defs>${arrows}${nodes}</svg>`;
}

// ── Linear workflow SVG helper ────────────────────────────────────────────────
// Renders a horizontal step-by-step flow. Each step: { label, sub, role }
// role: 'user' | 'system' | 'production' | 'hold' | 'error'

function linearWorkflowSvg(steps) {
  const ROLE = {
    user:       { fill: '#1e3a5f', stroke: '#3b7dd8', label: '#c8dcf7', sub: '#7a9bbf' },
    system:     { fill: '#1a2744', stroke: '#444466', label: '#aaaaaa', sub: '#666666' },
    production: { fill: '#1a3d1a', stroke: '#34a853', label: '#b8e0b8', sub: '#6a9b6a' },
    hold:       { fill: '#2a2010', stroke: '#f4a261', label: '#f4a261', sub: '#b88848' },
    error:      { fill: '#2a1a1a', stroke: '#e05252', label: '#e08080', sub: '#a06060' },
  };
  const LEGEND_LABEL = {
    user: 'Customer / user', system: 'System', production: 'Production', hold: 'Hold', error: 'Error',
  };
  const bW = 120, bH = 52, gap = 22, pad = 12;
  const n   = steps.length;
  const W   = pad * 2 + n * bW + (n - 1) * gap;
  const H   = pad + bH + 20;
  const mid = `lwf${++_flowId}`;
  const defs = `<marker id="${mid}" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#444"/></marker>`;
  const els = steps.map((s, i) => {
    const c   = ROLE[s.role] ?? ROLE.system;
    const x   = pad + i * (bW + gap);
    const cx  = x + bW / 2;
    const arr = i < n - 1
      ? `<line x1="${x + bW}" y1="${pad + bH / 2}" x2="${x + bW + gap - 2}" y2="${pad + bH / 2}" stroke="#444" stroke-width="1.5" marker-end="url(#${mid})"/>`
      : '';
    return `<rect x="${x}" y="${pad}" width="${bW}" height="${bH}" rx="7" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.5"/>` +
      `<text x="${cx}" y="${pad + 15}" text-anchor="middle" fill="${c.stroke}" font-size="9" font-weight="700" font-family="system-ui,sans-serif">${i + 1}</text>` +
      `<text x="${cx}" y="${pad + 31}" text-anchor="middle" fill="${c.label}" font-size="11" font-weight="500" font-family="system-ui,sans-serif">${esc(s.label)}</text>` +
      (s.sub ? `<text x="${cx}" y="${pad + 45}" text-anchor="middle" fill="${c.sub}" font-size="9" font-family="system-ui,sans-serif">${esc(s.sub)}</text>` : '') +
      arr;
  }).join('');
  // Deduplicate roles preserving first-appearance order
  const seen = new Set();
  const usedRoles = steps.map(s => s.role ?? 'system').filter(r => !seen.has(r) && seen.add(r));
  let lx = pad;
  const legend = usedRoles.map(r => {
    const c   = ROLE[r] ?? ROLE.system;
    const lbl = LEGEND_LABEL[r] ?? r;
    const item = `<rect x="${lx}" y="${pad + bH + 8}" width="9" height="9" rx="2" fill="${c.fill}" stroke="${c.stroke}" stroke-width="1.2"/>` +
      `<text x="${lx + 13}" y="${pad + bH + 17}" fill="#666" font-size="8.5" font-family="system-ui,sans-serif">${lbl}</text>`;
    lx += lbl.length * 5.8 + 22;
    return item;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" style="width:100%;height:auto;display:block"><defs>${defs}</defs>${els}${legend}</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────
```

- [ ] **Step 2: Verify linearWorkflowSvg produces valid SVG** — start server and spot-check

```bash
pkill -f "serve-docs.mjs" 2>/dev/null; sleep 1
node scripts/serve-docs.mjs &
sleep 2
# Server should start without errors
kill %1
```

Expected: no errors in server startup output.

- [ ] **Step 3: Commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add linearWorkflowSvg() helper"
```

---

## Task 5: Add EAGLE node-map SVG — `eaglePortalPrintJobSvg()`

**Files:**
- Modify: `scripts/serve-docs.mjs` — add after `linearWorkflowSvg()`, before the `// ── Data Flows page` comment

- [ ] **Step 1: Insert the function**

old_string:
```
// ── Data Flows page ───────────────────────────────────────────────────────────
```

new_string:
```
// ── Node-map workflow SVG functions ──────────────────────────────────────────

function eaglePortalPrintJobSvg() {
  const fid = `epj${++_flowId}`;
  return `<svg viewBox="0 0 820 215" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="18" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Eagle Portal — Print Job</text>
<rect x="10" y="30" width="130" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="75" y="50" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Job Queue</text>
<text x="75" y="66" text-anchor="middle" fill="#666" font-size="9">Incoming orders</text>
<line x1="140" y1="54" x2="180" y2="54" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="180" y="30" width="140" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="250" y="50" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">RIP Processing</text>
<text x="250" y="66" text-anchor="middle" fill="#666" font-size="9">ICC color + rasterize</text>
<line x1="320" y1="54" x2="360" y2="54" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="360" y="30" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="420" y="50" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Print</text>
<text x="420" y="66" text-anchor="middle" fill="#6a9b6a" font-size="9">Aqueous / sublimation</text>
<line x1="480" y1="54" x2="520" y2="54" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="520" y="30" width="130" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="585" y="50" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">QC Inspection</text>
<text x="585" y="66" text-anchor="middle" fill="#666" font-size="9">Pass or reject</text>
<line x1="650" y1="54" x2="690" y2="54" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="670" y="47" text-anchor="middle" fill="#34a853" font-size="9">pass</text>
<rect x="690" y="30" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="750" y="50" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Fulfilled</text>
<text x="750" y="66" text-anchor="middle" fill="#6a9b6a" font-size="9">Ship to customer</text>
<polyline points="585,78 585,172 510,172" fill="none" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="602" y="128" fill="#e05252" font-size="9">reject</text>
<rect x="360" y="148" width="150" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="435" y="168" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Reprint Queue</text>
<text x="435" y="184" text-anchor="middle" fill="#a06060" font-size="9">QC reject → re-queue</text>
<polyline points="360,172 310,172 310,54 360,54" fill="none" stroke="#e05252" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#${fid}r)"/>
<text x="295" y="115" text-anchor="middle" fill="#a05050" font-size="9" transform="rotate(-90,295,115)">reprint</text>
<rect x="10" y="207" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="23" y="215" fill="#555" font-size="8.5">System / automated</text>
<rect x="155" y="207" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="168" y="215" fill="#555" font-size="8.5">Production</text>
<rect x="240" y="207" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="253" y="215" fill="#555" font-size="8.5">Reject / reprint</text>
</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────
```

- [ ] **Step 2: Commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add eaglePortalPrintJobSvg node-map"
```

---

## Task 6: Add Chroma node-map SVGs

**Files:**
- Modify: `scripts/serve-docs.mjs` — insert after `eaglePortalPrintJobSvg()`, before the `// ── Data Flows page` comment

- [ ] **Step 1: Insert both Chroma SVG functions**

old_string:
```
// ── Data Flows page ───────────────────────────────────────────────────────────
```

new_string:
```
function chromaStudioCaptureSessionSvg() {
  const fid = `ccs${++_flowId}`;
  return `<svg viewBox="0 0 820 165" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}a" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#f4a261"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Chroma Studio — Capture Session</text>
<rect x="10" y="28" width="105" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="62" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Schedule</text>
<text x="62" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Book session slot</text>
<line x1="115" y1="52" x2="155" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="155" y="28" width="110" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="210" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Capture</text>
<text x="210" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">High-res camera scan</text>
<line x1="265" y1="52" x2="305" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="305" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="365" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Raw Ingest</text>
<text x="365" y="64" text-anchor="middle" fill="#666" font-size="9">File linked to session</text>
<line x1="425" y1="52" x2="465" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="465" y="28" width="110" height="48" rx="7" fill="#2a2010" stroke="#f4a261" stroke-width="1.5"/>
<text x="520" y="48" text-anchor="middle" fill="#f4a261" font-size="11" font-weight="600">QA Hold</text>
<text x="520" y="64" text-anchor="middle" fill="#b88848" font-size="9">Review quality gate</text>
<line x1="575" y1="52" x2="615" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="595" y="45" text-anchor="middle" fill="#34a853" font-size="9">continue</text>
<rect x="615" y="28" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="675" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Mastering</text>
<text x="675" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Advanced to master</text>
<polyline points="520,76 520,115 210,115 210,76" fill="none" stroke="#f4a261" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#${fid}a)"/>
<text x="365" y="130" text-anchor="middle" fill="#b88848" font-size="9">retry — re-capture required</text>
<rect x="10" y="148" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="156" fill="#555" font-size="8.5">Operator / user</text>
<rect x="125" y="148" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="138" y="156" fill="#555" font-size="8.5">System</text>
<rect x="195" y="148" width="9" height="9" rx="2" fill="#2a2010" stroke="#f4a261" stroke-width="1.2"/>
<text x="208" y="156" fill="#555" font-size="8.5">Hold</text>
<rect x="250" y="148" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="263" y="156" fill="#555" font-size="8.5">Production</text>
</svg>`;
}

function chromaStudioOpticalCertSvg() {
  const fid = `coc${++_flowId}`;
  return `<svg viewBox="0 0 820 170" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Chroma Studio — Optical Certification</text>
<rect x="10" y="28" width="100" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="60" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Submit</text>
<text x="60" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Request cert</text>
<line x1="110" y1="52" x2="150" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="150" y="28" width="135" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="217" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Fingerprint Check</text>
<text x="217" y="64" text-anchor="middle" fill="#666" font-size="9">Digital fingerprint verify</text>
<line x1="285" y1="52" x2="325" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="325" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="385" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">AIx Score</text>
<text x="385" y="64" text-anchor="middle" fill="#666" font-size="9">Authenticity score</text>
<line x1="445" y1="52" x2="485" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="485" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="545" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Color Lock</text>
<text x="545" y="64" text-anchor="middle" fill="#666" font-size="9">Seal color transform</text>
<line x1="605" y1="52" x2="645" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="625" y="45" text-anchor="middle" fill="#34a853" font-size="9">pass</text>
<rect x="645" y="28" width="160" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="725" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Cert Issued</text>
<text x="725" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">→ master_assets</text>
<line x1="545" y1="76" x2="545" y2="118" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="560" y="101" fill="#e05252" font-size="9">fail</text>
<rect x="485" y="118" width="120" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="545" y="138" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Cert Failed</text>
<text x="545" y="154" text-anchor="middle" fill="#a06060" font-size="9">Returned to artist</text>
<rect x="10" y="152" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="160" fill="#555" font-size="8.5">Operator action</text>
<rect x="128" y="152" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="141" y="160" fill="#555" font-size="8.5">System</text>
<rect x="200" y="152" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="213" y="160" fill="#555" font-size="8.5">Certified</text>
<rect x="278" y="152" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="291" y="160" fill="#555" font-size="8.5">Failed</text>
</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────
```

- [ ] **Step 2: Commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add Chroma node-map SVGs (capture session, optical cert)"
```

---

## Task 7: Add remaining 4 node-map SVGs

**Files:**
- Modify: `scripts/serve-docs.mjs` — insert after `chromaStudioOpticalCertSvg()`, before `// ── Data Flows page`

- [ ] **Step 1: Insert the four remaining SVG functions**

old_string:
```
// ── Data Flows page ───────────────────────────────────────────────────────────
```

new_string:
```
function cortexAiAgentDispatchSvg() {
  const fid = `cad${++_flowId}`;
  return `<svg viewBox="0 0 820 192" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Cortex AI — Agent Dispatch</text>
<rect x="10" y="22" width="90" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="55" y="42" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Prompt</text>
<text x="55" y="58" text-anchor="middle" fill="#7a9bbf" font-size="9">Operator input</text>
<line x1="100" y1="46" x2="120" y2="46" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="120" y="22" width="120" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="180" y="42" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Intent Parse</text>
<text x="180" y="58" text-anchor="middle" fill="#5aa8b8" font-size="9">Classify request</text>
<line x1="240" y1="46" x2="260" y2="46" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="260" y="22" width="130" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="325" y="42" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Agent Selected</text>
<text x="325" y="58" text-anchor="middle" fill="#5aa8b8" font-size="9">Route to specialist</text>
<line x1="390" y1="46" x2="410" y2="46" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="410" y="22" width="140" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="480" y="42" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Tool Registry</text>
<text x="480" y="58" text-anchor="middle" fill="#5aa8b8" font-size="9">Look up tool def</text>
<polyline points="480,70 480,102 65,102 65,120" fill="none" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="10" y="120" width="110" height="48" rx="7" fill="#1a2744" stroke="#00d4ff" stroke-width="1.5"/>
<text x="65" y="140" text-anchor="middle" fill="#9ff4ff" font-size="11" font-weight="600">Cap Check</text>
<text x="65" y="156" text-anchor="middle" fill="#5aa8b8" font-size="9">CBAC gate</text>
<line x1="120" y1="144" x2="150" y2="144" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="150" y="120" width="110" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="205" y="140" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Execute</text>
<text x="205" y="156" text-anchor="middle" fill="#6a9b6a" font-size="9">Tool call runs</text>
<line x1="260" y1="144" x2="290" y2="144" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<rect x="290" y="120" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="350" y="140" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Audit Log</text>
<text x="350" y="156" text-anchor="middle" fill="#6a9b6a" font-size="9">Signed receipt</text>
<rect x="10" y="178" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="186" fill="#555" font-size="8.5">Operator</text>
<rect x="95" y="178" width="9" height="9" rx="2" fill="#1a2744" stroke="#00d4ff" stroke-width="1.2"/>
<text x="108" y="186" fill="#555" font-size="8.5">Cortex AI</text>
<rect x="192" y="178" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="205" y="186" fill="#555" font-size="8.5">Execution / audit</text>
</svg>`;
}

function artistPortalCertificationRequestSvg() {
  const fid = `apc${++_flowId}`;
  return `<svg viewBox="0 0 820 170" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Artist Portal — Certification Request</text>
<rect x="10" y="28" width="90" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="55" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Submit</text>
<text x="55" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Request cert</text>
<line x1="100" y1="52" x2="130" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="130" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="190" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">Fingerprint</text>
<text x="190" y="64" text-anchor="middle" fill="#666" font-size="9">Digital hash verify</text>
<line x1="250" y1="52" x2="280" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="280" y="28" width="120" height="48" rx="7" fill="#1a2744" stroke="#444466" stroke-width="1.5"/>
<text x="340" y="48" text-anchor="middle" fill="#aaa" font-size="11" font-weight="600">AIx Score</text>
<text x="340" y="64" text-anchor="middle" fill="#666" font-size="9">Authenticity score</text>
<line x1="400" y1="52" x2="430" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="430" y="28" width="130" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="495" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Operator Review</text>
<text x="495" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Manual approval</text>
<line x1="560" y1="52" x2="600" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="580" y="45" text-anchor="middle" fill="#34a853" font-size="9">approved</text>
<rect x="600" y="28" width="140" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="670" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">master_assets</text>
<text x="670" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Certified + sealed</text>
<line x1="495" y1="76" x2="495" y2="118" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="510" y="101" fill="#e05252" font-size="9">rejected</text>
<rect x="430" y="118" width="130" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="495" y="138" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Rejected</text>
<text x="495" y="154" text-anchor="middle" fill="#a06060" font-size="9">Feedback to artist</text>
<rect x="10" y="150" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="158" fill="#555" font-size="8.5">Artist / operator</text>
<rect x="138" y="150" width="9" height="9" rx="2" fill="#1a2744" stroke="#444466" stroke-width="1.2"/>
<text x="151" y="158" fill="#555" font-size="8.5">System</text>
<rect x="210" y="150" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="223" y="158" fill="#555" font-size="8.5">Certified</text>
<rect x="290" y="150" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="303" y="158" fill="#555" font-size="8.5">Rejected</text>
</svg>`;
}

function arcExchangeIpoSvg() {
  const fid = `aei${++_flowId}`;
  return `<svg viewBox="0 0 820 172" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}r" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#e05252"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Arc Exchange — IPO Participation</text>
<rect x="10" y="28" width="110" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="65" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Browse IPOs</text>
<text x="65" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Active rounds</text>
<line x1="120" y1="52" x2="150" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="150" y="28" width="130" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="215" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Review Funding</text>
<text x="215" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">FundingCard details</text>
<line x1="280" y1="52" x2="310" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="310" y="28" width="130" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="375" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Place Buy Order</text>
<text x="375" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Fixed IPO price</text>
<line x1="440" y1="52" x2="470" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="470" y="28" width="130" height="48" rx="7" fill="#2a2010" stroke="#f4a261" stroke-width="1.5"/>
<text x="535" y="48" text-anchor="middle" fill="#f4a261" font-size="11" font-weight="600">Funding Period</text>
<text x="535" y="64" text-anchor="middle" fill="#b88848" font-size="9">Min threshold check</text>
<line x1="600" y1="52" x2="640" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="620" y="45" text-anchor="middle" fill="#34a853" font-size="9">funded</text>
<rect x="640" y="28" width="130" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="705" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Shares Issued</text>
<text x="705" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Holdings credited</text>
<line x1="535" y1="76" x2="535" y2="118" stroke="#e05252" stroke-width="1.5" marker-end="url(#${fid}r)"/>
<text x="550" y="101" fill="#e05252" font-size="9">failed</text>
<rect x="470" y="118" width="130" height="48" rx="7" fill="#2a1a1a" stroke="#e05252" stroke-width="1.5"/>
<text x="535" y="138" text-anchor="middle" fill="#e08080" font-size="11" font-weight="600">Refund</text>
<text x="535" y="154" text-anchor="middle" fill="#a06060" font-size="9">Investment returned</text>
<rect x="10" y="154" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="162" fill="#555" font-size="8.5">Investor action</text>
<rect x="130" y="154" width="9" height="9" rx="2" fill="#2a2010" stroke="#f4a261" stroke-width="1.2"/>
<text x="143" y="162" fill="#555" font-size="8.5">Hold / pending</text>
<rect x="255" y="154" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="268" y="162" fill="#555" font-size="8.5">Funded</text>
<rect x="328" y="154" width="9" height="9" rx="2" fill="#2a1a1a" stroke="#e05252" stroke-width="1.2"/>
<text x="341" y="162" fill="#555" font-size="8.5">Failed</text>
</svg>`;
}

function licensingPortalDealRoomSvg() {
  const fid = `ldr${++_flowId}`;
  return `<svg viewBox="0 0 820 165" xmlns="http://www.w3.org/2000/svg" font-family="system-ui,sans-serif">
<defs>
  <marker id="${fid}n" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#555"/></marker>
  <marker id="${fid}g" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#34a853"/></marker>
  <marker id="${fid}a" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#f4a261"/></marker>
</defs>
<text x="410" y="16" text-anchor="middle" fill="#555" font-size="10" font-weight="600">Licensing Portal — Deal Room</text>
<rect x="10" y="28" width="140" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="80" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Open Deal Room</text>
<text x="80" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">Select asset + parties</text>
<line x1="150" y1="52" x2="180" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="180" y="28" width="120" height="48" rx="7" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.5"/>
<text x="240" y="48" text-anchor="middle" fill="#c8dcf7" font-size="11" font-weight="600">Draft Terms</text>
<text x="240" y="64" text-anchor="middle" fill="#7a9bbf" font-size="9">License terms + price</text>
<line x1="300" y1="52" x2="330" y2="52" stroke="#555" stroke-width="1.5" marker-end="url(#${fid}n)"/>
<rect x="330" y="28" width="150" height="48" rx="7" fill="#2a2010" stroke="#f4a261" stroke-width="1.5"/>
<text x="405" y="48" text-anchor="middle" fill="#f4a261" font-size="11" font-weight="600">Counterparty Review</text>
<text x="405" y="64" text-anchor="middle" fill="#b88848" font-size="9">Accept or request changes</text>
<polyline points="405,76 405,128 240,128 240,76" fill="none" stroke="#f4a261" stroke-width="1.5" stroke-dasharray="4,3" marker-end="url(#${fid}a)"/>
<text x="322" y="143" text-anchor="middle" fill="#b88848" font-size="9">revise — iterate terms</text>
<line x1="480" y1="52" x2="510" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<text x="495" y="45" text-anchor="middle" fill="#34a853" font-size="9">accept</text>
<rect x="510" y="28" width="120" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="570" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">Agreement</text>
<text x="570" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Terms finalized</text>
<line x1="630" y1="52" x2="660" y2="52" stroke="#34a853" stroke-width="1.5" marker-end="url(#${fid}g)"/>
<rect x="660" y="28" width="110" height="48" rx="7" fill="#1a3d1a" stroke="#34a853" stroke-width="1.5"/>
<text x="715" y="48" text-anchor="middle" fill="#b8e0b8" font-size="11" font-weight="600">E-Sign</text>
<text x="715" y="64" text-anchor="middle" fill="#6a9b6a" font-size="9">Both parties sign</text>
<rect x="10" y="150" width="9" height="9" rx="2" fill="#1e3a5f" stroke="#3b7dd8" stroke-width="1.2"/>
<text x="23" y="158" fill="#555" font-size="8.5">Negotiating party</text>
<rect x="150" y="150" width="9" height="9" rx="2" fill="#2a2010" stroke="#f4a261" stroke-width="1.2"/>
<text x="163" y="158" fill="#555" font-size="8.5">Pending review</text>
<rect x="285" y="150" width="9" height="9" rx="2" fill="#1a3d1a" stroke="#34a853" stroke-width="1.2"/>
<text x="298" y="158" fill="#555" font-size="8.5">Agreement / signed</text>
</svg>`;
}

// ── Data Flows page ───────────────────────────────────────────────────────────
```

- [ ] **Step 2: Commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add Cortex, Commerce, and Licensing node-map SVGs"
```

---

## Task 8: Add page renderers, SVG registry, and routes

**Files:**
- Modify: `scripts/serve-docs.mjs` — add renderers before `// ── Server`, add routes inside the server handler

- [ ] **Step 1: Add the SVG registry and both page renderers** — insert before `// ── Server ──` (the line that currently reads `buildChapterIndex();`)

old_string:
```
// ── Server ────────────────────────────────────────────────────────────────────

buildChapterIndex();
```

new_string:
```
// ── Workflow page renderers ───────────────────────────────────────────────────

const WORKFLOW_NODE_MAP_SVGS = {
  eaglePortalPrintJobSvg,
  chromaStudioCaptureSessionSvg,
  chromaStudioOpticalCertSvg,
  cortexAiAgentDispatchSvg,
  artistPortalCertificationRequestSvg,
  arcExchangeIpoSvg,
  licensingPortalDealRoomSvg,
};

function renderWorkflowsIndex() {
  const sidebar = buildSidebar(null);
  const cards = PORTALS.map(p => `
    <a class="wf-index-card" href="/workflows/${p.id}" style="border-top-color:${p.clusterColor}">
      <div class="wf-index-card-cluster" style="color:${p.clusterColor}">${esc(p.cluster)}</div>
      <div class="wf-index-card-name">${esc(p.label)}</div>
      <div class="wf-index-card-port">:${p.port}</div>
      <div class="wf-index-card-desc">${esc(p.desc)}</div>
      <div class="wf-index-card-count">${p.workflows.length} workflow${p.workflows.length === 1 ? '' : 's'} →</div>
    </a>`).join('');
  return page('Workflows — ARC Guide', sidebar, `
    <div class="wf-page">
      <div class="wf-page-hdr">
        <h1>Portal Workflows</h1>
        <p>Visual workflow maps for every major ARC portal — how users, operators, and systems move through each interface</p>
      </div>
      <div class="wf-index-grid">${cards}</div>
    </div>`);
}

function renderWorkflowPortalPage(id) {
  const portal = PORTALS.find(p => p.id === id);
  if (!portal) return errorPage(404, `No workflow page for portal: ${id}`);
  const sidebar = buildSidebar(null);
  const toc = portal.workflows.map(w =>
    `<a class="wf-toc-chip" href="#wf-${w.id}">↓ ${esc(w.name)}</a>`).join('');
  const blocks = portal.workflows.map(w => {
    const svg = w.type === 'linear'
      ? linearWorkflowSvg(w.steps)
      : (WORKFLOW_NODE_MAP_SVGS[w.svgFn]?.() ?? `<svg viewBox="0 0 400 60" xmlns="http://www.w3.org/2000/svg"><text x="10" y="35" fill="#666" font-size="12" font-family="system-ui,sans-serif">Diagram not found: ${esc(w.svgFn)}</text></svg>`);
    return `
      <div class="wf-block" id="wf-${w.id}">
        <div class="wf-block-hdr">
          <span class="wf-block-name">${esc(w.name)}</span>
          <span class="wf-block-type">${esc(w.stepCount ?? (w.type === 'linear' ? 'linear flow' : 'node map'))}</span>
        </div>
        <div class="wf-block-desc">${esc(w.desc)}</div>
        <div class="wf-block-diagram">${svg}</div>
      </div>`;
  }).join('');
  return page(`${portal.label} Workflows — ARC Guide`, sidebar, `
    <div class="wf-page">
      <div class="breadcrumb">
        <a href="/">Guide</a>
        <span>›</span>
        <a href="/workflows">Workflows</a>
        <span>›</span>
        <span style="color:${portal.clusterColor}">${esc(portal.cluster)}</span>
        <span>›</span>
        <span style="color:var(--text)">${esc(portal.label)}</span>
      </div>
      <div><span class="wf-portal-badge" style="background:${portal.clusterColor}22;color:${portal.clusterColor}">${esc(portal.cluster)} · :${portal.port}</span></div>
      <h1 class="wf-portal-title">${esc(portal.label)}</h1>
      <p class="wf-portal-desc">${esc(portal.desc)}</p>
      <div class="wf-toc">${toc}</div>
      ${blocks}
    </div>`);
}

// ── Server ────────────────────────────────────────────────────────────────────

buildChapterIndex();
```

- [ ] **Step 2: Wire the two routes** — inside the server handler, after the `/connections` route and before the `sysMatch` line

The current code has:
```
  if (path === '/connections') { send(200, renderConnectionsPage()); return; }
  const sysMatch = path.match(/^\/subsystem\/(cortex|eagle|chroma|trust)$/);
```

old_string:
```
  if (path === '/connections') { send(200, renderConnectionsPage()); return; }
  const sysMatch = path.match(/^\/subsystem\/(cortex|eagle|chroma|trust)$/);
```

new_string:
```
  if (path === '/connections') { send(200, renderConnectionsPage()); return; }
  if (path === '/workflows') { send(200, renderWorkflowsIndex()); return; }
  const wfMatch = path.match(/^\/workflows\/([a-z0-9-]+)$/);
  if (wfMatch) { const r = renderWorkflowPortalPage(wfMatch[1]); typeof r === 'object' ? send(r.code, r.body) : send(200, r); return; }
  const sysMatch = path.match(/^\/subsystem\/(cortex|eagle|chroma|trust)$/);
```

- [ ] **Step 3: Full smoke test**

```bash
pkill -f "serve-docs.mjs" 2>/dev/null; sleep 1
node scripts/serve-docs.mjs &
sleep 2

echo "--- Index page ---"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4041/workflows
# Expected: 200

echo "--- Eagle Customer ---"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4041/workflows/eagle-customer
# Expected: 200

echo "--- Eagle Portal ---"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4041/workflows/eagle-portal
# Expected: 200

echo "--- Arc Exchange ---"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4041/workflows/arc-exchange
# Expected: 200

echo "--- 404 check ---"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4041/workflows/nonexistent
# Expected: 404

echo "--- Home still works ---"
curl -s -o /dev/null -w '%{http_code}\n' http://localhost:4041/
# Expected: 200

kill %1
```

All six should return the expected codes. If any return 500, check the server stderr for the error.

- [ ] **Step 4: Visually verify in the browser** — open http://localhost:4041/workflows and confirm:
  - Card grid shows 12 portals grouped by cluster color
  - Click "Eagle Customer" → scrollable page with 3 workflow diagrams
  - Click "Eagle Portal" → Print Job node-map diagram shows QC reject loop
  - Click "Arc Exchange" → IPO diagram shows funded/failed branch
  - Nav sidebar shows Workflows section with cluster group labels

- [ ] **Step 5: Final commit**

```bash
git add scripts/serve-docs.mjs
git commit -m "feat(guide): add workflow page renderers and routes — 12 portals, 28 workflows"
```
```
