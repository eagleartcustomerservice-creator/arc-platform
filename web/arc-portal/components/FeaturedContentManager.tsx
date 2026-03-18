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
      master: 'bg-arc-gold-dim text-arc-gold-3',
      artist: 'bg-arc-info-dim text-arc-info',
      collection: 'bg-arc-success-dim text-arc-success',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[type]}`}>
        {type.charAt(0).toUpperCase() + type.slice(1)}
      </span>
    );
  };

  const getStatusBadge = (status: FeaturedItem['status']) => {
    const colors = {
      active: 'bg-arc-success-dim text-arc-success',
      scheduled: 'bg-arc-warning-dim text-arc-warning',
      expired: 'bg-arc-bg-2 text-arc-text-1',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const filteredItems = items;

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold mb-4">Featured Content</h2>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Type</label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Types</option>
              <option value="master">Masters</option>
              <option value="artist">Artists</option>
              <option value="collection">Collections</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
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
              className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
            >
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Featured Items */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No featured content found
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => (
            <div
              key={item.id}
              className="border border-arc-border-1 rounded-[var(--arc-radius-button)] p-4 hover:shadow-[var(--arc-shadow-card)] transition-shadow"
            >
              <div className="flex items-start justify-between">
                <div className="flex gap-4 flex-1">
                  {/* Image placeholder */}
                  <div className="w-24 h-24 bg-arc-bg-2 rounded-[var(--arc-radius-button)] flex items-center justify-center flex-shrink-0">
                    <span className="text-arc-text-3 text-xs">Image</span>
                  </div>

                  {/* Details */}
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-lg font-semibold text-arc-text-1">{item.title}</h3>
                      {getTypeBadge(item.type)}
                      {getStatusBadge(item.status)}
                    </div>

                    {item.subtitle && (
                      <p className="text-sm text-arc-text-2 mb-2">{item.subtitle}</p>
                    )}

                    <div className="flex gap-4 text-sm text-arc-text-3">
                      <div>
                        <span className="font-medium">Priority:</span> {item.priority}
                      </div>
                      <div>
                        <span className="font-medium">Featured:</span>{' '}
                        {new Date(item.featured_at).toLocaleDateString()}
                      </div>
                      {item.featured_until && (
                        <div>
                          <span className="font-medium">Until:</span>{' '}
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
                    className="px-3 py-1 text-sm bg-arc-bg-2 text-arc-text-2 rounded hover:bg-arc-bg-3 font-medium"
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
                    className="px-3 py-1 text-sm bg-arc-danger-dim text-arc-danger rounded hover:bg-arc-danger-dim font-medium"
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
      <div className="mt-6 pt-6 border-t border-arc-border-1">
        <button
          onClick={() => alert('Add featured content modal would open here (TODO)')}
          className="w-full px-4 py-3 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium"
        >
          + Add Featured Content
        </button>
      </div>
    </div>
  );
}
