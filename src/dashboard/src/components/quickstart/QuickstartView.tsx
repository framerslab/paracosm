/**
 * QuickstartView: orchestrates Input -> Progress -> Results.
 * Reads sse state via props + useBranchesContext for parent promotion.
 *
 * @module paracosm/dashboard/quickstart/QuickstartView
 */
import { useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { InterventionDemoCardProps } from '../digital-twin/InterventionDemoCard';
import { lazyTab } from '../layout/lazyTab';
import { CompareModal } from '../compare/CompareModal.js';
import { ReplayLastRunCTA } from './ReplayLastRunCTA';
import { RunFirstScreen } from './first-screen/RunFirstScreen';
import { RUN_SECTION_NAMES, RunSectionTabs, runPanelId, runTabId, type RunSectionLine } from './RunSectionTabs';
import { readDraftObject } from './builder-draft';
import { noRunImpressions, type RunEntry, type RunImpressions } from './first-screen/StartBand';
import { presetLeadersForLaunch, type LoadedRunOptions, type TwinLaunch } from './first-screen/effectiveLaunch';
import { QuickstartProgress, type Stage, type ActorProgress } from './QuickstartProgress';
import { QuickstartResults } from './QuickstartResults';
import type { ActorConfig, ScenarioPackage } from '../../../../engine/types.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { normalizeCredential } from '../../../../engine/provider/credentials.js';
import type { SimEvent } from '../../hooks/useSSE';
import { useScenarioContext } from '../../App';
import { keepActiveRunActors, readTabKeyOverrides, readLastLaunchConfig, writeActiveRunActors } from '../../hooks/useLastLaunchConfig';
import { useToast } from '../shared/Toast';
import { resolveSetupRedirectHref, type RunSection } from '../../tab-routing';
import { markRunLaunchHandoff } from '../../scenario-sync';
import { compileScenarioWithPolling } from './compile-poll';
import { sessionProviderKeys, visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { atLimitAfter, atLimitReset } from './first-screen/words';
import styles from './QuickstartView.module.scss';

/**
 * The twin's card, loaded the first time the Digital twin tab opens: a file
 * that did not load says so on that tab with Try again, and Simulation works.
 */
const TwinCard = lazyTab<InterventionDemoCardProps, 'InterventionDemoCard'>(
  () => import('../digital-twin/InterventionDemoCard'),
  'InterventionDemoCard',
);

/** The Digital twin tab's heading and lead. */
const TWIN_HEADING = 'Digital twin';
const TWIN_LEAD = 'Test one change on one person or organisation and read how they respond, turn by turn.';

/** Shape returned by /api/quickstart/ground-scenario, surfaced to the
 *  Quickstart progress panel so the Research stage card can render
 *  real citation events instead of the legacy "folded into compile"
 *  placeholder. */
export type GroundingSummary =
  | { skipped: true; reason: string }
  | {
      citations: Array<{
        query: string;
        sources: Array<{ title: string; link: string; domain: string; provider?: string }>;
      }>;
      totalSources: number;
      durationMs: number;
      providersUsed?: string[];
      providersFailed?: Array<{ provider: string; reason: string }>;
    };

interface SseResultItem {
  leader: string;
  summary: Record<string, unknown>;
  fingerprint: Record<string, string> | null;
  artifact?: RunArtifact;
  actorIndex?: number;
}

export interface QuickstartViewProps {
  entry: RunEntry | null;
  /** The Run tab's section the page shows, and the choice of another: the tab row's. */
  section?: RunSection;
  onSection?: (section: RunSection) => void;
  sse: {
    events: SimEvent[];
    results: SseResultItem[];
    verdict?: Record<string, unknown> | null;
    isComplete: boolean;
    isAborted: boolean;
    errors: string[];
    /** Clears the page's run and posts /clear; each launch awaits it, so the /clear lands before the run opens. */
    reset: () => void | Promise<void>;
  };
  sessionId?: string;
  /** Leaves the Digital Twin views at launch so a late twin result cannot
   *  navigate away while Quickstart prepares the run. */
  onRunStarted?: () => void;
  /** True while the SIM tab shows a Digital Twin's progress or result.
   *  The first screen's Start then leaves those views, and the page's
   *  events, as they are until the server takes the run it asks for: a run
   *  the server refuses replaces nothing. */
  showsDigitalTwin?: boolean;
  /** Forwarded to the InterventionDemoCard. When the digital-twin run
   *  completes, App.tsx receives the artifact, parks it in
   *  interventionArtifact state, and switches to the SIM tab so
   *  DigitalTwinPanel renders. The run's key comes with it, so App.tsx
   *  drops the answer of a run the page has left since, and so does the
   *  run key the answer names, which the run's spend is shown under. */
  onInterventionResult?: (artifact: RunArtifact, runKey: string, acknowledged: string | null) => void;
  /** Forwarded to the InterventionDemoCard: the run's launch, with who pays
   *  read from the keys its request posts. */
  onInterventionLaunch?: (launch: TwinLaunch) => void;
  /** False once the twin launched last is open on the server (its stream
   *  names the run): from then the Run tab's row is free while the twin's
   *  request is still out. A page that has left the twin's views keeps the
   *  row locked until the run opens or the request settles. Unset, the row
   *  stays locked until that request settles. */
  twinOpening?: boolean;
  /** Told true from Start's press on Simulation until its run opens or is
   *  refused. A Start pressed while a twin shows keeps the twin's views until
   *  then: App holds a twin's answer or failure that comes meanwhile where it
   *  is, so the page stays where Start answers. */
  onSimulationStarting?: (starting: boolean) => void;
  /** Fired the instant the user clicks Run inside InterventionDemoCard,
   *  before the fetch lands. App.tsx uses it to switch to SIM
   *  immediately so live SSE events from the run render in
   *  DigitalTwinProgress while the synchronous fetch is still in
   *  flight. Carries the prefilled subject + intervention. */
  onInterventionStart?: (payload: {
    runKey: string;
    subject: { id: string; name: string; profile?: Record<string, unknown> };
    intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string } };
  }) => void | Promise<void>;
  /** Returns the visitor to the Run tab after a digital-twin failure.
   *  Returns false if the visitor has already left that run. */
  onInterventionError?: (message: string, runKey: string) => boolean | void;
}

