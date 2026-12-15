/**
 * The trace beside the colonies: every source, forged tool and decision of the
 * run up to the turn on screen, newest first, each with its turn and its
 * leader. While a turn plays its lines come one after another; a pinned card
 * stands at the head. Pointing at a line lights its mark on the field. On a
 * phone a playing run's trace is a strip: one line at a time, each long enough
 * to read (turnClock.ts), and a key that pauses the run and opens the rest.
 *
 * The lines are one Tab stop: the up and down arrows, Home and End move
 * between them, Enter pins one, and Tab goes on to its link.
 *
 * @module paracosm/dashboard/sim/TracePanel
 */
import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { MarkGlyph } from '../viz/grid/FieldMarks';
import { departmentName, spokenLine, type TraceLine } from './trace';
import { SourceLink, ToolName, Verdict } from './TraceCard';
import styles from './Trace.module.scss';

const KIND_WORDS = { source: 'Source', tool: 'Tool', decision: 'Decision' } as const;
/** How many lines stand in the list before a key asks for more: a run of 100 turns has thousands. */
const LINES_AT_ONCE = 80;

/** One line. The whole of it is its key; a source's link stands over it. */
const TraceRow = memo(function TraceRow({ line, lit, stop, arrives, onPoint, onStop, onPin }: {
  line: TraceLine;
  lit: boolean;
  /** The line the Tab key lands on. */
  stop: boolean;
  /** The line comes while its turn plays: it slides in. Read once, as the line comes. */
  arrives: boolean;
  onPoint: (id: string | null) => void;
  onStop: (id: string) => void;
  onPin: (id: string, opener: HTMLElement, byKeyboard: boolean) => void;
}) {
  const [slides] = useState(arrives);
  const rejected = line.kind === 'tool' && !line.approved;
  return (
    <li className={styles.line} data-trace-line={line.id} data-trace-kind={line.kind} data-trace-turn={line.turn}
      data-trace-order={line.order} data-trace-leader={line.place + 1} data-lit={lit || undefined}
      data-trace-verdict={line.kind === 'tool' ? (rejected ? 'rejected' : 'approved') : undefined}
      data-arrives={slides || undefined}
      onPointerEnter={event => { if (event.pointerType !== 'touch') onPoint(line.id); }}
      onPointerLeave={event => { if (event.pointerType !== 'touch') onPoint(null); }}>
      <MarkGlyph kind={line.kind} rejected={rejected} size={20} />
      <div className={styles.lineWords}>
        <button type="button" className={styles.lineKey} data-trace-key="" tabIndex={stop ? 0 : -1}
          // Focus given back by a closed card after a press lights nothing: the pointer says where the reader is.
          onFocus={event => { onStop(line.id); if (event.currentTarget.matches(':focus-visible')) onPoint(line.id); }} onBlur={() => onPoint(null)}
          onClick={event => onPin(line.id, event.currentTarget, event.detail === 0)}>
          <span className={styles.lineHead}>
            <span className={styles.kind}>{KIND_WORDS[line.kind]}</span>
            <span className={styles.leader}>
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" focusable="false"><circle className={styles.dot} data-place={line.place % 2 === 0 ? 'a' : 'b'} cx="5" cy="5" r="4.5" /></svg>
              {line.leader}
            </span>
            <span className={styles.turn}>Turn {line.turn}</span>
          </span>
          {line.kind === 'tool' && <>
            <span className={styles.department}>{departmentName(line.department)}</span>
            <code className={styles.tool} translate="no"><ToolName name={line.name} /></code>
            <Verdict tool={line} />
            {rejected && <span className={styles.reason}>{line.reason || 'The judge’s reason was not recorded.'}</span>}
          </>}
          {line.kind === 'source' && <span className={styles.words}>{line.text}</span>}
          {line.kind === 'decision' && <AiWritten authored={line.authored} className={styles.decision}>{line.decision}</AiWritten>}
        </button>
        {line.kind === 'source' && line.url && <SourceLink url={line.url} tabIndex={stop ? 0 : -1} />}
      </div>
    </li>
  );
});

/** On a phone while a run plays, the trace as a strip of one line (turnClock.ts) and the key to the rest. */
export interface TraceStrip {
  /** The line it shows; unset on a turn with none to show, where the last line before the turn stands on. */
  line: TraceLine | undefined;
  /** How many lines the turn on screen has. */
  count: number;
  /** Pauses the run and opens the whole trace. */
  onAll: () => void;
}

