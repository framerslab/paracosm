/**
 * A run open beside the Library's list: a region (never a dialog) named by
 * the run's title, with what the run was and where it is kept, its two
 * colonies as the run view's fields at the run's last turn (their key under
 * them, a card on a person or a mark), how it came out, one row of keys,
 * and its report.
 *
 * Each kind of row is read from its own store (libraryRows.ts):
 * - a visitor's own run from its records (GET /api/v1/runs/:runId for each
 *   leader) and, while the server holds it, its saved replay;
 * - an example run and a saved replay no record holds from the session
 *   store (GET /sessions/:id/replay), read with the Watch tab's reducer;
 * - a run this browser keeps from the browser's copy.
 *
 * Keys: Watch (the one filled key), Reports, Compare, Replay, Export, Copy
 * link and, set apart, Delete, each where the run's kind has what it needs.
 * A digital twin's run has Watch, Copy link (Export for a copy this browser
 * keeps) and Delete: its result opens on Watch in the twin's own view, so
 * its panel draws no colony, and one line says why Reports and Compare are
 * not among its keys.
 * On a phone Watch stands beside a More menu that holds the rest, Delete set
 * apart. A run of three leaders and more opens on its leaders ranked by
 * their population at the last turn, two of them chosen to stand side by
 * side (one on a phone). Close, and Escape, close it and return focus to
 * its row; on a phone and a tablet it takes the tab's width with "Runs" as a
 * back key.
 *
 * @module paracosm/dashboard/library/RunPanel
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import styles from './RunPanel.module.scss';
import { COLONY_NOT_IN_REPLAY, WatchGridPanels } from '../sim/WatchGridPanels';
import { runClock } from '../sim/watch-grid.helpers';
import { useRunView } from '../sim/useRunView';
import { useVizSnapshots } from '../viz/useVizSnapshots';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import type { RunPlayhead } from '../../hooks/useRunPlayhead';
import { computeGameState, type GameState } from '../../hooks/useGameState';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import type { LocalHistoryEntry } from '../../hooks/useLocalHistory.helpers';
import { LoadProblem, PlaceholderFrame, PlaceholderLine, useLoadingPhase } from '../shared/Loading.js';
import { downloadRunReport } from '../shared/RunReportDownloads';
import { ReportViewAdapter } from '../reports/ReportViewAdapter.js';
import { BatchArtifactView } from '../reports/BatchArtifactView.js';
import type { MetricSpec } from '../viz/kit/index.js';
import { SwarmPanel } from './SwarmPanel.js';
import { ColoniesPlaceholder, FIND_FROM, RANK_ROW, RANK_ROWS_SHOWN, RankedPlaceholder, rankedWords } from './ColoniesPlaceholder.js';
import { useRunScenario } from './hooks/useRunScenario.js';
import { forgetSavedRun, useSavedRun } from './hooks/useSavedRun.js';
import { forgetRunArtifact, useRunArtifact } from './hooks/useRunArtifact.js';
import { SAVED_REPLAYS_A_BROWSER } from '../../../../server/services/run-groups.js';
import { buildReplayShareUrl } from '../../hooks/shareUrl.helpers';
import { useShareLink } from '../../hooks/useShareLink';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import { AiWritten } from '../shared/AiWritten';
import type { RunRecord } from '../../../../server/services/run-record.js';
import { sendEvent } from '../../analytics/send';
import { LEADERS_FAILED, LeadersComparison } from './LeadersComparison.js';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { inactiveKeysWords, OFFLINE_RUN } from './offline.js';
import { forgetDeletedTwin } from '../digital-twin/keptTwin.js';

/** Why Compare is inactive: the visitor's runs and the examples together are one run. */
export const COMPARE_NEEDS_TWO = 'Compare needs a second run.';
import { BESIDE_NOTE, costFact, dateWords, DIGITAL_TWIN, leadersWords, outcomeWords, pointWords, runTimeWords, turnsWords, type LibraryRow } from './libraryRows.js';
/** Why a digital twin's panel has no Reports and no Compare key. */
export const TWIN_KEYS_NOTE = 'A digital twin’s result and its turns open on Watch. Reports and Compare are for a Simulation’s runs.';

/** What the panel says when the run's file did not load. */
export const RUN_FILE_FAILED = 'This run’s file did not load.';
/** What the panel says when the run's colonies are slow to load. */
export const RUN_FILE_STALLED = 'This run is taking longer than usual to load.';
/** What the panel says to a screen reader while a part of the run loads. */
export const RUN_LOADING = 'Loading the run…';
/** Where a run is kept, as its panel says it. */
export const KEPT_ON_SERVER = 'Kept on this server, for this browser.';
export const KEPT_IN_BROWSER = 'Kept in this browser only. Export it to keep a file.';
export const REPLAY_LET_GO = `The server keeps the last ${SAVED_REPLAYS_A_BROWSER} replays for a browser, and this run’s replay was let go. Its record and report are here.`;
/** The same, for a run whose file the server does not keep either: its record is here, its report is not. {@link REPLAY_LET_GO} says this and one sentence more. */
export const REPLAY_AND_FILE_LET_GO = `The server keeps the last ${SAVED_REPLAYS_A_BROWSER} replays for a browser, and this run’s replay was let go.`;
/** What a leader's part of the panel says when the server holds its record and not its file: no load failed, and Retry would not bring it. */
export const FILE_NOT_KEPT = 'This leader’s file and report are not kept on this server.';
/** Why Watch waits while a run is running. */
export const WATCH_WAITS = 'Watch opens once the run on screen ends.';
/** The question Watch asks before a kept run replaces a finished run on screen. */
export const REPLACE_QUESTION = 'Replace the run on screen with this one?';
/** The words of the Replay key's results. */
export const REPLAY_SAME = 'The replay gave the same result, step for step.';
export const REPLAY_FAILED = 'The replay did not run. Try again.';

/** A tab's address for a saved replay: `replay=<id>` on Watch or Reports. */
function replayHref(id: string, tab: 'sim' | 'reports'): string {
  const url = new URL(window.location.href);
  for (const key of [...url.searchParams.keys()]) url.searchParams.delete(key);
  url.searchParams.set('replay', id);
  url.searchParams.set('tab', tab);
  url.hash = '';
  return url.toString();
}

/**
 * The run's link, one anyone with it can open: its saved replay's link
 * (it opens the run on Visualization, as the product's share links do, and
 * a digital twin on Watch, where its result is), else the Library with this
 * run open.
 */
function runLink(row: LibraryRow): string {
  if (row.sessionId) return buildReplayShareUrl(window.location.origin, row.sessionId, row.twin ? 'sim' : 'viz');
  const url = new URL(window.location.href);
  for (const key of [...url.searchParams.keys()]) url.searchParams.delete(key);
  url.searchParams.set('tab', 'library');
  url.searchParams.set('runId', row.key);
  url.hash = '';
  return url.toString();
}

/**
 * The leader's name and archetype, each marked by its own source: a name a
 * person gave a generated leader stays outside the archetype's mark, and a
 * profile a model wrote whole is one marked block. Under the leaders' tabs,
 * which say the name (`named`), it is the archetype alone.
 */
function LeaderLine({ record, named = false }: { record: RunRecord; named?: boolean }) {
  const fields: readonly string[] = Array.isArray(record.aiAuthorship?.fields) ? record.aiAuthorship!.fields : [];
  const name = record.actorName ?? UNNAMED_LEADER;
  const archetype = record.actorArchetype;
  const nameAuthored = fields.includes('name');
  const archetypeAuthored = Boolean(archetype) && fields.includes('archetype');
  if (named) return archetype ? <AiWritten authored={archetypeAuthored}>{archetype}</AiWritten> : null;
  if (!archetype || nameAuthored === archetypeAuthored) {
    return <AiWritten authored={nameAuthored}>{archetype ? `${name} · ${archetype}` : name}</AiWritten>;
  }
  return (
    <>
      <AiWritten authored={nameAuthored}>{name}</AiWritten>
      {' · '}
      <AiWritten authored={archetypeAuthored}>{archetype}</AiWritten>
    </>
  );
}

/**
 * The replay's divergence in a sentence: "The replay differs at turn 4,
 * where morale was 0.61 and is now 0.58." when the server's place names a
 * turn's snapshot and a field, else the place as the server gives it.
 */
export function divergenceSentence(divergence: string): string {
  const match = /kernelSnapshots(?:AfterProgression|PerTurn)\/(\d+)\/.*?([A-Za-z][A-Za-z0-9]*) \(([^ ]+) vs ([^)]+)\)\s*$/.exec(divergence);
  if (!match) return `The replay differs at ${divergence}.`;
  const [, index, field, was, now] = match;
  const words = field!.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  const figure = (raw: string) => {
    const n = Number(raw);
    return Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 2 }) : raw;
  };
  return `The replay differs at turn ${Number(index) + 1}, where ${words} was ${figure(was!)} and is now ${figure(now!)}.`;
}

type ReplayState =
  | { kind: 'idle' }
  | { kind: 'running' }
  | { kind: 'same' }
  | { kind: 'differs'; divergence: string }
  | { kind: 'cannot'; message: string }
  | { kind: 'failed' };

