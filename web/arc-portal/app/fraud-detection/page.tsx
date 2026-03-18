/**
 * Fraud Detection Dashboard
 *
 * AI-powered fraud detection monitoring and risk assessment dashboard.
 */

import {
  FraudScansDashboard,
  HighRiskArtworks,
  DuplicateDetectionPanel,
  FraudStatistics,
} from '../../components/fraud-detection';

export const metadata = {
  title: 'Fraud Detection | ARC Admin',
  description: 'AI-powered fraud detection and risk assessment monitoring',
};

export default function FraudDetectionPage() {
  return (
    <div className="min-h-screen bg-gradient-to-b from-arc-bg-1 to-arc-black">
      {/* Header */}
      <div className="bg-arc-bg-2 border-b border-arc-border-1">
        <div className="max-w-7xl mx-auto px-6 py-12">
          <h1 className="text-4xl font-bold text-arc-text-1 mb-4">
            AI-Powered Fraud Detection
          </h1>
          <p className="text-lg text-arc-text-2 max-w-3xl">
            Real-time fraud detection using perceptual hashing, image manipulation analysis,
            and copyright verification. Automated risk scoring helps prevent duplicate and
            manipulated artworks from entering the marketplace.
          </p>
        </div>
      </div>

      {/* Dashboard Grid */}
      <div className="max-w-7xl mx-auto px-6 py-12 space-y-12">
        {/* Fraud Statistics Overview */}
        <section>
          <FraudStatistics autoRefresh={true} refreshInterval={60000} />
        </section>

        {/* High Risk Artworks */}
        <section>
          <HighRiskArtworks autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Duplicate Detection Panel */}
        <section>
          <DuplicateDetectionPanel autoRefresh={true} refreshInterval={30000} />
        </section>

        {/* Recent Scans */}
        <section>
          <FraudScansDashboard autoRefresh={true} refreshInterval={15000} />
        </section>
      </div>

      {/* System Info Footer */}
      <div className="max-w-7xl mx-auto px-6 py-8 border-t border-arc-border-1">
        <div className="bg-arc-info-dim border border-arc-info rounded-[var(--arc-radius-button)] p-6">
          <h3 className="font-semibold text-arc-info mb-3">🛡️ Detection Algorithms</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
            <div>
              <div className="text-arc-info font-medium">Perceptual Hashing</div>
              <div className="text-arc-info">5 algorithms (pHash, dHash, aHash, wHash, colorhash)</div>
              <div className="text-xs text-arc-info mt-1">Detects duplicates and near-duplicates</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Manipulation Detection</div>
              <div className="text-arc-info">AI model placeholder (v1)</div>
              <div className="text-xs text-arc-info mt-1">Flags edited or altered images</div>
            </div>
            <div>
              <div className="text-arc-info font-medium">Copyright Verification</div>
              <div className="text-arc-info">Reference database comparison</div>
              <div className="text-xs text-arc-info mt-1">Cross-checks against known artworks</div>
            </div>
          </div>
        </div>

        <div className="mt-6 bg-arc-warning-dim border border-arc-warning rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-warning text-sm mb-2">⚠️ Risk Thresholds</h4>
          <div className="text-xs text-arc-warning space-y-1">
            <div><strong>Low Risk (0-0.4):</strong> Auto-approve for marketplace listing</div>
            <div><strong>Medium Risk (0.4-0.7):</strong> Manual review required by ops team</div>
            <div><strong>High Risk (0.7-1.0):</strong> Auto-reject, artist notification sent</div>
            <div><strong>Duplicate Match:</strong> Hamming distance &lt; 10 triggers duplicate flag</div>
          </div>
        </div>

        <div className="mt-6 bg-arc-success-dim border border-arc-success rounded-[var(--arc-radius-button)] p-4">
          <h4 className="font-semibold text-arc-success text-sm mb-2">✅ Action Workflow</h4>
          <div className="text-xs text-arc-success space-y-1">
            <div><strong>1. Scan Trigger:</strong> Automatic scan on master asset upload or manual trigger</div>
            <div><strong>2. Risk Scoring:</strong> AI analyzes all signals and calculates composite risk score</div>
            <div><strong>3. Human Review:</strong> Medium/high risk artworks queued for ops review</div>
            <div><strong>4. Decision:</strong> Approve (list on marketplace) or Reject (notify artist)</div>
          </div>
        </div>
      </div>
    </div>
  );
}
