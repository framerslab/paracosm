import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TURN_MS, itemsOf, namedOnSide, placePeople, tileTurns } from './homeRun';
import { buildLandingReplay, type ReplayPerson, type SavedRun } from './replayDigest';
import { computeGameState } from '../hooks/useGameState';
import type { SimEvent } from '../hooks/useSSE';
import { buildVizSnapshots } from '../components/viz/useVizSnapshots';
import { createFieldCrowd } from '../components/viz/grid/fieldCrowd';

const scenarios = fileURLToPath(new URL('../../../../scenarios/', import.meta.url));
const digest = buildLandingReplay(
  JSON.parse(readFileSync(new URL('./pinned-run.json', import.meta.url), 'utf-8')) as SavedRun,
  readdirSync(scenarios).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(scenarios + name, 'utf-8')) as unknown),
);
const key = (person: ReplayPerson) => `${person[0]}:${person[1]}`;

/** The same saved run as Watch reads it: its events as the page's state takes them. */
const saved = JSON.parse(readFileSync(new URL('./pinned-run.json', import.meta.url), 'utf-8')) as SavedRun;
const watchEvents = saved.events.flatMap((entry): SimEvent[] => entry.event === 'sim' ? [entry.data as SimEvent]
  : entry.event === 'status' ? [{ type: 'status', leader: '', data: entry.data as Record<string, unknown> } as SimEvent] : []);

describe('the people a field names', () => {
  it('names the same people on the home page and on Watch at every turn of the saved run, three at most', () => {
    const state = computeGameState(watchEvents, true);
    const snapshots = buildVizSnapshots(state);
    const colonies = state.actorIds.slice(0, 2).map(id => snapshots[id]);
    const crowd = createFieldCrowd(colonies);
    for (const side of [0, 1] as const) {
      for (const turn of colonies[side]) {
        const index = digest.frames.findIndex(frame => frame.turn === turn.turn) + 1;
        assert.ok(index > 0, `the home page plays turn ${turn.turn}`);
        const onWatch = crowd[side].marked(turn).cells.filter(cell => cell.featured).map(cell => cell.name);
        const onHome = namedOnSide(digest, index, side).map(person => digest.names[person]);
        assert.deepEqual(onHome, onWatch, `leader ${side + 1}, turn ${turn.turn}`);
        assert.ok(onWatch.length > 0 && onWatch.length <= 3, `leader ${side + 1}, turn ${turn.turn}: ${onWatch.join(', ')}`);
      }
    }
  });
});

describe('placePeople', () => {
  it('stands every living person of a turn inside the field, no two of them on each other', () => {
    for (const [w, h] of [[588, 320], [358, 300], [288, 300]]) {
      const { places, cols, rows } = placePeople(digest, w, h);
      for (const people of [digest.start.people, ...digest.frames.flatMap(frame => frame.sides.map(side => side.people))]) {
        const spots = people.filter(person => person[2] === 1).map(person => places.get(key(person))!);
        for (const spot of spots) assert.ok(spot.x > 0 && spot.x < w && spot.y > 0 && spot.y < h, `${w} by ${h}: inside the field`);
        for (const [i, one] of spots.entries()) {
          for (const other of spots.slice(i + 1)) {
            assert.ok(Math.hypot(one.x - other.x, one.y - other.y) >= 12, `${w} by ${h} (${cols} by ${rows} tiles): two people stand apart`);
          }
        }
      }
    }
  });

  it('sets tiles aside for a name that nobody alive with that person stands on', () => {
    for (const [w, h, most] of [[588, 345, 5], [476, 340, 2], [348, 340, 1], [358, 280, 1]]) {
      const { places, names, stands: { cols, rows } } = placePeople(digest, w, h);
      assert.ok(names.size >= most, `${w} by ${h}: room for ${names.size} names`);
      for (const people of [digest.start.people, ...digest.frames.flatMap(frame => frame.sides.map(side => side.people))]) {
        const living = people.filter(person => person[2] === 1);
        const standing = new Map(living.map(person => {
          const spot = places.get(key(person))!;
          return [Math.floor(spot.y / h * rows) * cols + Math.floor(spot.x / w * cols), digest.names[person[0]]];
        }));
        for (const person of living) {
          for (const tile of names.get(key(person))?.tiles ?? []) assert.equal(standing.get(tile), undefined, `${w} by ${h}: ${digest.names[person[0]]}'s name`);
        }
      }
    }
  });

  it('keeps a person who serves in one department in one place', () => {
    const first = placePeople(digest, 588, 320).places;
    const again = placePeople(digest, 588, 320).places;
    assert.deepEqual([...first], [...again]);
  });
});

describe('tileTurns', () => {
  it('gives each colony its turns from the start both share, with the moods the run recorded', () => {
    for (const side of [0, 1] as const) {
      const turns = tileTurns(digest, side);
      assert.deepEqual(turns.map(turn => turn.turn), [0, 1, 2, 3, 4, 5, 6]);
      assert.ok(turns[2].cells.every(person => person.mood !== ''));
    }
    assert.deepEqual(tileTurns(digest, 0)[0], tileTurns(digest, 1)[0]);
  });
});

describe('itemsOf', () => {
  it('brings a turn’s crises first and then its trace in the recorded order, with time left to read', () => {
    for (let index = 1; index <= digest.turns; index += 1) {
      const items = itemsOf(digest, index);
      assert.deepEqual(items.slice(0, 2).map(item => item.kind), ['crisis', 'crisis']);
      assert.equal(items.length, digest.frames[index - 1].trace.length + 2);
      // After the two crises, the turn's trace in the order the run recorded it.
      assert.deepEqual(items.slice(2).map(({ id: _id, turn: _turn, at: _at, ...item }) => item), digest.frames[index - 1].trace);
      assert.equal(new Set(items.map(item => item.id)).size, items.length);
      items.reduce((before, item) => {
        assert.ok(item.at >= before.at, 'each arrives after the one before it');
        return item;
      });
      assert.ok(items.at(-1)!.at <= TURN_MS - 3_000, 'three seconds or more are left to read the turn');
    }
    assert.deepEqual(itemsOf(digest, 0), []);
  });
});
