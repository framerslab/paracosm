/**
 * The judge's four scores for the two leaders, each as a bar of ten with its
 * figure at its end, one leader's under the other's.
 *
 * @module paracosm/dashboard/result/JudgeScores
 */
import type { CSSProperties } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { SIDES } from './runResult';
import { SideMark } from './SideMark';
import styles from './JudgeScores.module.scss';

const AXES = [
  ['survival', 'Survival'], ['prosperity', 'Prosperity'], ['morale', 'Morale'], ['innovation', 'Innovation'],
] as const;

/** The four scores' names, in the order they stand. */
export const SCORE_LABELS: readonly string[] = AXES.map(([, label]) => label);
/** The heading over them. */
export const SCORES_TITLE = 'The judge’s scores, out of 10';

/** Two scores this close are level: the judge sees no difference worth a word. */
export const SCORE_LEVEL_WITHIN = 0.5;

export interface ScoreRow {
  label: string;
  values: readonly [number | undefined, number | undefined];
}

function scoreOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10 ? value : undefined;
}

/** The scores a verdict gives, or none where it scored neither leader. */
export function readScores(verdict: Record<string, unknown> | null | undefined): ScoreRow[] {
  const scores = verdict?.scores as Partial<Record<'a' | 'b', Record<string, unknown> | null>> | null | undefined;
  const rows = AXES.map(([axis, label]): ScoreRow => ({ label, values: [scoreOf(scores?.a?.[axis]), scoreOf(scores?.b?.[axis])] }));
  return rows.some(row => row.values.some(value => value !== undefined)) ? rows : [];
}

/** A score as it reads: one decimal, "8.7", "9.0". */
export const scoreWords = (value: number | undefined): string => (value === undefined ? 'not scored' : value.toFixed(1));

export function JudgeScores({ rows, names, authored, draws = false }: {
  rows: readonly ScoreRow[];
  names: readonly [string, string];
  authored: readonly [boolean, boolean];
  /** The bars grow once, as they come on screen. */
  draws?: boolean;
}) {
  return (
    <section className={styles.scores} aria-label={SCORES_TITLE} data-draws={draws || undefined} data-testid="judge-scores">
      <h3 className={styles.title}>{SCORES_TITLE}</h3>
      <p className={styles.names}>
        {SIDES.map(side => <span key={side}><SideMark side={side} /><AiWritten authored={authored[side]}>{names[side]}</AiWritten></span>)}
      </p>
      <dl className={styles.rows}>
        {rows.map(({ label, values }, row) => {
          const [a, b] = values;
          const level = a !== undefined && b !== undefined && Math.abs(a - b) < SCORE_LEVEL_WITHIN;
          return (
            <div key={label} className={styles.row}>
              <dt>{label}{level && <>{' '}<span className={styles.level}>level</span></>}</dt>
              {SIDES.map(side => (
                <dd key={side} data-side={side}>
                  <span className="sr-only">{names[side]} </span>
                  <span className={styles.bar} style={{ '--score': (values[side] ?? 0) / 10, '--nth': row * 2 + side } as CSSProperties} aria-hidden="true" />
                  <span className={styles.value}>{scoreWords(values[side])}</span>
                </dd>
              ))}
            </div>
          );
        })}
      </dl>
    </section>
  );
}
