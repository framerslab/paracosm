import test from 'node:test';
import assert from 'node:assert/strict';
import { MOVE_MS, SHOWN_FADE, computeGridPositions, easeOut, fadesBetween, fieldPlaces, moveDuration, peopleMotion, placesBetween, reachableCells } from './gridPositions.js';
import { RUN_SPEEDS, TURN_STEP_MS } from '../../../hooks/useRunPlayhead.js';
import type { CellSnapshot, ClusterMode } from '../viz-types.js';

function cell(
  agentId: string,
  department = 'medical',
  overrides: Partial<CellSnapshot> = {},
): CellSnapshot {
  return {
    agentId,
    name: agentId,
    department,
    role: 'doctor',
    rank: 'junior',
    alive: true,
    marsborn: false,
    psychScore: 0.5,
    childrenIds: [],
    featured: false,
    mood: 'neutral',
    shortTermMemory: [],
    ...overrides,
  };
}

test('gridPositions: same (agentId, mode, w, h) produces identical coords', () => {
  const cells = [cell('a'), cell('b'), cell('c')];
  const mode: ClusterMode = 'departments';
  const a1 = computeGridPositions(cells, mode, 512, 320);
  const a2 = computeGridPositions(cells, mode, 512, 320);
  for (const c of cells) {
    assert.deepEqual(a1.get(c.agentId), a2.get(c.agentId), `stable pos for ${c.agentId}`);
  }
});

test('gridPositions: all positions fall within canvas bounds with 8px margin', () => {
  const cells = Array.from({ length: 40 }, (_, i) => cell(`c${i}`, i % 2 ? 'medical' : 'engineering'));
  const positions = computeGridPositions(cells, 'departments', 512, 320);
  for (const [, pos] of positions) {
    assert.ok(pos.x >= 8 && pos.x <= 512 - 8, `x in bounds: ${pos.x}`);
    assert.ok(pos.y >= 8 && pos.y <= 320 - 8, `y in bounds: ${pos.y}`);
  }
});

test('gridPositions: departments mode clusters same-dept colonists', () => {
  const medical = Array.from({ length: 5 }, (_, i) => cell(`m${i}`, 'medical'));
  const engineering = Array.from({ length: 5 }, (_, i) => cell(`e${i}`, 'engineering'));
  const positions = computeGridPositions([...medical, ...engineering], 'departments', 512, 320);
  const medAvg = medical.reduce(
    (acc, c) => {
      const p = positions.get(c.agentId)!;
      return { x: acc.x + p.x / medical.length, y: acc.y + p.y / medical.length };
    },
    { x: 0, y: 0 },
  );
  const engAvg = engineering.reduce(
    (acc, c) => {
      const p = positions.get(c.agentId)!;
      return { x: acc.x + p.x / engineering.length, y: acc.y + p.y / engineering.length };
    },
    { x: 0, y: 0 },
  );
  const centerDist = Math.hypot(medAvg.x - engAvg.x, medAvg.y - engAvg.y);
  assert.ok(
    centerDist > 80,
    `dept clusters separated by ${centerDist.toFixed(1)}px (med=${JSON.stringify(medAvg)}, eng=${JSON.stringify(engAvg)})`,
  );
});

test('gridPositions: age mode sorts young colonists above old (smaller y)', () => {
  const young = cell('young', 'medical', { age: 18 });
  const old = cell('old', 'medical', { age: 70 });
  const positions = computeGridPositions([young, old], 'age', 512, 320);
  assert.ok(positions.get('young')!.y < positions.get('old')!.y, 'young renders above old');
});

test('gridPositions: collision rate below 1% on 200-agent population', () => {
  const depts = ['medical', 'engineering', 'agriculture', 'psychology', 'governance'];
  const cells = Array.from({ length: 200 }, (_, i) => cell(`c${i}`, depts[i % depts.length]));
  const positions = computeGridPositions(cells, 'departments', 512, 320);
  let collisions = 0;
  const pairs = Array.from(positions.values());
  for (let i = 0; i < pairs.length; i++) {
    for (let j = i + 1; j < pairs.length; j++) {
      const dx = pairs[i].x - pairs[j].x;
      const dy = pairs[i].y - pairs[j].y;
      if (dx * dx + dy * dy < 4) collisions++;
    }
  }
  const totalPairs = (pairs.length * (pairs.length - 1)) / 2;
  const rate = collisions / totalPairs;
  assert.ok(rate < 0.01, `collision rate ${(rate * 100).toFixed(2)}% < 1%`);
});

test('between two turns a person who changed department is drawn on the way from their old place to their new one', () => {
  const before = [cell('a', 'medical'), cell('b', 'engineering'), cell('c', 'agriculture')];
  const after = [cell('a', 'engineering'), cell('b', 'engineering'), cell('c', 'agriculture')];
  const from = computeGridPositions(before, 'departments', 512, 320);
  const to = computeGridPositions(after, 'departments', 512, 320);
  const motion = peopleMotion(before, after, from, 100);
  const start = from.get('a')!;
  const end = to.get('a')!;
  assert.ok(Math.hypot(end.x - start.x, end.y - start.y) > 8, 'a moved between the two turns');
  assert.deepEqual(placesBetween(motion, to, 0).get('a'), start);
  assert.deepEqual(placesBetween(motion, to, 1).get('a'), end);
  const half = placesBetween(motion, to, 0.5).get('a')!;
  assert.ok(Math.abs(half.x - (start.x + end.x) / 2) < 1e-9 && Math.abs(half.y - (start.y + end.y) / 2) < 1e-9);
  assert.equal(motion.start, 100);
});

