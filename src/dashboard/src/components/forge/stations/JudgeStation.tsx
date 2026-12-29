import type { ReactNode } from 'react';
import { AiWritten } from '../../shared/AiWritten';
import type { JudgeCheck, TracedJudge } from '../forgeTrace';
import { CHECK_NAMES, JUDGE_WORDS, checkAnswer, judgeConfidence, judgedBy, keptOf } from '../forgeWords';
import styles from './stations.module.scss';

/** The confidence as a number and a meter 120 px wide. */
function Confidence({ confidence }: { confidence: number }) {
  const value = Math.min(1, Math.max(0, Number(confidence.toFixed(2))));
  return (
    <div className={styles.confidence}>
      <p className={styles.body} data-text="body">{judgeConfidence(confidence)}</p>
      <div
        role="meter"
        className={styles.meter}
        aria-label={JUDGE_WORDS.meterName}
        aria-valuemin={0}
        aria-valuemax={1}
        aria-valuenow={value}
      >
        <span className={styles.meterFill} style={{ width: `${value * 100}%` }} data-meter-fill />
      </div>
    </div>
  );
}

/**
 * A check's mark, a shape for each answer: Yes a filled check, Likely an
 * open one, Unlikely an open cross, No a filled cross, Not stated a dash. It
 * is drawn only; the answer's word stands beside it.
 */
function CheckMark({ answer }: { answer: ReturnType<typeof checkAnswer> }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.75, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  const ring = <circle cx="10" cy="10" r="8.25" {...line} />;
  const shapes: Record<ReturnType<typeof checkAnswer>, ReactNode> = {
    Yes: <path fill="currentColor" fillRule="evenodd" d="M1 10a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z M4.75 11.05L8.63 14.93L15.28 7.82L13.52 6.18L8.57 11.47L6.45 9.35Z" />,
    Likely: <>{ring}<path d="M6.2 10.4L8.8 13L13.8 7.6" {...line} /></>,
    Unlikely: <>{ring}<path d="M7.1 7.1L12.9 12.9M12.9 7.1L7.1 12.9" {...line} /></>,
    No: <path fill="currentColor" fillRule="evenodd" d="M1 10a9 9 0 1 0 18 0a9 9 0 1 0 -18 0Z M6.1 7.4L8.7 10L6.1 12.6L7.4 13.9L10 11.3L12.6 13.9L13.9 12.6L11.3 10L13.9 7.4L12.6 6.1L10 8.7L7.4 6.1Z" />,
    'Not stated': <path d="M6 10H14" {...line} />,
  };
  return (
    <svg className={styles.checkMark} data-check-mark={answer} width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      {shapes[answer]}
    </svg>
  );
}

/** The four checks: each its name, its answer and the judge's words for it. */
function Checks({ checks }: { checks: readonly JudgeCheck[] }) {
  return (
    <ul className={styles.checks} role="list" aria-label={JUDGE_WORDS.checksName}>
      {checks.map((check) => {
        const answer = checkAnswer(check);
        return (
          <li key={check.id} data-check={check.id}>
            <span className={styles.checkName}>{CHECK_NAMES[check.id]}</span>
            <span className={styles.checkAnswer}><CheckMark answer={answer} /><span>{answer}</span></span>
            {check.words.length > 0 && (
              <AiWritten as="div" authored className={styles.checkWords}>
                {check.words.map((words, i) => <p key={i} className={styles.meta}>{words}</p>)}
              </AiWritten>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Judge: the notice that a model's review is no audit, then the judge's own
 * words, the model that was asked, its confidence and its four checks. A
 * judge that gave no verdict says which of its call and its reply failed, and
 * nothing of the code. With no trace, on the record of a run saved before
 * traces, the station holds the confidence and says the judge's words were
 * not recorded, or the note that says why this tool has none.
 */
export function JudgeStation({ confidence, judge = null, note = null }: {
  confidence: number | null;
  judge?: TracedJudge | null;
  /** Why this tool has no trace in a run that keeps them. */
  note?: string | null;
}) {
  if (judge?.error) {
    return (
      <div className={styles.open}>
        <p className={styles.body} data-text="body">{JUDGE_WORDS[judge.error]}</p>
        {judge.model && <p className={styles.quiet}>{judgedBy(judge.model)}</p>}
      </div>
    );
  }
  return (
    <div className={styles.open}>
      <h3 className={styles.heading} data-text="heading">{JUDGE_WORDS.heading}</h3>
      <p className={styles.meta}>{JUDGE_WORDS.notice}</p>
      {judge && (judge.reasoning ? (
        <div className={styles.part}>
          <blockquote className={styles.judgeWords} data-text="body">
            <AiWritten authored>{judge.reasoning.text}</AiWritten>
          </blockquote>
          {judge.reasoning.cut && <p className={styles.quiet}>{keptOf(judge.reasoning.cut)}</p>}
        </div>
      ) : <p className={styles.quiet}>{JUDGE_WORDS.noWords}</p>)}
      {judge?.model && <p className={styles.meta}>{judgedBy(judge.model)}</p>}
      {confidence !== null && <Confidence confidence={confidence} />}
      {judge?.checks && <Checks checks={judge.checks} />}
      {!judge && <p className={styles.quiet}>{note ?? JUDGE_WORDS.wordsNotRecorded}</p>}
    </div>
  );
}
