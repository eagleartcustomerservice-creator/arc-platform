'use client';

/**
 * Live Cursors
 *
 * Real-time cursor tracking showing where other users are pointing
 */

import { useState, useEffect } from 'react';

interface Cursor {
  userId: string;
  userName: string;
  color: string;
  x: number;
  y: number;
  lastUpdate: number;
}

export function LiveCursors() {
  const [cursors, setCursors] = useState<Map<string, Cursor>>(new Map());

  useEffect(() => {
    // TODO: Replace with actual WebSocket cursor tracking

    // Simulate other users' cursors moving
    const interval = setInterval(() => {
      const mockCursors = new Map<string, Cursor>();

      // Only show cursors if there are simulated active users
      if (Math.random() > 0.3) {
        mockCursors.set('user-1', {
          userId: 'user-1',
          userName: 'Sarah Chen',
          color: '#3b82f6',
          x: Math.random() * window.innerWidth,
          y: Math.random() * window.innerHeight,
          lastUpdate: Date.now(),
        });
      }

      if (Math.random() > 0.5) {
        mockCursors.set('user-2', {
          userId: 'user-2',
          userName: 'Mike Johnson',
          color: '#10b981',
          x: Math.random() * window.innerWidth,
          y: Math.random() * window.innerHeight,
          lastUpdate: Date.now(),
        });
      }

      setCursors(mockCursors);
    }, 2000);

    // Clean up stale cursors (no update in 5 seconds)
    const cleanupInterval = setInterval(() => {
      const now = Date.now();
      setCursors(prev => {
        const updated = new Map(prev);
        for (const [userId, cursor] of updated) {
          if (now - cursor.lastUpdate > 5000) {
            updated.delete(userId);
          }
        }
        return updated;
      });
    }, 1000);

    return () => {
      clearInterval(interval);
      clearInterval(cleanupInterval);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-50">
      {Array.from(cursors.values()).map((cursor) => (
        <div
          key={cursor.userId}
          className="absolute transition-all duration-200 ease-out"
          style={{
            left: cursor.x,
            top: cursor.y,
            transform: 'translate(-2px, -2px)',
          }}
        >
          {/* Cursor Icon */}
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            style={{ filter: 'drop-shadow(0 2px 4px rgba(0,0,0,0.3))' }}
          >
            <path
              d="M5.65376 12.3673L11.6769 5.89209C12.1103 5.40884 12.8997 5.69663 12.9564 6.32213L13.8347 16.3973C13.8914 17.0228 13.1523 17.4543 12.6184 17.1037L9.33625 14.9417L6.93011 19.2193C6.70936 19.6164 6.20089 19.7675 5.80388 19.5467L4.34872 18.7417C3.95171 18.5209 3.80062 18.0124 4.02138 17.6154L6.42752 13.3378L3.14549 11.1758C2.61157 10.8252 2.61157 10.0482 3.14549 9.69755L5.65376 12.3673Z"
              fill={cursor.color}
              stroke="white"
              strokeWidth="1.5"
            />
          </svg>

          {/* Name Label */}
          <div
            className="absolute left-6 top-0 px-2 py-1 rounded text-xs font-medium text-white whitespace-nowrap pointer-events-auto"
            style={{
              backgroundColor: cursor.color,
              boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
            }}
          >
            {cursor.userName}
          </div>
        </div>
      ))}
    </div>
  );
}
