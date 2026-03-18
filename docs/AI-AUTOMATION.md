# Phase 6: AI Automation With Human Gates (Safety Contract)

Status: LOCKED (AI-01)
Applies to: AI-assisted onboarding, pricing guidance, support, marketing automation, and any AI-driven recommendations

Outcome:
- AI can accelerate operations, but it cannot mutate truth.
- All AI recommendations are reviewable artifacts.
- Any state change still flows through the existing invariants:
  - capability enforcement
  - mutation gates
  - event/audit trail

Process chain (locked):
AI recommendation
  -> human review gate
    -> approved mutation
      -> event logged + audit trail

Normative references:
- Build spine: `docs/SPINE.md`
- Capability enforcement: `docs/CAPS.md`
- Mutation/audit discipline: `db/migrations/001_init.sql` (`audit_events`) + mutation gate pattern
- Economy + ledger truth: `docs/ECONOMIC-ENGINE.md`

## 1) Non-Negotiable Safety Rules

1) AI is never a trusted actor.
- AI is not identity.
- AI is not authorization.
- AI is not a signer of truth.

2) AI does not write to authoritative tables.
- AI cannot directly write to:
  - instruments (assets/tokens/listings)
  - settlement artifacts (orders/transfers)
  - ledgers (financial_transactions, earnings)
  - provenance/ARC-META documents (except as proposed drafts)

3) "Human gates" are explicit and auditable.
- Every AI recommendation must have:
  - a deterministic input snapshot reference (what did it see?)
  - a proposed change set (what would change?)
  - a review decision (approve/reject) by a real actor

4) Approved changes follow normal enforcement.
- Even after approval:
  - capability checks still apply
  - validation still applies
  - mutation gates still apply
  - audit events are still written

## 2) Recommendation Artifacts (What AI Produces)

AI output MUST be treated as a proposal artifact with:
- `proposal_id` (stable id)
- `proposal_type` (onboarding|pricing|support|marketing|metadata_suggestion|...)
- `inputs_digest` (sha256 over canonical input snapshot)
- `recommendation_json` (the proposed changes + rationale)
- `created_at`

Rationale requirement:
- AI must provide a minimal "why" that can be reviewed.
- Any claim of certainty must be expressed as a confidence score (0..1).

## 3) Human Review Gate (Approval Contract)

Approval MUST be performed by a real authenticated actor with explicit caps.

Approval record MUST include:
- `proposal_id`
- `decision` (approved|rejected)
- `reviewer_person_id`
- `reviewed_at`
- optional `review_notes`

Hard rule:
- An approval decision creates no side effects unless the subsequent mutation succeeds.

## 4) Approved Mutation (Truth Update)

On approval:
- the system executes a normal route/mutation that:
  - validates payloads
  - enforces caps
  - writes audit events

The mutation must link back to the proposal:
- include `proposal_id` in the audit event note/payload (implementation-specific)

## 5) Where AI Helps (Allowed Domains)

Allowed (AI can propose):
- onboarding checklists (what steps are needed)
- pricing guidance (suggest tier/base_price/demand multipliers; never "set" without review)
- support responses (draft messages; human sends)
- marketing drafts (copy/images; human publishes)
- metadata suggestions (keywords/style; human approves)

Disallowed (AI cannot decide/execute):
- direct payouts, refunds, or ledger corrections
- settlement finalization decisions (sale.settled)
- custody transfers (token.claimed) without explicit verified user action
- any irreversible state change without a human gate

## 6) Completion Gates (No "AI Wrote the Ledger" Disasters)

Phase 6 is complete only when:
- every AI-driven path has an explicit human approval gate
- no AI code path can bypass mutation gates
- all approved changes produce the same audit surface as non-AI changes
- a gate suite can prove:
  - AI recommendations produce proposals only (no writes)
  - mutations only occur after approval by a real actor with caps
  - audit events link back to proposal ids

