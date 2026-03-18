// eventBus.ts
// Simple wrapper around chosen messaging system; for now expose a minimal
// emitter interface that other Cortex components can hook into.

import { EventEmitter } from 'events';

export const eventBus = new EventEmitter();

export type BusEvent = {
  type: string;
  payload?: any;
};
