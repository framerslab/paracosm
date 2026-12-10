/**
 * The run Studio's scenario creator handed to the Run tab, counted when
 * Run accepts it (`studio_run_started`).
 *
 * `run_started` names no scenario and is not sent when the server's own
 * key pays, so it cannot say that the run Studio handed over is the one
 * that started. When Run opens from Studio the page keeps the scenario's
 * id in this tab's sessionStorage, which is never sent anywhere. When Run
 * accepts a run of that scenario the event goes out once, with the key
 * that pays, and the id is forgotten; an accepted run of another scenario
 * forgets it and sends nothing.
 *
 * @module paracosm/dashboard/analytics/studioRun
 */
import { sendEvent } from './send.js';

const STUDIO_RUN_KEY = 'paracosm:studioRunScenario';

/** Keeps the id of the scenario Studio is handing to the Run tab. */
export function noteStudioRun(scenarioId: string): void {
  try {
    window.sessionStorage.setItem(STUDIO_RUN_KEY, scenarioId);
  } catch {
    // A browser that blocks storage counts no run as Studio's.
  }
}

/** Says that Run accepted a run of `scenarioId`, paid for by `key`. */
export function studioRunAccepted(scenarioId: string, key: 'host' | 'own' | 'server'): void {
  let handed: string | null = null;
  try {
    handed = window.sessionStorage.getItem(STUDIO_RUN_KEY);
    if (handed !== null) window.sessionStorage.removeItem(STUDIO_RUN_KEY);
  } catch {
    return;
  }
  if (handed !== null && handed === scenarioId) sendEvent('studio_run_started', { key });
}
