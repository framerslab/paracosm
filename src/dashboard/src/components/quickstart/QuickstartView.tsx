/**
 * QuickstartView: launch the selected Simulation or Digital twin.
 *
 * @module paracosm/dashboard/quickstart/QuickstartView
 */
import { carryOnePressWait } from './first-screen/onePress';
import { memo, useState, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { InterventionDemoCardProps } from '../digital-twin/InterventionDemoCard';
import { TwinCardPlaceholder } from '../digital-twin/TwinCardPlaceholder';
import { TWIN_SCENARIO_PARAM } from '../digital-twin/twinCardWords';
import type { TwinStage } from '../digital-twin/TwinStartBand';
import { CompareModal } from '../compare/CompareModal';
import { lazyTab } from '../layout/lazyTab';
import { ReplayLastRunCTA } from './ReplayLastRunCTA';
import { RunFirstScreen } from './first-screen/RunFirstScreen';
import { RUN_SECTION_NAMES, RunSectionTabs, runPanelId, runTabId, type RunSectionLine } from './RunSectionTabs';
import { readDraftObject } from './builder-draft';
import { noRunImpressions, type RunEntry, type RunImpressions } from './first-screen/StartBand';
import { chosenRunFields, presetLeadersForLaunch, readLaunchSettings, rememberLaunch, safeLocalStorage, type LoadedRunOptions, type TwinLaunch } from './first-screen/effectiveLaunch';
import { bindPickToRun } from './first-screen/runPick';
import { useServerFacts } from './first-screen/useServerFacts';
import type { ActorConfig } from '../../../../engine/types.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { normalizeCredential } from '../../../../engine/provider/credentials.js';
import { useScenarioContext } from '../../App';
import { keepActiveRunActors, modelCallFields, writeActiveRunActors } from '../../hooks/useLastLaunchConfig';
import { useToast } from '../shared/Toast';
import { resolveSetupRedirectHref, type RunSection } from '../../tab-routing';
import { markRunLaunchHandoff } from '../../scenario-sync';
import { keepTabRun, readTabRun, tabRunHeader } from '../../tab-run';
import { markKeyRefused } from '../settings/refusedKeys';
import { sessionProviderKeys, visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { TWIN_HEADING, TWIN_LEAD, atLimitAfter, atLimitReset } from './first-screen/words';
import styles from './QuickstartView.module.scss';

/**
 * The twin's card, loaded the first time the Digital twin tab opens: a file
 * that did not load says so on that tab with Try again, and Simulation works.
 */
const TwinCard = lazyTab<InterventionDemoCardProps, 'InterventionDemoCard'>(
  () => import('../digital-twin/InterventionDemoCard'),
  'InterventionDemoCard',
  () => <TwinCardPlaceholder example={Boolean(new URLSearchParams(window.location.search).get(TWIN_SCENARIO_PARAM))} />,
);

export interface QuickstartViewProps {
  entry: RunEntry | null;
  /** The Run tab's section the page shows, and the choice of another: the tab row's. */
  section?: RunSection;
  onSection?: (section: RunSection) => void;
  /** Clears the page's run and posts /clear before the next run opens. */
  resetRun: () => void | Promise<void>;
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
   *  interventionArtifact state, and switches to the SIM tab, where the
   *  twin's view shows its Result. The run's key comes with it, so App.tsx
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
  /** True while a twin of this browser tab runs on Watch. The Digital twin
   *  tab's Start then says so, on a page loaded again meanwhile as well, which
   *  holds no request of its own to wait for. */
  twinUnderWay?: boolean;
  /** True while Watch holds a twin this browser tab started. The card that ran
   *  it stands behind it then, on a page loaded again meanwhile as well, for
   *  what Watch asks of it. */
  twinHeld?: boolean;
  /** Told true from Start's press on Simulation until its run opens or is
   *  refused. A Start pressed while a twin shows keeps the twin's views until
   *  then: App holds a twin's answer or failure that comes meanwhile where it
   *  is, so the page stays where Start answers. */
  onSimulationStarting?: (starting: boolean) => void;
  /** Fired the instant the user clicks Run inside InterventionDemoCard,
   *  before the fetch lands. App.tsx uses it to switch to SIM
   *  immediately so the run's turns show in the twin's view as they
   *  arrive, while the synchronous fetch is still in flight. Carries the prefilled subject + intervention. */
  onInterventionStart?: (payload: {
    runKey: string;
    runToken: string;
    subject: { id: string; name: string; profile?: Record<string, unknown> };
    intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string } };
  }) => void | Promise<void>;
  /** Keeps a digital twin's failure on Watch, with its cause, or, where the
   *  server refused the run, brings the visitor back to its tab, which says why
   *  above Start. Returns false if the visitor has already left that run. */
  onInterventionError?: (message: string, runKey: string, refused: boolean) => boolean | void;
  /** Watch asked for a failed twin once more and no free run is left: the
   *  Digital twin tab says when they come back. */
  onInterventionNoneLeft?: () => void;
  /** Forwarded to the InterventionDemoCard: the run's answer was lost on its
   *  way. When App.tsx goes on with the run from its stream, what the run came
   *  to: null, or the words of its failure. */
  onInterventionAnswerLost?: (runKey: string) => Promise<string | null> | null;
}

