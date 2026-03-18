import type { FastifyPluginAsync } from 'fastify';
import { requireCapability } from '../../auth/guard.js';
import { CAPABILITIES } from '../../auth/capabilities.js';
import { PoQCertificateService } from '../services/efos/PoQCertificateService.js';
import {
  cortexPoqGenerateBodySchema,
  cortexPoqCertificateParamsSchema,
} from '../../schemas/cortexProvenance.js';

const cortexPoqRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;

  // POST /cortex/poq/generate — Generate PoQ certificate
  fastify.post(
    '/cortex/poq/generate',
    {
      preHandler: requireCapability(CAPABILITIES.CORTEX_EFOS_WRITE),
      schema: { body: cortexPoqGenerateBodySchema },
    },
    async (request, reply) => {
      const body = request.body as { job_id: string };
      const poqService = new PoQCertificateService(db, fastify.log);

      const certificate = poqService.generate(body.job_id);
      return reply.code(201).send({ ok: true, certificate });
    },
  );

  // GET /cortex/poq/:certificate_id — Get certificate + verification
  fastify.get(
    '/cortex/poq/:certificate_id',
    {
      preHandler: requireCapability(CAPABILITIES.CORTEX_EFOS_READ),
      schema: { params: cortexPoqCertificateParamsSchema },
    },
    async (request, reply) => {
      const params = request.params as { certificate_id: string };
      const poqService = new PoQCertificateService(db, fastify.log);

      const result = poqService.verify(params.certificate_id);
      if (!result) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Certificate not found' });
      }

      return reply.send({ ok: true, certificate: result });
    },
  );

  // GET /v1/verify/:certificate_id — Public verification endpoint
  fastify.get(
    '/v1/verify/:certificate_id',
    async (request, reply) => {
      const params = request.params as { certificate_id: string };
      const poqService = new PoQCertificateService(db, fastify.log);

      const result = poqService.verify(params.certificate_id);
      if (!result) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Certificate not found' });
      }

      return reply.send({
        ok: true,
        verified: result.verified,
        certificate_id: result.certificateId,
        job_id: result.jobId,
        status: result.status,
        certificate_hash: result.certificateHash,
        created_at: result.createdAt,
        verification: result.verificationDetails,
      });
    },
  );
};

export default cortexPoqRoutes;
