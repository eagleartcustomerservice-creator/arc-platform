import type { PolicyRule, PolicyDecisionV2, PolicyRequest, ToolDefinition, ObligationType, Obligation } from '../types.js';

/**
 * Built-in policy rules for the Cortex Governance rules engine.
 *
 * Implements deny-by-default posture from policy_rules_v1.rego:
 *   Hard stops → Role gates → Capability check → Classification gate →
 *   License validation → Risk-tier human → Break-glass gate → Obligation assembly
 *
 * Priority-ordered: lower number = evaluated first.
 * First rule where match() → true AND evaluate() → non-null wins.
 */

// ═══════════════════════════════════════════════════════════════
// Hard Stops — unconditional deny, no override
// ═══════════════════════════════════════════════════════════════

// deny_reason: "TRAINING_REQUIRES_LICENSE"
// classification == "ai_generated" AND purpose == "training" AND no license
const hardStopTrainingLicense: PolicyRule = {
  rule_id: 'rule.hard_stop.training_requires_license',
  priority: 1,
  description: 'AI-generated asset used for training requires an active license',
  match: (request) =>
    request.object.classification === 'ai_generated' &&
    request.context.purpose === 'training',
  evaluate: (request, tool) => {
    if (!request.object.license_ids || request.object.license_ids.length === 0) {
      return deny(tool, 'AI-generated asset used for training requires an active license', ['TRAINING_REQUIRES_LICENSE']);
    }
    return null;
  },
};

// deny_reason: "USER_UPLOAD_PUBLIC_BLOCKED"
// provenance == "user_uploaded" AND destination == "public"
const hardStopUserUploadPublic: PolicyRule = {
  rule_id: 'rule.hard_stop.user_upload_public_blocked',
  priority: 2,
  description: 'User-uploaded assets cannot be published to public destinations',
  match: (request) =>
    request.object.provenance === 'user_uploaded' &&
    request.context.destination === 'public',
  evaluate: (_request, tool) =>
    deny(tool, 'User-uploaded assets cannot be published to public destinations', ['USER_UPLOAD_PUBLIC_BLOCKED']),
};

// deny_reason: "MASTER_EXTERNAL_BLOCKED"
// object.kind == "asset" AND classification == "chroma_certified" AND destination == "external"
const hardStopMasterExternal: PolicyRule = {
  rule_id: 'rule.hard_stop.master_external_blocked',
  priority: 3,
  description: 'Chroma-certified master assets cannot be sent to external destinations',
  match: (request) =>
    request.object.kind === 'asset' &&
    request.object.classification === 'chroma_certified' &&
    request.context.destination === 'external',
  evaluate: (_request, tool) =>
    deny(tool, 'Chroma-certified master assets cannot be sent to external destinations', ['MASTER_EXTERNAL_BLOCKED']),
};

// ═══════════════════════════════════════════════════════════════
// Role-Gated Verb Allowlists
// ═══════════════════════════════════════════════════════════════

/** Verbs each restricted role may invoke. All other verbs require operator/admin/service. */
const ROLE_VERB_ALLOWLIST: Record<string, Set<string>> = {
  artist: new Set([
    'asset.record.read', 'asset.view', 'asset.metadata.read', 'asset.provenance.read',
    'derivative.job.status', 'derivative.list',
    'listing.create', 'listing.update',
    'mint.request.create',
    'license.request.create',
  ]),
  fulfillment: new Set([
    'order.create', 'order.quote', 'order.route',
    'print.job.create', 'print.job.dispatch', 'print.job.status',
    'print.preset.bundle.build', 'print.preset.bundle.hash',
    'fulfillment.create', 'fulfillment.dispatch', 'fulfillment.cancel', 'fulfillment.status',
  ]),
  collector: new Set([
    'license.request.create',
    'license.entitlement.check',
    'order.create', 'order.quote',
    'asset.view', 'asset.metadata.read',
  ]),
};

/** Roles that bypass verb allowlists entirely. */
const UNRESTRICTED_ROLES = new Set(['operator', 'admin', 'super_admin']);

