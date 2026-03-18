# ARC-META Schema Changelog

All notable changes to the ARC-META schema will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to the version policy defined in `VERSION-POLICY.md`.

---

## [1.0.0] - 2026-01-31

### Status: FROZEN ❄️

**Canonical Hash:** `sha256:6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e`

### Added - Initial Release

#### Core Objects
- **asset** — Asset identification with `asset_id`, `asset_digest`, `asset_kind`
- **source** — Provenance tracking with source type, reference, digest, and chain of custody
- **transform** — Computational lineage with engine, model, parameters, and canonicalization
- **payload** — Knowledge layer with facts, inferences, rights, and commercial data
- **integrity** — Verification layer with content digest and signing infrastructure
- **audit** — Optional governance tracking for review and policy compliance

#### Key Features
- SHA-256 content addressing throughout
- Flexible chain of custody tracking (7 event types)
- AI model reproducibility support (weights_digest, parameters)
- Rights management (5 license states, territory, expiration)
- Scarcity modeling (edition types, dynamic pricing multipliers)
- Cryptographic signing infrastructure (algorithm-agnostic)
- Registry linking capability

#### Validation Constraints
- Strict `additionalProperties: false` on all objects
- Regex patterns for digests (`sha256:[a-f0-9]{64}`)
- Enums for controlled vocabularies (source_type, license_state, edition_type)
- Max lengths on all string fields (prevents abuse)
- Conditional requirements (e.g., signature fields when `signed: true`)

#### Documentation
- `ARC-META-V1-SPEC.md` — One-page specification summary
- `SCHEMA-GOVERNANCE.md` — Constitutional rules and amendment process
- `VERSION-POLICY.md` — Versioning and deprecation policy
- `CHANGELOG.md` — This file

### Governance

- **Immutability declared:** Core structure is frozen
- **Allowed additive changes:** Only under `payload.inferences.*` and `audit.*`
- **Breaking change policy:** Requires v2 with 12-month transition
- **Verification protocol:** Canonical hash treated as constitutional law

### Notes

This release represents the **constitutional freeze** of the ARC-META trust protocol. The canonical hash `6d15e232c0033186621a9ea619483e87e983cc26fa9608e10f29f674e68d009e` is now immutable and serves as the verification anchor for all v1 objects.

**Exit criteria met:**
✅ Schema hash is immutable
✅ Governance rules established
✅ Version policy defined
✅ Public specification published
✅ Validator can reference frozen spec

**This converts the schema from "code" into a protocol.**

---

## Future Versions

### [2.0.0] - Not Yet Scheduled

**Breaking changes will be announced minimum 90 days before v2 release.**

Potential v2 considerations (not commitments):
- Multi-algorithm digest support (sha512, blake3, etc.)
- Enhanced AI provenance fields
- Decentralized registry integration
- Token/NFT native support
- Zero-knowledge proof compatibility

**v1 will remain supported for minimum 12 months after v2 release.**

---

## Version History

| Version | Date | Status | Hash |
|---------|------|--------|------|
| 1.0.0 | 2026-01-31 | ACTIVE | `6d15e232...` |

---

## Legend

- **Added** — New features or fields
- **Changed** — Modifications to existing functionality
- **Deprecated** — Features marked for removal
- **Removed** — Deleted features (requires major version bump)
- **Fixed** — Bug fixes
- **Security** — Security-related changes

---

**Changelog Maintained By:** ARC Core Team
**Last Updated:** 2026-01-31
