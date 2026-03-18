import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import { jccBriefRequestSchema } from '../../schemas/jcc.v1.js';
import type { JccAudienceMode, JccTone } from '../domain/jcc.js';

const cortexJccRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    '/cortex/brief',
    {
      preHandler: requireCapability(CAPABILITIES.OPS_ADMIN_WRITE),
      schema: { body: jccBriefRequestSchema },
    },
    async (request, reply) => {
      const body = request.body as {
        text: string;
        audience?: JccAudienceMode;
        tone?: JccTone;
        include_technical_appendix?: boolean;
        source?: 'api' | 'voice' | 'wakeword';
        dry_run?: boolean;
      };

      const runResult = await fastify.cortexOrchestrator.runTextCommand({
        text: body.text,
        source: body.source ?? 'api',
        dryRun: body.dry_run ?? false,
      });

      if (!runResult.runId) {
        return reply.code(500).send({
          ok: false,
          error: 'RUN_FAILED',
          reason: 'Orchestrator did not produce a run ID',
        });
      }

      // Founder Mode Default: audience defaults to "founder" unless overridden
      const jccResult = await fastify.cortexNarrator.generateBriefing({
        runId: runResult.runId,
        audience: body.audience ?? 'founder',
        tone: body.tone,
        includeTechnicalAppendix: body.include_technical_appendix,
      });

      return reply.code(201).send({
        ok: true,
        runId: runResult.runId,
        briefing: jccResult.briefing,
        verification: {
          valid: jccResult.verification.valid,
          violations: jccResult.verification.violations,
          repaired: jccResult.verification.repaired,
        },
        schema_valid: jccResult.schemaValid,
      });
    },
  );
};

export default cortexJccRoutes;
