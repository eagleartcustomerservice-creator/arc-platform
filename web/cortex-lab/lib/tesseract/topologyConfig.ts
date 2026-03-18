export interface PortalNode {
  id: string;
  name: string;
  shortName: string;
  description: string;
  port: number;
  angle: number;
  radius: number;
  subsystems: number[];
}

export interface ModuleNeuron {
  id: string;
  name: string;
  shortName: string;
  description: string;
  domain: 'recognition' | 'production' | 'commerce' | 'intelligence' | 'infrastructure' | 'governance';
  vertexIndex: number;
  subsystems: number[];
}

export const PORTAL_NODES: PortalNode[] = [
  { id: 'marketplace',      name: 'Marketplace',       shortName: 'Market',     description: 'Discover, collect, and trade verified artwork',        port: 3100, angle: 0.00,  radius: 220, subsystems: [3, 4, 5] },
  { id: 'artist-portal',    name: 'Artist Portal',     shortName: 'Artist',     description: 'Creator dashboard — earnings, production, analytics',  port: 3200, angle: 0.31,  radius: 210, subsystems: [3, 1, 4, 12] },
  { id: 'arc-portal',       name: 'ARC Portal',        shortName: 'ARC Ops',    description: 'Platform operations — verification, licensing, admin', port: 3300, angle: 0.63,  radius: 225, subsystems: [11, 12, 3, 14] },
  { id: 'public-portal',    name: 'Trust Center',      shortName: 'Trust',      description: 'Public-facing information and trust center',           port: 3400, angle: 0.94,  radius: 215, subsystems: [4, 12] },
  { id: 'chroma-portal',    name: 'Chroma Studio',     shortName: 'Studio',     description: 'Museum-grade digital capture and color management',    port: 3500, angle: 1.26,  radius: 220, subsystems: [14, 4, 3] },
  { id: 'admin',            name: 'Admin',             shortName: 'Admin',      description: 'System administration and EFOS operations',            port: 3600, angle: 1.57,  radius: 210, subsystems: [11, 12, 15, 14] },
  { id: 'eagle-portal',     name: 'Eagle Production',  shortName: 'Eagle Lab',  description: 'Print production management and fulfillment',          port: 3700, angle: 1.88,  radius: 225, subsystems: [3, 8, 15, 14] },
  { id: 'eagle-customer',   name: 'Eagle Customer',    shortName: 'Print',      description: 'Print job submission and tracking',                    port: 3800, angle: 2.20,  radius: 215, subsystems: [3, 7] },
  { id: 'eagle-merch',      name: 'Eagle Merch',       shortName: 'Merch',      description: 'Custom merch design studio and shop',                  port: 3850, angle: 2.51,  radius: 220, subsystems: [3, 7, 8, 14] },
  { id: 'chroma-public',    name: 'Chroma Public',     shortName: 'Chroma',     description: 'Public capture booking and intake',                    port: 3900, angle: 2.83,  radius: 215, subsystems: [3, 7] },
  { id: 'cortex-dashboard', name: 'Cortex Dashboard',  shortName: 'Cortex',     description: 'Cognitive core control and observability',             port: 3950, angle: 3.14,  radius: 210, subsystems: [0, 1, 2, 3, 4, 6] },
  { id: 'arc-hub',          name: 'ARC Hub',           shortName: 'Hub',        description: 'Unified ARC platform dashboard and navigation',        port: 3050, angle: 3.46,  radius: 220, subsystems: [0, 1, 3, 4] },
  { id: 'cortex',           name: 'Cortex Lab',        shortName: 'Lab',        description: 'AI experimentation environment',                       port: 3960, angle: 3.77,  radius: 225, subsystems: [13, 6, 4] },
  { id: 'cortex-lab',       name: 'Cortex AI',         shortName: 'Chat',       description: 'Cortex AI conversational interface',                   port: 3965, angle: 4.08,  radius: 215, subsystems: [0, 1, 2, 3, 7, 8] },
  { id: 'eagle-public',     name: 'Eagle Public',      shortName: 'Print Shop', description: 'Public print ordering storefront',                     port: 4000, angle: 4.40,  radius: 220, subsystems: [7, 4] },
  { id: 'developer-portal', name: 'Developer Portal',  shortName: 'Dev',        description: 'API documentation and developer console',              port: 4100, angle: 4.71,  radius: 210, subsystems: [14, 4, 15] },
  { id: 'licensing-portal', name: 'Licensing Portal',  shortName: 'Licensing',  description: 'Enterprise licensing deals and contracts',             port: 4200, angle: 5.03,  radius: 225, subsystems: [11, 5, 4] },
  { id: 'gallery-exchange', name: 'Gallery Exchange',  shortName: 'Gallery',    description: 'Fractional art trading platform',                      port: 4300, angle: 5.34,  radius: 215, subsystems: [5, 11, 3] },
  { id: 'arc-exchange',     name: 'ARC Exchange',      shortName: 'Exchange',   description: 'ARC token marketplace and trading',                    port: 4400, angle: 5.65,  radius: 220, subsystems: [5, 3, 11] },
  { id: 'arc-community',    name: 'ARC Community',     shortName: 'Community',  description: 'Community forums, workspaces, and reputation',         port: 3055, angle: 5.97,  radius: 210, subsystems: [4, 1, 6] },
];

