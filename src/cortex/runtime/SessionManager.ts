// SessionManager.ts
// Multi-turn conversation session tracking for Cortex.
// Maintains conversation history and context per session.
// Sessions expire after inactivity to prevent unbounded memory growth.

import { randomUUID } from 'node:crypto';

// ── Types ──

export interface ConversationTurn {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface CortexSession {
  session_id: string;
  person_id: string | null;
  history: ConversationTurn[];
  created_at: string;
  last_active: string;
  metadata: Record<string, unknown>;
}

export interface SessionManagerConfig {
  maxHistoryPerSession?: number;
  sessionTtlMs?: number;
  cleanupIntervalMs?: number;
}

// ── SessionManager ──

export class SessionManager {
  private readonly sessions = new Map<string, CortexSession>();
  private readonly maxHistory: number;
  private readonly sessionTtlMs: number;
  private cleanupTimer: ReturnType<typeof setInterval> | null = null;

  constructor(config?: SessionManagerConfig) {
    this.maxHistory = config?.maxHistoryPerSession ?? 50;
    this.sessionTtlMs = config?.sessionTtlMs ?? 30 * 60 * 1000; // 30 min default
    const cleanupInterval = config?.cleanupIntervalMs ?? 5 * 60 * 1000; // 5 min

    this.cleanupTimer = setInterval(() => this.expireStale(), cleanupInterval);
    if (this.cleanupTimer.unref) this.cleanupTimer.unref();
  }

  /**
   * Create a new conversation session.
   */
  create(personId?: string): CortexSession {
    const now = new Date().toISOString();
    const session: CortexSession = {
      session_id: randomUUID(),
      person_id: personId ?? null,
      history: [],
      created_at: now,
      last_active: now,
      metadata: {},
    };
    this.sessions.set(session.session_id, session);
    return session;
  }

  /**
   * Get an existing session, or create one if it doesn't exist.
   */
  getOrCreate(sessionId?: string, personId?: string): CortexSession {
    if (sessionId) {
      const existing = this.sessions.get(sessionId);
      if (existing) {
        existing.last_active = new Date().toISOString();
        return existing;
      }
    }
    return this.create(personId);
  }

  /**
   * Get a session by ID. Returns null if expired or not found.
   */
  get(sessionId: string): CortexSession | null {
    return this.sessions.get(sessionId) ?? null;
  }

  /**
   * Add a conversation turn to a session.
   */
  addTurn(sessionId: string, role: 'user' | 'assistant', content: string): void {
    const session = this.sessions.get(sessionId);
    if (!session) return;

    session.history.push({
      role,
      content,
      timestamp: new Date().toISOString(),
    });
    session.last_active = new Date().toISOString();

    // Trim history to max
    if (session.history.length > this.maxHistory) {
      session.history = session.history.slice(-this.maxHistory);
    }
  }

  /**
   * Get conversation history formatted for LLM context.
   */
  getHistoryForLLM(sessionId: string, maxTurns = 10): Array<{ role: 'user' | 'assistant'; content: string }> {
    const session = this.sessions.get(sessionId);
    if (!session) return [];
    return session.history.slice(-maxTurns).map((t) => ({ role: t.role, content: t.content }));
  }

  /**
   * Destroy a session.
   */
  destroy(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  /**
   * Remove expired sessions.
   */
  expireStale(): number {
    const cutoff = Date.now() - this.sessionTtlMs;
    let expired = 0;
    for (const [id, session] of this.sessions) {
      if (new Date(session.last_active).getTime() < cutoff) {
        this.sessions.delete(id);
        expired++;
      }
    }
    return expired;
  }

  /**
   * List all active sessions (summary view).
   */
  listAll(): Array<{ session_id: string; person_id: string | null; created_at: string; last_active: string; turn_count: number; preview: string | null }> {
    const result: Array<{ session_id: string; person_id: string | null; created_at: string; last_active: string; turn_count: number; preview: string | null }> = [];
    for (const s of this.sessions.values()) {
      const firstUserTurn = s.history.find((t) => t.role === 'user');
      result.push({
        session_id: s.session_id,
        person_id: s.person_id,
        created_at: s.created_at,
        last_active: s.last_active,
        turn_count: s.history.length,
        preview: firstUserTurn?.content?.slice(0, 100) ?? null,
      });
    }
    return result.sort((a, b) => b.last_active.localeCompare(a.last_active));
  }

  /**
   * Get session count.
   */
  get activeCount(): number {
    return this.sessions.size;
  }

  /**
   * Stop cleanup timer.
   */
  stop(): void {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }
  }
}
