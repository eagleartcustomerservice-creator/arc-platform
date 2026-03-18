/**
 * RightsSummary — Side-by-side ownership model comparison
 */

import { OWNERSHIP_MODELS, type OwnershipModel } from '../lib/pricing';
import { ChromaButton } from './ChromaButton';

export function RightsSummary() {
  const models = Object.entries(OWNERSHIP_MODELS) as [OwnershipModel, typeof OWNERSHIP_MODELS.eagle_retained][];

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {models.map(([key, model]) => {
        const isHighlighted = key === 'eagle_retained';
        return (
          <div
            key={key}
            className={`relative rounded-[var(--arc-radius-card)] border p-6 sm:p-8 ${
              isHighlighted
                ? 'border-arc-gold-1/30 bg-arc-gold-1/5'
                : 'border-arc-border-1 bg-arc-bg-2'
            }`}
          >
            {/* Recommended badge */}
            {isHighlighted && (
              <span className="absolute -top-3 left-6 inline-flex items-center rounded-[var(--arc-radius-pill)] bg-arc-gold-1 px-3 py-0.5 text-xs font-semibold text-arc-black">
                Most Popular
              </span>
            )}

            {/* Header */}
            <h3 className={`text-lg font-bold ${isHighlighted ? 'text-arc-gold-1' : 'text-[#00b4d8]'}`}>
              {model.label}
            </h3>
            <p className="mt-2 text-sm text-arc-text-2 leading-relaxed">
              {model.description}
            </p>

            {/* What's included */}
            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Included</p>
              <ul className="space-y-2">
                {model.includes.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-arc-text-2">
                    <svg className="w-4 h-4 mt-0.5 shrink-0 text-arc-success" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                    </svg>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* What's not included */}
            {model.excludes.length > 0 && (
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-3">Not Included</p>
                <ul className="space-y-2">
                  {model.excludes.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-sm text-arc-text-3">
                      <svg className="w-4 h-4 mt-0.5 shrink-0 text-arc-text-3" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M4 10a.75.75 0 01.75-.75h10.5a.75.75 0 010 1.5H4.75A.75.75 0 014 10z" clipRule="evenodd" />
                      </svg>
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* CTA */}
            <div className="mt-6">
              <ChromaButton
                href="/book"
                variant={isHighlighted ? 'primary' : 'secondary'}
                size="md"
                className="w-full"
              >
                Book with {model.shortLabel}
              </ChromaButton>
            </div>
          </div>
        );
      })}
    </div>
  );
}
