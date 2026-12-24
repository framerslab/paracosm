/**
 * Run again with seed+1, in the header's run actions menu once a run is over:
 * a one-press restart of the last launch config with the seed bumped by one,
 * so the outcome shifts deterministically without sending the visitor back to
 * Settings.
 *
 * Reads the last-launch config, with the provider, cost profile, models and
 * web search Settings holds now in place of its own (`relaunchConfig`), and
 * the key overrides that provider takes, through `readLaunchSettings`, as
 * Start does, so the localStorage contract lives in one place. What keeps a
 * press from starting a run is said under the item, with the menu still open.
 * With no key of the visitor's, it waits as Start does until the server has said
 * whose keys a run uses and which it holds.
 *
 * @module paracosm/dashboard/layout/RunAgainItem
 */
import { useCallback, useState } from 'react';
import { useRunStart, useScenarioContext, useScenarioReady } from '../../App';
import {
  buildNextRunConfig,
  isLastLaunchFor,
  writeActiveRunActors,
  writeLastLaunchConfig,
  type PersistedActor,
} from '../../hooks/useLastLaunchConfig';
import { resolveSetupRedirectHref } from '../../tab-routing';
import { sendRunEvent } from '../../analytics/send';
import { emitLaunched, markRunLaunchHandoff } from '../../scenario-sync';
import { keepTabRun, readTabRun, tabRunHeader } from '../../tab-run';
import { visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { payer, readLaunchSettings, relaunchConfig, safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import { useServerFacts } from '../quickstart/first-screen/useServerFacts';

export function RunAgainItem({ className, wordsClassName }: { className: string; wordsClassName: string }) {
  const [launching, setLaunching] = useState(false);
  const [notice, setNotice] = useState<string>();
  const scenario = useScenarioContext();
  const scenarioReady = useScenarioReady();
  const runStart = useRunStart();
  const { adminConfig } = useServerFacts();
  const settingsKnown = adminConfig.status === 'ready'
    || payer({ adminConfig }, readLaunchSettings(safeLocalStorage()).overrides) === 'own';
  const waits = !scenarioReady ? 'Loading scenario…'
    : settingsKnown ? null
      : adminConfig.status === 'loading' ? 'Reading the server’s settings…' : 'The server’s settings could not be read. Asking again…';

  const handleClick = useCallback(async () => {
    if (launching || waits) return;
    setNotice(undefined);
    setLaunching(true);
    try {
      const settings = readLaunchSettings(safeLocalStorage());
      const { overrides, lastLaunch: prev } = settings;
      if (!prev || !isLastLaunchFor(prev, scenario.id)) {
        setNotice(`No previous launch config found for ${scenario.labels.name}. Run once from Settings first.`);
        return;
      }
      const next = buildNextRunConfig(relaunchConfig(adminConfig, prev, settings), overrides);
      const transportError = visitorKeyTransportError(next);
      if (transportError) {
        setNotice(transportError);
        return;
      }
      const started = performance.now();
      const res = await fetch('/setup', {
        method: 'POST',
        // The token of the run this tab started before, which this one replaces.
        headers: { 'Content-Type': 'application/json', ...tabRunHeader(readTabRun()?.runKey) },
        // Tier 2 Spec 2B: dashboard UI runs always capture snapshots
        // so forking from any past turn is available after the run.
        body: JSON.stringify({ ...next, captureSnapshots: true }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        redirect?: string;
        error?: string;
        visitorId?: string;
        runKey?: string;
        runToken?: string;
      };
      if (res.status === 429) {
        setNotice(data.error || 'Rate limit hit. Add an API key in Settings to bypass.');
        return;
      }
      if (!res.ok) {
        // Non-429 4xx/5xx — surface the server's error or a generic one
        // so the user isn't left with a dead button click.
        setNotice(data.error || `Re-run failed: server responded with HTTP ${res.status}.`);
        return;
      }
      if (data.redirect) {
        // The page that opens next sends this run's finish, so its start is sent here, as Start's is.
        sendRunEvent('simulation_started', performance.now() - started);
        keepTabRun(data.runKey, data.runToken);
        emitLaunched(window, data);
        // The server took the run: it replaces the Digital Twin views.
        runStart();
        // Persist the new seed so a subsequent Re-run bumps from THIS
        // run's seed, not the original.
        writeLastLaunchConfig(window.localStorage, next);
        // Persist the actors this re-run is launching so the SIM
        // header shows names during the SSE connect-and-replay window.
        // The Settings form (and the Quickstart paths) all write the
        // same key when launching; this keeps the rerun-from-epilogue
        // path on the same contract.
        const actors = Array.isArray(next.actors) ? (next.actors as PersistedActor[]) : null;
        if (actors && actors.length > 0) {
          writeActiveRunActors(
            window.localStorage,
            actors,
            typeof next.scenarioId === 'string' ? next.scenarioId : undefined,
          );
        }
        // Same bug Quickstart had: a bare /sim from /setup falls
        // through to the URL parser's default ('quickstart'), so the
        // user lands on the form they came from instead of the live
        // Sim tab. resolveSetupRedirectHref forces ?tab=sim.
        // The page load that follows opens the re-run. Its key goes with
        // it, so the run ends with its verdict and notices as one that
        // Start hands over does.
        markRunLaunchHandoff(data.runKey);
        window.location.href = resolveSetupRedirectHref(window.location.href, data.redirect);
      } else {
        setNotice('Re-run failed: server did not return a redirect. Check the server logs.');
      }
    } catch (err) {
      setNotice(`Re-run failed: ${err}`);
    } finally {
      setLaunching(false);
    }
  }, [launching, waits, scenario.id, scenario.labels.name, runStart, adminConfig]);

  return (
    <>
      <button
        type="button"
        role="menuitem"
        className={className}
        onClick={() => { void handleClick(); }}
        // Not `disabled`: the menu's arrow keys still reach it, and its words say what it waits for.
        aria-disabled={launching || waits !== null || undefined}
      >
        {launching ? 'Launching…' : waits ?? 'Run again with seed+1'}
        <span className={wordsClassName}>Spin up a new run with the same leaders + scenario, seed bumped by one.</span>
      </button>
      {notice && <p className={wordsClassName} role="alert">{notice}</p>}
    </>
  );
}
