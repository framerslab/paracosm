import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDay, rangeFromParams, rangeInstants, rangeToParams } from './dateRange.js';

test('a range across a clock change holds whole local days in Europe/London', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/London';
  try {
    // The clocks go back on 25 Oct 2026: 25 Oct starts at 23:00Z the day before, 27 Oct at 00:00Z.
    assert.deepEqual(rangeInstants({ kind: 'custom', from: '2026-10-25', to: '2026-10-26' }), {
      createdFrom: '2026-10-24T23:00:00.000Z',
      createdBefore: '2026-10-27T00:00:00.000Z',
    });
    // 7 days on 8 Dec 2026: 2 Dec to 8 Dec, whole days.
    assert.deepEqual(rangeInstants({ kind: 'preset', preset: '7d' }, new Date('2026-12-08T12:00:00Z')), {
      createdFrom: '2026-12-02T00:00:00.000Z',
      createdBefore: '2026-12-09T00:00:00.000Z',
    });
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});

test('a To before its From is read with the two swapped, and All asks no instant', () => {
  const swapped = rangeInstants({ kind: 'custom', from: '2026-11-30', to: '2026-11-28' });
  const ordered = rangeInstants({ kind: 'custom', from: '2026-11-28', to: '2026-11-30' });
  assert.deepEqual(swapped, ordered);
  assert.deepEqual(rangeInstants({ kind: 'preset', preset: 'all' }), {});
});

test('the address keeps a preset as range and a custom range as from and to; a day no calendar has is not read', () => {
  assert.deepEqual(rangeFromParams(new URLSearchParams('range=7d')), { kind: 'preset', preset: '7d' });
  assert.deepEqual(rangeFromParams(new URLSearchParams('from=2026-11-28&to=2026-11-30&range=7d')), { kind: 'custom', from: '2026-11-28', to: '2026-11-30' });
  assert.deepEqual(rangeFromParams(new URLSearchParams('range=forever')), { kind: 'preset', preset: 'all' });
  assert.equal(parseDay('2026-02-30'), null);
  assert.equal(parseDay('8 Dec'), null);
  const params = new URLSearchParams('tab=library&range=30d');
  rangeToParams({ kind: 'preset', preset: 'all' }, params);
  assert.equal(params.toString(), 'tab=library');
});

test('12 months on 29 February start on 1 March a year before, and on any other day the day after that day a year before', () => {
  const zone = process.env.TZ;
  process.env.TZ = 'Europe/London';
  try {
    assert.equal(rangeInstants({ kind: 'preset', preset: '12m' }, new Date('2028-02-29T12:00:00Z')).createdFrom, '2027-03-01T00:00:00.000Z');
    assert.equal(rangeInstants({ kind: 'preset', preset: '12m' }, new Date('2026-12-08T12:00:00Z')).createdFrom, '2025-12-09T00:00:00.000Z');
  } finally {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  }
});
