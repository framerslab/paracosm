/**
 * The Event Log's rows: one row an event under the column heads, each a
 * button that opens in place on the event's data.
 *
 * Only the rows in view are rendered (forge/useWindowedLines), so a run of
 * 33,000 events scrolls as one of 200 does. The rows are one stop of the Tab
 * key: Up and Down move between them, Page Up and Page Down by a view, Home
 * and End to the ends, and Enter or Space opens one.
 *
 * The rows scroll inside themselves, with the controls and the column heads
 * standing over them; on a window too short for that the whole panel scrolls.
 * A list opens at its top. Scrolled to its end it follows new events as they
 * come, and while its end is out of view a key goes there. Where the panel
 * scrolls whole the key holds to the panel's foot, over the rows, so a panel
 * under 150 px tall goes without it: End and a scroll reach the end there.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { SimEvent } from '../../hooks/useSSE';
import { writeClipboardText } from '../../hooks/writeClipboardText';
import { useWindowedLines, type WindowLine } from '../forge/useWindowedLines';
import { OVERSCAN } from '../forge/windowedLines';
import { AiWritten } from '../shared/AiWritten';
import { PlaceholderLine } from '../shared/Loading';
import { rowOf } from './EventLogPanel.helpers';
import { LOG_COLUMNS, LOG_WORDS, eventTurn, eventWords, holdsModelWords } from './eventLogWords';
import styles from './EventLogRows.module.scss';

/** A row's height, and an open one's, before any is measured, in px. */
const ROW_ESTIMATE = 50;
const OPEN_ESTIMATE = 320;
/** How near its end a list counts as at its end, in px. */
const AT_END = 40;
/** How tall a panel that scrolls whole must be for Go to latest to hold to its foot, in px: the key with a row or two over it. */
const FOOT_ROOM = 150;
/** How long "Copied" stays beside its key. */
const COPIED_FOR_MS = 5_000;

const NONE_OPEN: ReadonlySet<number> = new Set();

/** An event's data as text to read and copy; null for none. */
function dataText(event: SimEvent): string | null {
  const data = event.data ?? {};
  if (Object.keys(data).length === 0) return null;
  return JSON.stringify(data, null, 2);
}

/** The Copy key of an open row, and what became of the last press. */
function CopyData({ text, place }: { text: string; place: number }) {
  const [said, setSaid] = useState('');
  /** Each press is numbered, so a late answer to an earlier one says nothing. */
  const press = useRef(0);
  const clear = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    press.current = -1;
    window.clearTimeout(clear.current);
  }, []);
  const copy = () => {
    const mine = ++press.current;
    const say = (words: string) => {
      if (press.current !== mine) return;
      window.clearTimeout(clear.current);
      setSaid(words);
      if (words === LOG_WORDS.copied) clear.current = window.setTimeout(() => setSaid(''), COPIED_FOR_MS);
    };
    writeClipboardText(text).then(() => say(LOG_WORDS.copied), () => say(LOG_WORDS.copyFailed));
  };
  return (
    <div className={styles.copy}>
      <button type="button" className={styles.key} aria-label={`${LOG_WORDS.copy} event ${place}`} onClick={copy}>{LOG_WORDS.copy}</button>
      <p className={styles.said} role="status">{said}</p>
    </div>
  );
}

/** Between two cells of a row: a pause for a screen reader, which reads a row's cells as its name, */
const PAUSE = <span className="sr-only">, </span>;
/** and, where the cells share a line, a dot for the eye. */
const BETWEEN = <><span className={styles.dot} aria-hidden="true"> · </span>{PAUSE}</>;

interface RowProps {
  event: SimEvent;
  /** The event's place in the run, from 0: its number, whatever the filter. */
  place: number;
  /** Its line in the list. */
  line: number;
  open: boolean;
  /** Whether Tab stops at it. */
  stop: boolean;
  onToggle: (place: number) => void;
}

