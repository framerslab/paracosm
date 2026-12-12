import { useEffect, useRef, type MutableRefObject } from 'react';
import { sendEvent } from '../analytics/send';
import { turnBucket, watchedBucket } from '../../../analytics/first-screen-events.js';
import { watchPlayFromHref, type WatchTurn } from '../tab-routing';
import type { RunPlayhead } from './useRunPlayhead';

type Source = 'library' | 'link' | 'home' | 'key' | 'again';

/**
 * Where an address that plays by itself (`watchPlay=1`) was opened from: the
 * home page, the Library's Watch key, or a link from anywhere else.
 */
function arrival(): Source {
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

interface Watched {
  identity: string | null;
  /** When the run came on screen on Watch, from the page's clock. */
  since: number;
  turns: Set<number>;
  verdict: boolean;
  mode: RunPlayhead['mode'];
  selected: WatchTurn | null;
}

/**
 * The analytics of a run playing on Watch, through the fixed contract of
 * src/analytics/first-screen-events.ts: `replay_played` when playback starts,
 * with how it started (by itself from the address, by the play key, or again
 * from the verdict) and its speed; `turn_reached` for each turn it shows, with
 * the seconds watched since the run came on screen, in ranges; `verdict_seen`
 * once when it shows the run's verdict. `identity` is null while Watch shows
 * no pair run. `source`, when set, names how the next playback started (a run
 * kept in this browser that the Library's Watch key plays) and is used once.
 */
export function usePlaybackEvents(playhead: RunPlayhead, identity: string | null, verdict: boolean,
  source?: MutableRefObject<'library' | null>): void {
  // The page opened on an address that asks to play: its first playback started by itself.
  const addressPlay = useRef(typeof window !== 'undefined' && watchPlayFromHref(window.location.href));
  const watched = useRef<Watched>({ identity: null, since: 0, turns: new Set(), verdict: false, mode: 'follow', selected: null });
  const { mode, selected, speed } = playhead;

  useEffect(() => {
    const now = performance.now();
    if (watched.current.identity !== identity) {
      watched.current = { identity, since: now, turns: new Set(), verdict: false, mode, selected };
    }
    const seen = watched.current;
    if (!identity) return;
    if (mode === 'replay' && seen.mode !== 'replay') {
      const from: Source = source?.current ?? (addressPlay.current ? arrival() : seen.selected === 'end' ? 'again' : 'key');
      if (source) source.current = null;
      addressPlay.current = false;
      sendEvent('replay_played', { source: from, speed: String(speed) });
    }
    if (typeof selected === 'number' && !seen.turns.has(selected)) {
      seen.turns.add(selected);
      const turn = turnBucket(selected);
      const seconds = watchedBucket((now - seen.since) / 1000);
      if (turn && seconds) sendEvent('turn_reached', { turn, seconds });
    }
    if (selected === 'end' && verdict && !seen.verdict) {
      seen.verdict = true;
      sendEvent('verdict_seen', {});
    }
    seen.mode = mode;
    seen.selected = selected;
  }, [identity, mode, selected, speed, verdict]);
}
