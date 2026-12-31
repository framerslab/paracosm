/**
 * Your scenarios, on the start of Studio's Author tab: the scenarios this
 * browser keeps and the ones the server holds as this visitor's own, each
 * once, newest edit first. A row opens the scenario where it was left; its
 * More holds Duplicate and Delete.
 *
 * @module paracosm/dashboard/studio/creator/YourScenarios
 */
import * as React from 'react';
import styles from './StartList.module.scss';
import { ConfirmDialog } from './ConfirmDialog.js';
import { dropKept, listKept, whenWords, type KeptScenario } from './creatorStore.js';
import { takeBootAnswer } from '../../../earlyAnswers.js';
import { within } from '../../../within.js';
import { deleteMine, mineOf, readMine, type MineAnswer, type MineRow } from './scenarioServer.js';
import { NOTHING_SAVED, YOUR_SCENARIOS } from '../startWords.js';
import { LoadProblem, Placeholder, PlaceholderFrame } from '../../shared/Loading.js';

/** A row of the list: a scenario the browser keeps, the server holds, or both. */
export interface YourRow {
  id: string;
  title: string;
  /** When it was last changed, in milliseconds. */
  editedAt: number;
  /** True once Run has prepared it. */
  ready: boolean;
  problems: number;
  /** The browser's copy, when it keeps one. */
  kept?: KeptScenario;
}

/** The two lists as one: each scenario once, the browser's copy first, newest edit first. */
export function mergeYours(kept: readonly KeptScenario[], mine: readonly MineRow[]): YourRow[] {
  const rows = new Map<string, YourRow>();
  for (const entry of kept) {
    rows.set(entry.id, { id: entry.id, title: entry.title || entry.id, editedAt: entry.editedAt, ready: !!entry.preparedDigest, problems: entry.problems, kept: entry });
  }
  for (const row of mine) {
    const at = Math.max(Date.parse(row.savedAt ?? '') || 0, Date.parse(row.preparedAt ?? '') || 0);
    const held = rows.get(row.id);
    if (held) rows.set(row.id, { ...held, ready: held.ready || row.prepared });
    else rows.set(row.id, { id: row.id, title: row.name || row.id, editedAt: at, ready: row.prepared, problems: 0 });
  }
  return [...rows.values()].sort((a, b) => b.editedAt - a.editedAt);
}

/** A row's second line: "Draft · edited 12 minutes ago", "Ready to run · 2 problems · edited yesterday at 4:10 PM". */
export function rowWords(row: YourRow, now: number = Date.now()): string {
  const parts = [row.ready ? 'Ready to run' : 'Draft'];
  if (row.problems > 0) parts.push(row.problems === 1 ? '1 problem' : `${row.problems} problems`);
  if (row.editedAt > 0) parts.push(`edited ${whenWords(row.editedAt, now)}`);
  return parts.join(' · ');
}

export interface YourScenariosProps {
  /** Opens a scenario: from the browser's copy, or by its id from the server. */
  onOpen: (row: YourRow) => void;
  /** Opens a copy of a kept scenario under an id of its own. */
  onDuplicate: (row: YourRow) => void;
}

/** The start screen waits only as long for the visitor's list as for a scenario. */
export function readYourScenarios(signal: AbortSignal): Promise<MineAnswer | null> {
  return within(readMine, { signal }).catch(() => null);
}

/** A failed read says so even beside local rows. Only an answer can say there are none. */
export function MineStatus({ mine, empty, retry }: {
  mine: MineAnswer | null | undefined;
  empty: boolean;
  retry: () => void;
}) {
  if (mine === null) return <LoadProblem message="Your scenarios on this server did not load." onRetry={retry} />;
  if (!empty) return null;
  if (mine === undefined) return (
    <PlaceholderFrame phase="placeholder"><Placeholder box="your-scenarios" className={styles.waitingRow} /></PlaceholderFrame>
  );
  return <p className={styles.emptyRow}>{NOTHING_SAVED}</p>;
}

