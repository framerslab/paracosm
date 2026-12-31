/**
 * The dashboard's one loading rule and its placeholder.
 *
 * A view never stands blank. From its first frame it shows what it already
 * knows, its headings, its rows of keys and every word that waits on
 * nothing, and quiet blocks in the boxes of what it waits for. The blocks
 * come in softly after a moment, so content that lands in that moment takes
 * its place with no grey seen. Content lands at once in the same boxes, with
 * no fade, since a fade starts from nothing and the page would blink. A load
 * that fails, or that is still waiting after {@link LOAD_STALL_MS}
 * milliseconds, shows a short status line and a Retry key in place of the
 * placeholder.
 *
 * A placeholder that takes another's place (a tab's own, once its code is in;
 * the page's, once the dashboard draws) goes on from where that one stood. A
 * tab the visitor turns to begins a wait of its own ({@link LoadingPlace}).
 *
 * @module paracosm/dashboard/components/shared/Loading
 */
import {
  createContext, useContext, useEffect, useLayoutEffect, useRef, useState,
  type CSSProperties, type HTMLAttributes, type ReactNode, type RefObject,
} from 'react';
import styles from './Loading.module.scss';

/** How long a load may wait before it counts as stalled. */
export const LOAD_STALL_MS = 15_000;
/** The key of the status line a failed or stalled load shows. */
export const RETRY = 'Retry';
/** The Retry key's label while the retry is under way. */
export const RETRYING = 'Retrying…';

/**
 * Where a load stands: `idle` (nothing is waited for), `placeholder` (the
 * content's shape shows) or `stalled` (the load has waited too long).
 */
export type LoadingPhase = 'idle' | 'placeholder' | 'stalled';

/**
 * When each keyed load began. A view whose loading part mounts twice (a
 * tab's module, then the tab itself waiting for its run) keeps counting
 * from the first mount, so the stall time runs from the view's opening.
 */
const loadingSince = new Map<string, number>();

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
 * with that start, for a test that times the wait by the page's own clock.
 */
export const LOADING_START_MARK = 'paracosm:loading-start';

/**
 * The phase of a load that is under way while `loading` is true. `key`
 * names the view, so loading parts that replace each other share one
 * start; `stallMs` is how long it may wait before it counts as stalled (0
 * never stalls); a new `restart` value starts the count over.
 */
export function useLoadingPhase(loading: boolean, { key, stallMs = LOAD_STALL_MS, restart }: {
  key?: string;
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
    const timer = stallMs > 0 && stallMs > elapsed
      ? setTimeout(() => rerender(count => count + 1), phaseDelay(stallMs, elapsed)) : undefined;
    return () => {
      clearTimeout(timer);
      if (key !== undefined && loadingSince.get(key) === start) loadingSince.delete(key);
    };
  }, [key, start, stallMs]);

  return start === null ? 'idle' : stallMs > 0 && now() - start >= stallMs ? 'stalled' : 'placeholder';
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
 * Where on the page a wait stands: the tab in view. Blocks go on from those
 * that stood before them in the same place. A tab that is turned to begins its
 * own wait, whatever the one before it, which may stay on the page unseen,
 * still waits for.
 */
export const LoadingPlace = createContext('');

/** The blocks of a place: how many stand in view, when the last of them went, and when the first came of those that stand or stood until a moment ago. */
interface Stand { count: number; goneAt: number; since: number }
const stands = new Map<string, Stand>();
/** A block that comes this soon after the last went takes its place. */
const HANDOFF_MS = 120;

/** The place the page opened on, while the page's own placeholder (src/server/dashboard-page.ts) still stands in it. */
let bootPlace: string | null = null;

function standOf(place: string): Stand {
  const held = stands.get(place);
  if (held) return held;
  const stand: Stand = { count: 0, goneAt: Number.NEGATIVE_INFINITY, since: 0 };
  if (stands.size === 0) {
    bootPlace = place;
    // The page's own blocks came with its first drawing.
    stand.since = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? now();
  }
  stands.set(place, stand);
  return stand;
}

/** How long blocks have stood in a place, for one that comes now and goes on from them; 0 where none stands, nor stood until a moment ago. */
function stoodFor(place: string): number {
  const stand = standOf(place);
  // The page's own go as the dashboard's first drawing lands, which can be long in the making on a slow phone.
  if (place === bootPlace) {
    if (document.querySelector('[data-boot-frame]')) stand.goneAt = now();
    else bootPlace = null;
  }
  return stand.count > 0 || now() - stand.goneAt < HANDOFF_MS ? Math.max(0, now() - stand.since) : 0;
}

/**
 * What a block that waits carries: how long blocks have stood in its place
 * already, so it goes on coming in from where they were (_placeholder.scss),
 * and the ref that counts it while it is in view, for the next.
 */
export function useStands<Box extends Element>(): { ref: RefObject<Box | null>; style: CSSProperties | undefined } {
  const ref = useRef<Box>(null);
  const inView = useContext(LoadingPlace);
  // The place it came into, which it keeps when another tab is turned to.
  const [{ place, waited }] = useState(() => ({ place: inView, waited: typeof document === 'undefined' ? null : Math.round(stoodFor(inView)) }));
  useLayoutEffect(() => {
    // One in a tab out of view is no block anybody sees.
    if (!ref.current?.getClientRects().length) return;
    const stand = standOf(place);
    // The first of a new wait: one that goes on from others keeps the time they began.
    if (stand.count === 0 && !waited) stand.since = now();
    stand.count += 1;
    return () => {
      stand.count -= 1;
      stand.goneAt = now();
    };
  }, [place, waited]);
  // The page the build draws starts at no wait, which is the stylesheet's own.
  return { ref, style: waited === null ? undefined : { '--stood': `${waited}ms` } as CSSProperties };
}

/**
 * The box a placeholder is drawn in, in the content's own layout. `phase`
 * comes from {@link useLoadingPhase}.
 */
export function PlaceholderFrame({ phase, className, children, ...rest }: {
  phase: LoadingPhase;
  className?: string;
  children: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>) {
  const { ref, style } = useStands<HTMLDivElement>();
  return (
    <div {...rest} ref={ref} style={{ ...rest.style, ...style }} className={className} data-loading-phase={phase} aria-hidden="true">
      {children}
    </div>
  );
}

/**
 * A still block in the page's quiet tone. It comes in after a moment, unless
 * it takes the place of one that stood here already. `box` names the content
 * box it stands for, so a test can find the box that replaces it; `fill` makes
 * it take the whole box it sits in.
 */
export function Placeholder({ box, fill = false, className, style }: {
  box?: string;
  fill?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const stands = useStands<HTMLSpanElement>();
  return <span ref={stands.ref} className={[styles.block, fill ? styles.fill : '', className].filter(Boolean).join(' ')} style={{ ...style, ...stands.style }}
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
