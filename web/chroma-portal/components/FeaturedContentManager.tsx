'use client';

/**
 * Featured Content Manager Component
 *
 * Manages featured artwork and artists on the marketplace
 */

import { useState, useEffect } from 'react';

interface FeaturedItem {
  id: string;
  type: 'master' | 'artist' | 'collection';
  title: string;
  subtitle?: string;
  image_url?: string;
  featured_at: string;
  featured_until?: string;
  status: 'active' | 'scheduled' | 'expired';
  priority: number;
}

interface FeaturedContentManagerProps {
  onAction?: (itemId: string, action: 'remove' | 'reorder') => void;
}

export function FeaturedContentManager({ onAction }: FeaturedContentManagerProps) {
  const [items, setItems] = useState<FeaturedItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | FeaturedItem['type']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | FeaturedItem['status']>('active');

  useEffect(() => {
    fetchFeaturedContent();
  }, [filter, statusFilter]);

  const fetchFeaturedContent = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filter !== 'all') params.append('type', filter);
      if (statusFilter !== 'all') params.append('status', statusFilter);

      const response = await fetch(`/api/featured?${params}`);
      if (!response.ok) throw new Error('Failed to fetch featured content');

      const data = await response.json();
      setItems(data.items || []);
    } catch (error) {
      console.error('Failed to fetch featured content:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const getTypeBadge = (type: FeaturedItem['type']) => {
    const colors = {
      master: 'bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30',
      artist: 'bg-arc-info/15 text-arc-info border border-arc-info/30',
      collection: 'bg-arc-success/15 text-arc-success border border-arc-success/30',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${colors[type]}`}>
        {type.charAt(0).toUpperCase() + type.slice(1)}
      </span>
    );
  };

  const getStatusBadge = (status: FeaturedItem['status']) => {
    const colors = {
      active: 'bg-arc-success/15 text-arc-success border border-arc-success/30',
      scheduled: 'bg-arc-warning/15 text-arc-warning border border-arc-warning/30',
      expired: 'bg-arc-bg-3 text-arc-text-3 border border-arc-border-1',
    };
    return (
      <span className={`px-2 py-0.5 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const filteredItems = items;

  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
      <div className="mb-5">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8] mb-4">Featured Content</h2>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-4">
          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1.5">Type</label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as any)}
              className="px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:border-[#00b4d8] focus:outline-none transition-colors"
            >
              <option value="all">All Types</option>
              <option value="master">Masters</option>
              <option value="artist">Artists</option>
              <option value="collection">Collections</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-semibold uppercase tracking-wider text-arc-text-3 mb-1.5">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:border-[#00b4d8] focus:outline-none transition-colors"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="scheduled">Scheduled</option>
              <option value="expired">Expired</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              onClick={fetchFeaturedContent}
              className="px-4 py-2 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Featured Items */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-[#00b4d8] border-t-transparent rounded-full"></div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3 text-sm">
          No featured content found
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="border border-arc-border-1 rounded-[var(--arc-radius-small)] p-4 hover:bg-arc-bg-3/50 transition-colors"
            >
              <div className="flex items-start justify-between">
                <div className="flex gap-4 flex-1">
                  {/* Image placeholder */}
                  <div className="w-24 h-24 bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-small)] flex items-center justify-center flex-shrink-0">
                    <span className="text-arc-text-3 text-xs">Image</span>
                  </div>

                  {/* Details */}
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-sm font-semibold text-arc-text-1">{item.title}</h3>
                      {getTypeBadge(item.type)}
                      {getStatusBadge(item.status)}
                    </div>

                    {item.subtitle && (
                      <p className="text-xs text-arc-text-3 mb-2">{item.subtitle}</p>
                    )}

                    <div className="flex gap-4 text-xs text-arc-text-3">
                      <div>
                        <span className="font-medium text-arc-text-2">Priority:</span> {item.priority}
                      </div>
                      <div>
                        <span className="font-medium text-arc-text-2">Featured:</span>{' '}
                        {new Date(item.featured_at).toLocaleDateString()}
                      </div>
                      {item.featured_until && (
                        <div>
                          <span className="font-medium text-arc-text-2">Until:</span>{' '}
                          {new Date(item.featured_until).toLocaleDateString()}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex gap-2 ml-4">
                  <button
                    onClick={() => onAction?.(item.id, 'reorder')}
                    className="px-3 py-1 text-xs bg-arc-bg-3 text-arc-text-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] hover:bg-arc-bg-3/80 hover:text-arc-text-1 font-medium transition-colors"
                  >
                    Reorder
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Remove this item from featured content?')) {
                        onAction?.(item.id, 'remove');
                        fetchFeaturedContent();
                      }
                    }}
                    className="px-3 py-1 text-xs bg-arc-danger/10 text-arc-danger border border-arc-danger/20 rounded-[var(--arc-radius-small)] hover:bg-arc-danger/20 font-medium transition-colors"
                  >
                    Remove
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add New Button */}
      <div className="mt-5 pt-5 border-t border-arc-border-1">
        <button
          onClick={() => alert('Add featured content modal would open here (TODO)')}
          className="w-full px-4 py-3 bg-[#00b4d8]/15 text-[#00b4d8] border border-[#00b4d8]/30 rounded-[var(--arc-radius-button)] hover:bg-[#00b4d8]/25 font-semibold text-sm transition-colors"
        >
          + Add Featured Content
        </button>
      </div>
    </section>
  );
}