const EventRow = memo(function EventRow({ event, place, line, open, stop, onToggle }: RowProps) {
  const { lead, text, authored } = eventWords(event);
  const turn = eventTurn(event);
  const dataId = `event-log-data-${place}`;
  const data = useMemo(() => (open ? dataText(event) : null), [open, event]);
  // A row pressed near the view's foot brings its data into view. A row that is open as it scrolls back in moves nothing.
  const item = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(open);
  useLayoutEffect(() => {
    if (open && !wasOpen.current) item.current?.scrollIntoView({ block: 'nearest' });
    wasOpen.current = open;
  }, [open]);
  return (
    <div ref={item} className={styles.item} data-line={line} data-open={open ? 'true' : undefined}>
      <button
        type="button"
        className={styles.row}
        aria-expanded={open}
        aria-controls={open ? dataId : undefined}
        tabIndex={stop ? 0 : -1}
        data-log-row={place}
        onClick={() => onToggle(place)}
      >
        <span className={styles.no}>{place}{PAUSE}</span>
        <span className={styles.what} data-text="body">{lead}<AiWritten authored={authored}>{text}</AiWritten></span>{PAUSE}
        {/* The second line on a phone; in the table each cell stands in its column. */}
        <span className={styles.meta}>
          {turn && <><span className={styles.turn}><span className={styles.turnWord}>{LOG_COLUMNS.turn} </span>{turn}</span>{BETWEEN}</>}
          {event.leader && <><span className={styles.leader} translate="no">{event.leader}</span>{BETWEEN}</>}
          <span className={styles.kind} translate="no">{event.type}</span>
        </span>
      </button>
      {open && (
        <div id={dataId} className={styles.open}>
          <p className={styles.openKind} translate="no">{event.type}</p>
          {data === null ? <p className={styles.noData}>{LOG_WORDS.noData}</p> : (
            <>
              <AiWritten as="div" className={styles.data} authored={holdsModelWords(event)}>
                {/* It scrolls inside itself past its height, so the keyboard reaches it. */}
                <pre tabIndex={0} role="group" aria-label={`The data of event ${place}`} translate="no">{data}</pre>
              </AiWritten>
              <CopyData text={data} place={place} />
            </>
          )}
        </div>
      )}
    </div>
  );
});

/** The column heads. They name the columns to the eye; a row's own cells name it to a screen reader. */
function Heads() {
  return (
    <div className={styles.headBox} aria-hidden="true">
      <div className={styles.heads}>
        <span className={styles.no}>{LOG_COLUMNS.no}</span>
        <span className={styles.turn}>{LOG_COLUMNS.turn}</span>
        <span className={styles.leader}>{LOG_COLUMNS.leader}</span>
        <span className={styles.what}>{LOG_COLUMNS.what}</span>
        <span className={styles.kind}>{LOG_COLUMNS.kind}</span>
      </div>
    </div>
  );
}

/** How wide each outline draws what happened, in turn. */
const OUTLINES = ['46%', '72%', '58%', '84%', '64%', '38%', '76%', '52%', '68%', '44%'] as const;

