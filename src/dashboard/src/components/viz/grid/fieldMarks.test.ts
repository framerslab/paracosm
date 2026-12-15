import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { MARK_SIZE, placeMarks, type FieldMark } from './fieldMarks';

const size = { w: 428, h: 400 };
const grid = { cols: 12, rows: 11 };
const centers = new Map([['medical', { x: 120, y: 120 }], ['engineering', { x: 300, y: 260 }]]);
const people = Array.from({ length: 8 }, (_, i) => ({ x: 96 + 16 * (i % 4), y: 108 + 22 * Math.floor(i / 4) }));
const mark = (id: string, department: string): FieldMark => ({ id, department, kind: 'tool', rejected: false, label: id });

describe('placeMarks', () => {
  it("stands each mark among its department's people, clear of them and of each other", () => {
    const marks = [mark('a', 'medical'), mark('b', 'Medical'), mark('c', 'engineering'), mark('d', 'medical')];
    const places = [...placeMarks(marks, centers, people, size, grid).values()];
    assert.equal(places.length, 4);
    for (const [i, place] of places.entries()) {
      assert.ok(place.x >= MARK_SIZE / 2 && place.x <= size.w - MARK_SIZE / 2 && place.y >= MARK_SIZE / 2 && place.y <= size.h - MARK_SIZE / 2);
      for (const person of people) assert.ok(Math.hypot(person.x - place.x, person.y - place.y) >= 19);
      for (const other of places.slice(i + 1)) assert.ok(Math.hypot(other.x - place.x, other.y - place.y) >= MARK_SIZE);
    }
    assert.ok(Math.hypot(places[0].x - 120, places[0].y - 120) < 110, 'near its department');
    assert.ok(Math.hypot(places[2].x - 300, places[2].y - 260) < 40);
  });

  it('keeps a mark where it stands as more come', () => {
    const first = placeMarks([mark('a', 'medical')], centers, people, size, grid);
    const more = placeMarks([mark('a', 'medical'), mark('b', 'medical')], centers, people, size, grid);
    assert.deepEqual(more.get('a'), first.get('a'));
  });

  it('stands a mark of an unknown department in the middle, and every mark of a crowded field somewhere', () => {
    const middle = placeMarks([mark('a', 'nobody')], centers, [], size, grid).get('a')!;
    assert.ok(Math.hypot(middle.x - size.w / 2, middle.y - size.h / 2) < 40);
    const crowd = Array.from({ length: 200 }, (_, i) => mark(`m${i}`, 'medical'));
    assert.equal(placeMarks(crowd, centers, people, size, grid).size, 200);
    assert.equal(placeMarks(crowd, centers, people, { w: 0, h: 0 }, grid).size, 0);
  });
});
