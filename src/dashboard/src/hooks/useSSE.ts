import { useState, useEffect, useRef, useCallback } from 'react';
import { savedRunUsage, sendRunEvent } from '../analytics/send';
import { migrateLegacyEventShape } from './migrateLegacyEventShape';
import { eventKey } from './sseEventKey';
import { bootAnswer } from '../earlyAnswers';
import { asksOnePress } from '../components/quickstart/first-screen/onePress';
import { createFeedHold, opensRunToJudge, type FeedHold } from './feedHold';
import { forgetFeedArrivals, noteFeedArrival } from './feedArrivals';
import { startsEmpty } from './feedStart';
import { forgetRunScenario, orAMoment, readRunScenario } from './runScenario';
import { ownAbort, ownEvent } from './forkHistory';
import { consumeScenarioSwitched, subscribeLaunched } from '../scenario-sync';
import { forgetTabRun, keepTabRun, noteDroppedRun, readDroppedRun, readTabRun, tabRunHeader } from '../tab-run';
import { FetchEventStream, type EventStream } from './fetchEventStream';
import { refreshOnSimSaved, savedSessions } from './useSessions';
import { RunProvenanceSchema } from '../../../engine/schema/primitives.js';
import type { RunArtifact, RunProvenance } from '../../../engine/schema/index.js';
import type { StartingColony } from '../../../runtime/orchestrator/snapshot-agents.js';
import type { ScenarioHeaderMetric } from './useScenario';
import type { Payer } from '../components/quickstart/first-screen/effectiveLaunch';
import { estimateQuickstartCostUSD } from '../components/quickstart/SeedInput.helpers';

export interface RunFacts {
  name?: string;
  payer: Payer | 'unknown';
  leaders?: number;
  turns?: number;
  seed?: number;
  startedAt?: number;
  estimate?: number;
  /** The run's scenario, as its first frame names it. */
  scenarioId?: string;
  /** The digest of the scenario's source the run played, as its first frame names it; absent for a run that records none. */
  sourceDigest?: string;
  /** The run's scenario's fiction line, as its first frame carries it. */
  fictionNote?: string;
  /** The accepted pair roster, when this run recorded a starting colony. */
  startingColony?: StartingColony;
  headerMetrics?: ScenarioHeaderMetric[];
  /** `intervention` for a digital twin's run, as its first frame says; absent for any other run. */
  kind?: 'intervention';
}

function readStartingColony(value: unknown, scenarioId: unknown): StartingColony | undefined {
  if (!value || typeof value !== 'object') return;
  const start = value as Partial<StartingColony>;
  if (start.scenarioId !== scenarioId || start.turn !== 0 ||
      !Number.isFinite(start.time) || !Number.isFinite(start.population) || !Number.isFinite(start.morale) ||
      !Array.isArray(start.rosterDepartments) || !Array.isArray(start.activeDepartments) ||
      start.births !== 0 || start.deaths !== 0 ||
      !Array.isArray(start.agents) || !start.agents.every(agent =>
        agent && typeof agent.agentId === 'string' && typeof agent.name === 'string' &&
        typeof agent.department === 'string' && Array.isArray(agent.childrenIds) &&
        Array.isArray(agent.shortTermMemory))) return;
  return start as StartingColony;
}

function readHeaderMetrics(value: unknown): ScenarioHeaderMetric[] | undefined {
  if (!Array.isArray(value)) return;
  const seen = new Set<string>();
  return value.flatMap((entry: Partial<ScenarioHeaderMetric> | null) => {
    if (!entry || typeof entry.id !== 'string' || !entry.id || typeof entry.format !== 'string' || seen.has(entry.id)) return [];
    seen.add(entry.id);
    return [{
      id: entry.id,
      format: entry.format,
      label: typeof entry.label === 'string' && entry.label.trim() ? entry.label : undefined,
      unit: typeof entry.unit === 'string' && entry.unit.trim() ? entry.unit : undefined,
      max: Number.isFinite(entry.max) ? entry.max : undefined,
      initial: Number.isFinite(entry.initial) ? entry.initial : undefined,
      better: entry.better === 'lower' || entry.better === 'higher' ? entry.better : undefined,
    }];
  });
}

/** What an `active_scenario` frame says of the run it opens, before the frame itself is run. */
function openingFacts(frameData: unknown): RunFacts {
  try {
    return readRunFacts(JSON.parse(String(frameData)) as Record<string, unknown> | null);
  } catch {
    return readRunFacts(null);
  }
}

function readRunFacts(data: Record<string, unknown> | null): RunFacts {
  const value = data?.payer;
  const payer = value === 'host' || value === 'own' || value === 'server' ? value : 'unknown';
  const leaders = typeof data?.leaders === 'number' && Number.isInteger(data.leaders) && data.leaders > 0
    ? data.leaders : undefined;
  return {
    name: typeof data?.name === 'string' ? data.name : undefined,
    payer,
    leaders,
    turns: typeof data?.turns === 'number' && Number.isInteger(data.turns) && data.turns > 0 ? data.turns : undefined,
    seed: typeof data?.seed === 'number' && Number.isFinite(data.seed) ? data.seed : undefined,
    startedAt: typeof data?.startedAt === 'number' && Number.isFinite(new Date(data.startedAt).getTime()) ? data.startedAt : undefined,
    estimate: payer === 'own' && leaders ? estimateQuickstartCostUSD(leaders) : undefined,
    scenarioId: typeof data?.id === 'string' ? data.id : undefined,
    sourceDigest: typeof data?.sourceDigest === 'string' && /^sha256:[0-9a-f]{64}$/.test(data.sourceDigest) ? data.sourceDigest : undefined,
    startingColony: readStartingColony(data?.startingColony, data?.id),
    headerMetrics: readHeaderMetrics(data?.headerMetrics),
    fictionNote: typeof data?.fictionNote === 'string' && data.fictionNote.trim() ? data.fictionNote.trim() : undefined,
    ...(data?.kind === 'intervention' ? { kind: 'intervention' as const } : {}),
  };
}

type StopResult = 'stopped' | 'ended' | 'replaced' | 'failed' | 'stale';
/** Asks the server to let go of a run the page emptied its view of, and says whether it answered. */
export type AskToLetGo = () => Promise<boolean>;

/**
 * Event type strings the dashboard consumes.
 *
 * Superset of the discriminated payload map defined in
 * `src/runtime/orchestrator.ts`, plus two
 * server-synthetic types the HTTP+SSE layer folds into the same stream:
 *
 * - `status`: run-level metadata (effective maxTurns, phase, leaders).
 *   Emitted by server-app.ts at simulation start so the dashboard can
 *   render `T3/6` correctly on demo-capped runs where the post-cap
 *   maxTurns differs from what RunOptions carried.
 * - `sim_saved`: outcome of the server's autoSaveOnComplete pass
 *   (status = saved | skipped | failed, plus id / reason / error).
 *
 * Kept as a literal union rather than `string` so typos fail at
 * compile time. `data` stays loose because dashboard code reads events
 * generically (fingerprinting, filtering, persistence); the narrow
 * per-event payload shapes live in `src/runtime/orchestrator.ts`.
 * If the runtime adds a new event type, add it here too so the
 * dashboard type-check acknowledges it.
 */
export type SimEventType =
  // Mirror of runtime SimEventType (src/runtime/orchestrator.ts):
  | 'turn_start' | 'event_start' | 'specialist_start' | 'specialist_done' | 'forge_attempt'
  | 'decision_pending' | 'decision_made' | 'outcome' | 'personality_drift'
  | 'agent_reactions' | 'bulletin' | 'turn_done' | 'promotion'
  | 'systems_snapshot' | 'provider_error' | 'validation_fallback' | 'sim_aborted'
  // Server-synthetic (not emitted by the runtime itself):
  | 'status' | 'sim_saved';

export interface SimEvent {
  type: SimEventType;
  leader: string;
  turn?: number;
  time?: number;
  data?: Record<string, unknown>;
  provenance?: RunProvenance;
}

/**
 * Terminal provider error state — set when any leader's simulation hit a
 * quota or auth error that killed the run. Rendered as a persistent banner
 * (not a dismissable toast) because it represents an account-level problem
 * the user must resolve before running another simulation.
 */
export interface ProviderErrorState {
  /** 'quota' = credits exhausted; 'auth' = bad key. Other kinds do not
   *  flip this flag because they are recoverable within the same run. */
  kind: 'quota' | 'auth' | 'rate_limit' | 'network' | 'unknown';
  provider?: string;
  message: string;
  actionUrl?: string;
  /** Which leader hit the error first (useful when one leader's key works
   *  and the other's doesn't — rare but possible). */
  leader?: string;
}

/**
 * Captured detail from the first `sim_aborted` event of the current run.
 * Surfaced so the topbar status pill can explain WHY the sim stopped
 * instead of showing an opaque "Unfinished" badge. Null when the run
 * finished cleanly or is still in flight.
 */
export interface AbortReasonState {
  reason: string;
  turn?: number;
  completedTurns?: number;
  leader?: string;
}

/**
 * One rollup bucket per schema name and kind for the `validation_fallback`
 * events of a run. Non-terminal (the sim keeps running), but worth
 * surfacing in the topbar because repeated failures on the same schema
 * mean the model is fighting the output format. A fallback replaced the
 * reply with the empty skeleton; a salvage (`salvaged: true`) kept the
 * model's own reply without the effect keys the run does not hold, so the
 * two are counted apart.
 */
export interface ValidationFallbackBucket {
  schemaName: string;
  /** True for the salvages: the reply was kept with its unheld keys dropped. */
  salvaged: boolean;
  count: number;
  /** Most recent call-site tag (e.g. `dept:medical:turn3:event1`). */
  lastSite?: string;
  /** Most recent raw-text preview (first 300 chars of the bad response). */
  lastPreview?: string;
}

