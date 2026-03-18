/** Singleton keybinding registry with modifier detection and context awareness */

export interface ShortcutBinding {
  key: string;           // e.g. 'z', 'Escape', '['
  meta?: boolean;        // Cmd on Mac
  shift?: boolean;
  alt?: boolean;
  ctrl?: boolean;
  action: string;        // action identifier
  label: string;         // display label
  category: string;      // category for help overlay
  context?: string;      // optional context constraint (e.g. 'canvas', 'panel')
}

type ShortcutHandler = (action: string, e: KeyboardEvent) => void;

export class ShortcutManager {
  private bindings: ShortcutBinding[] = [];
  private handlers = new Map<string, ShortcutHandler>();
  private enabled = true;
  private activeContext: string | null = null;
  private handleKeyDownBound: (e: KeyboardEvent) => void;

  constructor() {
    this.handleKeyDownBound = this.handleKeyDown.bind(this);
  }

  attach(): void {
    window.addEventListener('keydown', this.handleKeyDownBound);
  }

  detach(): void {
    window.removeEventListener('keydown', this.handleKeyDownBound);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  setContext(context: string | null): void {
    this.activeContext = context;
  }

  registerBindings(bindings: ShortcutBinding[]): void {
    this.bindings = [...this.bindings, ...bindings];
  }

  onAction(action: string, handler: ShortcutHandler): () => void {
    this.handlers.set(action, handler);
    return () => this.handlers.delete(action);
  }

  getBindings(): ShortcutBinding[] {
    return this.bindings;
  }

  getBindingsByCategory(): Map<string, ShortcutBinding[]> {
    const map = new Map<string, ShortcutBinding[]>();
    for (const b of this.bindings) {
      const list = map.get(b.category) ?? [];
      list.push(b);
      map.set(b.category, list);
    }
    return map;
  }

  /** Format a binding for display (e.g., "Cmd+Z") */
  static formatBinding(b: ShortcutBinding): string {
    const parts: string[] = [];
    if (b.meta) parts.push('\u2318');
    if (b.ctrl) parts.push('Ctrl');
    if (b.shift) parts.push('\u21E7');
    if (b.alt) parts.push('\u2325');
    parts.push(b.key.length === 1 ? b.key.toUpperCase() : b.key);
    return parts.join('+');
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (!this.enabled) return;

    // Don't intercept when typing in inputs
    const target = e.target as HTMLElement;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

    for (const binding of this.bindings) {
      if (binding.context && binding.context !== this.activeContext) continue;

      const keyMatch = e.key.toLowerCase() === binding.key.toLowerCase() ||
                       e.code.toLowerCase() === binding.key.toLowerCase();
      const metaMatch = !!binding.meta === (e.metaKey || e.ctrlKey);
      const shiftMatch = !!binding.shift === e.shiftKey;
      const altMatch = !!binding.alt === e.altKey;

      if (keyMatch && metaMatch && shiftMatch && altMatch) {
        e.preventDefault();
        const handler = this.handlers.get(binding.action);
        handler?.(binding.action, e);
        return;
      }
    }
  }
}
