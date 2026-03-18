'use client';

/**
 * Notification Center Component
 *
 * Displays important platform alerts and notifications
 */

import { useState, useEffect } from 'react';

interface Notification {
  id: string;
  type: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  action?: {
    label: string;
    href: string;
  };
}

export function NotificationCenter() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);

  useEffect(() => {
    fetchNotifications();
  }, []);

  const fetchNotifications = async () => {
    try {
      // TODO: Replace with actual API call
      const mockNotifications = generateMockNotifications();
      setNotifications(mockNotifications);
    } catch (error) {
      console.error('Failed to fetch notifications:', error);
    }
  };

  const generateMockNotifications = (): Notification[] => {
    return [
      {
        id: '1',
        type: 'warning',
        title: 'High Gas Prices',
        message: 'Current gas price is 120 Gwei. Consider delaying minting operations.',
        timestamp: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
        read: false,
        action: { label: 'View Queue', href: '/blockchain' },
      },
      {
        id: '2',
        type: 'info',
        title: 'New Certification Request',
        message: '3 new certification requests awaiting approval.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60).toISOString(),
        read: false,
        action: { label: 'Review', href: '/content' },
      },
      {
        id: '3',
        type: 'error',
        title: 'Minting Failed',
        message: 'NFT minting failed for Token #4523. Insufficient gas.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
        read: false,
        action: { label: 'Retry', href: '/blockchain' },
      },
      {
        id: '4',
        type: 'success',
        title: 'Payout Completed',
        message: 'Artist payout of $2,450.00 processed successfully.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
        read: true,
      },
      {
        id: '5',
        type: 'info',
        title: 'System Update',
        message: 'Platform maintenance scheduled for tonight at 2:00 AM UTC.',
        timestamp: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(),
        read: true,
      },
    ];
  };

  const markAsRead = (id: string) => {
    setNotifications(prev =>
      prev.map(notif =>
        notif.id === id ? { ...notif, read: true } : notif
      )
    );
  };

  const markAllAsRead = () => {
    setNotifications(prev =>
      prev.map(notif => ({ ...notif, read: true }))
    );
  };

  const getIcon = (type: Notification['type']) => {
    const icons = {
      info: '💡',
      warning: '⚠️',
      error: '❌',
      success: '✅',
    };
    return icons[type];
  };

  const getAccentColor = (type: Notification['type']) => {
    const colors = {
      info: 'border-l-arc-info',
      warning: 'border-l-arc-warning',
      error: 'border-l-arc-danger',
      success: 'border-l-arc-success',
    };
    return colors[type];
  };

  const formatTimestamp = (timestamp: string) => {
    const date = new Date(timestamp);
    const now = Date.now();
    const diff = now - date.getTime();

    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    return `${days}d ago`;
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  return (
    <div className="relative">
      {/* Bell Icon Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-3 rounded-[var(--arc-radius-button)] transition-colors"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-arc-gold-1 text-arc-black text-[10px] font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />

          {/* Notification Panel */}
          <div className="absolute right-0 mt-2 w-96 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] shadow-2xl z-50">
            {/* Header */}
            <div className="px-4 py-3 border-b border-arc-border-1 flex items-center justify-between">
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-arc-gold-1">Notifications</h3>
              {unreadCount > 0 && (
                <button
                  onClick={markAllAsRead}
                  className="text-xs text-arc-gold-1 hover:text-arc-gold-2 font-medium transition-colors"
                >
                  Mark all as read
                </button>
              )}
            </div>

            {/* Notification List */}
            <div className="max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-arc-text-3">
                  <span className="text-4xl block mb-2">📭</span>
                  <p className="text-sm">No notifications</p>
                </div>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`p-4 border-b border-arc-border-1 last:border-b-0 border-l-4 hover:bg-arc-bg-3/50 transition-colors cursor-pointer ${getAccentColor(notif.type)} ${
                      !notif.read ? 'bg-arc-gold-1/5' : ''
                    }`}
                    onClick={() => markAsRead(notif.id)}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-lg flex-shrink-0">{getIcon(notif.type)}</span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-0.5">
                          <p className="text-sm font-medium text-arc-text-1">{notif.title}</p>
                          {!notif.read && (
                            <span className="w-2 h-2 bg-arc-gold-1 rounded-full flex-shrink-0 mt-1"></span>
                          )}
                        </div>
                        <p className="text-xs text-arc-text-3 mb-2">{notif.message}</p>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                            {formatTimestamp(notif.timestamp)}
                          </span>
                          {notif.action && (
                            <a
                              href={notif.action.href}
                              className="text-xs text-arc-gold-1 hover:text-arc-gold-2 font-medium transition-colors"
                              onClick={(e) => {
                                e.stopPropagation();
                                setIsOpen(false);
                              }}
                            >
                              {notif.action.label} →
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer */}
            <div className="px-4 py-2.5 border-t border-arc-border-1 text-center">
              <a
                href="/notifications"
                className="text-xs text-arc-gold-1 hover:text-arc-gold-2 font-medium transition-colors"
                onClick={() => setIsOpen(false)}
              >
                View all notifications
              </a>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