/** The Your scenarios list. */
export function YourScenarios({ onOpen, onDuplicate }: YourScenariosProps): JSX.Element {
  const [kept, setKept] = React.useState<KeptScenario[]>(() => listKept());
  // Undefined while waiting, null on failure. A list the page came with needs no further read.
  const [mine, setMine] = React.useState<MineAnswer | null | undefined>(() => mineOf(takeBootAnswer('/scenarios/mine')) ?? undefined);
  const [active, setActive] = React.useState(0);
  const [menuFor, setMenuFor] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<YourRow | null>(null);
  const [deleting, setDeleting] = React.useState<string | null>(null);
  const [notes, setNotes] = React.useState<Record<string, string>>({});
  const list = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  const cookies = typeof navigator === 'undefined' || navigator.cookieEnabled !== false;

  React.useEffect(() => {
    if (mine !== undefined) return;
    const controller = new AbortController();
    void readYourScenarios(controller.signal).then((answer) => {
      if (controller.signal.aborted) return;
      setMine(answer);
    });
    return () => controller.abort();
  }, [mine]);

  // A row's More closes by Escape and by a press outside it.
  React.useEffect(() => {
    if (!menuFor) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent && event.key !== 'Escape') return;
      if (event instanceof MouseEvent && (event.target as HTMLElement).closest('[data-your-menu]')) return;
      setMenuFor(null);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [menuFor]);

  const rows = mergeYours(kept, mine?.rows ?? []);
  const limit = mine?.limit ?? 10;
  const saved = mine?.rows.filter(row => row.draft).length ?? 0;

  const remove = async (row: YourRow) => {
    setAsking(null);
    setDeleting(row.id);
    const outcome = await deleteMine(row.id);
    setDeleting(null);
    if (outcome === 'deleted' || outcome === 'no_visitor') {
      dropKept(row.id);
      setKept(listKept());
      setMine(prev => (prev ? { ...prev, rows: prev.rows.filter(entry => entry.id !== row.id) } : prev));
      return;
    }
    setNotes(prev => ({
      ...prev,
      [row.id]: outcome === 'in_use'
        ? `${row.title} is being prepared or a run is playing it. Delete it once that ends.`
        : `The server did not answer, so it may not have deleted ${row.title}. It is kept in this browser. Try again.`,
    }));
  };

  const move = (next: number) => {
    const index = Math.max(0, Math.min(rows.length - 1, next));
    setActive(index);
    list.current?.querySelector<HTMLElement>(`[data-row="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const activeIndex = Math.min(active, Math.max(0, rows.length - 1));

  return (
    <section className={styles.start} aria-labelledby={`${id}-heading`}>
      <h3 id={`${id}-heading`} className={styles.heading}>
        {YOUR_SCENARIOS}{saved >= limit ? ` · ${saved} of ${limit}` : ''}
      </h3>
      {!cookies && <p className={styles.second}>This browser keeps no cookie, so nothing can be saved to it. Download keeps your work.</p>}
      <MineStatus mine={mine} empty={rows.length === 0} retry={() => setMine(undefined)} />
      {rows.length > 0 && (
        <div
          ref={list}
          role="listbox"
          aria-labelledby={`${id}-heading`}
          tabIndex={0}
          aria-activedescendant={`${id}-row-${activeIndex}`}
          className={styles.list}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === 'ArrowDown') move(activeIndex + 1);
            else if (event.key === 'ArrowUp') move(activeIndex - 1);
            else if (event.key === 'Home') move(0);
            else if (event.key === 'End') move(rows.length - 1);
            else if (event.key === 'Enter' || event.key === ' ') onOpen(rows[activeIndex]);
            else if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) setMenuFor(rows[activeIndex].id);
            else return;
            event.preventDefault();
          }}
        >
          {rows.map((row, index) => (
            <div key={row.id} className={styles.yourRow} data-your-menu={menuFor === row.id || undefined}>
              <div
                id={`${id}-row-${index}`}
                role="option"
                aria-selected={index === activeIndex}
                aria-label={`${row.title}. ${rowWords(row).replace(/ · /g, ', ')}`}
                aria-busy={deleting === row.id || undefined}
                data-row={index}
                className={styles.row}
                onClick={() => {
                  setActive(index);
                  onOpen(row);
                }}
              >
                <span className={styles.name} translate="no">{row.title}</span>
                <span className={styles.second}>{deleting === row.id ? 'Deleting…' : notes[row.id] ?? rowWords(row)}</span>
              </div>
              <button
                type="button"
                className={styles.rowMore}
                aria-haspopup="menu"
                aria-expanded={menuFor === row.id}
                aria-label={`More for ${row.title}`}
                tabIndex={-1}
                onClick={() => setMenuFor(open => (open === row.id ? null : row.id))}
              >
                More
              </button>
              {menuFor === row.id && (
                <div role="menu" aria-label={`More for ${row.title}`} className={styles.rowMenu}>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.rowMenuItem}
                    aria-disabled={!row.kept}
                    onClick={() => {
                      if (!row.kept) return;
                      setMenuFor(null);
                      onDuplicate(row);
                    }}
                  >
                    Duplicate
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    className={styles.rowMenuItem}
                    onClick={() => {
                      setMenuFor(null);
                      setAsking(row);
                    }}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
      {asking && (
        <ConfirmDialog
          question={`Delete ${asking.title} from this server and this browser?`}
          confirm="Delete"
          keep="Keep it"
          onKeep={() => setAsking(null)}
          onConfirm={() => { void remove(asking); }}
        />
      )}
    </section>
  );
}
