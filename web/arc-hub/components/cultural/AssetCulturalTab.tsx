'use client';

import { useCulturalScore } from '../../hooks/useCulturalSignal';
import { CulturalScoreRadar } from './CulturalScoreRadar';
import { EndorsementList } from './EndorsementList';

interface Props {
  masterId: string;
}

export function AssetCulturalTab({ masterId }: Props) {
  const { score, history, endorsements, isLoading, error } = useCulturalScore(masterId);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="w-6 h-6 border-2 border-arc-gold-1 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (error) {
    return <p className="text-sm text-arc-danger py-6 text-center">{error}</p>;
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div>
        {score ? (
          <CulturalScoreRadar score={score} />
        ) : (
          <div className="py-8 text-center">
            <p className="text-sm text-arc-text-3">No cultural score computed yet.</p>
          </div>
        )}

        {history.length > 0 && (
          <div className="mt-4">
            <h4 className="text-xs font-semibold text-arc-text-2 mb-2">Score History</h4>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {history.map((h) => (
                <div key={h.history_id} className="flex items-center justify-between text-xs">
                  <span className="text-arc-text-2 capitalize">{h.dimension}</span>
                  <span className={h.delta >= 0 ? 'text-arc-success' : 'text-arc-danger'}>
                    {h.delta >= 0 ? '+' : ''}{h.delta.toFixed(1)}
                  </span>
                  <span className="text-arc-text-3 truncate max-w-[40%]">{h.reason}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div>
        <h4 className="text-xs font-semibold text-arc-text-2 mb-2">Endorsements</h4>
        <EndorsementList endorsements={endorsements} />
      </div>
    </div>
  );
}
