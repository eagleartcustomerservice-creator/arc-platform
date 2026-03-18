import type { Database } from 'better-sqlite3';

/**
 * Dispatch Gate — hard gate that prevents EFOS from spooling jobs
 * to a disabled/frozen printer or queue.
 *
 * Called before lp spool in the dispatch executor.
 * Returns deterministic pass/fail with structured error codes.
 */

export interface DispatchGateResult {
  ok: boolean;
  code?: string;
  detail?: Record<string, unknown>;
}

export function assertPrinterDispatchAllowed(
  db: Database,
  args: { printer_id: string; queue_id?: string | null },
): DispatchGateResult {
  // Gate 1: Printer must exist and be active
  let printer: Record<string, unknown> | undefined;
  try {
    printer = db.prepare(
      `SELECT id, code, state, is_production, is_frozen, frozen_reason, frozen_action_id, frozen_at
       FROM scope_printers WHERE id = ?`,
    ).get(args.printer_id) as Record<string, unknown> | undefined;
  } catch {
    // scope_printers table may not exist — pass through
    return { ok: true };
  }

  if (!printer) {
    // Printer not in scope registry — pass through (legacy printers not yet registered)
    return { ok: true };
  }

  if (String(printer.state) !== 'active') {
    return {
      ok: false,
      code: 'dispatch.printer.not_active',
      detail: {
        printer_id: printer.id,
        printer_code: printer.code,
        state: printer.state,
      },
    };
  }

  // Gate 2: Printer must not be frozen
  if (Number(printer.is_frozen ?? 0) === 1) {
    return {
      ok: false,
      code: 'dispatch.printer.frozen',
      detail: {
        printer_id: printer.id,
        printer_code: printer.code,
        frozen_reason: printer.frozen_reason,
        frozen_action_id: printer.frozen_action_id,
        frozen_at: printer.frozen_at,
      },
    };
  }

  // Gate 3: If queue specified, check queue freeze (more specific binding)
  if (args.queue_id) {
    try {
      const queue = db.prepare(
        `SELECT id, code, state, is_frozen, frozen_reason, frozen_action_id, frozen_at
         FROM scope_queues WHERE id = ?`,
      ).get(args.queue_id) as Record<string, unknown> | undefined;

      if (queue) {
        if (String(queue.state) !== 'active') {
          return {
            ok: false,
            code: 'dispatch.queue.not_active',
            detail: {
              queue_id: queue.id,
              queue_code: queue.code,
              state: queue.state,
            },
          };
        }

        if (Number(queue.is_frozen ?? 0) === 1) {
          return {
            ok: false,
            code: 'dispatch.queue.frozen',
            detail: {
              queue_id: queue.id,
              queue_code: queue.code,
              frozen_reason: queue.frozen_reason,
              frozen_action_id: queue.frozen_action_id,
              frozen_at: queue.frozen_at,
            },
          };
        }
      }
    } catch {
      // scope_queues table may not exist — pass through
    }
  }

  return { ok: true };
}
