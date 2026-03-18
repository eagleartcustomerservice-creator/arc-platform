import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { randomUUID } from 'crypto';
import { trackMutation } from './metrics.js';
const ajv = new Ajv({ allErrors: true, strict: false });
addFormats(ajv);
/**
 * Mutation gate: encapsulates the full auth -> authz -> validate -> mutate -> audit pipeline
 *
 * Usage:
 *   const result = await executeMutation(ctx, options, async (validatedData) => {
 *     // Perform the actual database mutation
 *     return { objectId, beforeSnapshot, afterSnapshot };
 *   });
 */
export async function executeMutation(ctx, options, mutationFn) {
    const { actor, request, reply, db, logger } = ctx;
    const { requiredScopes, schema, objectType } = options;
    // Step 1: Authentication check (actor should already be set by auth plugin)
    if (!actor) {
        return reply.code(401).send({
            ok: false,
            error: 'UNAUTHORIZED',
            reason: 'Authentication required'
        });
    }
    // Step 2: Authorization check (scope validation)
    const hasRequiredScope = requiredScopes.some(scope => actor.roles?.includes(scope));
    if (!hasRequiredScope) {
        logger.warn({
            actor: actor.actor_person_id,
            requiredScopes,
            actualRoles: actor.roles,
            path: request.url
        }, 'Authorization failed: insufficient scopes');
        return reply.code(403).send({
            ok: false,
            error: 'FORBIDDEN',
            reason: `Missing required scope(s): ${requiredScopes.join(' or ')}`
        });
    }
    // Step 3: Schema validation (if provided)
    let validatedData = request.body;
    if (schema) {
        const validate = ajv.compile(schema);
        const valid = validate(request.body);
        if (!valid) {
            logger.warn({
                actor: actor.actor_person_id,
                errors: validate.errors,
                body: request.body
            }, 'Schema validation failed');
            return reply.code(400).send({
                ok: false,
                error: 'VALIDATION_ERROR',
                reason: 'Request body does not match schema',
                details: validate.errors
            });
        }
    }
    // Step 4: Execute the mutation
    let mutationResult;
    try {
        mutationResult = await mutationFn(validatedData);
    }
    catch (error) {
        logger.error({
            actor: actor.actor_person_id,
            error: error.message,
            stack: error.stack
        }, 'Mutation execution failed');
        return reply.code(500).send({
            ok: false,
            error: 'MUTATION_FAILED',
            reason: error.message
        });
    }
    // Step 5: Audit logging (append-only)
    const eventId = randomUUID();
    const timestamp = new Date().toISOString();
    const { objectId, action, beforeSnapshot, afterSnapshot } = mutationResult;
    // Compute signature hash for non-repudiation
    const signaturePayload = JSON.stringify({
        eventId,
        timestamp,
        actor: actor.actor_person_id,
        action,
        objectType,
        objectId,
        beforeSnapshot,
        afterSnapshot
    });
    const crypto = await import('crypto');
    const signatureHash = crypto
        .createHash('sha256')
        .update(signaturePayload)
        .digest('hex');
    try {
        const auditStmt = db.prepare(`
      INSERT INTO audit_events (
        event_id, timestamp, actor_person_id, action, object_type, object_id,
        reason_code, note, before_snapshot_json, after_snapshot_json,
        ip_ref, device_ref, signature_hash
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
        auditStmt.run(eventId, timestamp, actor.actor_person_id, action, objectType, objectId, 'mutation_gate', // reason_code
        request.url, // note (request path)
        beforeSnapshot ? JSON.stringify(beforeSnapshot) : null, JSON.stringify(afterSnapshot), actor.ip_ref || request.ip, actor.device_ref || request.headers['user-agent'], signatureHash);
        logger.info({
            eventId,
            actor: actor.actor_person_id,
            action,
            objectType,
            objectId
        }, 'Mutation audit event recorded');
        // Track mutation for metrics
        trackMutation(objectType, action);
    }
    catch (auditError) {
        logger.error({
            actor: actor.actor_person_id,
            error: auditError.message
        }, 'Failed to write audit event');
        // Don't fail the mutation, but log the audit failure
    }
    // Step 6: Return success response
    return reply.code(200).send({
        ok: true,
        data: afterSnapshot
    });
}
/**
 * Helper to extract mutation context from Fastify request/reply
 */
export function getMutationContext(request, reply) {
    return {
        actor: request.actor,
        request,
        reply,
        db: request.server.db,
        logger: request.log
    };
}
