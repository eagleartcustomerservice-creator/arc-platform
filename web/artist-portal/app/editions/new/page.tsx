'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import type { MasterAsset } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Constants ────────────────────────────────────────────── */

const EDITION_TYPES = [
  {
    value: 'limited',
    label: 'Limited Edition',
    description: 'Fixed print run — most valuable. Requires an edition size.',
  },
  {
    value: 'open',
    label: 'Open Edition',
    description: 'Unlimited prints — accessible pricing. No edition cap.',
  },
  {
    value: 'master',
    label: 'Master Edition',
    description: 'Single unique token tied to the original master asset.',
  },
] as const;

type EditionType = typeof EDITION_TYPES[number]['value'];

const RIGHTS_TIERS = [
  { value: 'personal', label: 'Personal Use' },
  { value: 'commercial', label: 'Commercial Use' },
  { value: 'institutional', label: 'Institutional' },
  { value: 'full_transfer', label: 'Full Transfer' },
] as const;

/* ── Helpers ──────────────────────────────────────────────── */

function FormField({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="block text-sm font-medium text-arc-text-2">{label}</label>
      {children}
      {hint && <p className="text-xs text-arc-text-3">{hint}</p>}
    </div>
  );
}

/* ── Master selector ──────────────────────────────────────── */

function MasterCard({ master }: { master: MasterAsset }) {
  return (
    <div className="flex items-center gap-3">
      <div className="w-10 h-10 rounded-[var(--arc-radius-small)] bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center shrink-0">
        <svg className="w-5 h-5 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-medium text-arc-text-1 truncate">{master.title || 'Untitled'}</p>
        <p className="text-xs text-arc-text-3">{master.asset_kind} · {master.state?.replace(/_/g, ' ')}</p>
      </div>
    </div>
  );
}

/* ── Page ──────────────────────────────────────────────────── */

