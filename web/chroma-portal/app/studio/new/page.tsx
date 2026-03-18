'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

export default function NewStudioSessionPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const assetId = searchParams.get('asset_id');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!assetId) {
      setError('Missing asset_id parameter');
      return;
    }

    let cancelled = false;
    const run = async () => {
      try {
        const master = await api.masters.get(assetId);
        const inputObjectKey = typeof master?.primary_object_key === 'string' ? master.primary_object_key.trim() : '';
        const inputSha256 = typeof master?.primary_content_hash_sha256 === 'string'
          ? master.primary_content_hash_sha256.trim().toLowerCase()
          : '';
        const inputMime = typeof master?.primary_mime_type === 'string' && master.primary_mime_type.trim().length > 0
          ? master.primary_mime_type.trim()
          : 'image/tiff';

        if (!inputObjectKey || !/^[a-f0-9]{64}$/i.test(inputSha256)) {
          throw new Error('Master asset is missing primary media object metadata (object_key/content_hash_sha256)');
        }

        const session = await api.cms.createSession({
          asset_id: assetId,
          input_object_key: inputObjectKey,
          input_sha256: inputSha256,
          input_mime: inputMime,
          created_by: 'portal',
        });

        if (!cancelled) router.replace(`/studio/${session.session_id}`);
      } catch (err: unknown) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to create studio session');
        }
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [assetId, router]);

  if (error) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-var(--arc-topbar-height))] px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)]">
        <div className="rounded-[var(--arc-radius-card)] border border-arc-danger/30 bg-arc-danger-dim p-6 max-w-md text-center">
          <p className="text-sm text-arc-danger mb-3">{error}</p>
          <button
            type="button"
            onClick={() => router.push('/capture/new')}
            className="text-xs text-arc-gold-1 hover:underline"
          >
            Back to Create Asset
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-center h-[calc(100vh-var(--arc-topbar-height))]">
      <div className="flex flex-col items-center gap-3">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-arc-border-2 border-t-arc-gold-1" />
        <p className="text-sm text-arc-text-3">Creating studio session...</p>
      </div>
    </div>
  );
}
