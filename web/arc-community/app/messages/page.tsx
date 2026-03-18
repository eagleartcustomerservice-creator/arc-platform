'use client';

import { useState } from 'react';
import { AvatarWithPresence } from '../../components/PresenceIndicator';

interface Conversation {
  id: string;
  name: string;
  lastMessage: string;
  timestamp: string;
  unread: number;
  online: boolean;
}

const CONVERSATIONS: Conversation[] = [
  { id: '1', name: 'Sarah Chen', lastMessage: 'Thanks for the critique on my latest series. Your notes on the color palette were incredibly helpful.', timestamp: '2m', unread: 2, online: true },
  { id: '2', name: 'Marcus Webb', lastMessage: 'The authentication report is ready for review. Let me know when you have a moment.', timestamp: '15m', unread: 1, online: true },
  { id: '3', name: 'Gallery Nouveau', lastMessage: "We'd love to feature your work in our spring show. Can we schedule a call this week?", timestamp: '1h', unread: 0, online: false },
  { id: '4', name: 'Elena Vasquez', lastMessage: 'Have you seen the new Chroma update? The color grading tools are incredible.', timestamp: '3h', unread: 0, online: true },
  { id: '5', name: 'James Liu', lastMessage: 'The pigment supplier finally came through. Sending samples your way.', timestamp: '5h', unread: 0, online: false },
  { id: '6', name: 'Ana Petrova', lastMessage: 'Your journal entry on layering technique was brilliant. Mind if I reference it?', timestamp: '1d', unread: 0, online: false },
  { id: '7', name: 'Kwame Asante', lastMessage: 'Looking forward to the critique circle next week. Submitted my piece today.', timestamp: '1d', unread: 0, online: true },
  { id: '8', name: 'Yuki Tanaka', lastMessage: 'The Tokyo show is going to be amazing. Have you booked your flights yet?', timestamp: '2d', unread: 0, online: false },
  { id: '9', name: 'David Park', lastMessage: 'Commission update: client approved the sketch. Moving to final canvas.', timestamp: '3d', unread: 0, online: false },
];

export default function MessagesPage() {
  const [search, setSearch] = useState('');
  const filtered = search
    ? CONVERSATIONS.filter((c) => c.name.toLowerCase().includes(search.toLowerCase()))
    : CONVERSATIONS;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-bold text-arc-text-1">Messages</h1>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">
          New Message
        </button>
      </div>

      <div className="relative">
        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-arc-text-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search conversations..."
          className="w-full pl-9 pr-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
        />
      </div>

      <div className="space-y-1">
        {filtered.map((conv) => (
          <a
            key={conv.id}
            href={`/messages/${conv.id}`}
            className={`flex items-center gap-3 px-3 py-3 rounded-xl transition-colors group ${
              conv.unread > 0
                ? 'bg-arc-bg-1 border border-arc-border-1 hover:border-arc-border-2'
                : 'hover:bg-arc-bg-2'
            }`}
          >
            <AvatarWithPresence name={conv.name} online={conv.online} size="md" />
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between mb-0.5">
                <span className={`text-sm truncate ${conv.unread > 0 ? 'font-semibold text-arc-text-1' : 'text-arc-text-2'} group-hover:text-arc-gold-1 transition-colors`}>
                  {conv.name}
                </span>
                <span className="text-[0.625rem] text-arc-text-3 shrink-0 ml-2">{conv.timestamp}</span>
              </div>
              <p className={`text-xs truncate ${conv.unread > 0 ? 'text-arc-text-2' : 'text-arc-text-3'}`}>
                {conv.lastMessage}
              </p>
            </div>
            {conv.unread > 0 && (
              <span className="w-5 h-5 rounded-full bg-arc-gold-1 text-arc-bg-1 text-[0.5625rem] font-bold flex items-center justify-center shrink-0">
                {conv.unread}
              </span>
            )}
          </a>
        ))}
      </div>
    </div>
  );
}
