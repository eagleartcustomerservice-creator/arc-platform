-- Cortex Gmail OAuth preference keys (optional bootstrap values)

INSERT OR IGNORE INTO cortex_prefs (pref_key, value_json, updated_at) VALUES
  ('gmail_client_id', '{"value":""}', datetime('now')),
  ('gmail_client_secret', '{"value":""}', datetime('now')),
  ('gmail_refresh_token', '{"value":""}', datetime('now')),
  ('gmail_redirect_uri', '{"value":"http://localhost:8787/oauth2/callback"}', datetime('now')),
  ('gmail_oauth_state', '{"value":""}', datetime('now')),
  ('gmail_scope', '{"value":""}', datetime('now')),
  ('gmail_refresh_token_obtained_at', '{"value":""}', datetime('now'));
