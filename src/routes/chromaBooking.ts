/**
 * Chroma Booking Routes
 *
 * Handles the customer booking funnel:
 *   1. GET  /services           — list active capture services (public)
 *   2. GET  /availability       — available time slots for a service (public)
 *   3. POST /holds              — create 10-min hold on a slot
 *   4. DELETE /holds/:hold_id   — release a hold
 *   5. POST /checkout           — create Stripe Checkout session from hold
 *   6. GET  /bookings           — list authenticated user's bookings
 *   7. GET  /bookings/:booking_id — booking detail + intake
 *   8. POST /bookings/:booking_id/intake — submit pre-session intake form
 *
 * Registered under /v1/chroma/booking in server.ts.
 */

import type { FastifyPluginAsync, FastifyRequest, FastifyReply } from 'fastify';
import { randomUUID } from 'crypto';
import { sendOk, sendError } from '../utils/response.js';
import { ChromaAvailabilityService } from '../services/chromaAvailability.js';
import { ChromaHoldService } from '../services/chromaHold.js';

const chromaBookingRoutes: FastifyPluginAsync = async (fastify) => {
  const db = (fastify as any).db;
  const logger = fastify.log;

  // Instantiate services
  const availabilityService = new ChromaAvailabilityService(db, logger);
  const holdService = new ChromaHoldService(db, logger);

  /* ═══════════════════════════════════════════════════════════════
   * 1. GET /services — List active capture services (PUBLIC)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.get('/services', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { location_id } = request.query as { location_id?: string };
      const services = availabilityService.listServices(location_id);
      return sendOk(reply, { services, count: services.length });
    } catch (err: any) {
      logger.error({ error: err.message }, 'Failed to list chroma services');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
   * 2. GET /availability — Available time slots (PUBLIC)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.get('/availability', async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      const { service_id, start_date, end_date } = request.query as {
        service_id?: string;
        start_date?: string;
        end_date?: string;
      };

      if (!service_id || !start_date || !end_date) {
        return sendError(reply, 400, 'MISSING_PARAMS', 'service_id, start_date, and end_date are required');
      }

      // Validate date range (max 30 days)
      const start = new Date(start_date);
      const end = new Date(end_date);
      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return sendError(reply, 400, 'INVALID_DATE', 'start_date and end_date must be valid YYYY-MM-DD dates');
      }
      const daysDiff = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24);
      if (daysDiff < 0 || daysDiff > 30) {
        return sendError(reply, 400, 'INVALID_RANGE', 'Date range must be 0-30 days');
      }

      const slots = availabilityService.getAvailableSlots({ service_id, start_date, end_date });
      const service = availabilityService.getService(service_id);

      return sendOk(reply, {
        slots,
        count: slots.length,
        service: service || null,
        date_range: { start_date, end_date },
      });
    } catch (err: any) {
      if (err.message === 'SERVICE_NOT_FOUND') {
        return sendError(reply, 404, 'SERVICE_NOT_FOUND', 'Service not found');
      }
      logger.error({ error: err.message }, 'Failed to get availability');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
   * 3. POST /holds — Create 10-min hold (CHROMA_BOOKING_CREATE)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.post('/holds', async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = (request as any).actor as any | undefined;
    if (!actor?.actor_person_id) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    try {
      const body = request.body as {
        service_id?: string;
        resource_id?: string;
        slot_start?: string;
        slot_end?: string;
        idempotency_key?: string;
      };

      if (!body.service_id || !body.resource_id || !body.slot_start || !body.slot_end || !body.idempotency_key) {
        return sendError(reply, 400, 'MISSING_FIELDS', 'service_id, resource_id, slot_start, slot_end, and idempotency_key are required');
      }

      const hold = holdService.createHold({
        person_id: actor.actor_person_id,
        service_id: body.service_id,
        resource_id: body.resource_id,
        slot_start: body.slot_start,
        slot_end: body.slot_end,
        idempotency_key: body.idempotency_key,
      });

      return reply.code(201).send({ ok: true, data: hold });
    } catch (err: any) {
      const errorMap: Record<string, { code: number; error: string }> = {
        SLOT_ALREADY_HELD: { code: 409, error: 'SLOT_ALREADY_HELD' },
        SLOT_ALREADY_BOOKED: { code: 409, error: 'SLOT_ALREADY_BOOKED' },
        IDEMPOTENCY_KEY_REUSED: { code: 409, error: 'IDEMPOTENCY_KEY_REUSED' },
      };
      const mapped = errorMap[err.message];
      if (mapped) {
        return sendError(reply, mapped.code, mapped.error, err.message);
      }
      logger.error({ error: err.message }, 'Failed to create booking hold');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
   * 4. DELETE /holds/:hold_id — Release a hold (CHROMA_BOOKING_CREATE)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.delete('/holds/:hold_id', async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = (request as any).actor as any | undefined;
    if (!actor?.actor_person_id) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    try {
      const { hold_id } = request.params as { hold_id: string };
      holdService.releaseHold(hold_id, actor.actor_person_id);
      return sendOk(reply, { message: 'Hold released' });
    } catch (err: any) {
      const errorMap: Record<string, { code: number; error: string }> = {
        HOLD_NOT_FOUND: { code: 404, error: 'HOLD_NOT_FOUND' },
        FORBIDDEN: { code: 403, error: 'FORBIDDEN' },
        HOLD_NOT_ACTIVE: { code: 409, error: 'HOLD_NOT_ACTIVE' },
      };
      const mapped = errorMap[err.message];
      if (mapped) {
        return sendError(reply, mapped.code, mapped.error, err.message);
      }
      logger.error({ error: err.message }, 'Failed to release hold');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
   * 6. GET /bookings — List user's bookings (CHROMA_BOOKING_READ)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.get('/bookings', async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = (request as any).actor as any | undefined;
    if (!actor?.actor_person_id) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    try {
      const { status, limit = '20', offset = '0' } = request.query as {
        status?: string;
        limit?: string;
        offset?: string;
      };

      const limitNum = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);
      const offsetNum = Math.max(parseInt(offset, 10) || 0, 0);

      let sql = `
        SELECT b.*, s.name as service_name, s.session_type, s.duration_minutes,
               r.name as resource_name
        FROM chroma_bookings b
        LEFT JOIN chroma_services s ON b.service_id = s.service_id
        LEFT JOIN chroma_resources r ON b.resource_id = r.resource_id
        WHERE b.person_id = ?
      `;
      const params: any[] = [actor.actor_person_id];

      if (status) {
        sql += ' AND b.status = ?';
        params.push(status);
      }

      sql += ' ORDER BY b.slot_start DESC LIMIT ? OFFSET ?';
      params.push(limitNum, offsetNum);

      const bookings = db.prepare(sql).all(...params);

      // Count total
      let countSql = 'SELECT COUNT(*) as total FROM chroma_bookings WHERE person_id = ?';
      const countParams: any[] = [actor.actor_person_id];
      if (status) {
        countSql += ' AND status = ?';
        countParams.push(status);
      }
      const { total } = db.prepare(countSql).get(...countParams);

      return sendOk(reply, {
        bookings,
        pagination: { total, limit: limitNum, offset: offsetNum },
      });
    } catch (err: any) {
      logger.error({ error: err.message }, 'Failed to list bookings');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
   * 7. GET /bookings/:booking_id — Booking detail (CHROMA_BOOKING_READ)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.get('/bookings/:booking_id', async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = (request as any).actor as any | undefined;
    if (!actor?.actor_person_id) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    try {
      const { booking_id } = request.params as { booking_id: string };

      const booking = db
        .prepare(`
          SELECT b.*, s.name as service_name, s.session_type, s.duration_minutes,
                 s.description as service_description, s.max_artworks,
                 r.name as resource_name, r.resource_type,
                 l.name as location_name, l.address as location_address, l.timezone
          FROM chroma_bookings b
          LEFT JOIN chroma_services s ON b.service_id = s.service_id
          LEFT JOIN chroma_resources r ON b.resource_id = r.resource_id
          LEFT JOIN chroma_locations l ON s.location_id = l.location_id
          WHERE b.booking_id = ?
        `)
        .get(booking_id);

      if (!booking) {
        return sendError(reply, 404, 'BOOKING_NOT_FOUND', 'Booking not found');
      }

      // Check ownership (or operator access)
      if (booking.person_id !== actor.actor_person_id) {
        // Allow operators/admins to view any booking
        const caps = actor.capabilities || [];
        if (!caps.includes('cap:chroma.booking.manage')) {
          return sendError(reply, 403, 'FORBIDDEN', 'Not authorized to view this booking');
        }
      }

      // Fetch intake if exists
      const intake = db
        .prepare('SELECT * FROM chroma_booking_intake WHERE booking_id = ?')
        .get(booking_id);

      return sendOk(reply, { ...booking, intake: intake || null });
    } catch (err: any) {
      logger.error({ error: err.message }, 'Failed to get booking detail');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });

  /* ═══════════════════════════════════════════════════════════════
   * 8. POST /bookings/:booking_id/intake — Submit intake form (CHROMA_BOOKING_CREATE)
   * ═══════════════════════════════════════════════════════════════ */
  fastify.post('/bookings/:booking_id/intake', async (request: FastifyRequest, reply: FastifyReply) => {
    const actor = (request as any).actor as any | undefined;
    if (!actor?.actor_person_id) {
      return sendError(reply, 401, 'AUTH_REQUIRED', 'Authentication required');
    }

    try {
      const { booking_id } = request.params as { booking_id: string };
      const body = request.body as {
        artwork_title?: string;
        artwork_medium?: string;
        artwork_dimensions?: string;
        artwork_year?: string;
        special_requirements?: string;
        artist_statement?: string;
        insurance_value_usd?: number;
        fragile?: boolean;
        requires_crating?: boolean;
        metadata_json?: string;
      };

      if (!body.artwork_title) {
        return sendError(reply, 400, 'MISSING_FIELDS', 'artwork_title is required');
      }

      // Validate booking exists and is owned by actor
      const booking = db
        .prepare('SELECT * FROM chroma_bookings WHERE booking_id = ?')
        .get(booking_id);

      if (!booking) {
        return sendError(reply, 404, 'BOOKING_NOT_FOUND', 'Booking not found');
      }

      if (booking.person_id !== actor.actor_person_id) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not authorized to submit intake for this booking');
      }

      if (booking.status !== 'confirmed' && booking.status !== 'intake_complete') {
        return sendError(reply, 409, 'INVALID_STATUS', `Cannot submit intake for booking in ${booking.status} status`);
      }

      // Check if intake already exists (upsert)
      const existingIntake = db
        .prepare('SELECT intake_id FROM chroma_booking_intake WHERE booking_id = ?')
        .get(booking_id);

      if (existingIntake) {
        // Update existing intake
        db.prepare(`
          UPDATE chroma_booking_intake SET
            artwork_title = ?, artwork_medium = ?, artwork_dimensions = ?,
            artwork_year = ?, special_requirements = ?, artist_statement = ?,
            insurance_value_usd = ?, fragile = ?, requires_crating = ?,
            metadata_json = ?, submitted_at = datetime('now')
          WHERE booking_id = ?
        `).run(
          body.artwork_title,
          body.artwork_medium || null,
          body.artwork_dimensions || null,
          body.artwork_year || null,
          body.special_requirements || null,
          body.artist_statement || null,
          body.insurance_value_usd || null,
          body.fragile ? 1 : 0,
          body.requires_crating ? 1 : 0,
          body.metadata_json || null,
          booking_id,
        );
      } else {
        // Insert new intake
        const intake_id = randomUUID();
        db.prepare(`
          INSERT INTO chroma_booking_intake
          (intake_id, booking_id, artwork_title, artwork_medium, artwork_dimensions,
           artwork_year, special_requirements, artist_statement,
           insurance_value_usd, fragile, requires_crating, metadata_json)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          intake_id,
          booking_id,
          body.artwork_title,
          body.artwork_medium || null,
          body.artwork_dimensions || null,
          body.artwork_year || null,
          body.special_requirements || null,
          body.artist_statement || null,
          body.insurance_value_usd || null,
          body.fragile ? 1 : 0,
          body.requires_crating ? 1 : 0,
          body.metadata_json || null,
        );
      }

      // Update booking status to intake_complete
      db.prepare(`UPDATE chroma_bookings SET status = 'intake_complete', updated_at = datetime('now') WHERE booking_id = ?`)
        .run(booking_id);

      const intake = db
        .prepare('SELECT * FROM chroma_booking_intake WHERE booking_id = ?')
        .get(booking_id);

      logger.info({ booking_id, intake_id: intake?.intake_id }, 'Booking intake submitted');

      return reply.code(201).send({ ok: true, data: intake });
    } catch (err: any) {
      logger.error({ error: err.message }, 'Failed to submit booking intake');
      return sendError(reply, 500, 'INTERNAL_ERROR', err.message);
    }
  });
};

export default chromaBookingRoutes;
