/**
 * The Start from list of Studio's Author tab: Blank, Template and the
 * eight built-in scenarios, each opening in the scenario creator; a
 * built-in opens as the visitor's own copy.
 *
 * Every row is whole from the first frame: its words are the page's own
 * (builtinStarts.ts). A built-in's file (`GET /scenario/source`) is asked
 * for as the pointer or the keyboard comes to its row, so a press opens at
 * once where the answer is in, and says it is opening where it is not. A
 * row keeps its height whatever it says.
 *
 * @module paracosm/dashboard/studio/creator/StartList
 */
import * as React from 'react';
import { inTurnWhenIdle } from '../../../whenIdle.js';
import { within } from '../../../within.js';
import styles from './StartList.module.scss';
import { BUILTINS_HEAD, OWN_STARTS, START_FROM } from '../startWords.js';
import { BUILTIN_STARTS, figuresLine, type BuiltinStart } from './builtinStarts.js';
import {
  BLANK_SCENARIO_TEXT,
  TEMPLATE_SCENARIO_TEXT,
  copyOfScenario,
  scenarioText,
} from './startScenarios.js';

/** How a scenario reached the creator from this list, as `studio_create` names it. */
export type StartFrom = 'blank' | 'template' | 'builtin';

/** What the start list tells Studio's Author tab when a row is opened. */
export interface StartListProps {
  /** A row was pressed, whose file may still be on its way. */
  onChoose?: () => void;
  /** Opens a row; a built-in's opens as a copy, which names the built-in (`copyOf`). */
  onOpen: (scenario: { text: string; filename: string; copyOf?: string }, from: StartFrom) => void;
}

/** The files this page has read, by scenario id: a return to the tab reads none again. */
const sourceCache = new Map<string, Record<string, unknown>>();

/** Forgets the files read, for a test that starts anew. */
export function resetStartSourcesForTest(): void {
  sourceCache.clear();
  sourcesComing.clear();
}

/** The files on their way, so a press takes the read the pointer began. */
const sourcesComing = new Map<string, Promise<Record<string, unknown>>>();

/** A built-in's file: the one this page holds, the one on its way, or a read of its own. */
function sourceOf(id: string): Promise<Record<string, unknown>> {
  const held = sourceCache.get(id);
  if (held) return Promise.resolve(held);
  const coming = sourcesComing.get(id) ?? within(signal => readSource(id, signal))
    .then(source => {
      sourceCache.set(id, source);
      return source;
    })
    .finally(() => { sourcesComing.delete(id); });
  sourcesComing.set(id, coming);
  return coming;
}

