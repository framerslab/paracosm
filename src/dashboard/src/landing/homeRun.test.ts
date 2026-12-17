import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GENERATIONS_PER_TURN, MOVE_MS, START_MS, TILE_FADE_MS, TILE_STEPS, TURN_MS, countedValue, stepSince, itemsOf, nameRoom, namedOnSide, peopleOfNoteIn, placePeople, shownGeneration, shownShare, stillFieldOf, tileTurns } from './homeRun';
import { buildLandingReplay, type ReplayPerson, type SavedRun } from './replayDigest';
import { computeGameState } from '../hooks/useGameState';
import type { SimEvent } from '../hooks/useSSE';
import { buildVizSnapshots } from '../components/viz/useVizSnapshots';
import { createFieldCrowd } from '../components/viz/grid/fieldCrowd';

const scenarios = fileURLToPath(new URL('../../../../scenarios/', import.meta.url));
const scenarioFiles = readdirSync(scenarios).filter(name => name.endsWith('.json')).map(name => JSON.parse(readFileSync(scenarios + name, 'utf-8')) as unknown);
const digest = buildLandingReplay(
  JSON.parse(readFileSync(new URL('./pinned-run.json', import.meta.url), 'utf-8')) as SavedRun,
  scenarioFiles,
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

describe('the people of note', () => {
  it("refuses a run whose leaders have different people of note: the home page's one list could not name them as Watch does", () => {
    const changed = structuredClone(saved);
    const first = changed.events.map(entry => entry.data as { type?: string; leader?: string; data?: { turn?: number; agents?: Array<{ agentId: string; featured?: boolean }> } })
      .find(data => data?.type === 'systems_snapshot' && data.leader === 'Dietrich Voss' && data.data?.turn === 1);
    assert.ok(first?.data?.agents?.some(agent => agent.agentId === 'col-dr-yuki-tanaka' && agent.featured), 'Dietrich Voss features Dr. Yuki Tanaka at turn 1');
    for (const agent of first?.data?.agents ?? []) if (agent.agentId === 'col-dr-yuki-tanaka') agent.featured = false;
    assert.throws(() => buildLandingReplay(changed, scenarioFiles), /has different people of note in its leaders’ timelines/);
  });

  it('names a person named in place of one who died on a field too small to set room aside for them, on the side with more of the field', () => {
    const { names, places, w } = placePeople(digest, 358, 280);
    const ofNote = peopleOfNoteIn(digest);
    const without = digest.start.people.filter(person => ofNote.includes(person[0]) && !names.has(key(person)));
    assert.ok(without.length > 0, 'the small field sets room aside for fewer than all five people of note');
    for (const person of without) {
      const place = places.get(key(person))!;
      assert.deepEqual(nameRoom({ w, names }, person, place), { way: place.x < w / 2 ? 1 : -1, tiles: [] }, digest.names[person[0]]);
    }
    const kept = digest.start.people.find(person => names.has(key(person)))!;
    assert.equal(nameRoom({ w, names }, kept, places.get(key(kept))!), names.get(key(kept)));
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

describe('stillFieldOf', () => {
  it('stands every person alive in the shared start and in each colony at the last turn, over tiles of their own', () => {
    const last = digest.frames[digest.frames.length - 1];
    for (const [which, people] of [['start', digest.start.people], [0, last.sides[0].people], [1, last.sides[1].people]] as const) {
      const still = stillFieldOf(digest, which, 300, 180);
      const alive = people.filter(person => person[2] === 1).length;
      assert.equal(still.people.length, alive, `${which}: every person alive stands on the field`);
      for (const place of still.people) assert.ok(place.x > 0 && place.x < 300 && place.y > 0 && place.y < 180, `${which}: inside the field`);
      assert.ok(still.field.strength.some(strength => strength > 0), `${which}: the field has tiles`);
    }
  });
});

describe('the field and its figures move together', () => {
  it('changes the tiles a few times a turn, while people cross, then holds them for reading', () => {
    const shown = new Set<number>();
    for (let at = 0; at < TURN_MS; at += 50) shown.add(shownGeneration(1, at, false));
    assert.equal(shown.size, TILE_STEPS, `${[...shown].join(', ')}: ${TILE_STEPS} steps, the first as the turn opens`);
    assert.equal(shownGeneration(1, 0, false), GENERATIONS_PER_TURN / TILE_STEPS, 'the first step starts with the turn');
    assert.equal(shownGeneration(1, MOVE_MS, false), GENERATIONS_PER_TURN, 'the field is whole once people have arrived');
    assert.equal(shownGeneration(1, TURN_MS - 1, false), GENERATIONS_PER_TURN);
    assert.ok(MOVE_MS / TILE_STEPS >= 1_200, 'a step stays long enough to see');
    assert.equal(shownGeneration(3, 100, true), GENERATIONS_PER_TURN, 'a held moment shows the turn as it ends');
    // The last step has faded in by MOVE_MS, and nothing fades in again while the turn holds.
    for (let at = MOVE_MS; at < TURN_MS; at += 50) {
      assert.equal(shownGeneration(1, at, false), GENERATIONS_PER_TURN, `${at} ms`);
      assert.ok(stepSince(1, at) >= TILE_FADE_MS, `${at} ms: no fade in the hold`);
    }
    for (let at = 0; at < MOVE_MS; at += 50) assert.ok(stepSince(1, at) < (MOVE_MS - TILE_FADE_MS) / (TILE_STEPS - 1), `${at} ms`);
    assert.equal(stepSince(1, 0), 0, 'a turn opens fading in from the field the turn before ended on');
  });

  it('opens turn 0 grown and whole before it hands over', () => {
    assert.ok(shownGeneration(0, 0, false) >= GENERATIONS_PER_TURN / 2);
    assert.equal(shownGeneration(0, START_MS - 1, false), GENERATIONS_PER_TURN);
    assert.ok(stepSince(0, START_MS - 1) >= TILE_FADE_MS, 'its last step has faded in before turn 1');
  });

  it('counts the figures by the share of the field shown, and stops with it', () => {
    let before = -1;
    for (let at = 0; at < TURN_MS; at += 50) {
      const share = shownShare(shownGeneration(1, at, false), 1);
      assert.ok(share >= before, 'a figure never counts back');
      before = share;
    }
    assert.equal(shownShare(0, 1), 0, 'the turn opens on the figures of the turn before');
    assert.equal(shownShare(GENERATIONS_PER_TURN, 1), 1);
    assert.ok(shownShare(GENERATIONS_PER_TURN, 0) < 1, 'a step still fading in has not finished its count');
  });

  it('keeps a figure to the places its two ends are written with', () => {
    for (let share = 0; share <= 1; share += 0.05) {
      const people = countedValue(30, 38, share);
      assert.equal(people, Math.round(people), `${people} people at ${share.toFixed(2)}`);
    }
    assert.equal(countedValue(85, 94.9, 0.25), 87.5);
    assert.equal(countedValue(20.1, 45.6, 0.2), 25.2);
    assert.equal(countedValue(30, 38, 0), 30);
    assert.equal(countedValue(30, 38, 1), 38);
  });
});
