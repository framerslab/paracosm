/**
 * What a run of three leaders or more came to: who the judge ranked first and
 * why, or how a typical leader ended and who stands out where no judge ranked
 * them; the ranking; and where every leader stands on each figure. It opens
 * the run's report, and its first part stands at the run's end on Watch.
 *
 * @module paracosm/dashboard/result/CohortResult
 */
import { useId, useMemo, useState, type ReactNode } from 'react';
import { sendEvent } from '../../analytics/send';
import { AiWritten } from '../shared/AiWritten';
import { CohortRanking } from './CohortRanking';
import { cohortReason, readRanking, type Cohort } from './cohort';
import { JudgeReasons, judgeWords } from './JudgeReasons';
import { scoreWords } from './JudgeScores';
import { LeaderSpread } from './LeaderSpread';
import type { ResultNouns } from './result-words';
import styles from './CohortResult.module.scss';

/** The verdict as text, for the copy key: the page's headline, the judge's words and the ranking. */
export function rankingText(verdict: Record<string, unknown>, title: string): string {
  const said = judgeWords(verdict, 0);
  return [
    `${title}.`, said.headline, said.summary, said.split, said.reasoning,
    ...readRanking(verdict).map(one => `${one.rank}. ${one.name}: ${one.scores.map(scoreWords).join(', ')}${one.why ? `. ${one.why}` : ''}`),
  ].filter(Boolean).join('\n');
}

export function CohortResult({ title, verdict, cohort, nouns, headingId, as: Heading = 'h2', keys, note, children, marked, at, playing = false, authored }: {
  title: string;
  verdict: Record<string, unknown> | null | undefined;
  /** Every leader's figures; null where the page has another view of them. */
  cohort: Cohort | null;
  nouns: ResultNouns;
  headingId: string;
  as?: 'h1' | 'h2';
  /** Keys at the end of the heading's row. */
  keys?: ReactNode;
  /** A line under the reason. */
  note?: ReactNode;
  /** The report's choice of the two leaders it follows, over the figures. */
  children?: ReactNode;
  /** The places of the two leaders the page follows. */
  marked?: readonly [number, number];
  /** The turn on screen, by its place among the cohort's turns. */
  at?: number;
  /** The run is still under way. */
  playing?: boolean;
  /** Whether a model wrote each leader's name, by their place in the run; `cohort` says it where it is given. */
  authored?: readonly boolean[];
}) {
  const [open, setOpen] = useState(false);
  const reasonsId = useId();
  const ranking = useMemo(() => (verdict?.skipped ? [] : readRanking(verdict)), [verdict]);
  const reason = useMemo(() => (cohort ? cohortReason(cohort, nouns, playing).join(' ') : ''), [cohort, nouns, playing]);
  const wrote = cohort?.authored ?? authored ?? [];
  // An older file can hold the judge's words with no ranking left in it.
  const said = judgeWords(verdict?.mode === 'cohort' && !verdict.skipped ? verdict : null, 0);
  const more = said.headline || said.split || said.reasoning;
  return (
    <div className={styles.root} data-testid="cohort-result">
      <div className={styles.head}>
        <Heading id={headingId} tabIndex={-1} className={styles.title}><AiWritten authored={ranking.length > 0 && wrote[ranking[0].place] === true}>{title}</AiWritten></Heading>
        {keys && <div className={styles.keys}>{keys}</div>}
      </div>
      <p className={styles.why} data-testid="result-reason">
        <AiWritten authored={Boolean(said.summary) || wrote.some(Boolean)}>{said.summary || reason}</AiWritten>
        {more && verdict && <>{' '}<button type="button" className={styles.reasonsKey} aria-expanded={open} aria-controls={open ? reasonsId : undefined} onClick={() => {
          if (!open) sendEvent('watch_fold', { fold: 'judge' });
          setOpen(!open);
        }}>The judge’s reasons <span aria-hidden="true">{open ? '▴' : '▾'}</span></button></>}
      </p>
      {note}
      {open && verdict && <JudgeReasons id={reasonsId} verdict={verdict} title={title} names={['', '']} turns={0} text={rankingText(verdict, title)} told={said.summary ? 'summary' : undefined} />}
      <CohortRanking ranking={ranking} authored={wrote} />
      {cohort && cohort.figures.length > 0 && <div className={styles.compared}>
        <h2 className={styles.part}>How the {cohort.names.length} leaders compare</h2>
        <LeaderSpread cohort={cohort} nouns={nouns} marked={marked} at={at}>{children}</LeaderSpread>
      </div>}
    </div>
  );
}
