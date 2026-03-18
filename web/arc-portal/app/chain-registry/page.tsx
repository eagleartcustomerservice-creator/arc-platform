import ChainRegistryDashboard from '../../components/chain-registry/ChainRegistryDashboard';

export const metadata = {
  title: 'Chain Registry | ARC Admin',
  description: 'Manage supported blockchain networks for EFOS attestation anchoring',
};

export default function ChainRegistryPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">Chain Registry</h1>
          <p className="text-lg text-arc-text-2">
            Manage supported blockchain networks for EFOS attestation anchoring. Chain/network
            values are governed configuration, validated at anchor time.
          </p>
        </div>
      </div>

      {/* Content */}
      <div className="max-w-7xl mx-auto px-6 py-12">
        <ChainRegistryDashboard />
      </div>

      {/* Footer info */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6">
          <h3 className="font-semibold text-arc-text-1 mb-3">Governance</h3>
          <ul className="space-y-2 text-sm text-arc-text-2">
            <li>
              <strong className="text-arc-text-1">Anchor validation:</strong>{' '}
              POST /attestation/anchor validates chain + network against this registry before persisting.
            </li>
            <li>
              <strong className="text-arc-text-1">TX hash format:</strong>{' '}
              Each chain/network specifies a tx_hash_kind (evm, solana, bitcoin) used for format validation.
            </li>
            <li>
              <strong className="text-arc-text-1">Disable vs Delete:</strong>{' '}
              If attestations reference a chain/network, deletion is blocked. Use disable instead.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
