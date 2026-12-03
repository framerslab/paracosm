import { useState } from 'react';
import { useSessions } from '../../hooks/useSessions';
import styles from './ReportView.module.scss';

/** Opens a different saved recording through the dashboard's replay route. */
export function ReportRunPicker({ replay, scenarioId }: { replay?: string | null; scenarioId: string }) {
  const { sessions } = useSessions();
  const [scenario, setScenario] = useState(scenarioId);
  const groups = new Map<string, string>();
  for (const run of sessions) {
    groups.set(run.scenarioId ?? scenarioId, run.scenarioName ?? run.scenarioId ?? 'Saved runs');
  }
  if (groups.size === 0) return null;
  const pickedScenario = groups.has(scenario) ? scenario : groups.keys().next().value;
  const runs = sessions.filter(run => (run.scenarioId ?? scenarioId) === pickedScenario);
  return (
    <div className={styles.runPicker}>
      {groups.size > 1 && (
        <label>Scenario
          <select value={pickedScenario} onChange={event => setScenario(event.target.value)}>
            {Array.from(groups, ([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      )}
      <label>Run
        <select value={runs.some(run => run.id === replay) ? replay ?? '' : ''}
          onChange={event => {
            if (event.target.value) window.location.assign(`/sim?tab=reports&replay=${encodeURIComponent(event.target.value)}`);
          }}>
          <option value="" disabled>Choose a saved run</option>
          {runs.map(run => (
            <option key={run.id} value={run.id}>
              {[run.title || [run.leaderA, run.leaderB].filter(Boolean).join(' and ') || run.scenarioName,
                new Date(run.createdAt).toLocaleString()].filter(Boolean).join(' · ')}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
