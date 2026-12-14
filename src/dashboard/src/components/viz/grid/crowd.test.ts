import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { placeCrowd, standKey, type Stander } from './crowd';

const DEPARTMENTS = ['administration', 'agriculture', 'engineering', 'medical', 'psychology', 'science'];
const person = (n: number, department = DEPARTMENTS[n % DEPARTMENTS.length]): Stander => ({ agentId: `col-${n}`, name: `Person ${n}`, department });
const people = (count: number, from = 0): Stander[] => Array.from({ length: count }, (_, n) => person(from + n));

function leastApart(crowd: ReturnType<typeof placeCrowd>, drawn: readonly Stander[]): number {
  const at = drawn.map(one => crowd.places.get(standKey(one))!);
  let least = Infinity;
  for (let i = 0; i < at.length; i += 1) {
    for (let j = i + 1; j < at.length; j += 1) least = Math.min(least, Math.hypot(at[i].x - at[j].x, at[i].y - at[j].y));
  }
  return least;
}

describe('placeCrowd', () => {
  it('stands every person inside the field, none on another, at each size Watch and the home page draw', () => {
    for (const [w, h] of [[428, 424], [588, 345], [408, 370], [358, 420], [358, 280], [288, 300]]) {
      const drawn = people(45);
      const crowd = placeCrowd([[drawn], [drawn]], { w, h });
      for (const { x, y } of crowd.places.values()) assert.ok(x > 0 && x < w && y > 0 && y < h, `${w} by ${h}: inside the field`);
      assert.ok(leastApart(crowd, drawn) >= 20, `${w} by ${h}: ${leastApart(crowd, drawn)} px apart`);
    }
  });

  it('gives a colony of 400 a place each', () => {
    const drawn = people(400);
    assert.ok(leastApart(placeCrowd([[drawn]], { w: 428, h: 424 }), drawn) >= 11);
    assert.ok(leastApart(placeCrowd([[drawn]], { w: 358, h: 280 }), drawn) >= 7);
  });

  it('keeps a person in one place from turn to turn and in both colonies, and moves one who changes department', () => {
    const [one, ...others] = people(30);
    const moved = { ...one, department: 'science' };
    const crowd = placeCrowd([[[one, ...others], [moved, ...others]], [[one, ...others], [one, ...others]]], { w: 428, h: 424 });
    assert.equal(crowd.places.size, 31);
    assert.notDeepEqual(crowd.places.get(standKey(one)), crowd.places.get(standKey(moved)));
  });

  it('leaves those who stand where they are as a later turn brings more people', () => {
    const first = people(30);
    const before = placeCrowd([[first]], { w: 428, h: 424 }, ['col-3']);
    const after = placeCrowd([[first, [...first, ...people(8, 30)]]], { w: 428, h: 424 }, ['col-3']);
    for (const one of first) assert.deepEqual(after.places.get(standKey(one)), before.places.get(standKey(one)));
  });

  it('keeps the tiles of a name clear of everyone drawn with that person', () => {
    const drawn = people(38);
    const named = ['col-0', 'col-1', 'col-2'];
    const crowd = placeCrowd([[drawn]], { w: 428, h: 424 }, named);
    assert.equal(crowd.names.size, 3);
    const tileOf = ({ x, y }: { x: number; y: number }) => Math.floor(y / 424 * crowd.rows) * crowd.cols + Math.floor(x / 428 * crowd.cols);
    const standing = new Set([...crowd.places.values()].map(tileOf));
    for (const { tiles } of crowd.names.values()) for (const tile of tiles) assert.ok(!standing.has(tile));
  });

  it('gives a name up before a person', () => {
    // 32 tiles for 24 people, three of them with a name six tiles long: not every name fits beside everyone.
    const drawn = people(24).map((one, n) => n < 3 ? { ...one, name: `Commander Long Name of ${n}` } : one);
    const crowd = placeCrowd([[drawn]], { w: 288, h: 160 }, ['col-0', 'col-1', 'col-2']);
    assert.equal(crowd.places.size, 24);
    assert.ok(leastApart(crowd, drawn) >= 20);
    assert.ok(crowd.names.size < 3);
  });

  it('places nobody on a field with no size, or with nobody on it', () => {
    assert.equal(placeCrowd([[people(3)]], { w: 0, h: 0 }).places.size, 0);
    assert.equal(placeCrowd([], { w: 428, h: 424 }).places.size, 0);
  });
});
