'use client';

const LIVE_ROOMS = [
  { id: '1', title: 'Friday Critique Session', host: 'James Liu', coHosts: ['Mira Okafor'], listeners: 47, speakers: 4, type: 'Critique', duration: '45 min', tags: ['critique', 'open mic'], avatars: ['J', 'M', 'S', 'K', 'E'] },
  { id: '2', title: 'Market Talk: Q1 Wrap-Up', host: 'Marcus Webb', coHosts: ['Elena Vasquez'], listeners: 82, speakers: 3, type: 'Panel', duration: '1h 12m', tags: ['market', 'analysis'], avatars: ['M', 'E', 'R', 'D'] },
  { id: '3', title: 'AMA: ARC Trust Protocol', host: 'Dr. Sarah Mitchell', coHosts: [], listeners: 134, speakers: 2, type: 'AMA', duration: '28 min', tags: ['authentication', 'AMA'], avatars: ['S', 'A', 'Y', 'N', 'K', 'M'] },
];

const SCHEDULED = [
  { id: '4', title: 'Color Theory Deep Dive', host: 'James Liu', date: 'Mon, Mar 11 at 7:00 PM', desc: 'Interactive session on complementary color harmonies in practice.', tags: ['color theory', 'technique'] },
  { id: '5', title: 'New Artist Welcome', host: 'ARC Community', date: 'Wed, Mar 13 at 3:00 PM', desc: 'Weekly onboarding session for new ARC community members.', tags: ['onboarding', 'community'] },
  { id: '6', title: 'Collector Roundtable', host: 'Robert Whitfield', date: 'Fri, Mar 15 at 6:00 PM', desc: 'Monthly discussion on collecting strategy and market insights.', tags: ['collecting', 'market'] },
  { id: '7', title: 'Studio Visit: Ana Petrova', host: 'Ana Petrova', date: 'Sat, Mar 16 at 2:00 PM', desc: 'Live studio walkthrough and Q&A about encaustic techniques.', tags: ['studio visit', 'encaustic'] },
];

const RECORDINGS = [
  { id: '8', title: 'Photography Ethics Panel', host: 'Nina Park', date: 'Mar 7', duration: '1h 23m', listeners: 312 },
  { id: '9', title: 'Abstract Expressionism Today', host: 'Kwame Asante', date: 'Mar 5', duration: '52m', listeners: 189 },
  { id: '10', title: 'Art Business Masterclass', host: 'Gallery Nouveau', date: 'Mar 3', duration: '1h 45m', listeners: 467 },
];

const TYPE_COLOR: Record<string, string> = { 'Open Mic': 'border-l-emerald-400', Panel: 'border-l-purple-400', Critique: 'border-l-amber-400', AMA: 'border-l-sky-400' };
const TYPE_BADGE: Record<string, string> = { 'Open Mic': 'text-emerald-400 bg-emerald-500/10', Panel: 'text-purple-400 bg-purple-500/10', Critique: 'text-amber-400 bg-amber-500/10', AMA: 'text-sky-400 bg-sky-500/10' };

export default function RoomsPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-arc-text-1">Live Rooms</h1>
          <p className="text-xs text-arc-text-3 mt-0.5">Drop in, listen, and speak</p>
        </div>
        <button className="px-4 py-1.5 rounded-lg text-sm font-medium bg-arc-gold-1 text-arc-bg-1 hover:bg-arc-gold-2 transition-colors">Create Room</button>
      </div>

      {/* Live Now */}
      <div>
        <div className="flex items-center gap-2 mb-3">
          <span className="w-2 h-2 rounded-full bg-red-400 animate-pulse" />
          <h2 className="text-sm font-semibold text-arc-text-1">Live Now</h2>
        </div>
        <div className="space-y-3">
          {LIVE_ROOMS.map((room) => (
            <a key={room.id} href={`/rooms/${room.id}`} className={`block rounded-xl border border-arc-border-1 bg-arc-bg-1 p-4 border-l-4 ${TYPE_COLOR[room.type]} hover:border-arc-border-2 transition-all group`}>
              <div className="flex items-center gap-2 mb-2">
                <span className={`px-1.5 py-0.5 rounded text-[0.5rem] font-semibold ${TYPE_BADGE[room.type]}`}>{room.type}</span>
                <span className="text-[0.625rem] text-arc-text-3">Live for {room.duration}</span>
              </div>
              <h3 className="text-sm font-semibold text-arc-text-1 group-hover:text-arc-gold-1 transition-colors mb-1">{room.title}</h3>
              <p className="text-xs text-arc-text-3 mb-2">{room.host}{room.coHosts.length > 0 && ` + ${room.coHosts.join(', ')}`}</p>
              <div className="flex items-center justify-between">
                <div className="flex -space-x-1.5">
                  {room.avatars.map((a, i) => (
                    <div key={i} className="w-6 h-6 rounded-full bg-arc-gold-dim border-2 border-arc-bg-1 flex items-center justify-center">
                      <span className="text-[0.5rem] font-semibold text-arc-gold-1">{a}</span>
                    </div>
                  ))}
                  {room.listeners > room.avatars.length && (
                    <div className="w-6 h-6 rounded-full bg-arc-bg-3 border-2 border-arc-bg-1 flex items-center justify-center">
                      <span className="text-[0.4375rem] text-arc-text-3">+{room.listeners - room.avatars.length}</span>
                    </div>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[0.625rem] text-arc-text-3">{room.speakers} speaking &middot; {room.listeners} listening</span>
                  <button className="px-3 py-1 rounded-lg text-[0.6875rem] font-medium bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-colors">Join</button>
                </div>
              </div>
              <div className="flex gap-1.5 mt-2">
                {room.tags.map((t) => <span key={t} className="px-1.5 py-0.5 rounded text-[0.5rem] bg-arc-bg-3 text-arc-text-3">{t}</span>)}
              </div>
            </a>
          ))}
        </div>
      </div>

      {/* Scheduled */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Scheduled</h2>
        <div className="space-y-2">
          {SCHEDULED.map((room) => (
            <div key={room.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 px-4 py-3 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-arc-text-1">{room.title}</p>
                <p className="text-[0.625rem] text-arc-text-3">{room.host} &middot; {room.date}</p>
              </div>
              <button className="px-3 py-1 rounded-lg text-[0.6875rem] font-medium bg-arc-bg-3 text-arc-text-2 hover:bg-arc-bg-2 transition-colors shrink-0 ml-3">Remind Me</button>
            </div>
          ))}
        </div>
      </div>

      {/* Recordings */}
      <div>
        <h2 className="text-sm font-semibold text-arc-text-1 mb-3">Recent Recordings</h2>
        <div className="space-y-2">
          {RECORDINGS.map((rec) => (
            <div key={rec.id} className="rounded-xl border border-arc-border-1 bg-arc-bg-1 px-4 py-3 flex items-center justify-between">
              <div className="min-w-0">
                <p className="text-sm font-medium text-arc-text-1">{rec.title}</p>
                <p className="text-[0.625rem] text-arc-text-3">{rec.host} &middot; {rec.date} &middot; {rec.duration} &middot; {rec.listeners} listeners</p>
              </div>
              <button className="px-3 py-1 rounded-lg text-[0.6875rem] font-medium bg-arc-gold-dim text-arc-gold-1 hover:bg-arc-gold-1 hover:text-arc-bg-1 transition-colors shrink-0 ml-3">Play</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
