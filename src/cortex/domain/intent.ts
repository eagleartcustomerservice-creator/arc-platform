export type CortexDomain = 'email' | 'system' | 'files' | 'dev' | 'efos' | 'unknown';

export type ProviderHint = 'gmail' | 'apple_mail' | 'auto';

export type IntentTarget =
  | 'selected'
  | 'inbox'
  | `thread:${string}`
  | `message:${string}`
  | 'none';

export type CortexIntentKind =
  | 'status'
  | 'set_mode'
  | 'open_app'
  | 'get_clipboard_text'
  | 'set_clipboard_text'
  | 'summarize_selected_email'
  | 'draft_reply_selected_email'
  | 'move_selected_email'
  | 'flag_selected_email'
  | 'mark_selected_email'
  | 'inbox_scan'
  | 'draft_email'
  | 'send_email'
  | 'diagnose_drift'
  | 'analyze_color'
  | 'recommend_maintenance'
  | 'explain_incident'
  | 'printer_fleet'
  | 'predict_eta'
  | 'risk_assessment'
  | 'raise_incident'
  | 'build_case_file'
  | 'propose_change'
  | 'generate_poq'
  | 'verify_poq'
  | 'custom';

export interface IntentSpec {
  rawText: string;
  normalizedText: string;
  domain: CortexDomain;
  providerHint: ProviderHint;
  target: IntentTarget;
  goal: string;
  constraints: {
    tone?: string;
    length?: 'short' | 'medium' | 'long';
    safetyFlags?: string[];
  };
  kind: CortexIntentKind;
  confidence: number;
  entities: Record<string, unknown>;
}

export interface IntentContext {
  frontmostApp?: string;
  clipboardText?: string;
  timestampIso?: string;
}

/** Generic event payload for the intent router */
export interface EventPayload {
  source: 'user' | 'system' | 'api' | 'schedule' | 'webhook';
  type: string;
  data: Record<string, unknown>;
  timestamp?: string;
}