/** Replays every leader of the run on the server; the same result only when every leader's is. */
function useReplay(runIds: readonly string[], onReplayed?: () => void) {
  const [state, setState] = React.useState<ReplayState>({ kind: 'idle' });
  const key = runIds.join(',');
  // The leaders a replay under way checks: a check whose leaders have changed
  // since (a leader joined the run) says nothing about the run now.
  const current = React.useRef(key);
  current.current = key;
  React.useEffect(() => setState({ kind: 'idle' }), [key]);
  const run = React.useCallback(async () => {
    const asked = key;
    const said = (next: ReplayState): boolean => {
      if (current.current !== asked) return false;
      setState(next);
      return true;
    };
    setState({ kind: 'running' });
    try {
      for (const runId of runIds) {
        const res = await fetch(`/api/v1/runs/${encodeURIComponent(runId)}/replay`, { method: 'POST' });
        if (current.current !== asked) return;
        if (res.status === 422) {
          const body = await res.json().catch(() => ({})) as { message?: string };
          if (said({ kind: 'cannot', message: body.message || 'Replay cannot verify this run.' })) sendEvent('library_run_check', { result: 'refused' });
          return;
        }
        if (!res.ok) {
          if (said({ kind: 'failed' })) sendEvent('library_run_check', { result: 'failed' });
          return;
        }
        const body = await res.json() as { matches: boolean; divergence?: string };
        onReplayed?.();
        if (!body.matches) {
          if (said({ kind: 'differs', divergence: body.divergence ?? 'an unnamed step' })) sendEvent('library_run_check', { result: 'differs' });
          return;
        }
      }
      if (said({ kind: 'same' })) sendEvent('library_run_check', { result: 'same' });
    } catch {
      if (said({ kind: 'failed' })) sendEvent('library_run_check', { result: 'failed' });
    }
  }, [key, onReplayed]); // eslint-disable-line react-hooks/exhaustive-deps
  return { state, run };
}

/** The Export menu's width (RunPanel.module.scss's `.menu`, 14rem) and the room it keeps from the window's edge. */
const MENU_WIDTH = 224;
const MENU_EDGE = 8;

/**
 * Keeps a menu that stands over the window by its key: a scroll or a resize
 * places it again from where the key is now, and closes it once the key is
 * out of sight (out of the window, or scrolled out of its row of keys). A
 * scroll still under way as the menu opened, as when the key was scrolled
 * into view to be pressed, moves the menu with its key and leaves it open.
 *
 * @param open Whether the menu is open.
 * @param keyRef The key the menu hangs from.
 * @param menuRef The menu: a scroll inside it moves nothing.
 * @param placeFrom The menu's place from the key's box.
 * @param setPlace Sets the menu's place.
 * @param close Closes the menu.
 */
function useMenuByKey(open: boolean, keyRef: React.RefObject<HTMLElement | null>, menuRef: React.RefObject<HTMLElement | null>,
  placeFrom: (box: DOMRect) => React.CSSProperties, setPlace: (place: React.CSSProperties) => void, close: () => void): void {
  const latest = React.useRef({ placeFrom, setPlace, close });
  latest.current = { placeFrom, setPlace, close };
  React.useEffect(() => {
    if (!open) return;
    const follow = (event: Event) => {
      if (event.type === 'scroll' && event.target instanceof Node && menuRef.current?.contains(event.target)) return;
      const key = keyRef.current;
      const box = key?.getBoundingClientRect();
      const row = key?.closest(`.${styles.keys}`)?.getBoundingClientRect();
      const seen = (b: DOMRect, within: { top: number; left: number; bottom: number; right: number }) =>
        b.bottom > within.top && b.top < within.bottom && b.right > within.left + 1 && b.left < within.right - 1;
      if (!box || !seen(box, { top: 0, left: 0, bottom: window.innerHeight, right: window.innerWidth }) || (row && !seen(box, row))) latest.current.close();
      else latest.current.setPlace(latest.current.placeFrom(box));
    };
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
    };
  }, [open, keyRef, menuRef]);
}

/**
 * Brings what a press answered into sight. The open run's keys can stand at
 * the foot of the screen, as they do on a phone, and their answers are drawn
 * under them: without this a press there shows nothing. What is in sight
 * already does not move.
 *
 * @param ref Where the answer is drawn.
 * @param answer The answer, new for each press; nothing moves while it is empty.
 */
function useAnswerInSight(ref: React.RefObject<HTMLElement | null>, answer: unknown): void {
  React.useEffect(() => {
    if (answer) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [ref, answer]);
}

/**
 * The Export key's menu: the run's file and its report, as the run's
 * leader's record holds them. The menu stands over the whole window, placed
 * from its key, since the row of keys scrolls sideways and would hide a menu
 * hung inside it, and the tab is a size container, which would hold a fixed
 * menu inside its own box; a scroll or a resize moves it with its key, and
 * closes it once the key is out of sight.
 */
function ExportMenu({ onPick, ready, offlineId }: {
  onPick: (format: 'json' | 'html' | 'pdf') => Promise<void>;
  ready: boolean;
  /** While the browser is offline: the line that says the key is inactive. */
  offlineId?: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [place, setPlace] = React.useState<React.CSSProperties>({});
  const [working, setWorking] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const menuId = React.useId();
  const keyRef = React.useRef<HTMLButtonElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    // The menu stands outside the panel's order of keys: it opens on its first line.
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus());
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const placeFrom = (box: DOMRect): React.CSSProperties => {
    const left = Math.max(MENU_EDGE, Math.min(box.left, window.innerWidth - MENU_WIDTH - MENU_EDGE));
    // Below the key while the window has room for the menu's three lines, else above it.
    const below = window.innerHeight - box.bottom >= 180;
    return below ? { top: box.bottom + 4, left } : { bottom: window.innerHeight - box.top + 4, left };
  };
  useMenuByKey(open, keyRef, menuRef, placeFrom, setPlace, () => setOpen(false));
  // The connection dropped with the menu open: its lines are inactive with their key, so it closes.
  const offline = offlineId !== undefined;
  React.useEffect(() => { if (offline) setOpen(false); }, [offline]);
  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const box = keyRef.current?.getBoundingClientRect();
    if (box) setPlace(placeFrom(box));
    setOpen(true);
  };
  const pick = async (format: 'json' | 'html' | 'pdf') => {
    sendEvent('library_panel_key', { key: `export_${format}` });
    setOpen(false);
    setWorking(true);
    setFailed(false);
    try {
      await onPick(format);
    } catch {
      setFailed(true);
    } finally {
      setWorking(false);
      keyRef.current?.focus();
    }
  };
  return (
    <div className={styles.menuBox} ref={boxRef}
      onKeyDown={event => {
        if (!open) return;
        if (event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          keyRef.current?.focus();
          return;
        }
        // Tab leaves the menu from its key, to the key after it or before it.
        if (event.key === 'Tab') {
          setOpen(false);
          keyRef.current?.focus();
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
          : event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
        items[next]?.focus();
      }}>
      <button ref={keyRef} type="button" className={styles.key} aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? menuId : undefined} aria-describedby={offlineId} disabled={working || !ready || offline} onClick={toggle}>
        {working ? 'Preparing…' : 'Export'}
      </button>
      {open && !offline && createPortal(
        <div id={menuId} ref={menuRef} role="menu" aria-label="Export" className={styles.menu} style={place}>
          <button type="button" role="menuitem" onClick={() => void pick('json')}>Run file (.json)</button>
          <button type="button" role="menuitem" onClick={() => void pick('html')}>Report (.html)</button>
          <button type="button" role="menuitem" onClick={() => void pick('pdf')}>Report (.pdf)</button>
        </div>,
        document.body,
      )}
      {failed && <span role="status" className={styles.note}>The file was not made. Try again.</span>}
    </div>
  );
}

