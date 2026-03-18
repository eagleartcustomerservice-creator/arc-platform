import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';

/* ── Unified Production Monitor API ─────────────────────────────── */

const JOINED_SELECT = `
  SELECT
    pj.job_id,
    pj.title,
    pj.source_file_path,
    pj.dpi_x,
    pj.dpi_y,
    pj.width_px,
    pj.height_px,
    pj.status,
    pj.created_at,
    pj.updated_at,
    sj.sublimation_job_id,
    sj.production_state,
    sj.material_id,
    sj.mirror_applied,
    sj.thermal_compensation_applied
  FROM efos_print_jobs pj
  LEFT JOIN efos_sublimation_jobs sj ON sj.print_job_id = pj.job_id
`;

function deriveJob(row: Record<string, unknown>) {
  return {
    ...row,
    technology: row.sublimation_job_id ? 'sublimation' : 'aqueous',
  };
}

const eagleProductionRoutes: FastifyPluginAsync = async (fastify) => {

  /**
   * GET /eagle/production/jobs
   * Unified job list with optional filtering.
   */
  fastify.get('/eagle/production/jobs', async (request, reply) => {
    const query = request.query as {
      technology?: string | string[];
      status?: string;
      search?: string;
      limit?: string;
      offset?: string;
    };

    const limit = parseInt(String(query.limit ?? '200'), 10);
    const offset = parseInt(String(query.offset ?? '0'), 10);

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.send({ ok: true, jobs: [], total: 0 });
      }

      const conditions: string[] = [];
      const params: unknown[] = [];

      // Technology filter — derive from presence of sublimation join
      const technologies: string[] = [];
      if (Array.isArray(query.technology)) {
        technologies.push(...query.technology);
      } else if (query.technology) {
        technologies.push(query.technology);
      }

      if (technologies.length > 0) {
        const techConditions: string[] = [];
        if (technologies.includes('sublimation')) {
          techConditions.push('sj.sublimation_job_id IS NOT NULL');
        }
        if (technologies.includes('aqueous')) {
          techConditions.push('sj.sublimation_job_id IS NULL');
        }
        if (techConditions.length > 0) {
          conditions.push(`(${techConditions.join(' OR ')})`);
        }
      }

      if (query.status) {
        conditions.push(`(pj.status = ? OR sj.production_state = ?)`);
        params.push(query.status, query.status);
      }

      if (query.search) {
        conditions.push(`(pj.title LIKE ? OR pj.source_file_path LIKE ?)`);
        const pattern = `%${query.search}%`;
        params.push(pattern, pattern);
      }

      const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

      const countSql = `
        SELECT COUNT(*) as total
        FROM efos_print_jobs pj
        LEFT JOIN efos_sublimation_jobs sj ON sj.print_job_id = pj.job_id
        ${whereClause}
      `;
      const countRow = db.prepare(countSql).get(...params) as { total: number };
      const total = countRow?.total ?? 0;

      const sql = `
        ${JOINED_SELECT}
        ${whereClause}
        ORDER BY pj.created_at DESC
        LIMIT ? OFFSET ?
      `;
      const rows = db.prepare(sql).all(...params, limit, offset) as Record<string, unknown>[];
      const jobs = rows.map(deriveJob);

      return reply.send({ ok: true, jobs, total });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to list production jobs');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * GET /eagle/production/jobs/:id
   * Full detail for a single job.
   */
  fastify.get('/eagle/production/jobs/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const sql = `${JOINED_SELECT} WHERE pj.job_id = ?`;
      const row = db.prepare(sql).get(id) as Record<string, unknown> | undefined;

      if (!row) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      return reply.send({ ok: true, job: deriveJob(row) });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to fetch production job');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/production/jobs/:id/advance
   * Advance the production state or status of a job.
   */
  fastify.post('/eagle/production/jobs/:id/advance', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = request.body as { nextState: string; reason?: string };

    if (!body?.nextState) {
      return reply.code(400).send({ ok: false, error: 'MISSING_FIELDS', reason: 'nextState is required' });
    }

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      // Check if job exists and is sublimation
      const row = db.prepare(`
        SELECT pj.job_id, sj.sublimation_job_id
        FROM efos_print_jobs pj
        LEFT JOIN efos_sublimation_jobs sj ON sj.print_job_id = pj.job_id
        WHERE pj.job_id = ?
      `).get(id) as { job_id: string; sublimation_job_id: string | null } | undefined;

      if (!row) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const now = new Date().toISOString();
      if (row.sublimation_job_id) {
        db.prepare(`
          UPDATE efos_sublimation_jobs
          SET production_state = ?, updated_at = ?
          WHERE sublimation_job_id = ?
        `).run(body.nextState, now, row.sublimation_job_id);
      } else {
        db.prepare(`
          UPDATE efos_print_jobs
          SET status = ?, updated_at = ?
          WHERE job_id = ?
        `).run(body.nextState, now, id);
      }

      fastify.log.info({ job_id: id, nextState: body.nextState, reason: body.reason }, 'Job state advanced');
      return reply.send({ ok: true });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to advance job state');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/production/jobs/:id/retry
   * Reset a failed job back to queued.
   */
  fastify.post('/eagle/production/jobs/:id/retry', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const row = db.prepare(`
        SELECT pj.job_id, sj.sublimation_job_id
        FROM efos_print_jobs pj
        LEFT JOIN efos_sublimation_jobs sj ON sj.print_job_id = pj.job_id
        WHERE pj.job_id = ?
      `).get(id) as { job_id: string; sublimation_job_id: string | null } | undefined;

      if (!row) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const now = new Date().toISOString();
      if (row.sublimation_job_id) {
        db.prepare(`
          UPDATE efos_sublimation_jobs
          SET production_state = 'queued', updated_at = ?
          WHERE sublimation_job_id = ?
        `).run(now, row.sublimation_job_id);
      } else {
        db.prepare(`
          UPDATE efos_print_jobs
          SET status = 'queued', updated_at = ?
          WHERE job_id = ?
        `).run(now, id);
      }

      fastify.log.info({ job_id: id }, 'Job retried');
      return reply.send({ ok: true });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to retry job');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/production/jobs/:id/cancel
   * Cancel a job by setting its state to 'failed'.
   */
  fastify.post('/eagle/production/jobs/:id/cancel', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const row = db.prepare(`
        SELECT pj.job_id, sj.sublimation_job_id
        FROM efos_print_jobs pj
        LEFT JOIN efos_sublimation_jobs sj ON sj.print_job_id = pj.job_id
        WHERE pj.job_id = ?
      `).get(id) as { job_id: string; sublimation_job_id: string | null } | undefined;

      if (!row) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const now = new Date().toISOString();
      if (row.sublimation_job_id) {
        db.prepare(`
          UPDATE efos_sublimation_jobs
          SET production_state = 'failed', updated_at = ?
          WHERE sublimation_job_id = ?
        `).run(now, row.sublimation_job_id);
      } else {
        db.prepare(`
          UPDATE efos_print_jobs
          SET status = 'failed', updated_at = ?
          WHERE job_id = ?
        `).run(now, id);
      }

      fastify.log.info({ job_id: id }, 'Job cancelled');
      return reply.send({ ok: true });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to cancel job');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/production/jobs/:id/reprint
   * Clone an existing print job with a new UUID.
   */
  fastify.post('/eagle/production/jobs/:id/reprint', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const sql = `${JOINED_SELECT} WHERE pj.job_id = ?`;
      const original = db.prepare(sql).get(id) as Record<string, unknown> | undefined;

      if (!original) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Job not found' });
      }

      const newJobId = randomUUID();
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO efos_print_jobs (
          job_id, title, source_file_path,
          dpi_x, dpi_y, width_px, height_px,
          status, created_at, updated_at
        )
        SELECT
          ?, title, source_file_path,
          dpi_x, dpi_y, width_px, height_px,
          'queued', ?, ?
        FROM efos_print_jobs WHERE job_id = ?
      `).run(newJobId, now, now, id);

      // If original was sublimation, clone the sublimation record too
      if (original.sublimation_job_id) {
        const newSublimationJobId = randomUUID();
        db.prepare(`
          INSERT INTO efos_sublimation_jobs (
            sublimation_job_id, print_job_id,
            device_profile_id, material_id, press_profile_id,
            mirror_applied, thermal_compensation_applied,
            production_state, created_at, updated_at
          )
          SELECT
            ?, ?,
            device_profile_id, material_id, press_profile_id,
            mirror_applied, thermal_compensation_applied,
            'queued', ?, ?
          FROM efos_sublimation_jobs WHERE sublimation_job_id = ?
        `).run(newSublimationJobId, newJobId, now, now, original.sublimation_job_id);
      }

      fastify.log.info({ original_job_id: id, new_job_id: newJobId }, 'Job reprinted');
      return reply.code(201).send({ ok: true, job_id: newJobId });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to reprint job');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });
};

export default eagleProductionRoutes;
