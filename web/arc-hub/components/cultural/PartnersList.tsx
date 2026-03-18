'use client';

import type { InstitutionalPartner } from '../../lib/culturalSignalTypes';
import { PARTNER_TYPE_LABELS } from '../../lib/culturalSignalTypes';

interface Props {
  partners: InstitutionalPartner[];
}

export function PartnersList({ partners }: Props) {
  if (partners.length === 0) return null;

  return (
    <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-1 p-5">
      <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Institutional Partners</h3>
      <div className="space-y-2">
        {partners.map((p) => (
          <div key={p.partner_id} className="flex items-center gap-3">
            <div className="w-7 h-7 rounded-full bg-arc-bg-3 flex items-center justify-center shrink-0">
              <svg className="w-3.5 h-3.5 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z" />
              </svg>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-arc-text-1 truncate">{p.institution_name}</p>
              <p className="text-[0.625rem] text-arc-text-3">{PARTNER_TYPE_LABELS[p.institution_type] ?? p.institution_type}</p>
            </div>
            {p.prestige_weight > 1 && (
              <span className="text-[0.625rem] font-medium text-arc-gold-1">{p.prestige_weight.toFixed(1)}x</span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
