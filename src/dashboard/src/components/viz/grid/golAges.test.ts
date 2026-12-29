import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GENERATIONS_PER_TURN, NEWEST_STRENGTH, OLDEST_TURNS, tileFieldAt, tileGridFor, type TileField } from './golAges';
import { computeGridPositions } from './gridPositions';
import type { CellSnapshot } from '../viz-types';

/** The saved pair run the home page replays, with each person's mood at each turn. */
const pinned = JSON.parse(readFileSync(new URL('../../../landing/pinned-run.json', import.meta.url), 'utf-8')) as {
  events: Array<{ event: string; data: { type?: string; leader?: string; data: { turn: number; agents: CellSnapshot[] } } }>;
};
const size = { w: 588, h: 360 };
const grid = tileGridFor(size.w, size.h);

interface Turn { turn: number; cells: CellSnapshot[] }
const runs = new Map<string, Turn[]>();
for (const { event, data } of pinned.events) {
  if (event !== 'sim' || data.type !== 'systems_snapshot') continue;
  const turns = runs.get(data.leader!) ?? [];
  turns.push({ turn: data.data.turn, cells: data.data.agents });
  runs.set(data.leader!, turns);
}

const places = (turn: Turn) => computeGridPositions(turn.cells, 'departments', size.w, size.h);
const at = (turns: Turn[], turn: number, generation: number): TileField => tileFieldAt(turns.slice(0, turn), places, size, grid, generation);
const lit = (field: TileField) => field.strength.filter(Boolean).length / field.strength.length;

describe('tileFieldAt', () => {
  it('reads two leaders of six turns, each person with a mood', () => {
    assert.equal(runs.size, 2);
    for (const turns of runs.values()) {
      assert.deepEqual(turns.map(turn => turn.turn), [1, 2, 3, 4, 5, 6]);
      assert.ok(turns.every(turn => turn.cells.every(person => person.mood)));
    }
  });

  it('gives the same field for the same moment', () => {
    for (const turns of runs.values()) {
      for (const generation of [0, 5, GENERATIONS_PER_TURN, 40]) assert.deepEqual(at(turns, 4, generation), at(turns, 4, generation));
    }
  });

  it('names for every lit tile a person who lived in the turn it was born in, and nobody for an empty one', () => {
    for (const turns of runs.values()) {
      for (let turn = 1; turn <= turns.length; turn += 1) {
        const field = at(turns, turn, GENERATIONS_PER_TURN);
        field.strength.forEach((strength, tile) => {
          if (strength === 0) {
            assert.equal(field.owner[tile], null);
            return;
          }
          const born = field.bornTurn[tile];
          assert.equal(strength, NEWEST_STRENGTH - Math.min(turn - born, OLDEST_TURNS), 'a tile is one step dimmer for each turn since its birth, down to the oldest step');
          const owner = field.owner[tile];
          // A tile born from older neighbours takes their person, who lived in some turn up to its own.
          assert.ok(turns.slice(0, born).some(then => then.cells.some(person => person.agentId === owner && person.alive)), `turn ${turn}: ${owner} grew a tile`);
        });
      }
    }
  });

  it('keeps the field lit and shows this turn and older ones from turn 2 on', () => {
    for (const [leader, turns] of runs) {
      for (let turn = 2; turn <= turns.length; turn += 1) {
        const field = at(turns, turn, GENERATIONS_PER_TURN);
        assert.ok(lit(field) >= 0.3, `${leader}, turn ${turn}: ${Math.round(lit(field) * 100)}% lit`);
        assert.ok(field.strength.includes(NEWEST_STRENGTH), `${leader}, turn ${turn}: some tile was born this turn`);
        assert.ok(field.strength.includes(NEWEST_STRENGTH - 1), `${leader}, turn ${turn}: some tile is left from the turn before`);
      }
    }
  });

  it('changes at every generation, and goes on changing while a turn is held', () => {
    for (const [leader, turns] of runs) {
      for (let turn = 1; turn <= turns.length; turn += 1) {
        let before = at(turns, turn, 0);
        for (let generation = 1; generation <= GENERATIONS_PER_TURN * 3; generation += 1) {
          const now = at(turns, turn, generation);
          assert.notDeepEqual(now.strength, before.strength, `${leader}, turn ${turn}, generation ${generation}`);
          before = now;
        }
      }
    }
  });

  it('opens each turn on the tiles the turn before it ended with', () => {
    for (const [leader, turns] of runs) {
      for (let turn = 2; turn <= turns.length; turn += 1) {
        const ended = at(turns, turn - 1, GENERATIONS_PER_TURN);
        const opened = at(turns, turn, 0);
        const held = ended.strength.reduce((sum, strength, tile) => sum + (strength > 1 && opened.strength[tile] > 0 ? 1 : 0), 0);
        const mayStay = ended.strength.filter(strength => strength > 1).length;
        assert.equal(held, mayStay, `${leader}: a tile lit at the end of turn ${turn - 1} is still drawn as turn ${turn} opens`);
      }
    }
  });

  it('keeps a living tile\'s birth turn and person when someone plants on it again', () => {
    // One person in a calm mood plants a block, a still life, at the same place each turn.
    const still = (turn: number) => ({ turn, cells: [{ agentId: 'calm', alive: true, mood: 'positive' }] });
    const place = new Map([['calm', { x: size.w / 2, y: size.h / 2 }]]);
    const field = tileFieldAt([still(1), still(2), still(3)], () => place, size, grid, GENERATIONS_PER_TURN);
    const lit = [...field.strength.keys()].filter(tile => field.strength[tile] > 0);
    assert.equal(lit.length, 4, 'one block of four tiles');
    for (const tile of lit) {
      assert.equal(field.bornTurn[tile], 1, 'born in the turn it was first planted');
      assert.equal(field.strength[tile], NEWEST_STRENGTH - 2, 'two turns old at turn 3');
      assert.equal(field.owner[tile], 'calm');
    }
  });

  it('draws an empty field for a run with no turns or a field with no size', () => {
    assert.equal(lit(tileFieldAt([], places, size, grid, 3)), 0);
    assert.equal(lit(tileFieldAt([...runs.values()][0], places, { w: 0, h: 0 }, grid, 3)), 0);
  });
});

describe('tileGridFor', () => {
  it('lays near-square tiles, and keeps a small field from running out of them', () => {
    assert.deepEqual(tileGridFor(588, 360), { cols: 16, rows: 10 });
    assert.deepEqual(tileGridFor(428, 400), { cols: 12, rows: 11 });
    assert.deepEqual(tileGridFor(40, 40), { cols: 6, rows: 4 });
    // Half a phone's width: smaller tiles, enough for a colony of 47.
    assert.deepEqual(tileGridFor(171, 224), { cols: 7, rows: 9 });
  });
});
