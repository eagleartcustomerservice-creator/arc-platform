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
