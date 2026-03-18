import type { CortexMode } from '../domain/policy.js';
import { CortexRepo } from '../storage/cortexRepo.js';

export interface ModeState {
  mode: CortexMode;
  executeExpiresAt: string | null;
  wakeWordEnabled: boolean;
  commandWindowSeconds: number;
}

export class ModeService {
  private mode: CortexMode = 'draft';
  private executeUntilMs: number | null = null;
  private readonly wakeWordEnabled: boolean;
  private readonly commandWindowSeconds: number;

  constructor(repo?: CortexRepo) {
    this.wakeWordEnabled = repo?.getPreference<boolean>('wake_word_enabled', true) ?? true;
    this.commandWindowSeconds = repo?.getPreference<number>('command_window_seconds', 10) ?? 10;
  }

  getState(): ModeState {
    if (this.mode === 'execute' && this.executeUntilMs !== null && Date.now() >= this.executeUntilMs) {
      this.mode = 'draft';
      this.executeUntilMs = null;
    }

    return {
      mode: this.mode,
      executeExpiresAt: this.executeUntilMs ? new Date(this.executeUntilMs).toISOString() : null,
      wakeWordEnabled: this.wakeWordEnabled,
      commandWindowSeconds: this.commandWindowSeconds,
    };
  }

  setMode(mode: CortexMode, ttlMinutes?: number): ModeState {
    this.mode = mode;
    if (mode === 'execute') {
      const minutes = Math.max(1, Math.min(ttlMinutes ?? 2, 120));
      this.executeUntilMs = Date.now() + minutes * 60_000;
    } else {
      this.executeUntilMs = null;
    }
    return this.getState();
  }

  forceDraftMode(): ModeState {
    this.mode = 'draft';
    this.executeUntilMs = null;
    return this.getState();
  }
}
