'use client';

import { useState } from 'react';

type NotifType = 'reply' | 'mention' | 'reaction' | 'follow' | 'challenge' | 'governance' | 'room' | 'commission' | 'critique';

interface Notification {
  id: string;
  type: NotifType;
  actor: string;
  content: string;
  target?: string;
  targetHref?: string;
  timestamp: string;
  read: boolean;
}

const NOTIFICATIONS: Notification[] = [
  { id: '1', type: 'reply', actor: 'Sarah Chen', content: 'replied to your thread', target: 'Authentication best practices for emerging artists', targetHref: '/thread/1', timestamp: '2m ago', read: false },
  { id: '2', type: 'reaction', actor: 'Marcus Webb', content: 'reacted with Masterwork to your journal entry', target: 'Week 3: Large-scale canvas preparation', targetHref: '/journal/1', timestamp: '15m ago', read: false },
  { id: '3', type: 'mention', actor: 'Elena Vasquez', content: 'mentioned you in', target: 'Market Discussion: Q1 2026 trends', targetHref: '/thread/2', timestamp: '1h ago', read: false },
  { id: '4', type: 'follow', actor: 'Yuki Tanaka', content: 'started following you', timestamp: '2h ago', read: true },
  { id: '5', type: 'critique', actor: 'Ana Petrova', content: 'submitted a review on your work', target: 'Chromatic Study No. 7', targetHref: '/critiques/1', timestamp: '3h ago', read: true },
  { id: '6', type: 'governance', actor: 'ARC DAO', content: 'New proposal open for voting:', target: 'ARC-47: Featured Artist of the Month', targetHref: '/governance', timestamp: '5h ago', read: true },
  { id: '7', type: 'room', actor: 'James Liu', content: 'started a Live Room:', target: 'Friday Critique Session', targetHref: '/rooms/1', timestamp: '6h ago', read: true },
  { id: '8', type: 'commission', actor: 'Gallery Nouveau', content: 'responded to your commission proposal', target: 'Large abstract for lobby installation', targetHref: '/commissions', timestamp: '1d ago', read: true },
  { id: '9', type: 'reaction', actor: 'Kwame Asante', content: 'reacted with Inspiring to your post', target: 'The problem with ultramarine', targetHref: '/thread/3', timestamp: '1d ago', read: true },
  { id: '10', type: 'challenge', actor: 'ARC Challenges', content: 'New challenge starting:', target: 'Natural Light Only', targetHref: '/challenges', timestamp: '2d ago', read: true },
  { id: '11', type: 'follow', actor: 'Mira Okafor', content: 'started following you', timestamp: '2d ago', read: true },
  { id: '12', type: 'reply', actor: 'David Park', content: 'replied to your comment in', target: 'Collecting 101: What I wish I knew', targetHref: '/thread/4', timestamp: '3d ago', read: true },
];

