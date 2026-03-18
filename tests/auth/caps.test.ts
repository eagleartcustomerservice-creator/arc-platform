/**
 * Auth Caps & Actions Module Tests
 *
 * Covers: capsFromRoles, clampRequestedCaps, normalizeCaps,
 * ROLE_CAPABILITIES mapping, ACTION_CAPABILITIES mapping,
 * getCapabilityForAction.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { capsFromRoles, clampRequestedCaps, normalizeCaps } from '../../dist-app/auth/caps.js';
import { ROLE_CAPABILITIES } from '../../dist-app/auth/roleMap.js';
import { CAPABILITIES } from '../../dist-app/auth/capabilities.js';
import { ACTIONS, ACTION_CAPABILITIES, getCapabilityForAction } from '../../dist-app/auth/actions.js';

describe('Auth Caps', () => {
  // ─── capsFromRoles ─────────────────────────────────────────

  describe('capsFromRoles', () => {
    it('returns all capabilities for admin role', () => {
      const caps = capsFromRoles(['admin']);
      const allCaps = Object.values(CAPABILITIES);
      // Admin should have all capabilities
      assert.equal(caps.length, allCaps.length);
    });

    it('returns subset for user role', () => {
      const caps = capsFromRoles(['user']);
      assert.ok(caps.length > 0);
      assert.ok(caps.length < Object.values(CAPABILITIES).length);
      assert.ok(caps.includes(CAPABILITIES.AUTH_ME_READ));
      assert.ok(caps.includes(CAPABILITIES.MARKETPLACE_CART_READ));
    });

    it('returns empty for guest role', () => {
      const caps = capsFromRoles(['guest']);
      assert.equal(caps.length, 0);
    });

    it('returns empty for unknown role', () => {
      const caps = capsFromRoles(['nonexistent_role']);
      assert.equal(caps.length, 0);
    });

    it('merges capabilities from multiple roles', () => {
      const userCaps = capsFromRoles(['user']);
      const artistCaps = capsFromRoles(['artist']);
      const combined = capsFromRoles(['user', 'artist']);
      // Combined should include caps from both roles (deduplicated)
      assert.ok(combined.length >= Math.max(userCaps.length, artistCaps.length));
    });

    it('handles empty roles array', () => {
      const caps = capsFromRoles([]);
      assert.equal(caps.length, 0);
    });

    it('handles whitespace in role names', () => {
      const caps = capsFromRoles(['  user  ']);
      assert.ok(caps.length > 0);
    });

    it('deduplicates roles', () => {
      const caps1 = capsFromRoles(['user']);
      const caps2 = capsFromRoles(['user', 'user']);
      assert.deepEqual(caps1, caps2);
    });
  });

  // ─── clampRequestedCaps ────────────────────────────────────

  describe('clampRequestedCaps', () => {
    it('returns intersection of requested and granted', () => {
      const granted = [CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.OPS_TOKENS_READ, CAPABILITIES.AUTH_ME_READ];
      const requested = [CAPABILITIES.OPS_MASTER_ASSETS_READ, CAPABILITIES.AUTH_ME_READ, CAPABILITIES.OPS_CERTIFICATIONS_CREATE];
      const clamped = clampRequestedCaps(requested, granted);
      assert.ok(clamped.includes(CAPABILITIES.OPS_MASTER_ASSETS_READ));
      assert.ok(clamped.includes(CAPABILITIES.AUTH_ME_READ));
      assert.ok(!clamped.includes(CAPABILITIES.OPS_CERTIFICATIONS_CREATE));
    });

    it('returns empty when no overlap', () => {
      const granted = [CAPABILITIES.OPS_MASTER_ASSETS_READ];
      const requested = [CAPABILITIES.OPS_CERTIFICATIONS_CREATE];
      const clamped = clampRequestedCaps(requested, granted);
      assert.equal(clamped.length, 0);
    });

    it('handles empty requested', () => {
      const clamped = clampRequestedCaps([], [CAPABILITIES.AUTH_ME_READ]);
      assert.equal(clamped.length, 0);
    });

    it('handles empty granted', () => {
      const clamped = clampRequestedCaps([CAPABILITIES.AUTH_ME_READ], []);
      assert.equal(clamped.length, 0);
    });
  });

  // ─── normalizeCaps ─────────────────────────────────────────

  describe('normalizeCaps', () => {
    it('deduplicates and sorts', () => {
      const caps = normalizeCaps(['z-cap', 'a-cap', 'z-cap']);
      assert.deepEqual(caps, ['a-cap', 'z-cap']);
    });

    it('trims whitespace', () => {
      const caps = normalizeCaps(['  hello  ', 'world']);
      assert.deepEqual(caps, ['hello', 'world']);
    });

    it('removes empty strings', () => {
      const caps = normalizeCaps(['valid', '', '  ']);
      assert.deepEqual(caps, ['valid']);
    });
  });

  // ─── ROLE_CAPABILITIES mapping ─────────────────────────────

  describe('ROLE_CAPABILITIES', () => {
    it('defines roles: admin, operator, auditor, user, artist, guest', () => {
      assert.ok(ROLE_CAPABILITIES.admin);
      assert.ok(ROLE_CAPABILITIES.operator);
      assert.ok(ROLE_CAPABILITIES.auditor);
      assert.ok(ROLE_CAPABILITIES.user);
      assert.ok(ROLE_CAPABILITIES.artist);
      assert.ok(Array.isArray(ROLE_CAPABILITIES.guest));
    });

    it('admin has all capabilities', () => {
      const allCaps = Object.values(CAPABILITIES);
      assert.equal(ROLE_CAPABILITIES.admin.length, allCaps.length);
    });

    it('guest has no capabilities', () => {
      assert.equal(ROLE_CAPABILITIES.guest.length, 0);
    });

    it('operator has more caps than auditor (includes writes)', () => {
      assert.ok(ROLE_CAPABILITIES.operator.length > ROLE_CAPABILITIES.auditor.length);
    });

    it('lab_technician includes LAB_QUEUE_READ and LAB_QUEUE_UPDATE', () => {
      assert.ok(ROLE_CAPABILITIES.lab_technician.includes(CAPABILITIES.LAB_QUEUE_READ));
      assert.ok(ROLE_CAPABILITIES.lab_technician.includes(CAPABILITIES.LAB_QUEUE_UPDATE));
    });
  });

  // ─── ACTION_CAPABILITIES mapping ───────────────────────────

  describe('ACTION_CAPABILITIES', () => {
    it('maps every action to a capability', () => {
      const actions = Object.values(ACTIONS);
      for (const action of actions) {
        assert.ok(ACTION_CAPABILITIES[action], `Missing mapping for action: ${action}`);
      }
    });

    it('getCapabilityForAction returns correct cap', () => {
      assert.equal(
        getCapabilityForAction(ACTIONS.OPS_MASTER_ASSETS_LIST),
        CAPABILITIES.OPS_MASTER_ASSETS_READ
      );
      assert.equal(
        getCapabilityForAction(ACTIONS.LAB_QUEUE_CLAIM),
        CAPABILITIES.LAB_QUEUE_UPDATE
      );
    });

    it('getCapabilityForAction returns null for unknown action', () => {
      assert.equal(getCapabilityForAction('nonexistent.action' as any), null);
    });
  });
});
