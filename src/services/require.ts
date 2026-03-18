export function requireScope(req: any, scope: string) {
  const actor = req.actor;
  if (!actor?.scopes?.includes(scope)) {
    return { ok: false, error: 'FORBIDDEN', missing_scope: scope };
  }
  return { ok: true };
}
