'use client';

import { useState } from 'react';
import { AvatarWithPresence } from '../../../components/PresenceIndicator';

interface Message {
  id: string;
  sender: 'me' | 'them';
  text: string;
  timestamp: string;
}

const CONTACT = { name: 'Sarah Chen', online: true };

const MESSAGES: Message[] = [
  { id: '1', sender: 'them', text: "Hey! I just finished reviewing your latest series. The evolution from the earlier sketches is really striking.", timestamp: '10:14 AM' },
  { id: '2', sender: 'me', text: "Thanks so much! I spent a lot more time on the color studies this round. Felt like the palette needed more intention.", timestamp: '10:16 AM' },
  { id: '3', sender: 'them', text: "It shows. The warm-to-cool transition in piece #3 is masterful. Have you considered submitting it for the community critique circle?", timestamp: '10:18 AM' },
  { id: '4', sender: 'me', text: "I was actually thinking about that. A bit nervous though — it's the most personal work I've done.", timestamp: '10:20 AM' },
  { id: '5', sender: 'them', text: "That's exactly why you should. The vulnerability is what makes it powerful. The critique circle is very supportive.", timestamp: '10:22 AM' },
  { id: '6', sender: 'them', text: "Also, have you seen the new provenance workshop on ARC Academy? Might be useful for the authentication side of things.", timestamp: '10:23 AM' },
  { id: '7', sender: 'me', text: "Oh I haven't! I'll check that out. Thanks for the heads up. And yeah, maybe I'll submit piece #3. Your encouragement means a lot.", timestamp: '10:25 AM' },
  { id: '8', sender: 'them', text: "Thanks for the critique on my latest series. Your notes on the color palette were incredibly helpful.", timestamp: '10:28 AM' },
];

export default function ConversationPage() {
  const [input, setInput] = useState('');

  return (
    <div className="flex flex-col h-[calc(100vh-7rem)]">
      {/* Header */}
      <div className="flex items-center gap-3 pb-3 border-b border-arc-border-1 mb-3">
        <a href="/messages" className="p-1 rounded-lg text-arc-text-3 hover:text-arc-text-1 hover:bg-arc-bg-2 transition-colors">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18" />
          </svg>
        </a>
        <AvatarWithPresence name={CONTACT.name} online={CONTACT.online} size="sm" />
        <div>
          <p className="text-sm font-semibold text-arc-text-1">{CONTACT.name}</p>
          <p className="text-[0.625rem] text-emerald-400">Online</p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-3 pb-3">
        {MESSAGES.map((msg) => (
          <div
            key={msg.id}
            className={`flex ${msg.sender === 'me' ? 'justify-end' : 'justify-start'}`}
          >
            <div className={`max-w-[75%] px-3.5 py-2.5 rounded-2xl ${
              msg.sender === 'me'
                ? 'bg-arc-gold-dim text-arc-text-1 rounded-br-md'
                : 'bg-arc-bg-2 text-arc-text-2 rounded-bl-md'
            }`}>
              <p className="text-sm leading-relaxed">{msg.text}</p>
              <p className={`text-[0.5625rem] mt-1 ${msg.sender === 'me' ? 'text-arc-gold-1/60' : 'text-arc-text-3'}`}>
                {msg.timestamp}
              </p>
            </div>
          </div>
        ))}
        {/* Typing indicator */}
        <div className="flex justify-start">
          <div className="bg-arc-bg-2 rounded-2xl rounded-bl-md px-4 py-3">
            <div className="flex gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-arc-text-3 animate-bounce" style={{ animationDelay: '0ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-arc-text-3 animate-bounce" style={{ animationDelay: '150ms' }} />
              <span className="w-1.5 h-1.5 rounded-full bg-arc-text-3 animate-bounce" style={{ animationDelay: '300ms' }} />
            </div>
          </div>
        </div>
      </div>

      {/* Compose */}
      <div className="pt-3 border-t border-arc-border-1">
        <div className="flex gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 px-4 py-2.5 rounded-xl bg-arc-bg-2 border border-arc-border-1 text-sm text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
          />
          <button className="px-4 py-2.5 rounded-xl bg-arc-gold-1 text-arc-bg-1 text-sm font-medium hover:bg-arc-gold-2 transition-colors shrink-0">
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
