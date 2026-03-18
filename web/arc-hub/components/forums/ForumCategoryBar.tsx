'use client';

import type { ForumCategory } from '../../lib/forumTypes';
import { CATEGORY_LABELS, CATEGORY_COLORS } from '../../lib/forumTypes';

interface Props {
  active: ForumCategory | null;
  onChange: (cat: ForumCategory | null) => void;
}

const CATEGORIES: (ForumCategory | null)[] = [null, 'market', 'artist_spotlight', 'technical', 'collecting', 'platform_news', 'general'];

export function ForumCategoryBar({ active, onChange }: Props) {
  return (
    <div className="flex gap-1.5 flex-wrap">
      {CATEGORIES.map((cat) => {
        const isActive = cat === active;
        const label = cat ? CATEGORY_LABELS[cat] : 'All';
        const color = cat && isActive ? CATEGORY_COLORS[cat] : '';
        return (
          <button
            key={cat ?? 'all'}
            onClick={() => onChange(cat)}
            className={[
              'px-3 py-1 rounded-full text-xs font-medium transition-all',
              isActive
                ? cat
                  ? color
                  : 'bg-arc-gold-dim text-arc-gold-1'
                : 'text-arc-text-3 hover:text-arc-text-1 bg-arc-bg-2 hover:bg-arc-bg-3',
            ].join(' ')}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
