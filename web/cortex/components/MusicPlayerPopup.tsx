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
}

async function musicGet() {
  const res = await fetch('/api/music?action=now-playing');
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
  const panelRef = useRef<HTMLDivElement>(null);
  const pollRef = useRef<ReturnType<typeof setInterval>>();

  const fetchNowPlaying = useCallback(async () => {
    try {
      const res = await musicGet();
      if (res.ok && res.data) {
        setNp(res.data);
        setVol(res.data.volume ?? 50);
      }
    } catch { /* music app not running */ }
  }, []);

  useEffect(() => {
    fetchNowPlaying();
    pollRef.current = setInterval(fetchNowPlaying, 10000);
    return () => clearInterval(pollRef.current);
  }, [fetchNowPlaying]);

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) onClose();
    };
    setTimeout(() => document.addEventListener('mousedown', handler), 50);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  const isPlaying = np?.state === 'playing';
  const hasTrack = np?.name != null;

  const togglePlay = async () => { await musicPost('playpause'); setTimeout(fetchNowPlaying, 300); };
  const nextTrack = async () => { await musicPost('next'); setTimeout(fetchNowPlaying, 500); };
  const prevTrack = async () => { await musicPost('previous'); setTimeout(fetchNowPlaying, 500); };
  const setVolume = async (v: number) => { setVol(v); await musicPost('volume', v); };

  // Position popup above the anchor
  const panelW = 280;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  let left = anchorX - panelW / 2;
  let top = anchorY - 200;
  if (left < 8) left = 8;
  if (left + panelW > vw - 8) left = vw - panelW - 8;
  if (top < 8) top = anchorY + 30;

  // Progress percentage
  const progress = np?.duration && np?.position ? (np.position / np.duration) * 100 : 0;

  return createPortal(
    <div className="fixed inset-0 z-[70] pointer-events-none">
      <div
        ref={panelRef}
        className="pointer-events-auto absolute"
        style={{ left, top, width: panelW, animation: 'fadeZoomIn 200ms ease-out' }}
      >
        <style>{`
          @keyframes fadeZoomIn { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
        `}</style>
        <div className="rounded-xl border border-arc-gold-border/25 bg-[rgba(8,8,12,0.95)] shadow-2xl overflow-hidden backdrop-blur-xl">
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

          {/* Transport controls */}
          <div className="flex items-center justify-center gap-6 py-3">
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
        </div>
      </div>
    </div>,
    document.body,
  );
}