interface SSEState {
  status: 'connecting' | 'connected' | 'error' | 'replay_not_found';
  events: SimEvent[];
  provenance: RunProvenance | null;
  runFacts: RunFacts | null;
  stoppedByReader: boolean;
  results: Array<{
    leader: string;
    summary: Record<string, unknown>;
    fingerprint: Record<string, string> | null;
    /**
     * Full RunArtifact from the completed run. Server emits it in
     * the `result` SSE event when `captureSnapshots: true` was set
     * (which the dashboard defaults to for every UI-initiated run)
     * so the BranchesContext can dispatch PARENT_COMPLETE with the
     * real artifact and the ForkModal has access to
     * `scenarioExtensions.kernelSnapshotsPerTurn` for the fork POST.
     * Absent when captureSnapshots was off (rare; programmatic
     * callers that don't need fork capability).
     */
    artifact?: RunArtifact;
    /** For fork results only; mirrors `artifact.metadata.forkedFrom`. */
    forkedFrom?: { parentRunId: string; atTurn: number };
  }>;
  verdict: Record<string, unknown> | null;
  /** The run that supplied the verdict, which can be the parent of the open fork. */
  verdictRunKey: string | null;
  /** The run that finished or aborted, which can be the parent of the open fork. */
  finishRunKey: string | null;
  /** The save status of the open run. The event log can also hold the parent's save. */
  simSaved: SimEvent | null;
  /**
   * The fork that ran to its end, by its run key; null while the page holds
   * no such fork. A fork runs one leader and gets no verdict, so its banner
   * reads from this. `verdict` stays the parent's, which Reports, the SIM
   * tab and a saved file go on showing.
   */
  forkOutcome: { runKey: string | null } | null;
  errors: string[];
  isComplete: boolean;
  /**
   * True when the simulation was cancelled mid-run (user navigated
   * away → server disconnect watchdog fired → orchestrator emitted
   * `sim_aborted`). Distinct from isComplete; the dashboard shows this
   * as an "Interrupted" badge with partial results preserved.
   */
  isAborted: boolean;
  /** Detail of the first abort (reason, turn, leader). Null when unset. */
  abortReason: AbortReasonState | null;
  /** Terminal provider error (quota / auth). `null` when the run is healthy. */
  providerError: ProviderErrorState | null;
  /**
   * Rollup of `validation_fallback` SSE events received during the current
   * run. One bucket per schema name (DepartmentReport, CommanderDecision,
   * etc.) and kind (a fallback or a salvage) with counts + most-recent
   * preview. Empty array when no schema has failed. Rendered as a small
   * amber indicator in the topbar, not a full banner: these are soft
   * degradations and the sim keeps running.
   */
  validationFallbacks: ValidationFallbackBucket[];
  /**
   * True once the server has finished flushing its buffered-event replay
   * for the current connection. Events received before this flag flips
   * are historical (the user already saw them, or is reloading the page);
   * events received after are genuinely live and should drive transient
   * UX like toasts. Reset to false on reconnect so reconnect replays are
   * also treated as historical.
   */
  replayDone: boolean;
  /** Index of the first event after the current connection's replay. */
  liveEventStart: number;
  /**
   * True once the page has read what run its source holds: the live feed's
   * replay of the visitor's run has ended (`replay_done`), a saved replay has
   * played to its end or was not found, or the page loaded a file or reset. A new source (a saved replay, or the live feed after one)
   * makes it false until that source has been read. Before it is true Watch
   * and Reports draw their loading shapes, never a run's page nor the empty
   * state, since the page does not yet know which it holds. It is true from
   * the first frame where the server wrote into the page that it holds no run
   * for this visitor and nothing else says one is coming (feedStart.ts).
   */
  feedRead: boolean;
  /**
   * The scenario of the run this page started itself (followRun), from the
   * active_scenario event that opens it; null while the page holds no such
   * run. When it is not the page's scenario, the run is the page's Digital
   * Twin views' alone: useSSE hands it out as `ownRun`, and to everything
   * else the page holds no run.
   */
  ownRunScenarioId: string | null;
  /**
   * The page's own run as it stood when a run in the page's scenario took the
   * feed from it. The server writes no more of it by then, and the feed's
   * state is the new run's, so the Digital Twin views read this one until the
   * page leaves its own run.
   */
  heldOwnRun: OwnRun | null;
  /**
   * The key of the run the page shows from the live feed (active_scenario's
   * runKey), null before one arrives, after a reset, when the page takes a
   * new source until its run arrives, and while the page shows a run loaded
   * from a file or from its history. A reconnect replays the
   * same key; a new run, a fork included, brings a new one. A run the page
   * skips (one in another scenario) leaves it on the key of the run it
   * shows. The Chat tab's threads belong to this run.
   */
  runKey: string | null;
  /**
   * How many runs the page has loaded from a file or from its history, or
   * taken from a new source (the live feed or a saved session's replay). A
   * loaded run has no key, so this count tells one loaded run from the next;
   * with runKey it names the run the page shows. The live feed the page opens
   * on is its first source, counted from the first frame: its connection
   * brings nothing new, and the views named by the count stay as they are.
   */
  loadedRuns: number;
}

/**
 * The run this page started itself when the feed's state is not it: the
 * events the Digital Twin views read, and whether the run has ended.
 */
export interface OwnRun {
  events: SimEvent[];
  isComplete: boolean;
  /** The run's own schema fallbacks, which the ordinary feed does not show for it. */
  validationFallbacks: ValidationFallbackBucket[];
  /** What the run's first frame says of it: its scenario, and the version of it the run plays. */
  runFacts: RunFacts | null;
  /** What its `result` frame carried, and its errors: the page reads them where the run's own answer never came. */
  results: SSEState['results'];
  errors: string[];
}

/**
 * Options for the live event-stream subscription.
 *
 * `replaySessionId` switches the underlying EventSource from the live
 * /events feed to a stored session's /sessions/:id/replay endpoint. The
 * dashboard renders the replayed events with the same SSE pipeline used
 * for live runs — same event-key dedupe, same status-event handling —
 * so the rest of the app does not need a "is this live or replay" code
 * path. The optional `replaySpeed` query is forwarded to the server's
 * pacing logic; defaults to 1 (original timing) when omitted.
 */
export interface UseSSEOptions {
  replaySessionId?: string | null;
  replaySpeed?: number;
  /**
   * The page's scenario id once GET /scenario has answered, null before.
   * The live feed shows a run only when the run's scenario, named by the
   * active_scenario event that opens its buffer, is this one: the feed is
   * the visitor's own run, which is in the scenario it ran in, and that is
   * not always the page's (a run started in another tab before a switch, a
   * Digital Twin run).
   */
  scenarioId?: string | null;
  /**
   * Called with the run's key when the server says it let go of the run the
   * page shows from the feed (`run_cleared`), after the feed's views of it
   * emptied. The page holds views of that run outside the feed's state (a
   * finished Digital Twin's result), and empties them here. Not called for
   * a run the page does not show, nor for the page's own reset().
   */
  onRunCleared?: (runKey: string) => void;
  /**
   * The key of the run the page before this one launched in this tab
   * (scenario-sync.ts, readRunLaunchHandoff), null for none. That run is
   * already open when this page's stream connects, so it arrives in the
   * stream's replay, and its run events are still this page's to send.
   */
  launchedRunKey?: string | null;
  /**
   * The key of a Digital Twin run this tab started before the page was loaded
   * again, null for none. Its run is the page's own from the first connection
   * on, as followRun makes it: shown whichever scenario it is in. Read once.
   */
  ownRunKey?: string | null;
  /**
   * That run had failed before the page was loaded again, and its end was
   * counted then: its frames are shown, and none of its run events is sent
   * once more. Read once.
   */
  ownRunCounted?: boolean;
}

/** The reason of a run the server let go of before the page saw its end: the page's own, no frame of a run carries it. */
export const RUN_LET_GO = 'run_let_go';

/** The run fields of SSEState, empty: a page that holds no run. */
function emptyRun(): Omit<SSEState, 'status' | 'replayDone' | 'feedRead' | 'ownRunScenarioId' | 'heldOwnRun' | 'runKey' | 'loadedRuns'> {
  return {
    events: [], liveEventStart: 0, provenance: null, runFacts: null, stoppedByReader: false, results: [], verdict: null, verdictRunKey: null, finishRunKey: null,
    simSaved: null, forkOutcome: null, errors: [], isComplete: false, isAborted: false, abortReason: null,
    providerError: null, validationFallbacks: [],
  };
}

/** What every view but the Digital Twin's reads while the page's own run is in another scenario. */
const NO_RUN = emptyRun();

/** Whether this page opened to start a run: its address asks for one (`start=1`), or the page before it launched one. */
function runStarts(): boolean {
  if (typeof window === 'undefined') return false;
  if (asksOnePress(window.location.href)) return true;
  try {
    return window.localStorage.getItem('paracosm:launchPending') === '1';
  } catch {
    return false;
  }
}

/** Whether this tab holds the token of a run it started (tab-run.ts). */
const tabHoldsRun = (): boolean => typeof window !== 'undefined' && readTabRun() !== null;

/** How many times in a row the stream opened with the tab's run token may fail before the page goes on without it. */
const TOKEN_STREAM_TRIES = 3;
/** How many times a saved run's stream may break off before the run reads as failed until more of it comes than ever did. */
const SAVED_RUN_BREAKS = 3;

