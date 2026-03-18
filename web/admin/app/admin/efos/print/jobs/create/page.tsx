'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { apiFetch } from '../../../../../../lib/api';

// ── Types ────────────────────────────────────────────────────────

interface ChannelSetRow {
  channelset_id:     string;
  name:              string;
  printer_family:    string;
  ink_set:           string;
  channelset_sha256: string;
  channelset_json:   {
    ordered_channels: string[];
    rules:            { black_mode: string; black_channels: string[] };
    per_channel:      Record<string, { enabled: boolean; quantization: { levels: number } }>;
  } | null;
}

interface ActivePolicy {
  policy_id: string;
  label: string;
  policy_hash: string;
  allowed_source_spaces: string[];
  allowed_intents: string[];
  allow_saturation_intent: boolean;
  allow_untagged_source: boolean;
  default_intent: string | null;
  default_bpc: boolean;
}

interface IccProfileRow {
  icc_profile_id: string;
  name: string;
  icc_sha256: string;
  printer_family: string | null;
  media_sku: string | null;
  mode_key: string | null;
}

// Display label → v1 schema short name
const SOURCE_SPACE_LABEL_MAP: Record<string, string> = {
  sRGB:           'srgb',
  AdobeRGB1998:   'adobe_rgb_1998',
  ProPhotoRGB:    'prophoto_rgb',
};

// Display label → v1 schema short name
const INTENT_LABEL_MAP: Record<string, string> = {
  relative_colorimetric: 'relative',
  absolute_colorimetric: 'absolute',
  perceptual:            'perceptual',
  saturation:            'saturation',
};

// ── Page component ───────────────────────────────────────────────

