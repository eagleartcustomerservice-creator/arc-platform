'use client';

import { useState } from 'react';

const ROOM = {
  id: '1',
  title: 'Friday Critique Session',
  type: 'Critique',
  host: 'James Liu',
  duration: '45 min',
  listeners: 47,
  description: 'Weekly open mic critique session. Bring your work-in-progress for live feedback from the community. All mediums welcome.',
};

const SPEAKERS = [
  { id: '1', name: 'James Liu', role: 'Host', speaking: true },
  { id: '2', name: 'Mira Okafor', role: 'Co-host', speaking: false },
  { id: '3', name: 'Kwame Asante', role: 'Speaker', speaking: true },
  { id: '4', name: 'Elena Vasquez', role: 'Speaker', speaking: false },
];

const LISTENERS = [
  { id: '5', name: 'Ana Petrova' },
  { id: '6', name: 'David Park' },
  { id: '7', name: 'Nina Park' },
  { id: '8', name: 'Marcus Webb' },
  { id: '9', name: 'Sarah Chen' },
  { id: '10', name: 'Marco Silva' },
  { id: '11', name: 'Yuki Tanaka' },
  { id: '12', name: 'Robert Whitfield' },
  { id: '13', name: 'Alex Reyes' },
  { id: '14', name: 'Dr. Sarah Mitchell' },
  { id: '15', name: 'Gallery Nouveau' },
  { id: '16', name: 'Liam Chen' },
];

const CHAT = [
  { id: '1', author: 'Nina Park', text: 'The warm tones in Kwame\'s new piece are stunning', time: '2m ago' },
  { id: '2', author: 'David Park', text: 'Agreed — the cadmium/cerulean tension is masterful', time: '1m ago' },
  { id: '3', author: 'Sarah Chen', text: 'Would love to hear more about the underpainting technique', time: '45s ago' },
  { id: '4', author: 'Marco Silva', text: 'James, could you ask about the varnishing process?', time: '30s ago' },
  { id: '5', author: 'Yuki Tanaka', text: 'This session is incredible. Every week gets better.', time: '15s ago' },
];

const TYPE_BADGE: Record<string, string> = { 'Open Mic': 'text-emerald-400 bg-emerald-500/10', Panel: 'text-purple-400 bg-purple-500/10', Critique: 'text-amber-400 bg-amber-500/10', AMA: 'text-sky-400 bg-sky-500/10' };

