import { useEffect, useRef, type MutableRefObject } from 'react';
import { sendEvent } from '../analytics/send';
import { noneWatched, stepPlayback, type PlaybackSource } from './playbackEvents';
import type { RunPlayhead } from './useRunPlayhead';

/**
 * Where an address that plays by itself (`watchPlay=1`) was opened from: the
 * home page, the Library's Watch key, or a link from anywhere else.
 */
function arrival(): PlaybackSource {
  try {
    const from = new URL(document.referrer);
    if (from.origin !== window.location.origin) return 'link';
    if (from.pathname === '/') return 'home';
    if (from.searchParams.get('tab') === 'library') return 'library';
  } catch {
    // No referrer: a link typed, pasted or opened from another app.
  }
  return 'link';
}

/**
 * The analytics of a run playing on Watch, through the fixed contract of
 * src/analytics/first-screen-events.ts (the rules are `stepPlayback` in
 * playbackEvents.ts): `replay_played` when playback starts, with how it
 * started (by itself from the address, by the play key, or again from the
 * verdict) and its speed; `turn_reached` for each turn Watch shows, with the
 * seconds watched since the run first came on screen, in ranges;
 * `verdict_seen` once when Watch shows the run's verdict.
 *
 * @param identity The pair run, null while the page holds none. A run's
 *   milestones last while Watch is hidden and start again for another run.
 * @param shown Watch shows the run now.
 * @param source When set, names how the next playback started (a run kept in
 *   this browser that the Library's Watch key plays); used once.
 * @param held A restore that plays the run from turn 1 is about to start:
 *   nothing the playhead holds until then is reported.
 */
export function usePlaybackEvents(playhead: RunPlayhead, identity: string | null, shown: boolean, verdict: boolean,
  source?: MutableRefObject<'library' | null>, held = false): void {
  const watched = useRef(noneWatched());
  const { mode, selected, speed, startedByAddress } = playhead;

  useEffect(() => {
    const { next, events, sourceTaken } = stepPlayback(watched.current, {
      identity, shown, held, mode, selected, speed, verdict, startedByAddress, source: source?.current ?? null, now: performance.now(),
    }, arrival);
    watched.current = next;
    if (sourceTaken && source) source.current = null;
    for (const event of events) sendEvent(event.name, event.fields);
  }, [identity, shown, held, mode, selected, speed, verdict, startedByAddress]);
}
