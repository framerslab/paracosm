/**
 * The dashboard's one loading rule and its placeholder.
 *
 * A view that waits for its content shows nothing but its frame for the
 * first {@link PLACEHOLDER_DELAY_MS} milliseconds: a load that answers in
 * that time never flashes a placeholder. After that it shows a placeholder
 * drawn in the content's own layout, still and in the page's quiet tone,
 * so the content lands in the same boxes. The content that replaces a
 * placeholder fades in over {@link REVEAL_MS} milliseconds (no fade under
 * reduced motion). A load that fails, or that is still waiting after
 * {@link LOAD_STALL_MS} milliseconds, shows a short status line and a
 * Retry key in place of the placeholder.
 *
 * @module paracosm/dashboard/components/shared/Loading
 */
import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import styles from './Loading.module.scss';

/** How long a view shows only its frame before its placeholder appears. */
export const PLACEHOLDER_DELAY_MS = 400;
/** How long the content's fade over its placeholder lasts. */
export const REVEAL_MS = 150;
/** How long a load may wait before it counts as stalled. */
export const LOAD_STALL_MS = 15_000;
/** The key of the status line a failed or stalled load shows. */
export const RETRY = 'Retry';
/** The Retry key's label while the retry is under way. */
export const RETRYING = 'Retrying…';

/**
 * Where a load stands: `frame` (only the view's frame shows), `placeholder`
 * (the content's shape shows) or `stalled` (the load has waited too long).
 */
export type LoadingPhase = 'frame' | 'placeholder' | 'stalled';

/**
 * When each keyed load began. A view whose loading part mounts twice (a
 * tab's module, then the tab itself waiting for its run) keeps counting
 * from the first mount, so the delay runs from the view's opening.
 */
const loadingSince = new Map<string, number>();
/**
 * Keyed loads whose placeholder showed: the content that replaces it fades
 * in. `endedAt` is when the loading part went away; the content takes the
 * marker in the same update, so a marker left a moment longer belongs to a
 * load that was abandoned, and is dropped.
 */
const revealNext = new Map<string, { endedAt: number | null }>();
/** How long a marker outlives its loading part before it counts as abandoned. */
const REVEAL_HANDOFF_MS = 1_000;

/** Takes the marker of `key`: true when a placeholder of the current load showed. */
function takeReveal(key: string): boolean {
  const marker = revealNext.get(key);
  if (!marker) return false;
  revealNext.delete(key);
  return marker.endedAt === null || now() - marker.endedAt < REVEAL_HANDOFF_MS;
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

/**
 * The delay of the timer that draws a phase `at` milliseconds into a load
 * that has waited `elapsed`. A browser drops the fraction of a delay, and a
 * timer that fires a fraction early finds the phase not yet due with no
 * timer left to look again, so a page with nothing else to draw would never
 * show it. The delay is whole, rounded up, and a millisecond over, since
 * the page's clock is itself rounded.
 */
export function phaseDelay(at: number, elapsed: number): number {
  return Math.ceil(at - elapsed) + 1;
}

/**
 * The performance mark a loading part leaves when its count starts, stamped
 * with that start. The page times the placeholder from this start, so a
 * test reads the mark to hold the page to the same clock.
 */
export const LOADING_START_MARK = 'paracosm:loading-start';

/**
 * The phase of a load that is under way while `loading` is true. `key`
 * names the view, so loading parts that replace each other share one
 * start; `reveal` names the content that fades in once the placeholder
 * showed (the key when unset), for parts of one view that load apart;
 * `stallMs` is how long it may wait before it counts as stalled (0 never
 * stalls); a new `restart` value starts the count over.
 */
export function useLoadingPhase(loading: boolean, { key, reveal = key, stallMs = LOAD_STALL_MS, restart }: {
  key?: string;
  reveal?: string;
  stallMs?: number;
  /** A value that changes when the load is asked for again (a Retry): the count starts over. */
  restart?: unknown;
} = {}): LoadingPhase {
  const since = useRef<number | null>(null);
  const lastRestart = useRef(restart);
  if (!Object.is(lastRestart.current, restart)) {
    lastRestart.current = restart;
    since.current = null;
    if (key !== undefined) loadingSince.delete(key);
    // The placeholder of the earlier attempt no longer counts: content that
    // comes before this attempt's placeholder shows lands without a fade.
    if (reveal !== undefined) revealNext.delete(reveal);
  }
  if (!loading) {
    since.current = null;
  } else if (since.current === null) {
    since.current = (key === undefined ? undefined : loadingSince.get(key)) ?? now();
    if (key !== undefined) loadingSince.set(key, since.current);
  }
  const start = since.current;
  const [, rerender] = useState(0);

  useEffect(() => {
    if (start === null) return;
    if (key !== undefined) loadingSince.set(key, start);
    if (typeof performance !== 'undefined' && typeof performance.mark === 'function') {
      performance.mark(LOADING_START_MARK, { startTime: start });
    }
    const elapsed = now() - start;
    const timers = [PLACEHOLDER_DELAY_MS, ...(stallMs > 0 ? [stallMs] : [])]
      .filter(at => at > elapsed)
      .map(at => setTimeout(() => rerender(count => count + 1), phaseDelay(at, elapsed)));
    return () => {
      for (const timer of timers) clearTimeout(timer);
      if (key !== undefined && loadingSince.get(key) === start) loadingSince.delete(key);
    };
  }, [key, start, stallMs]);

  const phase: LoadingPhase = start === null ? 'frame'
    : stallMs > 0 && now() - start >= stallMs ? 'stalled'
      : now() - start >= PLACEHOLDER_DELAY_MS ? 'placeholder' : 'frame';

  const shown = phase !== 'frame';
  useEffect(() => {
    if (reveal === undefined || !shown) return;
    const marker = { endedAt: null as number | null };
    revealNext.set(reveal, marker);
    return () => { marker.endedAt = now(); };
  }, [reveal, shown]);

  return phase;
}

/**
 * A Retry for a loading part: the action, wrapped so that each press also
 * changes the returned `restart` value, which starts the part's count over
 * in {@link useLoadingPhase}.
 */
export function useRetry(onRetry?: () => void): [restart: number, retry: () => void] {
  const [restart, setRestart] = useState(0);
  return [restart, () => {
    setRestart(value => value + 1);
    onRetry?.();
  }];
}

/**
 * True once `flag` has stayed true for `ms` milliseconds: a feed that fails
 * and recovers by itself within that time shows no failure.
 */
export function useHeldFor(flag: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!flag) {
      setHeld(false);
      return;
    }
    const timer = setTimeout(() => setHeld(true), ms);
    return () => clearTimeout(timer);
  }, [flag, ms]);
  return flag && held;
}

