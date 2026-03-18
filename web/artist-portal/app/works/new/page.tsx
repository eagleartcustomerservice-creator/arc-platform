'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const ASSET_KINDS = ['painting', 'photograph', 'sculpture', 'digital', 'mixed_media', 'print'] as const;

export default function NewWorkPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [assetKind, setAssetKind] = useState<string>('painting');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    setIsSubmitting(true);
    setError(null);
    try {
      const result = await api.masters.create({
        title: title.trim(),
        asset_kind: assetKind,
      });
      router.push(`/works/detail?id=${result.master_id}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create master asset');
      setIsSubmitting(false);
    }
  }

  return (
    <div className="max-w-xl mx-auto">
      {/* Breadcrumb */}
      <nav className="text-sm text-arc-text-3 mb-6">
        <Link href="/works" className="hover:text-arc-text-1 transition-colors">My Works</Link>
        <span className="mx-2">/</span>
        <span className="text-arc-text-2">New Work</span>
      </nav>

      <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight mb-6">
        Create Master Asset
      </h1>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Title */}
        <div className="space-y-1.5">
          <label htmlFor="title" className="block text-sm font-medium text-arc-text-2">
            Title
          </label>
          <input
            id="title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
            placeholder="Enter artwork title"
          />
        </div>

        {/* Asset kind */}
        <div className="space-y-1.5">
          <label htmlFor="asset_kind" className="block text-sm font-medium text-arc-text-2">
            Asset Kind
          </label>
          <select
            id="asset_kind"
            value={assetKind}
            onChange={(e) => setAssetKind(e.target.value)}
            className="w-full px-3 py-2.5 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
          >
            {ASSET_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {kind.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
              </option>
            ))}
          </select>
        </div>

        {/* Error */}
        {error && (
          <div className="px-3 py-2 rounded-[var(--arc-radius-small)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
            {error}
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3 pt-2">
          <button
            type="submit"
            disabled={isSubmitting || !title.trim()}
            className="flex-1 py-2.5 bg-arc-gold-1 text-arc-black font-semibold text-sm rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow arc-glint"
          >
            {isSubmitting ? 'Creating...' : 'Create Master Asset'}
          </button>
          <Link
            href="/works"
            className="px-5 py-2.5 bg-arc-bg-2 text-arc-text-1 text-sm font-medium border border-arc-border-1 rounded-[var(--arc-radius-button)] hover:border-arc-gold-border transition-colors text-center"
          >
            Cancel
          </Link>
        </div>
      </form>

      {/* Help text */}
      <div className="mt-8 p-4 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)]">
        <p className="text-xs text-arc-text-3 leading-relaxed">
          Creating a master asset registers the work in the ARC provenance system.
          After creation, you can upload high-resolution captures, request certification,
          and create editions for sale on the marketplace.
        </p>
      </div>
    </div>
  );
}
