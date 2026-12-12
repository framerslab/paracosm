/**
 * What Watch shows from a run key's press until the run draws
 * (quickstart/first-screen/onePress.ts), in the look of Watch's empty state:
 * the stage the press is at, said to a screen reader as it changes (the
 * scenario starting, or the scenario being built from a typed what-if), or
 * why the run did not start, with the saved run to play instead, the Run tab
 * and the API key field of Settings.
 *
 * @module paracosm/dashboard/sim/OnePressStatus
 */
import { useDashboardNavigation, useScenarioContext, useScenarioReady } from '../../App';
import { createDashboardTabHref, createSettingsKeyHref } from '../../tab-routing';
import { GO_TO_RUN } from '../layout/frameWords';
import type { OnePressStage } from '../quickstart/first-screen/onePress';
import { ADD_KEY_IN_SETTINGS } from '../quickstart/first-screen/words';
import styles from '../layout/EmptyTab.module.scss';

/** The heading while a typed what-if is compiled, as the run's first stage. */
export const BUILDING_FROM_WHAT_IF = 'Building the scenario from your what-if';
/** The heading of a run that did not start. */
export const RUN_NOT_STARTED = 'The run did not start';
/** The key that plays a saved run in place of the run. */
export const WATCH_SAVED_RUN = 'Watch a saved run instead';

export function OnePressStatus({ stage }: { stage: Exclude<OnePressStage, { kind: 'idle' }> }) {
  const navigate = useDashboardNavigation();
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const base = typeof window === 'undefined' ? 'http://localhost/sim' : window.location.href;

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
            <a href={createSettingsKeyHref(base)}>{ADD_KEY_IN_SETTINGS}</a>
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