async function readSource(id: string, signal: AbortSignal): Promise<Record<string, unknown>> {
  const response = await fetch(`/scenario/source?${new URLSearchParams({ id, shipped: '1' })}`, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const answer = await response.json() as { source?: unknown };
  if (typeof answer.source !== 'object' || answer.source === null || Array.isArray(answer.source)) throw new Error('no source');
  return answer.source as Record<string, unknown>;
}

interface Row {
  key: string;
  name: string;
  /** The row's second line, or lines. */
  lines: string[];
  builtin?: BuiltinStart;
}

/** What the last line of a built-in's row says in place of its figures while the row is pressed, or cannot be opened. */
function rowNote(builtin: BuiltinStart, state: { opening: string | null; notOpened: string | null; online: boolean }): string | null {
  if (state.opening === builtin.id) return `Opening ${builtin.name}…`;
  if (!state.online && !sourceCache.has(builtin.id)) return 'Opens when you are back online.';
  if (state.notOpened === builtin.id) return `${builtin.name} did not open. Try again.`;
  return null;
}

/** The Start from list. */
export function StartList({ onChoose, onOpen }: StartListProps): JSX.Element {
  const [active, setActive] = React.useState(0);
  const [opening, setOpening] = React.useState<string | null>(null);
  const [notOpened, setNotOpened] = React.useState<string | null>(null);
  const [online, setOnline] = React.useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const list = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  React.useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const rows: Row[] = [
    ...OWN_STARTS,
    ...BUILTIN_STARTS.map((builtin): Row => ({
      key: builtin.id,
      name: builtin.name,
      lines: [builtin.summary, rowNote(builtin, { opening, notOpened, online }) ?? figuresLine(builtin)],
      builtin,
    })),
  ];

  // The built-ins' files come once the screen is up and the page idle, so a press opens one at once, and the list goes on opening them offline.
  React.useEffect(() => (online ? inTurnWhenIdle(BUILTIN_STARTS.map(({ id: builtin }) => () => sourceOf(builtin))) : undefined), [online]);

  /** The pointer or the keyboard has come to a row: its file is asked for, for the press that may follow. */
  const near = (row: Row) => {
    if (row.builtin && online) sourceOf(row.builtin.id).catch(() => { /* A press asks again, and says so. */ });
  };

  // A new choice or leaving the list retires the last press, even if its file comes in later.
  const choice = React.useRef(0);
  React.useLayoutEffect(() => () => {
    choice.current += 1;
  }, []);

  const open = async (row: Row) => {
    const press = ++choice.current;
    onChoose?.();
    setNotOpened(null);
    setOpening(row.builtin?.id ?? null);
    if (row.key === 'blank') return onOpen({ text: BLANK_SCENARIO_TEXT, filename: 'Blank' }, 'blank');
    if (row.key === 'template') return onOpen({ text: TEMPLATE_SCENARIO_TEXT, filename: 'Template' }, 'template');
    const builtin = row.builtin!;
    try {
      const source = await sourceOf(builtin.id);
      if (press !== choice.current) return;
      onOpen({ text: scenarioText(copyOfScenario(source)), filename: `${builtin.name} copy`, copyOf: builtin.id }, 'builtin');
    } catch {
      if (press === choice.current) setNotOpened(builtin.id);
    } finally {
      if (press === choice.current) setOpening(null);
    }
  };

  const move = (next: number) => {
    const index = Math.max(0, Math.min(rows.length - 1, next));
    setActive(index);
    near(rows[index]);
    list.current?.querySelector<HTMLElement>(`[data-row="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  const option = (row: Row, index: number) => (
    <div
      key={row.key}
      id={`${id}-row-${index}`}
      role="option"
      aria-selected={index === active}
      aria-label={[row.name, ...row.lines].map(part => part.replace(/[.…]$/, '')).join('. ').replace(/ · /g, ', ')}
      aria-busy={opening === row.key || undefined}
      data-row={index}
      data-start={row.key}
      className={styles.row}
      onPointerEnter={() => near(row)}
      onClick={() => {
        setActive(index);
        void open(row);
      }}
    >
      <span className={styles.name} translate={row.builtin ? 'no' : undefined}>{row.name}</span>
      {row.lines.map(line => <span key={line} className={styles.second}>{line}</span>)}
    </div>
  );

  return (
    <section className={styles.start} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className={styles.heading}>{START_FROM}</h3>
      <div
        ref={list}
        role="listbox"
        aria-labelledby={`${id}-heading`}
        tabIndex={0}
        aria-activedescendant={`${id}-row-${active}`}
        className={styles.list}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') move(active + 1);
          else if (event.key === 'ArrowUp') move(active - 1);
          else if (event.key === 'Home') move(0);
          else if (event.key === 'End') move(rows.length - 1);
          else if (event.key === 'Enter' || event.key === ' ') void open(rows[active]);
          else return;
          event.preventDefault();
        }}
      >
        {rows.slice(0, 2).map((row, index) => option(row, index))}
        <div role="group" aria-labelledby={`${id}-builtins`} className={styles.group}>
          <div className={styles.groupHead}>
            <span id={`${id}-builtins`} className={styles.groupName}>{BUILTINS_HEAD.name}</span>
            <span className={styles.second}>{BUILTINS_HEAD.line}</span>
          </div>
          {rows.slice(2).map((row, index) => option(row, index + 2))}
        </div>
      </div>
      {/* The row says it too; the list's options are not spoken as they change. */}
      <p role="status" className="sr-only">{rows.find(row => row.key === notOpened)?.lines.at(-1)}</p>
    </section>
  );
}
