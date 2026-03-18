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

  const getAccentColor = (type: Notification['type']) => {
    const colors = {
      info: 'border-l-arc-info',
      warning: 'border-l-arc-warning',
      error: 'border-l-arc-danger',
      success: 'border-l-arc-success',
    };
    return colors[type];
  };

  const getIconBg = (type: Notification['type']) => {
    const colors = {
      info: 'bg-arc-info/10 text-arc-info',
      warning: 'bg-arc-warning/10 text-arc-warning',
      error: 'bg-arc-danger/10 text-arc-danger',
      success: 'bg-arc-success/10 text-arc-success',
    };
    return colors[type];
  };

  const getIcon = (type: Notification['type']) => {
    const icons = {
      info: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      ),
      warning: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4.5c-.77-.833-2.694-.833-3.464 0L3.34 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
      ),
      error: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      ),
      success: (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
      ),
    };
    return icons[type];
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
        className="relative p-2 text-arc-text-3 hover:text-arc-text-2 hover:bg-arc-bg-3 rounded-[var(--arc-radius-button)] transition-colors"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 w-4 h-4 bg-[#00b4d8] text-arc-black text-[9px] font-bold rounded-full flex items-center justify-center">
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
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#00b4d8]">Notifications</h3>
              {unreadCount > 0 && (
                <button
                  onClick={markAllAsRead}
                  className="text-[10px] font-semibold uppercase tracking-wider text-[#00b4d8] hover:text-[#0096b7]"
                >
                  Mark all as read
                </button>
              )}
            </div>

            {/* Notification List */}
            <div className="max-h-96 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-arc-text-3">
                  <svg className="w-8 h-8 mx-auto mb-2 text-arc-text-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" /></svg>
                  <p className="text-sm">No notifications</p>
                </div>
              ) : (
                notifications.map((notif) => (
                  <div
                    key={notif.id}
                    className={`border-l-4 ${getAccentColor(notif.type)} border-b border-arc-border-1 hover:bg-arc-bg-3/50 transition-colors cursor-pointer ${
                      !notif.read ? 'bg-[#00b4d8]/5' : ''
                    }`}
                    onClick={() => markAsRead(notif.id)}
                  >
                    <div className="p-3 flex items-start gap-3">
                      <span className={`flex-shrink-0 mt-0.5 w-7 h-7 rounded-full flex items-center justify-center ${getIconBg(notif.type)}`}>
                        {getIcon(notif.type)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-start justify-between gap-2 mb-0.5">
                          <p className="text-sm font-medium text-arc-text-1">{notif.title}</p>
                          {!notif.read && (
                            <span className="w-2 h-2 bg-[#00b4d8] rounded-full flex-shrink-0 mt-1.5"></span>
                          )}
                        </div>
                        <p className="text-xs text-arc-text-3 mb-2 leading-relaxed">{notif.message}</p>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-arc-text-3">
                            {formatTimestamp(notif.timestamp)}
                          </span>
                          {notif.action && (
                            <a
                              href={notif.action.href}
                              className="text-[10px] font-semibold uppercase tracking-wider text-[#00b4d8] hover:text-[#0096b7]"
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
            <div className="px-4 py-3 border-t border-arc-border-1 text-center">
              <a
                href="/notifications"
                className="text-xs font-semibold text-[#00b4d8] hover:text-[#0096b7]"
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
