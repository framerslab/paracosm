/**
 * The Start from list of Studio's Author tab: Blank, Template and the
 * eight built-in scenarios, each opening in the scenario creator; a
 * built-in opens as the visitor's own copy.
 *
 * A built-in's row shows its name at once, from the page's own list, and
 * its summary and figures once its file answers (`GET /scenario/source`,
 * which answers the whole file: the scenario list holds neither a
 * scenario's people nor T2D + GLP-1 Care). The file a row read is the file
 * a press opens, so a press opens at once after that.
 *
 * @module paracosm/dashboard/studio/creator/StartList
 */
import * as React from 'react';
import styles from './StartList.module.scss';
import {
  BLANK_SCENARIO_TEXT,
  BUILTIN_STARTS,
  TEMPLATE_SCENARIO_TEXT,
  copyOfScenario,
  figuresOf,
  scenarioText,
  summaryOf,
  type BuiltinStart,
} from './startScenarios.js';

/** How a scenario reached the creator from this list, as `studio_create` names it. */
export type StartFrom = 'blank' | 'template' | 'builtin';

/** What the start list tells Studio's Author tab when a row is opened. */
export interface StartListProps {
  /** Opens a scenario's text in the creator. */
  /** Opens a row; a built-in's opens as a copy, which names the built-in (`copyOf`). */
  onOpen: (scenario: { text: string; filename: string; copyOf?: string }, from: StartFrom) => void;
}

/** A built-in's file as the source route answered it, or why it did not. */
type SourceState =
  | { state: 'loading' }
  | { state: 'ready'; source: Record<string, unknown> }
  | { state: 'failed' };

/** The files this page has read, by scenario id: a return to the tab reads none again. */
const sourceCache = new Map<string, Record<string, unknown>>();

/** Forgets the files read, for a test that starts anew. */
export function resetStartSourcesForTest(): void {
  sourceCache.clear();
}

