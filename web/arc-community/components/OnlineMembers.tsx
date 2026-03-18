'use client';

import { AvatarWithPresence } from './PresenceIndicator';

const ONLINE_MEMBERS = [
  { id: '1', name: 'Sarah Chen', status: 'Browsing Pulse Feed' },
  { id: '2', name: 'Marcus Webb', status: 'In Live Room: Friday Critique' },
  { id: '3', name: 'Elena Vasquez', status: 'Writing journal entry' },
  { id: '4', name: 'James Liu', status: 'Reviewing commissions' },
  { id: '5', name: 'Ana Petrova', status: 'Online' },
  { id: '6', name: 'Kwame Asante', status: 'Online' },
  { id: '7', name: 'Yuki Tanaka', status: 'Viewing collections' },
];

export function OnlineMembers() {
  return (
    <div>
      <div className="flex items-center gap-2 mb-3">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <p className="text-[0.625rem] font-semibold uppercase tracking-[0.12em] text-arc-text-3">
          Online Now
        </p>
        <span className="text-[0.625rem] text-arc-text-3 tabular-nums">{ONLINE_MEMBERS.length}</span>
      </div>
      <div className="space-y-2">
        {ONLINE_MEMBERS.slice(0, 5).map((member) => (
          <a
            key={member.id}
            href={`/profile/${member.id}`}
            className="flex items-center gap-2.5 group"
          >
            <AvatarWithPresence name={member.name} online size="sm" />
            <div className="min-w-0">
              <p className="text-[0.75rem] text-arc-text-2 group-hover:text-arc-text-1 transition-colors truncate">
                {member.name}
              </p>
              <p className="text-[0.5625rem] text-arc-text-3 truncate">{member.status}</p>
            </div>
          </a>
        ))}
        {ONLINE_MEMBERS.length > 5 && (
          <p className="text-[0.625rem] text-arc-text-3 pl-9">
            +{ONLINE_MEMBERS.length - 5} more online
          </p>
        )}
      </div>
    </div>
  );
}
