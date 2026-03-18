// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { ShortcutManager, type ShortcutBinding } from '../../lib/shortcuts/ShortcutManager';

describe('ShortcutManager', () => {
  describe('formatBinding', () => {
    it('formats simple key', () => {
      const b: ShortcutBinding = { key: 'z', action: 'test', label: 'Test', category: 'General' };
      expect(ShortcutManager.formatBinding(b)).toBe('Z');
    });

    it('formats Cmd+key', () => {
      const b: ShortcutBinding = { key: 'z', meta: true, action: 'undo', label: 'Undo', category: 'History' };
      expect(ShortcutManager.formatBinding(b)).toBe('\u2318+Z');
    });

    it('formats Cmd+Shift+key', () => {
      const b: ShortcutBinding = { key: 'z', meta: true, shift: true, action: 'redo', label: 'Redo', category: 'History' };
      expect(ShortcutManager.formatBinding(b)).toBe('\u2318+\u21E7+Z');
    });

    it('formats Alt+key', () => {
      const b: ShortcutBinding = { key: 'a', alt: true, action: 'alt_a', label: 'Alt A', category: 'General' };
      expect(ShortcutManager.formatBinding(b)).toBe('\u2325+A');
    });

    it('preserves multi-char keys as-is', () => {
      const b: ShortcutBinding = { key: 'Escape', action: 'close', label: 'Close', category: 'General' };
      expect(ShortcutManager.formatBinding(b)).toBe('Escape');
    });
  });

  describe('registerBindings', () => {
    it('stores bindings', () => {
      const mgr = new ShortcutManager();
      const bindings: ShortcutBinding[] = [
        { key: 'z', meta: true, action: 'undo', label: 'Undo', category: 'History' },
      ];
      mgr.registerBindings(bindings);
      expect(mgr.getBindings()).toHaveLength(1);
      expect(mgr.getBindings()[0].action).toBe('undo');
    });

    it('appends to existing bindings', () => {
      const mgr = new ShortcutManager();
      mgr.registerBindings([
        { key: 'a', action: 'a', label: 'A', category: 'Cat' },
      ]);
      mgr.registerBindings([
        { key: 'b', action: 'b', label: 'B', category: 'Cat' },
      ]);
      expect(mgr.getBindings()).toHaveLength(2);
    });
  });

  describe('getBindingsByCategory', () => {
    it('groups bindings by category', () => {
      const mgr = new ShortcutManager();
      mgr.registerBindings([
        { key: 'z', action: 'undo', label: 'Undo', category: 'History' },
        { key: 'z', shift: true, action: 'redo', label: 'Redo', category: 'History' },
        { key: 'b', action: 'brush', label: 'Brush', category: 'Tools' },
      ]);
      const map = mgr.getBindingsByCategory();
      expect(map.get('History')).toHaveLength(2);
      expect(map.get('Tools')).toHaveLength(1);
    });
  });

  describe('onAction', () => {
    it('returns an unsubscribe function', () => {
      const mgr = new ShortcutManager();
      const unsub = mgr.onAction('test', () => {});
      expect(typeof unsub).toBe('function');
      unsub(); // should not throw
    });
  });

  describe('setEnabled', () => {
    it('does not throw', () => {
      const mgr = new ShortcutManager();
      expect(() => mgr.setEnabled(false)).not.toThrow();
      expect(() => mgr.setEnabled(true)).not.toThrow();
    });
  });

  describe('setContext', () => {
    it('does not throw', () => {
      const mgr = new ShortcutManager();
      expect(() => mgr.setContext('canvas')).not.toThrow();
      expect(() => mgr.setContext(null)).not.toThrow();
    });
  });
});
