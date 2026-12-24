const SCENARIO_UPDATED_EVENT = 'paracosm:scenario-updated';

export function emitScenarioUpdated(target: EventTarget): void {
  target.dispatchEvent(new Event(SCENARIO_UPDATED_EVENT));
}

export function subscribeScenarioUpdates(target: EventTarget, callback: () => void): () => void {
  const handler = () => callback();
  target.addEventListener(SCENARIO_UPDATED_EVENT, handler);
  return () => target.removeEventListener(SCENARIO_UPDATED_EVENT, handler);
}

const LAUNCHED_EVENT = 'paracosm:launched';

/** The run a launch opened, as the server's answer names it: its visitor and its key. */
export interface LaunchedRun {
  visitorId: string;
  runKey?: string;
}

/**
 * Tells the page's event stream which run a launch opened, and for which
 * visitor (`/setup` and simulate-intervention answer both). Two tabs opened
 * at once are each given a visitor id by their own load of the dashboard and
 * the browser keeps the second, so the first tab's stream can belong to an
 * id its launches no longer carry, or be on the run the tab started before;
 * the stream reopens then. An answer whose visitor is anything but a
 * non-empty string is ignored.
 */
export function emitLaunched(target: EventTarget, { visitorId, runKey }: { visitorId?: unknown; runKey?: unknown }): void {
  if (typeof visitorId !== 'string' || visitorId.length === 0) return;
  const launch: LaunchedRun = { visitorId, ...(typeof runKey === 'string' ? { runKey } : {}) };
  target.dispatchEvent(new CustomEvent(LAUNCHED_EVENT, { detail: launch }));
}

/**
 * Calls `callback` with the run of each launch {@link emitLaunched} reports
 * on `target` (the page's `window`); a launch event that names no string
 * visitor id is skipped. Returns the function that removes the listener,
 * which the page's event stream calls when it closes.
 */
export function subscribeLaunched(target: EventTarget, callback: (launch: LaunchedRun) => void): () => void {
  const handler = (event: Event) => {
    const launch = (event as CustomEvent<LaunchedRun>).detail;
    if (typeof launch?.visitorId === 'string') callback(launch);
  };
  target.addEventListener(LAUNCHED_EVENT, handler);
  return () => target.removeEventListener(LAUNCHED_EVENT, handler);
}

const SCENARIO_SWITCHED_KEY = 'paracosm:scenarioSwitched';

type FlagStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The tab's sessionStorage, read inside the callers' try: the read throws where storage is blocked. */
const tabStorage = (): FlagStorage => window.sessionStorage;

const RUN_HANDOFF_KEY = 'paracosm:runLaunchHandoff';

export interface RunLaunchHandoff {
  runKey: string;
  usedVisitorKey: boolean;
}

/** Passes the accepted run's ID and payer flag to the next document in this tab. */
export function markRunLaunchHandoff(runKey: unknown, usedVisitorKey = false): void {
  if (typeof runKey !== 'string' || runKey.length === 0) return;
  try {
    tabStorage().setItem(RUN_HANDOFF_KEY, JSON.stringify({ runKey, usedVisitorKey }));
  } catch { /* storage unavailable */ }
}

function parseRunLaunchHandoff(stored: string | null): RunLaunchHandoff | null {
  if (!stored) return null;
  if (!stored.startsWith('{')) return { runKey: stored, usedVisitorKey: false };
  try {
    const parsed = JSON.parse(stored) as Partial<RunLaunchHandoff>;
    if (typeof parsed?.runKey === 'string' && parsed.runKey) {
      return { runKey: parsed.runKey, usedVisitorKey: parsed.usedVisitorKey === true };
    }
  } catch { /* malformed entry */ }
  return null;
}

/** Reads the handoff during render. The mounted page clears it after commit. */
export function readRunLaunchHandoff(): RunLaunchHandoff | null {
  try { return parseRunLaunchHandoff(tabStorage().getItem(RUN_HANDOFF_KEY)); } catch { return null; }
}

/** Consumes the handoff once the receiving page has kept it in state. */
export function clearRunLaunchHandoff(runKey: string): void {
  try {
    const storage = tabStorage();
    if (parseRunLaunchHandoff(storage.getItem(RUN_HANDOFF_KEY))?.runKey === runKey) {
      storage.removeItem(RUN_HANDOFF_KEY);
    }
  } catch { /* storage unavailable */ }
}

/**
 * Marks this tab as having just switched its scenario, right before the
 * reload that brings the new one up. The server still holds the visitor's
 * last run, in the scenario it ran in, since a switch is a pick and clears
 * no run; the page that loads next skips that run instead of drawing it
 * under the new scenario's nouns.
 */
export function markScenarioSwitched(storage: () => FlagStorage = tabStorage): void {
  try {
    storage().setItem(SCENARIO_SWITCHED_KEY, '1');
  } catch {
    // Private mode or a full quota: the reload shows the buffered run.
  }
}

// The answer for this page load, so every reader in it agrees: React's
// development StrictMode renders a component twice and keeps the second.
let switchedBeforeThisLoad: boolean | null = null;

/**
 * Whether this page load follows a switch in this tab. The first call
 * reads and clears the mark that markScenarioSwitched left, so the next
 * load does not inherit it; later calls in the same load answer the same.
 */
export function consumeScenarioSwitched(storage: () => FlagStorage = tabStorage): boolean {
  if (switchedBeforeThisLoad !== null) return switchedBeforeThisLoad;
  let switched = false;
  try {
    const flags = storage();
    switched = flags.getItem(SCENARIO_SWITCHED_KEY) === '1';
    if (switched) flags.removeItem(SCENARIO_SWITCHED_KEY);
  } catch {
    switched = false;
  }
  switchedBeforeThisLoad = switched;
  return switched;
}