const roleVerbGate: PolicyRule = {
  rule_id: 'rule.role_verb_gate',
  priority: 5,
  description: 'Restricted roles (artist, fulfillment, collector) may only invoke allowlisted verbs',
  match: (request) => {
    // Service accounts bypass
    if (request.subject.kind === 'service') return false;
    // If subject has any unrestricted role, bypass
    if (request.subject.roles.some((r) => UNRESTRICTED_ROLES.has(r))) return false;
    return true;
  },
  evaluate: (request, tool) => {
    const verb = request.action;
    // Check if any of the subject's roles allow this verb
    for (const role of request.subject.roles) {
      const allowed = ROLE_VERB_ALLOWLIST[role];
      if (allowed && allowed.has(verb)) return null; // allowed, continue to next rule
    }
    return deny(tool, `Role(s) [${request.subject.roles.join(', ')}] not authorized for verb: ${verb}`, ['ROLE_VERB_DENIED']);
  },
};

// ═══════════════════════════════════════════════════════════════
// Existing Rules (backward compat) — enhanced
// ═══════════════════════════════════════════════════════════════

// ── Rule: Capability Check (replicates PDP Gate 2) ──

const capabilityCheck: PolicyRule = {
  rule_id: 'rule.capability_check',
  priority: 10,
  description: 'Deny if subject lacks required capabilities (service/admin bypass)',
  match: (_request, tool) => tool.required_capabilities.length > 0,
  evaluate: (request, tool) => {
    if (request.subject.kind === 'service') return null;
    if (request.subject.roles.includes('admin') || request.subject.roles.includes('super_admin')) return null;

    for (const required of tool.required_capabilities) {
      if (!request.subject.capabilities.includes(required)) {
        return deny(tool, `Missing required capability: ${required}`, ['MISSING_CAPABILITY']);
      }
    }
    return null;
  },
};

// ── Rule: Auth Role Check (from enrichment metadata) ──

const authRoleCheck: PolicyRule = {
  rule_id: 'rule.auth_role_check',
  priority: 15,
  description: 'Deny if subject lacks required roles from tool auth metadata',
  match: (_request, tool) => !!tool.auth?.required_roles && tool.auth.required_roles.length > 0,
  evaluate: (request, tool) => {
    if (request.subject.kind === 'service') return null;

    const requiredRoles = tool.auth!.required_roles;
    const hasRole = requiredRoles.some((r) => request.subject.roles.includes(r));
    if (!hasRole) {
      return deny(tool, `Requires one of roles: ${requiredRoles.join(', ')}`, ['AUTH_ROLE_DENIED']);
    }
    return null;
  },
};

// ── Rule: Classification Gate (replicates PDP Gate 3) ──

const classificationGate: PolicyRule = {
  rule_id: 'rule.classification_gate',
  priority: 20,
  description: 'Block AI exports without license; block tier-2 on unclassified',
  match: (request) => request.object.kind === 'asset',
  evaluate: (request, tool) => {
    if (request.action === 'asset.export' && request.object.classification === 'ai_generated') {
      if (!request.object.license_ids || request.object.license_ids.length === 0) {
        return deny(tool, 'AI-generated asset export requires an active license', ['AI_EXPORT_NO_LICENSE']);
      }
    }
    if (tool.risk_tier === 2 && request.object.classification === 'unknown') {
      return deny(tool, 'High-risk action on unclassified asset is not permitted', ['UNCLASSIFIED_HIGH_RISK']);
    }
    return null;
  },
};

// ── Rule: License Validation ──

const licenseValidation: PolicyRule = {
  rule_id: 'rule.license_validation',
  priority: 30,
  description: 'For license.* verbs, verify object has license_ids when required',
  match: (request) => request.action.startsWith('license.grant') || request.action === 'license.delivery.package',
  evaluate: (request, tool) => {
    if (!request.object.license_ids || request.object.license_ids.length === 0) {
      return deny(tool, 'License operation requires associated license_ids on the object', ['MISSING_LICENSE_IDS']);
    }
    return null;
  },
};

// ── Rule: Risk Tier Human Approval (replicates PDP Gate 4) ──

const riskTierHuman: PolicyRule = {
  rule_id: 'rule.risk_tier_human',
  priority: 40,
  description: 'Set requires_human_approval for irreversible tier-2 actions',
  match: (_request, tool) => tool.risk_tier === 2 && !tool.reversible,
  evaluate: () => null, // Handled in obligation assembly
};

