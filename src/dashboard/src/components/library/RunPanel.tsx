/**
 * A run open beside the Library's list: a region (never a dialog) named by
 * the run's title, with what the run was, where it is kept, how it came
 * out, one row of keys, and its colonies and report.
 *
 * Each kind of row is read from its own store (libraryRows.ts):
 * - a visitor's own run from its records (GET /api/v1/runs/:runId for each
 *   leader) and, while the server holds it, its saved replay;
 * - an example run and a saved replay no record holds from the session
 *   store (GET /sessions/:id/replay), read with the Watch tab's reducer;
 * - a run this browser keeps from the browser's copy.
 *
 * Keys: Watch (the one filled key), Reports, Replay, Export and Copy link,
 * each where the run's kind has what it needs. Close, and Escape, close it
 * and return focus to its row; on a phone and a tablet it takes the tab's
 * width with "Runs" as a back key.
 *
 * @module paracosm/dashboard/library/RunPanel
 */
import * as React from 'react';
import { createPortal } from 'react-dom';
import styles from './RunPanel.module.scss';
import { WatchGridPanels } from '../sim/WatchGridPanels';
import { buildVizSnapshots } from '../viz/useVizSnapshots';
import { computeGameState, type GameState } from '../../hooks/useGameState';
import type { LocalHistoryEntry } from '../../hooks/useLocalHistory.helpers';
import { LoadProblem, PlaceholderFrame, Placeholder, useLoadingPhase, useReveal } from '../shared/Loading.js';
import { downloadRunReport } from '../shared/RunReportDownloads';
import { ReportViewAdapter } from '../reports/ReportViewAdapter.js';
import { BatchArtifactView } from '../reports/BatchArtifactView.js';
import type { MetricSpec } from '../viz/kit/index.js';
import { SwarmPanel } from './SwarmPanel.js';
import { forgetSavedRun, useSavedRun } from './hooks/useSavedRun.js';
import { forgetRunArtifact, useRunArtifact } from './hooks/useRunArtifact.js';
import { SAVED_REPLAYS_A_BROWSER } from '../../../../server/services/run-groups.js';
import { buildReplayShareUrl } from '../../hooks/shareUrl.helpers';
import { useShareLink } from '../../hooks/useShareLink';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import { AiWritten } from '../shared/AiWritten';
import type { RunRecord } from '../../../../server/services/run-record.js';
import { sendEvent } from '../../analytics/send';
import { LeadersComparison } from './LeadersComparison.js';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { inactiveKeysWords, OFFLINE_RUN } from './offline.js';

/** Why Compare is inactive: the visitor's runs and the examples together are one run. */
export const COMPARE_NEEDS_TWO = 'Compare needs a second run.';
import { costWords, dateWords, leadersWords, outcomeWords, runTimeWords, turnsWords, type LibraryRow } from './libraryRows.js';

