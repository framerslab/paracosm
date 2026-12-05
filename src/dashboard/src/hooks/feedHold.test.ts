/**
 * A run the live feed opens before GET /scenario answers waits for the
 * page's scenario. Shown at once, a run in another scenario drew on Watch
 * and Reports and was dropped a moment later. Its frames wait in the order
 * the server sent them, and nothing of the feed overtakes them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeedHold, opensRunToJudge } from './feedHold';

/** A frame that writes its name into `seen` when it runs. */
const frame = (seen: string[], name: string) => () => { seen.push(name); };

test('a frame runs as it arrives while nothing waits', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.take(frame(seen, 'status'));
  assert.deepEqual(seen, ['status']);
  assert.equal(hold.holding, false);
});

test('frames wait from the start of a hold and run in the order they came', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start();
  hold.take(frame(seen, 'active_scenario'));
  hold.take(frame(seen, 'status'));
  hold.take(frame(seen, 'complete'));
  hold.take(frame(seen, 'replay_done'));
  assert.deepEqual(seen, [], 'nothing of the run reaches the page while it waits');
  assert.equal(hold.holding, true);

  hold.release();
  assert.deepEqual(seen, ['active_scenario', 'status', 'complete', 'replay_done']);
  assert.equal(hold.holding, false);

  hold.take(frame(seen, 'sim'));
  assert.equal(seen.at(-1), 'sim', 'a frame after the release runs as it arrives');
});

test('a second start keeps the frames that already wait', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start();
  hold.take(frame(seen, 'first run'));
  hold.start();
  hold.take(frame(seen, 'second run'));
  hold.release();
  assert.deepEqual(seen, ['first run', 'second run']);
});

test('a release with nothing waiting does nothing, and so does a second one', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.release();
  hold.start();
  hold.take(frame(seen, 'active_scenario'));
  hold.release();
  hold.release();
  assert.deepEqual(seen, ['active_scenario']);
});

test('a drop forgets the waiting frames and lets later ones through', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start();
  hold.take(frame(seen, 'frame of the connection that ended'));
  hold.drop();
  assert.equal(hold.holding, false);
  hold.release();
  hold.take(frame(seen, 'frame of the next connection'));
  assert.deepEqual(seen, ['frame of the next connection']);
});

test('a waiting frame that throws does not stop the frames behind it', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  const reported: unknown[] = [];
  const report = console.error;
  console.error = (...said: unknown[]) => { reported.push(said); };
  try {
    hold.start();
    hold.take(() => { throw new Error('bad frame'); });
    hold.take(frame(seen, 'complete'));
    hold.release();
  } finally {
    console.error = report;
  }
  assert.deepEqual(seen, ['complete']);
  assert.equal(reported.length, 1, 'the failed frame is reported once');
});

test('a frame taken while the waiting frames run does not wait', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start();
  hold.take(() => {
    seen.push('run_cleared');
    // The frame's own work lets the feed through again, as a clear does.
    hold.release();
    hold.take(frame(seen, 'taken inside'));
  });
  hold.take(frame(seen, 'replay_done'));
  hold.release();
  assert.deepEqual(seen, ['run_cleared', 'taken inside', 'replay_done']);
});

test('a run that names its scenario has to be judged, the page\'s own run and an unnamed run do not', () => {
  const opening = (data: unknown) => JSON.stringify(data);
  assert.equal(opensRunToJudge(opening({ id: 'atlas-lab', runKey: 'run-1' }), null), true);
  assert.equal(opensRunToJudge(opening({ id: 'atlas-lab', runKey: 'run-1' }), 'run-2'), true);
  assert.equal(opensRunToJudge(opening({ id: 'atlas-lab' }), null), true, 'a run with no key is still judged by its scenario');
  assert.equal(opensRunToJudge(opening({ id: 'atlas-lab', runKey: 'run-1' }), 'run-1'), false, 'the run this page started');
  assert.equal(opensRunToJudge(opening({ runKey: 'run-1' }), null), false, 'a run from before runs named their scenario');
  assert.equal(opensRunToJudge(opening({ id: 7 }), null), false);
  assert.equal(opensRunToJudge(opening(null), null), false);
  assert.equal(opensRunToJudge(opening('atlas-lab'), null), false);
  assert.equal(opensRunToJudge('{ not json', null), false);
  assert.equal(opensRunToJudge(undefined, null), false);
});

/** A clock the hold's time limit runs on: `fire()` runs the scheduled release. */
function fakeClock() {
  const timers = new Map<number, { run: () => void; ms: number }>();
  let next = 1;
  return {
    schedule: (run: () => void, ms: number) => {
      const id = next++;
      timers.set(id, { run, ms });
      return id;
    },
    cancel: (id: unknown) => { timers.delete(id as number); },
    pending: () => [...timers.values()].map(timer => timer.ms),
    fire: () => {
      const due = [...timers.values()];
      timers.clear();
      for (const timer of due) timer.run();
    },
  };
}

test('frames that wait longer than the time limit run, so a scenario that never answers does not keep the run off the page', () => {
  const clock = fakeClock();
  const hold = createFeedHold({ limitMs: 8_000, schedule: clock.schedule, cancel: clock.cancel });
  const seen: string[] = [];
  hold.start();
  assert.deepEqual(clock.pending(), [8_000], 'the limit starts with the hold');
  hold.take(frame(seen, 'active_scenario'));
  hold.take(frame(seen, 'replay_done'));
  assert.deepEqual(seen, []);

  clock.fire();
  assert.deepEqual(seen, ['active_scenario', 'replay_done']);
  assert.equal(hold.holding, false);
  hold.take(frame(seen, 'sim'));
  assert.equal(seen.at(-1), 'sim', 'a frame after the limit runs as it arrives');
});

test('a release or a drop ends the time limit, and a second start does not add one', () => {
  const clock = fakeClock();
  const hold = createFeedHold({ limitMs: 8_000, schedule: clock.schedule, cancel: clock.cancel });
  hold.start();
  hold.start();
  assert.equal(clock.pending().length, 1);
  hold.release();
  assert.deepEqual(clock.pending(), []);
  hold.start();
  hold.drop();
  assert.deepEqual(clock.pending(), []);
});
