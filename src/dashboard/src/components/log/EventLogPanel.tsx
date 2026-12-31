/**
 * The Event Log: every event of the run on screen, one row an event, read as
 * a table (its number, turn, leader, what happened and its kind) in the
 * page's own column. A row opens in place on the event's data.
 *
 * One row of controls narrows it (EventLogFilterBar), and the filters stand
 * in the address (`logQuery`, `logTypes`, `logLeader`, `logTurnMin`,
 * `logTurnMax`), so a reload or a shared link shows the same rows. A forged
 * tool's Show in Event Log names its tool in the hash (`#log=<tool>`), which
 * stands in the row with a key that clears it. The log opens at its top and,
 * once scrolled to its end, follows new events as they come (EventLogRows).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDashboardNavigation } from '../../App';
import { useFeedArrivals } from '../../hooks/feedArrivals';
import type { SimEvent } from '../../hooks/useSSE';
import { createDashboardTabHref } from '../../tab-routing';
import { GO_TO_RUN, TAB_RUN_FAILED, TAB_STALLED, TRY_AGAIN } from '../layout/frameWords';
import { FEED_FAILURE_HOLD_MS } from '../layout/lazyTab';
import { forgetInstead } from '../quickstart/first-screen/insteadAddress';
import { BrokenLinkMark } from '../quickstart/first-screen/marks';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { LoadProblem, PlaceholderFrame, useHeldFor, useLoadingPhase, useRetry } from '../shared/Loading';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { EventLogFilterBar } from './EventLogFilterBar';
import { EventLogPlaceholder } from './EventLogPlaceholder';
import { EventLogRows } from './EventLogRows';
import { emptyFilters, hasLogFilter, hrefWithLogFilters, parseFiltersFromUrl, shownPlaces, type LogFilters } from './EventLogPanel.helpers';
import { LOG_WORDS, countWords, newEventsSaid } from './eventLogWords';
import styles from './EventLogPanel.module.scss';

/** What the log knows of the feed its events come from. */
export interface LogFeed {
  /** The page has read what run its source holds (useSSE's `feedRead`). */
  read: boolean;
  /** The feed failed and is being read again. */
  failed: boolean;
  /** The saved run the address names is not on the server. */
  missing: boolean;
  /** Reads the feed again. */
  retry: () => void;
}

/** A log whose events are all there is to know: a caller with no feed. */
const READ_FEED: LogFeed = { read: true, failed: false, missing: false, retry: () => undefined };

/** What the log is handed: the run's events and what is known of their feed. */
export interface EventLogPanelProps {
  events: SimEvent[];
  /** The feed the events come from; without one, the events are all there is. */
  feed?: LogFeed;
  /** Where the tab row holds the log's count. On a phone, and without one, the count stands under the controls. */
  countSlot?: HTMLElement | null;
}

/** How long new events are gathered before a screen reader hears of them, and how long a filter settles before it hears the count. */
const GATHER_MS = 1_000;
const SETTLE_MS = 500;

function readFiltersFromWindow(): LogFilters {
  if (typeof window === 'undefined') {
    return parseFiltersFromUrl('', '');
  }
  return parseFiltersFromUrl(window.location.search, window.location.hash);
}