interface TracePanelProps {
  /** The lines that have come, oldest first. */
  lines: readonly TraceLine[];
  /** How many of them came while the turn plays, at the list's end: those slide in and are spoken. */
  arriving: boolean;
  /** The turn on screen; 0 before the first. */
  turn: number;
  lit: ReadonlySet<string>;
  onPoint: (id: string | null) => void;
  onPin: (id: string, opener: HTMLElement, byKeyboard: boolean) => void;
  /** The pinned card, at the trace's head. */
  card?: ReactNode;
  /** The trace's own keys: References and the forged toolbox. */
  evidence?: ReactNode;
  /** How many lines the turn on screen has in all: the list shows every one of them, however many. */
  ofTurn?: number;
  /** On a phone while the run plays the trace is a strip of one line at a time, with a key to the rest. */
  strip?: TraceStrip;
  /** Nothing more will come: the run is over or stopped. */
  over: boolean;
}

export function TracePanel({ lines, arriving, turn, lit, onPoint, onPin, card, evidence, ofTurn = 0, strip, over }: TracePanelProps) {
  const list = useRef<HTMLOListElement>(null);
  const [stop, setStop] = useState<string | null>(null);
  const [room, setRoom] = useState(LINES_AT_ONCE);
  const newestFirst = [...lines].reverse();
  const standing = strip?.line ?? newestFirst.find(line => line.turn !== turn);
  const most = Math.max(room, ofTurn);
  const shown = !strip ? newestFirst.slice(0, most) : standing ? [standing] : [];
  const at = shown.some(line => line.id === stop) ? stop : shown[0]?.id;

  // A screen reader hears each line once, as it comes while the run plays; a turn jumped to says nothing here.
  const [spoken, setSpoken] = useState<{ last: string | undefined; text: string }>({ last: newestFirst[0]?.id, text: '' });
  const newest = newestFirst[0];
  if (newest && newest.id !== spoken.last) {
    // The lines above the last one said came since. With none said yet (a live run's trace begins), it is the turn's
    // lines that have come; the line said last gone from the list is a jump, which says nothing.
    const known = newestFirst.findIndex(line => line.id === spoken.last);
    const fresh = known > 0 ? newestFirst.slice(0, known).reverse()
      : spoken.last === undefined ? newestFirst.filter(line => line.turn === turn).reverse() : [];
    setSpoken({ last: newest.id, text: arriving ? fresh.map(spokenLine).join(' ') : '' });
  }

  // A line lit from the field comes into the list's view, and the page itself never scrolls for it.
  const fromField = useRef(true);
  useEffect(() => {
    const id = [...lit][0];
    const box = list.current;
    if (!id || !box || !fromField.current) return;
    const row = box.querySelector<HTMLElement>(`[data-trace-line="${CSS.escape(id)}"]`);
    if (!row) return;
    const [top, bottom] = [row.offsetTop - box.offsetTop, row.offsetTop - box.offsetTop + row.offsetHeight];
    if (top < box.scrollTop) box.scrollTop = top;
    else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight;
  }, [lit]);

  const pointFromList = useCallback((id: string | null) => {
    fromField.current = id === null;
    onPoint(id);
  }, [onPoint]);

  function move(event: KeyboardEvent<HTMLOListElement>) {
    const keys = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-trace-key]') ?? []);
    const from = keys.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    const to = event.key === 'ArrowDown' ? Math.min(from + 1, keys.length - 1) : event.key === 'ArrowUp' ? Math.max(from - 1, 0)
      : event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    keys[to].focus();
  }

  return (
    <section id="watch-trace" tabIndex={-1} aria-label="Trace" className={styles.trace} data-compact={strip ? true : undefined}>
      <div className={styles.head}>
        <h3 className={styles.title}>Trace</h3>
        {evidence}
      </div>
      {card}
      {shown.length > 0 ? (
        <ol ref={list} className={styles.lines} aria-label={strip ? 'One line of the trace at a time' : 'Sources, tools and decisions, newest first'} onKeyDown={move}>
          {shown.map(line => <TraceRow key={line.id} line={line} lit={lit.has(line.id)} stop={line.id === at} arrives={arriving && line.turn === turn}
            onPoint={pointFromList} onStop={setStop} onPin={onPin} />)}
          {!strip && newestFirst.length > most && <li className={styles.more}>
            <button type="button" className={styles.key} onClick={() => setRoom(most + LINES_AT_ONCE)}>
              Show {Math.min(LINES_AT_ONCE, newestFirst.length - most)} earlier lines
            </button>
          </li>}
        </ol>
      ) : (
        <p className={styles.empty}>
          {over ? 'This run cited no sources and forged no tools.' : 'Sources, forged tools and decisions show here as the departments report.'}
        </p>
      )}
      {strip && strip.count > 1 && <button type="button" className={styles.all} onClick={strip.onAll}
        aria-label={`All ${strip.count} lines of turn ${turn}. Pauses the run.`}>All {strip.count}</button>}
      <p className="sr-only" role="log" aria-live="polite" data-testid="trace-spoken">{spoken.text}</p>
    </section>
  );
}