/** What the panel says when the run's file did not load. */
export const RUN_FILE_FAILED = 'This run’s file did not load.';
/** What the panel says when the run's colonies are slow to load. */
export const RUN_FILE_STALLED = 'This run is taking longer than usual to load.';
/** Where a run is kept, as its panel says it. */
export const KEPT_ON_SERVER = 'Kept on this server, for this browser.';
export const KEPT_IN_BROWSER = 'Kept in this browser only. Export it to keep a file.';
export const REPLAY_LET_GO = `The server keeps the last ${SAVED_REPLAYS_A_BROWSER} replays for a browser, and this run’s replay was let go. Its record and report are here.`;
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
 * (it opens the run on Visualization, as the product's share links do),
 * else the Library with this run open.
 */
function runLink(row: LibraryRow): string {
  if (row.sessionId) return buildReplayShareUrl(window.location.origin, row.sessionId, 'viz');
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
 * profile a model wrote whole is one marked block.
 */
function LeaderLine({ record }: { record: RunRecord }) {
  const fields: readonly string[] = Array.isArray(record.aiAuthorship?.fields) ? record.aiAuthorship!.fields : [];
  const name = record.actorName ?? 'Unnamed leader';
  const archetype = record.actorArchetype;
  const nameAuthored = fields.includes('name');
  const archetypeAuthored = Boolean(archetype) && fields.includes('archetype');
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
 * The Export key's menu: the run's file and its report, as the run's
 * leader's record holds them. The menu stands over the panel, placed from
 * its key, since the row of keys scrolls sideways and would hide a menu
 * hung inside it; a scroll or a resize that moves the key closes it.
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
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const moved = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const resized = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', resized);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', resized);
    };
  }, [open]);
  // The connection dropped with the menu open: its lines are inactive with their key, so it closes.
  const offline = offlineId !== undefined;
  React.useEffect(() => { if (offline) setOpen(false); }, [offline]);
  const toggle = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const box = keyRef.current?.getBoundingClientRect();
    if (box) {
      const left = Math.max(MENU_EDGE, Math.min(box.left, window.innerWidth - MENU_WIDTH - MENU_EDGE));
      // Below the key while the window has room for the menu's three lines, else above it.
      const below = window.innerHeight - box.bottom >= 180;
      setPlace(below ? { top: box.bottom + 4, left } : { bottom: window.innerHeight - box.top + 4, left });
    }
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
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          keyRef.current?.focus();
        }
      }}>
      <button ref={keyRef} type="button" className={styles.key} aria-haspopup="menu" aria-expanded={open}
        aria-controls={open ? menuId : undefined} aria-describedby={offlineId} disabled={working || !ready || offline} onClick={toggle}>
        {working ? 'Preparing…' : 'Export'}
      </button>
      {open && !offline && (
        <div id={menuId} ref={menuRef} role="menu" aria-label="Export" className={styles.menu} style={place}>
          <button type="button" role="menuitem" onClick={() => void pick('json')}>Run file (.json)</button>
          <button type="button" role="menuitem" onClick={() => void pick('html')}>Report (.html)</button>
          <button type="button" role="menuitem" onClick={() => void pick('pdf')}>Report (.pdf)</button>
        </div>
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
export const DELETE_LOCAL = 'This server is yours: deleting removes the run for everyone who uses it.';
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
            ? `${named}. Deleting removes it from this browser. A file you exported stays yours.`
            : `${named}. Deleting removes its record, its file and its replay from this server and this browser. A file you exported stays yours.`}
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

/** The colonies of a run's last turn, as the Watch tab draws them, with their figures in words. */
function Colonies({ state }: { state: GameState }) {
  const colonies = React.useMemo(() => {
    const snapshots = buildVizSnapshots(state);
    return state.actorIds.map(id => {
      const last = snapshots[id]?.at(-1);
      if (!last) return null;
      const alive = last.cells.filter(cell => cell.alive).length;
      return { name: state.actors[id]?.leader?.name ?? id, turn: last.turn, alive, people: last.cells.length };
    }).filter((colony): colony is NonNullable<typeof colony> => colony !== null);
  }, [state]);
  return (
    <>
      <WatchGridPanels state={state} final layout="report" />
      <ul className={styles.colonies} aria-label="Colonies at the last turn">
        {colonies.map(colony => (
          <li key={colony.name}>{`${colony.name}’s colony at turn ${colony.turn}: ${colony.alive} of ${colony.people} alive`}</li>
        ))}
      </ul>
    </>
  );
}

/** A saved replay's colonies, read whole from the session store. */
function SavedColonies({ sessionId, alone }: { sessionId: string; /** True where no leader's file under it says the run waits for the connection. */ alone: boolean }) {
  const saved = useSavedRun(sessionId);
  const online = useBackOnline(saved.refresh);
  const waiting = saved.loading && !saved.state;
  const phase = useLoadingPhase(waiting, { key: 'library-run-panel', restart: saved.attempt });
  const reveal = useReveal('library-run-panel', Boolean(saved.state));
  if (!online && !saved.state) return alone ? <p className={styles.note} role="status">{OFFLINE_RUN}</p> : null;
  if (saved.error || (waiting && phase === 'stalled')) {
    return <LoadProblem message={saved.error ? RUN_FILE_FAILED : RUN_FILE_STALLED} onRetry={saved.retry} />;
  }
  if (waiting) {
    return (
      <PlaceholderFrame phase={phase} className={styles.gridsPlaceholder} data-testid="library-run-panel-placeholder">
        <Placeholder box="run-panel-grids" fill />
      </PlaceholderFrame>
    );
  }
  return saved.state ? <div className={reveal}><Colonies state={saved.state} /></div> : null;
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
function LeaderDetail({ runId, onLoaded, onMissing }: {
  runId: string;
  onLoaded: (loaded: { artifact: import('../../../../engine/schema/index.js').RunArtifact; verdict: Record<string, unknown> | null }) => void;
  onMissing: () => void;
}) {
  const { record, artifact, verdict, loading, error, status, retry, refresh } = useRunArtifact(runId);
  const online = useBackOnline(refresh);
  const reveal = useReveal('library-run-leader', Boolean(artifact && record));
  React.useEffect(() => {
    if (artifact) onLoaded({ artifact, verdict: (verdict ?? null) as Record<string, unknown> | null });
  }, [artifact, verdict, onLoaded]);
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
  if (loading && !artifact) return <p className={styles.note} role="status">Loading the run…</p>;
  if (error && status !== 'ok' && status !== 'not_found') return <LoadProblem message={RUN_FILE_FAILED} onRetry={retry} />;
  if (!artifact || !record) return null;
  return (
    <div className={reveal} data-testid="library-run-leader">
      <p className={styles.leaderLine} data-testid="library-run-leader-line"><LeaderLine record={record} /></p>
      <SwarmPanel artifact={artifact} />
      <section className={styles.report} aria-label="Report">
        {artifact.metadata.mode === 'turn-loop'
          ? <ReportViewAdapter artifact={artifact} />
          : <BatchArtifactView artifact={artifact} metricSpecs={metricSpecs} />}
      </section>
    </div>
  );
}

/** The leaders of a run of three and more, one line a leader, with a find field from 13 up. */
function LeadersList({ runKey, runIds, chosen, onChoose }: {
  runKey: string;
  runIds: readonly string[];
  chosen?: string;
  onChoose: (runId: string) => void;
}) {
  const [members, setMembers] = React.useState<Array<{ runId: string; actorName?: string; actorArchetype?: string; costUSD?: number }> | null>(null);
  const [find, setFind] = React.useState('');
  React.useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/v1/bundles/${encodeURIComponent(runKey)}`, { signal: ctrl.signal })
      .then(r => r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
      .then((data: { members?: Array<{ runId: string; actorName?: string; actorArchetype?: string; costUSD?: number }> }) => setMembers(data.members ?? []))
      .catch(() => setMembers(runIds.map(runId => ({ runId }))));
    return () => ctrl.abort();
  }, [runKey, runIds]);
  if (!members) return null;
  const words = find.trim().toLowerCase();
  const shown = words ? members.filter(m => `${m.actorName ?? ''} ${m.actorArchetype ?? ''}`.toLowerCase().includes(words)) : members;
  return (
    <section className={styles.leaders} aria-label="Leaders">
      {members.length >= 13 && (
        <label className={styles.find}>
          <span>Find a leader</span>
          <input type="search" value={find} onChange={event => setFind(event.target.value)} placeholder={'Find a leader\u2026'} />
        </label>
      )}
      <ul className={styles.leaderLines}>
        {shown.map((member, index) => (
          <li key={member.runId}>
            <button type="button" aria-pressed={member.runId === chosen} onClick={() => onChoose(member.runId)}>
              <span>{`${index + 1}. ${member.actorName ?? 'Unnamed leader'}`}</span>
              <span className={styles.quiet}>{[member.actorArchetype, costWords(member.costUSD)].filter(Boolean).join(' · ')}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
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
 * was, where it is kept, how it came out, its keys, its colonies and, for
 * a visitor's own run, each leader's record and report.
 */
export function RunPanel(props: RunPanelProps) {
  const { row, title, fullWidth, onClose, keptCopy, onWatchCopy, onExportCopy, runLive = false, runOpen = false } = props;
  const titleId = React.useId();
  const waitsId = React.useId();
  const keptId = React.useId();
  const shareLink = useShareLink();
  const clearShare = shareLink.clear;
  const [asking, setAsking] = React.useState(false);
  const [deleting, setDeleting] = React.useState<'no' | 'asking' | 'working' | 'failed' | 'running'>('no');
  const deleteKeyRef = React.useRef<HTMLButtonElement>(null);
  const [leader, setLeader] = React.useState(() => Math.max(0, (props.row.runIds ?? []).indexOf(props.initialRunId ?? '')));
  // A run of three leaders and more compares its own leaders in the panel.
  const [leadersCompared, setLeadersCompared] = React.useState(false);
  const compareId = React.useId();
  const online = useOnline();
  const inactiveId = React.useId();
  const [missing, setMissing] = React.useState(false);
  const loaded = React.useRef<{ artifact: import('../../../../engine/schema/index.js').RunArtifact; verdict: Record<string, unknown> | null } | null>(null);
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
  const copyState = React.useMemo(() => (row.kind === 'browser' && keptCopy ? computeGameState(keptCopy.events, true) : null), [row.kind, keptCopy]);
  const [fileReady, setFileReady] = React.useState(false);
  const onLoaded = React.useCallback((value: NonNullable<typeof loaded.current>) => {
    loaded.current = value;
    setFileReady(true);
  }, []);
  // Another leader's file is another file: Export waits for it, never
  // saving the leader shown before under the new one's name.
  const chooseLeader = (index: number) => {
    if (index === leader) return;
    loaded.current = null;
    setFileReady(false);
    setLeader(index);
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

  const date = dateWords(row.createdAt);
  const facts = [
    row.scenario,
    row.leaderCount >= 3 ? leadersWords(row) : row.leaders.map(l => l.name).join(' and '),
    turnsWords(row.turns).words,
    `${date.day} ${date.year}`,
    costWords(row.costUSD),
    runTimeWords(row.durationMs) ? `${runTimeWords(row.durationMs)} run time` : null,
  ].filter(Boolean) as string[];
  const kept = row.kind === 'example' ? null
    : row.kind === 'browser' ? KEPT_IN_BROWSER
      : row.sessionId ? KEPT_ON_SERVER
        : copyEntry ? KEPT_IN_BROWSER : REPLAY_LET_GO;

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
  const ownCohort = own && (row.runIds?.length ?? 0) >= 3;
  // Offline, each key that asks the server is inactive, and one line names
  // them. Watch and Reports of a saved replay open a page the server
  // sends; a run only this browser keeps is watched, saved and deleted here.
  const asksServer = [
    ...(row.sessionId ? ['Watch', 'Reports'] : []),
    'Compare',
    ...(own ? ['Replay', 'Export'] : []),
    ...(row.kind === 'own' || row.kind === 'saved' ? ['Delete'] : []),
  ];
  const offlineId = online ? undefined : inactiveId;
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
      if (row.sessionId) forgetSavedRun(row.sessionId);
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
    requestAnimationFrame(() => deleteKeyRef.current?.focus());
  };
  const deleteNamed = [
    row.scenario,
    `${dateWords(row.createdAt).day} ${dateWords(row.createdAt).year}`,
    row.leaderCount >= 3 ? leadersWords(row) : row.leaders.map(l => l.name).join(' and '),
  ].filter(Boolean).join(', ');
  const exportOwn = async (format: 'json' | 'html' | 'pdf') => {
    if (!loaded.current) throw new Error('The run file has not loaded.');
    await downloadRunReport(loaded.current.artifact, loaded.current.artifact.metadata.runId, loaded.current.verdict, format);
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

  return (
    <section className={styles.panel} role="region" aria-labelledby={titleId} data-full-width={fullWidth ? 'true' : undefined}
      data-testid="library-run-panel" data-kind={row.kind}
      onKeyDown={event => {
        if (event.key === 'Escape' && !asking && deleting === 'no') {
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
      {kept && <p className={styles.kept} id={keptId}>{kept}</p>}
      <p className={styles.outcome}>{outcomeWords(row.outcome)}</p>
      <div className={styles.keys}>
        {row.sessionId && !online ? (
          <button type="button" className={styles.primary} disabled aria-describedby={offlineId}>Watch</button>
        ) : row.sessionId ? (
          <a className={styles.primary} href={replayHref(row.sessionId, 'sim')} onClick={pressed('watch')}>Watch</a>
        ) : copyEntry && onWatchCopy ? (
          <button ref={watchRef} type="button" className={styles.primary} disabled={runLive} aria-describedby={runLive ? waitsId : undefined} onClick={watchCopy}>Watch</button>
        ) : (
          <button type="button" className={styles.primary} disabled aria-describedby={keptId}>Watch</button>
        )}
        {row.sessionId && !online ? (
          <button type="button" className={styles.key} disabled aria-describedby={offlineId}>Reports</button>
        ) : row.sessionId ? (
          <a className={styles.key} href={replayHref(row.sessionId, 'reports')} onClick={pressed('reports')}>Reports</a>
        ) : own ? (
          <button type="button" className={styles.key} aria-label="Reports, shown in this panel"
            onClick={() => { pressed('reports')(); reportRef.current?.scrollIntoView({ block: 'start' }); }}>Reports</button>
        ) : null}
        <button type="button" className={styles.key} aria-pressed={ownCohort ? leadersCompared : undefined}
          disabled={!online || (!ownCohort && props.compareInactive)} aria-describedby={offlineId ?? (!ownCohort && props.compareInactive ? compareId : undefined)}
          onClick={compare}>Compare</button>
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
        {row.kind !== 'example' && (
          <button ref={deleteKeyRef} type="button" className={styles.key} disabled={!online && row.kind !== 'browser'}
            aria-describedby={row.kind !== 'browser' ? offlineId : undefined} onClick={() => setDeleting('asking')}>Delete</button>
        )}
      </div>
      {!online && <p id={inactiveId} className={styles.note}>{inactiveKeysWords(asksServer)}</p>}
      {runLive && copyEntry && !row.sessionId && <p id={waitsId} className={styles.note}>{WATCH_WAITS}</p>}
      {online && !ownCohort && props.compareInactive && <p id={compareId} className={styles.note}>{COMPARE_NEEDS_TWO}</p>}
      {ownCohort && leadersCompared && (
        <LeadersComparison runKey={row.key} onOpenLeader={runId => chooseLeader(Math.max(0, (row.runIds ?? []).indexOf(runId)))} />
      )}
      <div role="status" className={styles.status}>
        {replay.state.kind === 'same' && REPLAY_SAME}
        {replay.state.kind === 'differs' && <>
          <span>{divergenceSentence(replay.state.divergence)}</span>
          <span className={styles.place}>{`At ${replay.state.divergence}`}</span>
        </>}
        {replay.state.kind === 'cannot' && replay.state.message}
        {replay.state.kind === 'failed' && REPLAY_FAILED}
      </div>
      {shareLink.shared && <ShareLinkNote shared={shareLink.shared} onClose={shareLink.clear} />}
      {own && runIds.length === 2 && (
        <div className={styles.leaderSwitch} role="tablist" aria-label="Leaders">
          {row.leaders.slice(0, 2).map((l, index) => (
            <button key={`${l.name}-${index}`} type="button" role="tab" aria-selected={leader === index}
              className={leader === index ? styles.leaderOn : styles.leaderKey} onClick={() => chooseLeader(index)}>{l.name}</button>
          ))}
        </div>
      )}
      {own && runIds.length >= 3 && (
        <LeadersList runKey={row.key} runIds={runIds} chosen={runIds[leader]} onChoose={runId => chooseLeader(Math.max(0, runIds.indexOf(runId)))} />
      )}
      <div className={styles.grids}>
        {row.sessionId ? <SavedColonies sessionId={row.sessionId} alone={!(own && runIds[leader])} />
          : copyState ? <Colonies state={copyState} /> : null}
      </div>
      {own && runIds[leader] && (
        <div ref={reportRef}>
          <LeaderDetail key={runIds[leader]} runId={runIds[leader]!} onLoaded={onLoaded} onMissing={onMissing} />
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
