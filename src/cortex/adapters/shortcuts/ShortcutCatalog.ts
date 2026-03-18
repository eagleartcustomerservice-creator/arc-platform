export const CORTEX_SHORTCUTS = {
  run: 'Cortex.Run',
  openApp: 'Cortex.OpenApp',
  notify: 'Cortex.Notify',
  clipboardGet: 'Cortex.Clipboard.Get',
  clipboardSet: 'Cortex.Clipboard.Set',
  mailGetSelectedMessage: 'Cortex.Mail.GetSelectedMessage',
  mailCreateDraftReply: 'Cortex.Mail.CreateDraftReply',
  mailMoveMessage: 'Cortex.Mail.MoveMessage',
  mailFlagMessage: 'Cortex.Mail.FlagMessage',
  mailMarkRead: 'Cortex.Mail.MarkRead',
} as const;

export type CortexShortcutName = (typeof CORTEX_SHORTCUTS)[keyof typeof CORTEX_SHORTCUTS];

export const REQUIRED_SHORTCUTS: CortexShortcutName[] = [
  CORTEX_SHORTCUTS.run,
  CORTEX_SHORTCUTS.openApp,
  CORTEX_SHORTCUTS.notify,
  CORTEX_SHORTCUTS.clipboardGet,
  CORTEX_SHORTCUTS.clipboardSet,
  CORTEX_SHORTCUTS.mailGetSelectedMessage,
  CORTEX_SHORTCUTS.mailCreateDraftReply,
  CORTEX_SHORTCUTS.mailMoveMessage,
  CORTEX_SHORTCUTS.mailFlagMessage,
  CORTEX_SHORTCUTS.mailMarkRead,
];
