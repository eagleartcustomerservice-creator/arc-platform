import Link from 'next/link';
import CmsSessionDetail from '../../../../components/cms/CmsSessionDetail';

export const metadata = {
  title: 'CMS Session Detail | ARC Admin',
};

interface Props {
  params: Promise<{ id: string }>;
}

export default async function CmsSessionDetailPage({ params }: Props) {
  const { id } = await params;

  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-10">
          <div className="flex items-center gap-3 mb-2">
            <Link
              href="/cms/sessions"
              className="text-sm text-arc-text-3 hover:text-arc-text-2 transition-colors"
            >
              ← CMS Sessions
            </Link>
          </div>
          <h1 className="text-3xl font-bold text-arc-text-1 mb-1">CMS Session Detail</h1>
          <p className="text-sm font-mono text-arc-text-3 break-all">{id}</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-10">
        <CmsSessionDetail sessionId={id} />
      </div>
    </div>
  );
}