/** The rows as outlines, each cell in its own place, for a run that is still being read. */
export function EventLogOutlines() {
  return (
    <>
      <Heads />
      <div className={`${styles.scroller} ${styles.still}`}>
        {OUTLINES.map((width, line) => (
          <div key={line} className={styles.item}>
            <div className={styles.row}>
              <span className={styles.no}><PlaceholderLine width="1.5em" /></span>
              <span className={styles.what}><PlaceholderLine width={width} /></span>
              <span className={styles.meta}>
                <span className={styles.turn}><PlaceholderLine width="1em" /></span>
                <span className={styles.leader}><PlaceholderLine width="5.5em" /></span>
                <span className={styles.kind}><PlaceholderLine width="8em" /></span>
              </span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

/** What the rows are drawn from. */
export interface EventLogRowsProps {
  /** Every event of the run, in its order. */
  events: readonly SimEvent[];
  /** The places in `events` of the events listed, in their order. */
  shown: readonly number[];
  /** What the list is of: a new value (another filter, another run) shows it from its top with every row shut. */
  listOf: unknown;
}

/** The events listed, one row each, under the column heads, with Go to latest at the foot while the list's end is out of view. */
export function EventLogRows({ events, shown, listOf }: EventLogRowsProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const [inner, setInner] = useState<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(NONE_OPEN);
  /** The event the keyboard stands on, by its place in the run. */
  const [active, setActive] = useState(-1);
  const [inList, setInList] = useState(false);
  const [endOut, setEndOut] = useState(false);
  const following = useRef(false);
  /** Where the list stood when its end was last read: it leaves its end only when the reader scrolls up from there. */
  const stoodAt = useRef(0);
  const focusAsked = useRef(false);

  /** What scrolls: the rows, or on a short window the panel that holds them. */
  const scrollBox = useCallback((): HTMLElement | null => {
    const rows = scroller.current;
    if (!rows) return null;
    return getComputedStyle(rows).overflowY === 'visible' ? rows.closest<HTMLElement>('[data-event-log]') : rows;
  }, []);

  /**
   * Reads how far the list's end is, and after a scroll whether the list
   * follows new events: from its end on, until the reader scrolls up. Rows
   * that came since the scroll put the end further off and change nothing.
   */
  const readEnd = useCallback((scrolled: boolean) => {
    const box = scrollBox();
    if (!box) return;
    const left = box.scrollHeight - box.scrollTop - box.clientHeight;
    const long = box.scrollHeight > box.clientHeight + 1;
    if (scrolled) {
      if (long && left < AT_END) following.current = true;
      else if (box.scrollTop < stoodAt.current) following.current = false;
    }
    stoodAt.current = box.scrollTop;
    // The key takes room from the rows' own box, and holds over the rows of a panel that scrolls whole.
    const room = box === scroller.current || box.clientHeight >= FOOT_ROOM;
    setEndOut(long && left >= AT_END && !following.current && room);
  }, [scrollBox]);

  /** Holds the list at its end while it follows. */
  const holdEnd = useCallback(() => {
    const box = scrollBox();
    if (box && following.current) box.scrollTop = box.scrollHeight;
  }, [scrollBox]);

  useEffect(() => {
    const panel = scroller.current?.closest('[data-event-log]');
    if (!panel) return undefined;
    const onScroll = (event: Event) => { if (event.target === scrollBox()) readEnd(true); };
    panel.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => panel.removeEventListener('scroll', onScroll, { capture: true });
  }, [scrollBox, readEnd]);

  // New events, a row's measure and a new size, the rows' or the panel's, all change where the end is.
  useEffect(() => {
    if (!inner || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      holdEnd();
      readEnd(false);
    });
    observer.observe(inner);
    const rows = scroller.current;
    const panel = rows?.closest('[data-event-log]');
    if (rows) observer.observe(rows);
    if (panel) observer.observe(panel);
    return () => observer.disconnect();
  }, [inner, holdEnd, readEnd]);

  // Another list starts from its top, with every row shut.
  const listed = useRef(listOf);
  useLayoutEffect(() => {
    if (Object.is(listed.current, listOf)) return;
    listed.current = listOf;
    following.current = false;
    focusAsked.current = false;
    setOpen(NONE_OPEN);
    setActive(-1);
    const box = scrollBox();
    if (box) box.scrollTop = 0;
  }, [listOf, scrollBox]);

  const lines = useMemo<WindowLine[]>(() => shown.map(place => (open.has(place)
    // An open row is a line of another height, measured apart from the shut ones.
    ? { key: `${place}+`, kind: 'open', estimate: OPEN_ESTIMATE, focusable: true }
    : { key: String(place), kind: 'row', estimate: ROW_ESTIMATE, focusable: true })), [shown, open]);

  const at = rowOf(shown, active);
  const win = useWindowedLines(lines, inner, inList && at >= 0 ? at : null);
  // Tab lands on the row the keyboard last stood on while it is rendered, else on the first in view:
  // past the list's start, `OVERSCAN` rows stand rendered over the view.
  const stop = at >= 0 && ((at >= win.first && at <= win.last) || at === win.kept) ? at
    : win.windowed && win.first > 0 ? Math.min(win.first + OVERSCAN, win.last) : win.first;

  useLayoutEffect(holdEnd, [shown, holdEnd]);

  /** Gives a rendered row focus and brings it into view; false where it is not rendered. */
  const focusRow = useCallback((line: number): boolean => {
    const row = inner?.querySelector<HTMLElement>(`[data-line="${line}"] [data-log-row]`);
    if (!row) return false;
    row.focus({ preventScroll: true });
    row.scrollIntoView({ block: 'nearest' });
    return true;
  }, [inner]);

  // A row asked for takes focus once it is rendered.
  useLayoutEffect(() => {
    if (!focusAsked.current || at < 0) return;
    if (focusRow(at)) focusAsked.current = false;
    else win.scrollToLine(at);
  });

  const moveTo = (line: number) => {
    const next = Math.max(0, Math.min(shown.length - 1, line));
    if (focusRow(next)) return;
    // Not rendered: it is scrolled to, and takes focus once it is.
    focusAsked.current = true;
    setActive(shown[next]);
    win.scrollToLine(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-log-row]') : null;
    if (!row || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const page = Math.max(1, Math.floor((scrollBox()?.clientHeight ?? 0) / Math.max(1, row.offsetHeight)) - 1);
    const from = Math.max(0, at);
    const steps: Partial<Record<string, number>> = {
      ArrowDown: from + 1, ArrowUp: from - 1, PageDown: from + page, PageUp: from - page, Home: 0, End: shown.length - 1,
    };
    const to = steps[event.key];
    if (to === undefined) return;
    event.preventDefault();
    moveTo(to);
  };

  const toggle = useCallback((place: number) => {
    // A reader who opens a row stays with it: the list stops following until it is scrolled to its end again.
    following.current = false;
    setActive(place);
    setOpen(was => {
      const next = new Set(was);
      if (!next.delete(place)) next.add(place);
      return next;
    });
  }, []);

  const goToLatest = () => {
    moveTo(shown.length - 1);
    following.current = true;
    holdEnd();
  };

  // The rows in view, and the row that holds focus apart from them when it is
  // far away, with the room of the rows between kept before the later of the two.
  const drawn: number[] = [];
  const keptAbove = win.kept !== undefined && win.kept < win.first;
  if (win.kept !== undefined && keptAbove) drawn.push(win.kept);
  for (let line = win.first; line <= win.last; line += 1) drawn.push(line);
  if (win.kept !== undefined && !keptAbove) drawn.push(win.kept);
  const gapAt = win.kept === undefined || !win.gap ? -1 : keptAbove ? win.first : win.kept;
  const pads: CSSProperties | undefined = win.windowed ? { paddingTop: win.padTop, paddingBottom: win.padBottom } : undefined;

  return (
    <>
      <Heads />
      <div ref={scroller} className={styles.scroller}>
        <div
          ref={setInner}
          className={styles.rows}
          style={pads}
          data-windowed={win.windowed}
          onKeyDown={onKeyDown}
          onFocus={event => {
            setInList(true);
            const line = event.target.closest<HTMLElement>('[data-line]')?.dataset.line;
            if (line !== undefined) setActive(shown[Number(line)]);
          }}
          onBlur={event => {
            if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setInList(false);
          }}
        >
          {drawn.flatMap(line => {
            const place = shown[line];
            const event = events[place];
            return [
              line === gapAt ? <div key="gap" aria-hidden="true" style={{ height: win.gap }} /> : null,
              event ? <EventRow key={place} event={event} place={place} line={line} open={open.has(place)} stop={line === stop} onToggle={toggle} /> : null,
            ];
          })}
        </div>
      </div>
      {endOut && (
        <div className={styles.foot} data-log-foot>
          <div className={styles.footRow}>
            <button type="button" className={styles.key} onClick={goToLatest}>{LOG_WORDS.latest}</button>
          </div>
        </div>
      )}
    </>
  );
}
