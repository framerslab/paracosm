/**
 * A run the live feed opens before GET /scenario answers waits for the
 * page's scenario. Shown at once, a run in another scenario drew on Watch
 * and Reports and was dropped a moment later. Its frames wait in the order
 * the server sent them, and nothing of the feed overtakes them.
 *
 * A saved run waits for its last frame: the page draws it once, whole.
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
  hold.start('scenario');
  hold.take(frame(seen, 'active_scenario'));
  hold.take(frame(seen, 'status'));
  hold.take(frame(seen, 'complete'));
  hold.take(frame(seen, 'replay_done'));
  assert.deepEqual(seen, [], 'nothing of the run reaches the page while it waits');
  assert.equal(hold.holding, true);

  hold.release('scenario');
  assert.deepEqual(seen, ['active_scenario', 'status', 'complete', 'replay_done']);
  assert.equal(hold.holding, false);

  hold.take(frame(seen, 'sim'));
  assert.equal(seen.at(-1), 'sim', 'a frame after the release runs as it arrives');
});

test('a second start keeps the frames that already wait', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start('scenario');
  hold.take(frame(seen, 'first run'));
  hold.start('scenario');
  hold.take(frame(seen, 'second run'));
  hold.release('scenario');
  assert.deepEqual(seen, ['first run', 'second run']);
});

test('a release with nothing waiting does nothing, and so does a second one', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.release('scenario');
  hold.start('scenario');
  hold.take(frame(seen, 'active_scenario'));
  hold.release('scenario');
  hold.release('scenario');
  assert.deepEqual(seen, ['active_scenario']);
});

test('a drop forgets the waiting frames and lets later ones through', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start('scenario');
  hold.take(frame(seen, 'frame of the connection that ended'));
  hold.drop();
  assert.equal(hold.holding, false);
  hold.release('scenario');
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
    hold.start('scenario');
    hold.take(() => { throw new Error('bad frame'); });
    hold.take(frame(seen, 'complete'));
    hold.release('scenario');
  } finally {
    console.error = report;
  }
  assert.deepEqual(seen, ['complete']);
  assert.equal(reported.length, 1, 'the failed frame is reported once');
});

test('a frame taken while the waiting frames run does not wait', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start('scenario');
  hold.take(() => {
    seen.push('run_cleared');
    // The frame's own work lets the feed through again, as a clear does.
    hold.release('scenario');
    hold.take(frame(seen, 'taken inside'));
  });
  hold.take(frame(seen, 'replay_done'));
  hold.release('scenario');
  assert.deepEqual(seen, ['run_cleared', 'taken inside', 'replay_done']);
});

test('a saved run waits for its last frame, and the page\'s scenario lets none of it through', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start('whole');
  for (const name of ['active_scenario', 'status', 'turn 1', 'turn 2']) hold.take(frame(seen, name));
  hold.release('scenario');
  assert.deepEqual(seen, [], 'half a run is not drawn when the scenario answers');
  assert.equal(hold.holding, true);

  hold.take(frame(seen, 'complete'));
  hold.take(frame(seen, 'replay_done'));
  hold.release('whole');
  assert.deepEqual(seen, ['active_scenario', 'status', 'turn 1', 'turn 2', 'complete', 'replay_done']);
  assert.equal(hold.holding, false);
});

test('a saved run that broke off is dropped, and its next replay waits for its own end', () => {
  const hold = createFeedHold();
  const seen: string[] = [];
  hold.start('whole');
  hold.take(frame(seen, 'turn 1 of the replay that broke off'));
  hold.drop();
  hold.start('whole');
  hold.take(frame(seen, 'turn 1'));
  assert.deepEqual(seen, []);
  hold.release('whole');
  assert.deepEqual(seen, ['turn 1']);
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