/** The question Watch asks before a kept run replaces a finished run on screen. */
function ReplaceQuestion({ onReplace, onKeep }: { onReplace: () => void; onKeep: () => void }) {
  const keepRef = React.useRef<HTMLButtonElement>(null);
  const titleId = React.useId();
  React.useEffect(() => { keepRef.current?.focus(); }, []);
  // Over the whole window, not inside the Library: the tab is a size
  // container, which holds a fixed backdrop inside its own box.
  return createPortal(
    <div className={styles.backdrop} onPointerDown={event => { if (event.target === event.currentTarget) onKeep(); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby={titleId} className={styles.question}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onKeep();
            return;
          }
          keepKeysInside(event);
        }}>
        <div className={styles.questionHead}>
          <h4 id={titleId}>{REPLACE_QUESTION}</h4>
          <button type="button" className={styles.close} aria-label="Close" onClick={onKeep}><span aria-hidden="true">×</span></button>
        </div>
        <div className={styles.questionKeys}>
          <button ref={keepRef} type="button" className={styles.key} onClick={onKeep}>Keep it</button>
          <button type="button" className={styles.key} onClick={onReplace}>Replace</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** The words of the delete question and its answers. */
export const DELETE_QUESTION = 'Delete this run?';
export const DELETE_LOCAL = 'Deleting removes the run for everyone who uses this server.';
export const DELETE_FAILED = 'The run was not deleted. Try again.';
export const DELETE_RUNNING = 'This run is still running or being saved. Delete it once it ends.';

/**
 * Whether this server is one person's own (a local server), whose delete
 * reaches every run on it: null while the server has not said. A server
 * that does not say is taken to be one, so the question never leaves out
 * its line about everyone who uses it.
 */
function useLocalServer(asked: boolean): boolean | null {
  const [local, setLocal] = React.useState<boolean | null>(asked ? null : false);
  React.useEffect(() => {
    if (!asked || typeof fetch === 'undefined') return;
    const ctrl = new AbortController();
    fetch('/admin-config', { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { serverMode?: unknown }) => setLocal(data?.serverMode === 'local_demo'))
      .catch((err: Error) => { if (err.name !== 'AbortError') setLocal(true); });
    return () => ctrl.abort();
  }, [asked]);
  return local;
}

/**
 * Keys pressed in a question stay in it: Tab and Shift+Tab go round its
 * own keys, and no key reaches the Library's shortcuts behind it.
 */
function keepKeysInside(event: React.KeyboardEvent<HTMLElement>): void {
  event.stopPropagation();
  if (event.key !== 'Tab') return;
  const keys = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled])')];
  const first = keys[0];
  const last = keys[keys.length - 1];
  if (!first || !last) {
    event.preventDefault();
    return;
  }
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * The question before a run is deleted: the run named, what deleting
 * removes, and two keys, "Keep it" (focused) and "Delete this run",
 * neither coloured as danger. Escape, a press outside and Close mean Keep it.
 * On a phone it is a sheet at the foot with its keys stacked.
 */
function DeleteQuestion({ named, browserOnly, working, failed, running, onDelete, onKeep }: {
  named: string;
  browserOnly: boolean;
  working: boolean;
  failed: boolean;
  /** The server said the run is still running or saving. */
  running: boolean;
  onDelete: () => void;
  onKeep: () => void;
}) {
  const keepRef = React.useRef<HTMLButtonElement>(null);
  const boxRef = React.useRef<HTMLDivElement>(null);
  const titleId = React.useId();
  const wordsId = React.useId();
  const local = useLocalServer(!browserOnly);
  const online = useOnline();
  // A run only this browser keeps is deleted here, whatever the connection.
  const waits = !online && !browserOnly;
  React.useEffect(() => { keepRef.current?.focus(); }, []);
  // While the delete is asked, its keys are disabled and can hold no focus:
  // the question itself holds it, so no key reaches the list behind it. A
  // delete that fails gives focus back to Keep it.
  const wasWorking = React.useRef(working);
  React.useEffect(() => {
    const box = boxRef.current;
    if (working) box?.focus();
    else if (wasWorking.current && (document.activeElement === box || document.activeElement === document.body)) keepRef.current?.focus();
    wasWorking.current = working;
  }, [working]);
  // Over the whole window, as the Replace question is.
  return createPortal(
    <div className={styles.backdrop} data-sheet="true" onPointerDown={event => { if (event.target === event.currentTarget && !working) onKeep(); }}>
      <div ref={boxRef} tabIndex={-1} role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={wordsId} className={styles.question}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            if (!working) onKeep();
            return;
          }
          keepKeysInside(event);
        }}>
        <div className={styles.questionHead}>
          <h4 id={titleId}>{DELETE_QUESTION}</h4>
          <button type="button" className={styles.close} aria-label="Close" disabled={working} onClick={onKeep}><span aria-hidden="true">×</span></button>
        </div>
        <p id={wordsId} className={styles.questionWords}>
          {browserOnly
            ? `${named}. Deleting removes it from this browser. You keep any file you exported.`
            : `${named}. Deleting removes its record, its file and its replay from this server and this browser. You keep any file you exported.`}
          {local && !browserOnly ? ` ${DELETE_LOCAL}` : ''}
        </p>
        {waits && <p className={styles.questionWords} role="status">{inactiveKeysWords(['Delete'])}</p>}
        {failed && !waits && <p className={styles.questionWords} role="status">{running ? DELETE_RUNNING : DELETE_FAILED}</p>}
        <div className={styles.questionKeys}>
          <button ref={keepRef} type="button" className={styles.key} disabled={working} onClick={onKeep}>Keep it</button>
          {/* Delete waits until the server has said whether the run goes for everyone who uses it. */}
          <button type="button" className={styles.key} disabled={working || waits || local === null}
            onClick={() => { boxRef.current?.focus(); onDelete(); }}>{working ? 'Deleting\u2026' : 'Delete this run'}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** A still playhead at the run's end: the panel's fields show the run as it ended, and play nothing. */
const STILL: RunPlayhead = {
  mode: 'replay', selected: 'end', newest: null, turns: [], endReady: true, endSeen: true, reached: 'latest',
  speed: 1, paused: true, hasBack: false, hasForward: false,
  select: () => undefined, step: () => undefined, toggle: () => undefined, restart: () => undefined,
  playFrom: () => undefined, latest: () => undefined, setSpeed: () => undefined,
  startedByAddress: false, waitingToPlay: false,
};

/**
 * A run's colonies at its last turn as the run view's fields (Watch's
 * field, key line and cards, held still): the leaders `chosen` names, else
 * the first two. On a phone one field stands at a time, behind the leaders'
 * switch.
 */
