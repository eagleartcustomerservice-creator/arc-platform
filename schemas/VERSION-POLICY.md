# ARC-META VERSION POLICY

## Semantic Versioning for Schemas

ARC-META uses a simplified semantic versioning model optimized for schema stability:

```
arc-meta-v{MAJOR}.{MINOR}.{PATCH}
```

### Version Components

- **MAJOR** (`v1`, `v2`, etc.) — Incompatible schema changes
- **MINOR** (`.1`, `.2`, etc.) — Additive, backward-compatible changes (FUTURE)
- **PATCH** (`.0.1`, etc.) — Documentation/non-functional fixes (FUTURE)

---

## Current Version: v1.0.0

**Status:** FROZEN ❄️
**Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`
**Released:** 2026-01-31

### v1.0.0 Stability Guarantee

**Structural Freeze:** No changes to core object schemas
**Validation Permanence:** Objects validated today remain valid indefinitely
**Hash Immutability:** Canonical hash will never change

---

## Version Compatibility Matrix

| Schema Version | Validates Against | Status | EOL Date |
|----------------|------------------|--------|----------|
| v1.0.0 | v1.0.0 | Active | TBD (minimum 2028-01-31) |
| v2.x.x | v2.x.x (when released) | Future | N/A |

---

## Breaking Change Policy

### What Triggers v2?

A new major version (v2) is required when changes break backward compatibility:

#### Structural Changes
- Modifying required fields
- Changing enum values
- Altering regex patterns
- Removing fields
- Changing field types
- Modifying validation constraints

#### Examples
❌ `asset.asset_id` becomes optional → v2 required
❌ `source_type` adds/removes enum value → v2 required
❌ `digest_alg` allows `sha512` → v2 required
❌ `edition_type` renamed to `edition_class` → v2 required

### Additive Changes (within v1)

The following changes are permitted without incrementing to v2:

✅ Adding optional fields under `payload.inferences.*`
✅ Adding optional fields under `audit.*`
✅ Documentation improvements
✅ Example additions
✅ Clarifying existing constraints (without changing validation)

**Important:** Even additive changes should be rare and carefully considered.

---

## Migration Path

### When v2 is Released

1. **Announcement:** Minimum 90 days before v2 release
2. **Parallel Support:** Both v1 and v2 accepted during transition
3. **Migration Tooling:** Automated v1→v2 converter provided
4. **Deprecation Notice:** v1 EOL date announced (minimum 12 months from v2 release)
5. **Extended Support:** Critical security fixes for v1 during transition

### Version Negotiation

Systems supporting multiple versions should:

1. **Declare supported versions** in API/registry metadata
2. **Accept version-specific objects** based on schema identifier
3. **Store original version** — never retroactively upgrade objects
4. **Provide version-agnostic queries** when possible

---

## Deprecation Timeline

```
v2 Announcement
  ↓
  90 days
  ↓
v2 Release
  ↓
  12 months (minimum)
  ↓
v1 End-of-Life
  ↓
  6 months grace period
  ↓
v1 Sunset (validator retirement)
```

### During Grace Period
- v1 validators remain available but deprecated
- New objects should use v2
- Existing v1 objects remain valid indefinitely
- Query APIs support both versions

---

## Schema Distribution

### Official Sources

**Primary:** `https://arccodex.example/schemas/arc-meta-v1.json`
**Canonical:** `https://arccodex.example/schemas/arc-meta-v1.c14n.json`
**Hash:** `https://arccodex.example/schemas/arc-meta-v1.sha256`
**Governance:** `https://arccodex.example/schemas/SCHEMA-GOVERNANCE.md`

### Verification Before Use

```bash
# Download
curl -O https://arccodex.example/schemas/arc-meta-v1.c14n.json

# Verify hash
sha256sum arc-meta-v1.c14n.json

# Expected output:
# 6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e
```

**Never use unverified schemas** in production systems.

---

## Implementation Recommendations

### For Validator Libraries

```json
{
  "schema_version": "arc-meta-v1.0.0",
  "canonical_hash": "sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e",
  "validator_version": "1.2.3",
  "validated_at": "2026-01-31T23:52:00Z",
  "validation_result": "pass"
}
```

### For Registry Implementations

Store schema version with each object:

```json
{
  "object_id": "...",
  "schema_used": "arc-meta-v1.0.0",
  "schema_hash": "sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e",
  "validated_at": "2026-01-31T23:52:00Z"
}
```

This enables:
- Future version coexistence
- Audit trails
- Migration planning
- Dispute resolution

---

## Version Lifecycle States

| State | Meaning | Support Level |
|-------|---------|---------------|
| **Draft** | Under development, unstable | None |
| **Active** | Production-ready, fully supported | Full support + updates |
| **Deprecated** | Superseded, but still functional | Security fixes only |
| **End-of-Life** | No longer supported | No updates |
| **Sunset** | Validators may be unavailable | Archival only |

### Current State: v1.0.0 = ACTIVE

Expected to remain ACTIVE indefinitely (minimum 2 years).

---

## Rationale

### Why Major-Only Versioning?

Traditional semantic versioning (MAJOR.MINOR.PATCH) assumes frequent iteration. For schema-based trust protocols:

**Stability > Iteration**

- **Provenance demands permanence** — objects must validate decades later
- **Cross-system trust requires constants** — no moving targets
- **Legal/commercial use needs references** — court-admissible specifications

By defaulting to MAJOR-only versioning:
- We discourage frivolous changes
- We emphasize the cost of breaking compatibility
- We signal that this is a **protocol, not a product**

---

## Questions?

**Q: Can I extend the schema for my own use?**
A: Yes, but:
- Don't claim ARC-META v1 compliance for extended schemas
- Use a different schema identifier (e.g., `custom-arc-v1`)
- Consider proposing additions for future ARC-META versions

**Q: What if I find a bug in the schema?**
A: Assess severity:
- **Critical security issue:** Report privately, may trigger emergency amendment
- **Validation bug:** May require v2 if fix breaks compatibility
- **Documentation error:** Can be fixed without version change

**Q: How long will v1 be supported?**
A: Minimum 2 years from release (until 2028-01-31). Likely much longer if no v2 is needed.

**Q: Can I use multiple schema versions in the same registry?**
A: Yes. Objects should self-identify their schema version. Registries should support querying across versions where semantically valid.

---

## Commitment

**We commit to:**
- Maintaining v1 canonical hash immutability
- Providing 90-day notice before any major version release
- Supporting v1 for minimum 12 months after v2 release
- Transparent governance for all schema changes

**Breaking Changes Require v2. Period.**

---

**Current Version:** `arc-meta-v1.0.0`
**Status:** ACTIVE ✅
**Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`
