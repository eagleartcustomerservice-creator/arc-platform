# ARC canonicalization filter
# - Sort keys via jq -S at invocation time
# - Remove integrity fields that are derived artifacts
# - Keep everything else as "meaningful payload"

del(
  .integrity.document_sha256,
  .integrity.signatures,
  .integrity.signature,
  .integrity.sig,
  .integrity.generated_at
)