// ── Rule: Break Glass Gate ──

const breakGlassGate: PolicyRule = {
  rule_id: 'rule.break_glass_gate',
  priority: 50,
  description: 'If tool.auth.break_glass=true, require explicit admin role',
  match: (_request, tool) => tool.auth?.break_glass === true,
  evaluate: (request, tool) => {
    const requiredRoles = tool.auth?.required_roles ?? ['super_admin'];
    const hasRole = requiredRoles.some((r) => request.subject.roles.includes(r));

    if (!hasRole && request.subject.kind !== 'service') {
      return deny(tool, `Break-glass action requires one of: ${requiredRoles.join(', ')}`, ['BREAK_GLASS_DENIED']);
    }
    return null;
  },
};

// ═══════════════════════════════════════════════════════════════
// Obligation Assembly — deny-by-default final gate
// ═══════════════════════════════════════════════════════════════

/**
 * Obligation templates from policy_rules_v1.rego:
 *
 * external derivative  → watermark(visible/standard) + downsample(4096) + expiry(86400s) + audit(full)
 * public destination   → approval(publish)
 * mint.*               → evidence(certification, provenance_anchor, hash.sha256)
 * ops.migrations.run   → approval(break_glass_ops) + backup_attestation
 * break_glass tools    → approval(break_glass_ops) + backup_attestation
 */

const obligationAssembly: PolicyRule = {
  rule_id: 'rule.obligation_assembly',
  priority: 100,
  description: 'Deny-by-default obligation assembly with Rego-spec templates',
  match: () => true,
  evaluate: (request, tool) => {
    const obligations: Obligation[] = [];
    const seen = new Set<string>(); // track by type+variant key to avoid dupes

    const add = (obl: Obligation, key?: string) => {
      const k = key ?? obl.type;
      if (!seen.has(k)) {
        seen.add(k);
        obligations.push(obl);
      }
    };

    // ── Tool default obligations ──
    for (const type of tool.default_obligations) {
      add(buildObligation(type, request));
    }

    // ── Template: external derivative → watermark + downsample + expiry + audit ──
    if (
      request.context.destination === 'external' &&
      (request.object.kind === 'derivative' || request.action.startsWith('derivative.'))
    ) {
      add({
        type: 'watermark',
        params: { mode: 'visible', strength: 'standard' },
        enforced_by: 'compliance.watermark.apply',
      });
      add({
        type: 'downsample',
        params: { max_px: 4096 },
        enforced_by: 'compliance.output.scan',
      });
      add({
        type: 'expiry',
        params: { ttl_seconds: 86400 },
        enforced_by: 'governance.audit_spine',
      });
      add({
        type: 'audit_trail',
        params: { level: 'full' },
        enforced_by: 'governance.audit_spine',
      });
    }

    // ── Template: public destination → approval(publish) ──
    if (request.context.destination === 'public') {
      add({
        type: 'approval',
        params: { approval_type: 'publish' },
        enforced_by: 'governance.approval_gate',
      });
    }

    // ── Template: mint.* → evidence(certification, provenance_anchor, hash.sha256) ──
    if (request.action.startsWith('mint.')) {
      add(
        {
          type: 'evidence',
          params: { required: ['certification', 'provenance_anchor', 'hash.sha256'] },
          enforced_by: 'governance.evidence_gate',
        },
        'evidence.mint',
      );
    }

    // ── Template: ops.migrations.run / break_glass → approval + backup_attestation ──
    if (request.action === 'ops.migrations.run' || request.action === 'ops.migration.run') {
      add({
        type: 'approval',
        params: { approval_type: 'break_glass_ops' },
        enforced_by: 'governance.approval_gate',
      }, 'approval.break_glass');
      add({
        type: 'backup_attestation',
        params: {},
        enforced_by: 'governance.evidence_gate',
      });
    } else if (tool.auth?.break_glass === true) {
      add({
        type: 'approval',
        params: { approval_type: 'break_glass_ops' },
        enforced_by: 'governance.approval_gate',
      }, 'approval.break_glass');
      add({
        type: 'backup_attestation',
        params: {},
        enforced_by: 'governance.evidence_gate',
      });
    }

    // ── Contextual: external destination → watermark (general, non-derivative) ──
    if (
      request.context.destination === 'external' &&
      !request.action.startsWith('derivative.') &&
      request.object.kind !== 'derivative' &&
      tool.risk_tier >= 1
    ) {
      add({
        type: 'watermark',
        params: { mode: 'invisible', strength: 'standard' },
        enforced_by: 'compliance.watermark.apply',
      });
    }

    // ── Contextual: export/bundle → rights_proof ──
    if (request.action.startsWith('asset.export') || request.action === 'license.bundle') {
      add({
        type: 'rights_proof',
        params: { license_id: request.context.license_id ?? null },
        enforced_by: 'compliance.rights.check',
      });
    }

    // ── All tier-2 → audit_trail ──
    if (tool.risk_tier === 2) {
      add({
        type: 'audit_trail',
        params: {},
        enforced_by: 'governance.audit_spine',
      });
    }

    const needsHuman = tool.risk_tier === 2 && !tool.reversible;

    if (obligations.length > 0) {
      return {
        outcome: 'allow_with_obligations',
        reason: `Allowed with ${obligations.length} obligation(s): ${obligations.map((o) => o.type).join(', ')}`,
        obligations,
        risk_tier: tool.risk_tier,
        requires_human_approval: needsHuman,
        reason_codes: ['POLICY_ALLOW_WITH_OBLIGATIONS'],
      };
    }

    return {
      outcome: 'allow',
      reason: 'POLICY_ALLOW',
      obligations: [],
      risk_tier: tool.risk_tier,
      requires_human_approval: needsHuman,
    };
  },
};

