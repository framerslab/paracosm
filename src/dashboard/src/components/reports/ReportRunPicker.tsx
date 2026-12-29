import { useState } from 'react';
import { useSessions } from '../../hooks/useSessions';
import { useReportDisclosure } from './useReportDisclosure';
import styles from './ReportView.module.scss';

const runDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

/**
 * Opens a different saved recording through the dashboard's replay route.
 * A digital twin's saved run is not listed: its result opens on Watch, in
 * the twin's own view, from Library.
 */
export function ReportRunPicker({ replay, scenarioId }: { replay?: string | null; scenarioId: string }) {
  const sessions = useSessions().sessions.filter(run => run.kind !== 'digital-twin');
  const [scenario, setScenario] = useState(scenarioId);
  const { disclosure, trigger, close, onKeyDown, onToggle } = useReportDisclosure();
  const groups = new Map<string, string>();
  for (const run of sessions) {
    groups.set(run.scenarioId ?? scenarioId, run.scenarioName ?? run.scenarioId ?? 'Saved runs');
  }
  if (groups.size === 0) return null;
  const pickedScenario = groups.has(scenario) ? scenario : groups.keys().next().value;
  const runs = sessions.filter(run => (run.scenarioId ?? scenarioId) === pickedScenario);

  return (
    <details ref={disclosure} className={styles.savedRunPicker} onKeyDown={onKeyDown} onToggle={onToggle}>
      <summary ref={trigger} role="button">Read another run <span aria-hidden="true">▾</span></summary>
      <div className={styles.popPanel}>
        <div className={styles.popHead}>
          <span>Saved runs</span>
          <button type="button" onClick={close}>Close</button>
        </div>
        {groups.size > 1 && (
          <label>Scenario
            <select value={pickedScenario} onChange={event => setScenario(event.target.value)}>
              {Array.from(groups, ([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        )}
        <nav aria-label="Saved runs" className={styles.savedRunOptions}>
          {runs.map(run => {
            const title = run.title || [run.leaderA, run.leaderB].filter(Boolean).join(' and ') ||
              run.scenarioName || 'Saved run';
            return (
              <a key={run.id} href={`/sim?tab=reports&replay=${encodeURIComponent(run.id)}`}
                aria-current={run.id === replay ? 'page' : undefined}>
                <span>{title}</span>
                <span className={styles.runLine}>{runDate.format(run.createdAt)}</span>
              </a>
            );
          })}
        </nav>
      </div>
    </details>
  );
}
