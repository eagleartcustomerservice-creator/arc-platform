'use client';

import { useState } from 'react';
import type { LicensingDiscoverFilters } from '../../lib/licensingTypes';
import { RIGHT_TYPE_LABELS, TERRITORY_LABELS } from '../../lib/licensingTypes';

interface Props {
  onApply: (filters: LicensingDiscoverFilters) => void;
}

export function LicensingFilters({ onApply }: Props) {
  const [rightType, setRightType] = useState('');
  const [territory, setTerritory] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');

  const handleApply = () => {
    onApply({
      rightType: rightType || undefined,
      territory: territory || undefined,
      minPrice: minPrice ? Number(minPrice) : undefined,
      maxPrice: maxPrice ? Number(maxPrice) : undefined,
    });
  };

  const handleReset = () => {
    setRightType('');
    setTerritory('');
    setMinPrice('');
    setMaxPrice('');
    onApply({});
  };

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <select
        value={rightType}
        onChange={(e) => setRightType(e.target.value)}
        className="px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 focus:border-arc-gold-border focus:outline-none"
      >
        <option value="">All Types</option>
        {Object.entries(RIGHT_TYPE_LABELS).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>

      <select
        value={territory}
        onChange={(e) => setTerritory(e.target.value)}
        className="px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 focus:border-arc-gold-border focus:outline-none"
      >
        <option value="">All Territories</option>
        {Object.entries(TERRITORY_LABELS).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>

      <div className="flex items-center gap-1.5">
        <input
          type="number"
          placeholder="Min $"
          value={minPrice}
          onChange={(e) => setMinPrice(e.target.value)}
          className="w-20 px-2 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />
        <span className="text-xs text-arc-text-3">-</span>
        <input
          type="number"
          placeholder="Max $"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="w-20 px-2 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-border focus:outline-none"
        />
      </div>

      <button
        onClick={handleApply}
        className="px-3 py-1.5 rounded-[var(--arc-radius-button)] bg-arc-gold-dim text-arc-gold-1 text-xs font-medium hover:bg-arc-gold-1/20 transition-colors"
      >
        Apply
      </button>
      <button
        onClick={handleReset}
        className="px-3 py-1.5 text-xs text-arc-text-3 hover:text-arc-text-1 transition-colors"
      >
        Reset
      </button>
    </div>
  );
}