function NewEditionForm() {
  const router = useRouter();
  const params = useSearchParams();

  // Pre-select master from query param (e.g. coming from /works/detail)
  const [masterId, setMasterId] = useState(params.get('master_id') ?? '');
  const [editionType, setEditionType] = useState<EditionType>('limited');
  const [editionSize, setEditionSize] = useState('');
  const [priceUsd, setPriceUsd] = useState('');
  const [rightsTier, setRightsTier] = useState('personal');
  const [royaltyPct, setRoyaltyPct] = useState('10');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ token_id: string; edition_number: number } | null>(null);

  // Load certified masters eligible for minting
  const { data: masters } = useApi(() => api.masters.list(), []);
  const eligibleMasters = (masters ?? []).filter(
    (m) => m.state === 'certified' || m.state === 'active_circulation'
  );

  const selectedMaster = eligibleMasters.find((m) => m.master_id === masterId) ?? null;

  const needsEditionSize = editionType === 'limited' || editionType === 'master';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!masterId) return;

    setIsSubmitting(true);
    setError(null);

    try {
      // Generate a token_id (UUID v4-style)
      const tokenId = crypto.randomUUID();

      const body: Record<string, unknown> = {
        token_id: tokenId,
        master_id: masterId,
        edition_type: editionType,
        rights_tier: rightsTier,
      };

      if (priceUsd && Number(priceUsd) > 0) {
        body.price_usd = Number(priceUsd);
      }

      if (royaltyPct && Number(royaltyPct) > 0) {
        body.royalty_percentage = Number(royaltyPct);
      }

      if (needsEditionSize && editionSize && Number(editionSize) > 0) {
        body.edition_size = Number(editionSize);
        body.edition_number = 1; // First in the series
      }

      const token = await api.tokens.create(body);
      setCreated({ token_id: token.token_id, edition_number: token.edition_number });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create edition');
      setIsSubmitting(false);
    }
  }

  /* ── Success state ──────────────────────────────────────── */
  if (created) {
    return (
      <div className="max-w-lg mx-auto py-16 text-center">
        <div className="w-16 h-16 mx-auto mb-6 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center">
          <svg className="w-8 h-8 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display mb-2">Edition Created</h1>
        <p className="text-sm text-arc-text-2 mb-2">
          Token #{created.edition_number} has been minted and is queued for blockchain registration.
        </p>
        <p className="text-xs text-arc-text-3 font-mono mb-8">{created.token_id}</p>

        <div className="flex gap-3 justify-center">
          <Link
            href="/editions"
            className="inline-flex items-center px-6 py-2.5 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 shadow-gold-glow transition-all arc-glint"
          >
            View All Editions
          </Link>
          <button
            onClick={() => {
              setCreated(null);
              setMasterId('');
              setEditionSize('');
              setPriceUsd('');
              setIsSubmitting(false);
            }}
            className="inline-flex items-center px-6 py-2.5 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors"
          >
            Mint Another
          </button>
        </div>
      </div>
    );
  }

  /* ── Form ───────────────────────────────────────────────── */
  return (
    <div className="max-w-2xl mx-auto">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3 mb-6">
        <Link href="/editions" className="hover:text-arc-text-1 transition-colors">Editions</Link>
        <span>/</span>
        <span className="text-arc-text-2">Create Edition</span>
      </nav>

      <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight mb-6">
        Mint New Edition
      </h1>

      <form onSubmit={handleSubmit} className="space-y-6">

        {/* ── Select Master Asset ─────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Master Asset</h2>

          <FormField
            label="Select artwork to create an edition from"
            hint="Only certified or active master assets can be minted as editions."
          >
            <select
              value={masterId}
              onChange={(e) => setMasterId(e.target.value)}
              required
              className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
            >
              <option value="">— Select a certified work —</option>
              {eligibleMasters.map((m) => (
                <option key={m.master_id} value={m.master_id}>
                  {m.title || 'Untitled'}
                  {m.artist_name ? ` — ${m.artist_name}` : ''}
                  {' · '}
                  {m.state?.replace(/_/g, ' ')}
                </option>
              ))}
              {eligibleMasters.length === 0 && masters !== null && (
                <option disabled value="">No certified works found — certify a work first</option>
              )}
            </select>
          </FormField>

          {selectedMaster && (
            <div className="mt-3 p-3 bg-arc-bg-3 rounded-[var(--arc-radius-small)] border border-arc-border-1">
              <MasterCard master={selectedMaster} />
            </div>
          )}
        </section>

        {/* ── Edition Type ────────────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Edition Type</h2>

          <div className="space-y-2">
            {EDITION_TYPES.map((type) => (
              <label
                key={type.value}
                className={`flex items-start gap-3 p-3.5 rounded-[var(--arc-radius-card)] border cursor-pointer transition-colors ${
                  editionType === type.value
                    ? 'bg-arc-gold-dim border-arc-gold-border'
                    : 'bg-arc-bg-3 border-arc-border-1 hover:border-arc-border-2'
                }`}
              >
                <input
                  type="radio"
                  name="edition_type"
                  value={type.value}
                  checked={editionType === type.value}
                  onChange={() => setEditionType(type.value)}
                  className="mt-0.5 accent-[var(--arc-gold-1)]"
                />
                <div>
                  <p className={`text-sm font-medium ${editionType === type.value ? 'text-arc-gold-1' : 'text-arc-text-1'}`}>
                    {type.label}
                  </p>
                  <p className="text-xs text-arc-text-3 mt-0.5">{type.description}</p>
                </div>
              </label>
            ))}
          </div>

          {/* Edition size — only for limited/master */}
          {needsEditionSize && (
            <div className="mt-4">
              <FormField
                label={editionType === 'master' ? 'Edition Count' : 'Edition Size'}
                hint={editionType === 'master' ? 'Usually 1 for a unique master token.' : 'Total number of tokens in this edition (e.g. 10, 50, 100).'}
              >
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={editionSize}
                  onChange={(e) => setEditionSize(e.target.value)}
                  placeholder={editionType === 'master' ? '1' : 'e.g. 50'}
                  required={needsEditionSize}
                  className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                />
              </FormField>
            </div>
          )}
        </section>

        {/* ── Pricing & Rights ────────────────────────── */}
        <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] p-5">
          <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Pricing & Rights</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Price (USD)" hint="Base listing price. Can be adjusted later.">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-arc-text-3">$</span>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={priceUsd}
                  onChange={(e) => setPriceUsd(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-7 pr-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                />
              </div>
            </FormField>

            <FormField label="Royalty %" hint="Percentage you receive on secondary sales.">
              <div className="relative">
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={royaltyPct}
                  onChange={(e) => setRoyaltyPct(e.target.value)}
                  placeholder="10"
                  className="w-full pr-8 pl-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-arc-text-3">%</span>
              </div>
            </FormField>

            <div className="sm:col-span-2">
              <FormField label="Rights Tier" hint="What the buyer is permitted to do with the token.">
                <select
                  value={rightsTier}
                  onChange={(e) => setRightsTier(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                >
                  {RIGHTS_TIERS.map((r) => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </FormField>
            </div>
          </div>
        </section>

        {/* ── Error ──────────────────────────────────── */}
        {error && (
          <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
            {error}
          </div>
        )}

        {/* ── Actions ────────────────────────────────── */}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={isSubmitting || !masterId || (needsEditionSize && !editionSize)}
            className="flex-1 py-3 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow hover:shadow-gold-glow-lg arc-glint"
          >
            {isSubmitting ? 'Minting...' : 'Mint Edition'}
          </button>
          <Link
            href="/editions"
            className="px-6 py-3 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors text-center"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}

/* ── Page wrapper with Suspense for useSearchParams ──────── */

export default function NewEditionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      }
    >
      <NewEditionForm />
    </Suspense>
  );
}
