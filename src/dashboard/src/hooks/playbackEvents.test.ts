import test from 'node:test';
import assert from 'node:assert/strict';
import { noneWatched, pairPlaybackIdentity, restoreAsk, stepPlayback, type PlaybackSource, type PlaybackView, type Watched } from './playbackEvents.js';

const RUN = 'recording:1';

function view(over: Partial<PlaybackView>): PlaybackView {
  return {
    identity: RUN, shown: true, held: false, mode: 'follow', selected: 1, speed: 1, verdict: true,
    startedByAddress: false, source: null, now: 1_000, ...over,
  };
}

/** Runs renders one after another and gathers the events each sends, by name and fields. */
function play(views: PlaybackView[], arrival: () => PlaybackSource = () => 'link'): { sent: string[]; watched: Watched } {
  let watched = noneWatched();
  const sent: string[] = [];
  for (const each of views) {
    const { next, events } = stepPlayback(watched, each, arrival);
    watched = next;
    for (const event of events) sent.push(`${event.name} ${JSON.stringify(event.fields)}`);
  }
  return { sent, watched };
}

test('a run kept in this browser and restored to play counts no verdict from the render before its turn 1', () => {
  const { sent } = play([
    // The restored run lands on its verdict, and the restore asks for turn 1 before the page paints.
    view({ selected: 'end', held: true }),
    view({ mode: 'replay', selected: 1, source: 'library', now: 1_100 }),
  ]);
  assert.deepEqual(sent, [
    'replay_played {"source":"library","speed":"1"}',
    'turn_reached {"turn":"1","seconds":"0_15"}',
  ]);
});

test('the verdict is counted when playback reaches it, once', () => {
  const { sent } = play([
    view({ mode: 'replay', selected: 1, source: 'library' }),
    view({ mode: 'replay', selected: 2, now: 7_000 }),
    view({ mode: 'follow', selected: 'end', now: 13_000 }),
    view({ mode: 'follow', selected: 'end', now: 14_000 }),
  ]);
  assert.deepEqual(sent.filter(line => line.startsWith('verdict_seen')), ['verdict_seen {}']);
});

test('leaving Watch and coming back to the same run reports no turn or verdict again', () => {
  const { sent } = play([
    view({ mode: 'follow', selected: 2, now: 1_000 }),
    view({ mode: 'follow', selected: 'end', now: 2_000 }),
    // Another tab is open: Watch is hidden, the run stays.
    view({ shown: false, selected: 'end', now: 3_000 }),
    view({ shown: true, selected: 'end', now: 4_000 }),
    view({ shown: true, selected: 2, now: 5_000 }),
  ]);
  assert.deepEqual(sent, ['turn_reached {"turn":"2","seconds":"0_15"}', 'verdict_seen {}']);
});

test('another run starts its milestones again', () => {
  const { sent } = play([
    view({ selected: 'end' }),
    view({ identity: 'recording:2', selected: 'end', now: 2_000 }),
  ]);
  assert.deepEqual(sent, ['verdict_seen {}', 'verdict_seen {}']);
});

test('seconds watched run from when the run first came on screen, not from when it loaded behind another tab', () => {
  const { sent } = play([
    view({ shown: false, selected: 1, now: 0 }),
    view({ shown: true, selected: 1, now: 100_000 }),
    view({ shown: true, selected: 2, now: 106_000 }),
  ]);
  assert.deepEqual(sent, ['turn_reached {"turn":"1","seconds":"0_15"}', 'turn_reached {"turn":"2","seconds":"0_15"}']);
});

test('playback the address started by itself names where it was opened from; a key pressed first names the key', () => {
  const byAddress = play([view({ mode: 'hold', selected: 1 }), view({ mode: 'replay', selected: 1, startedByAddress: true })], () => 'home');
  assert.equal(byAddress.sent[1], 'replay_played {"source":"home","speed":"1"}');
  const byKey = play([view({ mode: 'hold', selected: 1 }), view({ mode: 'replay', selected: 1, startedByAddress: false, speed: 2 })], () => 'home');
  assert.equal(byKey.sent[1], 'replay_played {"source":"key","speed":"2"}');
});

test('Watch it again from the verdict is counted as again', () => {
  const { sent } = play([view({ selected: 'end' }), view({ mode: 'replay', selected: 1 })]);
  assert.equal(sent[1], 'replay_played {"source":"again","speed":"1"}');
});

test('playback started while Watch is hidden sends nothing, and coming back while it plays sends no start', () => {
  const { sent } = play([
    view({ shown: false, mode: 'hold', selected: 1 }),
    view({ shown: false, mode: 'replay', selected: 1 }),
    view({ shown: true, mode: 'replay', selected: 2, now: 7_000 }),
  ]);
  assert.deepEqual(sent, ['turn_reached {"turn":"2","seconds":"0_15"}']);
});

test('two runs restored one after the other over a saved replay are two runs, and each reports its own verdict', () => {
  // The address still names the replay both were loaded over; the second load counts one more run.
  const first = pairPlaybackIdentity(null, null, 2);
  const second = pairPlaybackIdentity(null, null, 3);
  assert.notEqual(first, second);
  assert.equal(pairPlaybackIdentity(null, 'saved-1', 1), 'replay:saved-1');
  assert.equal(pairPlaybackIdentity('live-7', null, 3), 'live-7');
  const { sent } = play([
    view({ identity: first, mode: 'replay', selected: 1 }),
    view({ identity: first, mode: 'hold', selected: 'end', now: 40_000 }),
    view({ identity: second, mode: 'replay', selected: 1, now: 41_000 }),
    view({ identity: second, mode: 'hold', selected: 'end', now: 80_000 }),
  ]);
  assert.equal(sent.filter(each => each.startsWith('verdict_seen')).length, 2);
  assert.equal(sent.filter(each => each.startsWith('turn_reached {"turn":"1"')).length, 2);
});

test("the Library's ask to play a restored run from turn 1 ends with that run and never restarts the live run after it", () => {
  // Asked for the third loaded run: it has not come yet.
  assert.equal(restoreAsk(3, 2, 'live-1', false, false), 'wait');
  // It came, a pair whose turns are all in: play it from turn 1.
  assert.equal(restoreAsk(3, 3, null, true, true), 'play');
  // It came as a run of three colonies, which never plays as a pair: the ask waits while it is shown.
  assert.equal(restoreAsk(3, 3, null, false, false), 'wait');
  // A live run takes its place without loading a run: the ask ends before that run completes.
  assert.equal(restoreAsk(3, 3, 'live-2', false, true), 'end');
  assert.equal(restoreAsk(3, 3, 'live-2', true, true), 'end');
  // A run loaded after it ends the ask too.
  assert.equal(restoreAsk(3, 4, null, true, true), 'end');
});
