import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function assertLaneClassPair(
  lane: string,
  printerClass: string,
  context: string,
): void {
  if (lane === 'AQ' && printerClass === 'SOL64') {
    throw new Error(`${context} has invalid AQ/SOL64 lane-class pair`);
  }
  if (
    lane === 'SOL' &&
    (printerClass === 'AQ24' || printerClass === 'AQ44' ||
     printerClass === 'AQ60' || printerClass === 'AQ64')
  ) {
    throw new Error(`${context} has invalid SOL/${printerClass} lane-class pair`);
  }
}

describe('assertLaneClassPair with Canon printer classes', () => {
  it('accepts AQ24 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ24', 'test'));
  });

  it('accepts AQ44 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ44', 'test'));
  });

  it('accepts AQ60 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ60', 'test'));
  });

  it('accepts AQ64 as AQ lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('AQ', 'AQ64', 'test'));
  });

  it('accepts SOL64 as SOL lane pair', () => {
    assert.doesNotThrow(() => assertLaneClassPair('SOL', 'SOL64', 'test'));
  });

  it('rejects AQ24 as SOL lane pair', () => {
    assert.throws(
      () => assertLaneClassPair('SOL', 'AQ24', 'test'),
      /invalid SOL\/AQ24 lane-class pair/,
    );
  });

  it('rejects AQ60 as SOL lane pair', () => {
    assert.throws(
      () => assertLaneClassPair('SOL', 'AQ60', 'test'),
      /invalid SOL\/AQ60 lane-class pair/,
    );
  });

  it('rejects SOL64 as AQ lane pair', () => {
    assert.throws(
      () => assertLaneClassPair('AQ', 'SOL64', 'test'),
      /invalid AQ\/SOL64 lane-class pair/,
    );
  });
});