const TYPE_ICONS: Record<NotifType, { path: string; color: string }> = {
  reply: { path: 'M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.764 9.764 0 01-2.555-.337A5.972 5.972 0 015.41 20.97a5.969 5.969 0 01-.474-.065 4.48 4.48 0 00.978-2.025c.09-.457-.133-.901-.467-1.226C3.93 16.178 3 14.189 3 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z', color: 'text-sky-400' },
  mention: { path: 'M16.5 12a4.5 4.5 0 11-9 0 4.5 4.5 0 019 0zm0 0c0 1.657 1.007 3 2.25 3S21 13.657 21 12a9 9 0 10-2.636 6.364M16.5 12V8.25', color: 'text-purple-400' },
  reaction: { path: 'M11.48 3.499a.562.562 0 011.04 0l2.125 5.111a.563.563 0 00.475.345l5.518.442c.499.04.701.663.321.988l-4.204 3.602a.563.563 0 00-.182.557l1.285 5.385a.562.562 0 01-.84.61l-4.725-2.885a.563.563 0 00-.586 0L6.982 20.54a.562.562 0 01-.84-.61l1.285-5.386a.562.562 0 00-.182-.557l-4.204-3.602a.563.563 0 01.321-.988l5.518-.442a.563.563 0 00.475-.345L11.48 3.5z', color: 'text-arc-gold-1' },
  follow: { path: 'M19 7.5v3m0 0v3m0-3h3m-3 0h-3m-2.25-4.125a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zM4 19.235v-.11a6.375 6.375 0 0112.75 0v.109A12.318 12.318 0 0110.374 21c-2.331 0-4.512-.645-6.374-1.766z', color: 'text-emerald-400' },
  challenge: { path: 'M3 3v1.5M3 21v-6m0 0l2.77-.693a9 9 0 016.208.682l.108.054a9 9 0 006.086.71l3.114-.732a48.524 48.524 0 01-.005-10.499l-3.11.732a9 9 0 01-6.085-.711l-.108-.054a9 9 0 00-6.208-.682L3 4.5M3 15V4.5', color: 'text-amber-400' },
  governance: { path: 'M12 21v-8.25M15.75 21v-8.25M8.25 21v-8.25M3 9l9-6 9 6m-1.5 12V10.332A48.36 48.36 0 0012 9.75c-2.551 0-5.056.2-7.5.582V21M3 21h18M12 6.75h.008v.008H12V6.75z', color: 'text-sky-400' },
  room: { path: 'M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z', color: 'text-rose-400' },
  commission: { path: 'M20.25 14.15v4.25c0 1.094-.787 2.036-1.872 2.18-2.087.277-4.216.42-6.378.42s-4.291-.143-6.378-.42c-1.085-.144-1.872-1.086-1.872-2.18v-4.25m16.5 0a2.18 2.18 0 00.75-1.661V8.706c0-1.081-.768-2.015-1.837-2.175a48.114 48.114 0 00-3.413-.387m4.5 8.006c-.194.165-.42.295-.673.38A23.978 23.978 0 0112 15.75c-2.648 0-5.195-.429-7.577-1.22a2.016 2.016 0 01-.673-.38m0 0A2.18 2.18 0 013 12.489V8.706c0-1.081.768-2.015 1.837-2.175a48.111 48.111 0 013.413-.387m7.5 0V5.25A2.25 2.25 0 0013.5 3h-3a2.25 2.25 0 00-2.25 2.25v.894m7.5 0a48.667 48.667 0 00-7.5 0M12 12.75h.008v.008H12v-.008z', color: 'text-arc-gold-1' },
  critique: { path: 'M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z', color: 'text-purple-400' },
};

export default function NotificationsPage() {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [notifications, setNotifications] = useState(NOTIFICATIONS);

  const filtered = filter === 'unread' ? notifications.filter((n) => !n.read) : notifications;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h1 className="text-lg font-bold text-arc-text-1">Notifications</h1>
          {unreadCount > 0 && (
            <span className="px-2 py-0.5 rounded-full text-[0.625rem] font-semibold bg-arc-gold-dim text-arc-gold-1">
              {unreadCount} new
            </span>
          )}
        </div>
        {unreadCount > 0 && (
          <button
            onClick={markAllRead}
            className="text-xs text-arc-gold-1 hover:underline"
          >
            Mark all read
          </button>
        )}
      </div>

      <div className="flex gap-1">
        {(['all', 'unread'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors capitalize ${
              filter === f
                ? 'bg-arc-gold-dim text-arc-gold-1'
                : 'text-arc-text-3 hover:bg-arc-bg-2 hover:text-arc-text-1'
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16">
          <div className="w-14 h-14 mx-auto mb-4 rounded-full bg-arc-bg-2 flex items-center justify-center">
            <svg className="w-7 h-7 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
            </svg>
          </div>
          <h3 className="text-sm font-semibold text-arc-text-1 mb-1">All caught up</h3>
          <p className="text-xs text-arc-text-3">No unread notifications.</p>
        </div>
      ) : (
        <div className="space-y-1">
          {filtered.map((notif) => {
            const icon = TYPE_ICONS[notif.type];
            return (
              <a
                key={notif.id}
                href={notif.targetHref ?? '#'}
                className={`flex items-start gap-3 px-3 py-3 rounded-xl transition-colors group ${
                  notif.read
                    ? 'hover:bg-arc-bg-2'
                    : 'bg-arc-bg-1 border border-arc-border-1 hover:border-arc-border-2'
                }`}
              >
                <div className="w-8 h-8 rounded-full bg-arc-bg-2 flex items-center justify-center shrink-0 mt-0.5">
                  <svg className={`w-4 h-4 ${icon.color}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d={icon.path} />
                  </svg>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-arc-text-2 leading-snug">
                    <span className="font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors">{notif.actor}</span>
                    {' '}{notif.content}
                    {notif.target && (
                      <> <span className="font-medium text-arc-text-1">{notif.target}</span></>
                    )}
                  </p>
                  <p className="text-[0.625rem] text-arc-text-3 mt-0.5">{notif.timestamp}</p>
                </div>
                {!notif.read && (
                  <span className="w-2 h-2 rounded-full bg-arc-gold-1 shrink-0 mt-2" />
                )}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
