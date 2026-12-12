/**
 * What Watch shows from a run key's press until the run draws
 * (quickstart/first-screen/onePress.ts), in the look of Watch's empty state:
 * the stage the press is at, said to a screen reader as it changes (the
 * scenario starting, or the scenario being built from a typed what-if); the
 * question a run on the visitor's own key or this server's keys asks before
 * it starts from an address alone; or why the run did not start, with the
 * saved run to play instead, the Run tab and the API key field of Settings.
 *
 * @module paracosm/dashboard/sim/OnePressStatus
 */
import { useEffect } from 'react';
import { useDashboardNavigation, useScenarioContext, useScenarioReady } from '../../App';
import { createDashboardTabHref, createSettingsKeyHref } from '../../tab-routing';
import { GO_TO_RUN } from '../layout/frameWords';
import { confirmOnePress, dismissFailedOnePress, type OnePressStage } from '../quickstart/first-screen/onePress';
import { ADD_KEY_IN_SETTINGS } from '../quickstart/first-screen/words';
import styles from '../layout/EmptyTab.module.scss';
import own from './OnePressStatus.module.scss';

/** The heading while a typed what-if is compiled, as the run's first stage. */
export const BUILDING_FROM_WHAT_IF = 'Building the scenario from your what-if';
/** The heading of a run that did not start. */
export const RUN_NOT_STARTED = 'The run did not start';
/** The key that plays a saved run in place of the run. */
export const WATCH_SAVED_RUN = 'Watch a saved run instead';
/** The key that starts a run Watch asked about. */
export const START_THE_RUN = 'Start the run';

/** How many of these panels are on the page: a failure or a question gives way once none is, after the frame a remount takes. */
let shown = 0;

/**
 * Watch's panel for a run key's press, by its stage: "Starting" with the
 * scenario's name once it has loaded, or "Building the scenario from your
 * what-if", each a status a screen reader hears; for a run on the visitor's
 * key or this server's keys from an address alone, whose keys it uses with
 * Start the run and Go to Run; and when the run did not start, why, with
 * Watch a saved run instead (when the server keeps one), Go to Run and the
 * API key field of Settings. A failure or a question gives way once Watch
 * is left.
 */
export function OnePressStatus({ stage }: { stage: Exclude<OnePressStage, { kind: 'idle' }> }) {
  const navigate = useDashboardNavigation();
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const base = typeof window === 'undefined' ? 'http://localhost/sim' : window.location.href;
  useEffect(() => {
    shown += 1;
    return () => {
      shown -= 1;
      window.setTimeout(() => { if (shown === 0) dismissFailedOnePress(); }, 0);
    };
  }, []);

  const goToRun = (
    <a
      href={createDashboardTabHref(base, 'quickstart')}
      onClick={event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        navigate('quickstart');
      }}
    >
      {GO_TO_RUN}
    </a>
  );

  if (stage.kind === 'failed') {
    return (
      <div className={styles.empty} data-testid="one-press-status" data-stage="failed">
        <div className={styles.copy}>
          <div role="alert">
            <h2 data-text="heading">{RUN_NOT_STARTED}</h2>
            <p data-text="body">{stage.words}</p>
          </div>
          <div className={styles.links}>
            {stage.savedRun && <a href={stage.savedRun}>{WATCH_SAVED_RUN}</a>}
            {goToRun}
            <a href={createSettingsKeyHref(base)}>{ADD_KEY_IN_SETTINGS}</a>
          </div>
        </div>
      </div>
    );
  }

  if (stage.kind === 'confirm') {
    const what = stage.action === 'compile' ? 'Build a scenario from your what-if and run it?' : ready ? `Start ${scenario.labels.name}?` : 'Start the run?';
    const keys = stage.payer === 'own' ? 'It runs on your own API key, and your provider bills you.' : 'It runs on this server’s API keys.';
    return (
      <div className={styles.empty} data-testid="one-press-status" data-stage="confirm">
        <div className={styles.copy}>
          <h2 data-text="heading">{what}</h2>
          <p data-text="body">{keys}</p>
          <div className={styles.links}>
            <div className={own.row}>
              <button type="button" className={own.start} onClick={confirmOnePress}>{START_THE_RUN}</button>
              {goToRun}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // The scenario's name only once it has loaded: the page never names the fallback scenario first.
  const heading = stage.kind === 'compiling' ? BUILDING_FROM_WHAT_IF : ready ? `Starting ${scenario.labels.name}` : 'Starting the run';
  const body = stage.kind === 'compiling'
    ? 'Paracosm writes a scenario from your what-if, then starts its run here.'
    : 'Turn 1 shows here as soon as it arrives.';
  return (
    <div className={styles.empty} data-testid="one-press-status" data-stage={stage.kind}>
      <div className={styles.copy} role="status" aria-live="polite">
        <h2 data-text="heading">{heading}</h2>
        <p data-text="body">{body}</p>
      </div>
    </div>
  );
}
