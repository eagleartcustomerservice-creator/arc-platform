/**
 * CapabilityRegistry — general-purpose capability registration and discovery.
 *
 * Extends beyond ToolRegistry (which is governance-focused) to cover ALL
 * module capabilities: memory, knowledge, workflows, goals, simulation, etc.
 *
 * Capabilities are the kernel's contract surface — modules register handlers,
 * consumers request by name. No direct cross-module imports.
 */

import type { GovernanceVerb } from '../governance/types.js';

// ── Types ──

export type CapabilityHandler = (
  input: Record<string, unknown>,
  context: ExecutionContext,
) => Record<string, unknown> | Promise<Record<string, unknown>>;

export interface ExecutionContext {
  request_id: string;
  caller: string;
  timestamp: string;
  trace_id?: string;
}

export interface CapabilityDefinition {
  /** Dot-separated capability name, e.g. 'memory.store' */
  name: string;
  /** Module that owns this capability */
  module: string;
  /** Human-readable description */
  description: string;
  /** The handler function */
  handler: CapabilityHandler;
  /** Optional governance verb — if set, invocations go through PolicyGate */
  governance_verb?: GovernanceVerb;
  /** Risk tier (0 = read-only, 1 = write, 2 = irreversible) */
  risk_tier: 0 | 1 | 2;
  /** Whether the capability is currently active */
  active: boolean;
}

export interface CapabilityQuery {
  module?: string;
  risk_tier?: 0 | 1 | 2;
  prefix?: string;
  active_only?: boolean;
}

export interface CapabilityInfo {
  name: string;
  module: string;
  description: string;
  risk_tier: 0 | 1 | 2;
  governed: boolean;
  active: boolean;
}

// ── Registry ──

export class CapabilityRegistry {
  private readonly capabilities = new Map<string, CapabilityDefinition>();

  /**
   * Register a capability. Overwrites if name already exists.
   */
  register(def: CapabilityDefinition): void {
    this.capabilities.set(def.name, def);
  }

  /**
   * Batch register capabilities for a module.
   */
  registerModule(module: string, entries: Omit<CapabilityDefinition, 'module' | 'active'>[]): void {
    for (const entry of entries) {
      this.register({ ...entry, module, active: true });
    }
  }

  /**
   * Get a capability by name.
   */
  get(name: string): CapabilityDefinition | undefined {
    return this.capabilities.get(name);
  }

  /**
   * Check if a capability exists.
   */
  has(name: string): boolean {
    return this.capabilities.has(name);
  }

  /**
   * Deactivate a capability (soft disable).
   */
  deactivate(name: string): boolean {
    const cap = this.capabilities.get(name);
    if (!cap) return false;
    cap.active = false;
    return true;
  }

  /**
   * Activate a previously deactivated capability.
   */
  activate(name: string): boolean {
    const cap = this.capabilities.get(name);
    if (!cap) return false;
    cap.active = true;
    return true;
  }

  /**
   * Query capabilities with optional filters.
   */
  query(opts?: CapabilityQuery): CapabilityInfo[] {
    let results = [...this.capabilities.values()];

    if (opts?.active_only !== false) {
      results = results.filter((c) => c.active);
    }
    if (opts?.module) {
      results = results.filter((c) => c.module === opts.module);
    }
    if (opts?.risk_tier !== undefined) {
      results = results.filter((c) => c.risk_tier === opts.risk_tier);
    }
    if (opts?.prefix) {
      results = results.filter((c) => c.name.startsWith(opts.prefix!));
    }

    return results.map((c) => ({
      name: c.name,
      module: c.module,
      description: c.description,
      risk_tier: c.risk_tier,
      governed: !!c.governance_verb,
      active: c.active,
    }));
  }

  /**
   * List all registered module names.
   */
  modules(): string[] {
    const mods = new Set<string>();
    for (const cap of this.capabilities.values()) {
      mods.add(cap.module);
    }
    return [...mods].sort();
  }

  /**
   * Total registered capabilities.
   */
  count(): number {
    return this.capabilities.size;
  }

  /**
   * Total active capabilities.
   */
  activeCount(): number {
    let n = 0;
    for (const cap of this.capabilities.values()) {
      if (cap.active) n++;
    }
    return n;
  }
}
