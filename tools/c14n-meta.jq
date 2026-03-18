# ARC META canonicalization filter
# Remove fields that are derived from the canonical payload itself.
# IMPORTANT: content_digest must be computed over this canonical form.

del(
  .integrity.content_digest,
  .integrity.signing.signature,
  .integrity.signing.signed_at
)