/**
 * The class that fades in the content of a keyed view whose placeholder
 * showed; undefined when the content came before the placeholder did. It
 * is decided on each render where `ready` turns true, the render that draws
 * the content of a load, so a view that waits again for another run decides
 * again for that run.
 */
export function useReveal(key: string, ready = true): string | undefined {
  const decided = useRef(false);
  const wasReady = useRef(false);
  if (ready && !wasReady.current) decided.current = takeReveal(key);
  wasReady.current = ready;
  return ready && decided.current ? styles.reveal : undefined;
}

/**
 * The box a placeholder is drawn in. It holds the content's layout from the
 * start, hidden while the view shows only its frame. `phase` comes from
 * {@link useLoadingPhase}.
 */
export function PlaceholderFrame({ phase, className, children, ...rest }: {
  phase: LoadingPhase;
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  return (
    <div {...rest} className={[styles.frame, className].filter(Boolean).join(' ')}
      data-loading-phase={phase} aria-hidden="true">
      {children}
    </div>
  );
}

/**
 * A still block in the page's quiet tone. `box` names the content box it
 * stands for, so a test can find the box that replaces it; `fill` makes it
 * take the whole box it sits in.
 */
export function Placeholder({ box, fill = false, className, style }: {
  box?: string;
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return <span className={[styles.block, fill ? styles.fill : '', className].filter(Boolean).join(' ')} style={style}
    data-placeholder={box ?? ''} />;
}

/** A block one line of the surrounding text high (`1lh`), `width` wide. */
export function PlaceholderLine({ width = '100%', box, className }: { width?: string; box?: string; className?: string }) {
  return <Placeholder box={box} className={[styles.line, className].filter(Boolean).join(' ')} style={{ inlineSize: width }} />;
}

/**
 * The short status line a failed or stalled load shows, with a Retry key
 * when the load can be asked for again. `live` makes it a status region of
 * its own; a caller inside a status region passes false.
 */
export function LoadProblem({ message, onRetry, retrying = false, retryLabel = RETRY, retryingLabel = RETRYING, mark, live = true, className }: {
  message: ReactNode;
  onRetry?: () => void;
  retrying?: boolean;
  retryLabel?: string;
  retryingLabel?: string;
  /** A glyph before the line, such as a broken link for a page offline. */
  mark?: ReactNode;
  live?: boolean;
  className?: string;
}) {
  return (
    <div className={[styles.problem, className].filter(Boolean).join(' ')} role={live ? 'status' : undefined} data-load-problem="">
      <div className={styles.problemLine}>
        {mark}
        <p data-text="body">{message}</p>
      </div>
      {onRetry && (
        <button type="button" className={styles.retry} disabled={retrying} onClick={onRetry}>
          {retrying ? retryingLabel : retryLabel}
        </button>
      )}
    </div>
  );
}