function Colonies({ state, runKey, scenarioId, scenario, chosen, absent }: {
  state: GameState;
  runKey: string;
  /** The run's own scenario, whose unit and start its fields count time by. */
  scenarioId?: string;
  /** That scenario, once read (useRunScenario). */
  scenario?: ScenarioClientPayload;
  chosen?: readonly string[];
  /** One of two chosen leaders the replay does not hold, and the place they were chosen for. */
  absent?: { place: number; name: string };
}) {
  const phone = useMediaQuery('(max-width: 599px)');
  const ids = React.useMemo(() => {
    const picked = (chosen ?? []).filter(id => state.actors[id]);
    return picked.length > 0 ? picked.slice(0, 2) : state.actorIds.slice(0, 2);
  }, [chosen, state]);
  const key = ids.join('|');
  const shown = React.useMemo(() => key === state.actorIds.join('|') ? state : { ...state, actorIds: ids }, [state, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const slots = React.useMemo(() => ids.map(id => Math.max(0, state.actorIds.indexOf(id))), [key, state.actorIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const snapshots = useVizSnapshots(shown);
  const last = React.useMemo(() => Math.max(0, ...ids.map(id => snapshots[id]?.at(-1)?.turn ?? 0)), [key, snapshots]); // eslint-disable-line react-hooks/exhaustive-deps
  const names = React.useMemo(() => ids.map(id => state.actors[id]?.leader?.name ?? id), [key, state.actors]); // eslint-disable-line react-hooks/exhaustive-deps
  const view = useRunView({ state: shown, slots, run: `${runKey}:${key}`, playhead: STILL, turn: last, paused: true, snapshots, names, embedded: true });
  const [place, setPlace] = React.useState(0);
  const clock = runClock(scenarioId, scenario);
  return (
    <>
      <WatchGridPanels state={shown} final paused layout="library" slots={slots} absent={absent} clock={clock}
        fieldOf={view.fieldOf} crowd={view.crowd} anyRejected={view.anyRejected}
        place={Math.min(place, ids.length - 1)} onSelectPlace={phone && ids.length === 2 ? setPlace : undefined} />
      {/* A card pinned on a person or a mark: Escape closes it before it closes the panel. */}
      <div className={styles.pinned} data-run-card-pinned>{view.card}</div>
    </>
  );
}

/** What stands for a run's colonies until they are in: their own grid and boxes, so nothing under them moves when they come. */
function ColoniesWait({ row, ranks = false, said }: {
  row: LibraryRow;
  /** The replay ranks its own leaders, over the colonies. */
  ranks?: boolean;
  /** Nothing else in the panel says to a screen reader that the run loads. */
  said: boolean;
}) {
  return (
    <>
      {said && <p className="sr-only" role="status">{RUN_LOADING}</p>}
      <PlaceholderFrame phase="placeholder" data-testid="library-run-panel-placeholder">
        {ranks && row.leaderCount >= 3 && <RankedPlaceholder count={row.leaderCount} />}
        <ColoniesPlaceholder names={row.leaders.map(leader => leader.name)} count={row.leaderCount} turns={row.turns} />
      </PlaceholderFrame>
    </>
  );
}

/** The colonies of the browser's own copy of a run: they wait for the run's scenario alone. */
function CopyColonies({ state, row }: { state: GameState; row: LibraryRow }) {
  const { scenario, waiting } = useRunScenario(row.scenarioId, true);
  if (waiting) return <ColoniesWait row={row} said />;
  return <Colonies state={state} runKey={row.key} scenarioId={row.scenarioId} scenario={scenario} />;
}

/** A leader of the ranked list: its record's id, its name and archetype, and its population at the last turn. */
interface RankedLeader {
  id: string;
  name: string;
  archetype?: string;
  figure?: number;
}

/** Leaders by their figure, most first; a leader with none last; among equals the winner, then the order they ran in. */
function rankLeaders(leaders: readonly RankedLeader[], winner?: string): RankedLeader[] {
  return leaders.map((leader, order) => ({ leader, order })).sort((a, b) => {
    const [x, y] = [a.leader.figure, b.leader.figure];
    if (x !== y) {
      if (x === undefined) return 1;
      if (y === undefined) return -1;
      if (y !== x) return y - x;
    }
    if (winner && (a.leader.name === winner) !== (b.leader.name === winner)) return a.leader.name === winner ? -1 : 1;
    return a.order - b.order;
  }).map(entry => entry.leader);
}

/**
 * The leaders a run of three and more shows: the visitor's picks, else the
 * ranking's first, made to the window's room. One on a phone, the first
 * picked; two from desktop width, the second the next ranked leader not
 * already shown where only one was picked (as on a phone before the window
 * widened).
 */
function shownLeaders(picks: readonly string[] | null, ranked: readonly RankedLeader[], phone: boolean): string[] {
  const want = phone ? 1 : 2;
  const known = new Set(ranked.map(one => one.id));
  const out = [...new Set((picks ?? []).filter(id => known.size === 0 || known.has(id)))].slice(0, want);
  for (const one of ranked) {
    if (out.length >= want) break;
    if (!out.includes(one.id)) out.push(one.id);
  }
  return out;
}

/** The name a leader's record holds when its leader was given none. */
const UNNAMED_LEADER = 'Unnamed leader';

/**
 * A replay's leaders by the names the ranked list chose, each at its own
 * place in the choice: undefined where the replay does not hold that
 * leader, so the one it holds never moves into the other's place. A replay
 * keys its leaders by name, so each name stands for one leader once, and
 * the name of a leader given none matches no one.
 */
function actorsNamed(names: readonly string[], state: GameState): Array<string | undefined> {
  const out: Array<string | undefined> = [];
  for (const name of names) {
    out.push(name === UNNAMED_LEADER ? undefined
      : state.actorIds.find(one => (state.actors[one]?.leader?.name ?? one) === name && !out.includes(one)));
  }
  return out;
}

/** What the open run says where none of the leaders chosen in its ranked list is in its replay. */
export const NO_CHOSEN_COLONY = 'The chosen leaders\u2019 colonies are not in this run\u2019s replay.';

/**
 * A run of three leaders and more: its leaders ranked by their population at
 * the last turn, each with that figure, two of them chosen to stand side by
 * side (the first in amber, the second in teal), or on a phone the one leader
 * shown. A third choice gives up the older of the two. Only the rows in view
 * are drawn, so the list holds 300; a find field stands over it from 13.
 */
function LeadersRanked({ leaders, chosen, single, onChoose }: {
  leaders: readonly RankedLeader[];
  chosen: readonly string[];
  /** A phone: one leader is chosen at a time. */
  single: boolean;
  onChoose: (next: string[]) => void;
}) {
  const [find, setFind] = React.useState('');
  const [top, setTop] = React.useState(0);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const words = find.trim().toLowerCase();
  const ranked = React.useMemo(() => leaders.map((leader, index) => ({ leader, rank: index + 1 })), [leaders]);
  const shown = words ? ranked.filter(({ leader }) => `${leader.name} ${leader.archetype ?? ''}`.toLowerCase().includes(words)) : ranked;
  React.useEffect(() => {
    setTop(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [words]);
  const from = Math.max(0, Math.floor(top / RANK_ROW) - 4);
  const to = Math.min(shown.length, from + RANK_ROWS_SHOWN + 10);
  const choose = (id: string) => {
    if (single) onChoose([id]);
    else if (!chosen.includes(id)) onChoose([...chosen, id].slice(-2));
  };
  const tone = (id: string) => chosen[0] === id ? 'First' : chosen[1] === id ? 'Second' : null;
  return (
    <section className={styles.ranked} role="region" aria-label="Leaders, ranked by population at the last turn">
      <div className={styles.rankedHead}>
        <span>{rankedWords(leaders.length)}</span>
      </div>
      {leaders.length >= FIND_FROM && (
        <input type="search" className={styles.find} aria-label="Find a leader" placeholder={'Find a leader\u2026'}
          value={find} onChange={event => setFind(event.target.value)} />
      )}
      <div ref={scrollRef} className={styles.rankedScroll} data-leader-scroll tabIndex={-1}
        style={{ maxHeight: `${RANK_ROW * RANK_ROWS_SHOWN}px` }} onScroll={event => setTop(event.currentTarget.scrollTop)}>
        <ol className={styles.rankedList} style={{ height: `${shown.length * RANK_ROW}px` }}>
          {shown.slice(from, to).map(({ leader, rank }, index) => {
            const mark = tone(leader.id);
            const figure = leader.figure === undefined ? 'not recorded' : pointWords(leader.figure);
            return (
              <li key={leader.id} style={{ top: `${(from + index) * RANK_ROW}px`, height: `${RANK_ROW}px` }}>
                <button type="button" className={styles.rankedKey} aria-pressed={mark !== null} data-tone={mark === 'First' ? 'a' : mark === 'Second' ? 'b' : undefined}
                  aria-label={`${rank} ${leader.name}, population ${figure}${mark ? `, ${mark.toLowerCase()} chosen` : ''}`}
                  onClick={() => choose(leader.id)}>
                  <span className={styles.rank}>{rank}</span>
                  <span className={styles.rankedName}>{leader.name}{leader.archetype && <span className={styles.quiet}>{` · ${leader.archetype}`}</span>}</span>
                  {mark && <span className={styles.toneWord}><span className={styles.swatch} aria-hidden="true" />{mark}</span>}
                  <span className={styles.figure}>{figure}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {shown.length === 0 && <p className={styles.note} role="status">{`No leader matches \u201c${find.trim()}\u201d.`}</p>}
    </section>
  );
}

/** A saved run's leaders as the ranked list reads them: each one's population at its last turn. */
function leadersOfState(state: GameState): RankedLeader[] {
  return state.actorIds.map(id => {
    const actor = state.actors[id];
    const done = actor?.events.findLast(event => event.type === 'turn_done');
    const population = (done?.data?.metrics as Record<string, unknown> | undefined)?.population;
    return {
      id,
      name: actor?.leader?.name ?? id,
      archetype: actor?.leader?.archetype,
      figure: typeof population === 'number' && Number.isFinite(population) ? population : undefined,
    };
  });
}

/**
 * A saved replay's colonies, read whole from the session store. A run of
 * three leaders and more that the panel does not rank itself (a saved
 * replay with no record) ranks its leaders here, from the replay. Until the
 * replay, its scenario and the leaders chosen in the panel are in, their
 * places are held (ColoniesWait), and then they are drawn once.
 */
function SavedColonies({ row, sessionId, alone, chosenNames, leadersWaiting, winner }: {
  row: LibraryRow;
  sessionId: string;
  /** True where no leader's file under it says the run waits for the connection. */
  alone: boolean;
  /** The leaders the panel's ranked list chose, by name. */
  chosenNames?: readonly string[];
  /** The records that list ranks are still being read, so which leaders it chose is not known. */
  leadersWaiting: boolean;
  /** The run's winner, first among equals in the ranking. */
  winner?: string;
}) {
  const saved = useSavedRun(sessionId);
  const online = useBackOnline(saved.refresh);
  const phone = useMediaQuery('(max-width: 599px)');
  const { scenario, waiting: scenarioWaiting } = useRunScenario(row.scenarioId, Boolean(saved.state));
  const waiting = !saved.error && (!saved.state || leadersWaiting || scenarioWaiting);
  const stalled = useLoadingPhase(waiting, { key: 'library-run-panel', restart: saved.attempt }) === 'stalled';
  const ranksHere = Boolean(saved.state) && saved.state!.actorIds.length >= 3 && chosenNames === undefined;
  const leaders = React.useMemo(() => ranksHere && saved.state ? rankLeaders(leadersOfState(saved.state), winner) : [], [ranksHere, saved.state, winner]);
  const [chosen, setChosen] = React.useState<string[] | null>(null);
  const picked = shownLeaders(chosen, leaders, phone);
  if (!online && !saved.state) return alone ? <p className={styles.note} role="status">{OFFLINE_RUN}</p> : null;
  if (saved.error || (!saved.state && stalled)) {
    return <LoadProblem message={saved.error ? RUN_FILE_FAILED : RUN_FILE_STALLED} onRetry={saved.retry} />;
  }
  // A replay in hand whose leaders' records hang is drawn without them.
  if (!saved.state || (waiting && !stalled)) return <ColoniesWait row={row} ranks={chosenNames === undefined} said={alone} />;
  const state = saved.state;
  const found = ranksHere || !chosenNames ? undefined : actorsNamed(chosenNames, state);
  const ids = ranksHere ? picked : found?.filter((id): id is string => id !== undefined);
  // One of two chosen is not in the replay: their place says so, and the other keeps its own.
  const gap = found?.length === 2 && ids?.length === 1 ? found.indexOf(undefined) : -1;
  return (
    <div>
      {ranksHere && <LeadersRanked leaders={leaders} chosen={picked} single={phone} onChoose={setChosen} />}
      {/* Leaders chosen in the panel's ranked list, none of them in the replay: no other leader's colony stands for them. */}
      {chosenNames && chosenNames.length > 0 && ids?.length === 0
        ? <p className={styles.note}>{chosenNames.length === 1 ? COLONY_NOT_IN_REPLAY : NO_CHOSEN_COLONY}</p>
        : <Colonies state={state} runKey={row.key} scenarioId={row.scenarioId} scenario={scenario} chosen={ids} absent={gap < 0 ? undefined : { place: gap, name: chosenNames![gap]! }} />}
    </div>
  );
}

/**
 * Whether the browser is online. As the connection returns, the open run is
 * read again, whatever it shows (a read from before the drop, one from
 * memory, or none), and what it shows stays until the answer comes.
 */
function useBackOnline(refresh: () => void): boolean {
  const online = useOnline();
  const was = React.useRef(online);
  React.useEffect(() => {
    if (online && !was.current) refresh();
    was.current = online;
  }, [online, refresh]);
  return online;
}

/** A visitor's own run's leader: its record, its file's report and its swarm. */
function LeaderDetail({ runId, named, onLoaded, onMissing, onFileRead, onFileGone }: {
  runId: string;
  /** The leaders' tabs stand over it and name the leader shown. */
  named: boolean;
  onLoaded: (runId: string, loaded: { artifact: import('../../../../engine/schema/index.js').RunArtifact; verdict: Record<string, unknown> | null }) => void;
  onMissing: () => void;
  /** The server has said whether it holds the leader's file, or the read has failed. */
  onFileRead?: () => void;
  /** Whether the server holds the leader's record and not its file. */
  onFileGone?: (runId: string, gone: boolean) => void;
}) {
  const { record, artifact, verdict, loading, error, status, retry, refresh } = useRunArtifact(runId);
  // The server answered that it keeps the record and not the file: that is no failed read. A file it has and
  // could not read is one (`unreadable`), and says so with Retry.
  const gone = status === 'unavailable' || status === 'missing';
  React.useEffect(() => { onFileGone?.(runId, gone); }, [runId, gone, onFileGone]);
  const answered = status !== null;
  React.useEffect(() => { if (answered) onFileRead?.(); }, [answered, onFileRead]);
  const online = useBackOnline(refresh);
  React.useEffect(() => {
    if (artifact) onLoaded(runId, { artifact, verdict: (verdict ?? null) as Record<string, unknown> | null });
  }, [runId, artifact, verdict, onLoaded]);
  React.useEffect(() => {
    if (status === 'not_found') onMissing();
  }, [status, onMissing]);
  const metricSpecs: Record<string, MetricSpec> = React.useMemo(() => {
    if (!artifact) return {};
    const out: Record<string, MetricSpec> = {};
    const first = artifact.trajectory?.timepoints?.[0] as { worldSnapshot?: { metrics?: Record<string, number> } } | undefined;
    for (const id of Object.keys(first?.worldSnapshot?.metrics ?? {})) out[id] = { id, label: id, range: [0, 1] };
    return out;
  }, [artifact]);
  if (!online && !artifact) return <p className={styles.note} role="status">{OFFLINE_RUN}</p>;
  if (loading && !artifact) {
    return (
      <>
        <p className="sr-only" role="status">{RUN_LOADING}</p>
        <PlaceholderFrame phase="placeholder" className={styles.leaderWaits} data-testid="library-run-leader-placeholder">
          {['38%', '96%', '90%', '72%'].map(width => <PlaceholderLine key={width} width={width} />)}
        </PlaceholderFrame>
      </>
    );
  }
  const line = record && (!named || record.actorArchetype)
    ? <p className={styles.leaderLine} data-testid="library-run-leader-line"><LeaderLine record={record} named={named} /></p> : null;
  if (gone) {
    return (
      <div data-testid="library-run-leader">
        {line}
        <p className={styles.note} data-testid="library-run-file-not-kept">{FILE_NOT_KEPT}</p>
      </div>
    );
  }
  if (error && status !== 'ok' && status !== 'not_found') return <LoadProblem message={RUN_FILE_FAILED} onRetry={retry} />;
  if (!artifact || !record) return null;
  return (
    <div data-testid="library-run-leader">
      {line}
      <SwarmPanel artifact={artifact} />
      <section className={styles.report} aria-label="Report">
        {artifact.metadata.mode === 'turn-loop'
          ? <ReportViewAdapter artifact={artifact} />
          : <BatchArtifactView artifact={artifact} metricSpecs={metricSpecs} />}
      </section>
    </div>
  );
}

/**
 * A run of the visitor's of three leaders and more: its leaders' records,
 * each with its population at the last turn. A read that fails says so
 * (`failed`) and keeps what was read before; it is read again on Retry and
 * as the connection returns.
 */
function useBundleLeaders(runKey: string, runIds: readonly string[], on: boolean): {
  leaders: RankedLeader[] | null;
  failed: boolean;
  retry: () => void;
  /** Changes with each Retry, so a loading part starts its count over. */
  attempt: number;
} {
  const [members, setMembers] = React.useState<RankedLeader[] | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const retry = React.useCallback(() => setAttempt(value => value + 1), []);
  const online = useOnline();
  const ids = runIds.join(',');
  React.useEffect(() => {
    if (online && failed) retry();
  }, [online]); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => {
    if (!on) return;
    const ctrl = new AbortController();
    type Member = { runId: string; actorName?: string; actorArchetype?: string; summaryTrajectory?: number[]; summaryMetric?: string; mode?: string };
    // The list ranks by population: a leader's line counts only where it draws population (a turn loop's record from
    // before the metric was kept drew it, as every turn loop records it).
    const population = (member: Member) => (member.summaryMetric ?? (member.mode === 'batch-trajectory' || member.mode === 'batch-point' ? undefined : 'population')) === 'population';
    fetch(`/api/v1/bundles/${encodeURIComponent(runKey)}`, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { members?: Member[] }) => {
        setFailed(false);
        setMembers((data.members ?? []).map(member => ({
          id: member.runId,
          name: member.actorName ?? UNNAMED_LEADER,
          archetype: member.actorArchetype,
          figure: population(member) && member.summaryTrajectory && member.summaryTrajectory.length > 0 ? member.summaryTrajectory[member.summaryTrajectory.length - 1] : undefined,
        })));
      })
      // No leader is named from a read that failed: names stand for leaders found in a replay.
      .catch((err: Error) => { if (err.name !== 'AbortError') setFailed(true); });
    return () => ctrl.abort();
  }, [runKey, ids, on, attempt]);
  return { leaders: members, failed, retry, attempt };
}

/** One line of the phone's More menu: a key, a link, or the Export files under their group's name. */
interface MoreEntry {
  name: string;
  /** The line's name when it says more than its words ("Reports, shown in this panel"). */
  label?: string;
  href?: string;
  onPick?: () => void;
  disabled?: boolean;
  describedBy?: string;
  /** Set apart under a rule: Delete. */
  apart?: boolean;
  /** Stands under the Export group's name. */
  exportFile?: boolean;
}

/**
 * The phone's More key and its menu, which holds every key of the open run
 * but Watch, Delete set apart under a rule. It stands over the panel, placed
 * from its key, opens on its first line, moves by the arrow keys, and closes
 * by Escape, a press outside or a pick, giving focus back to its key.
 */
function MoreMenu({ entries, keyRef }: { entries: readonly MoreEntry[]; keyRef: React.RefObject<HTMLButtonElement | null> }) {
  const [open, setOpen] = React.useState(false);
  const [place, setPlace] = React.useState<React.CSSProperties>({});
  const menuId = React.useId();
  const boxRef = React.useRef<HTMLDivElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback((focusKey: boolean) => {
    setOpen(false);
    if (focusKey) requestAnimationFrame(() => keyRef.current?.focus());
  }, [keyRef]);
  // A pick that opens something of its own (the delete question, the line that picks a second run) keeps the focus it gives;
  // a pick that opens nothing gives focus back to More, as the menu that held it is gone.
  const picked = React.useCallback(() => {
    setOpen(false);
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (!at || at === document.body || !at.isConnected) keyRef.current?.focus();
    });
  }, [keyRef]);
  React.useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    requestAnimationFrame(() => menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])')?.focus());
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const placeFrom = (box: DOMRect): React.CSSProperties => {
    const width = Math.min(window.innerWidth - 2 * MENU_EDGE, 18 * 16);
    const left = Math.max(MENU_EDGE, Math.min(box.right - width, window.innerWidth - width - MENU_EDGE));
    // Under the key while the window has room for the menu, else over it.
    const below = window.innerHeight - box.bottom >= Math.min(entries.length * 48 + 64, window.innerHeight / 2);
    return below ? { top: box.bottom + 4, left, width, maxHeight: window.innerHeight - box.bottom - 12 }
      : { bottom: window.innerHeight - box.top + 4, left, width, maxHeight: box.top - 12 };
  };
  useMenuByKey(open, keyRef, menuRef, placeFrom, setPlace, () => setOpen(false));
  const toggle = () => {
    if (open) return close(false);
    const box = keyRef.current?.getBoundingClientRect();
    if (box) setPlace(placeFrom(box));
    setOpen(true);
  };
  const line = (entry: MoreEntry) => entry.href && !entry.disabled ? (
    <a key={entry.name} role="menuitem" className={styles.menuLine} href={entry.href} aria-label={entry.label} onClick={() => { entry.onPick?.(); setOpen(false); }}>{entry.name}</a>
  ) : (
    <button key={entry.name} type="button" role="menuitem" className={styles.menuLine} disabled={entry.disabled} aria-label={entry.label}
      aria-describedby={entry.describedBy} onClick={() => { picked(); entry.onPick?.(); }}>{entry.name}</button>
  );
  const files = entries.filter(entry => entry.exportFile);
  const firstFile = entries.findIndex(entry => entry.exportFile);
  return (
    <div className={styles.moreBox} ref={boxRef} onKeyDown={event => {
      if (!open) return;
      if (event.key === 'Escape') {
        event.stopPropagation();
        close(true);
        return;
      }
      if (event.key === 'Tab') {
        setOpen(false);
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [])];
      const at = items.indexOf(document.activeElement as HTMLElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : event.key === 'ArrowDown' ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
      items[next]?.focus();
    }}>
      <button ref={keyRef} type="button" className={styles.key} aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? menuId : undefined} onClick={toggle}>
        More<span className={styles.caret} aria-hidden="true">▾</span>
      </button>
      {/* Over the whole window: the tab is a size container, which would hold a fixed menu inside its own box. */}
      {open && createPortal(
        <div id={menuId} ref={menuRef} role="menu" aria-label="More" className={styles.more} style={place}>
          {entries.map((entry, index) => {
            if (entry.exportFile) {
              if (index !== firstFile) return null;
              return (
                <div key="export" role="group" aria-label="Export" className={styles.menuGroup}>
                  <span className={styles.menuGroupName} aria-hidden="true">Export</span>
                  {files.map(line)}
                </div>
              );
            }
            return entry.apart ? (
              <React.Fragment key={entry.name}>
                <div role="separator" className={styles.menuRule} />
                {line(entry)}
              </React.Fragment>
            ) : line(entry);
          })}
        </div>,
        document.body,
      )}
    </div>
  );
}

export interface RunPanelProps {
  row: LibraryRow;
  /** The run's title: its saved title, else its scenario and leaders. */
  title: string;
  /** True on a phone and a tablet: the run takes the tab's width and "Runs" goes back. */
  fullWidth: boolean;
  onClose: () => void;
  /**
   * Escape inside the panel, when it does more than close: while a second
   * run is picked, Escape ends the picking and the panel stays. Close
   * when not given.
   */
  onEscape?: () => void;
  /** The copy of this run the browser keeps, when it keeps one. */
  keptCopy?: LocalHistoryEntry;
  /** Puts the browser's copy of a run on the Watch tab. */
  onWatchCopy?: (entry: LocalHistoryEntry) => void;
  /** Saves the browser's copy of a run as a file. */
  onExportCopy?: (entry: LocalHistoryEntry) => void;
  /** A run is running: Watch of a kept copy waits until it ends. */
  runLive?: boolean;
  /** A finished run is on screen: Watch of a kept copy asks before it replaces it. */
  runOpen?: boolean;
  /** The server said this run is not on it. */
  onMissing?: (row: LibraryRow) => void;
  /** A replay was counted on the server. */
  onReplayed?: () => void;
  /** The leader record an old link named: the panel opens on that leader. */
  initialRunId?: string;
  /** Focus the panel's title as it opens: a run opened by a press or a link. */
  takeFocus?: boolean;
  /** Removes the browser's copy of a run. */
  onRemoveCopy?: (entry: LocalHistoryEntry) => void;
  /** The copies this browser keeps of the run's saved replay, written as it was watched: they go with the run. */
  replayCopies?: LocalHistoryEntry[];
  /** The run was deleted: the list follows. */
  onDeleted?: (row: LibraryRow) => void;
  /** Starts the choice of a second run to set beside this one. */
  onCompare?: () => void;
  /** True when there is no second run to compare with. */
  compareInactive?: boolean;
}

/**
 * A run open beside the Library's list (a region, never a dialog): what it
 * was and where it is kept, its colonies as the run view's fields, how it
 * came out, its keys and, for a visitor's own run, each leader's record and
 * report.
 */
export function RunPanel(props: RunPanelProps) {
  const { row, title, fullWidth, onClose, keptCopy, onWatchCopy, onExportCopy, runLive = false, runOpen = false } = props;
  const titleId = React.useId();
  const waitsId = React.useId();
  const keptId = React.useId();
  const shareLink = useShareLink();
  const clearShare = shareLink.clear;
  const phone = useMediaQuery('(max-width: 599px)');
  const [asking, setAsking] = React.useState(false);
  const [deleting, setDeleting] = React.useState<'no' | 'asking' | 'working' | 'failed' | 'running'>('no');
  const deleteKeyRef = React.useRef<HTMLButtonElement>(null);
  const moreKeyRef = React.useRef<HTMLButtonElement>(null);
  // The leader whose record, report and file the panel shows, by the record's id: a list that reads the run's leaders in
  // another order moves none of them. An old link's leader record opens on that leader, else the first.
  const [shownId, setShownId] = React.useState<string | undefined>(() => {
    const ids = props.row.runIds ?? (props.row.kind === 'own' ? [props.row.openId] : []);
    return props.initialRunId && ids.includes(props.initialRunId) ? props.initialRunId : ids[0];
  });
  // A run of three leaders and more compares its own leaders in the panel.
  const [leadersCompared, setLeadersCompared] = React.useState(false);
  const compareId = React.useId();
  const online = useOnline();
  const inactiveId = React.useId();
  const [missing, setMissing] = React.useState(false);
  const loaded = React.useRef<{ runId: string; artifact: import('../../../../engine/schema/index.js').RunArtifact; verdict: Record<string, unknown> | null } | null>(null);
  const reportRef = React.useRef<HTMLDivElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (props.takeFocus) headingRef.current?.focus();
  }, [props.takeFocus, row.key]);
  // A run that comes to stand for the key (a link's run read whole once the
  // list loads) is read afresh: its leaders and whether it is on the server.
  const leaderKey = (props.row.runIds ?? []).join(',');
  // The loaded file stays: it is the shown leader's, which a leader joining
  // the run does not change. Choosing another leader lets it go
  // (chooseLeader), and another run is another panel (keyed by its row).
  React.useEffect(() => {
    clearShare();
    setMissing(false);
  }, [row.key, leaderKey, clearShare]);

  const own = row.kind === 'own';
  const runIds = row.runIds ?? (own ? [row.openId] : []);
  const replay = useReplay(own ? runIds : [], props.onReplayed);
  // The browser's copy of the run: the row itself, or the copy that joins a run the server holds.
  const copyEntry = row.kind === 'browser' ? keptCopy : own && !row.sessionId ? keptCopy : undefined;
  // A digital twin's panel draws no colony: its result is the twin's own view, on Watch.
  const twin = row.twin !== undefined;
  const copyState = React.useMemo(() => (row.kind === 'browser' && keptCopy && !twin ? computeGameState(keptCopy.events, true) : null), [row.kind, keptCopy, twin]);
  // The shown leader while the run holds it; a leader the run no longer lists shows no record, never another's.
  const shownRunId = shownId !== undefined && runIds.includes(shownId) ? shownId : undefined;
  // Whose file is loaded, and whose record is held without its file: each counts for the leader shown alone, so a
  // file read for one leader is never exported, nor a missing file said, under another's name.
  const [readyFor, setReadyFor] = React.useState<string | null>(null);
  const [goneFor, setGoneFor] = React.useState<string | null>(null);
  // Whether the first leader's file was asked after and answered for: until then the panel does not say where its report is.
  const [fileRead, setFileRead] = React.useState(false);
  const onFileRead = React.useCallback(() => setFileRead(true), []);
  const fileReady = shownRunId !== undefined && readyFor === shownRunId;
  const fileGone = shownRunId !== undefined && goneFor === shownRunId;
  const onLoaded = React.useCallback((runId: string, value: { artifact: NonNullable<typeof loaded.current>['artifact']; verdict: Record<string, unknown> | null }) => {
    loaded.current = { runId, ...value };
    setReadyFor(runId);
  }, []);
  const onFileGone = React.useCallback((runId: string, gone: boolean) => {
    setGoneFor(now => gone ? runId : now === runId ? null : now);
  }, []);
  const chooseLeader = (runId: string) => {
    if (runId !== shownId) setShownId(runId);
  };
  // A run going live while the question is open closes it: Watch waits.
  React.useEffect(() => {
    if (runLive) setAsking(false);
  }, [runLive]);
  const onMissingRef = React.useRef(props.onMissing);
  onMissingRef.current = props.onMissing;
  const onMissing = React.useCallback(() => {
    setMissing(true);
    onMissingRef.current?.(row);
  }, [row]);

  // A run of the visitor's of three leaders and more: its leaders ranked, two chosen (one on a phone).
  const ownCohort = own && runIds.length >= 3;
  const bundle = useBundleLeaders(row.key, runIds, ownCohort);
  const bundleLeaders = bundle.leaders;
  const leadersWaiting = ownCohort && !bundleLeaders && !bundle.failed;
  const leadersStalled = useLoadingPhase(leadersWaiting, { restart: bundle.attempt }) === 'stalled';
  const winner = row.outcome.kind === 'ranked' || row.outcome.kind === 'verdict' ? row.outcome.name : undefined;
  const ranked = React.useMemo(() => bundleLeaders ? rankLeaders(bundleLeaders, winner) : [], [bundleLeaders, winner]);
  const [chosenLeaders, setChosenLeaders] = React.useState<string[] | null>(() => props.initialRunId && runIds.includes(props.initialRunId) && runIds.length >= 3 ? [props.initialRunId] : null);
  const chosen = shownLeaders(chosenLeaders, ranked, phone);
  const chooseRanked = (next: string[]) => {
    setChosenLeaders(next);
    // The first chosen leader's record and report stand under the keys.
    if (next[0]) chooseLeader(next[0]);
  };
  // Once ranked, the record shown is the first chosen leader's.
  const firstChosen = chosen[0];
  React.useEffect(() => {
    if (ownCohort && firstChosen && !chosenLeaders) chooseLeader(firstChosen);
  }, [ownCohort, firstChosen]); // eslint-disable-line react-hooks/exhaustive-deps
  // The chosen leaders by name, for the replay's colonies; none while the records did not load, so the replay ranks its own.
  const chosenNames = ownCohort && !bundle.failed ? chosen.map(id => ranked.find(one => one.id === id)?.name ?? '').filter(Boolean) : undefined;

  const date = dateWords(row.createdAt);
  const leaderFact = row.leaderCount >= 3 ? leadersWords(row) : row.leaders.map(l => l.name).join(' and ');
  // A run with no title of its own is titled by its scenario and leaders (LibraryTab), which the facts then leave out.
  const titledByFacts = title === [row.scenario, leaderFact].filter(Boolean).join(', ');
  const facts = [
    twin ? DIGITAL_TWIN : null,
    titledByFacts ? null : row.scenario,
    titledByFacts ? null : leaderFact,
    turnsWords(row.turns).words,
    date.time ? `${date.day} ${date.year}, ${date.time}` : `${date.day} ${date.year}`,
    costFact(row.costUSD),
    runTimeWords(row.durationMs) ? `${runTimeWords(row.durationMs)} run time` : null,
  ].filter(Boolean) as string[];
  const kept = row.kind === 'example' ? null
    : row.kind === 'browser' ? KEPT_IN_BROWSER
      : row.sessionId ? KEPT_ON_SERVER
        : copyEntry ? KEPT_IN_BROWSER : fileGone ? REPLAY_AND_FILE_LET_GO : REPLAY_LET_GO;
  // Its last sentence, that the report is here, holds its place unread until the file's read has answered.
  const reportUnknown = kept === REPLAY_LET_GO && shownRunId !== undefined && !fileRead;

  const copyLink = () => {
    sendEvent('library_panel_key', { key: 'copy_link' });
    shareLink.share(runLink(row));
  };
  const pressed = (key: 'watch' | 'reports' | 'compare') => () => sendEvent('library_panel_key', { key });
  // The Watch key that asked the Replace question takes focus back when the question closes on Keep it.
  const watchRef = React.useRef<HTMLButtonElement>(null);
  const keepRun = () => {
    setAsking(false);
    requestAnimationFrame(() => watchRef.current?.focus());
  };
  // Offline, each key that asks the server is inactive, and one line names
  // them. Watch and Reports of a saved replay open a page the server
  // sends; a run only this browser keeps is watched, saved and deleted here.
  const asksServer = [
    ...(row.sessionId ? (twin ? ['Watch'] : ['Watch', 'Reports']) : []),
    ...(twin ? [] : ['Compare']),
    ...(own ? ['Replay', 'Export'] : []),
    ...(row.kind === 'own' || row.kind === 'saved' ? ['Delete'] : []),
  ];
  const offlineId = online || asksServer.length === 0 ? undefined : inactiveId;
  const compare = () => {
    pressed('compare')();
    if (ownCohort) setLeadersCompared(value => !value);
    else props.onCompare?.();
  };
  const watchCopy = () => {
    if (!copyEntry || !onWatchCopy) return;
    pressed('watch')();
    if (runOpen) setAsking(true);
    else onWatchCopy(copyEntry);
  };
  // The run's copy in this browser goes with it, whichever row it is.
  const browserCopy = row.kind === 'browser' ? keptCopy : keptCopy && row.launchKey && keptCopy.runKey === row.launchKey ? keptCopy : undefined;
  const deleteRun = async () => {
    setDeleting('working');
    try {
      if (row.kind !== 'browser') {
        const key = row.kind === 'saved' ? row.sessionId ?? row.openId : row.key;
        const res = await fetch(`/api/v1/runs/by-key/${encodeURIComponent(key)}`, { method: 'DELETE' });
        if (res.status === 409) {
          setDeleting('running');
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      }
      // What was read of it goes from memory too, so it is not shown while offline.
      for (const id of runIds) forgetRunArtifact(id);
      if (row.sessionId) {
        forgetSavedRun(row.sessionId);
        forgetDeletedTwin(row.sessionId);
      }
      if (browserCopy) props.onRemoveCopy?.(browserCopy);
      for (const copy of props.replayCopies ?? []) if (copy !== browserCopy) props.onRemoveCopy?.(copy);
      sendEvent('library_run_delete', { kept: row.kind === 'browser' ? 'browser' : 'server' });
      setDeleting('no');
      props.onDeleted?.(row);
    } catch {
      setDeleting('failed');
    }
  };
  const keepDelete = () => {
    setDeleting('no');
    // On a phone Delete stood in the More menu, which closed: focus goes back to More.
    requestAnimationFrame(() => (deleteKeyRef.current ?? moreKeyRef.current)?.focus());
  };
  const deleteNamed = [
    row.scenario,
    `${dateWords(row.createdAt).day} ${dateWords(row.createdAt).year}`,
    row.leaderCount >= 3 ? leadersWords(row) : row.leaders.map(l => l.name).join(' and '),
  ].filter(Boolean).join(', ');
  const exportOwn = async (format: 'json' | 'html' | 'pdf') => {
    const file = loaded.current;
    if (!file || file.runId !== shownRunId) throw new Error('The run file has not loaded.');
    await downloadRunReport(file.artifact, file.artifact.metadata.runId, file.verdict, format);
  };
  // The phone's More menu exports as the Export key's menu does: the file, and a line if it was not made.
  const [moreExportFailed, setMoreExportFailed] = React.useState(false);
  const shareRef = React.useRef<HTMLDivElement>(null);
  const exportRef = React.useRef<HTMLParagraphElement>(null);
  const replayRef = React.useRef<HTMLDivElement>(null);
  useAnswerInSight(shareRef, shareLink.shared);
  useAnswerInSight(exportRef, moreExportFailed);
  useAnswerInSight(replayRef, replay.state.kind === 'idle' ? null : replay.state);
  const exportFromMore = (format: 'json' | 'html' | 'pdf') => {
    sendEvent('library_panel_key', { key: `export_${format}` });
    setMoreExportFailed(false);
    exportOwn(format).catch(() => setMoreExportFailed(true));
  };
  // Focus goes to the report itself, so the key or menu the press came from never scrolls back over it.
  const showReport = () => {
    pressed('reports')();
    reportRef.current?.scrollIntoView({ block: 'start' });
    reportRef.current?.focus({ preventScroll: true });
  };

  if (missing) {
    return (
      <section className={styles.panel} role="region" aria-labelledby={titleId} data-testid="library-run-panel" data-full-width={fullWidth ? 'true' : undefined}
        onKeyDown={event => {
          // Escape closes it, as it closes the panel of a run that is here.
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}>
        <div className={styles.head}>
          <h3 id={titleId} className={styles.title} tabIndex={-1} ref={headingRef}>{title}</h3>
        </div>
        <p className={styles.facts}>This run is not on this server.</p>
        <div className={styles.keys}><button type="button" className={styles.key} onClick={onClose}>Back to the list</button></div>
      </section>
    );
  }

  const compareInactive = !ownCohort && props.compareInactive;
  const watchKey = row.sessionId && !online ? (
    <button type="button" className={styles.primary} disabled aria-describedby={offlineId}>Watch</button>
  ) : row.sessionId ? (
    <a className={styles.primary} href={replayHref(row.sessionId, 'sim')} onClick={pressed('watch')}>Watch</a>
  ) : copyEntry && onWatchCopy ? (
    <button ref={watchRef} type="button" className={styles.primary} disabled={runLive} aria-describedby={runLive ? waitsId : undefined} onClick={watchCopy}>Watch</button>
  ) : (
    <button type="button" className={styles.primary} disabled aria-describedby={keptId}>Watch</button>
  );
  // The phone's More menu: every key but Watch, in the row's order, Delete set apart.
  const moreEntries: MoreEntry[] = [
    ...(twin ? []
      : row.sessionId ? [{ name: 'Reports', href: online ? replayHref(row.sessionId, 'reports') : undefined, onPick: pressed('reports'), disabled: !online, describedBy: offlineId }]
        : own ? [{ name: 'Reports', label: 'Reports, shown in this panel', onPick: showReport }] : []),
    ...(twin ? [] : [{ name: 'Compare', onPick: compare, disabled: !online || compareInactive, describedBy: offlineId ?? (compareInactive ? compareId : undefined) }]),
    ...(own ? [{ name: 'Replay', onPick: () => void replay.run(), disabled: !online || replay.state.kind === 'running', describedBy: offlineId }] : []),
    ...(own ? (['json', 'html', 'pdf'] as const).map(format => ({
      name: format === 'json' ? 'Run file (.json)' : `Report (.${format})`, exportFile: true,
      onPick: () => exportFromMore(format), disabled: !online || !fileReady, describedBy: offlineId,
    })) : []),
    ...(row.kind === 'browser' && copyEntry && onExportCopy ? [{ name: 'Export', onPick: () => onExportCopy(copyEntry) }] : []),
    ...(row.kind !== 'browser' ? [{ name: 'Copy link', onPick: copyLink }] : []),
    ...(row.kind !== 'example' ? [{
      name: 'Delete', apart: true, onPick: () => setDeleting('asking'),
      disabled: !online && row.kind !== 'browser', describedBy: row.kind !== 'browser' ? offlineId : undefined,
    }] : []),
  ];

  return (
    <section className={styles.panel} role="region" aria-labelledby={titleId} data-full-width={fullWidth ? 'true' : undefined}
      data-testid="library-run-panel" data-kind={row.kind} data-twin={twin ? 'true' : undefined}
      onKeyDown={event => {
        // A card pinned on a field closes first, by its own Escape.
        const pinned = event.currentTarget.querySelector('[data-run-card-pinned]');
        if (event.key === 'Escape' && !asking && deleting === 'no' && !(pinned && pinned.childElementCount > 0)) {
          event.stopPropagation();
          (props.onEscape ?? onClose)();
        }
      }}>
      <div className={styles.head}>
        {fullWidth && <button type="button" className={styles.back} onClick={onClose}>
          <span aria-hidden="true">‹</span> Runs
        </button>}
        <h3 id={titleId} className={styles.title} tabIndex={-1} ref={headingRef}>{title}</h3>
        {!fullWidth && <button type="button" className={styles.close} onClick={onClose} aria-label="Close">
          <span aria-hidden="true">×</span>
        </button>}
      </div>
      <p className={styles.facts}>{facts.join(' · ')}</p>
      {kept && <p className={styles.kept} id={keptId}>
        {reportUnknown ? <>{REPLAY_AND_FILE_LET_GO}{' '}<span className={styles.unread} aria-hidden="true">{REPLAY_LET_GO.slice(REPLAY_AND_FILE_LET_GO.length).trim()}</span></> : kept}
      </p>}
      {ownCohort && bundleLeaders && (
        <LeadersRanked leaders={ranked} chosen={chosen} single={phone} onChoose={chooseRanked} />
      )}
      {leadersWaiting && (leadersStalled ? <LoadProblem message={RUN_FILE_STALLED} onRetry={bundle.retry} />
        : <PlaceholderFrame phase="placeholder"><RankedPlaceholder count={runIds.length} /></PlaceholderFrame>)}
      {/* A replay ranks its own leaders where the records did not load; with none, the failed read says so. */}
      {ownCohort && bundle.failed && !bundleLeaders && !row.sessionId && online && <LoadProblem message={LEADERS_FAILED} onRetry={bundle.retry} />}
      {/* A digital twin has no colony to draw and no verdict to name: its result is on Watch. */}
      {!twin && <>
        <div className={styles.grids}>
          {row.sessionId ? <SavedColonies row={row} sessionId={row.sessionId} alone={!(own && shownRunId)} chosenNames={chosenNames} leadersWaiting={leadersWaiting} winner={winner} />
            : copyState ? <CopyColonies state={copyState} row={row} /> : null}
        </div>
        <p className={styles.outcome} data-testid="library-run-outcome">{outcomeWords(row.outcome)}</p>
      </>}
      <div className={styles.keys} data-phone={phone ? 'true' : undefined}>
        {watchKey}
        {phone ? <MoreMenu entries={moreEntries} keyRef={moreKeyRef} /> : <>
          {twin ? null : row.sessionId && !online ? (
            <button type="button" className={styles.key} disabled aria-describedby={offlineId}>Reports</button>
          ) : row.sessionId ? (
            <a className={styles.key} href={replayHref(row.sessionId, 'reports')} onClick={pressed('reports')}>Reports</a>
          ) : own ? (
            <button type="button" className={styles.key} aria-label="Reports, shown in this panel" onClick={showReport}>Reports</button>
          ) : null}
          {!twin && <button type="button" className={styles.key} aria-pressed={ownCohort ? leadersCompared : undefined}
            disabled={!online || compareInactive} aria-describedby={offlineId ?? (compareInactive ? compareId : undefined)}
            onClick={compare}>Compare</button>}
          {own && (
            <button type="button" className={styles.key} disabled={!online || replay.state.kind === 'running'} aria-describedby={offlineId} onClick={() => void replay.run()}>
              {replay.state.kind === 'running' ? 'Replaying…' : 'Replay'}
            </button>
          )}
          {own && <ExportMenu onPick={exportOwn} ready={fileReady} offlineId={offlineId} />}
          {row.kind === 'browser' && copyEntry && onExportCopy && (
            <button type="button" className={styles.key} onClick={() => onExportCopy(copyEntry)}>Export</button>
          )}
          {row.kind !== 'browser' && <button type="button" className={styles.key} onClick={copyLink}>Copy link</button>}
          {row.kind !== 'example' && <>
            {/* Delete stands apart at the row's end. */}
            <span className={styles.apart} aria-hidden="true" />
            <button ref={deleteKeyRef} type="button" className={styles.key} disabled={!online && row.kind !== 'browser'}
              aria-describedby={row.kind !== 'browser' ? offlineId : undefined} onClick={() => setDeleting('asking')}>Delete</button>
          </>}
        </>}
      </div>
      {!online && asksServer.length > 0 && <p id={inactiveId} className={styles.note}>{inactiveKeysWords(asksServer)}</p>}
      {runLive && copyEntry && !row.sessionId && <p id={waitsId} className={styles.note}>{WATCH_WAITS}</p>}
      {online && compareInactive && !twin && <p id={compareId} className={styles.note}>{COMPARE_NEEDS_TWO}</p>}
      {row.beside && <p className={styles.note} data-testid="library-twin-beside">{BESIDE_NOTE[row.beside]}</p>}
      {twin && <p className={styles.note} data-testid="library-twin-note">{TWIN_KEYS_NOTE}</p>}
      {moreExportFailed && <p ref={exportRef} role="status" className={styles.note}>The file was not made. Try again.</p>}
      {ownCohort && leadersCompared && (
        // A leader opened from the comparison becomes the first chosen: its record, its file and its field go together.
        <LeadersComparison runKey={row.key} onOpenLeader={runId => chooseRanked([runId, ...chosen.filter(id => id !== runId)].slice(0, phone ? 1 : 2))} />
      )}
      <div ref={replayRef} role="status" className={styles.status}>
        {/* From 600 px the Replay key says so itself; on a phone it stood in the More menu, which closed. */}
        {phone && replay.state.kind === 'running' && 'Replaying…'}
        {replay.state.kind === 'same' && REPLAY_SAME}
        {replay.state.kind === 'differs' && <>
          <span>{divergenceSentence(replay.state.divergence)}</span>
          <span className={styles.place}>{`At ${replay.state.divergence}`}</span>
        </>}
        {replay.state.kind === 'cannot' && replay.state.message}
        {replay.state.kind === 'failed' && REPLAY_FAILED}
      </div>
      {shareLink.shared && <div ref={shareRef}><ShareLinkNote shared={shareLink.shared} onClose={shareLink.clear} /></div>}
      {own && runIds.length === 2 && (
        <div className={styles.leaderSwitch} role="tablist" aria-label="Leaders">
          {row.leaders.slice(0, 2).map((l, index) => (
            <button key={`${l.name}-${index}`} type="button" role="tab" aria-selected={runIds[index] === shownRunId}
              className={runIds[index] === shownRunId ? styles.leaderOn : styles.leaderKey} onClick={() => { if (runIds[index]) chooseLeader(runIds[index]!); }}><AiWritten authored={l.aiName === true}>{l.name}</AiWritten></button>
          ))}
        </div>
      )}
      {own && shownRunId && (
        <div ref={reportRef} tabIndex={-1} className={styles.reportFocus} data-testid="library-run-record">
          <LeaderDetail key={shownRunId} runId={shownRunId} named={runIds.length === 2} onLoaded={onLoaded} onMissing={onMissing} onFileRead={onFileRead} onFileGone={onFileGone} />
        </div>
      )}
      {deleting !== 'no' && (
        <DeleteQuestion named={deleteNamed} browserOnly={row.kind === 'browser'} working={deleting === 'working'}
          failed={deleting === 'failed' || deleting === 'running'} running={deleting === 'running'} onDelete={() => void deleteRun()} onKeep={keepDelete} />
      )}
      {asking && copyEntry && onWatchCopy && (
        <ReplaceQuestion onKeep={keepRun} onReplace={() => {
          setAsking(false);
          if (!runLive) onWatchCopy(copyEntry);
        }} />
      )}
    </section>
  );
}
