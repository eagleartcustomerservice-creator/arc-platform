import { FastifyReply, FastifyRequest } from 'fastify';
import { Actor } from './token.js';
import { ACTION_CAPABILITIES, Action } from './actions.js';
import { Capability } from './capabilities.js';

type AuthRequired = { ok: false; error: 'AUTH_REQUIRED'; reason: 'AUTH_REQUIRED' };
type ForbiddenReason = 'ROLE_REQUIRED' | 'ROLE_ANY_REQUIRED' | 'ROLE_ALL_REQUIRED' | 'CAPABILITY_REQUIRED';
type Forbidden = {
  ok: false;
  error: 'FORBIDDEN';
  reason: ForbiddenReason;
  required: string[];
  present: string[];
};

function sendAuthRequired(reply: FastifyReply): AuthRequired {
  const payload: AuthRequired = {
    ok: false,
    error: 'AUTH_REQUIRED',
    reason: 'AUTH_REQUIRED',
  };
  reply.code(401).send(payload);
  return payload;
}

function sendForbidden(reply: FastifyReply, reason: ForbiddenReason, required: string[], present: string[]): Forbidden {
  const payload: Forbidden = {
    ok: false,
    error: 'FORBIDDEN',
    reason,
    required,
    present,
  };
  reply.code(403).send(payload);
  return payload;
}

export function requireActor(req: FastifyRequest, reply: FastifyReply): Actor | null {
  const actor = (req as any).actor as Actor | undefined;
  if (!actor) {
    sendAuthRequired(reply);
    return null;
  }
  return actor;
}

export function requireAny(req: FastifyRequest, reply: FastifyReply, capabilities: string[]): Actor | null {
  const actor = requireActor(req, reply);
  if (!actor) return null;
  const granted = getGrantedCapabilities(actor);
  const hasAny = capabilities.some((capability) => granted.has(capability));
  if (!hasAny) {
    sendForbidden(reply, 'CAPABILITY_REQUIRED', capabilities, Array.from(granted));
    return null;
  }
  return actor;
}

export function requireAll(req: FastifyRequest, reply: FastifyReply, capabilities: string[]): Actor | null {
  const actor = requireActor(req, reply);
  if (!actor) return null;
  const granted = getGrantedCapabilities(actor);
  const missing = capabilities.filter((capability) => !granted.has(capability));
  if (missing.length > 0) {
    sendForbidden(reply, 'CAPABILITY_REQUIRED', capabilities, Array.from(granted));
    return null;
  }
  return actor;
}

function getGrantedCapabilities(actor: Actor): Set<string> {
  return new Set<string>(actor.caps);
}

function checkCapability(req: FastifyRequest, reply: FastifyReply, capability: Capability): Actor | null {
  const actor = requireActor(req, reply);
  if (!actor) return null;
  const granted = getGrantedCapabilities(actor);
  if (!granted.has(capability)) {
    sendForbidden(reply, 'CAPABILITY_REQUIRED', [capability], Array.from(granted));
    return null;
  }
  return actor;
}

export function requireCapability(capability: Capability) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const actor = checkCapability(req, reply, capability);
    if (!actor) {
      return reply;
    }
  };
}

export function checkAction(req: FastifyRequest, reply: FastifyReply, action: Action): Actor | null {
  const capability = ACTION_CAPABILITIES[action];
  if (!capability) {
    reply.code(500).send({
      ok: false,
      error: 'ACTION_UNMAPPED',
      reason: action,
    });
    return null;
  }
  return checkCapability(req, reply, capability);
}

export function requireAction(action: Action) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const actor = checkAction(req, reply, action);
    if (!actor) {
      return reply;
    }
  };
}
