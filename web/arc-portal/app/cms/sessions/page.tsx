import CmsSessionsTable from '../../../components/cms/CmsSessionsTable';

export const metadata = {
  title: 'CMS Sessions | ARC Admin',
  description: 'Chroma Master Studio session governance and deterministic graph lifecycle',
};

export default function CmsSessionsPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">Chroma Master Studio Sessions</h1>
          <p className="text-lg text-arc-text-2 max-w-4xl">
            Deterministic mastering session control plane: policy-locked context, edit graph versions,
            queued preview/export jobs, and downstream provenance readiness.
          </p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 py-10">
        <CmsSessionsTable />
      </div>
    </div>
  );
}
