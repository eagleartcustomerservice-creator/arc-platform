'use client';

/**
 * Collaboration Presence
 *
 * Real-time presence indicators showing who's online and where they're working
 */

import { useState, useEffect } from 'react';

interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  color: string;
  currentPage: string;
  lastActivity: string;
  cursor?: { x: number; y: number };
}

export function CollaborationPresence() {
  const [activeUsers, setActiveUsers] = useState<User[]>([]);
  const [showPanel, setShowPanel] = useState(false);

  useEffect(() => {
    // TODO: Replace with actual WebSocket connection
    const mockUsers: User[] = [
      {
        id: '1',
        name: 'Sarah Chen',
        email: 'sarah@example.com',
        color: '#3b82f6',
        currentPage: '/users',
        lastActivity: new Date().toISOString(),
      },
      {
        id: '2',
        name: 'Mike Johnson',
        email: 'mike@example.com',
        color: '#10b981',
        currentPage: '/financials',
        lastActivity: new Date(Date.now() - 30000).toISOString(),
      },
      {
        id: '3',
        name: 'Emily Rodriguez',
        email: 'emily@example.com',
        color: '#f59e0b',
        currentPage: '/blockchain',
        lastActivity: new Date(Date.now() - 60000).toISOString(),
      },
    ];

    setActiveUsers(mockUsers);

    // Simulate real-time updates
    const interval = setInterval(() => {
      setActiveUsers(prev =>
        prev.map(user => ({
          ...user,
          lastActivity: new Date(Date.now() - Math.random() * 120000).toISOString(),
        }))
      );
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  const getActivityStatus = (lastActivity: string) => {
    const seconds = (Date.now() - new Date(lastActivity).getTime()) / 1000;
    if (seconds < 30) return 'active';
    if (seconds < 300) return 'idle';
    return 'away';
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-arc-success-dim0';
      case 'idle':
        return 'bg-arc-warning-dim0';
      case 'away':
        return 'bg-arc-border-2';
      default:
        return 'bg-arc-border-2';
    }
  };

  const getRelativeTime = (timestamp: string) => {
    const seconds = Math.floor((Date.now() - new Date(timestamp).getTime()) / 1000);
    if (seconds < 30) return 'Just now';
    if (seconds < 60) return `${seconds}s ago`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    return `${hours}h ago`;
  };

  return (
    <div className="relative">
      {/* Presence Button */}
      <button
        onClick={() => setShowPanel(!showPanel)}
        className="relative flex items-center gap-2 px-3 py-2 text-sm text-arc-text-2 hover:bg-arc-bg-2 rounded-[var(--arc-radius-button)] transition-colors"
      >
        <div className="flex -space-x-2">
          {activeUsers.slice(0, 3).map((user) => (
            <div
              key={user.id}
              className="relative inline-block h-8 w-8 rounded-full ring-2 ring-white"
              style={{ backgroundColor: user.color }}
              title={user.name}
            >
              <div className="flex items-center justify-center h-full text-white text-xs font-semibold">
                {user.name.split(' ').map(n => n[0]).join('')}
              </div>
              <div
                className={`absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${getStatusColor(
                  getActivityStatus(user.lastActivity)
                )}`}
              />
            </div>
          ))}
        </div>
        {activeUsers.length > 3 && (
          <span className="text-xs font-medium text-arc-text-2">+{activeUsers.length - 3}</span>
        )}
      </button>

      {/* Presence Panel */}
      {showPanel && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setShowPanel(false)}
          />
          <div className="absolute right-0 top-12 z-50 w-80 bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-panel)] border border-arc-border-1 overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-arc-gold-3 to-arc-info p-4">
              <h3 className="text-white font-semibold text-sm">Active Team Members</h3>
              <p className="text-arc-gold-2 text-xs mt-1">
                {activeUsers.length} {activeUsers.length === 1 ? 'person' : 'people'} online
              </p>
            </div>

            {/* User List */}
            <div className="max-h-96 overflow-y-auto">
              {activeUsers.map((user) => {
                const status = getActivityStatus(user.lastActivity);
                return (
                  <div
                    key={user.id}
                    className="p-4 border-b border-arc-border-1 hover:bg-arc-bg-1 transition-colors"
                  >
                    <div className="flex items-start gap-3">
                      {/* Avatar */}
                      <div className="relative">
                        <div
                          className="h-10 w-10 rounded-full flex items-center justify-center text-white font-semibold"
                          style={{ backgroundColor: user.color }}
                        >
                          {user.name.split(' ').map(n => n[0]).join('')}
                        </div>
                        <div
                          className={`absolute bottom-0 right-0 h-3 w-3 rounded-full ring-2 ring-white ${getStatusColor(
                            status
                          )}`}
                        />
                      </div>

                      {/* User Info */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-arc-text-1 truncate">
                            {user.name}
                          </p>
                          <span
                            className={`px-2 py-0.5 text-xs font-medium rounded-full ${
                              status === 'active'
                                ? 'bg-arc-success-dim text-arc-success'
                                : status === 'idle'
                                ? 'bg-arc-warning-dim text-arc-warning'
                                : 'bg-arc-bg-2 text-arc-text-1'
                            }`}
                          >
                            {status}
                          </span>
                        </div>
                        <p className="text-xs text-arc-text-3 truncate mt-0.5">{user.email}</p>
                        <div className="flex items-center gap-1.5 mt-2">
                          <span className="text-xs text-arc-text-2">📍</span>
                          <span className="text-xs text-arc-text-2">{user.currentPage}</span>
                          <span className="text-xs text-arc-text-3">•</span>
                          <span className="text-xs text-arc-text-3">
                            {getRelativeTime(user.lastActivity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Footer */}
            <div className="p-3 bg-arc-bg-1 border-t border-arc-border-1">
              <button className="w-full text-center text-xs text-arc-gold-1 hover:text-arc-gold-3 font-medium">
                View All Activity
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
