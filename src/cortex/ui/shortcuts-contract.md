# Cortex Shortcuts Contract

Cortex uses a single actuator entrypoint shortcut: `Cortex.Run`.

Input envelope:

```json
{
  "action": "mail.create_draft_reply",
  "payload": {
    "messageId": "SOME_APPLE_MAIL_MESSAGE_ID",
    "body": "Draft body text here..."
  },
  "meta": {
    "runId": "run_123",
    "actionId": "act_456",
    "timestamp": "2026-02-26T14:22:10-05:00"
  }
}
```

Expected output envelope:

```json
{
  "ok": true,
  "action": "mail.create_draft_reply",
  "result": {
    "draftCreated": true
  }
}
```

Supported `action` values in v0.1:

- `sys.notify`
- `sys.open_app`
- `sys.get_clipboard_text`
- `sys.set_clipboard_text`
- `mail.get_selected_message`
- `mail.get_inbox_messages`
- `mail.create_draft_reply`
- `mail.move_message`
- `mail.flag_message`
- `mail.mark_read`
