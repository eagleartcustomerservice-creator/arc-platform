# ARC Public Verification Surface (PVS)
Version: v1.0
Status: Canonical
Effective: 2026-01-30

## 1. Purpose
ARC’s Public Verification Surface defines the smallest set of publicly verifiable artifacts and procedures that allow any third party to independently validate:
- Integrity (files weren’t altered)
- Authorship (signed by ARC trust keys)
- Version lineage (what was true at time T)
- Conformance (what ARC asserts it implements)

## 2. Non-Goals
This spec does NOT attempt to prove:
- Business value, pricing, or performance claims
- Legal ownership of artwork
- Identity of creators beyond what is cryptographically asserted
- Runtime correctness beyond the declared conformance scope

## 3. Design Principles
- Minimum surface area: only what’s required for independent verification
- Deterministic: artifacts can be rebuilt/verified the same way every time
- Offline-verifiable: no network dependency required
- Versioned immutability: changes require a new version directory (v1.1, v2.0)
- Key rotation supported: multiple signers possible via allowed_signers

## 4. Verification Process Chain (Normative)
Verifier MUST be able to:
1) Obtain the ARC trust directory (arc-trust/v1.0)
2) Verify signature(s) over the conformance registry entry hash file
3) Validate that the registry entry references real artifacts and hashes
4) Confirm public keys and signer identities via allowed_signers policy

## 5. Public Interfaces (What’s Public)
ARC publishes the following artifacts under arc-trust/v1.0:
- KEYS/
	- Ed25519 public key(s) used for signing conformance artifacts
- CONFORMANCE/
	- allowed_signers (OpenSSH verify policy)
	- conformance_registry.entry_sha256.txt (hashes of declared registry entries)
	- conformance_registry.entry_sha256.txt.sig (signature over the hash file)
	- conformance_registry.json (declared conformance record set)
- SPEC/
	- public-verification-surface.md (this document)

## 6. Explicit Non-Exposure (What Will Never Be Public Here)
- Private keys
- Customer data
- Private policy internals not needed for verification
- Database contents
- Operational secrets / deployment configs

## 7. Threat Model (What This Protects Against)
This surface is designed to detect:
- Silent modification of conformance declarations
- Artifact tampering after publication
- Unauthorized signers
- “Moving target” claims where policy changes retroactively

## 8. Conformance Claim Format (Minimum)
ARC conformance claims MUST include:
- spec_version (e.g., v1.0)
- policy_version/hash (sha256:* or equivalent)
- artifact list with sha256 hashes
- signer identity and signature metadata

## 9. Change Control (Hard Rule)
- Edits to v1.0 artifacts are prohibited once published.
- Any change requires creating a new directory version (v1.1, v2.0).
- New versions MUST include updated conformance registry artifacts and signatures.