export default function RoomDetailPage() {
  const [message, setMessage] = useState('');
  const [handRaised, setHandRaised] = useState(false);

  return (
    <div className="flex flex-col h-[calc(100vh-7rem)]">
      {/* Header */}
      <div className="pb-3 border-b border-arc-border-1 mb-3">
        <div className="flex items-center justify-between mb-2">
          <a href="/rooms" className="p-1 rounded-lg text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-2 transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" /></svg>
          </a>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
            <span className="text-[0.625rem] text-arc-text-3">Live for {ROOM.duration}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 mb-1">
          <span className={`px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${TYPE_BADGE[ROOM.type]}`}>{ROOM.type}</span>
          <h1 className="text-base font-bold text-arc-text-1">{ROOM.title}</h1>
        </div>
        <p className="text-xs text-arc-text-3">{ROOM.description}</p>
      </div>

      {/* Main content */}
      <div className="flex-1 overflow-y-auto space-y-4">
        {/* Speakers */}
        <div>
          <h2 className="text-[0.6875rem] font-semibold text-arc-text-1 mb-2">Speakers</h2>
          <div className="grid grid-cols-4 gap-3">
            {SPEAKERS.map((s) => (
              <div key={s.id} className="text-center">
                <div className={`relative w-14 h-14 mx-auto mb-1.5 rounded-full flex items-center justify-center ${s.speaking ? 'ring-2 ring-arc-gold-1 ring-offset-2 ring-offset-arc-black' : ''}`}>
                  <div className="w-full h-full rounded-full bg-arc-gold-dim flex items-center justify-center">
                    <span className="text-lg font-semibold text-arc-gold-1">{s.name.charAt(0)}</span>
                  </div>
                  {s.speaking && (
                    <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 flex gap-0.5">
                      {[1,2,3].map((i) => <span key={i} className="w-1 h-2 rounded-full bg-arc-gold-1 animate-pulse" style={{ animationDelay: `${i * 100}ms`, height: `${4 + Math.random() * 6}px` }} />)}
                    </div>
                  )}
                </div>
                <p className="text-[0.6875rem] font-medium text-arc-text-1 truncate">{s.name}</p>
                <p className="text-[0.5rem] text-arc-text-3">{s.role}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Listeners */}
        <div>
          <h2 className="text-[0.6875rem] font-semibold text-arc-text-1 mb-2">Listeners ({ROOM.listeners})</h2>
          <div className="flex flex-wrap gap-2">
            {LISTENERS.map((l) => (
              <div key={l.id} className="w-9 h-9 rounded-full bg-arc-bg-2 border border-arc-border-1 flex items-center justify-center" title={l.name}>
                <span className="text-[0.5625rem] font-medium text-arc-text-3">{l.name.charAt(0)}</span>
              </div>
            ))}
            {ROOM.listeners > LISTENERS.length && (
              <div className="w-9 h-9 rounded-full bg-arc-bg-3 border border-arc-border-1 flex items-center justify-center">
                <span className="text-[0.5rem] text-arc-text-3">+{ROOM.listeners - LISTENERS.length}</span>
              </div>
            )}
          </div>
        </div>

        {/* Live Chat */}
        <div className="rounded-xl border border-arc-border-1 bg-arc-bg-1 p-3">
          <h2 className="text-[0.6875rem] font-semibold text-arc-text-1 mb-2">Live Chat</h2>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {CHAT.map((msg) => (
              <div key={msg.id} className="flex gap-2">
                <div className="w-5 h-5 rounded-full bg-arc-bg-2 flex items-center justify-center shrink-0">
                  <span className="text-[0.4375rem] font-medium text-arc-text-3">{msg.author.charAt(0)}</span>
                </div>
                <div>
                  <span className="text-[0.5625rem] font-medium text-arc-text-1">{msg.author} </span>
                  <span className="text-[0.5625rem] text-arc-text-2">{msg.text}</span>
                  <span className="text-[0.5rem] text-arc-text-3 ml-1">{msg.time}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom controls */}
      <div className="pt-3 border-t border-arc-border-1">
        <div className="flex gap-2 mb-3">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Send a message..."
            className="flex-1 px-3 py-2 rounded-lg bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
          <button className="px-3 py-2 rounded-lg bg-arc-gold-1 text-arc-bg-1 text-sm font-medium hover:bg-arc-gold-2 transition-colors shrink-0">Send</button>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex gap-2">
            <button
              onClick={() => setHandRaised(!handRaised)}
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${handRaised ? 'bg-arc-gold-dim text-arc-gold-1' : 'bg-arc-bg-2 text-arc-text-2 hover:bg-arc-bg-3'}`}
            >
              {handRaised ? 'Hand Raised' : 'Raise Hand'}
            </button>
            <button className="px-3 py-2 rounded-lg bg-arc-bg-2 text-arc-text-2 text-sm font-medium hover:bg-arc-bg-3 transition-colors">
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 18.75a6 6 0 006-6v-1.5m-6 7.5a6 6 0 01-6-6v-1.5m6 7.5v3.75m-3.75 0h7.5M12 15.75a3 3 0 01-3-3V4.5a3 3 0 116 0v8.25a3 3 0 01-3 3z" /></svg>
            </button>
          </div>
          <button className="px-4 py-2 rounded-lg bg-red-500/10 text-red-400 text-sm font-medium hover:bg-red-500/20 transition-colors">Leave Room</button>
        </div>
      </div>
    </div>
  );
}
