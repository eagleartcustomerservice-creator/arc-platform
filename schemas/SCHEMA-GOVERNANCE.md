# ARC-META SCHEMA GOVERNANCE

## Constitutional Hash

**Schema Version:** `arc-meta-v1`
**Canonical Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`
**Status:** FROZEN ❄️
**Effective Date:** 2026-01-31

---

## Immutability Principle

This hash represents the **constitutional law** of the ARC trust protocol. Any implementation, validator, or registry that claims ARC-META v1 compliance MUST validate against this exact canonical form.

### What This Means

1. **The hash is immutable** — it will never change
2. **The schema structure is locked** — no modifications to core fields
3. **Validators will work forever** — objects validated today remain valid indefinitely
4. **Trust is portable** — the same hash verifies the same structure across all systems

---

## Governance Rules

### Rule 1: Structural Immutability

The following components are **FROZEN** and cannot be modified:

#### Core Objects (LOCKED)
- `asset` — asset identification and digest
- `source` — provenance and chain of custody
- `transform` — processing engine and canonicalization
- `payload` — facts, inferences, rights, commercial data
- `integrity` — content digest and signing

#### Field Constraints (LOCKED)
- All `required` arrays
- All `enum` values
- All `pattern` regex validators
- All `additionalProperties: false` constraints
- All `maxLength`, `maxItems` limits

### Rule 2: Permitted Additive Changes

**ONLY** the following additive changes are allowed without incrementing to v2:

#### Under `payload.inferences.*`
- New inference categories (e.g., `payload.inferences.provenance_score`)
- New fields within existing inference objects
- **Constraint:** Must maintain `additionalProperties: false` at payload level

#### Under `audit.*`
- New audit tracking fields (e.g., `audit.compliance`, `audit.attestations`)
- **Constraint:** `audit` remains optional

### Rule 3: Breaking Changes → New Schema ID

Any change that violates Rule 1 or Rule 2 requires:

1. **New schema identifier:** `arc-meta-v2`, `arc-meta-v3`, etc.
2. **New canonical hash:** Generated from new schema
3. **Migration guide:** Documenting upgrade path from previous version
4. **Deprecation notice:** Minimum 12 months for production systems

### Examples of Breaking Changes
❌ Changing `digest_alg` from `const: "sha256"` to allow other algorithms
❌ Making `content_digest` optional
❌ Renaming `asset_id` to `asset.identifier`
❌ Removing enum value from `source_type`
❌ Changing `edition_type` enum values
❌ Adding new required fields to any object

### Examples of Permitted Additive Changes
✅ Adding `payload.inferences.authenticity` object
✅ Adding `audit.verification_trail` array
✅ Adding `inferences.quality.resolution_score` field
✅ Adding new optional field `audit.external_audits`

---

## Verification Protocol

To verify schema integrity:

```bash
# 1. Canonicalize
jq -cS . arc-meta-v1.json > arc-meta-v1.c14n.json

# 2. Compute hash
sha256sum arc-meta-v1.c14n.json

# 3. Compare
# Expected: 6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

Any deviation from this hash indicates:
- Modification of the schema
- Corruption of the file
- Use of incompatible schema

---

## Amendment Process

### For Additive Changes (within Rules 1-2)

1. **Proposal:** Submit GitHub issue with proposed field
2. **Review:** Community/maintainer review (7-day minimum)
3. **Implementation:** Add field to schema
4. **Documentation:** Update CHANGELOG with additive change
5. **Hash verification:** Confirm canonical hash remains unchanged for core structure

### For Breaking Changes (requires v2)

1. **Proposal:** Submit RFC with rationale
2. **Community feedback:** 30-day comment period
3. **Draft v2 schema:** Create new schema file
4. **Migration tooling:** Provide v1→v2 converter
5. **Parallel operation:** Support both versions during transition
6. **Deprecation schedule:** Announce end-of-life for v1 (minimum 12 months)

---

## Registry Implications

### For Registry Operators

- **Hash verification is mandatory** — reject objects claiming v1 compliance with mismatched hash
- **Store schema hash with objects** — enables future verification
- **Version coexistence** — registries may support multiple schema versions simultaneously
- **No retroactive changes** — objects validated under v1 remain v1 forever

### For Validator Implementations

Validators MUST:
- Download canonical schema from trusted source
- Verify canonical hash before use
- Reject objects that don't match schema
- Report schema version in validation output

Validators MAY:
- Cache schema after hash verification
- Support multiple schema versions
- Provide migration warnings for deprecated versions

---

## Rationale

### Why Immutability Matters

**Trust requires stability.** Provenance systems derive their value from long-term verifiability. If schema validation rules change arbitrarily:

1. **Historical objects become invalid** — undermining archival integrity
2. **Cross-system verification breaks** — harming interoperability
3. **Dispute resolution fails** — legal/commercial conflicts lack stable reference
4. **Adoption risk increases** — implementers fear moving targets

By freezing the schema and treating its hash as constitutional law, we ensure:

✅ **Temporal stability:** Objects validated in 2026 remain valid in 2036
✅ **Spatial portability:** The same hash verifies the same structure everywhere
✅ **Legal defensibility:** Courts can reference immutable specification
✅ **Developer confidence:** Build once, trust forever

---

## Emergency Override

In the event of catastrophic security vulnerability or legal requirement:

1. **Security Council** (if established) may propose emergency amendment
2. **Transparent disclosure** of vulnerability via security advisory
3. **Coordinated update** with minimum 30-day notice
4. **Fork declaration** if community cannot reach consensus

Emergency overrides are expected to be **extremely rare** (ideally never). The cost of breaking immutability must exceed the cost of the vulnerability.

---

## Authority

This governance document is authoritative for `arc-meta-v1` schema.

**Maintainer:** [To be designated]
**Contact:** [To be designated]
**Governance Repository:** [To be designated]

---

**Constitutional Hash:**
```
sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

**This hash is law. Treat it accordingly.**