type Phase =
  | { kind: 'input' }
  | { kind: 'progress'; stage: Stage; scenario?: ScenarioPackage; actors?: ActorConfig[] }
  | { kind: 'results'; scenario: ScenarioPackage; actors: ActorConfig[]; artifacts: RunArtifact[] };

function handOffLaunch(redirect: string, runKey: unknown, body: Record<string, unknown>): void {
  // The receiving page uses the pending flag for the launch spinner and
  // the run key to show that run's verdict and notices when it finishes.
  try { window.localStorage.setItem('paracosm:launchPending', '1'); } catch { /* private mode */ }
  markRunLaunchHandoff(runKey, Boolean(normalizeCredential(body.apiKey) || normalizeCredential(body.anthropicKey)));
  window.location.href = resolveSetupRedirectHref(window.location.href, redirect);
}

/**
 * Map a raw launch-error message (from /setup or /api/quickstart/*)
 * into actionable user-facing copy. Mirrors handleSeedReady's existing
 * mapping so the loaded-scenario CTA path produces the same friendly
 * messages instead of dumping raw stack traces / rate-limit JSON into
 * the error banner.
 */
function mapLaunchErrorToMessage(raw: string): string {
  if (/Failed to fetch|NetworkError|ERR_CONNECTION|ERR_NETWORK/i.test(raw)) {
    return "Couldn't reach the server. Check your connection and try again.";
  }
  if (/HTTP 502|HTTP 503|HTTP 504/.test(raw)) {
    return 'Server is temporarily unavailable (502/503/504). Try again in a moment.';
  }
  if (/HTTP 429|rate.?limit/i.test(raw)) {
    return `${atLimitReset()} ${atLimitAfter(false)}`;
  }
  if (/HTTP 401|HTTP 403|unauthor|key_refused/i.test(raw)) {
    return 'Auth error talking to the LLM provider. Check your API key in Settings.';
  }
  if (/Two actors required|at least 2 actors/i.test(raw)) {
    return 'This scenario needs at least 2 actors. Bump the slider before launching.';
  }
  // Last-resort guard: never let a raw V8 TypeError or generic
  // reference error bleed into the user-facing banner. Internal-shape
  // failures ('Cannot read properties of null', 'undefined is not a
  // function', etc.) are developer-facing — a user seeing them can't
  // act on the message. Translate to actionable copy and keep the
  // raw text in the console for debugging.
  if (/TypeError|ReferenceError|Cannot read propert|is not a function|is not iterable/i.test(raw)) {
    if (typeof console !== 'undefined') console.error('[quickstart] launch error:', raw);
    return 'Something went wrong starting the run. Refresh the page and try again — if it keeps happening, drop a note in the GitHub issues with what you clicked just before.';
  }
  return raw;
}

