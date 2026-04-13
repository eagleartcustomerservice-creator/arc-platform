'use client';

import { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { api } from '@arc/shared/lib/api-client';
import type { CmaDocument } from '@arc/shared/lib/types';
import { NewArtworkDialog } from '@/components/NewArtworkDialog';

export default function DocumentListPage() {
  const router = useRouter();
  const [docs, setDocs] = useState<CmaDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await api.cma.listDocuments({ limit: 50 });
      setDocs(result as CmaDocument[]);
    } catch (e: any) {
      setError(e?.message ?? 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1">My Artworks</h1>
          <p className="text-sm text-arc-text-3 mt-1">Your Chroma Master Artist documents</p>
        </div>
        <button
          onClick={() => setDialogOpen(true)}
          className="flex items-center gap-2 px-4 py-2 bg-[#67e8f9] text-arc-black text-sm font-semibold rounded-lg hover:bg-[#a5f3fc] transition-colors"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          New Artwork
        </button>
      </div>

      {error && (
        <div className="mb-6 px-4 py-3 bg-red-950/50 border border-red-800 rounded-lg text-sm text-red-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="aspect-square bg-arc-bg-2 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : docs.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-32 text-center">
          <div className="w-16 h-16 mb-4 rounded-2xl bg-arc-bg-2 flex items-center justify-center">
            <svg className="w-8 h-8 text-arc-text-3" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.53 16.122a3 3 0 00-5.78 1.128 2.25 2.25 0 01-2.4 2.245 4.5 4.5 0 008.4-2.245c0-.399-.078-.78-.22-1.128zm0 0a15.998 15.998 0 003.388-1.62m-5.043-.025a15.994 15.994 0 011.622-3.395m3.42 3.42a15.995 15.995 0 004.764-4.648l3.876-5.814a1.151 1.151 0 00-1.597-1.597L14.146 6.32a15.996 15.996 0 00-4.649 4.763m3.42 3.42a6.776 6.776 0 00-3.42-3.42" />
            </svg>
          </div>
          <p className="text-arc-text-2 font-medium">No artworks yet</p>
          <p className="text-arc-text-3 text-sm mt-1 mb-6">Create your first masterwork to get started</p>
          <button
            onClick={() => setDialogOpen(true)}
            className="px-5 py-2.5 bg-[#67e8f9] text-arc-black text-sm font-semibold rounded-lg hover:bg-[#a5f3fc] transition-colors"
          >
            Create Artwork
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {docs.map((doc) => (
            <DocumentCard key={doc.doc_id} doc={doc} onClick={() => router.push(`/artist/${doc.doc_id}`)} />
          ))}
        </div>
      )}

      <NewArtworkDialog
        key={String(dialogOpen)}
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        onCreated={(docId) => router.push(`/artist/${docId}`)}
      />
    </div>
  );
}

function DocumentCard({ doc, onClick }: { doc: CmaDocument; onClick: () => void }) {
  const updatedAt = new Date(doc.updated_at).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });

  return (
    <button
      onClick={onClick}
      className="group flex flex-col text-left bg-arc-bg-1 border border-arc-border-1 rounded-xl overflow-hidden hover:border-[#67e8f9]/40 transition-all duration-150"
    >
      {/* Canvas thumbnail placeholder */}
      <div className="aspect-square bg-arc-bg-2 flex items-center justify-center relative overflow-hidden">
        <div className="w-12 h-12 rounded-lg bg-arc-bg-1/60 border border-arc-border-1 flex items-center justify-center">
          <svg className="w-6 h-6 text-arc-text-3" fill="none" stroke="currentColor" strokeWidth={1.5} viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z" />
          </svg>
        </div>
        <div className="absolute inset-0 bg-[#67e8f9]/0 group-hover:bg-[#67e8f9]/5 transition-colors" />
      </div>
      {/* Metadata */}
      <div className="px-3 py-2.5">
        <p className="text-xs font-medium text-arc-text-1 truncate">{doc.title}</p>
        <p className="text-[0.6875rem] text-arc-text-3 mt-0.5">
          {doc.canvas_width_px} × {doc.canvas_height_px}px &middot; {doc.canvas_dpi} DPI
        </p>
        <p className="text-[0.625rem] text-arc-text-3 mt-1">{updatedAt}</p>
      </div>
    </button>
  );
}