// ═══════════════════════════════════════════════════════════════
// Helpers
// ═══════════════════════════════════════════════════════════════

function deny(tool: ToolDefinition, reason: string, reason_codes: string[]): PolicyDecisionV2 {
  return {
    outcome: 'deny',
    reason,
    obligations: [],
    risk_tier: tool.risk_tier,
    requires_human_approval: false,
    reason_codes,
  };
}

function buildObligation(type: ObligationType, request: PolicyRequest): Obligation {
  switch (type) {
    case 'watermark':
      return { type, params: { mode: 'invisible', strength: 'standard' }, enforced_by: 'compliance.watermark.apply' };
    case 'log':
      return { type, params: {}, enforced_by: 'governance.audit_spine' };
    case 'hash_output':
      return { type, params: { algorithm: 'sha256' }, enforced_by: 'governance.audit_spine' };
    case 'downsample':
      return { type, params: { max_px: 2048 }, enforced_by: 'compliance.output.scan' };
    case 'expiry':
      return { type, params: { ttl_seconds: 259200 }, enforced_by: 'governance.audit_spine' };
    case 'rights_proof':
      return { type, params: { license_id: request.context.license_id ?? null }, enforced_by: 'compliance.rights.check' };
    case 'audit_trail':
      return { type, params: {}, enforced_by: 'governance.audit_spine' };
    case 'on_prem_only':
      return { type, params: {}, enforced_by: 'compliance.output.scan' };
    case 'approval':
      return { type, params: { approval_type: 'general' }, enforced_by: 'governance.approval_gate' };
    case 'evidence':
      return { type, params: { required: [] }, enforced_by: 'governance.evidence_gate' };
    case 'backup_attestation':
      return { type, params: {}, enforced_by: 'governance.evidence_gate' };
    default:
      return { type, params: {}, enforced_by: 'governance.audit_spine' };
  }
}

// ═══════════════════════════════════════════════════════════════
// Export
// ═══════════════════════════════════════════════════════════════

export function getBuiltInRules(): PolicyRule[] {
  return [
    // Hard stops (priority 1-3)
    hardStopTrainingLicense,
    hardStopUserUploadPublic,
    hardStopMasterExternal,
    // Role-gated verb allowlist (priority 5)
    roleVerbGate,
    // Capability + auth checks (priority 10-15)
    capabilityCheck,
    authRoleCheck,
    // Classification + license (priority 20-30)
    classificationGate,
    licenseValidation,
    // Risk tier (priority 40)
    riskTierHuman,
    // Break glass (priority 50)
    breakGlassGate,
    // Final obligation assembly (priority 100)
    obligationAssembly,
  ];
}
