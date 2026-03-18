import type { ServiceDescriptor } from '../types/arcService.js';
import { ServiceRegistry } from './serviceRegistry.js';

interface ServiceEntry {
  descriptor: ServiceDescriptor;
  key: string; // the Fastify decoration key
}

const SERVICE_CATALOG: ServiceEntry[] = [
  // ── Asset Pipeline ──────────────────────────────────────────────────────
  {
    key: 'aiMetadataService',
    descriptor: {
      name: 'asset.ingest',
      domain: 'asset',
      description: 'AI-driven metadata ingestion and enrichment pipeline',
      capabilities: ['asset.ingest', 'asset.enrich'],
    },
  },
  {
    key: 'metadataExtractor',
    descriptor: {
      name: 'asset.metadata',
      domain: 'asset',
      description: 'Technical metadata extraction from master files',
      capabilities: ['asset.metadata.extract', 'asset.metadata.revise'],
    },
  },
  {
    key: 'certification',
    descriptor: {
      name: 'asset.certification',
      domain: 'asset',
      description: 'Master asset certification and blockchain anchoring',
      capabilities: ['asset.certify', 'asset.revoke'],
    },
  },
  {
    key: 'assetPassportService',
    descriptor: {
      name: 'asset.passport',
      domain: 'asset',
      description: 'Immutable asset provenance passport generation',
      capabilities: ['asset.passport.generate', 'asset.passport.verify'],
    },
  },

  // ── Derivatives ─────────────────────────────────────────────────────────
  {
    key: 'arcDerivativeFactory',
    descriptor: {
      name: 'derivative.factory',
      domain: 'derivative',
      description: 'Derivative specification and creation pipeline',
      capabilities: ['derivative.create', 'derivative.spec'],
    },
  },
  {
    key: 'derivativeEngine',
    descriptor: {
      name: 'derivative.renderer',
      domain: 'derivative',
      description: 'High-fidelity derivative rendering engine',
      capabilities: ['derivative.render', 'derivative.transcode'],
    },
  },

  // ── Licensing ───────────────────────────────────────────────────────────
  {
    key: 'rightsLedger',
    descriptor: {
      name: 'licensing.rights',
      domain: 'licensing',
      description: 'Rights ledger and usage entitlement engine',
      capabilities: ['licensing.rights.query', 'licensing.rights.grant'],
    },
  },
  {
    key: 'contractManagementService',
    descriptor: {
      name: 'licensing.contracts',
      domain: 'licensing',
      description: 'Contract lifecycle management and execution',
      capabilities: ['licensing.contract.create', 'licensing.contract.sign'],
    },
  },
  {
    key: 'licensingDealRoomService',
    descriptor: {
      name: 'licensing.dealroom',
      domain: 'licensing',
      description: 'Deal negotiation and term sheet orchestration',
      capabilities: ['licensing.deal.propose', 'licensing.deal.negotiate'],
    },
  },

  // ── Marketplace ─────────────────────────────────────────────────────────
  {
    key: 'marketplace',
    descriptor: {
      name: 'marketplace.service',
      domain: 'marketplace',
      description: 'Primary marketplace listings and discovery',
      capabilities: ['marketplace.list', 'marketplace.search'],
    },
  },
  {
    key: 'pricingEngine',
    descriptor: {
      name: 'marketplace.pricing',
      domain: 'marketplace',
      description: 'Dynamic pricing engine with SKU-level control',
      capabilities: ['marketplace.price.calculate', 'marketplace.price.quote'],
    },
  },

  // ── Print ───────────────────────────────────────────────────────────────
  {
    key: 'eaglePrintJobService',
    descriptor: {
      name: 'print.workflow',
      domain: 'print',
      description: 'Eagle print job orchestration and fulfillment',
      capabilities: ['print.job.create', 'print.job.track'],
    },
  },
  {
    key: 'printPricing',
    descriptor: {
      name: 'print.pricing',
      domain: 'print',
      description: 'Print COGS calculation and partner pricing',
      capabilities: ['print.price.calculate'],
    },
  },

  // ── Identity ────────────────────────────────────────────────────────────
  {
    key: 'artistIdentity',
    descriptor: {
      name: 'identity.artist',
      domain: 'identity',
      description: 'Artist identity verification and profile management',
      capabilities: ['identity.verify', 'identity.profile'],
    },
  },
  {
    key: 'fingerprintStack',
    descriptor: {
      name: 'identity.fingerprint',
      domain: 'identity',
      description: 'Perceptual fingerprint generation and matching',
      capabilities: ['identity.fingerprint.generate', 'identity.fingerprint.match'],
    },
  },

  // ── Fraud ───────────────────────────────────────────────────────────────
  {
    key: 'fraudDetection',
    descriptor: {
      name: 'fraud.detection',
      domain: 'fraud',
      description: 'Fraud detection and risk scoring engine',
      capabilities: ['fraud.scan', 'fraud.score'],
    },
  },

  // ── Ops ─────────────────────────────────────────────────────────────────
  {
    key: 'requestLogger',
    descriptor: {
      name: 'ops.monitoring',
      domain: 'ops',
      description: 'Request logging and performance monitoring',
      capabilities: ['ops.log', 'ops.metrics'],
    },
  },
  {
    key: 'qualityScoring',
    descriptor: {
      name: 'ops.quality',
      domain: 'ops',
      description: 'Composite quality scoring and alert management',
      capabilities: ['ops.quality.score', 'ops.quality.alert'],
    },
  },

  // ── AI ──────────────────────────────────────────────────────────────────
  {
    key: 'visionService',
    descriptor: {
      name: 'ai.vision',
      domain: 'ai',
      description: 'Vision analysis for artwork recognition and quality',
      capabilities: ['ai.vision.analyze', 'ai.vision.classify'],
    },
  },
  {
    key: 'aiChatService',
    descriptor: {
      name: 'ai.chat',
      domain: 'ai',
      description: 'LLM-backed assistant with tool calling',
      capabilities: ['ai.chat.complete', 'ai.chat.tools'],
    },
  },

  // ── CMS ─────────────────────────────────────────────────────────────────
  {
    key: 'chromaMasterStudioService',
    descriptor: {
      name: 'cms.studio',
      domain: 'cms',
      description: 'Chroma Master Studio editing and composition engine',
      capabilities: ['cms.edit', 'cms.render', 'cms.export'],
    },
  },
];

export function registerCoreServices(
  registry: ServiceRegistry,
  services: Record<string, unknown>,
): void {
  for (const entry of SERVICE_CATALOG) {
    const instance = services[entry.key];
    if (instance != null) {
      registry.register(entry.descriptor, instance);
    }
  }
}
