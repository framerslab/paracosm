import { AiWritten, isAiWrittenPassage } from '../shared/AiWritten';
/**
 * Static viewer for a stored turn-loop RunArtifact.
 *
 * The existing <ReportView> component is shaped around the live-streaming
 * GameState (936 lines, side-by-side leader-A-vs-leader-B). For the
 * Library tab we render a compact alternative directly from the
 * artifact's per-turn data: each turn's measures under the scenario's own
 * labels and units, then its decisions. Visual parity with the live
 * ReportView is a v2 goal; v1 is a minimal turn-by-turn list.
 *
 * @module paracosm/dashboard/reports/ReportViewAdapter
 */
import * as React from 'react';
import styles from './ReportViewAdapter.module.scss';
import type { Decision, RunArtifact } from '../../../../engine/schema/index.js';
import { useScenarioMeasures } from '../../hooks/useScenario';
import { figureLabel, recordedValue, undeclaredMetric } from '../sim/pair-figures';

export interface ReportViewAdapterProps {
  artifact: RunArtifact;
}

type StoredDecision = Omit<Decision, 'choice' | 'time'> & {
  choice?: string;
  label?: string;
  time?: number;
};

function DecisionText({ decision }: { decision: StoredDecision }): JSX.Element | null {
  const choice = decision.choice ?? decision.label;
  if (!choice && !decision.rationale) return null;
  return (
    <>
      {choice && <AiWritten as="p" className={styles.decision} authored={isAiWrittenPassage(decision, "choice", choice)}><strong>Decision:</strong> {choice}</AiWritten>}
      {decision.rationale && <AiWritten as="p" className={styles.decision} authored={isAiWrittenPassage(decision, "rationale", decision.rationale)}><strong>Rationale:</strong> {decision.rationale}</AiWritten>}
    </>
  );
}

/** "Year 2043": a point in the run's own unit of time. */
function timeWords(unit: string, time: number): string {
  return `${unit.charAt(0).toUpperCase()}${unit.slice(1)} ${time}`;
}

export function ReportViewAdapter({ artifact }: ReportViewAdapterProps): JSX.Element {
  const measures = useScenarioMeasures(artifact.metadata?.scenario?.id);
  const declared = new Map((measures ?? []).map(measure => [measure.id, measure]));
  // A turn loop writes one timepoint a completed turn, timed in the run's own unit ("Year 2043"). A fork's first
  // is the turn after the one it left its parent at.
  const firstTurn = (artifact.metadata?.forkedFrom?.atTurn ?? 0) + 1;
  const unit = artifact.trajectory?.timeUnit?.singular;
  const turns = artifact.trajectory?.timepoints ?? [];
  const decisions: StoredDecision[] = artifact.decisions ?? [];
  const byTime = new Map<number, StoredDecision[]>();
  const unmatched: StoredDecision[] = [];
  const times = new Set(turns.map(turn => turn.time));
  decisions.forEach((decision, index) => {
    const time = decision.time ?? turns[index]?.time;
    if (time === undefined || !times.has(time)) {
      unmatched.push(decision);
      return;
    }
    const group = byTime.get(time) ?? [];
    group.push(decision);
    byTime.set(time, group);
  });

  if (turns.length === 0 && decisions.length === 0) {
    return <div className={styles.empty}>No turns recorded for this run.</div>;
  }

  return (
    <div className={styles.list}>
      {turns.map((tp, i) => {
        const metrics = tp.worldSnapshot?.metrics ?? {};
        const turn = (tp as { t?: number }).t ?? firstTurn + i;
        const when = tp.time === undefined || tp.time === turn ? undefined : tp.label ?? (unit && timeWords(unit, tp.time));
        return (
          <article key={i} className={styles.turn}>
            <header className={styles.turnHead}>Turn {turn}{when && <span className={styles.when}>{` · ${when}`}</span>}</header>
            {Object.keys(metrics).length > 0 && (
              <dl className={styles.measures}>
                {Object.entries(metrics).map(([id, value]) => {
                  const measure = declared.get(id) ?? undeclaredMetric(id);
                  return <div key={id}><dt>{figureLabel(measure)}</dt><dd>{recordedValue(value, measure)}</dd></div>;
                })}
              </dl>
            )}
            {byTime.get(tp.time)?.map((decision, index) => <DecisionText key={index} decision={decision} />)}
          </article>
        );
      })}
      {unmatched.map((decision, index) => (
        <article key={index} className={styles.turn}>
          {/* A decision of no turn listed above says its own time, in the run's unit where the turns have one. */}
          <header className={styles.turnHead}>{decision.time !== undefined && unit && turns.length > 0
            ? timeWords(unit, decision.time) : `Turn ${decision.time ?? index + 1}`}</header>
          <DecisionText decision={decision} />
        </article>
      ))}
    </div>
  );
}
