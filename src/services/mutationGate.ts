import { FastifyRequest, FastifyReply } from 'fastify';
import Ajv, { ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { randomUUID, createHash } from 'crypto';
import { Actor } from '../auth/token.js';
import { CAPABILITIES, Capability } from '../auth/capabilities.js';
import { trackMutation } from './metrics.js';

const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);

interface MutationContext {
  actor: Actor;
  request: FastifyRequest;
  reply: FastifyReply;
  db: any; // SQLite database instance
  logger: any; // Pino logger
}

interface MutationOptions {
  requiredScopes?: string[];
  requiredCaps?: string[];
  schema?: object;
  objectType: string;
}

type ScopeRequirement = { kind: 'cap'; anyOf: Capability[] } | { kind: 'role'; anyOf: string[] };

const LEGACY_SCOPE_REQUIREMENTS: Record<string, ScopeRequirement> = {
  admin: { kind: 'role', anyOf: ['admin'] },
  'lab:write': { kind: 'cap', anyOf: [CAPABILITIES.LAB_QUEUE_UPDATE] },
  'print:create': { kind: 'cap', anyOf: [CAPABILITIES.OPS_PRINT_ORDERS_CREATE] },
  'print:update': { kind: 'cap', anyOf: [CAPABILITIES.OPS_PRINT_ORDERS_UPDATE] },
  'capture:create': { kind: 'cap', anyOf: [CAPABILITIES.OPS_CAPTURE_SESSIONS_CREATE] },
  'capture:qc': { kind: 'cap', anyOf: [CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE] },
  'capture:approve': { kind: 'cap', anyOf: [CAPABILITIES.OPS_CAPTURE_SESSIONS_UPDATE] },
  'asset:create': { kind: 'cap', anyOf: [CAPABILITIES.OPS_MASTER_ASSETS_CREATE] },
  'asset:certify': { kind: 'cap', anyOf: [CAPABILITIES.OPS_MASTER_ASSETS_UPDATE] },
  'asset:activate': { kind: 'cap', anyOf: [CAPABILITIES.OPS_MASTER_ASSETS_ADMIN] },
  'asset:distribute': { kind: 'cap', anyOf: [CAPABILITIES.OPS_MASTER_ASSETS_ADMIN] },
  'asset:archive': { kind: 'cap', anyOf: [CAPABILITIES.OPS_MASTER_ASSETS_ADMIN] },
  'token:create': { kind: 'cap', anyOf: [CAPABILITIES.OPS_TOKENS_CREATE] },
  'token:update': { kind: 'cap', anyOf: [CAPABILITIES.OPS_TOKENS_UPDATE] },
  'financials:manage': {
    kind: 'cap',
    anyOf: [
      CAPABILITIES.OPS_REVENUE_SPLITS_CREATE,
      CAPABILITIES.OPS_FINANCIALS_CREATE,
      CAPABILITIES.OPS_FINANCIALS_UPDATE,
    ],
  },
  'financials:payout': { kind: 'cap', anyOf: [CAPABILITIES.OPS_FINANCIALS_CREATE] },
  'certification:issue': {
    kind: 'cap',
    anyOf: [CAPABILITIES.OPS_CERTIFICATIONS_CREATE, CAPABILITIES.OPS_CERTIFICATIONS_UPDATE],
  },
  'metadata:write': {
    kind: 'cap',
    anyOf: [CAPABILITIES.OPS_METADATA_CREATE, CAPABILITIES.OPS_ARC_META_CREATE, CAPABILITIES.OPS_PROVENANCE_CREATE],
  },
};

function evaluateAuthority(actor: Actor, requiredCaps?: string[], requiredScopes?: string[]) {
  const actorCaps = new Set(actor.caps ?? []);
  const actorRoles = new Set((actor.roles ?? []).map((role) => role.trim()).filter((role) => role.length > 0));

  const normalizedCaps = (requiredCaps ?? []).filter((cap) => typeof cap === 'string' && cap.trim().length > 0);
  const normalizedScopes = (requiredScopes ?? []).filter(
    (scope) => typeof scope === 'string' && scope.trim().length > 0,
  );

  const unknownScopes = normalizedScopes.filter((scope) => !LEGACY_SCOPE_REQUIREMENTS[scope]);
  if (unknownScopes.length > 0) {
    return {
      allowed: false,
      unknownScopes,
      required: [...normalizedCaps, ...normalizedScopes],
      present: [...Array.from(actorCaps), ...Array.from(actorRoles).map((role) => `role:${role}`)],
    };
  }

  const hasCapAuthority =
    normalizedCaps.length === 0 ? false : normalizedCaps.some((capability) => actorCaps.has(capability));

  const hasScopeAuthority = normalizedScopes.some((scope) => {
    const requirement = LEGACY_SCOPE_REQUIREMENTS[scope];
    if (!requirement) return false;
    if (requirement.kind === 'role') {
      return requirement.anyOf.some((role) => actorRoles.has(role));
    }
    return requirement.anyOf.some((capability) => actorCaps.has(capability));
  });

  const hasAnyRequirement = normalizedCaps.length > 0 || normalizedScopes.length > 0;
  const allowed = hasAnyRequirement ? hasCapAuthority || hasScopeAuthority : true;

  return {
    allowed,
    unknownScopes: [] as string[],
    required: [...normalizedCaps, ...normalizedScopes],
    present: [...Array.from(actorCaps), ...Array.from(actorRoles).map((role) => `role:${role}`)],
  };
}

