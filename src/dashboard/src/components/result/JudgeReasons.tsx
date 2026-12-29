/**
 * The judge's own words on a run: its headline and summary, where it says the
 * two split, its reasoning whole, which model judged, and a key that copies the
 * verdict, as text on Watch and as markdown on the report. It opens in place
 * under the result's reason.
 *
 * @module paracosm/dashboard/result/JudgeReasons
 */
import { useEffect, useRef, useState } from 'react';
import { sendEvent } from '../../analytics/send';
import { writeClipboardText } from '../../hooks/writeClipboardText';
import { AiWritten } from '../shared/AiWritten';
import { verdictMarkdown } from '../sim/VerdictCard';
import { readScores, scoreWords } from './JudgeScores';
import styles from './RunResultView.module.scss';

const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** The judge's written parts of a verdict, each '' where it wrote none. */
export function judgeWords(verdict: Record<string, unknown> | null | undefined, turns: number) {
  const deciding = verdict?.decidingTurn;
  return {
    headline: words(verdict?.headline),
    summary: words(verdict?.summary),
    split: words(verdict?.keyDivergence),
    /** The turn the judge names for the split, where the run has it. */
    turn: typeof deciding === 'number' && Number.isInteger(deciding) && deciding >= 1 && deciding <= turns ? deciding : null,
    reasoning: words(verdict?.reasoning),
    model: words(verdict?.verdictModel),
  };
}

/** Whether a verdict holds words of the judge's to open. */
export function hasJudgeWords(verdict: Record<string, unknown> | null | undefined): boolean {
  const said = judgeWords(verdict, 0);
  return Boolean(said.headline || said.summary || said.split || said.reasoning);
}

/** The verdict as text, for the copy key: the page's own headline, the judge's words and its scores by name. */
export function verdictText(verdict: Record<string, unknown>, title: string, names: readonly [string, string], turns: number): string {
  const said = judgeWords(verdict, turns);
  const scores = readScores(verdict);
  return [
    `${title}.`, said.headline, said.summary,
    said.split && `Where they split${said.turn === null ? '' : `, turn ${said.turn}`}: ${said.split}`,
    said.reasoning,
    scores.length > 0 && `The judge’s scores out of 10, ${names[0]} then ${names[1]}:`,
    ...scores.map(({ label, values }) => `${label}: ${scoreWords(values[0])}, ${scoreWords(values[1])}`),
  ].filter(Boolean).join('\n');
}

export function JudgeReasons({ id, verdict, title, names, turns, copyAs = 'text', text, told }: {
  id: string;
  verdict: Record<string, unknown>;
  /** The result's headline, which opens the copied text. */
  title: string;
  names: readonly [string, string];
  /** How many turns the run has, for the turn the judge names. */
  turns: number;
  copyAs?: 'text' | 'markdown';
  /** What the copy key copies, for a verdict on more than two leaders. */
  text?: string;
  /** The judge's part the page has already said over these. */
  told?: 'summary';
}) {
  const said = judgeWords(verdict, turns);
  const [copied, setCopied] = useState<'copied' | 'refused' | null>(null);
  const press = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => {
    press.current += 1;
    window.clearTimeout(timer.current);
  }, []);
  async function copy() {
    const mine = ++press.current;
    window.clearTimeout(timer.current);
    setCopied(null);
    let result: 'copied' | 'refused';
    try {
      await writeClipboardText(text ?? (copyAs === 'markdown' ? verdictMarkdown(verdict) : verdictText(verdict, title, names, turns)));
      result = 'copied';
    } catch {
      result = 'refused';
    }
    sendEvent('watch_copy', { result });
    if (press.current !== mine) return;
    setCopied(result);
    if (result === 'copied') timer.current = window.setTimeout(() => setCopied(null), 3000);
  }
  return (
    <div id={id} className={styles.reasons} data-testid="judge-reasons">
      {said.headline && <p className={styles.reasonsLead}><AiWritten authored>{said.headline}</AiWritten></p>}
      {said.summary && told !== 'summary' && <p><AiWritten authored>{said.summary}</AiWritten></p>}
      {said.split && <p>
        <strong>Where they split{said.turn === null ? '' : `, turn ${said.turn}`}: </strong><AiWritten authored>{said.split}</AiWritten>
      </p>}
      {said.reasoning && <p className={styles.reasoning}><AiWritten authored>{said.reasoning}</AiWritten></p>}
      <div className={styles.reasonsFoot}>
        <button type="button" className={styles.edgeKey} onClick={() => { void copy(); }}>Copy the verdict{copyAs === 'markdown' && ' as markdown'}</button>
        {said.model && <span>Judged by {said.model}</span>}
        <span role="status" aria-label="Verdict copy result">
          {copied === 'copied' ? `The verdict was copied as ${copyAs}.` : copied === 'refused' ? 'The browser refused to copy the verdict.' : null}
        </span>
      </div>
    </div>
  );
}