/** The link to the Run tab, where a run starts. From a saved run that is not there, its marks leave the address too. */
function ToRun({ fromMissing = false }: { fromMissing?: boolean }) {
  const navigate = useDashboardNavigation();
  const from = fromMissing ? forgetInstead(new URL(window.location.href)) : new URL(window.location.href);
  if (fromMissing) from.searchParams.delete('replay');
  return (
    <a
      className={styles.link}
      href={createDashboardTabHref(from.href, 'quickstart')}
      onClick={event => {
        if (fromMissing || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate('quickstart');
      }}
    >
      {GO_TO_RUN}
    </a>
  );
}

/** The log while the page has not read its run: its controls and rows as blocks, or what went wrong and Try again. */
function Waiting({ feed }: { feed: LogFeed }) {
  const [restart, retry] = useRetry(feed.retry);
  // A saved run that is still coming in has not stalled, however long it is.
  const arrivals = useFeedArrivals();
  const phase = useLoadingPhase(true, { key: 'event-log', restart: `${restart}:${arrivals}` });
  const failed = useHeldFor(feed.failed, FEED_FAILURE_HOLD_MS);
  const problem = failed ? TAB_RUN_FAILED : phase === 'stalled' ? TAB_STALLED : null;
  if (problem) return <LoadProblem className={styles.state} mark={<BrokenLinkMark className={styles.mark} />} message={problem} onRetry={retry} retryLabel={TRY_AGAIN} />;
  return (
    <div className={styles.waiting} role="status">
      <span className="sr-only">{LOG_WORDS.loading}</span>
      <PlaceholderFrame phase={phase} className={styles.outlines}>
        <EventLogPlaceholder />
      </PlaceholderFrame>
    </div>
  );
}

/**
 * What a screen reader hears of the log: the events the list gained since it
 * was read, gathered a second at a time, and the count once a filter settles.
 */
function useSpoken({ events, shown, read, filters, count }: {
  events: readonly SimEvent[];
  shown: readonly number[];
  read: boolean;
  filters: LogFilters;
  count: string;
}): string {
  const [spoken, setSpoken] = useState('');
  // The same words twice running are two announcements: a space tells them apart.
  const say = useCallback((words: string) => setSpoken(was => (was === words ? `${words}\u00a0` : words)), []);

  const latest = useRef({ events, shown });
  latest.current = { events, shown };
  const run = useRef(events[0]);
  const heard = useRef(events.length);
  const gathering = useRef<number | undefined>(undefined);
  const wasRead = useRef(read);
  useEffect(() => {
    // The first events of a log that was read and empty are news. A run that takes another's place is not.
    const another = run.current !== undefined && events[0] !== run.current;
    // A run read whole between two draws comes with its end: the draw that says it was read brings no news either.
    const readJustNow = read && !wasRead.current;
    wasRead.current = read;
    if (!read || readJustNow || another) {
      // Still being read, or another run: what it holds already is no news.
      run.current = events[0];
      heard.current = events.length;
      window.clearTimeout(gathering.current);
      gathering.current = undefined;
      return;
    }
    run.current = events[0];
    if (events.length <= heard.current || gathering.current !== undefined) return;
    gathering.current = window.setTimeout(() => {
      gathering.current = undefined;
      const now = latest.current;
      const fresh = now.shown.filter(place => place >= heard.current).map(place => now.events[place]);
      heard.current = now.events.length;
      if (fresh.length > 0) say(newEventsSaid(fresh));
    }, GATHER_MS);
  }, [events, read, say]);
  useEffect(() => () => window.clearTimeout(gathering.current), []);

  const settled = useRef(filters);
  const counted = useRef(count);
  counted.current = count;
  useEffect(() => {
    if (settled.current === filters) return undefined;
    const timer = window.setTimeout(() => {
      settled.current = filters;
      say(counted.current);
    }, SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [filters, say]);
  return spoken;
}

/**
 * The Event Log of the run on screen: its controls, its count and its rows,
 * or what it says while there are none. It owns the filters and keeps them
 * in the address.
 */
export function EventLogPanel({ events, feed = READ_FEED, countSlot = null }: EventLogPanelProps) {
  const [filters, setFilters] = useState<LogFilters>(readFiltersFromWindow);
  const online = useOnline();
  const phone = useMediaQuery('(max-width: 599px)');

  // Listen for hash changes so the tool's name updates when a forged
  // tool's Show in Event Log sets the hash.
  useEffect(() => {
    const onHash = () => setFilters(readFiltersFromWindow());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Sync filters back to the URL so a refresh / share link preserves
  // state. Only the log parameters change; the replay, tab and sub view
  // stay in the address. The `#log=<tool>` hash goes when the visitor
  // clears the tool; otherwise it stays, so a forged tool's Show in Event
  // Log can still drive it.
  const change = useCallback((next: LogFilters) => {
    const toolCleared = filters.toolHash !== '' && next.toolHash === '';
    setFilters(next);
    try {
      window.history.replaceState(window.history.state, '', hrefWithLogFilters(window.location.href, next, toolCleared));
    } catch {
      // Best-effort; filter state still lives in React.
    }
  }, [filters]);

  const shown = useMemo(() => shownPlaces(events, filters), [events, filters]);
  const filtered = hasLogFilter(filters);
  const count = countWords(shown.length, events.length, filtered);
  const spoken = useSpoken({ events, shown, read: feed.read, filters, count });
  // Another filter, or another run, is another list: its rows start from the top.
  const first = events[0];
  const listOf = useMemo(() => ({ filters, first }), [filters, first]);

  const log = useRef<HTMLDivElement>(null);
  const counted = <p className={styles.count} data-log-count>{count}</p>;
  const inTabRow = countSlot !== null && !phone;
  const offline = !online && (
    <div className={styles.notice} role="status">
      <BrokenLinkMark className={styles.mark} />
      <p>{LOG_WORDS.offline}</p>
    </div>
  );

  let body: ReactNode;
  if (events.length > 0) {
    body = (
      <>
        {inTabRow && createPortal(counted, countSlot)}
        <EventLogFilterBar events={events} filters={filters} onFiltersChange={change} count={inTabRow ? undefined : counted} />
        {offline}
        {/* The rows come and go as the list scrolls, so they are no live region: the first line says what is new. */}
        <div ref={log} className={styles.log} role="log" aria-label={LOG_WORDS.name} aria-live="off" tabIndex={-1}>
          <p className="sr-only" role="status" data-log-spoken>{spoken}</p>
          {shown.length > 0 ? <EventLogRows events={events} shown={shown} listOf={listOf} /> : (
            <div className={styles.state}>
              <p data-text="body">{LOG_WORDS.noMatch}</p>
              {/* The key goes as the rows come back: focus stands on the log, with its rows next. */}
              <button type="button" className={styles.key} onClick={() => { change(emptyFilters()); log.current?.focus(); }}>{LOG_WORDS.reset}</button>
            </div>
          )}
        </div>
      </>
    );
  } else if (!online && !feed.read) {
    body = offline;
  } else if (!feed.read) {
    body = <Waiting feed={feed} />;
  } else {
    body = (
      <>
        {offline}
        <div className={styles.state}>
          <p data-text="body">{feed.missing ? LOG_WORDS.missing : LOG_WORDS.none}</p>
          <ToRun fromMissing={feed.missing} />
        </div>
      </>
    );
  }

  return (
    <div className={styles.panel} data-event-log>
      <h2 className="sr-only">{LOG_WORDS.name}</h2>
      {body}
    </div>
  );
}
