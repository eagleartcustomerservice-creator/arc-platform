# Portal Workflow Maps — Design Spec

> **Status:** Approved  
> **Date:** 2026-04-09  
> **Feature:** Workflow diagram pages for all major ARC portals in the Platform Guide app

---

## 1. Goal

Add a **Workflows** section to the ARC Platform Guide (`scripts/serve-docs.mjs`, port 4041) that shows visual SVG workflow diagrams for every major portal. Each portal gets its own page with all its workflows stacked and scrollable. Diagrams use the same dark, colored-box-and-arrow visual style as the existing connections map.

---

## 2. Architecture

### 2.1 New File: `scripts/workflow-data.mjs`

Exports a single `PORTALS` array. Each entry describes one portal and its workflows:

```js
export const PORTALS = [
  {
    id: 'eagle-customer',
    label: 'Eagle Customer',
    cluster: 'EAGLE + EFOS',
    clusterColor: '#f59e0b',
    port: 3800,
    desc: 'Customer-facing print ordering portal. Collectors and print buyers configure, proof, and order fine art prints.',
    workflows: [
      {
        id: 'print-order',
        name: 'Print Order',
        type: 'linear',       // 'linear' | 'node-map'
        desc: 'Full order flow from art upload through checkout to production handoff.',
        svgFn: 'eagleCustomerPrintOrderSvg',
      },
      // ...
    ],
  },
  // ...
];
```

`svgFn` is the name of the exported SVG function from serve-docs.mjs. The router calls `svgFns[svgFn]()` to get the SVG string.

### 2.2 Modified File: `scripts/serve-docs.mjs`

Four additions:

1. **Import** `PORTALS` from `./workflow-data.mjs` at the top of the file.
2. **SVG functions** — one `linearFlowSvg(steps)` reusable helper + ~8 hand-crafted node-map SVG functions for complex workflows.
3. **Page renderers** — `renderWorkflowsIndex()` and `renderWorkflowPortalPage(portalId)`.
4. **Routes + nav** — two new GET routes and nav links.

---

## 3. Visual Style

All diagrams share the same aesthetic as `connectionsSvg()`:

| Element | Value |
|---|---|
| SVG background | `#111827` |
| ViewBox width | `760` (linear) or `820` (node-map) |
| ViewBox height | `90` (1-row linear) · scales by row count · `~200` for node maps |
| Font | `system-ui, sans-serif` |

**Box color scheme:**

| Role | Fill | Stroke |
|---|---|---|
| Customer / user action | `#1e3a5f` | `#3b7dd8` |
| System / automated | `#1a2744` | `#555577` |
| Production / output | `#1a3d1a` | `#34a853` |
| Hold / pending | `#2a2010` | `#f4a261` |
| Reject / error | `#2a1a1a` | `#e05252` |

**Cluster accent colors** (used for portal badge and node-map arrow emphasis):

| Cluster | Color |
|---|---|
| EAGLE + EFOS | `#f59e0b` |
| Chroma | `#ec4899` |
| Cortex | `#00d4ff` |
| Commerce / Trust | `#8b5cf6` |
| Platform | `#94a3b8` |

---

## 4. `linearFlowSvg(steps)` Helper

Accepts an array of step objects, outputs a horizontal flow SVG. All linear-type workflows use this function.

```js
// Step object shape:
{ label: string, sublabel: string, role: 'user'|'system'|'production'|'hold'|'error' }
```

- Box width: `110px`, height: `44px`, gap between boxes: `20px`
- Arrow: `20px` horizontal line with arrowhead marker
- ViewBox width auto-computed: `(boxW + gapW) * steps.length - gapW + 2*padding`
- ViewBox height: `90px` (single row)
- Legend row below steps showing role colors used in this diagram

---

## 5. Portals and Workflows

### 5.1 EAGLE + EFOS

#### Eagle Customer (:3800)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Print Order | linear | Upload → Configure → Soft Proof → Checkout → Production → Fulfilled |
| Reorder | linear | Order History → Confirm Details → Production |
| Order Tracking | linear | View Order → Status (queued/printing/QC/shipped) → Delivered |

#### Eagle Portal / Production (:3700)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Print Job | **node-map** | Job Queue → RIP → Print → QC → (pass: Fulfill / reject: Reprint Queue → Print loop) |
| Provider Job | linear | Job Received → Assign Provider → Job Sent → Confirm Receipt → Fulfill |
| QC Review | linear | Print Complete → Inspector Review → Pass/Fail decision → Flag or Ship |

#### Eagle Merch (:3850)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Merch Order | linear | Browse Catalog → Design Studio → Configure → Checkout → Production → Fulfilled |

### 5.2 Chroma

#### Chroma Studio / CMS (:3500)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Capture Session | **node-map** | Schedule → Capture → Raw Ingest → QA Hold (retry or continue) → Mastering |
| Optical Certification | **node-map** | Submit → Fingerprint Check → AIx Score → Color Lock → Cert Issued / Failed |
| LUT Bake + Export | linear | Draft LUT (17-node) → Review → Final LUT (33-node) → Soft Proof → Export → master_assets |

#### Chroma Artist / CMA (:3510)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Painting Session | linear | Open Canvas → Layer Compose → Edit Tools → Auto-save → Version History → Submit |

### 5.3 Cortex

#### Admin Console (:3600)
| Workflow | Type | Steps/Notes |
|---|---|---|
| User Provisioning | linear | Create Account → Assign Identity Type → Set CBAC Role → Send Invite → Active |
| CBAC Assignment | linear | Select User → Choose Role → Grant Capabilities → Review → Confirm |