export function useSSE(options: UseSSEOptions = {}) {
  const replaySessionId = options.replaySessionId ?? null;
  const replaySpeed = options.replaySpeed;
  const scenarioId = options.scenarioId ?? null;
  // Read when run_cleared arrives, so the stream is not reopened for a new callback.
  const onRunClearedRef = useRef(options.onRunCleared);
  onRunClearedRef.current = options.onRunCleared;
  // Read when a run opens, as above.
  const launchedRunKeyRef = useRef<string | null>(null);
  launchedRunKeyRef.current = options.launchedRunKey ?? null;
  // What the server wrote into the page of this visitor's run. It is what the
  // page goes by until the feed has answered: as it opens, and once more as it
  // leaves a saved run.
  const [serverHoldsRun] = useState(() => bootAnswer('run'));
  const [state, setState] = useState<SSEState>(() => ({
    status: 'connecting',
    ...emptyRun(),
    replayDone: false,
    feedRead: startsEmpty({
      serverHoldsRun,
      savedRun: Boolean(replaySessionId),
      tabRun: tabHoldsRun(),
      starting: Boolean(options.launchedRunKey ?? options.ownRunKey) || runStarts(),
    }),
    ownRunScenarioId: null,
    heldOwnRun: null,
    runKey: null,
    loadedRuns: 1,
  }));
  /**
   * Whether a page that leaves a saved run goes back to none. The page's word on that is of the moment it was sent, and
   * a run can have been started elsewhere since: past that moment the live feed says it.
   */
  const leftWithNoRun = () => startsEmpty({ serverHoldsRun: bootAnswer('run'), savedRun: false, tabRun: tabHoldsRun(), starting: runStarts() });
  const esRef = useRef<EventStream | null>(null);
  // Dedupe set used by the connection effect. Lifted to a ref so reset()
  // can clear it — otherwise the same events that we just nuked locally
  // would be filtered out on the server's buffer replay (or its absence
  // would still leave the set populated forever).
  const seenEventKeysRef = useRef<Set<string>>(new Set());
  // True after this tab switched its scenario (the mark the switch callers
  // set before their reload). The server still holds the visitor's run from
  // before the switch, in the scenario it ran in, and replays it on every
  // connect, so the page skips that run: every event until a run
  // names its scenario (an active_scenario event, live or replayed, after
  // which the scenario decides) or the page resets. A ref read when an
  // event arrives, never React state: the listeners are created once per
  // subscription and would keep the value they first saw. The live
  // /events feed only; a saved-session replay is the run the page asked
  // for.
  const skipBufferedRunRef = useRef<boolean | null>(null);
  if (skipBufferedRunRef.current === null) {
    const switched = typeof window !== 'undefined' && consumeScenarioSwitched();
    skipBufferedRunRef.current = replaySessionId ? false : switched;
  }
  // The scenario of the run the live feed is delivering, from the
  // active_scenario event that opens the run's buffer; null until one
  // arrives on this connection (a buffer from before runs named their
  // scenario, or an empty one). Read when an event arrives, as above.
  const runScenarioIdRef = useRef<string | null>(null);
  // The key of the last run the live feed opened (active_scenario's
  // runKey), kept across reconnects; null before one arrives and after
  // reset(). A reconnect replays the same key. A different key is a new
  // run, which the page starts clean on unless it is a fork, the branch
  // of the run the page holds. Read when an event arrives, as above.
  const reconnectRef = useRef<(() => void) | null>(null);
  const reconnect = useCallback(() => reconnectRef.current?.(), []);
  const runKeyRef = useRef<string | null>(null);
  const pendingStopRef = useRef<{ key: string; cleared: boolean } | null>(null);
  const retainedStopRef = useRef<string | null>(null);
  // The key of the run this page took off itself while the server went on
  // holding it (a Digital Twin's result the visitor cleared): the feed
  // replays that run on every connect, and the page skips it. The tab keeps
  // it (tab-run.ts), so a reload skips the run too. Read when an event
  // arrives, as above.
  const [droppedBefore] = useState(readDroppedRun);
  const droppedRunKeyRef = useRef<string | null>(droppedBefore);
  // Whether the feed is on that run: its frames are skipped until another
  // run opens. A launch empties the page and forgets the key of the run it
  // held (runKeyRef), while the feed can go on sending the last run's frames
  // until the new one opens.
  const feedOnDroppedRunRef = useRef(false);
  // The key of the run this page started itself (followRun), a Digital Twin
  // run, null otherwise. The page minted the key and named it in its request,
  // so it knows its own run from any other on the stream. That run is shown
  // whichever scenario it is in, and every other page goes on judging it by
  // its scenario. Read when an event arrives, as above.
  const ownRunKeyRef = useRef<string | null>(options.ownRunKey ?? null);
  const countedRunKeyRef = useRef<string | null>(options.ownRunCounted ? options.ownRunKey ?? null : null);
  // The page's own run while it is yet to open: from followRun until the run
  // opens, its request is answered or the page leaves it. A stream opened
  // with its token meanwhile is on no run, and waits for it.
  const waitingRunKeyRef = useRef<string | null>(null);
  // True while the page shows a run loaded from a file (loadEvents), the
  // visitor's own pick, rather than the run the live feed delivered.
  const shownFromFileRef = useRef(false);
  // Identifies the file selection in effect when a held opener arrived.
  const fileSelectionRef = useRef(0);
  // The source (a saved session's id, or null for the live feed) of the
  // subscription that last connected; undefined before the first.
  const connectedSourceRef = useRef<string | null | undefined>(undefined);
  // The page's scenario id, null until GET /scenario answers.
  const pageScenarioIdRef = useRef<string | null>(scenarioId);
  pageScenarioIdRef.current = scenarioId;
  // The visitor the open stream belongs to (its `connected` frame), null
  // before it connects. A launch answered for another visitor reopens it.
  const streamVisitorIdRef = useRef<string | null>(null);
  // The run the open stream was opened with the token of, null for a stream
  // that follows the visitor cookie alone. A launch of another run reopens it.
  const streamRunKeyRef = useRef<string | null>(null);
  // Opens the live feed again with the token of the tab's run; null on a saved replay.
  const followTabRunRef = useRef<(() => void) | null>(null);

  // The run's events can arrive before GET /scenario answers. Once the page
  // knows its scenario, a run it holds from another scenario is dropped;
  // the listeners skip that run's later events. A run loaded from a file
  // in the meantime is not the feed's, and stays.
  useEffect(() => {
    if (replaySessionId || scenarioId === null || shownFromFileRef.current) return;
    if (ownRunKeyRef.current !== null && runKeyRef.current === ownRunKeyRef.current) return;
    const runScenarioId = runScenarioIdRef.current;
    if (runScenarioId === null || runScenarioId === scenarioId) return;
    seenEventKeysRef.current.clear();
    setState(prev => ({ ...prev, ...emptyRun() }));
  }, [scenarioId, replaySessionId]);

  // A live run's held frames run only after the page can compare their scenario to its own.
  const feedHoldRef = useRef<FeedHold | null>(null);
  useEffect(() => {
    if (scenarioId !== null) feedHoldRef.current?.release('scenario');
  }, [scenarioId]);

  /**
   * Clear all client-side SSE state. Status stays 'connected' because the
   * EventSource itself is still open — we only nuke the data.
   */
  const clearLocalRun = useCallback(() => {
    seenEventKeysRef.current.clear();
    // A run the feed holds in another scenario than the page's can still be
    // writing until the server drops it. Its events that arrive before the
    // next active_scenario are skipped, as the page skipped them before the
    // reset: every run opens with one.
    const runScenarioId = runScenarioIdRef.current;
    const pageScenarioId = pageScenarioIdRef.current;
    skipBufferedRunRef.current = runScenarioId !== null && pageScenarioId !== null && runScenarioId !== pageScenarioId;
    // The run is gone; the next run names its scenario.
    runScenarioIdRef.current = null;
    runKeyRef.current = null;
    pendingStopRef.current = null;
    retainedStopRef.current = null;
    ownRunKeyRef.current = null;
    waitingRunKeyRef.current = null;
    shownFromFileRef.current = false;
    setState(prev => ({
      // Preserve current connection status so the UI doesn't flash
      // "Connecting..." just because the user pressed Clear.
      status: prev.status,
      ...emptyRun(),
      // After a clear the server holds no run of this visitor's, so the
      // next events we receive are live by definition.
      replayDone: true,
      feedRead: true,
      ownRunScenarioId: null,
      heldOwnRun: null,
      runKey: null,
      loadedRuns: prev.loadedRuns,
    }));
  }, []);

  /**
   * Empties the page's view of its run at once, and answers the request that
   * asks the server to let go of that run (reset() below says which it names).
   * Settings sends it from its row. The request says whether the server answered, and can be made
   * again; it carries the run's token as the tab held it when the view emptied.
   */
  const emptyPage = useCallback((): AskToLetGo => {
    const waitedFor = waitingRunKeyRef.current;
    const heldRunKey = runKeyRef.current ?? waitedFor ?? (replaySessionId ? null : readTabRun()?.runKey ?? null);
    const token = tabRunHeader(heldRunKey);
    clearLocalRun();
    return async () => {
      let answered = false;
      try {
        const response = await fetch('/clear', heldRunKey
          ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...token }, body: JSON.stringify({ runKey: heldRunKey }) }
          : { method: 'POST' });
        answered = response.ok;
        if (answered && heldRunKey) forgetTabRun(heldRunKey);
      } catch {
        // Server unreachable: local state is cleared all the same, so the user
        // sees the empty state regardless.
      }
      // The stream that waited for that run is on none: it is opened again on
      // the visitor's runs, unless the page has started another one since.
      if (waitedFor !== null && waitingRunKeyRef.current === null) reconnectRef.current?.();
      return answered;
    };
  }, [clearLocalRun, replaySessionId]);

  /**
   * Takes the run on the page off it and leaves what the server holds of it
   * alone: nothing is posted. The feed does not bring that run back to this
   * page. A saved replay's run goes with the replay, which the caller leaves
   * next. A run from a file is no run of the feed's: it goes, and the stream
   * is opened again, since a run that opened behind the file did so unseen
   * and the page has to judge it from its first frame.
   */
  const dropRun = useCallback((): void => {
    const fromFile = shownFromFileRef.current;
    const key = fromFile ? null : runKeyRef.current;
    if (key !== null) {
      droppedRunKeyRef.current = key;
      noteDroppedRun(key);
    }
    if (replaySessionId && !fromFile) return;
    clearLocalRun();
    runKeyRef.current = key;
    // The feed is on that run until another opens.
    if (key !== null) feedOnDroppedRunRef.current = true;
    if (fromFile) reconnectRef.current?.();
  }, [clearLocalRun, replaySessionId]);

  /**
   * Clear all client-side SSE state AND tell the server to drop the
   * visitor's run, stopping it when in flight, so the next reconnect doesn't
   * replay the same events we just cleared. The /clear names the run the
   * page held: a launch awaits this and posts its run next, and a /clear
   * that named no run and landed after the new run opened would stop it.
   * It brings the run's token when this tab started the run, which can be
   * held for another visitor id than the browser's. The tab lets the token go
   * once the server has answered: a /clear that did not reach it leaves the
   * run going, and the next one needs the token. A page that waits for its own
   * run to open names that one, which then opens none. A page that shows none
   * names the run its tab started, if it holds one, else none, and the server
   * clears the visitor's current run. On a saved replay the /clear names the
   * replay's run, and the run the tab started keeps its token.
   */
  const reset = useCallback(async (): Promise<void> => {
    await emptyPage()();
  }, [emptyPage]);

  /**
   * The server has let go of a run, and the page has emptied its view of it.
   * A stream opened with that run's token was that run's: opened again, it is
   * the visitor's, whose own run can have opened before this one went. A
   * launch that waits for its run opens its stream itself.
   */
  const leaveRunStream = useCallback((runKey: string) => {
    if (streamRunKeyRef.current === runKey && waitingRunKeyRef.current === null) reconnectRef.current?.();
  }, []);

  const stopRun = useCallback(async (runKey: string): Promise<StopResult> => {
    if (replaySessionId || shownFromFileRef.current || runKeyRef.current !== runKey || pendingStopRef.current) return 'stale';
    const pending = { key: runKey, cleared: false };
    pendingStopRef.current = pending;
    let result: StopResult = 'failed';
    try {
      const response = await fetch('/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...tabRunHeader(runKey) },
        body: JSON.stringify({ runKey, stop: true }),
      });
      if (response.ok) {
        const answer = await response.json();
        if (answer?.cleared === true && answer.runKey === runKey) result = 'stopped';
        if (answer?.cleared === false) {
          if (answer.reason === 'ended' || answer.reason === 'no_run') result = 'ended';
          if (answer.reason === 'not_current') result = 'replaced';
        }
      }
    } catch { /* Keep the run available if the request could not reach the server. */ }
    if (pendingStopRef.current !== pending || runKeyRef.current !== runKey) return 'stale';
    pendingStopRef.current = null;
    if (result === 'stopped') {
      retainedStopRef.current = runKey;
      forgetTabRun(runKey);
      setState(prev => ({
        ...prev, isComplete: true, isAborted: true, stoppedByReader: true,
        finishRunKey: runKey, abortReason: { reason: 'user_aborted' },
      }));
    } else if (pending.cleared) {
      // A concurrent ordinary Clear is still authoritative if this Stop
      // did not receive a matching success for the run.
      clearLocalRun();
      onRunClearedRef.current?.(runKey);
      leaveRunStream(runKey);
    }
    return result;
  }, [clearLocalRun, leaveRunStream, replaySessionId]);

  /**
   * Show the run that opens with this key as this page's own, whichever
   * scenario it is in. Called with the reset() before it, ahead of the
   * request that starts the run, which carries the same key and token.
   * Resolves once the server let go of the run before; the stream is then
   * opened again with the token, so it follows this run from its opening
   * whichever visitor id the browser holds when the run opens. Opened
   * sooner, it would be handed the run before once more.
   */
  const followRun = useCallback(async (runKey: string, runToken: string, cleared: Promise<void>): Promise<void> => {
    ownRunKeyRef.current = runKey;
    waitingRunKeyRef.current = runKey;
    keepTabRun(runKey, runToken);
    await cleared;
    if (ownRunKeyRef.current === runKey) followTabRunRef.current?.();
  }, []);

  /**
   * Stop showing the page's own run as its own. While the feed is on that
   * run it goes from the page, whichever scenario it is in, and the feed does
   * not bring it back: a Digital Twin's run has no place in the views of the
   * page's own scenario. A run that took the feed from it stays, unless it is
   * in another scenario than the page's. A run that is yet to open (its
   * launch was refused, or the page left it first) is waited for no more: the
   * stream is opened again on the visitor's runs.
   */
  const leaveOwnRun = useCallback(() => {
    const own = ownRunKeyRef.current;
    if (own === null) return;
    ownRunKeyRef.current = null;
    const feedOnIt = runKeyRef.current === own;
    if (feedOnIt) {
      droppedRunKeyRef.current = own;
      noteDroppedRun(own);
      feedOnDroppedRunRef.current = true;
    }
    if (waitingRunKeyRef.current !== null) {
      forgetTabRun(waitingRunKeyRef.current);
      waitingRunKeyRef.current = null;
      reconnectRef.current?.();
    }
    const runScenarioId = runScenarioIdRef.current;
    const elsewhere = runScenarioId !== null && runScenarioId !== pageScenarioIdRef.current;
    const goes = elsewhere || feedOnIt;
    if (goes) seenEventKeysRef.current.clear();
    setState(prev => (goes
      ? { ...prev, ...emptyRun(), runKey: null, ownRunScenarioId: null, heldOwnRun: null }
      : { ...prev, ownRunScenarioId: null, heldOwnRun: null }));
  }, []);

  const loadEvents = useCallback((
    events: SimEvent[], results?: unknown[], verdict?: Record<string, unknown> | null, provenance?: RunProvenance | null,
    fileScenario?: string, keptFacts?: RunFacts | null,
  ) => {
    // Scan loaded events for any previously-persisted provider_error so
    // a reload after a failed run restores the banner state, not just
    // the viz/reports tabs.
    // A fork's own error alone, never its parent's from the fork's history.
    const errEvent = ownEvent(events, 'provider_error');
    // A file's JSON can hold any value here; the banner shows a string only.
    const errActionUrl = errEvent?.data?.actionUrl;
    const restoredProviderError: ProviderErrorState | null = errEvent
      ? {
          kind: (errEvent.data?.kind as ProviderErrorState['kind']) ?? 'unknown',
          provider: errEvent.data?.provider as string | undefined,
          message: String(errEvent.data?.message ?? 'Provider error'),
          actionUrl: typeof errActionUrl === 'string' ? errActionUrl : undefined,
          leader: errEvent.leader,
        }
      : null;
    // Restore isAborted from the loaded events so a saved "Interrupted"
    // run doesn't reappear as "Complete" when the user reloads the file.
    // A fork's file can hold its parent's stop in its history: the fork's
    // own stop alone marks it.
    const firstAborted = ownAbort(events);
    const restoredAborted = !!firstAborted;
    const restoredAbortReason: AbortReasonState | null = firstAborted
      ? {
          reason: String(firstAborted.data?.reason ?? 'unknown'),
          turn: firstAborted.data?.turn as number | undefined,
          completedTurns: firstAborted.data?.completedTurns as number | undefined,
          leader: firstAborted.leader,
        }
      : null;
    // Rebuild validation_fallback rollup from loaded events so a reload
    // after a run with fallbacks preserves the topbar indicator.
    const restoredFallbacks = rollupValidationFallbacks(events);
    // The run's first frame names its facts. A run kept in this browser
    // saved its events without that frame and keeps the facts beside them;
    // they are read again here as any recorded value is.
    const recordedScenario = events.find(event => String(event.type) === 'active_scenario')?.data;
    const recordedFacts = recordedScenario
      ? readRunFacts({ ...recordedScenario, id: recordedScenario.id ?? fileScenario })
      : keptFacts && typeof keptFacts === 'object'
        ? readRunFacts({ ...keptFacts, id: keptFacts.scenarioId })
        : fileScenario ? readRunFacts({ id: fileScenario }) : null;
    shownFromFileRef.current = true;
    fileSelectionRef.current += 1;
    pendingStopRef.current = null;
    retainedStopRef.current = null;
    ownRunKeyRef.current = null;
    waitingRunKeyRef.current = null;
    setState(prev => ({
      status: 'connected',
      events,
      provenance: RunProvenanceSchema.safeParse(provenance ?? events.find(event => event.provenance)?.provenance).data ?? null,
      runFacts: recordedFacts,
      stoppedByReader: false,
      results: (results || []) as SSEState['results'],
      verdict: verdict || null,
      verdictRunKey: null,
      finishRunKey: null,
      simSaved: null,
      forkOutcome: null,
      errors: [],
      isComplete: true,
      isAborted: restoredAborted,
      abortReason: restoredAbortReason,
      providerError: restoredProviderError,
      validationFallbacks: restoredFallbacks,
      // All events in a loaded file are historical.
      replayDone: true,
      liveEventStart: events.length,
      feedRead: true,
      ownRunScenarioId: null,
      heldOwnRun: null,
      runKey: null,
      // Each load is a run of its own, the same scenario loaded twice included.
      loadedRuns: prev.loadedRuns + 1,
    }));
  }, []);

