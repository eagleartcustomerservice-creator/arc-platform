import { FastifyPluginAsync } from 'fastify';
import { randomUUID } from 'crypto';
import { createHash } from 'crypto';

/* ── Route Plugin ────────────────────────────────────────────────── */

const eagleSublimationRoutes: FastifyPluginAsync = async (fastify) => {

  /**
   * GET /eagle/sublimation/materials
   * Returns active sublimation materials with nested press_profile and ink_density.
   */
  fastify.get('/eagle/sublimation/materials', async (_request, reply) => {
    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.send({ ok: true, materials: [] });
      }

      const rows = db.prepare(`
        SELECT
          m.material_id,
          m.material_name,
          m.material_mode,
          m.transfer_paper,
          m.final_substrate,
          m.substrate_surface,
          m.transfer_icc_profile_id,
          m.substrate_icc_profile_id,
          m.dot_gain_factor,
          m.thermal_absorption,
          m.release_rate,
          m.status AS material_status,
          m.created_at AS material_created_at,
          m.updated_at AS material_updated_at,

          pp.press_profile_id,
          pp.press_temp_f,
          pp.press_time_seconds,
          pp.pressure_setting,
          pp.pre_press_temp_f,
          pp.cooling_mode,
          pp.status AS press_status,

          idp.ink_profile_id,
          idp.device_profile_id AS ink_device_profile_id,
          idp.cyan_limit,
          idp.magenta_limit,
          idp.yellow_limit,
          idp.black_limit,
          idp.light_cyan_limit,
          idp.light_magenta_limit,
          idp.total_ink_limit,
          idp.shadow_threshold,
          idp.shadow_compression,
          idp.status AS ink_status
        FROM efos_sublimation_materials m
        LEFT JOIN efos_sublimation_press_profiles pp
          ON pp.material_id = m.material_id AND pp.status = 'active'
        LEFT JOIN efos_ink_density_profiles idp
          ON idp.material_id = m.material_id AND idp.status = 'active'
        WHERE m.status = 'active'
        ORDER BY m.material_name ASC
      `).all() as Record<string, unknown>[];

      const materials = rows.map((r) => ({
        material_id: r.material_id,
        material_name: r.material_name,
        material_mode: r.material_mode,
        transfer_paper: r.transfer_paper,
        final_substrate: r.final_substrate,
        substrate_surface: r.substrate_surface,
        transfer_icc_profile_id: r.transfer_icc_profile_id,
        substrate_icc_profile_id: r.substrate_icc_profile_id,
        dot_gain_factor: r.dot_gain_factor,
        thermal_absorption: r.thermal_absorption,
        release_rate: r.release_rate,
        status: r.material_status,
        created_at: r.material_created_at,
        updated_at: r.material_updated_at,
        press_profile: r.press_profile_id ? {
          press_profile_id: r.press_profile_id,
          press_temp_f: r.press_temp_f,
          press_time_seconds: r.press_time_seconds,
          pressure_setting: r.pressure_setting,
          pre_press_temp_f: r.pre_press_temp_f,
          cooling_mode: r.cooling_mode,
          status: r.press_status,
        } : null,
        ink_density: r.ink_profile_id ? {
          ink_profile_id: r.ink_profile_id,
          device_profile_id: r.ink_device_profile_id,
          cyan_limit: r.cyan_limit,
          magenta_limit: r.magenta_limit,
          yellow_limit: r.yellow_limit,
          black_limit: r.black_limit,
          light_cyan_limit: r.light_cyan_limit,
          light_magenta_limit: r.light_magenta_limit,
          total_ink_limit: r.total_ink_limit,
          shadow_threshold: r.shadow_threshold,
          shadow_compression: r.shadow_compression,
          status: r.ink_status,
        } : null,
      }));

      return reply.send({ ok: true, materials });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to fetch sublimation materials');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * POST /eagle/sublimation/jobs
   * Creates an efos_print_jobs record + efos_sublimation_jobs record.
   */
  fastify.post('/eagle/sublimation/jobs', async (request, reply) => {
    const body = request.body as {
      sourceFilePath: string;
      title?: string;
      materialId: string;
      pressProfileId: string;
      printerId: string;
      panelWidthIn: number;
      panelHeightIn: number;
      dpiX: number;
      dpiY: number;
      mirrorEnabled?: boolean;
      thermalCompensation?: boolean;
      fitMode?: string;
      engineBuildId?: string;
    };

    if (!body.sourceFilePath || !body.materialId || !body.pressProfileId || !body.printerId) {
      return reply.code(400).send({
        ok: false,
        error: 'MISSING_FIELDS',
        reason: 'sourceFilePath, materialId, pressProfileId, and printerId are required',
      });
    }

    if (!body.panelWidthIn || !body.panelHeightIn || !body.dpiX || !body.dpiY) {
      return reply.code(400).send({
        ok: false,
        error: 'MISSING_FIELDS',
        reason: 'panelWidthIn, panelHeightIn, dpiX, and dpiY are required',
      });
    }

    try {
      const db = (fastify as any).db;

      const jobId = randomUUID();
      const sublimationJobId = randomUUID();
      const now = new Date().toISOString();

      const widthPx = Math.round(body.panelWidthIn * body.dpiX);
      const heightPx = Math.round(body.panelHeightIn * body.dpiY);

      // Compute deterministic hashes for the print job
      const specSource = JSON.stringify({
        sourceFilePath: body.sourceFilePath,
        materialId: body.materialId,
        pressProfileId: body.pressProfileId,
        printerId: body.printerId,
        dpiX: body.dpiX,
        dpiY: body.dpiY,
        widthPx,
        heightPx,
        fitMode: body.fitMode ?? 'fit',
        ts: now,
      });
      const specHash = createHash('sha256').update(specSource).digest('hex');
      const inputSha256 = createHash('sha256').update(body.sourceFilePath + now).digest('hex');

      const validDpi = [300, 360, 600];
      const dpiX = validDpi.includes(body.dpiX) ? body.dpiX : 300;
      const dpiY = validDpi.includes(body.dpiY) ? body.dpiY : 300;

      if (db) {
        db.prepare(`
          INSERT INTO efos_print_jobs (
            job_id, input_sha256, job_spec_hash,
            dpi_x, dpi_y, width_px, height_px,
            engine_build_id, source_file_path, status,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
        `).run(
          jobId, inputSha256, specHash,
          dpiX, dpiY, widthPx, heightPx,
          body.engineBuildId ?? 'eagle-sublimation-v1.0',
          body.sourceFilePath,
          now, now,
        );

        db.prepare(`
          INSERT INTO efos_sublimation_jobs (
            sublimation_job_id, print_job_id,
            device_profile_id, material_id, press_profile_id,
            mirror_applied, thermal_compensation_applied,
            production_state, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)
        `).run(
          sublimationJobId, jobId,
          body.printerId, body.materialId, body.pressProfileId,
          body.mirrorEnabled ? 1 : 0,
          body.thermalCompensation ? 1 : 0,
          now, now,
        );
      }

      fastify.log.info(
        { job_id: jobId, sublimation_job_id: sublimationJobId, material_id: body.materialId },
        'Sublimation job created',
      );

      return reply.code(201).send({
        ok: true,
        job_id: jobId,
        sublimation_job_id: sublimationJobId,
      });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to create sublimation job');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * GET /eagle/sublimation/templates
   * Returns all active garment templates with parsed panels_json and geometry fields.
   * Optional query param: product_type (e.g. 'garment' | 'novelty')
   */
  fastify.get('/eagle/sublimation/templates', async (request, reply) => {
    const { product_type } = (request.query as Record<string, string | undefined>);

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.send({ ok: true, templates: [] });
      }

      const whereClause = product_type
        ? `WHERE t.status = 'active' AND t.product_type = ?`
        : `WHERE t.status = 'active'`;
      const params = product_type ? [product_type] : [];

      const rows = db.prepare(`
        SELECT
          t.template_id,
          t.garment_type,
          t.garment_label,
          t.category,
          t.product_type,
          t.geometry_type,
          t.print_area_width_in,
          t.print_area_height_in,
          t.safe_zone_inset_in,
          t.bleed_in,
          t.wrap_circumference_in,
          t.panels_json,
          t.material_id,
          t.status,
          t.created_at,
          t.updated_at
        FROM efos_garment_templates t
        ${whereClause}
        ORDER BY t.category ASC, t.garment_label ASC
      `).all(...params) as Record<string, unknown>[];

      const templates = rows.map((r) => ({
        template_id: r.template_id,
        garment_type: r.garment_type,
        garment_label: r.garment_label,
        category: r.category,
        product_type: r.product_type,
        geometry_type: r.geometry_type,
        print_area_width_in: r.print_area_width_in,
        print_area_height_in: r.print_area_height_in,
        safe_zone_inset_in: r.safe_zone_inset_in,
        bleed_in: r.bleed_in,
        wrap_circumference_in: r.wrap_circumference_in,
        panels: (() => {
          try { return JSON.parse(r.panels_json as string); } catch { return []; }
        })(),
        material_id: r.material_id,
        status: r.status,
        created_at: r.created_at,
        updated_at: r.updated_at,
      }));

      return reply.send({ ok: true, templates });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to fetch garment templates');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });

  /**
   * GET /eagle/sublimation/templates/:id
   * Returns a single garment template with parsed panels_json and size_chart_json.
   */
  fastify.get('/eagle/sublimation/templates/:id', async (request, reply) => {
    const { id } = request.params as { id: string };

    try {
      const db = (fastify as any).db;
      if (!db) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Template not found' });
      }

      const row = db.prepare(`
        SELECT
          t.template_id,
          t.garment_type,
          t.garment_label,
          t.category,
          t.panels_json,
          t.size_chart_json,
          t.material_id,
          t.status,
          t.created_at,
          t.updated_at
        FROM efos_garment_templates t
        WHERE t.template_id = ?
      `).get(id) as Record<string, unknown> | undefined;

      if (!row) {
        return reply.code(404).send({ ok: false, error: 'NOT_FOUND', reason: 'Template not found' });
      }

      const template = {
        template_id: row.template_id,
        garment_type: row.garment_type,
        garment_label: row.garment_label,
        category: row.category,
        panels: (() => {
          try { return JSON.parse(row.panels_json as string); } catch { return []; }
        })(),
        size_chart: (() => {
          try { return JSON.parse(row.size_chart_json as string); } catch { return {}; }
        })(),
        material_id: row.material_id,
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };

      return reply.send({ ok: true, template });
    } catch (err: any) {
      fastify.log.error(err, 'Failed to fetch garment template');
      return reply.code(500).send({ ok: false, error: 'INTERNAL_ERROR', reason: err.message });
    }
  });
};

export default eagleSublimationRoutes;
