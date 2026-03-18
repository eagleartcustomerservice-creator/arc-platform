import type { ArcTool } from '../types/arcTool.js';
import type { ServiceRegistry } from '../services/serviceRegistry.js';
import { ToolRegistry } from './toolRegistry.js';

// Helper: build a tool that delegates to a service method
function serviceTool<Input = unknown, Output = unknown>(
  def: Omit<ArcTool<Input, Output>, 'execute'> & {
    serviceName: string;
    method: string;
  },
  services: ServiceRegistry,
): ArcTool<Input, Output> {
  return {
    name: def.name,
    domain: def.domain,
    description: def.description,
    requiredCapabilities: def.requiredCapabilities,
    async execute(input: Input): Promise<Output> {
      const entry = services.tryGet(def.serviceName);
      if (!entry) {
        throw new Error(`Service ${def.serviceName} not available`);
      }
      const fn = (entry.instance as Record<string, unknown>)[def.method];
      if (typeof fn !== 'function') {
        throw new Error(`Method ${def.method} not found on ${def.serviceName}`);
      }
      return fn.call(entry.instance, input) as Output;
    },
  };
}

export function registerCoreTools(
  registry: ToolRegistry,
  services: ServiceRegistry,
): void {
  // ── Asset Tools ─────────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'asset.analyze',
        domain: 'asset',
        description: 'Run AI vision analysis on a master asset',
        serviceName: 'ai.vision',
        method: 'analyze',
        requiredCapabilities: ['ai.vision.analyze'],
      },
      services,
    ),
  );

  registry.register(
    serviceTool(
      {
        name: 'asset.extractMetadata',
        domain: 'asset',
        description: 'Extract technical metadata from a master file',
        serviceName: 'asset.metadata',
        method: 'extract',
        requiredCapabilities: ['asset.metadata.extract'],
      },
      services,
    ),
  );

  registry.register(
    serviceTool(
      {
        name: 'asset.generatePassport',
        domain: 'asset',
        description: 'Generate an immutable provenance passport for a master asset',
        serviceName: 'asset.passport',
        method: 'generatePassport',
        requiredCapabilities: ['asset.passport.generate'],
      },
      services,
    ),
  );

  // ── Derivative Tools ────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'derivative.create',
        domain: 'derivative',
        description: 'Create a derivative specification from a master asset',
        serviceName: 'derivative.factory',
        method: 'createSpec',
        requiredCapabilities: ['derivative.create'],
      },
      services,
    ),
  );

  registry.register(
    serviceTool(
      {
        name: 'derivative.render',
        domain: 'derivative',
        description: 'Render a derivative from an approved specification',
        serviceName: 'derivative.renderer',
        method: 'render',
        requiredCapabilities: ['derivative.render'],
      },
      services,
    ),
  );

  // ── Licensing Tools ─────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'licensing.queryRights',
        domain: 'licensing',
        description: 'Query the rights ledger for an asset',
        serviceName: 'licensing.rights',
        method: 'queryRights',
        requiredCapabilities: ['licensing.rights.query'],
      },
      services,
    ),
  );

  registry.register(
    serviceTool(
      {
        name: 'licensing.createDeal',
        domain: 'licensing',
        description: 'Propose a new licensing deal in the deal room',
        serviceName: 'licensing.dealroom',
        method: 'createDeal',
        requiredCapabilities: ['licensing.deal.propose'],
      },
      services,
    ),
  );

  // ── Print Tools ─────────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'print.createJob',
        domain: 'print',
        description: 'Create a print fulfillment job',
        serviceName: 'print.workflow',
        method: 'createJob',
        requiredCapabilities: ['print.job.create'],
      },
      services,
    ),
  );

  // ── Identity Tools ──────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'identity.verifyArtist',
        domain: 'identity',
        description: 'Verify an artist identity profile',
        serviceName: 'identity.artist',
        method: 'verify',
        requiredCapabilities: ['identity.verify'],
      },
      services,
    ),
  );

  // ── AI Tools ────────────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'ai.chat',
        domain: 'ai',
        description: 'Send a message to the AI assistant with tool calling',
        serviceName: 'ai.chat',
        method: 'chat',
        requiredCapabilities: ['ai.chat.complete'],
      },
      services,
    ),
  );

  // ── Ops Tools ───────────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'ops.scoreQuality',
        domain: 'ops',
        description: 'Run composite quality scoring on an asset',
        serviceName: 'ops.quality',
        method: 'scoreAsset',
        requiredCapabilities: ['ops.quality.score'],
      },
      services,
    ),
  );

  // ── Dataset Tools ──────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'dataset.package',
        domain: 'asset',
        description: 'Package a curated dataset of verified assets',
        serviceName: 'dataset.packaging',
        method: 'packageDataset',
        requiredCapabilities: ['dataset.publish'],
      },
      services,
    ),
  );

  // ── Fraud Tools ─────────────────────────────────────────────────────────
  registry.register(
    serviceTool(
      {
        name: 'fraud.scan',
        domain: 'fraud',
        description: 'Run fraud detection scan on a master asset',
        serviceName: 'fraud.detection',
        method: 'detectFraud',
        requiredCapabilities: ['fraud.scan'],
      },
      services,
    ),
  );

  registry.register(
    serviceTool(
      {
        name: 'fraud.getResults',
        domain: 'fraud',
        description: 'Get fraud scan results for a master asset',
        serviceName: 'fraud.detection',
        method: 'getScanResults',
        requiredCapabilities: ['fraud.results.read'],
      },
      services,
    ),
  );
}
