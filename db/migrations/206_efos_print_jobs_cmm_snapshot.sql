-- ─────────────────────────────────────────────────────────────────────────────
-- 206  Print Jobs — CMM Transform Snapshot
--
--      Adds server-authoritative CMM transform snapshot columns to
--      efos_print_jobs.  These columns are populated at job-creation time
--      from the validated ChannelSet + TransformSpec; they are NEVER
--      updated after creation (immutability invariant).
--
--      transform_spec_sha256
--        sha256(deepCanonical(color_transform_inputs))
--        Used as the worker transform-cache key.
--        The immutability gate re-derives this hash from
--        color_transform_inputs_json on every strip-process call.
--        Any mismatch → incident raised + job aborted.
--
--      color_transform_inputs_json
--        Canonical JSON of all server-computed CMM params:
--          schema_version, source_profile_sha256, device_profile_sha256,
--          device_link_profile_sha256, intent, black_point_compensation,
--          white_point_adaptation, channelset_ref, out_channels, channel_keys
--        These are the only values the worker uses to build or look up a
--        native lcms2 transform.  Any client-supplied value that could
--        affect the CMM result is normalised server-side before storage.
--
--      out_channels
--        Length of channelset.ordered_channels (server-derived integer).
--        Stored redundantly for fast validation without JSON parsing.
--
--      channel_keys_json
--        JSON array of ordered ink channel identifiers from the
--        channelset (e.g. '["C","LC","M","LM","Y","K","PK","MK"]').
--        Stored for display + fast gate checks without a channelset join.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE efos_print_jobs ADD COLUMN transform_spec_sha256       TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN color_transform_inputs_json TEXT;
ALTER TABLE efos_print_jobs ADD COLUMN out_channels                INTEGER;
ALTER TABLE efos_print_jobs ADD COLUMN channel_keys_json           TEXT;

-- Worker cache-key lookups and immutability audits
CREATE INDEX IF NOT EXISTS idx_efos_pj_cmm_spec_sha
  ON efos_print_jobs(transform_spec_sha256)
  WHERE transform_spec_sha256 IS NOT NULL;