test('between two turns the newly born fade in at their place and the dead fade out at their old one', () => {
  const before = [cell('a'), cell('dies'), cell('gone')];
  const after = [cell('a'), cell('dies', 'medical', { alive: false }), cell('born', 'medical', { age: 0 })];
  const from = computeGridPositions(before, 'departments', 512, 320);
  const to = computeGridPositions(after, 'departments', 512, 320);
  const motion = peopleMotion(before, after, from, 0);
  assert.deepEqual([...motion.arriving], ['born']);
  assert.deepEqual(motion.leaving.map(c => [c.agentId, c.alive]), [['dies', true], ['gone', true]]);
  const drawn = placesBetween(motion, to, 0.4);
  assert.deepEqual(drawn.get('dies'), from.get('dies'), 'the dead stay at their old place while they fade');
  assert.deepEqual(drawn.get('gone'), from.get('gone'));
  assert.deepEqual(drawn.get('born'), to.get('born'), 'the born stand at their place while they fade in');
  const fades = fadesBetween(motion, 0.25);
  assert.equal(fades.get('born'), 0.25);
  assert.equal(fades.get('dies'), 0.75);
  assert.equal(fades.has('a'), false);
});

test('the move eases out and ends well inside a turn of about 6 s', () => {
  assert.equal(easeOut(0), 0);
  assert.equal(easeOut(1), 1);
  assert.equal(easeOut(2), 1);
  assert.ok(easeOut(0.5) > 0.5, 'ease-out: past halfway at half the time');
  assert.ok(MOVE_MS >= 1_000 && MOVE_MS <= 2_000);
});

test("at every speed of the speed key the move ends inside the turn's hold", () => {
  for (const speed of RUN_SPEEDS) {
    const hold = TURN_STEP_MS / speed;
    const duration = moveDuration(hold);
    assert.ok(duration <= hold * 0.6, `${speed}x: a ${duration} ms move inside a ${hold} ms hold`);
    assert.ok(duration <= MOVE_MS);
  }
  // At 4x a turn holds 1.5 s: the move takes 0.9 s, not MOVE_MS's 1.8 s.
  assert.equal(moveDuration(TURN_STEP_MS / 4), 900);
  assert.equal(moveDuration(TURN_STEP_MS), MOVE_MS);
  assert.equal(moveDuration(undefined), MOVE_MS);
  const before = [cell('a')];
  assert.equal(peopleMotion(before, before, computeGridPositions(before, 'departments', 512, 320), 0, 900).duration, 900);
});

test('a person faded below half while a move draws is not reached by a press or a hover', () => {
  const before = [cell('a'), cell('dies')];
  const after = [cell('a'), cell('dies', 'medical', { alive: false }), cell('born', 'medical', { age: 0 })];
  const motion = peopleMotion(before, after, computeGridPositions(before, 'departments', 512, 320), 0);
  const early = reachableCells(after, fadesBetween(motion, 0.2)).map(c => c.agentId);
  assert.deepEqual(early, ['a', 'dies'], 'the born are not yet seen at a fifth of the move');
  const late = reachableCells(after, fadesBetween(motion, 0.9)).map(c => c.agentId);
  assert.deepEqual(late, ['a', 'born'], 'the born are seen and the dead have faded by the end');
  // As drawn, the dead stand alive at their old place while they fade out: a press reaches them while they are seen.
  const drawn = [...after, ...motion.leaving];
  const leaving = reachableCells(drawn, fadesBetween(motion, 0.2)).filter(c => c.agentId === 'dies' && c.alive);
  assert.equal(leaving.length, 1, 'the dying person is reachable as drawn at a fifth of the move');
  assert.equal(reachableCells(drawn, fadesBetween(motion, 0.9)).some(c => c.agentId === 'dies'), false);
  assert.deepEqual(reachableCells(after, undefined).map(c => c.agentId), ['a', 'dies', 'born'], 'with no move every person is reached');
  assert.equal(SHOWN_FADE, 0.5);
});

test("fieldPlaces: a run view's departments spread over a wide field's whole width, inside its edges", () => {
  const cells = Array.from({ length: 36 }, (_, i) => cell(`p${i}`, ['medical', 'engineering', 'agriculture', 'science', 'psychology', 'administration'][i % 6]));
  const reach = (places: Map<string, { x: number; y: number }>) => {
    const xs = [...places.values()].map(place => place.x);
    return Math.max(...xs) - Math.min(...xs);
  };
  const wide = fieldPlaces(cells, 640, 250);
  assert.ok(reach(wide) > 1.8 * reach(computeGridPositions(cells, 'departments', 640, 250)));
  for (const { x, y } of wide.values()) assert.ok(x >= 14 && x <= 626 && y >= 14 && y <= 236, `${x}, ${y} stands inside`);
  assert.deepEqual(fieldPlaces(cells, 400, 400).get('p3'), computeGridPositions(cells, 'departments', 400, 400).get('p3'));
  assert.equal(fieldPlaces(cells, 0, 0).size, cells.length);
});