#### Cortex AI (:3960)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Chat Session | linear | Open Shell → Auth Check → Enter Prompt → LLM Response → Tool Call (optional) → Output |
| Agent Dispatch | **node-map** | Prompt → Intent Parse → Agent Selected → Tool Registry Lookup → Cap Check → Execute → Audit Log |

### 5.4 Commerce / Trust

#### Marketplace (:3100)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Discover + Collect | linear | Browse → Filter/Search → Asset Detail → Add to Cart → Wishlist or Checkout |
| Checkout | linear | Cart Review → Shipping → Payment → Order Confirmed → Production Queued |

#### Artist Portal (:3200)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Asset Upload | linear | Upload Files → Add Metadata → Tag Rights → Submit for Review → Published |
| Certification Request | **node-map** | Submit → Fingerprint → AIx Score → Operator Review → (Approved: master_assets / Rejected: Back to Artist) |
| Edition Setup | linear | Select Asset → Set Edition Size → Set Price → Configure Rights → Publish Edition |

#### Arc Exchange (:4400)
| Workflow | Type | Steps/Notes |
|---|---|---|
| IPO Participation | **node-map** | Browse IPOs → Review Funding Card → Place Buy Order → Funding Period → (Funded: Shares Issued / Failed: Refund) |
| Secondary Trade | linear | Open Trade Page → Review Order Book → Place Order (limit/market) → Confirm → Matched / In Book |
| Governance Vote | linear | View Proposals → Select Active → Review Details → Cast Vote → Quorum Check |

#### Licensing Portal (:4200)
| Workflow | Type | Steps/Notes |
|---|---|---|
| Deal Room | **node-map** | Open Deal Room → Draft Terms → Counterparty Review → Negotiate → Agreement → E-Sign |
| E-Sign + Ledger | linear | Agreement Ready → E-Sign Request → Parties Sign → Rights Ledger Entry → Entitlement Active |

### 5.5 Platform

#### Developer Portal (:4100)
| Workflow | Type | Steps/Notes |
|---|---|---|
| API Key Setup | linear | Register → Choose Tier → Generate Key → Copy Key → Test Call → Active |
| Webhook Config | linear | Create Endpoint → Select Events → Set Secret → Verify Handshake → Active |

---

## 6. Navigation

### 6.1 Nav Links (in `buildSidebar()`)

Added after the existing Connections link:

```
Workflows                     → /workflows       (top-level, same indent as Platform Map)
  EAGLE + EFOS                (cluster label, not a link — styled in cluster color)
    Eagle Customer            → /workflows/eagle-customer   (indent-2)
    Eagle Portal              → /workflows/eagle-portal
    Eagle Merch               → /workflows/eagle-merch
  Chroma
    Chroma Studio             → /workflows/chroma-studio
    Chroma Artist             → /workflows/chroma-artist
  Cortex
    Admin Console             → /workflows/admin-console
    Cortex AI                 → /workflows/cortex-ai
  Commerce
    Marketplace               → /workflows/marketplace
    Artist Portal             → /workflows/artist-portal
    Arc Exchange              → /workflows/arc-exchange
    Licensing Portal          → /workflows/licensing-portal
  Platform
    Developer Portal          → /workflows/developer-portal
```

Active state: the current portal link gets the `.active` class (same as existing nav links).

### 6.2 Routes

```
GET /workflows          → renderWorkflowsIndex()
GET /workflows/:id      → renderWorkflowPortalPage(id)
```

### 6.3 Workflows Index Page (`/workflows`)

Card grid — one card per portal. Each card shows:
- Cluster color accent (top border)
- Portal name + port badge
- One-line description
- Workflow count chip
- "View Workflows →" link

Same visual style as the subsystem overview pages.

---

## 7. Portal Page Structure (`/workflows/:id`)

```
[Breadcrumb: Visuals › Workflows › Cluster › Portal Name]

[Portal badge: cluster name · :port]
[Portal title h1]
[Portal description]

[TOC chips: ↓ Workflow 1 · ↓ Workflow 2 · ↓ Workflow 3]

─── Workflow 1 ──────────────────────────────────
Workflow Name                    Linear Flow · N steps
One-line description of what this workflow shows.
[SVG diagram — dark background, full width]

─── Workflow 2 ──────────────────────────────────
...
```

Each workflow block has an `id` anchor matching the TOC chip href for scroll-jumping.

---

## 8. SVG Function Registry

serve-docs.mjs exports a `WORKFLOW_SVG_FNS` object mapping function name strings to functions. The router calls `WORKFLOW_SVG_FNS[workflow.svgFn]()` to get the SVG string.

```js
const WORKFLOW_SVG_FNS = {
  linearFlowSvg,                      // reusable helper, called with steps array
  eaglePortalPrintJobSvg,             // node-map: QC reject loop
  chromaStudioCaptureSessionSvg,      // node-map: QA hold branching
  chromaStudioOpticalCertSvg,         // node-map: cert pass/fail
  cortexAiAgentDispatchSvg,           // node-map: tool registry + cap check
  artistPortalCertificationRequestSvg,// node-map: operator review branch
  arcExchangeIpoSvg,                  // node-map: funding period branch
  licensingPortalDealRoomSvg,         // node-map: negotiation loop
};
```

Linear workflows are registered as lambdas: `() => linearFlowSvg(EAGLE_CUSTOMER_PRINT_ORDER_STEPS)`.

---

## 9. Out of Scope

- Portals skipped (browsing/public only, no meaningful workflow): Eagle Public, Chroma Public, Public Portal, ARC Portal, ARC Hub, ARC Community, Gallery Exchange, Cortex Dashboard, Cortex Lab, Platform Guide, Platform Manual
- These can be added later as needed
- No interactivity in the diagrams (hover, click-to-expand) — static SVG only
- No auto-generated diagrams from code analysis — all content is hand-authored