/** The fields of /setup's answer a launch reads: where the run opens, its key and the token this tab keeps of it. */
type SetupAnswer = { redirect?: string; runKey?: string; runToken?: string };

function handOffLaunch(redirect: string, { runKey, runToken }: SetupAnswer, body: Record<string, unknown>, scenarioId: string): void {
  // Run again starts this run with its seed raised by one.
  rememberLaunch(safeLocalStorage(), scenarioId, body);
  // The receiving page uses the pending flag for the launch spinner and
  // the run key to show that run's verdict and notices when it finishes.
  try { window.localStorage.setItem('paracosm:launchPending', '1'); } catch { /* private mode */ }
  keepTabRun(runKey, runToken);
  // The leader the visitor picked for this pair stays in the tab with it: Watch says at its verdict whether the judge agreed.
  bindPickToRun(runKey, scenarioId, Array.isArray(body.actors) ? body.actors.length : 0);
  markRunLaunchHandoff(runKey, Boolean(normalizeCredential(body.apiKey) || normalizeCredential(body.anthropicKey)));
  // A run key's launch keeps counting on the run's page.
  carryOnePressWait();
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

/** Keeps Run drafts and compile state mounted while Watch receives events. */
export const QuickstartView = memo(function QuickstartView({ entry, section = 'simulation', onSection, resetRun, onRunStarted, showsDigitalTwin = false, onInterventionResult, onInterventionLaunch, onInterventionStart, onInterventionError, onInterventionNoneLeft, onInterventionAnswerLost, twinOpening, twinUnderWay = false, twinHeld = false, onSimulationStarting }: QuickstartViewProps) {
  const scenario = useScenarioContext();
  const { adminConfig } = useServerFacts();
  const { toast } = useToast();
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
  const [twinStage, setTwinStage] = useState<TwinStage | null>(null);
  const [twinLine, setTwinLine] = useState<RunSectionLine>({ short: RUN_SECTION_NAMES.twin, whole: RUN_SECTION_NAMES.twin });
  const [simulationDraft, setSimulationDraft] = useState(false);
  // The twin's card loads when its tab first opens, so until then the row reads
  // the draft this tab keeps for it: the card stores one only while its fields are filled in.
  const [twinDraft, setTwinDraft] = useState(() => readDraftObject('twin') !== null);
  const [simulationLine, setSimulationLine] = useState<RunSectionLine | null>(null);
  const [twinOpened, setTwinOpened] = useState(section === 'twin');
  useEffect(() => {
    if (section === 'twin' || twinHeld) setTwinOpened(true);
  }, [section, twinHeld]);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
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
    // The keys and the choices Settings holds, so the run respects what the
    // user configured and bypasses the hosted-demo rate limit when their
    // own keys are available.
    const readSettings = () => {
      const settings = readLaunchSettings(safeLocalStorage());
      const { overrides } = settings;
      // The provider keys as the server reads them: also sent to actor
      // generation, so the leaders are written on the visitor's key too.
      const keys = sessionProviderKeys(overrides);
      const spread: Record<string, unknown> = { ...keys };
      if (overrides.serper) spread.serperKey = overrides.serper;
      if (overrides.firecrawl) spread.firecrawlKey = overrides.firecrawl;
      if (overrides.tavily) spread.tavilyKey = overrides.tavily;
      if (overrides.cohere) spread.cohereKey = overrides.cohere;
      Object.assign(spread, chosenRunFields(adminConfig, settings));
      // The leaders are written where the run goes: on the model on this
      // machine Settings names, else on the keys sent.
      return { settingsSpread: spread, leaderFields: modelCallFields(keys, safeLocalStorage()) };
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
      // The later resetRun() right before the /setup fetch is kept as
      // belt-and-suspenders for the brief window when actor-generation
      // is still in flight. Each reset is awaited: an unawaited /clear can
      // land after the /setup that follows and stop the new run.
      await resetRun();
    }
    // Read again after the awaited reset: a key forgotten while /clear was
    // out is not sent.
    const { settingsSpread, leaderFields } = readSettings();
    const lateTransportError = visitorKeyTransportError({ ...opts?.body, ...settingsSpread });
    if (lateTransportError) {
      refuseTransport(lateTransportError);
      return;
    }

    // The first screen's body holds the run's leaders where they are known: the scenario's, with the visitor's changes.
    const presetActors = Array.isArray(opts?.body?.actors) ? opts.body.actors as ActorConfig[] : presetLeadersForLaunch(scenario, actorCount);
    const presetCount = presetActors.length;

    // Fast path: scenario has enough presets to fill the requested
    // actor count. Skip compile + actor generation; post directly to
    // /setup with the preset's leader configs.
    if (presetCount >= actorCount) {
      const actors = presetActors;
      if (!keepsTwin) await resetRun();
      // Store the actors about to launch. A launch the server refuses
      // puts back the leaders stored before it.
      let restoreActors: () => void = () => undefined;
      const storage = safeLocalStorage();
      if (storage) {
        restoreActors = keepActiveRunActors(storage);
        writeActiveRunActors(storage, actors, scenario.id);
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
          // The reset above let go of the run this tab started before. Where it was skipped, over a twin's
          // result, or did not reach the server, the token has this run replace that one.
          headers: { 'Content-Type': 'application/json', ...tabRunHeader(readTabRun()?.runKey) },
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
        const setupData = (await setupRes.json().catch(() => ({}))) as SetupAnswer;
        if (setupData.redirect) {
          opts?.onAccepted?.();
          handOffLaunch(setupData.redirect, setupData, setupBody, scenario.id);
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
    opts?.onStage?.('writing', actorCount);
    // Set once the leaders are stored: a launch the server refuses puts back those stored before it.
    let restoreActors: () => void = () => undefined;
    try {
      const actorsRes = await fetch('/api/quickstart/generate-actors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: scenario.id, count: actorCount, ...leaderFields }),
      });
      if (!actorsRes.ok) {
        const body = await actorsRes.json().catch(() => ({})) as { error?: string; provider?: string };
        if (body.error === 'key_refused') markKeyRefused(body.provider);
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

      if (!keepsTwin) await resetRun();
      const storage = safeLocalStorage();
      if (storage) {
        restoreActors = keepActiveRunActors(storage);
        writeActiveRunActors(storage, actors, scenario.id);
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
        headers: { 'Content-Type': 'application/json', ...tabRunHeader(readTabRun()?.runKey) },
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
      const setupData = (await setupRes.json().catch(() => ({}))) as SetupAnswer;
      if (setupData.redirect) {
        opts?.onAccepted?.();
        handOffLaunch(setupData.redirect, setupData, setupBody, scenario.id);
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
      const raw = (err as Error)?.message ?? String(err);
      const friendly = mapLaunchErrorToMessage(raw);
      setErrorBanner(friendly);
      toast('error', 'Launch failed', friendly, 8000);
    }
  }, [scenario, adminConfig, resetRun, onRunStarted, showsDigitalTwin, toast]);

  // A twin's start holds the row from its press until the server opens its
  // run: a run started from either tab before then would be replaced by it.
  const locked = startPending || twinStage === 'checking' || (twinStage !== null && twinOpening !== false);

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
        <RunFirstScreen
          entry={entry}
          onStart={handleLoadedScenarioRun}
          onStarting={setStartPending}
          onDraft={setSimulationDraft}
          onRunLine={setSimulationLine}
          shown={section === 'simulation'}
          impressions={impressions}
        >
          {errorBanner && <p className={styles.errorBanner} role="alert">{errorBanner}</p>}
          <ReplayLastRunCTA />
        </RunFirstScreen>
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
        {/* The twin's card and, under it, the tab's Start, which stands on the page while the tab shows. */}
        {twinOpened && onInterventionResult && (
          <TwinCard
            shown={section === 'twin'}
            entry={entry}
            impressions={impressions}
            opening={twinOpening}
            underWay={twinUnderWay}
            onResult={onInterventionResult}
            onRunStart={onInterventionStart}
            onLaunch={onInterventionLaunch}
            onError={onInterventionError}
            onAnswerLost={onInterventionAnswerLost}
            onNoneLeft={onInterventionNoneLeft}
            onStage={setTwinStage}
            onDraft={setTwinDraft}
            onRunLine={setTwinLine}
          />
        )}
      </div>
    </div>
  );
});

/** Compare only members of the finished run named by Watch's result frames. */
export function FinishedCohortCompare({ runId, count, showUsage, onReports }: {
  runId: string;
  count: number;
  showUsage: boolean;
  onReports: () => void;
}) {
  const [bundleId, setBundleId] = useState<string | null>(null);
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function compare() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setFinding(true);
    setError('');
    try {
      const response = await fetch(`/api/v1/runs/${encodeURIComponent(runId)}`, { signal: controller.signal });
      if (!response.ok) throw new Error();
      const { record } = await response.json() as { record?: { bundleId?: string } };
      if (!record?.bundleId) {
        setError('There is no saved comparison for this run.');
        return;
      }
      setBundleId(record.bundleId);
    } catch {
      if (!controller.signal.aborted) setError('Could not open the comparison. Try again.');
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setFinding(false);
    }
  }

  return <section className={styles.finishedCohort} aria-label="Cohort comparison">
    <div className={styles.finishedKeys}>
      <button type="button" className={styles.compareCta} aria-disabled={finding || undefined} onClick={() => void compare()}>
        {finding ? 'Finding comparison…' : `Compare all ${count} actors`}
      </button>
      <button type="button" className={styles.compareCta} onClick={onReports}>Open Reports</button>
    </div>
    {error && <p role="alert">{error}</p>}
    {bundleId && <CompareModal bundleId={bundleId} open showUsage={showUsage} onClose={() => setBundleId(null)} />}
  </section>;
}
