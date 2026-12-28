import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalCdf, normalQuantile } from '../../../src/engine/conversation-twin/normal.js';

/** Table values: the share of a standard normal distribution at or below z. */
const TABLE: readonly (readonly [number, number])[] = [
  [0, 0.5],
  [1, 0.841344746068543],
  [1.959963984540054, 0.975],
  [-0.524400512708041, 0.3],
  [-2.326347874040841, 0.01],
];

describe('the standard normal distribution', () => {
  it('gives the share below a z-score', () => {
    for (const [z, p] of TABLE) assert.ok(Math.abs(normalCdf(z) - p) < 1e-12, `${normalCdf(z)} at ${z}`);
    assert.deepEqual([-9, 9, Number.NaN].map(normalCdf), [0, 1, Number.NaN]);
  });

  it('gives the z-score of a share', () => {
    for (const [z, p] of TABLE) assert.ok(Math.abs(normalQuantile(p) - z) < 1e-9, `${normalQuantile(p)} at ${p}`);
    assert.deepEqual([0, 1, -0.1, 1.1].map(normalQuantile), [-Infinity, Infinity, Number.NaN, Number.NaN]);
  });

  it('comes back to where it started', () => {
    for (const p of [0.0001, 0.02, 0.15, 0.4999, 0.7, 0.9999]) {
      assert.ok(Math.abs(normalCdf(normalQuantile(p)) - p) < 1e-12, String(p));
    }
  });
});