export default function CreatePrintJobPage() {
  const [policy, setPolicy]                 = useState<ActivePolicy | null>(null);
  const [profiles, setProfiles]             = useState<IccProfileRow[]>([]);
  const [policyLoading, setPolicyLoading]   = useState(true);
  const [profilesLoading, setProfilesLoading] = useState(false);

  // ChannelSet state
  const [channelsets, setChannelsets]       = useState<ChannelSetRow[]>([]);
  const [channelsetId, setChannelsetId]     = useState('');
  const [channelset, setChannelset]         = useState<ChannelSetRow | null>(null);

  // Form state
  const [title, setTitle]                   = useState('');
  const [assetId, setAssetId]               = useState('');
  const [inputSha256, setInputSha256]       = useState('');
  const [printerFamily, setPrinterFamily]   = useState('');
  const [mediaSku, setMediaSku]             = useState('');
  const [modeKey, setModeKey]               = useState('');

  // TransformSpec fields
  const [sourceKind, setSourceKind]         = useState<'named' | 'embedded'>('named');
  const [namedSpace, setNamedSpace]         = useState('');
  const [embeddedSha, setEmbeddedSha]       = useState('');
  const [destProfileId, setDestProfileId]   = useState('');
  const [destIccSha256, setDestIccSha256]   = useState('');
  const [intent, setIntent]                 = useState('');
  const [bpc, setBpc]                       = useState(true);
  const [useCase, setUseCase]               = useState<'fine_art_repro' | 'proofing'>('fine_art_repro');

  // Screening
  const [screeningMode, setScreeningMode]   = useState<'ordered' | 'error_diffusion' | 'stochastic'>('error_diffusion');
  const [screeningSeed, setScreeningSeed]   = useState('');

  // Engine
  const [cmmVersion, setCmmVersion]         = useState('');
  const [ripVersion, setRipVersion]         = useState('');

  // Submission
  const [submitting, setSubmitting]         = useState(false);
  const [result, setResult]                 = useState<any>(null);
  const [error, setError]                   = useState('');

  // ── Load active policy ───────────────────────────────────────

  useEffect(() => {
    (async () => {
      setPolicyLoading(true);
      try {
        const data = await apiFetch<{ ok: boolean; data: ActivePolicy }>('/v1/efos/color/policies/active');
        setPolicy(data.data ?? null);

        // Pre-fill defaults from policy
        if (data.data?.default_intent) {
          const shortIntent = INTENT_LABEL_MAP[data.data.default_intent] ?? data.data.default_intent;
          setIntent(shortIntent);
        }
        if (data.data?.default_bpc !== undefined) {
          setBpc(data.data.default_bpc);
        }
      } catch (e: any) {
        setError(`Could not load active policy: ${e.message}`);
      } finally {
        setPolicyLoading(false);
      }
    })();
  }, []);

  // ── Load ChannelSets when printer_family changes ─────────────

  useEffect(() => {
    if (!printerFamily) return;
    (async () => {
      try {
        const data = await apiFetch<{ ok: boolean; data: { rows: ChannelSetRow[] } }>(
          `/v1/efos/rip/channelsets?printer_family=${encodeURIComponent(printerFamily)}`,
        );
        const rows = data.data?.rows ?? [];
        setChannelsets(rows);
        // Auto-select first row if nothing selected yet
        if (rows.length && !channelsetId) {
          setChannelsetId(rows[0]!.channelset_id);
          setChannelset(rows[0]!);
        } else {
          setChannelset(rows.find(r => r.channelset_id === channelsetId) ?? null);
        }
      } catch {
        setChannelsets([]);
        setChannelset(null);
      }
    })();

  }, [printerFamily]);

  // Keep channelset in sync with channelsetId selection
  useEffect(() => {
    setChannelset(channelsets.find(r => r.channelset_id === channelsetId) ?? null);
  }, [channelsetId, channelsets]);

  // ── Load approved ICC profiles when output changes ───────────

  const loadProfiles = useCallback(async () => {
    if (!printerFamily && !mediaSku && !modeKey) return;
    setProfilesLoading(true);
    try {
      const params = new URLSearchParams();
      if (printerFamily) params.set('printer_family', printerFamily);
      if (mediaSku)      params.set('media_sku', mediaSku);
      if (modeKey)       params.set('mode_key', modeKey);
      const data = await apiFetch<{ ok: boolean; data: { profiles: IccProfileRow[] } }>(
        `/v1/efos/color/icc/profiles/approved?${params.toString()}`,
      );
      setProfiles(data.data?.profiles ?? []);
    } catch {
      setProfiles([]);
    } finally {
      setProfilesLoading(false);
    }
  }, [printerFamily, mediaSku, modeKey]);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  // When a dest profile is selected from the dropdown, auto-fill its sha
  const handleProfileSelect = (profileId: string) => {
    setDestProfileId(profileId);
    const found = profiles.find(p => p.icc_profile_id === profileId);
    setDestIccSha256(found?.icc_sha256 ?? '');
  };

  // ── Submit ───────────────────────────────────────────────────

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!policy) return;
    setError('');
    setResult(null);
    setSubmitting(true);

    const seedNum = parseInt(screeningSeed, 10);
    if (isNaN(seedNum) || seedNum < 0 || seedNum > 2147483647) {
      setError('Screening seed must be an integer between 0 and 2147483647.');
      setSubmitting(false);
      return;
    }

    if (!channelset) {
      setError('A ChannelSet must be selected. Enter a printer family to load available channelsets.');
      setSubmitting(false);
      return;
    }

    const sourceProfile: Record<string, any> =
      sourceKind === 'named'
        ? { kind: 'named', named: namedSpace }
        : { kind: 'embedded', embedded_icc_sha256: embeddedSha };

    const payload = {
      title,
      input: {
        asset_id:     assetId,
        input_sha256: inputSha256,
      },
      output: {
        printer_family: printerFamily,
        media_sku:      mediaSku,
        mode_key:       modeKey,
      },
      channelset_ref: {
        channelset_id:     channelset.channelset_id,
        channelset_sha256: channelset.channelset_sha256,
      },
      transform_spec: {
        schema_version: 1,
        policy_ref: {
          policy_id:     policy.policy_id,
          policy_sha256: policy.policy_hash,
        },
        color: {
          use_case:                  useCase,
          source_profile:            sourceProfile,
          dest_profile: {
            icc_profile_id: destProfileId,
            icc_sha256:     destIccSha256,
          },
          intent,
          black_point_compensation:  bpc,
        },
        screening: {
          mode:   screeningMode,
          params: {},
          seed:   seedNum,
        },
        engine: {
          cmm_engine:  'efos_cmm',
          cmm_version: cmmVersion,
          rip_engine:  'efos_rip',
          rip_version: ripVersion,
        },
      },
    };

    try {
      const res = await apiFetch<any>('/v1/efos/print/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      setResult(res.data ?? res);
    } catch (e: any) {
      setError(e.message ?? 'Submit failed');
    } finally {
      setSubmitting(false);
    }
  };

  // ── Derived allowed options from policy ──────────────────────

  const allowedNamedSpaces = (policy?.allowed_source_spaces ?? [])
    .map(s => ({ label: s, value: SOURCE_SPACE_LABEL_MAP[s] ?? s.toLowerCase() }))
    .filter(s => s.value);

  const allowedIntents = (policy?.allowed_intents ?? []).map(i => ({
    label: i,
    value: INTENT_LABEL_MAP[i] ?? i,
  }));
  if (policy?.allow_saturation_intent) {
    allowedIntents.push({ label: 'saturation', value: 'saturation' });
  }

  // ── Render ───────────────────────────────────────────────────

  if (policyLoading) {
    return (
      <div className="p-8 text-zinc-400">Loading active policy…</div>
    );
  }

  if (!policy && !policyLoading) {
    return (
      <div className="p-8 text-red-400">
        No active color policy found. Cannot create print jobs without an active policy.
      </div>
    );
  }

  if (result) {
    return (
      <div className="p-8 max-w-xl">
        <div className="rounded-xl border border-green-700 bg-green-950/30 p-6 space-y-3">
          <h2 className="text-green-400 font-semibold text-lg">✓ Print Job Created</h2>
          <dl className="text-sm text-zinc-300 space-y-1">
            <div><dt className="text-zinc-500 inline">Job ID: </dt><dd className="inline font-mono">{result.job_id}</dd></div>
            <div><dt className="text-zinc-500 inline">Spec ID: </dt><dd className="inline font-mono">{result.spec_id}</dd></div>
            <div><dt className="text-zinc-500 inline">Status: </dt><dd className="inline">{result.status}</dd></div>
            <div><dt className="text-zinc-500 inline">TransformSpec SHA: </dt><dd className="inline font-mono text-xs break-all">{result.transform_spec_v1_sha256}</dd></div>
          </dl>
          <button
            onClick={() => { setResult(null); setTitle(''); setInputSha256(''); setAssetId(''); }}
            className="mt-2 px-4 py-2 bg-zinc-700 hover:bg-zinc-600 text-sm rounded-lg text-white"
          >
            Create Another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-8 max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white">Create Print Job</h1>
        <p className="text-sm text-zinc-400 mt-1">
          All fields are required. The TransformSpec will be sha-locked against the active policy.
        </p>
      </div>

      {/* Active policy banner */}
      {policy && (
        <div className="rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-3 text-sm">
          <span className="text-zinc-400">Active policy: </span>
          <span className="text-white font-medium">{policy.label || policy.policy_id}</span>
          <span className="ml-3 font-mono text-xs text-zinc-500">{policy.policy_hash.slice(0, 16)}…</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Job metadata */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Job</h2>
          <Field label="Title">
            <input value={title} onChange={e => setTitle(e.target.value)} required
              placeholder="My Fine Art Repro — Arches 300gsm"
              className="input-base" />
          </Field>
        </section>

        {/* Input */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Input</h2>
          <Field label="Asset ID">
            <input value={assetId} onChange={e => setAssetId(e.target.value)} required
              placeholder="asset_abc123" className="input-base" />
          </Field>
          <Field label="Input SHA-256">
            <input value={inputSha256} onChange={e => setInputSha256(e.target.value)} required
              placeholder="64-char hex" minLength={64} maxLength={64}
              className="input-base font-mono text-sm" />
          </Field>
        </section>

        {/* Output */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Output</h2>
          <Field label="Printer Family">
            <input value={printerFamily} onChange={e => setPrinterFamily(e.target.value)} required
              placeholder="epson_p9000" className="input-base" />
          </Field>
          <Field label="Media SKU">
            <input value={mediaSku} onChange={e => setMediaSku(e.target.value)} required
              placeholder="arches_hot_press_300" className="input-base" />
          </Field>
          <Field label="Mode Key">
            <input value={modeKey} onChange={e => setModeKey(e.target.value)} required
              placeholder="ams_finest_detail" className="input-base" />
          </Field>
        </section>

        {/* Device ChannelSet */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Device ChannelSet</h2>

          {!printerFamily ? (
            <p className="text-xs text-zinc-500">Enter a printer family above to load available channelsets.</p>
          ) : channelsets.length === 0 ? (
            <p className="text-xs text-amber-400">No active channelsets found for "{printerFamily}". Register one via POST /v1/efos/rip/channelsets.</p>
          ) : (
            <Field label="ChannelSet">
              <select
                value={channelsetId}
                onChange={e => setChannelsetId(e.target.value)}
                required
                className="input-base"
              >
                <option value="">— select —</option>
                {channelsets.map(cs => (
                  <option key={cs.channelset_id} value={cs.channelset_id}>
                    {cs.name} · {cs.channelset_sha256.slice(0, 10)}…
                  </option>
                ))}
              </select>
            </Field>
          )}

          {channelset?.channelset_json && (
            <div className="rounded-lg border border-zinc-700 bg-zinc-900/60 px-4 py-3 space-y-2 text-xs text-zinc-300">
              <div className="flex gap-4 flex-wrap">
                <span><span className="text-zinc-500">Ink set: </span>{channelset.ink_set}</span>
                <span><span className="text-zinc-500">Black mode: </span>{channelset.channelset_json.rules.black_mode}</span>
                <span><span className="text-zinc-500">Black channels: </span>{channelset.channelset_json.rules.black_channels.join(', ')}</span>
              </div>
              <div>
                <span className="text-zinc-500">Ordered channels: </span>
                <span className="font-mono">{channelset.channelset_json.ordered_channels.join(', ')}</span>
              </div>
              <div>
                <span className="text-zinc-500">Per-channel quant levels: </span>
                <span className="font-mono">
                  {channelset.channelset_json.ordered_channels.map(k => {
                    const pc = channelset.channelset_json!.per_channel[k];
                    const lv = pc?.quantization?.levels ?? '—';
                    const en = pc?.enabled === false ? '✗' : '';
                    return `${k}:${lv}${en}`;
                  }).join('  ')}
                </span>
              </div>
              <div className="font-mono text-zinc-500 break-all">sha: {channelset.channelset_sha256}</div>
            </div>
          )}
        </section>

        {/* TransformSpec — Color */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Color Transform</h2>
          <Field label="Use Case">
            <select value={useCase} onChange={e => setUseCase(e.target.value as any)} className="input-base">
              <option value="fine_art_repro">Fine Art Reproduction</option>
              <option value="proofing">Proofing</option>
            </select>
          </Field>

          <Field label="Source Profile Kind">
            <select value={sourceKind} onChange={e => setSourceKind(e.target.value as any)} className="input-base">
              <option value="named">Named (built-in space)</option>
              {policy?.allow_untagged_source && <option value="embedded">Embedded ICC (from file)</option>}
            </select>
          </Field>

          {sourceKind === 'named' && (
            <Field label="Named Source Space">
              <select value={namedSpace} onChange={e => setNamedSpace(e.target.value)} required className="input-base">
                <option value="">— select —</option>
                {allowedNamedSpaces.map(s => (
                  <option key={s.value} value={s.value}>{s.label}</option>
                ))}
              </select>
              <p className="text-xs text-zinc-500 mt-1">Only spaces allowed by the active policy are shown.</p>
            </Field>
          )}

          {sourceKind === 'embedded' && (
            <Field label="Embedded ICC SHA-256">
              <input value={embeddedSha} onChange={e => setEmbeddedSha(e.target.value)} required
                placeholder="64-char hex" minLength={64} maxLength={64}
                className="input-base font-mono text-sm" />
            </Field>
          )}

          {/* Dest profile — loaded from approved profiles */}
          <Field label="Destination ICC Profile">
            {profilesLoading ? (
              <p className="text-zinc-500 text-sm">Loading profiles…</p>
            ) : profiles.length > 0 ? (
              <select value={destProfileId} onChange={e => handleProfileSelect(e.target.value)} required className="input-base">
                <option value="">— select —</option>
                {profiles.map(p => (
                  <option key={p.icc_profile_id} value={p.icc_profile_id}>{p.name}</option>
                ))}
              </select>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-zinc-500">No approved profiles match the output fields above. Enter manually:</p>
                <input value={destProfileId} onChange={e => setDestProfileId(e.target.value)} required
                  placeholder="profile_id" className="input-base" />
                <input value={destIccSha256} onChange={e => setDestIccSha256(e.target.value)} required
                  placeholder="icc_sha256 (64-char hex)" minLength={64} maxLength={64}
                  className="input-base font-mono text-sm" />
              </div>
            )}
            {destProfileId && destIccSha256 && (
              <p className="text-xs text-zinc-500 mt-1 font-mono">sha: {destIccSha256.slice(0, 16)}…</p>
            )}
          </Field>

          <Field label="Rendering Intent">
            <select value={intent} onChange={e => setIntent(e.target.value)} required className="input-base">
              <option value="">— select —</option>
              {allowedIntents.map(i => (
                <option key={i.value} value={i.value}>{i.label}</option>
              ))}
            </select>
            <p className="text-xs text-zinc-500 mt-1">Only intents allowed by the active policy are shown.</p>
          </Field>

          <Field label="Black Point Compensation">
            <label className="flex items-center gap-2 text-sm text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={bpc} onChange={e => setBpc(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-600" />
              Enabled
              {policy?.default_bpc && <span className="text-xs text-zinc-500">(policy default: on)</span>}
            </label>
          </Field>
        </section>

        {/* Screening */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Screening</h2>
          <Field label="Mode">
            <select value={screeningMode} onChange={e => setScreeningMode(e.target.value as any)} className="input-base">
              <option value="error_diffusion">Error Diffusion</option>
              <option value="ordered">Ordered</option>
              <option value="stochastic">Stochastic</option>
            </select>
          </Field>
          <Field label="Seed (deterministic, 0–2147483647)">
            <input value={screeningSeed} onChange={e => setScreeningSeed(e.target.value)} required
              type="number" min="0" max="2147483647" placeholder="e.g. 1337"
              className="input-base" />
            <p className="text-xs text-zinc-500 mt-1">Locks dithering output for reproducibility. Must be explicit — no default.</p>
          </Field>
        </section>

        {/* Engine */}
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wide">Engine Pinning</h2>
          <Field label="CMM Version (efos_cmm)">
            <input value={cmmVersion} onChange={e => setCmmVersion(e.target.value)} required
              placeholder="e.g. 1.0.0" className="input-base" />
          </Field>
          <Field label="RIP Version (efos_rip)">
            <input value={ripVersion} onChange={e => setRipVersion(e.target.value)} required
              placeholder="e.g. 1.0.0" className="input-base" />
          </Field>
        </section>

        {error && (
          <div className="rounded-lg border border-red-700 bg-red-950/30 p-4 text-sm text-red-300">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || !policy}
          className="w-full py-3 px-6 bg-indigo-600 hover:bg-indigo-500 disabled:bg-zinc-700 disabled:text-zinc-400 text-white font-medium rounded-lg transition-colors"
        >
          {submitting ? 'Creating Job…' : 'Create Print Job'}
        </button>
      </form>
    </div>
  );
}

// ── Field helper ─────────────────────────────────────────────────

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-zinc-400 uppercase tracking-wide">{label}</label>
      {children}
    </div>
  );
}