export const MODULE_NEURONS: ModuleNeuron[] = [
  // ── Recognition (0 – 4) ───────────────────────────────────
  {
    id: 'vision-analysis',
    name: 'Vision Analysis',
    shortName: 'Vision',
    description: 'Processes raw image captures and extracts visual features',
    domain: 'recognition',
    vertexIndex: 0,
    subsystems: [0, 4, 9],
  },
  {
    id: 'defect-detection',
    name: 'Defect Detection',
    shortName: 'Defects',
    description: 'Identifies physical defects and anomalies in artwork',
    domain: 'recognition',
    vertexIndex: 1,
    subsystems: [4, 6, 14],
  },
  {
    id: 'fingerprint-service',
    name: 'Fingerprint Service',
    shortName: 'Fingerprint',
    description: 'Generates and verifies cryptographic artwork fingerprints',
    domain: 'recognition',
    vertexIndex: 2,
    subsystems: [0, 12, 15],
  },
  {
    id: 'metadata-extractor',
    name: 'Metadata Extractor',
    shortName: 'Metadata',
    description: 'Extracts structured metadata from master asset files',
    domain: 'recognition',
    vertexIndex: 3,
    subsystems: [4, 8, 14],
  },
  {
    id: 'quality-scoring',
    name: 'Quality Scoring',
    shortName: 'Quality',
    description: 'Computes multi-dimensional quality scores for assets',
    domain: 'recognition',
    vertexIndex: 4,
    subsystems: [4, 5, 11],
  },

  // ── Production (5 – 10) ───────────────────────────────────
  {
    id: 'derivative-factory',
    name: 'Derivative Factory',
    shortName: 'Derivatives',
    description: 'Produces derivative artwork variants from master assets',
    domain: 'production',
    vertexIndex: 5,
    subsystems: [2, 3, 8],
  },
  {
    id: 'print-state-machine',
    name: 'Print State Machine',
    shortName: 'Print FSM',
    description: 'Orchestrates print job lifecycle state transitions',
    domain: 'production',
    vertexIndex: 6,
    subsystems: [3, 8, 15],
  },
  {
    id: 'stcc-engine',
    name: 'STCC Engine',
    shortName: 'STCC',
    description: 'Soft-proofing and tone-curve colour conversion engine',
    domain: 'production',
    vertexIndex: 7,
    subsystems: [4, 6, 14],
  },
  {
    id: 'sublimation-pipeline',
    name: 'Sublimation Pipeline',
    shortName: 'Sublimation',
    description: 'Manages end-to-end sublimation device printing workflow',
    domain: 'production',
    vertexIndex: 8,
    subsystems: [3, 8, 13, 15],
  },
  {
    id: 'deep-zoom-tiles',
    name: 'Deep Zoom Tiles',
    shortName: 'DZI Tiles',
    description: 'Generates multi-resolution tile pyramids for deep zoom',
    domain: 'production',
    vertexIndex: 9,
    subsystems: [14, 15],
  },
  {
    id: 'certificate-pdf',
    name: 'Certificate PDF',
    shortName: 'Certificate',
    description: 'Renders signed provenance certificate PDF documents',
    domain: 'production',
    vertexIndex: 10,
    subsystems: [11, 12, 14],
  },

  // ── Commerce (11 – 15) ────────────────────────────────────
  {
    id: 'fraud-detection',
    name: 'Fraud Detection',
    shortName: 'Fraud',
    description: 'Real-time fraud signal scoring for marketplace transactions',
    domain: 'commerce',
    vertexIndex: 11,
    subsystems: [5, 9, 11],
  },
  {
    id: 'rights-engine',
    name: 'Rights Engine',
    shortName: 'Rights',
    description: 'Evaluates licensing terms and usage rights across assets',
    domain: 'commerce',
    vertexIndex: 12,
    subsystems: [4, 5, 11, 12],
  },
  {
    id: 'order-matching-engine',
    name: 'Order Matching Engine',
    shortName: 'Matching',
    description: 'Matches bids and asks on the secondary marketplace',
    domain: 'commerce',
    vertexIndex: 13,
    subsystems: [3, 8, 10],
  },
  {
    id: 'recommendation-engine',
    name: 'Recommendation Engine',
    shortName: 'Reco',
    description: 'Personalised discovery recommendations for collectors',
    domain: 'commerce',
    vertexIndex: 14,
    subsystems: [0, 6, 9],
  },
  {
    id: 'passport-service',
    name: 'Passport Service',
    shortName: 'Passport',
    description: 'Issues and verifies ARC artwork digital passports',
    domain: 'commerce',
    vertexIndex: 15,
    subsystems: [0, 11, 12],
  },

  // ── Intelligence (16 – 18) ────────────────────────────────
  {
    id: 'cortex-ai-engine',
    name: 'Cortex AI Engine',
    shortName: 'Cortex AI',
    description: 'Core reasoning and autonomous task orchestration engine',
    domain: 'intelligence',
    vertexIndex: 16,
    subsystems: [1, 2, 5, 7, 10],
  },
  {
    id: 'turnaround-prediction',
    name: 'Turnaround Prediction',
    shortName: 'Turnaround',
    description: 'ML model predicting fulfilment and delivery time estimates',
    domain: 'intelligence',
    vertexIndex: 17,
    subsystems: [6, 9, 13],
  },
  {
    id: 'hybrid-search',
    name: 'Hybrid Search',
    shortName: 'Search',
    description: 'Vector + keyword hybrid search across the asset catalogue',
    domain: 'intelligence',
    vertexIndex: 18,
    subsystems: [0, 4, 7],
  },

  // ── Infrastructure (19) ───────────────────────────────────
  {
    id: 'etl-orchestrator',
    name: 'ETL Orchestrator',
    shortName: 'ETL',
    description: 'Schedules and monitors data lake ETL pipeline runs',
    domain: 'infrastructure',
    vertexIndex: 19,
    subsystems: [3, 8, 15],
  },

  // ── EFOS Sublimation Stack (20 – 22) ────────────────────
  {
    id: 'fsma-engine',
    name: 'Manufacturing Automation',
    shortName: 'FSMA',
    description: 'Full sublimation manufacturing automation — transfer print, heat press, QC verification',
    domain: 'production',
    vertexIndex: 20,
    subsystems: [3, 8, 13, 15],
  },
  {
    id: 'gso-io-engine',
    name: 'Global Orchestration',
    shortName: 'GSO-IO',
    description: 'Planet-scale production orchestration — node assignment, inventory, job routing',
    domain: 'infrastructure',
    vertexIndex: 21,
    subsystems: [3, 5, 8, 10],
  },
  {
    id: 'pm-ctc-engine',
    name: 'Predictive Maintenance',
    shortName: 'PM-CTC',
    description: 'Predictive maintenance + continuous thermal calibration for EFOS nodes',
    domain: 'production',
    vertexIndex: 22,
    subsystems: [6, 9, 13, 15],
  },

  // ── Governance & Moderation (23 – 24) ───────────────────
  {
    id: 'avms-scan-gateway',
    name: 'Content Moderation',
    shortName: 'AVMS',
    description: 'AI-powered content moderation — NSFW, logo, character detection + DMCA',
    domain: 'governance',
    vertexIndex: 23,
    subsystems: [4, 11, 12, 14],
  },
  {
    id: 'vgs-risk-engine',
    name: 'Visual Governance',
    shortName: 'VGS',
    description: 'Visual governance system — risk scoring, policy engine, artist trust, rescan',
    domain: 'governance',
    vertexIndex: 24,
    subsystems: [5, 9, 11, 12],
  },

  // ── Authorship & Registry (25 – 26) ─────────────────────
  {
    id: 'ave-authorship',
    name: 'Authorship Verification',
    shortName: 'AVE',
    description: 'Cryptographic authorship certificates + append-only provenance ledger',
    domain: 'recognition',
    vertexIndex: 25,
    subsystems: [0, 11, 12, 15],
  },
  {
    id: 'gar-registry',
    name: 'Artwork Registry',
    shortName: 'GAR',
    description: 'Global artwork identity registry — fingerprint, ownership, verification',
    domain: 'commerce',
    vertexIndex: 26,
    subsystems: [0, 4, 5, 11, 12],
  },

  // ── Market Intelligence & Curation (27 – 28) ────────────
  {
    id: 'amie-intelligence',
    name: 'Market Intelligence',
    shortName: 'AMIE',
    description: 'Artist performance indexes, artwork valuations, market trend detection',
    domain: 'intelligence',
    vertexIndex: 27,
    subsystems: [5, 6, 9, 10],
  },
  {
    id: 'ace-curator',
    name: 'Autonomous Curator',
    shortName: 'ACE',
    description: 'AI-driven discovery scoring, algorithmic exhibitions, artist momentum',
    domain: 'intelligence',
    vertexIndex: 28,
    subsystems: [0, 1, 6, 9],
  },

  // ── PrintChain Verification (29) ────────────────────────
  {
    id: 'epcv-watermark',
    name: 'PrintChain Verification',
    shortName: 'EPCV',
    description: 'Cryptographic watermark embedding + ARC provenance registration',
    domain: 'production',
    vertexIndex: 29,
    subsystems: [0, 11, 12, 15],
  },
];