function classifyMutationError(error: unknown): { statusCode: number; error: string; reason: string } {
  if (error && typeof error === 'object') {
    const statusCode = (error as any).statusCode;
    const errorCode = (error as any).error;
    const reason = (error as any).reason;

    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 600) {
      return {
        statusCode,
        error: typeof errorCode === 'string' && errorCode.length > 0 ? errorCode : 'MUTATION_FAILED',
        reason: typeof reason === 'string' && reason.length > 0 ? reason : 'Mutation failed',
      };
    }
  }

  const message = error instanceof Error ? error.message : String(error);

  if (error instanceof Error && ['TypeError', 'ReferenceError', 'SyntaxError'].includes(error.name)) {
    return {
      statusCode: 500,
      error: 'MUTATION_FAILED',
      reason: message,
    };
  }

  const normalized = message.toLowerCase();
  if (normalized.includes('not found') || normalized.includes('does not exist')) {
    if (
      normalized.includes("'undefined'") ||
      normalized.includes("'null'") ||
      normalized.includes(' undefined') ||
      normalized.includes(' null')
    ) {
      return {
        statusCode: 400,
        error: 'INVALID_REQUEST',
        reason: message,
      };
    }
    return {
      statusCode: 404,
      error: 'NOT_FOUND',
      reason: message,
    };
  }

  if (normalized.includes('already') || normalized.includes('exists') || normalized.includes('unique')) {
    return {
      statusCode: 409,
      error: 'CONFLICT',
      reason: message,
    };
  }

  return {
    statusCode: 400,
    error: 'INVALID_REQUEST',
    reason: message,
  };
}

/**
 * Mutation gate: encapsulates the full auth -> authz -> validate -> mutate -> audit pipeline
 *
 * Usage:
 *   const result = await executeMutation(ctx, options, async (validatedData) => {
 *     // Perform the actual database mutation
 *     return { objectId, beforeSnapshot, afterSnapshot };
 *   });
 */