async function readSource(id: string, signal?: AbortSignal): Promise<Record<string, unknown>> {
  const cached = sourceCache.get(id);
  if (cached) return cached;
  const response = await fetch(`/scenario/source?${new URLSearchParams({ id, shipped: '1' })}`, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const answer = await response.json() as { source?: unknown };
  if (typeof answer.source !== 'object' || answer.source === null || Array.isArray(answer.source)) throw new Error('no source');
  const source = answer.source as Record<string, unknown>;
  sourceCache.set(id, source);
  return source;
}

interface Row {
  key: string;
  name: string;
  /** The row's second line, or lines. */
  lines: string[];
  /** Outlines stand in place of the second line while its file loads. */
  loading?: boolean;
  builtin?: BuiltinStart;
}

/** The Start from list. */
export function StartList({ onOpen }: StartListProps): JSX.Element {
  const [sources, setSources] = React.useState<Record<string, SourceState>>(() => Object.fromEntries(
    BUILTIN_STARTS.map(({ id }) => [id, sourceCache.has(id) ? { state: 'ready', source: sourceCache.get(id)! } : { state: 'loading' }] as const),
  ));
  const [attempt, setAttempt] = React.useState(0);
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

  // Each built-in's file is read once; a failure is said in its row.
  React.useEffect(() => {
    const controller = new AbortController();
    for (const { id: scenarioId } of BUILTIN_STARTS) {
      if (sourceCache.has(scenarioId)) continue;
      setSources(prev => ({ ...prev, [scenarioId]: { state: 'loading' } }));
      readSource(scenarioId, controller.signal).then(
        source => setSources(prev => ({ ...prev, [scenarioId]: { state: 'ready', source } })),
        () => {
          if (!controller.signal.aborted) setSources(prev => ({ ...prev, [scenarioId]: { state: 'failed' } }));
        },
      );
    }
    return () => controller.abort();
  }, [attempt]);

  const rows: Row[] = [
    { key: 'blank', name: 'Blank', lines: ['The parts every scenario needs, empty.'] },
    { key: 'template', name: 'Template', lines: ['A small scenario that runs as it is: 2 departments, 2 measures, 6 turns.'] },
    ...BUILTIN_STARTS.map((builtin): Row => {
      const held = sources[builtin.id];
      if (opening === builtin.id) return { key: builtin.id, name: builtin.name, lines: [`Opening ${builtin.name}…`], builtin };
      if (notOpened === builtin.id) return { key: builtin.id, name: builtin.name, lines: [`${builtin.name} did not open. Try again.`], builtin };
      if (held?.state === 'ready') {
        return { key: builtin.id, name: builtin.name, lines: [summaryOf(held.source), figuresOf(held.source)].filter((line): line is string => !!line), builtin };
      }
      if (!online) return { key: builtin.id, name: builtin.name, lines: ['Opens when you are back online.'], builtin };
      if (held?.state === 'failed') return { key: builtin.id, name: builtin.name, lines: ['Its figures did not load.'], builtin };
      return { key: builtin.id, name: builtin.name, lines: [], loading: true, builtin };
    }),
  ];
  const anyFailed = online && BUILTIN_STARTS.some(({ id: scenarioId }) => sources[scenarioId]?.state === 'failed');

  // A built-in's file read after the list has gone (another file opened,
  // the tab left) opens nothing: the person has moved on.
  const mounted = React.useRef(true);
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const open = async (row: Row) => {
    if (opening) return;
    if (row.key === 'blank') return onOpen({ text: BLANK_SCENARIO_TEXT, filename: 'Blank' }, 'blank');
    if (row.key === 'template') return onOpen({ text: TEMPLATE_SCENARIO_TEXT, filename: 'Template' }, 'template');
    const builtin = row.builtin!;
    setNotOpened(null);
    setOpening(builtin.id);
    try {
      const source = await readSource(builtin.id);
      if (!mounted.current) return;
      setSources(prev => ({ ...prev, [builtin.id]: { state: 'ready', source } }));
      onOpen({ text: scenarioText(copyOfScenario(source)), filename: `${builtin.name} copy`, copyOf: builtin.id }, 'builtin');
    } catch {
      if (mounted.current) setNotOpened(builtin.id);
    } finally {
      if (mounted.current) setOpening(null);
    }
  };

  const move = (next: number) => {
    const index = Math.max(0, Math.min(rows.length - 1, next));
    setActive(index);
    list.current?.querySelector<HTMLElement>(`[data-row="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  const option = (row: Row, index: number) => (
    <div
      key={row.key}
      id={`${id}-row-${index}`}
      role="option"
      aria-selected={index === active}
      aria-label={[row.name, ...row.lines].map(part => part.replace(/[.…]$/, '')).join('. ').replace(/ · /g, ', ')}
      aria-busy={row.loading || opening === row.key || undefined}
      data-row={index}
      data-start={row.key}
      className={styles.row}
      onClick={() => {
        setActive(index);
        void open(row);
      }}
    >
      <span className={styles.name} translate={row.builtin ? 'no' : undefined}>{row.name}</span>
      {row.loading ? (
        <span className={styles.outlines} aria-hidden="true"><span /><span /></span>
      ) : (
        row.lines.map(line => <span key={line} className={styles.second}>{line}</span>)
      )}
    </div>
  );

  return (
    <section className={styles.start} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className={styles.heading}>Start from</h3>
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
            <span id={`${id}-builtins`} className={styles.groupName}>Built-in scenarios</span>
            <span className={styles.second}>Each opens as your copy.</span>
          </div>
          {rows.slice(2).map((row, index) => option(row, index + 2))}
        </div>
      </div>
      <p role="status" aria-live="polite" className={styles.listStatus}>
        {anyFailed && (
          <>
            <span aria-hidden="true" className={styles.glyph}>⚠ </span>The scenario list did not load.{' '}
            <button
              type="button"
              className={styles.again}
              onClick={() => {
                setNotOpened(null);
                setAttempt(n => n + 1);
              }}
            >
              Try again
            </button>
          </>
        )}
      </p>
    </section>
  );
}
