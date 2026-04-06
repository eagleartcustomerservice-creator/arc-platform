'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@arc/shared/hooks/useAuth';
import { useEventStream } from '@arc/shared/hooks/useEventStream';
import { useDaylightMode } from '@arc/shared/hooks/useDaylightMode';

const PUBLIC_ROUTES: string[] = ['/login'];

function isPublicRoute(pathname: string): boolean {
  return PUBLIC_ROUTES.some((r) => pathname === r || pathname.startsWith(r + '/'));
}

export function CortexAIShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, isAuthenticated, isLoading, actor } = useAuth();
  const { connected } = useEventStream({ autoConnect: true });

  const { daylight, toggle: toggleDaylight } = useDaylightMode();

  const [time, setTime] = useState('');
  useEffect(() => {
    const tick = () => {
      const d = new Date();
      const h = d.getHours() % 12 || 12;
      const m = String(d.getMinutes()).padStart(2, '0');
      const s = String(d.getSeconds()).padStart(2, '0');
      const ampm = d.getHours() >= 12 ? 'PM' : 'AM';
      const month = d.toLocaleString('en-US', { month: 'long' });
      const day = d.getDate();
      const year = d.getFullYear();
      setTime(`${month} ${day}, ${year}  ${h}:${m}:${s} ${ampm}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Calendar popup
  const [showCal, setShowCal] = useState(false);
  const [calDate, setCalDate] = useState(() => ({ year: new Date().getFullYear(), month: new Date().getMonth() }));
  const calRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!showCal) return;
    const handler = (e: MouseEvent) => {
      if (calRef.current && !calRef.current.contains(e.target as Node)) setShowCal(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [showCal]);
  const CAL_MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const calToday = new Date();
  const calFirstDow = new Date(calDate.year, calDate.month, 1).getDay();
  const calDaysInMonth = new Date(calDate.year, calDate.month + 1, 0).getDate();
  const calCells = [...Array(calFirstDow).fill(null), ...Array.from({ length: calDaysInMonth }, (_, i) => i + 1)];
  const calPrev = () => setCalDate(d => d.month === 0 ? { year: d.year - 1, month: 11 } : { year: d.year, month: d.month - 1 });
  const calNext = () => setCalDate(d => d.month === 11 ? { year: d.year + 1, month: 0 } : { year: d.year, month: d.month + 1 });

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !isPublicRoute(pathname)) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, pathname, router]);

  const handleSignOut = async () => {
    await logout();
    router.push('/login');
  };

  if (isPublicRoute(pathname)) {
    return <>{children}</>;
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      {/* ── Thin topbar ──────────────────────────────── */}
      <header className="sticky top-0 z-[30] flex h-12 shrink-0 items-center border-b border-arc-border-1/50 bg-[#0E0F14]/60 backdrop-blur-xl px-4">
        <div className="flex-1 flex items-center gap-2.5">
          <span className="text-lg font-bold tracking-tight text-arc-gold-1 font-display">ARC CORTEX</span>
          <span className="inline-flex items-center rounded-[var(--arc-radius-pill)] border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
            CONSTELLATION
          </span>
        </div>

        <div className="flex items-center justify-center gap-3 relative">
          <button
            onClick={toggleDaylight}
            title={daylight ? 'Night mode' : 'Daylight mode'}
            className="text-arc-text-3 hover:text-arc-gold-1 transition-colors"
          >
            {daylight ? (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
              </svg>
            ) : (
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="12" cy="12" r="5" fill="currentColor" stroke="none"/>
                <line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>
                <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
                <line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>
                <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
              </svg>
            )}
          </button>
          <button
            onClick={() => setShowCal(s => !s)}
            className="font-mono text-[13px] tracking-widest text-arc-text-1 tabular-nums hover:text-white transition-colors"
          >
            {time}
          </button>

          {showCal && (
            <div
              ref={calRef}
              className="absolute top-full mt-2 z-50 rounded-xl border border-arc-gold-border/25 bg-[rgba(8,8,12,0.97)] shadow-2xl backdrop-blur-xl p-3 w-[224px]"
            >
              {/* Month navigation */}
              <div className="flex items-center justify-between mb-2 px-1">
                <button onClick={calPrev} className="text-arc-text-3 hover:text-arc-text-1 text-base leading-none transition-colors px-1">‹</button>
                <span className="text-[11px] font-semibold text-arc-text-1 tracking-wide">
                  {CAL_MONTHS[calDate.month]} {calDate.year}
                </span>
                <button onClick={calNext} className="text-arc-text-3 hover:text-arc-text-1 text-base leading-none transition-colors px-1">›</button>
              </div>

              {/* Day-of-week headers */}
              <div className="grid grid-cols-7 mb-1">
                {['Su','Mo','Tu','We','Th','Fr','Sa'].map(d => (
                  <div key={d} className="text-center text-[9px] text-arc-text-3 font-medium py-0.5">{d}</div>
                ))}
              </div>

              {/* Day cells */}
              <div className="grid grid-cols-7 gap-y-0.5">
                {calCells.map((day, i) => {
                  const isToday = day !== null
                    && day === calToday.getDate()
                    && calDate.month === calToday.getMonth()
                    && calDate.year === calToday.getFullYear();
                  return (
                    <div
                      key={i}
                      className={`text-center text-[10px] py-1 rounded select-none ${
                        day === null ? '' :
                        isToday
                          ? 'bg-cyan-400/20 text-cyan-400 font-semibold'
                          : 'text-arc-text-2'
                      }`}
                    >
                      {day ?? ''}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex-1 flex items-center justify-end gap-3">
          {/* Status dot + identity — grouped */}
          <div className="flex items-center gap-1.5">
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${connected ? 'bg-emerald-400' : 'bg-arc-text-3'}`}
              title={connected ? 'Connected' : 'Disconnected'}
            />
            <span className="text-xs text-arc-text-2">
              {actor?.full_name || actor?.actor_person_id || '—'}
            </span>
          </div>

          <span className="h-3 w-px bg-arc-border-2" aria-hidden="true" />

          <button
            onClick={handleSignOut}
            className="text-xs text-arc-text-2 hover:text-arc-text-1 transition-colors"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* ── Main content (no padding — chat fills viewport) ── */}
      <main id="main-content" className="flex-1 min-h-0">
        {children}
      </main>
    </div>
  );
}