export async function executeMutation<T = any>(
  ctx: MutationContext,
  options: MutationOptions,
  mutationFn: (validatedData: T) => Promise<{
    objectId: string;
    action: string;
    beforeSnapshot?: any;
    afterSnapshot: any;
    statusCode?: number;
    eventId?: string;
    timestamp?: string;
  }>,
) {
  const { actor, request, reply, db, logger } = ctx;
  const { requiredCaps, requiredScopes, schema, objectType } = options;

  // Step 1: Authentication check (actor should already be set by auth plugin)
  if (!actor) {
    return reply.code(401).send({
      ok: false,
      error: 'UNAUTHORIZED',
      reason: 'Authentication required',
    });
  }

  // Step 2: Authorization check (caps only)
  const authority = evaluateAuthority(actor, requiredCaps, requiredScopes);
  if (authority.unknownScopes.length > 0) {
    logger.error(
      {
        actor: actor.actor_person_id,
        requiredScopes,
        unknownScopes: authority.unknownScopes,
        path: request.url,
      },
      'Authorization scope mapping missing',
    );
    return reply.code(500).send({
      ok: false,
      error: 'AUTH_SCOPE_UNMAPPED',
      reason: `Unmapped scope(s): ${authority.unknownScopes.join(', ')}`,
    });
  }

  if (!authority.allowed) {
    logger.warn(
      {
        actor: actor.actor_person_id,
        required: authority.required,
        present: authority.present,
        path: request.url,
      },
      'Authorization failed: insufficient authority',
    );

    return reply.code(403).send({
      ok: false,
      error: 'FORBIDDEN',
      reason: 'Missing required capability or scope',
      required: authority.required,
      present: authority.present,
    });
  }

  // Step 3: Schema validation (if provided)
  const validatedData: T = request.body as T;

  if (schema) {
    const validate: ValidateFunction = ajv.compile(schema);
    const valid = validate(request.body);

    if (!valid) {
      logger.warn(
        {
          actor: actor.actor_person_id,
          errors: validate.errors,
          body: request.body,
        },
        'Schema validation failed',
      );

      return reply.code(400).send({
        ok: false,
        error: 'VALIDATION_ERROR',
        reason: 'Request body does not match schema',
        details: validate.errors,
      });
    }
  }

  // Step 4: Execute the mutation
  let mutationResult;
  try {
    mutationResult = await mutationFn(validatedData);
  } catch (error: any) {
    const classification = classifyMutationError(error);
    logger.error(
      {
        actor: actor.actor_person_id,
        error: error.message,
        stack: error.stack,
      },
      'Mutation execution failed',
    );

    return reply.code(classification.statusCode).send({
      ok: false,
      error: classification.error,
      reason: classification.reason,
    });
  }

  // Step 5: Audit logging (append-only)
  const {
    objectId,
    action,
    beforeSnapshot,
    afterSnapshot,
    statusCode,
    eventId: eventIdOverride,
    timestamp: timestampOverride,
  } = mutationResult;
  const eventId = eventIdOverride || randomUUID();
  const timestamp = timestampOverride || new Date().toISOString();

  // Compute signature hash for non-repudiation
  const signaturePayload = JSON.stringify({
    eventId,
    timestamp,
    actor: actor.actor_person_id,
    action,
    objectType,
    objectId,
    beforeSnapshot,
    afterSnapshot,
  });

  const crypto = await import('crypto');
  const signatureHash = crypto.createHash('sha256').update(signaturePayload).digest('hex');

  try {
    const auditStmt = db.prepare(`
      INSERT INTO audit_events (
        event_id, timestamp, actor_person_id, action, object_type, object_id,
        reason_code, note, before_snapshot_json, after_snapshot_json,
        ip_ref, device_ref, signature_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    auditStmt.run(
      eventId,
      timestamp,
      actor.actor_person_id,
      action,
      objectType,
      objectId,
      'mutation_gate', // reason_code
      request.url, // note (request path)
      beforeSnapshot ? JSON.stringify(beforeSnapshot) : null,
      JSON.stringify(afterSnapshot),
      actor.ip_ref || request.ip,
      actor.device_ref || request.headers['user-agent'],
      signatureHash,
    );

    logger.info(
      {
        eventId,
        actor: actor.actor_person_id,
        action,
        objectType,
        objectId,
      },
      'Mutation audit event recorded',
    );

    // Track mutation for metrics
    trackMutation(objectType, action);
  } catch (auditError: any) {
    logger.error(
      {
        actor: actor.actor_person_id,
        error: auditError.message,
      },
      'Failed to write audit event',
    );
    // Don't fail the mutation, but log the audit failure
  }

  // Step 6: Return success response
  return reply.code(statusCode ?? 200).send({
    ok: true,
    data: afterSnapshot,
  });
}

/**
 * Helper to extract mutation context from Fastify request/reply
 */
export function getMutationContext(request: FastifyRequest, reply: FastifyReply): MutationContext {
  return {
    actor: (request as any).actor,
    request,
    reply,
    db: (request.server as any).db,
    logger: request.log,
  };
}

/**
 * Batch mutation gate: execute multiple mutations in a single transaction
 * All mutations succeed or all fail (atomic operation)
 *
 * Usage:
 *   const result = await executeBatchMutation(ctx, options, items, async (validatedItem) => {
 *     // Perform mutation for single item
 *     return { objectId, action, afterSnapshot };
 *   });
 */
export async function executeBatchMutation<T = any>(
  ctx: MutationContext,
  options: MutationOptions,
  items: T[],
  mutationFn: (
    validatedData: T,
    index: number,
  ) =>
    | {
        objectId: string;
        action: string;
        beforeSnapshot?: any;
        afterSnapshot: any;
      }
    | Promise<{
        objectId: string;
        action: string;
        beforeSnapshot?: any;
        afterSnapshot: any;
      }>,
) {
  const { actor, request, reply, db, logger } = ctx;
  const { requiredCaps, requiredScopes, schema, objectType } = options;

  // Step 1: Authentication check
  if (!actor) {
    return reply.code(401).send({
      ok: false,
      error: 'UNAUTHORIZED',
      reason: 'Authentication required',
    });
  }

  // Step 2: Authorization check (caps only)
  const authority = evaluateAuthority(actor, requiredCaps, requiredScopes);
  if (authority.unknownScopes.length > 0) {
    logger.error(
      {
        actor: actor.actor_person_id,
        requiredScopes,
        unknownScopes: authority.unknownScopes,
        path: request.url,
      },
      'Batch authorization scope mapping missing',
    );
    return reply.code(500).send({
      ok: false,
      error: 'AUTH_SCOPE_UNMAPPED',
      reason: `Unmapped scope(s): ${authority.unknownScopes.join(', ')}`,
    });
  }

  if (!authority.allowed) {
    logger.warn(
      {
        actor: actor.actor_person_id,
        required: authority.required,
        present: authority.present,
        path: request.url,
      },
      'Batch authorization failed: insufficient authority',
    );

    return reply.code(403).send({
      ok: false,
      error: 'FORBIDDEN',
      reason: 'Missing required capability or scope',
      required: authority.required,
      present: authority.present,
    });
  }

  // Step 3: Validate all items if schema provided
  const validatedItems: T[] = [];
  if (schema) {
    const validate: ValidateFunction = ajv.compile(schema);

    for (let i = 0; i < items.length; i++) {
      const valid = validate(items[i]);
      if (!valid) {
        logger.warn(
          {
            actor: actor.actor_person_id,
            itemIndex: i,
            errors: validate.errors,
          },
          'Batch validation failed for item',
        );

        return reply.code(400).send({
          ok: false,
          error: 'VALIDATION_ERROR',
          reason: `Item ${i} does not match schema`,
          itemIndex: i,
          details: validate.errors,
        });
      }
      validatedItems.push(items[i]);
    }
  } else {
    validatedItems.push(...items);
  }

  // Step 4: Execute mutations in transaction
  const results: any[] = [];
  const auditEvents: any[] = [];

  try {
    // Begin transaction
    const transaction = db.transaction(() => {
      for (let i = 0; i < validatedItems.length; i++) {
        const result = mutationFn(validatedItems[i], i);
        if ((result as any)?.then) {
          throw new Error('Batch mutation functions must be synchronous');
        }
        results.push(result);

        // Prepare audit event
        const eventId = randomUUID();
        const timestamp = new Date().toISOString();
        const { objectId, action, beforeSnapshot, afterSnapshot } = result as any;

        const signaturePayload = JSON.stringify({
          eventId,
          timestamp,
          actor: actor.actor_person_id,
          action,
          objectType,
          objectId,
          beforeSnapshot,
          afterSnapshot,
        });

        const signatureHash = createHash('sha256').update(signaturePayload).digest('hex');

        auditEvents.push({
          eventId,
          timestamp,
          actor: actor.actor_person_id,
          action,
          objectId,
          beforeSnapshot,
          afterSnapshot,
          signatureHash,
        });
      }
    });

    // Execute transaction
    transaction();

    // Step 5: Write audit events (outside transaction to avoid rollback on audit failure)
    for (const event of auditEvents) {
      try {
        db.prepare(
          `
          INSERT INTO audit_events (
            event_id, timestamp, actor_person_id, action, object_type, object_id,
            reason_code, note, before_snapshot_json, after_snapshot_json,
            ip_ref, device_ref, signature_hash
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          event.eventId,
          event.timestamp,
          event.actor,
          event.action,
          objectType,
          event.objectId,
          'batch_mutation',
          request.url,
          event.beforeSnapshot ? JSON.stringify(event.beforeSnapshot) : null,
          JSON.stringify(event.afterSnapshot),
          actor.ip_ref || request.ip,
          actor.device_ref || request.headers['user-agent'],
          event.signatureHash,
        );

        trackMutation(objectType, event.action);
      } catch (auditError: any) {
        logger.error(
          {
            eventId: event.eventId,
            error: auditError.message,
          },
          'Failed to write batch audit event',
        );
      }
    }

    logger.info(
      {
        actor: actor.actor_person_id,
        objectType,
        itemCount: results.length,
      },
      'Batch mutation completed',
    );

    return reply.code(200).send({
      ok: true,
      count: results.length,
      data: results.map((r: any) => r.afterSnapshot),
    });
  } catch (error: any) {
    const classification = classifyMutationError(error);
    logger.error(
      {
        actor: actor.actor_person_id,
        error: error.message,
        stack: error.stack,
      },
      'Batch mutation failed - transaction rolled back',
    );

    return reply.code(classification.statusCode).send({
      ok: false,
      error: classification.error,
      reason: classification.reason,
    });
  }
}
