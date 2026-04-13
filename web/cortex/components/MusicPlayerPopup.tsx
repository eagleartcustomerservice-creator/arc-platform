'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';

interface NowPlaying {
  state: string;
  name: string | null;
  artist: string | null;
  album: string | null;
  volume: number;
  position?: number;
  duration?: number;
  shuffle?: boolean;
}

interface QueueTrack {
  name: string;
  artist: string | null;
  isCurrent?: boolean;
}

async function musicGet(action = 'now-playing') {
  const res = await fetch(`/api/music?action=${action}`);
  return res.json();
}

async function musicPost(action: string, volume?: number) {
  const res = await fetch('/api/music', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, volume }),
  });
  return res.json();
}

interface MusicPlayerPopupProps {
  onClose: () => void;
  anchorX: number;
  anchorY: number;
}

export function MusicPlayerPopup({ onClose, anchorX, anchorY }: MusicPlayerPopupProps) {
  const [np, setNp] = useState<NowPlaying | null>(null);
  const [vol, setVol] = useState(50);
  const [shuffle, setShuffle] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [queueExpanded, setQueueExpanded] = useState(false);
  const [queue, setQueue] = useState<QueueTrack[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval>>(undefined);

  const fetchNowPlaying = useCallback(async () => {
    try {
      const res = await musicGet();
      if (res.ok && res.data) {
        setNp(res.data);
        setVol(res.data.volume ?? 50);
        if (res.data.shuffle !== undefined) setShuffle(Boolean(res.data.shuffle));
      }
    } catch { /* music app not running */ }
  }, []);

  useEffect(() => {
    fetchNowPlaying();
    // No auto-poll — osascript calls to Music.app can interrupt playback on macOS.
    // State refreshes on open + after every transport action.
    return () => clearInterval(pollRef.current);
  }, [fetchNowPlaying]);

  // Close on outside click — clear the timer in cleanup to prevent handler leaks on re-render
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    const timer = setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handler);
    };
  }, [onClose]);

  const isPlaying = np?.state === 'playing';
  const hasTrack = np?.name != null;

  const togglePlay = async () => { await musicPost('playpause'); setTimeout(fetchNowPlaying, 300); };
  const nextTrack = async () => { await musicPost('next'); setTimeout(fetchNowPlaying, 500); };
  const prevTrack = async () => { await musicPost('previous'); setTimeout(fetchNowPlaying, 500); };

  const toggleShuffle = async () => {
    const next = !shuffle;
    setShuffle(next); // optimistic
    try {
      const res = await musicPost('shuffle');
      if (res.ok && res.data?.shuffle !== undefined) {
        setShuffle(Boolean(res.data.shuffle));
      } else if (!res.ok) {
        setShuffle(!next); // rollback on server error
      }
    } catch {
      setShuffle(!next); // rollback on network error
    }
  };

  const fetchQueue = useCallback(async () => {
    try {
      const data = await musicGet('queue');
      if (data.ok && Array.isArray(data.data?.tracks)) setQueue(data.data.tracks as QueueTrack[]);
    } catch { /* queue unavailable */ }
  }, []);
  const setVolume = async (v: number) => { setVol(v); await musicPost('volume', v); };

  // Position popup above the anchor — pin bottom edge just above button so it grows upward
  const panelW = 280;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  let left = anchorX - panelW / 2;
  if (left < 8) left = 8;
  if (left + panelW > vw - 8) left = vw - panelW - 8;
  // bottom is distance from viewport bottom → popup bottom edge sits 8px above anchor
  const bottom = vh - anchorY + 8;
  // cap height so it can't overflow the top of the screen
  const maxPopupH = anchorY - 16;

  // Progress percentage
  const progress = np?.duration && np?.position ? (np.position / np.duration) * 100 : 0;

  return createPortal(
    <div className="fixed inset-0 z-[70] pointer-events-none">
      <div
        ref={panelRef}
        className="pointer-events-auto absolute"
        style={{ left, bottom, width: panelW, animation: 'fadeZoomIn 200ms ease-out', maxHeight: maxPopupH, display: 'flex', flexDirection: 'column' }}
      >
        <div className="rounded-xl border border-arc-gold-border/25 bg-[rgba(8,8,12,0.95)] shadow-2xl backdrop-blur-xl overflow-hidden flex flex-col" style={{ minHeight: 0 }}>
          {/* Now playing info */}
          <div className="px-4 pt-4 pb-2">
            {hasTrack ? (
              <>
                <p className="text-[13px] font-semibold text-arc-text-1 truncate">{np?.name}</p>
                <p className="text-[11px] text-arc-text-3 truncate">{np?.artist}{np?.album ? ` — ${np.album}` : ''}</p>
              </>
            ) : (
              <p className="text-[12px] text-arc-text-3 text-center">No track playing</p>
            )}
          </div>

          {/* Progress bar */}
          {hasTrack && (
            <div className="px-4 pb-2">
              <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-cyan-400/60 transition-all duration-1000"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Transport controls — shuffle | prev/play/next | queue */}
          <div className="flex items-center justify-between px-5 py-2">
            {/* Shuffle */}
            <button
              onClick={toggleShuffle}
              title={shuffle ? 'Shuffle: On' : 'Shuffle: Off'}
              className="transition-colors"
            >
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="currentColor"
                className={shuffle ? 'text-cyan-400' : 'text-arc-text-3'}
              >
                <path d="M10.59 9.17L5.41 4 4 5.41l5.17 5.17 1.42-1.41zM14.5 4l2.04 2.04L4 18.59 5.41 20 17.96 7.46 20 9.5V4h-5.5zm.33 9.41l-1.41 1.41 3.13 3.13L14.5 20H20v-5.5l-2.04 2.04-3.13-3.13z"/>
              </svg>
            </button>

            {/* Prev / Play-Pause / Next */}
            <div className="flex items-center gap-6">
              <button onClick={prevTrack} className="text-arc-text-3 hover:text-arc-text-1 transition-colors" title="Previous">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>
              </button>
              <button
                onClick={togglePlay}
                className="w-10 h-10 rounded-full border border-arc-gold-border/30 bg-arc-gold-dim/10 flex items-center justify-center text-arc-gold-1 hover:bg-arc-gold-dim/20 transition-all hover:scale-105"
                title={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>
                ) : (
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                )}
              </button>
              <button onClick={nextTrack} className="text-arc-text-3 hover:text-arc-text-1 transition-colors" title="Next">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>
              </button>
            </div>

            {/* Queue toggle */}
            <button
              onClick={() => {
                setShowQueue(s => {
                  if (!s) fetchQueue();
                  return !s;
                });
              }}
              title={showQueue ? 'Hide queue' : 'Show queue'}
              className="transition-colors"
            >
              <svg
                width="14" height="14" viewBox="0 0 24 24" fill="currentColor"
                className={showQueue ? 'text-cyan-400' : 'text-arc-text-3'}
              >
                <path d="M3 13h2v-2H3v2zm0 4h2v-2H3v2zm0-8h2V7H3v2zm4 4h14v-2H7v2zm0 4h14v-2H7v2zM7 7v2h14V7H7z"/>
              </svg>
            </button>
          </div>

          {/* Volume slider */}
          <div className="flex items-center gap-2 px-4 pb-4">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-arc-text-3 shrink-0"><path d="M3 9v6h4l5 5V4L7 9H3z"/></svg>
            <input
              type="range"
              min={0}
              max={100}
              value={vol}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="flex-1 h-1 appearance-none rounded-full bg-white/10 accent-cyan-400 cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-cyan-400"
            />
            <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" className="text-arc-text-3 shrink-0"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
          </div>

          {/* Queue/playlist drawer */}
          {showQueue && (
            <div className={`border-t border-white/10 flex flex-col min-h-0 ${queueExpanded ? 'flex-1' : ''}`}>
              {queue.length === 0 ? (
                <p className="text-[11px] text-arc-text-3 text-center py-3">No queue data</p>
              ) : (
                <>
                  <div className={`overflow-y-auto transition-all duration-200 ${queueExpanded ? 'flex-1 min-h-0' : 'max-h-[130px]'}`}>
                    <ul>
                      {queue.map((track, i) => (
                        <li
                          key={i}
                          className={`flex items-center gap-2 px-4 py-2 text-[11px] border-b border-white/5 last:border-0 ${track.isCurrent ? 'bg-cyan-400/10' : 'hover:bg-white/5'}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${track.isCurrent ? 'bg-cyan-400' : 'bg-white/10'}`} />
                          <span className="truncate text-arc-text-1">{track.name}</span>
                          {track.artist && (
                            <span className="text-arc-text-3 shrink-0 ml-auto text-[10px]">{track.artist}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                  {queue.length > 4 && (
                    <button
                      onClick={() => setQueueExpanded(e => !e)}
                      className="w-full flex items-center justify-center gap-1 py-1.5 text-[10px] text-arc-text-3 hover:text-arc-text-1 border-t border-white/5 transition-colors"
                    >
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" className={`transition-transform duration-200 ${queueExpanded ? 'rotate-180' : ''}`}>
                        <path d="M7 10l5 5 5-5z"/>
                      </svg>
                      {queueExpanded ? 'Show less' : `Show all ${queue.length}`}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
