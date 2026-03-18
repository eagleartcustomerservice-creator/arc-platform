import { ROLE_CAPABILITIES } from './roleMap.js';
import { Capability } from './capabilities.js';

function normalizeList(values: string[]): string[] {
  const normalized = values.map((value) => value.trim()).filter((value) => value.length > 0);
  const deduped = Array.from(new Set(normalized));
  deduped.sort();
  return deduped;
}

export function capsFromRoles(roles: string[]): Capability[] {
  const normalizedRoles = normalizeList(roles);
  const granted = new Set<Capability>();
  for (const role of normalizedRoles) {
    const caps = ROLE_CAPABILITIES[role] ?? [];
    for (const cap of caps) {
      granted.add(cap);
    }
  }
  return normalizeList(Array.from(granted)) as Capability[];
}

export function clampRequestedCaps(requested: string[], granted: string[]): Capability[] {
  const normalizedRequested = normalizeList(requested);
  const grantedSet = new Set(normalizeList(granted));
  const intersection = normalizedRequested.filter((cap) => grantedSet.has(cap));
  return normalizeList(intersection) as Capability[];
}

export function normalizeCaps(caps: string[]): string[] {
  return normalizeList(caps);
}
