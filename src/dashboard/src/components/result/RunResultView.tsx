/**
 * What a run came to, on one screen: who won and by how much, why, the figure
 * it turned on drawn over the turns, the judge's scores and the two colonies.
 * It ends a run on Watch and opens the run's report, in the same order and the
 * same words.
 *
 * On the report the run plays in it: at a turn, that turn's words stand where
 * the reason does, and the lines and the colonies stand at that turn.
 *
 * @module paracosm/dashboard/result/RunResultView
 */
import { useId, useState, type ReactNode } from 'react';
import { sendEvent } from '../../analytics/send';
import { AiWritten } from '../shared/AiWritten';
import { GapChart } from './GapChart';
import { JudgeReasons, hasJudgeWords } from './JudgeReasons';
import { JudgeScores, readScores } from './JudgeScores';
import type { ResultNouns, TurnWords } from './result-words';
import type { ResultFigure, RunResult } from './run-result';
import styles from './RunResultView.module.scss';

export interface RunResultViewProps {
  result: RunResult;
  /** The result in one line, and the sentences that say why. */
  title: string;
  why: readonly string[];
  /** The figure the result is told on; null where the run recorded none. */
  figure: ResultFigure | null;
  nouns: ResultNouns;
  /** Whether a model wrote each leader's name. */
  authored: readonly [boolean, boolean];
  /** The judge's verdict where it judged these two; null where no judge did. */
  verdict: Record<string, unknown> | null;
  /** The heading's id and level: the page's own on the report, one under the tab's on Watch. */
  headingId: string;
  as?: 'h1' | 'h2';
  /** Keys at the end of the heading's row. */
  keys?: ReactNode;
  /** A line under the reason, such as the leader the visitor picked before the run. */
  note?: ReactNode;
  /** The turn on screen, in place of the whole run. */
  at?: { words: TurnWords; upTo: number } | null;
  /** Every turn's words, whose longest keeps the block's height while the run plays. */
  turnWords?: readonly TurnWords[];
  timeOf?: (turn: number) => string | undefined;
  onTurn?: (turn: number) => void;
  /** The lines and the bars draw themselves once. */
  draws?: boolean;
  /** What the verdict is copied as from under the judge's reasons. */
  copyAs?: 'text' | 'markdown';
  colonies?: ReactNode;
  /** A class for the block's own grid: how tall it stands on its page. */
  className?: string;
}

/** A turn's words as one line: "Turn 2: both plans fail. Aria Chen’s costs 7 months of food." */
export const turnLine = ({ turn, finding, line }: TurnWords): string => `Turn ${turn}: ${finding}.${line ? ` ${line}` : ''}`;

/** The most turns whose words are weighed for the block's height. */
const MOST_WEIGHED = 24;

export function RunResultView({ result, title, why, figure, nouns, authored, verdict, headingId, as: Heading = 'h2', keys, note, at = null, turnWords = [], timeOf, onTurn, draws = false, copyAs, colonies, className }: RunResultViewProps) {
  const [open, setOpen] = useState(false);
  const reasonsId = useId();
  const scores = readScores(verdict);
  const judged = verdict !== null && hasJudgeWords(verdict);
  const nameWritten = authored[0] || authored[1];
  const whole = why.join(' ');
  const reasonsKey = judged && <>{' '}<button type="button" className={styles.reasonsKey} aria-expanded={open} aria-controls={open ? reasonsId : undefined} onClick={() => {
    if (!open) sendEvent('watch_fold', { fold: 'judge' });
    setOpen(!open);
  }}>The judge’s reasons <span aria-hidden="true">{open ? '▴' : '▾'}</span></button></>;

  return (
    <div className={styles.root} data-at-turn={at?.words.turn} data-testid="run-result">
      <div className={[styles.result, className].filter(Boolean).join(' ')} data-scored={scores.length > 0 || undefined}>
        {/* Under a tablet's width the head's parts are the block's own, and the keys end it. */}
        <div className={styles.head}>
          <div className={styles.titleRow}>
            <Heading id={headingId} tabIndex={-1} className={styles.title}><AiWritten authored={nameWritten}>{title}</AiWritten></Heading>
            {keys && <div className={styles.titleKeys}>{keys}</div>}
          </div>
          <div className={styles.why}>
            {/* The longest of the turns' words holds the height, so nothing under them moves while the run plays. */}
            {onTurn && turnWords.length <= MOST_WEIGHED && turnWords.map(one => <span key={one.turn} className={styles.weight} data-words={turnLine(one)} aria-hidden="true" />)}
            <p data-testid="result-reason">
              <AiWritten authored={nameWritten}>{at ? turnLine(at.words) : whole}</AiWritten>{reasonsKey}
            </p>
          </div>
          {(note || open && verdict) && <div className={styles.more}>
            {note}
            {open && verdict && <JudgeReasons id={reasonsId} verdict={verdict} title={title} names={result.names} turns={result.turns.length} copyAs={copyAs} />}
          </div>}
        </div>
        {figure && <div className={styles.chart}>
          <GapChart figure={figure} names={result.names} authored={authored} nouns={nouns} alone={result.alone} timeOf={timeOf}
            upTo={at?.upTo} turn={at?.words.turn ?? null} onTurn={onTurn} draws={draws && !at} />
        </div>}
        {scores.length > 0 && <div className={styles.scores}><JudgeScores rows={scores} names={result.names} authored={authored} draws={draws} /></div>}
        {colonies && <div className={styles.colonies}>{colonies}</div>}
      </div>
    </div>
  );
}
