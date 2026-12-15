import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { CellSnapshot, TurnSnapshot } from '../viz-types';
import { createFieldCrowd } from './fieldCrowd';

const SIZE = { w: 428, h: 424 };
const DEPARTMENTS = ['agriculture', 'engineering', 'medical', 'science'];
const cell = (n: number, over: Partial<CellSnapshot> = {}): CellSnapshot => ({
  agentId: `col-${n}`, name: `Person ${n}`, department: DEPARTMENTS[n % 4], role: 'Crew', rank: 'junior', alive: true, marsborn: false, psychScore: 0.5,
  childrenIds: [], featured: false, mood: 'neutral', shortTermMemory: [], ...over,
});
const turnOf = (turn: number, cells: CellSnapshot[]): TurnSnapshot => ({
  turn, time: 2035 + turn * 8, cells, population: cells.filter(one => one.alive).length, morale: 0.8, deaths: 0, births: 0, eventCategories: [],
});
const roster = (count: number, over: (n: number) => Partial<CellSnapshot> = () => ({})) => Array.from({ length: count }, (_, n) => cell(n, over(n)));

describe('createFieldCrowd', () => {
  it('names the first people the first roster features, the next one when one dies, and rings no one else twice', () => {
    const first = turnOf(1, roster(20, n => ({ featured: n < 5 })));
    // A later turn features half the colony, and one of the three named people has died.
    const later = turnOf(2, roster(20, n => ({ featured: n % 2 === 0, alive: n !== 1 })));
    const [colony] = createFieldCrowd([[first, later]]);
    const named = (turn: TurnSnapshot) => colony.marked(turn).cells.filter(one => one.featured).map(one => one.agentId);
    assert.deepEqual(named(first), ['col-0', 'col-1', 'col-2']);
    assert.deepEqual(named(later), ['col-0', 'col-2', 'col-3']);
    assert.equal(colony.marked(first), colony.marked(first));
    assert.equal(colony.marked(colony.marked(first)), colony.marked(first));
  });

  it("takes a colony's people of note from the leader's own first roster, not from a starting colony of other people", () => {
    // A starting colony of other people, as a run may record it, then a crew whose first two are featured.
    const start = turnOf(0, roster(12, n => ({ agentId: `start-${n}`, featured: n < 5 })));
    const crew = turnOf(1, roster(9, n => ({ featured: n < 2 })));
    const [colony] = createFieldCrowd([[start, crew]]);
    assert.deepEqual(colony.marked(crew).cells.filter(one => one.featured).map(one => one.agentId), ['col-0', 'col-1']);
    assert.deepEqual([...colony.namesAt(crew, SIZE).ways.keys()], ['col-0', 'col-1']);
  });

  it('keeps a side clear for each standing name', () => {
    const first = turnOf(1, roster(38, n => ({ featured: n < 5 })));
    const [colony] = createFieldCrowd([[first]]);
    const { ways, kept } = colony.namesAt(first, SIZE);
    assert.deepEqual([...ways.keys()], ['col-0', 'col-1', 'col-2']);
    for (const place of colony.placesAt(first, SIZE).values()) {
      for (const clear of kept) assert.ok(Math.hypot(place.x - clear.x, place.y - clear.y) > 20);
    }
  });

  it('stands a person in the same place in both colonies, with a place for one who died in one of them', () => {
    const here = turnOf(2, roster(30, n => ({ alive: n !== 7 })));
    const there = turnOf(2, roster(30));
    const [a, b] = createFieldCrowd([[turnOf(1, roster(30)), here], [turnOf(1, roster(30)), there]]);
    const [at, other] = [a.placesAt(here, SIZE), b.placesAt(there, SIZE)];
    assert.equal(at.size, 30);
    for (const [id, place] of at) assert.deepEqual(other.get(id), place);
  });

  it('lays two colonies with nobody in common out on their own', () => {
    const one = turnOf(1, roster(30));
    const two = turnOf(1, roster(30).map(person => ({ ...person, agentId: `other-${person.agentId}` })));
    const [a, b] = createFieldCrowd([[one], [two]]);
    // The same names in the same departments want the same places, and neither colony is in the other's way.
    assert.deepEqual([...a.placesAt(one, SIZE).values()], [...b.placesAt(two, SIZE).values()]);
  });

  it('stands a roster from outside the run, and a colony with no turns yet stands nobody', () => {
    const [colony, empty] = createFieldCrowd([[turnOf(1, roster(5))], []]);
    assert.equal(colony.placesAt(turnOf(0, roster(12)), SIZE).size, 12);
    assert.equal(empty.placesAt(turnOf(1, []), SIZE).size, 0);
  });
});