export const MODULE_DOMAIN_COLORS: Record<ModuleNeuron['domain'], [number, number, number]> = {
  recognition:    [147, 197, 253],
  production:     [253, 186, 116],
  commerce:       [110, 231, 183],
  intelligence:   [196, 181, 253],
  infrastructure: [200, 200, 210],
  governance:     [239, 134, 142],
};

import type { SubsystemNeuron } from './types';

export const SUBSYSTEM_NEURONS: SubsystemNeuron[] = [
  { index: 0,  name: 'Memory',        slug: 'memory',        angle: 0.0,   radius: 20 },
  { index: 1,  name: 'Goals',         slug: 'goals',         angle: 0.39,  radius: 24 },
  { index: 2,  name: 'Agents',        slug: 'agents',        angle: 0.79,  radius: 18 },
  { index: 3,  name: 'Tasks',         slug: 'tasks',         angle: 1.18,  radius: 22 },
  { index: 4,  name: 'Knowledge',     slug: 'knowledge',     angle: 1.57,  radius: 26 },
  { index: 5,  name: 'Strategy',      slug: 'strategy',      angle: 1.96,  radius: 19 },
  { index: 6,  name: 'Learning',      slug: 'learning',      angle: 2.36,  radius: 23 },
  { index: 7,  name: 'Intent',        slug: 'intent',        angle: 2.75,  radius: 17 },
  { index: 8,  name: 'Orchestration', slug: 'orchestration', angle: 3.14,  radius: 25 },
  { index: 9,  name: 'World Model',   slug: 'world-model',   angle: 3.53,  radius: 20 },
  { index: 10, name: 'Planning',      slug: 'planning',      angle: 3.93,  radius: 22 },
  { index: 11, name: 'Governance',    slug: 'governance',    angle: 4.32,  radius: 18 },
  { index: 12, name: 'Audit',         slug: 'audit',         angle: 4.71,  radius: 24 },
  { index: 13, name: 'Simulation',    slug: 'simulation',    angle: 5.11,  radius: 21 },
  { index: 14, name: 'Tools',         slug: 'tools',         angle: 5.50,  radius: 19 },
  { index: 15, name: 'Runtime',       slug: 'runtime',       angle: 5.89,  radius: 23 },
];