/**
 * Fold a list of SSE events into per-schema validation-fallback buckets.
 * Pure helper so reload-from-file, live stream, and tests can share the
 * same shape of rollup.
 */
function rollupValidationFallbacks(events: SimEvent[]): ValidationFallbackBucket[] {
  let buckets: ValidationFallbackBucket[] = [];
  for (const e of events) {
    if (e.type !== 'validation_fallback' || !e.data) continue;
    buckets = addValidationFallback(buckets, e.data as Record<string, unknown>);
  }
  return buckets;
}

/**
 * Count one `validation_fallback` event's data into the buckets: by schema
 * name, a salvage apart from a fallback. Returns new buckets, most counted
 * first. The live stream and a run loaded from a file both count through it.
 */
function addValidationFallback(prev: readonly ValidationFallbackBucket[], d: Record<string, unknown>): ValidationFallbackBucket[] {
  const schemaName = typeof d.schemaName === 'string' && d.schemaName.length > 0
    ? d.schemaName
    : 'unknown';
  const salvaged = d.salvaged === true;
  const buckets = [...prev];
  const idx = buckets.findIndex(b => b.schemaName === schemaName && b.salvaged === salvaged);
  const existing = idx === -1 ? undefined : buckets[idx];
  const updated: ValidationFallbackBucket = {
    schemaName,
    salvaged,
    count: (existing?.count ?? 0) + 1,
    lastSite: typeof d.site === 'string' ? d.site : existing?.lastSite,
    lastPreview: typeof d.rawTextPreview === 'string' ? d.rawTextPreview : existing?.lastPreview,
  };
  if (idx === -1) buckets.push(updated);
  else buckets[idx] = updated;
  return buckets.sort((a, b) => b.count - a.count);
}

  useEffect(() => {
    let cancelled = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let attempt = 0;
    // The most frames of a saved run that one reading of it has brought.
    let furthest = 0;
    /** A saved run that had failed is coming in again. */
    const onItsWay = () => setState(prev => (prev.status === 'error' ? { ...prev, status: 'connecting' } : prev));
    let tokenStreamFailures = 0;
    // The tab's run this page goes on without: the server holds it no more,
    // or the stream that carries its token would not open.
    let lostRunKey: string | null = null;
    // The tab's run the server said it holds no more, asked with its token.
    let goneRunKey: string | null = null;
    const loseTabRun = (runKey: string) => {
      lostRunKey = runKey;
      forgetTabRun(runKey);
    };
    let bound: { runKey: string; provenance: RunProvenance } | null = null;
    // The frames of this subscription that wait: a live run's for the page's
    // scenario, a saved run's for its last one.
    const hold = createFeedHold();
    feedHoldRef.current = hold;
    if (replaySessionId && connectedSourceRef.current !== replaySessionId) {
      connectedSourceRef.current = replaySessionId;
      pendingStopRef.current = null;
      retainedStopRef.current = null;
      runKeyRef.current = null;
      shownFromFileRef.current = false;
      // A saved replay sends no `connected`, so its events are told apart
      // from the last source's here: a key names no run, and a decision of
      // the same leader, turn and event would be taken for a repeat.
      seenEventKeysRef.current.clear();
      setState(prev => ({
        ...prev, ...emptyRun(), status: 'connecting', runKey: null, replayDone: false, feedRead: false, loadedRuns: prev.loadedRuns + 1,
      }));
    } else if (!replaySessionId && typeof connectedSourceRef.current === 'string' && !shownFromFileRef.current) {
      // Leaving a saved replay for the live feed (Leave the replay, or Back
      // past it): the page holds none of the replay's run, its verdict and
      // its end included, as a fresh page that opens the live feed holds
      // none, until the feed names a run of its own. A run the visitor
      // loaded from a file over the replay is theirs, and stays until then.
      connectedSourceRef.current = null;
      pendingStopRef.current = null;
      retainedStopRef.current = null;
      runKeyRef.current = null;
      runScenarioIdRef.current = null;
      seenEventKeysRef.current.clear();
      const feedRead = leftWithNoRun();
      setState(prev => ({
        ...prev, ...emptyRun(), status: 'connecting', runKey: null, replayDone: false, feedRead, loadedRuns: prev.loadedRuns + 1,
      }));
    }

    /**
     * Open a fresh EventSource and re-attach listeners. The server replays
     * its full event buffer on reconnect, so resumed clients catch up
     * automatically. Backoff caps at 10s; reset on successful 'connected'.
     */
    let connectCount = 0;
    // While a file is open, run frames from the feed leave it alone.
    // Otherwise an event is skipped for the run this tab skips
    // since its switch (skipBufferedRunRef), the run it took off the page
    // (droppedRunKeyRef), or a run in another scenario than the page's. Never
    // on a saved-session replay, the run the page
    // asked for, and never on the run the page started itself.
    const skipped = () => {
      if (shownFromFileRef.current) return true;
      if (replaySessionId) return false;
      if (feedOnDroppedRunRef.current) return true;
      if (retainedStopRef.current !== null || pendingStopRef.current?.cleared) return true;
      if (ownRunKeyRef.current !== null && runKeyRef.current === ownRunKeyRef.current) return false;
      if (skipBufferedRunRef.current === true) return true;
      const runScenarioId = runScenarioIdRef.current;
      const pageScenarioId = pageScenarioIdRef.current;
      return runScenarioId !== null && pageScenarioId !== null && runScenarioId !== pageScenarioId;
    };
    // The dedupe set is owned by seenEventKeysRef so reset() can clear it.
    // Tracks event identity so we can dedupe across reconnects without
    // wiping state.events (which would lose the user's view of completed
    // simulations after a transient browser-managed reconnect).
    const seenEventKeys = seenEventKeysRef.current;
    type Usage = { totalCostUSD?: number; totalTokens?: number };
    const usage = new Map<string, Usage>();
    // What the run's verdict cost, which its own frame carries: no leader's, so it stands beside theirs.
    let judged: Usage | null = null;
    const countVerdict = (data: { _cost?: Usage } | null) => {
      const cost = data?._cost;
      if (!cost) return;
      judged = {
        ...(Number.isFinite(cost.totalCostUSD) ? { totalCostUSD: cost.totalCostUSD } : {}),
        ...(Number.isSafeInteger(cost.totalTokens) ? { totalTokens: cost.totalTokens } : {}),
      };
    };
    // The run whose metrics this page sends. A page counts a run it saw
    // open: its active_scenario came live, after the first connection's
    // replay_done or on a reconnect after that point, or the page launched
    // the run, or the page before it in this tab did and handed it over. The
    // page that watched a historical run already counted it.
    let observedRun: string | null = null;
    let startedAt = Date.now();
    let terminalSent = false;
    // Whether any connection of this page has finished its replay. A first
    // connection that closed before its replay ended never caught up, so the
    // runs the next connection replays began before the page was watching.
    let caughtUp = false;
    // A pair or a batch reports each leader's error with sim_error and goes
    // on to its complete frame; a fork, which has one leader, ends with it.
    let observedFork = false;
    let leaderFailed = false;

    const totals = (): Usage => {
      const total: Usage = {};
      for (const leader of judged ? [...usage.values(), judged] : usage.values()) {
        if (leader.totalCostUSD !== undefined) total.totalCostUSD = (total.totalCostUSD ?? 0) + leader.totalCostUSD;
        if (leader.totalTokens !== undefined) total.totalTokens = (total.totalTokens ?? 0) + leader.totalTokens;
      }
      return total;
    };
    // A saved run's spend from its session's meta, read by the replay's
    // probe below: its frames carry no cost, so its replay reports the run's.
    let savedUsage: Usage = {};
    const terminal = (failed: boolean) => {
      if (terminalSent || (!replaySessionId && observedRun === null)) return;
      terminalSent = true;
      sendRunEvent(replaySessionId ? 'simulation_replayed' : failed ? 'simulation_failed' : 'simulation_finished',
        Date.now() - startedAt, replaySessionId ? { ...totals(), ...savedUsage } : totals());
    };
    // Each frame's key (sseEventKey.ts) tells a repeat from a new event.

    // The scenario a saved run played, asked for while the run is on its way,
    // so the run is drawn with its own names for its figures (runScenario.ts).
    let runScenario: { id: string; read: Promise<void> } | null = null;
    const askRunScenario = (id: unknown) => {
      if (typeof id !== 'string' || id === '' || runScenario?.id === id) return;
      runScenario = { id, read: readRunScenario(id) };
    };
    // Which opening of the stream is the last: a saved run read to its end by
    // an earlier one is not let through once another has begun to read it.
    let openings = 0;

    // The live feed opens by the visitor cookie. It opens with the token of
    // the run this tab started (`withToken`) where the cookie does not find
    // that run, and at a Digital Twin's launch, before the run opens.
    const open = async (withToken = false) => {
      if (cancelled) return;
      const opening = ++openings;
      // The page has gone from this run, or has asked for it anew: an answer that comes now is nobody's.
      const left = () => cancelled || opening !== openings;
      // For replay mode, pre-check that the session exists via a
      // lightweight GET /sessions/:id. A bogus ?replay=X URL would
      // otherwise enter an invisible SSE reconnect loop as the
      // server returned 404s the EventSource layer can't expose.
      if (replaySessionId) {
        try {
          const probe = await fetch(`/sessions/${encodeURIComponent(replaySessionId)}`);
          if (left()) return;
          if (probe.status === 404) {
            setState(prev => ({ ...prev, status: 'replay_not_found', feedRead: true }));
            return;
          }
          if (!probe.ok) {
            setState(prev => ({ ...prev, status: 'error' }));
            attempt += 1;
            const delay = Math.min(10_000, 500 * Math.pow(2, attempt - 1));
            reconnectTimer = setTimeout(() => { void open(); }, delay);
            return;
          }
          const answer = await probe.json().catch(() => null);
          if (left()) return;
          // A digital twin's own view reads its world itself, which can be one this server does not list.
          if (answer?.meta?.kind !== 'digital-twin') askRunScenario(answer?.meta?.scenarioId);
          savedUsage = savedRunUsage(answer?.meta);
          const provenance = RunProvenanceSchema.safeParse(answer?.meta?.provenance).data;
          if (provenance && !shownFromFileRef.current) setState(prev => ({ ...prev, provenance }));
        } catch {
          // Network-level failure (offline / CORS). Fall through to
          // EventSource open which will retry with backoff.
          if (left()) return;
        }
      }
      // Switch the EventSource between live (/events) and replay
      // (/sessions/:id/replay) based on whether a replay session was
      // requested. Replay mode uses the same event format so the rest
      // of the pipeline is unchanged; only the data source flips.
      const sourceUrl = replaySessionId
        ? `/sessions/${encodeURIComponent(replaySessionId)}/replay${
            replaySpeed != null ? `?speed=${encodeURIComponent(String(replaySpeed))}` : ''
          }`
        : '/events';
      const tabRun = withToken && !replaySessionId ? readTabRun() : null;
      const es: EventStream = tabRun
        ? new FetchEventStream(sourceUrl, tabRunHeader(tabRun.runKey))
        : new EventSource(sourceUrl);
      esRef.current = es;
      streamRunKeyRef.current = tabRun?.runKey ?? null;
      if (replaySessionId) {
        // A saved run is drawn once, whole: its frames wait for the last of them.
        hold.start('whole');
        // Read again after its stream broke off, it is on its way once this one has opened, and no longer failed. One that
        // keeps breaking off reads as failed until it comes further than it ever did, so the page does not go from the
        // one to the other for good.
        es.addEventListener('open', () => { if (attempt < SAVED_RUN_BREAKS) onItsWay(); });
      }
      let framesRead = 0;
      let comesFurther = false;
      const savedFrameArrived = () => {
        noteFeedArrival();
        framesRead += 1;
        if (framesRead <= furthest) return;
        furthest = framesRead;
        if (comesFurther) return;
        comesFurther = true;
        onItsWay();
      };
      let connected = false;
      // Every frame goes through the hold, which runs it at once unless a
      // saved run is on its way, or a run that opened before the page knew its
      // scenario is waiting.
      const on = (type: string, listener: (event: MessageEvent) => void) => {
        es.addEventListener(type, (event: Event) => {
          if (replaySessionId) savedFrameArrived();
          hold.take(() => listener(event as MessageEvent));
        });
      };
      // A saved replay ends with `replay_done` once the run has played in
      // whole; the server then closes the stream, which the browser reports
      // as an error. That end is the replay's, not a lost connection: the
      // page keeps the run and does not read it again.
      let replayEnded = false;
      let receivedReplayDone = false;
      // What a saved run's first frame says of it, read as it comes.
      let savedRunFacts: RunFacts | null = null;

      on('connected', (e: MessageEvent) => {
        type Connected = { visitorId?: unknown; runKey?: unknown; provenance?: unknown } | null;
        let data: Connected = null;
        try {
          data = JSON.parse(e.data) as Connected;
        } catch { /* a stream that names neither its visitor nor its run */ }
        // The stream says which run it follows. When that is not the run this
        // tab started, the server holds the tab's run for another visitor id
        // than the browser's, or holds it no more: a stream opened with its
        // token tells which. Told of no run there too, the tab lets the token
        // go and opens its visitor's stream, unless the run is yet to open,
        // which that stream waits for.
        const started = replaySessionId ? null : readTabRun();
        if (started && started.runKey !== lostRunKey && data && 'runKey' in data && data.runKey !== started.runKey) {
          const asked = tabRun?.runKey === started.runKey;
          if (!asked || waitingRunKeyRef.current !== started.runKey) {
            if (asked) {
              loseTabRun(started.runKey);
              goneRunKey = started.runKey;
            }
            es.close();
            void open(!asked);
            return;
          }
        }
        connected = true;
        tokenStreamFailures = 0;
        attempt = 0;
        connectCount += 1;
        const visitorBefore = streamVisitorIdRef.current;
        streamVisitorIdRef.current = typeof data?.visitorId === 'string' ? data.visitorId : null;
        // The server holds no run for this stream. The run the page shows is
        // gone where the server said so of its token, or where the stream is
        // the same visitor's as before. A stream that would not open with the
        // token, or that came back under another id, says nothing of it.
        const shownRunKey = runKeyRef.current;
        let shownRunGone = false;
        if (data?.runKey === null && shownRunKey !== null) {
          shownRunGone = shownRunKey === goneRunKey
            || (shownRunKey !== lostRunKey && visitorBefore !== null && visitorBefore === streamVisitorIdRef.current);
          if (!shownRunGone) lostRunKey = shownRunKey;
        }
        const provenance = RunProvenanceSchema.safeParse(data?.provenance).data;
        bound = provenance && typeof data?.runKey === 'string' ? { runKey: data.runKey, provenance } : null;
        // The replay starts at the buffer's first event, which names the
        // run when the run named its scenario.
        runScenarioIdRef.current = null;
        // On the FIRST connect we want a clean slate (the server replays
        // its full buffer right after 'connected'). On reconnects we keep
        // existing events so a browser-managed reconnect after the sim
        // finishes doesn't wipe the user's view of viz/reports/chat.
        // The dedupe Set below handles any duplicates from buffer replay.
        //
        // `replayDone` flips back to false for both paths: the server is
        // about to re-send its buffered events, and the client should
        // treat that stream as historical (seed the toast dedupe set but
        // do not fire transient notifications). The server emits a
        // trailing `replay_done` SSE event once the buffer flush is
        // complete; the listener below flips the flag true again so
        // subsequent truly-live events can toast.
        //
        // A source switch resets the event history and Chat identity.
        // A run loaded from a file keeps its outcome if the feed is empty;
        // the next active_scenario frame is what replaces it with a new run.
        // A saved replay's run was dropped when the page left the replay.
        if (connectCount === 1) {
          const newSource = connectedSourceRef.current !== replaySessionId || shownFromFileRef.current;
          connectedSourceRef.current = replaySessionId;
          seenEventKeys.clear();
          const fromFile = shownFromFileRef.current;
          if (newSource) {
            runKeyRef.current = null;
            pendingStopRef.current = null;
            retainedStopRef.current = null;
          }
          setState(prev => ({
            ...prev,
            status: 'connected',
            events: fromFile ? prev.events : [],
            replayDone: false,
            ...(newSource && !fromFile ? { runKey: null, provenance: null, runFacts: null, stoppedByReader: false, simSaved: null } : {}),
          }));
        } else {
          // No event of a run that is gone will come: one that had not ended
          // was cut short, and reads so. A finished one stays as it is.
          setState(prev => ({
            ...prev, status: 'connected', replayDone: false,
            ...(shownRunGone && prev.runKey !== null && prev.finishRunKey !== prev.runKey
              ? { isComplete: true, isAborted: true, finishRunKey: prev.runKey, abortReason: { reason: RUN_LET_GO } }
              : {}),
          }));
        }
      });

      es.addEventListener('replay_done', () => {
        // Classify openers by their position on the wire, even when a hold
        // delays applying the replay marker to state.
        receivedReplayDone = true;
        // The server closes a replay's stream here, before its frames run.
        if (replaySessionId) replayEnded = true;
        hold.take(() => {
          if (replaySessionId) {
            terminal(false);
          } else {
            caughtUp = true;
          }
          const mark = bound && (runKeyRef.current === null || bound.runKey === runKeyRef.current) ? bound.provenance : null;
          const provenance = !skipped() ? mark : null;
          setState(prev => ({
            ...prev, status: 'connected', replayDone: true, feedRead: true,
            liveEventStart: prev.events.length, provenance: provenance ?? prev.provenance,
          }));
        });
        // The saved run is all in. It is drawn now where it names its own
        // figures in the page's scenario, else a moment later at most, as its
        // own scenario's words come.
        if (replaySessionId) {
          const named = savedRunFacts?.headerMetrics !== undefined && savedRunFacts.scenarioId === pageScenarioIdRef.current;
          void orAMoment(named || runScenario === null ? Promise.resolve() : runScenario.read).then(() => {
            if (!left()) hold.release('whole');
          });
        }
      });

      on('provenance', (event: MessageEvent) => {
        if (skipped() || shownFromFileRef.current) return;
        try {
          const provenance = RunProvenanceSchema.safeParse(JSON.parse(event.data)?.provenance).data;
          if (provenance) setState(prev => ({ ...prev, provenance }));
        } catch { /* The saved stream can still be played. */ }
      });

      // The visitor cleared the run in another tab, or the server let it go
      // (idle, or over its held-run caps). The page that holds that run
      // empties its view, as reset() does, without posting /clear; a page
      // that holds another run, or none, or shows a run loaded from a file,
      // keeps its view.
      on('run_cleared', (e: MessageEvent) => {
        let runKey: string | null = null;
        try {
          const data = JSON.parse(e.data) as { runKey?: unknown } | null;
          runKey = typeof data?.runKey === 'string' ? data.runKey : null;
        } catch { /* no key: not this page's run */ }
        if (runKey === null) return;
        forgetTabRun(runKey);
        if (runKey === runKeyRef.current) {
          // A run loaded from a file is not the feed's: it stays.
          if (shownFromFileRef.current || runKey === retainedStopRef.current) return;
          const pending = pendingStopRef.current;
          if (pending?.key === runKey) {
            pending.cleared = true;
            return;
          }
          clearLocalRun();
          onRunClearedRef.current?.(runKey);
        }
        leaveRunStream(runKey);
      });

      // Every run opens with active_scenario, which names its scenario; the
      // page shows the run from here when that is the page's scenario. It
      // ends the switch's skip whether it arrives live or in a replay: the
      // run from before the switch is judged by its scenario like any other,
      // and a run that opened while this page was reconnecting arrives in
      // the replay.
      const openRun = (e: MessageEvent, historical: boolean, fileSelection: number) => {
        let id: string | null = null;
        let runKey: string | null = null;
        let fork = false;
        let provenance: RunProvenance | undefined;
        let runFacts: RunFacts | null = null;
        try {
          const data = JSON.parse(e.data) as Record<string, unknown> | null;
          runFacts = readRunFacts(data);
          provenance = RunProvenanceSchema.safeParse(data?.provenance).data;
          id = typeof data?.id === 'string' ? data.id : null;
          runKey = typeof data?.runKey === 'string' ? data.runKey : null;
          fork = data?.forkedFrom != null;
        } catch { /* no id: the run is shown, as one from before runs named it */ }
        if (runKey !== null && runKey === waitingRunKeyRef.current) waitingRunKeyRef.current = null;
        // The run this page took off itself, replayed on a connect: the page
        // stays without it, and its frames are skipped until another opens.
        if (!replaySessionId) feedOnDroppedRunRef.current = runKey !== null && runKey === droppedRunKeyRef.current;
        if (feedOnDroppedRunRef.current && !replaySessionId) {
          runKeyRef.current = runKey;
          runScenarioIdRef.current = id;
          return;
        }
        const fromFile = shownFromFileRef.current;
        if (fromFile) {
          if (historical || fileSelection !== fileSelectionRef.current || runKey === null) return;
          // Only a new live run in this page's scenario can supersede the file.
          const pageScenario = pageScenarioIdRef.current;
          if (id !== null && pageScenario !== null && id !== pageScenario && runKey !== ownRunKeyRef.current) return;
          shownFromFileRef.current = false;
        }
        if (retainedStopRef.current && runKey === retainedStopRef.current) return;
        if (pendingStopRef.current?.cleared && runKey === pendingStopRef.current.key) return;
        if (runKey !== null && runKey !== runKeyRef.current) {
          pendingStopRef.current = null;
          retainedStopRef.current = null;
        }
        const previousRunKey = runKeyRef.current;
        const newRun = runKey !== null && (fromFile || runKey !== previousRunKey);
        if (!replaySessionId && newRun) {
          const sawOpen = caughtUp || runKey === ownRunKeyRef.current || runKey === launchedRunKeyRef.current;
          observedRun = sawOpen && runKey !== countedRunKeyRef.current ? runKey : null;
          startedAt = runFacts?.startedAt ?? Date.now();
          terminalSent = false;
          observedFork = fork;
          leaderFailed = false;
          usage.clear();
          judged = null;
        }
        const isOwnRun = runKey !== null && runKey === ownRunKeyRef.current;
        const tookOwnRun = newRun && previousRunKey !== null && previousRunKey === ownRunKeyRef.current;
        runKeyRef.current = runKey;
        runScenarioIdRef.current = id;
        skipBufferedRunRef.current = false;
        if (isOwnRun) {
          setState(prev => ({ ...prev, ownRunScenarioId: id }));
        }
        // A new run took the stream's place: the visitor started another
        // (in another tab, or this one), which replaced the run in flight.
        // When the new one is in another scenario than the page's, the page
        // skips it, and with it the last events of the run it shows, so it
        // ends that run here instead of showing it running for good. A run
        // the page already saw finish stays as it is.
        const skip = skipped();
        if (skip) {
          setState(prev => (prev.events.length > 0 && !prev.isComplete
            ? {
                ...prev,
                isComplete: true,
                isAborted: true,
                finishRunKey: prev.runKey,
                abortReason: prev.abortReason ?? { reason: 'another_run_started' },
              }
            : prev));
        } else if (newRun && (!fork || tookOwnRun) && !replaySessionId) {
          // A new keyed run starts with its own state, including when the
          // page showed a keyless replay or a file. If it takes over from
          // a Digital Twin run, keep that run for the Digital Twin views.
          seenEventKeys.clear();
          shownFromFileRef.current = false;
          setState(prev => ({
            ...prev,
            ...emptyRun(),
            ownRunScenarioId: isOwnRun ? id : null,
            heldOwnRun: prev.ownRunScenarioId !== null && !isOwnRun
              ? { events: prev.events, isComplete: true, validationFallbacks: prev.validationFallbacks, runFacts: prev.runFacts, results: prev.results, errors: prev.errors }
              : prev.heldOwnRun,
          }));
        } else if (newRun && fork && !replaySessionId) {
          // Keep the parent's history for Branches. The fork has no save
          // status yet, and the parent's finish and verdict keep their keys.
          shownFromFileRef.current = false;
          // The parent's event keys hold no run: kept, they would drop the
          // fork's own frames at the parent's turns and leader as repeats,
          // its provider error and its stop among them. The parent's events
          // stay on the page.
          seenEventKeys.clear();
          // A parent the reader stopped, or a provider error ended, leaves
          // the fork its own end: the parent's stop and its banner stay the
          // parent's.
          setState(prev => ({ ...prev, simSaved: null, isAborted: false, abortReason: null, stoppedByReader: false, providerError: null }));
        }
        // The run the page holds now, which the Chat tab keys its threads on.
        // A run the page skips leaves it on the run it shows, and a run loaded
        // from a file stays the page's until a new run replaces it, above.
        if (!skip && !shownFromFileRef.current) {
          const mark = provenance ?? (bound?.runKey === runKey ? bound?.provenance : undefined);
          setState(prev => ({
            ...prev, runKey,
            runFacts: prev.runKey === runKey && prev.runFacts ? prev.runFacts : runFacts,
            provenance: mark ?? (prev.runKey === runKey || replaySessionId ? prev.provenance : null),
          }));
        }
      };
      // A run that opens before the page knows its scenario waits, with every
      // frame behind it, until the page knows it (feedHold.ts). Shown at once,
      // a run in another scenario drew on Watch and Reports and was dropped
      // once GET /scenario answered.
      es.addEventListener('active_scenario', (event: Event) => {
        const frame = event as MessageEvent;
        if (!replaySessionId && pageScenarioIdRef.current === null &&
          opensRunToJudge(frame.data, ownRunKeyRef.current)) hold.start('scenario');
        if (replaySessionId) {
          savedRunFacts = openingFacts(frame.data);
          if (savedRunFacts.kind !== 'intervention') askRunScenario(savedRunFacts.scenarioId);
        }
        const historical = !receivedReplayDone;
        const fileSelection = fileSelectionRef.current;
        hold.take(() => openRun(frame, historical, fileSelection));
      });

      // Status events carry run-wide metadata: the effective maxTurns
      // (post demo-cap), the phase, and the leader roster at parallel
      // launch. Without a listener they never reach the client and
      // `gameState.maxTurns` stays at its default of 6, producing
      // mislabeled progress like "T3/6" on a demo-capped 3-turn run.
      // Normalize into a SimEvent so useGameState's existing `status`
      // branch at line 235 picks it up without another code path.
      on('status', (e: MessageEvent) => {
        if (skipped()) return;
        try {
          const data = JSON.parse(e.data);
          const evt: SimEvent = { type: 'status', leader: '', data };
          // A status event carries no turn, leader or title, so eventKey
          // gives every status event of a run one key. A pair run writes two
          // (`starting`, then `parallel` with the leaders, which is what marks
          // the run running), a fork `starting` and `fork-running`. The run's
          // key and the frame itself tell them apart, and a replay after a
          // reconnect sends the same frame under the same run, so it still
          // counts once.
          const key = `status|${runKeyRef.current ?? ''}|${e.data}`;
          if (seenEventKeys.has(key)) return;
          seenEventKeys.add(key);
          setState(prev => ({ ...prev, events: [...prev.events, evt] }));
        } catch {}
      });

      on('sim', (e: MessageEvent) => {
        if (skipped()) return;
        try {
          const rawData = JSON.parse(e.data) as SimEvent;
          // Pre-0.5.0 session replays emit events with legacy field
          // names (data.colony, colonyDeltas, 'colony_snapshot'). The
          // migration helper aliases them to the new shape on read so
          // the rest of the dashboard pipeline doesn't need a legacy
          // code path. Live 0.5.0+ events already have the new keys,
          // so this is a no-op for them.
          const data = migrateLegacyEventShape([rawData as never])
            .events[0] as SimEvent;
          const key = eventKey(data);
          if (seenEventKeys.has(key)) return; // skip duplicate from buffer replay
          seenEventKeys.add(key);
          const cost = data.data?._cost as Usage | undefined;
          if (cost && data.leader) {
            const previous = usage.get(data.leader);
            usage.set(data.leader, {
              totalCostUSD: Number.isFinite(cost.totalCostUSD) ? cost.totalCostUSD : previous?.totalCostUSD,
              totalTokens: Number.isSafeInteger(cost.totalTokens) ? cost.totalTokens : previous?.totalTokens,
            });
          }
          // Intercept `provider_error` sim events and hoist them into a
          // dedicated state slot for the persistent banner. We still keep
          // them in `events` for audit / reload-restoration purposes.
          if (data.type === 'provider_error' && data.data) {
            const d = data.data as Record<string, unknown>;
            const actionUrl = d.actionUrl;
            setState(prev => ({
              ...prev,
              events: [...prev.events, data],
              // If we already have a providerError set (e.g. leader A's
              // error arrived first), do not overwrite: keep the first one
              // because that is the root cause the user will act on.
              providerError: prev.providerError ?? {
                kind: (d.kind as ProviderErrorState['kind']) ?? 'unknown',
                provider: d.provider as string | undefined,
                message: String(d.message ?? 'Provider error'),
                actionUrl: typeof actionUrl === 'string' ? actionUrl : undefined,
                leader: data.leader,
              },
            }));
            return;
          }
          // Intercept `validation_fallback` so the topbar indicator picks
          // it up incrementally. The event still lands in `events` for
          // audit + save/reload restoration.
          if (data.type === 'validation_fallback' && data.data) {
            const d = data.data as Record<string, unknown>;
            setState(prev => ({
              ...prev,
              events: [...prev.events, data],
              validationFallbacks: addValidationFallback(prev.validationFallbacks, d),
            }));
            return;
          }
          // sim_aborted: orchestrator emits this when the run was
          // cancelled by the server's disconnect watchdog. Flip
          // isAborted so the topbar badge switches to "Interrupted".
          // Set isComplete too so the run is treated as a finished
          // (just not happily) state — downstream components that
          // gate on isComplete (chat, reports) still activate.
          if (data.type === 'sim_aborted') {
            const payload = (data.data ?? {}) as Record<string, unknown>;
            const firstAbort: AbortReasonState = {
              reason: String(payload.reason ?? 'unknown'),
              turn: typeof payload.turn === 'number' ? payload.turn : undefined,
              completedTurns: typeof payload.completedTurns === 'number' ? payload.completedTurns : undefined,
              leader: typeof data.leader === 'string' ? data.leader : undefined,
            };
            const finishRunKey = runKeyRef.current;
            setState(prev => ({
              ...prev,
              events: [...prev.events, data],
              isAborted: true,
              isComplete: true,
              finishRunKey,
              // Keep only the earliest reason so both leaders firing
              // the same disconnect cause don't overwrite it with the
              // second fire.
              abortReason: prev.abortReason ?? firstAbort,
            }));
            return;
          }
          setState(prev => ({ ...prev, events: [...prev.events, data] }));
        } catch {}
      });

      on('result', (e: MessageEvent) => {
        if (skipped()) return;
        try {
          const data = JSON.parse(e.data);
          const provenance = RunProvenanceSchema.safeParse(data?.provenance).data;
          setState(prev => ({
            ...prev, provenance: prev.provenance ?? provenance ?? null, results: [...prev.results, data],
          }));
        } catch {}
      });

      on('verdict', (e: MessageEvent) => {
        if (skipped()) return;
        try {
          const data = JSON.parse(e.data);
          countVerdict(data);
          // Tag the pair-mode shape so VerdictBanner can branch
          // cleanly between pair and cohort rendering instead of
          // sniffing the payload shape.
          const verdictRunKey = runKeyRef.current;
          setState(prev => ({ ...prev, verdictRunKey, verdict: { ...data, mode: 'pair' } }));
        } catch {}
      });

      on('cohort_verdict', (e: MessageEvent) => {
        if (skipped()) return;
        try {
          const data = JSON.parse(e.data);
          countVerdict(data);
          const verdictRunKey = runKeyRef.current;
          setState(prev => ({ ...prev, verdictRunKey, verdict: { ...data, mode: 'cohort' } }));
        } catch {}
      });

      on('verdict_skipped', (e: MessageEvent) => {
        if (skipped()) return;
        // Server-side cohort verdict was attempted and failed (LLM
        // error, schema fallback, or cohort too large). Park a stub
        // payload so the dashboard can surface "verdict unavailable"
        // copy instead of pretending nothing happened — without this
        // the user saw a finished run with no banner, no toast, and
        // no explanation.
        try {
          const data = JSON.parse(e.data);
          const verdictRunKey = runKeyRef.current;
          // A pair's failed judgment says mode 'pair'; the skip keeps it, so
          // Watch and the other tabs read a pair's end, never a cohort's.
          const mode = data?.mode === 'pair' ? 'pair' : 'cohort';
          setState(prev => prev.verdictRunKey === verdictRunKey && prev.verdict
            ? prev
            : { ...prev, verdictRunKey, verdict: { ...data, mode, skipped: true } });
        } catch {}
      });

      on('complete', (e: MessageEvent) => {
        if (skipped()) return;
        // pair-runner emits `complete` with an optional `aborted: true`
        // flag when either leader was cancelled. Fold that into
        // isAborted here too, so the Interrupted badge shows up even if
        // the sim_aborted SSE event got lost (older server versions
        // might not emit it).
        let wasAborted = false;
        let fork = false;
        let judgingOff: Record<string, unknown> | null = null;
        try {
          const data = e.data ? JSON.parse(e.data) : null;
          wasAborted = data?.aborted === true;
          fork = data?.fork === true;
          // A pair whose economics profile turns judging off ends with this
          // frame alone (src/cli/pair-runner.ts): it reads as the pair's skip.
          if (data?.verdictSkipped === true && !fork) {
            judgingOff = {
              mode: 'pair', skipped: true, reason: 'economics_skip',
              ...(typeof data.economicsProfile === 'string' ? { economicsProfile: data.economicsProfile } : {}),
            };
          }
        } catch { /* payload optional */ }
        if (!replaySessionId) terminal(wasAborted || leaderFailed);
        const finishRunKey = runKeyRef.current;
        setState(prev => {
          const reason = prev.finishRunKey === finishRunKey ? prev.abortReason : null;
          const isAborted = wasAborted || (prev.finishRunKey === finishRunKey && prev.isAborted);
          const judged = prev.verdictRunKey === finishRunKey && prev.verdict;
          return {
            ...prev,
            ...(judgingOff && !judged && !isAborted ? { verdict: judgingOff, verdictRunKey: finishRunKey } : {}),
            isComplete: true,
            finishRunKey,
            isAborted,
            abortReason: reason ?? (isAborted ? { reason: 'unknown' } : null),
            // A single-leader fork ends without a verdict of its own. Its
            // end is kept apart from the verdict the page holds, which is
            // its parent's and stays in Reports and in a saved file.
            ...(fork && !isAborted ? { forkOutcome: { runKey: finishRunKey } } : {}),
          };
        });
      });

      on('sim_error', (e: MessageEvent) => {
        if (skipped()) return;
        try {
          const data = JSON.parse(e.data);
          const msg = String(data.error || 'Unknown simulation error');
          if (!replaySessionId) {
            // The run's end, with its whole spend, is its complete frame,
            // unless it is a fork, whose one leader's error ends it.
            if (observedFork) terminal(true);
            else leaderFailed = true;
          }
          console.error('[SSE] Simulation error:', msg);
          setState(prev => ({ ...prev, errors: [...prev.errors, msg] }));
        } catch {}
      });

      // `sim_saved` reports the outcome of the server's
      // autoSaveOnComplete pass (saved / skipped / failed + detail).
      // Fold into the events stream as a synthetic SimEvent so the
      // App-level toast effect can pick it up with the rest of the
      // pipeline. Dedupe keyed on status+id so buffer replay after
      // reconnect doesn't double-toast the same save.
      on('sim_saved', (e: MessageEvent) => {
        // The run this page took off itself is saved all the same: the page
        // says nothing of it, and the saved-run list takes it in.
        const dropped = feedOnDroppedRunRef.current && !replaySessionId;
        if (skipped() && !dropped) return;
        try {
          const data = JSON.parse(e.data);
          const evt: SimEvent = { type: 'sim_saved', leader: '', data };
          const key = `sim_saved|${runKeyRef.current ?? ''}|${data.status ?? ''}|${data.id ?? ''}|${data.reason ?? ''}`;
          if (seenEventKeys.has(key)) return;
          seenEventKeys.add(key);
          if (dropped) {
            void refreshOnSimSaved(savedSessions, data);
            return;
          }
          setState(prev => ({
            ...prev,
            events: [...prev.events, evt],
            // Title updates refresh the list but do not replace the save outcome.
            simSaved: data.status === 'titled' ? prev.simSaved : evt,
          }));
          if (!replaySessionId && observedRun !== null && data.status === 'saved') {
            sendRunEvent('simulation_saved', Date.now() - startedAt, totals());
          }
          // A save or a title that landed refreshes the saved-run list every
          // mounted picker reads (Quickstart, Load Prior Run, the Run menu).
          void refreshOnSimSaved(savedSessions, data);
        } catch {}
      });

      es.onerror = () => {
        if (replayEnded) {
          try { es.close(); } catch {}
          if (esRef.current === es) esRef.current = null;
          return;
        }
        // Browser EventSource auto-reconnects in some failure modes but
        // not all (e.g., 5xx, redeploys). Force a backoff reconnect to
        // recover without a manual page refresh. A saved replay that broke
        // off before its `replay_done` is read again the same way. The next
        // connection will replay the held frames. Until the feed has been
        // read, the tabs keep waiting for a confirmed run or empty feed.
        hold.drop();
        setState(prev => ({ ...prev, status: 'error' }));
        try { es.close(); } catch {}
        esRef.current = null;
        if (cancelled) return;
        // Where the stream that carries the token cannot be opened at all,
        // the page goes on by its cookie, as it does with no token.
        if (tabRun && !connected) {
          tokenStreamFailures += 1;
          if (tokenStreamFailures >= TOKEN_STREAM_TRIES) loseTabRun(tabRun.runKey);
        }
        attempt += 1;
        const delay = Math.min(10_000, 500 * Math.pow(2, attempt - 1));
        reconnectTimer = setTimeout(() => { void open(); }, delay);
      };
    };

    void open();

    // A launch answered for another visitor than the stream's (two first-time
    // tabs, each given an id by its own load, the browser keeping the
    // second), while the stream is on the run this tab started before it, or
    // while it waits for a run that is over: reopen the stream, which then
    // carries the cookie the browser holds now. The page keeps its events, as
    // on any reconnect.
    const reopen = (withToken = false) => {
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      esRef.current?.close();
      esRef.current = null;
      hold.drop();
      void open(withToken);
    };
    reconnectRef.current = () => {
      // A saved run asked for anew is on its way, however often it broke off before.
      if (replaySessionId) {
        attempt = 0;
        onItsWay();
      }
      reopen();
    };
    followTabRunRef.current = replaySessionId ? null : () => reopen(true);
    const unsubscribeLaunched = replaySessionId ? () => {} : subscribeLaunched(window, launch => {
      // A Digital Twin's launch is answered once its run is over. Where its
      // opening has not come by then, the stream that waits for it may have
      // missed it: nothing is left to wait for.
      const missed = launch.runKey === waitingRunKeyRef.current;
      if (missed) waitingRunKeyRef.current = null;
      if (cancelled || streamVisitorIdRef.current === null) return;
      const follows = streamRunKeyRef.current !== null
        ? launch.runKey === streamRunKeyRef.current && !missed
        : launch.visitorId === streamVisitorIdRef.current;
      if (follows) return;
      streamVisitorIdRef.current = null;
      reopen();
    });

    return () => {
      cancelled = true;
      forgetRunScenario();
      forgetFeedArrivals();
      hold.drop();
      if (feedHoldRef.current === hold) feedHoldRef.current = null;
      unsubscribeLaunched();
      reconnectRef.current = null;
      followTabRunRef.current = null;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      const es = esRef.current;
      if (es) { try { es.close(); } catch {} }
      esRef.current = null;
    };
    // Re-subscribe whenever the source URL changes (live <-> replay,
    // or one replay session to another). Without these deps the hook
    // would silently keep the original /events EventSource open even
    // when the caller passed a replay id.
  }, [replaySessionId, replaySpeed]);

  // The page's own run in another scenario than the page's stays out of the
  // views that read the page's run (their nouns and metrics are the page's
  // scenario's) and out of its history. The Digital Twin views read `ownRun`.
  // A provider error stays: it is about the account, not the scenario.
  const ownRunElsewhere = state.ownRunScenarioId !== null && state.ownRunScenarioId !== scenarioId;
  const ownRun: OwnRun | null = state.heldOwnRun
    ?? (ownRunElsewhere ? {
      events: state.events, isComplete: state.isComplete, validationFallbacks: state.validationFallbacks, runFacts: state.runFacts,
      results: state.results, errors: state.errors,
    } : null);
  // The render that follows the page's leaving a saved replay, or its asking
  // for one, comes before the connection effect drops the run it held. That
  // render shows what the effect will leave, so no view takes the replay's run
  // for a new one (the playhead would write its turn back into the address),
  // and none says there is no run where a saved one was just asked for.
  const leavingReplay = !replaySessionId && typeof connectedSourceRef.current === 'string' && !shownFromFileRef.current;
  const openingReplay = Boolean(replaySessionId) && connectedSourceRef.current !== replaySessionId;
  const shown = leavingReplay || openingReplay
    ? { ...state, ...NO_RUN, status: 'connecting' as const, runKey: null, replayDone: false, feedRead: leavingReplay && leftWithNoRun(), loadedRuns: state.loadedRuns + 1 }
    : ownRunElsewhere ? { ...state, ...NO_RUN, providerError: state.providerError } : state;
  return { ...shown, ownRun, reset, emptyPage, dropRun, stopRun, loadEvents, followRun, leaveOwnRun, reconnect };
}