export function QuickstartView({ entry, section = 'simulation', onSection, sse, sessionId, onRunStarted, showsDigitalTwin = false, onInterventionResult, onInterventionLaunch, onInterventionStart, onInterventionError, twinOpening, onSimulationStarting }: QuickstartViewProps) {
  const scenario = useScenarioContext();
  const { toast } = useToast();
  const [phase, setPhase] = useState<Phase>({ kind: 'input' });
  // The first screen's views counted for this entry to Run. Kept here, past the
  // screen itself: the screen a failed compile brings back counts none again,
  // and leaving Run starts the count over, whatever the screen shows then.
  const impressions = useRef<RunImpressions>(noRunImpressions());
  useLayoutEffect(() => {
    if (entry === null) impressions.current = noRunImpressions();
  }, [entry]);
  // The tab row's parts: whether a launch is pending on either tab, which tab
  // holds a draft, the Simulation tab's run line, and whether the twin's tab
  // has opened, so its card loads the first time it is asked for.
  const [startPending, setStartPending] = useState(false);
  useEffect(() => { onSimulationStarting?.(startPending); }, [startPending, onSimulationStarting]);
  const [twinPending, setTwinPending] = useState(false);
  const [simulationDraft, setSimulationDraft] = useState(false);
  // The twin's card loads when its tab first opens, so until then the row reads
  // the draft this tab keeps for it: the card stores one only while its fields are filled in.
  const [twinDraft, setTwinDraft] = useState(() => readDraftObject('twin') !== null);
  const [simulationLine, setSimulationLine] = useState<RunSectionLine | null>(null);
  const [twinOpened, setTwinOpened] = useState(section === 'twin');
  useEffect(() => {
    if (section === 'twin') setTwinOpened(true);
  }, [section]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  // Bundle id for the just-finished run; surfaced as a "Compare all N
  // actors" CTA on the results phase. Discovered by fetching the first
  // artifact's RunRecord (the RunRecord carries bundleId from /setup).
  const [bundleId, setBundleId] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  // Citations from the ground-scenario pass, set after compile + before
  // generate-actors. Forwarded into QuickstartProgress so the Research
  // stage card can render real citation events.
  const [groundingSummary, setGroundingSummary] = useState<GroundingSummary | null>(null);

  /**
   * One-click run path: when the user clicks LoadedScenarioCTA, run
   * the loaded scenario directly. With presets ≥ requested actorCount,
   * skip compile + actor-generation and post straight to /setup. With
   * fewer presets (or none), route through generate-actors first, then
   * /setup. The CTA stays visible in both cases; only the wait time
   * differs (~0s vs ~30s).
   *
   * The first screen's Start passes `opts`: the body it worked out, and
   * callbacks. With them the first screen stays in view until the page
   * moves to the run: no progress panel, no toast and no banner. Each stage
   * (writing the leaders, starting) and each failed request (its status and
   * parsed answer, or no answer at all) goes to the callbacks, and the first
   * screen says it in its own words. Without `opts` nothing here changes.
   *
   * Start on a page that shows a Digital Twin keeps the twin until the
   * server takes the run: the twin's views stay, and the page's events are
   * not reset, so a run the server refuses replaces nothing. The run the
   * server takes replaces the visitor's run there, and the page load that
   * opens it leaves the twin.
   */
  const handleLoadedScenarioRun = useCallback(async (actorCount: number, opts?: LoadedRunOptions) => {
    setErrorBanner(null);
    // Inherit the user's Settings-tab choices (API keys, provider,
    // model picks, economics profile) so the CTA respects what the
    // user configured and bypasses the hosted-demo rate limit when
    // their own keys are available. Mirrors how RerunPanel composes
    // the next-run body — the same /setup endpoint reads the same
    // field names (apiKey, anthropicKey, provider, models, economics).
    const readSettings = () => {
      const overrides = typeof window !== 'undefined' ? readTabKeyOverrides() : {};
      const lastLaunch = typeof window !== 'undefined' ? readLastLaunchConfig(window.localStorage) : null;
      // The provider keys as the server reads them: also sent to actor
      // generation, so the leaders are written on the visitor's key too.
      const keys = sessionProviderKeys(overrides);
      const spread: Record<string, unknown> = { ...keys };
      if (overrides.serper) spread.serperKey = overrides.serper;
      if (overrides.firecrawl) spread.firecrawlKey = overrides.firecrawl;
      if (overrides.tavily) spread.tavilyKey = overrides.tavily;
      if (overrides.cohere) spread.cohereKey = overrides.cohere;
      if (lastLaunch?.provider) spread.provider = lastLaunch.provider;
      if (lastLaunch?.models && typeof lastLaunch.models === 'object') {
        spread.models = lastLaunch.models;
      }
      if (lastLaunch?.economics && typeof lastLaunch.economics === 'object') {
        spread.economics = lastLaunch.economics;
      }
      return { providerKeys: keys, settingsSpread: spread };
    };
    const refuseTransport = (error: string) => {
      if (opts) opts.onFailure?.({ visitorKeyTransport: true });
      else setErrorBanner(error);
    };

    // Asked before anything is reset, so a refused Start leaves the page's run as it was.
    const transportError = visitorKeyTransportError({ ...opts?.body, ...readSettings().settingsSpread });
    if (transportError) {
      refuseTransport(transportError);
      return;
    }

    const keepsTwin = Boolean(opts) && showsDigitalTwin;
    if (!keepsTwin) {
      onRunStarted?.();
      // Reset the local SSE buffer up front so the Progress panel never
      // shows leftover events from a prior run while this one ramps up.
      // The later sse.reset() right before the /setup fetch is kept as
      // belt-and-suspenders for the brief window when actor-generation
      // is still in flight. Each reset is awaited: an unawaited /clear can
      // land after the /setup that follows and stop the new run.
      await sse.reset();
    }
    // Read again after the awaited reset: a key forgotten while /clear was
    // out is not sent.
    const { providerKeys, settingsSpread } = readSettings();
    const lateTransportError = visitorKeyTransportError({ ...opts?.body, ...settingsSpread });
    if (lateTransportError) {
      refuseTransport(lateTransportError);
      return;
    }

    const presetActors = presetLeadersForLaunch(scenario, actorCount);
    const presetCount = presetActors.length;

    // Fast path: scenario has enough presets to fill the requested
    // actor count. Skip compile + actor generation; post directly to
    // /setup with the preset's leader configs.
    if (presetCount >= actorCount) {
      if (!opts) setPhase({ kind: 'progress', stage: 'running' });
      const actors = presetActors;
      if (!keepsTwin) await sse.reset();
      // Persist the actors we're about to launch so the SIM header
      // carries names through the SSE connect-and-replay window. Compiled
      // scenarios ship no preset leaders, so without this fallback the
      // ActorBar renders the alphabetic placeholder until the status
      // event with `phase: 'parallel'` lands and useGameState pairs the
      // names against state.actorIds. A launch the server refuses puts
      // back the leaders stored before it.
      let restoreActors: () => void = () => undefined;
      if (typeof window !== 'undefined') {
        restoreActors = keepActiveRunActors(window.localStorage);
        writeActiveRunActors(window.localStorage, actors, scenario.id);
      }
      opts?.onStage?.('starting');
      try {
        const setupBody = opts?.body ? { ...opts.body, actors } : {
          ...settingsSpread,
          actors,
          turns: scenario.setup.defaultTurns,
          seed: scenario.setup.defaultSeed ?? 42,
          captureSnapshots: true,
          quickstart: { scenarioId: scenario.id },
        };
        const setupRes = await fetch('/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(setupBody),
        });
        if (!setupRes.ok) {
          const body = await setupRes.json().catch(() => ({} as { error?: string }));
          if (opts) {
            restoreActors();
            opts.onFailure?.({ status: setupRes.status, body: body as Record<string, unknown> });
            return;
          }
          throw new Error(body.error ?? `Setup failed: HTTP ${setupRes.status}`);
        }
        // /setup returns { redirect: '/sim', ... } so the dashboard
        // can navigate to the running simulation. Routing through
        // resolveSetupRedirectHref forces ?tab=sim onto the URL — a
        // bare /sim lands on the QUICKSTART tab (the URL parser's
        // default), which is exactly where the user just came from,
        // making the click look silently broken.
        const setupData = (await setupRes.json().catch(() => ({}))) as { redirect?: string; runKey?: string };
        if (setupData.redirect) {
          opts?.onAccepted?.();
          handOffLaunch(setupData.redirect, setupData.runKey, setupBody);
          return;
        }
        // An answer that opens no run is a run that did not start.
        restoreActors();
        opts?.onFailure?.({ status: setupRes.status, body: setupData as Record<string, unknown> });
      } catch (err) {
        restoreActors();
        if (opts) {
          opts.onFailure?.({ networkError: true });
          return;
        }
        setPhase({ kind: 'input' });
        const raw = (err as Error)?.message ?? String(err);
        const friendly = mapLaunchErrorToMessage(raw);
        setErrorBanner(friendly);
        // Toast on top of the banner so the user actually notices the
        // failure — banner alone is easy to miss when scrolled past.
        toast('error', 'Launch failed', friendly, 8000);
      }
      return;
    }

    // Fallback: scenario has fewer presets than requested. Use the
    // existing /api/quickstart/generate-actors endpoint with the
    // loaded scenario's id, then /setup.
    if (!opts) setPhase({ kind: 'progress', stage: 'actors' });
    opts?.onStage?.('writing', actorCount);
    // Set once the leaders are stored: a launch the server refuses puts back those stored before it.
    let restoreActors: () => void = () => undefined;
    try {
      const actorsRes = await fetch('/api/quickstart/generate-actors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: scenario.id, count: actorCount, ...providerKeys }),
      });
      if (!actorsRes.ok) {
        const body = await actorsRes.json().catch(() => ({} as { error?: string }));
        if (opts) {
          opts.onFailure?.({ status: actorsRes.status, body: body as Record<string, unknown>, request: 'leaders' });
          return;
        }
        throw new Error(body.error ?? `Actor generation failed: HTTP ${actorsRes.status}`);
      }
      const actorsData = (await actorsRes.json().catch(() => null)) as { actors?: ActorConfig[] } | null;
      const actors = actorsData?.actors;
      if (!actors || actors.length === 0) {
        if (opts) {
          opts.onFailure?.({ status: actorsRes.status, request: 'leaders' });
          return;
        }
        throw new Error('Actor generation returned no actors');
      }
      if (!opts) setPhase({ kind: 'progress', stage: 'running' });

      if (!keepsTwin) await sse.reset();
      if (typeof window !== 'undefined') {
        restoreActors = keepActiveRunActors(window.localStorage);
        writeActiveRunActors(window.localStorage, actors, scenario.id);
      }
      opts?.onStage?.('starting');
      const setupBody = opts?.body ? { ...opts.body, actors } : {
        ...settingsSpread,
        actors,
        turns: scenario.setup.defaultTurns,
        seed: scenario.setup.defaultSeed ?? 42,
        captureSnapshots: true,
        quickstart: { scenarioId: scenario.id },
      };
      const setupRes = await fetch('/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(setupBody),
      });
      if (!setupRes.ok) {
        const body = await setupRes.json().catch(() => ({} as { error?: string }));
        if (opts) {
          restoreActors();
          opts.onFailure?.({ status: setupRes.status, body: body as Record<string, unknown> });
          return;
        }
        throw new Error(body.error ?? `Setup failed: HTTP ${setupRes.status}`);
      }
      const setupData = (await setupRes.json().catch(() => ({}))) as { redirect?: string; runKey?: string };
      if (setupData.redirect) {
        opts?.onAccepted?.();
        handOffLaunch(setupData.redirect, setupData.runKey, setupBody);
        return;
      }
      restoreActors();
      opts?.onFailure?.({ status: setupRes.status, body: setupData as Record<string, unknown> });
    } catch (err) {
      restoreActors();
      if (opts) {
        opts.onFailure?.({ networkError: true });
        return;
      }
      setPhase({ kind: 'input' });
      const raw = (err as Error)?.message ?? String(err);
      const friendly = mapLaunchErrorToMessage(raw);
      setErrorBanner(friendly);
      toast('error', 'Launch failed', friendly, 8000);
    }
  }, [scenario, sse, onRunStarted, showsDigitalTwin, toast]);

  const handleSeedReady = useCallback(async (payload: { seedText: string; sourceUrl?: string; domainHint?: string; actorCount?: number }) => {
    setErrorBanner(null);
    const transportError = visitorKeyTransportError(sessionProviderKeys(readTabKeyOverrides()));
    if (transportError) return transportError;
    onRunStarted?.();
    // Clear local SSE buffer immediately. Without this, the
    // QuickstartProgress panel's "Run N simulations" stage card renders
    // any events still resident from a prior run while the new compile
    // is in flight — the user reported seeing 192 stale events labeled
    // with the prior run's actors before this fix. Awaited, as every reset
    // before a launch is.
    await sse.reset();
    // All three model calls in this flow use the same Settings keys, read
    // after the awaited reset: a key forgotten while /clear was out is not sent.
    const providerKeys = sessionProviderKeys(readTabKeyOverrides());
    const lateTransportError = visitorKeyTransportError(providerKeys);
    if (lateTransportError) return lateTransportError;
    setPhase({ kind: 'progress', stage: 'compile' });
    try {
      // compileScenarioWithPolling encapsulates the async-job dance:
      // POST /compile-from-seed returns 202 + jobId, then we poll
      // /compile-from-seed/status every 2s. Cloudflare's 100s edge
      // timeout never fires because each individual response is
      // sub-second. The 5-min timeout in the helper covers the
      // worst-case slow compile; beyond that the server keeps the
      // resolved scenario in its 10-min TTL cache for a clean retry.
      // The visitor's own provider keys from Settings go to every step that
      // calls a model (the draft and its compile, the actors, the run), so
      // each runs on the visitor's key when they saved one.
      const requestedCount = Math.max(2, Math.min(300, payload.actorCount ?? 2));
      const { scenario, scenarioId } = await compileScenarioWithPolling({ ...payload, actorCount: requestedCount, ...providerKeys });
      setPhase({ kind: 'progress', stage: 'research', scenario });
      // Real grounding pass: hits Serper for 3 derived queries, attaches
      // citations to the scenario's metadata server-side. Returns
      // { skipped: true } when SERPER_API_KEY is missing on the server,
      // in which case we just continue — the run isn't blocked by
      // missing grounding, only impoverished.
      try {
        const groundRes = await fetch('/api/quickstart/ground-scenario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenarioId }),
        });
        if (groundRes.ok) {
          const groundBody = await groundRes.json() as GroundingSummary;
          setGroundingSummary(groundBody);
        }
      } catch {
        // Network/parse error — surface nothing, still let the run continue.
        setGroundingSummary({ skipped: true, reason: 'request failed' });
      }
      setPhase({ kind: 'progress', stage: 'actors', scenario });

      const actorsRes = await fetch('/api/quickstart/generate-actors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId, count: requestedCount, ...providerKeys }),
      });
      if (!actorsRes.ok) {
        const body = await actorsRes.json().catch(() => ({} as { error?: string }));
        throw new Error(body.error ?? `Actor generation failed: HTTP ${actorsRes.status}`);
      }
      const actorsBody = await actorsRes.json().catch(() => null) as { actors?: ActorConfig[] } | null;
      const actors = actorsBody?.actors;
      if (!actors || actors.length === 0) {
        throw new Error('Actor generation returned no actors');
      }
      setPhase({ kind: 'progress', stage: 'running', scenario, actors });

      await sse.reset();
      if (typeof window !== 'undefined') {
        writeActiveRunActors(window.localStorage, actors, scenarioId);
      }
      const setupBody = {
        ...providerKeys,
        actors,
        turns: scenario.setup.defaultTurns,
        seed: scenario.setup.defaultSeed ?? 42,
        captureSnapshots: true,
        quickstart: { scenarioId },
      };
      const setupRes = await fetch('/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(setupBody),
      });
      if (!setupRes.ok) {
        const body = await setupRes.json().catch(() => ({} as { error?: string }));
        throw new Error(body.error ?? `Setup failed: HTTP ${setupRes.status}`);
      }
      // Mirror the loaded-scenario CTA path: /setup returns
      // { redirect: '/sim', ... } so the dashboard can navigate to the
      // running simulation. Without this, handleSeedReady left the user
      // on Quickstart staring at the Progress panel until SSE results
      // landed; the loaded-scenario CTA already navigates so the two
      // entry points must behave the same way.
      const setupData = (await setupRes.json().catch(() => ({}))) as { redirect?: string; runKey?: string };
      if (setupData.redirect) {
        handOffLaunch(setupData.redirect, setupData.runKey, setupBody);
        return;
      }
    } catch (err) {
      setPhase({ kind: 'input' });
      const raw = (err as Error)?.message ?? String(err);
      const friendly = mapLaunchErrorToMessage(raw);
      setErrorBanner(friendly);
      toast('error', 'Quickstart failed', friendly, 8000);
    }
  }, [sse, onRunStarted, toast]);

  // A pasted scenario's launch is pending from its press until it opens or
  // fails: its first request goes out before the progress shows, and the tab
  // row stays locked through it.
  const [pastePending, setPastePending] = useState(false);
  const handlePastedSeed = useCallback(async (payload: Parameters<typeof handleSeedReady>[0]) => {
    setPastePending(true);
    try {
      return await handleSeedReady(payload);
    } finally {
      setPastePending(false);
    }
  }, [handleSeedReady]);

  // Transition to results when all expected artifacts arrive.
  useEffect(() => {
    if (phase.kind !== 'progress' || phase.stage !== 'running') return;
    if (!phase.scenario || !phase.actors) return;
    const artifacts = sse.results
      .map(r => r.artifact)
      .filter((a): a is RunArtifact => !!a);
    if (artifacts.length >= phase.actors.length) {
      setPhase({
        kind: 'results',
        scenario: phase.scenario,
        actors: phase.actors,
        artifacts: artifacts.slice(0, phase.actors.length),
      });
    }
  }, [sse.results, phase]);

  // After results arrive, look up the bundleId for the first artifact
  // so the "Compare all N actors" CTA can open the CompareModal scoped
  // to this Quickstart submission. The first runId is enough — every
  // artifact in this submission shares the same bundleId.
  useEffect(() => {
    if (phase.kind !== 'results') return;
    if (bundleId !== null) return;
    const firstRunId = phase.artifacts[0]?.metadata?.runId;
    if (!firstRunId) return;
    let cancelled = false;
    fetch(`/api/v1/runs/${encodeURIComponent(firstRunId)}`)
      .then(async (res) => {
        if (!res.ok) return null;
        return res.json() as Promise<{ record?: { bundleId?: string } }>;
      })
      .then((body) => {
        if (cancelled) return;
        const id = body?.record?.bundleId;
        if (id) setBundleId(id);
      })
      .catch(() => { /* CTA stays hidden if lookup fails; UX degrades gracefully */ });
    return () => { cancelled = true; };
  }, [phase, bundleId]);

  // Derive per-actor progress from SSE events for the running phase.
  const actorProgress: ActorProgress[] | undefined =
    phase.kind === 'progress' && phase.stage === 'running' && phase.actors
      ? phase.actors.map((a, i) => {
          const lastTurn = sse.events
            .filter(e => e.type === 'turn_done' || e.type === 'turn_start')
            .reduce((max, e) => {
              const t = (e.data as { turn?: number } | null | undefined)?.turn ?? 0;
              return t > max ? t : max;
            }, 0);
          const result = sse.results.find(r => r.actorIndex === i);
          const errored = sse.errors.length > 0 && !result;
          const status: ActorProgress['status'] = errored
            ? 'error'
            : sse.isAborted
              ? 'aborted'
              : result
                ? 'complete'
                : 'running';
          return {
            name: a.name,
            archetype: a.archetype,
            currentTurn: result ? (phase.scenario?.setup.defaultTurns ?? lastTurn) : lastTurn,
            maxTurns: phase.scenario?.setup.defaultTurns ?? 6,
            status,
          };
        })
      : undefined;

  // A twin's launch holds the row from its press until the server opens its
  // run: a run started from either tab before then would be replaced by it.
  const locked = startPending || (twinPending && twinOpening !== false) || pastePending || phase.kind === 'progress';
  const twinLine: RunSectionLine = { short: RUN_SECTION_NAMES.twin, whole: RUN_SECTION_NAMES.twin };

  return (
    <div className={styles.view}>
      <RunSectionTabs
        section={section}
        onSection={(next) => onSection?.(next)}
        locked={locked}
        drafts={{ simulation: simulationDraft, twin: twinDraft }}
        line={section === 'twin' ? twinLine : simulationLine}
      />
      <div
        role="tabpanel"
        id={runPanelId('simulation')}
        aria-labelledby={runTabId('simulation')}
        hidden={section !== 'simulation'}
        className={styles.runPanel}
      >
      {phase.kind === 'input' && (
        <RunFirstScreen
          entry={entry}
          onStart={handleLoadedScenarioRun}
          onSeedReady={handlePastedSeed}
          onStarting={setStartPending}
          onDraft={setSimulationDraft}
          onRunLine={setSimulationLine}
          shown={section === 'simulation'}
          impressions={impressions}
        >
          {errorBanner && <p className={styles.errorBanner} role="alert">{errorBanner}</p>}
          <ReplayLastRunCTA />
        </RunFirstScreen>
      )}
      {/* The first screen's h1 is the scenario's name; while a run starts
          or shows its results, the tab's name is the page's h1. */}
      {phase.kind !== 'input' && <h1 className="sr-only">Run</h1>}
      {phase.kind === 'progress' && (
        <QuickstartProgress
          stage={phase.stage}
          actors={actorProgress}
          events={sse.events}
          actorCount={phase.actors?.length ?? actorProgress?.length ?? 2}
          groundingSummary={groundingSummary}
        />
      )}
      {phase.kind === 'results' && (
        <>
          {errorBanner && <p className={styles.errorBanner} role="alert">{errorBanner}</p>}
          {bundleId && phase.artifacts.length >= 2 && (
            <button
              type="button"
              className={styles.compareCta}
              onClick={() => setCompareOpen(true)}
              aria-label={`Compare all ${phase.artifacts.length} actors side-by-side`}
            >
              Compare all {phase.artifacts.length} actors →
            </button>
          )}
          <QuickstartResults
            actors={phase.actors}
            artifacts={phase.artifacts}
            verdict={sse.results.some(result => result.artifact?.metadata.runId === phase.artifacts[0]?.metadata.runId)
              ? sse.verdict : null}
            sessionId={sessionId}
          />
          {bundleId && compareOpen && (
            <CompareModal
              bundleId={bundleId}
              open
              onClose={() => setCompareOpen(false)}
            />
          )}
        </>
      )}
      {/* The first screen ends in its own foot; while a run starts or shows
          its results, the same foot ends the tab. */}
      </div>
      <div
        role="tabpanel"
        id={runPanelId('twin')}
        aria-labelledby={runTabId('twin')}
        hidden={section !== 'twin'}
        className={styles.runPanel}
      >
        {/* The page keeps one h1: the twin's heading stands only while its tab shows. */}
        {section === 'twin' && (
          <div className={styles.twinHead}>
            <h1 className={styles.twinHeading} data-text="heading">{TWIN_HEADING}</h1>
            <p className={styles.twinLead} data-text="body">{TWIN_LEAD}</p>
          </div>
        )}
        {/* The twin's card, with its own Run digital twin key, until the Digital twin tab is rebuilt around it. */}
        {twinOpened && onInterventionResult && (
          <TwinCard
            onResult={onInterventionResult}
            onRunStart={onInterventionStart}
            onLaunch={onInterventionLaunch}
            onError={onInterventionError}
            onLaunchPending={setTwinPending}
            onDraft={setTwinDraft}
          />
        )}
      </div>
    </div>
  );
}
