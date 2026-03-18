/**
 * EFOS Derivative Job Detail Page
 */

import Link from 'next/link';
import DerivativeDetail from '../../../../components/efos-derivative/DerivativeDetail';

export const metadata = {
  title: 'Derivative Job Detail | ARC Admin',
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function EfosDerivativeDetailPage({ params }: Props) {
  const { id } = await params;

  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-10">
          <div className="flex items-center gap-3 mb-2">
            <Link
              href="/efos/derivatives"
              className="text-sm text-arc-text-3 hover:text-arc-text-2 transition-colors"
            >
              ← Derivative Jobs
            </Link>
          </div>
          <h1 className="text-3xl font-bold text-arc-text-1 mb-1">Derivative Job</h1>
          <p className="text-sm font-mono text-arc-text-3 break-all">{id}</p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-10">
        <DerivativeDetail id={id} />
      </div>
    </div>
  );
}
