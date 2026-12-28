import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { sendEvent } from '../../analytics/send';
import { writeClipboardText } from '../../hooks/writeClipboardText';
import { AiWritten, isAiWritten } from '../shared/AiWritten';
import { pickShownOnce, type PickSide } from '../quickstart/first-screen/runPick';
import { pickLine } from './pick-line';
import { isJudgedPairVerdict, statLeader } from './verdict-stats';
import { VerdictKeys, type VerdictNext } from './VerdictKeys';
import styles from './PairVerdict.module.scss';

const dimensions = [
  ['survival', 'Survival'], ['prosperity', 'Prosperity'], ['morale', 'Morale'], ['innovation', 'Innovation'],
] as const;

type ComparisonRow = { label: string; a?: number | string; b?: number | string };

interface PairVerdictProps {
  verdict: Record<string, unknown> | null;
  names: readonly [string, string];
  authoredNames: readonly [boolean, boolean];
  fictionNote?: string;
  turns: number;
  arrived: number;
  lastFigures: readonly ComparisonRow[];
  grid?: ReactNode;
  figures?: ReactNode;
  /** The run's trace, which stays after the verdict so a reader can go back to any source or tool. */
  trace?: ReactNode;
  pending?: boolean;
  onReport: () => void;
  onAllTurns: () => void;
  /** What the two keys that go on from the run do. */
  next: VerdictNext;
  /** The leader the visitor picked on Run before this run, by place, and the run's key; null for a run with no pick. */
  pick?: { runKey: string; side: PickSide } | null;
  /**
   * The verdict comes in by playback (the last turn played into it), so it
   * enters as the run's reveal; opened on the verdict, it shows at once.
   */
  reveal?: boolean;
}

/**
 * True for a pair's verdict: `mode` is "pair", or `mode` is absent (a
 * verdict recorded before verdicts named their mode) and `winner` is "A",
 * "B" or "tie". A single run's verdict without `mode` that carries one of
 * those winners reads as a pair's, so a caller checks the run's leaders too.
 */
export function isPairVerdict(verdict: Record<string, unknown> | null | undefined): boolean {
  return verdict?.mode === 'pair' || verdict?.mode === undefined &&
    (verdict?.winner === 'A' || verdict?.winner === 'B' || verdict?.winner === 'tie');
}

/**
 * The verdict's outcome line: "A tie." on a tie; otherwise "<name> wins.",
 * with the name from the verdict's `winnerName`, then the winning place's
 * name in `names` (place 2 for winner "B", place 1 otherwise), then "The winner".
 */
export function pairOutcome(verdict: Record<string, unknown>, names?: readonly [string, string]): string {
  if (verdict.winner === 'tie') return 'A tie.';
  const name = typeof verdict.winnerName === 'string' && verdict.winnerName.trim();
  return `${name || names?.[verdict.winner === 'B' ? 1 : 0] || 'The winner'} wins.`;
}

function words(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : '';
}

function scoreOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 10 ? value : undefined;
}

function Comparison({ title, names, authoredNames, rows, scored = false }: {
  title: string;
  names: PairVerdictProps['names'];
  authoredNames: PairVerdictProps['authoredNames'];
  rows: readonly ComparisonRow[];
  scored?: boolean;
}) {
  return (
    <table aria-label={title} className={styles.table}>
      <thead>
        <tr>
          <th scope="col" data-type-role="label">{scored ? "out of 10" : title}</th>
          {names.map((name, index) => <th key={index} scope="col" data-type-role="leader-name">
            <AiWritten authored={authoredNames[index]}>{name}</AiWritten>
          </th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ label, a, b }) => {
          const higher = scored && typeof a === 'number' && typeof b === 'number' ? statLeader(a, b) : null;
          return <tr key={label}>
            <th scope="row" data-type-role="label">{label}</th>
            {([['a', a], ['b', b]] as const).map(([side, value]) => <td key={side} data-type-role="figure">
              {value ?? '–'}{higher === side && <> <span aria-hidden="true" className={styles.higher} /><span className="sr-only">higher</span></>}
            </td>)}
          </tr>;
        })}
      </tbody>
    </table>
  );
}

/**
 * A pair's verdict at the end of Watch. With `pending`, it says the verdict
 * is on its way and shows nothing else. Otherwise it shows the outcome and
 * the fiction note, and for a judged verdict (winner "A", "B" or "tie") the
 * headline, the split with its deciding turn (shown when it is a whole turn
 * from 1 to `turns`), the scores and the judge's model; an unjudged run shows
 * `lastFigures`. `grid` and `figures` render beside it, and "Read all N turns
 * at once" appears once `arrived` is 2 or more. A run the visitor made a pick
 * for says under the outcome whether the judge chose the same leader.
 */
export function PairVerdict({ verdict, names, authoredNames, fictionNote, turns, arrived, lastFigures, grid, figures, trace, pending, onReport, onAllTurns, next, pick = null, reveal = false }: PairVerdictProps) {
  const [open, setOpen] = useState(false);
  // Read once, as the verdict comes on screen: a later change of the playhead replays nothing.
  const [revealing] = useState(reveal);
  const [copyResult, setCopyResult] = useState<'copied' | 'refused' | null>(null);
  const copyPress = useRef(0);
  const copyTimer = useRef<number | undefined>(undefined);
  const reasonId = useId();
  useEffect(() => () => {
    copyPress.current += 1;
    window.clearTimeout(copyTimer.current);
  }, []);

  // The pick this run took from Run, against the winner the judge named.
  const picked = pick && !pending ? pickLine(pick.side, verdict, names) : null;
  const pickedRun = pick?.runKey;
  const matched = picked?.matched;
  useEffect(() => {
    if (pickedRun !== undefined && matched !== undefined && pickShownOnce(pickedRun)) {
      sendEvent('watch_pick_shown', { matched: matched ? 'true' : 'false' });
    }
  }, [pickedRun, matched]);

  if (pending) {
    return <section aria-label="Verdict" className={styles.pending}>
      <p className={styles.pendingOutcome}>The verdict is on its way.</p>
    </section>;
  }

  const judged = isJudgedPairVerdict(verdict);
  const outcome = judged && verdict ? pairOutcome(verdict, names) : 'No verdict came back for this run.';
  const outcomeAuthored = verdict?.winner !== 'tie' && (isAiWritten(verdict ?? undefined, 'winnerName') || authoredNames[verdict?.winner === 'B' ? 1 : 0]);
  const headline = words(verdict?.headline);
  const summary = words(verdict?.summary);
  const divergence = words(verdict?.keyDivergence);
  const reasoning = words(verdict?.reasoning);
  const model = words(verdict?.verdictModel);
  const decidingTurn = verdict?.decidingTurn;
  const turn = typeof decidingTurn === 'number' && Number.isInteger(decidingTurn) && decidingTurn >= 1 && decidingTurn <= turns
    ? decidingTurn : null;
  const scores = verdict?.scores as Partial<Record<'a' | 'b', Record<string, unknown>>> | undefined;
  const rows = dimensions.map(([axis, label]) => ({ label, a: scoreOf(scores?.a?.[axis]), b: scoreOf(scores?.b?.[axis]) }));

  async function copy() {
    const press = ++copyPress.current;
    window.clearTimeout(copyTimer.current);
    setCopyResult(null);
    const text = [
      outcome, headline, summary,
      divergence && `Where they split${turn === null ? '' : ` (turn ${turn})`}: ${divergence}`,
      `Scores out of 10, ${names[0]} then ${names[1]}:`,
      ...rows.map(({ label, a, b }) => `${label}: ${a ?? '–'}, ${b ?? '–'}`),
    ].filter(Boolean).join('\n');
    let result: 'copied' | 'refused';
    try {
      await writeClipboardText(text);
      result = 'copied';
    } catch {
      result = 'refused';
    }
    sendEvent('watch_copy', { result });
    if (copyPress.current !== press) return;
    setCopyResult(result);
    if (result === 'copied') copyTimer.current = window.setTimeout(() => setCopyResult(null), 3000);
  }

  return (
    <section aria-label="Verdict" className={styles.verdict} data-judged={judged} data-reveal={revealing || undefined}>
      <div className={styles.outcomeBlock}>
        <h2 id="watch-verdict-outcome" tabIndex={-1} className={styles.outcome} data-type-role="outcome">
          {!judged && <span className={styles.warning} aria-hidden="true">⚠ </span>}
          <AiWritten authored={judged && outcomeAuthored}>{outcome}</AiWritten>
        </h2>
        {picked && <p data-type-role="body" data-testid="pick-line">
          <AiWritten authored={authoredNames[0] || authoredNames[1]}>{picked.words}</AiWritten>
        </p>}
        {fictionNote && <p data-type-role="quiet">{fictionNote}</p>}
      </div>
      {judged && <>
        {(headline || summary) && <div className={styles.narrative}>
          {headline && <h3 data-type-role="headline"><AiWritten authored>{headline}</AiWritten></h3>}
          {summary && <p data-type-role="body"><AiWritten authored>{summary}</AiWritten></p>}
        </div>}
        {divergence && <div className={styles.split}>
          <h3 data-type-role="section-heading">Where they split</h3>
          <p data-type-role="decision">
            {turn !== null && <span data-type-role="label" className={styles.turnLabel}>TURN {turn}</span>}
            <AiWritten authored>{divergence}</AiWritten>
          </p>
        </div>}
      </>}
      <div className={styles.evidence}>
        <Comparison title={judged ? 'Scores' : 'Final figures'} names={names} authoredNames={authoredNames}
          rows={judged ? rows : lastFigures} scored={judged} />
        {judged && <div className={styles.attribution}>
          {model && <span data-type-role="quiet">Judged by <code data-type-role="label">{model}</code></span>}
        </div>}
      </div>
      {judged && reasoning && <div className={styles.reasoning}>
        <button type="button" className={styles.quietKey} aria-expanded={open} aria-controls={reasonId} onClick={() => {
          if (!open) sendEvent('watch_fold', { fold: 'judge' });
          setOpen(!open);
        }}>How the judge reasoned <span aria-hidden="true">{open ? '▴' : '▾'}</span></button>
        <p id={reasonId} hidden={!open} data-type-role="body"><AiWritten authored>{reasoning}</AiWritten></p>
      </div>}
      {(grid || figures) && <div className={styles.colonies}>{grid}{figures}</div>}
      {trace && <div className={styles.trace}>{trace}</div>}
      <VerdictKeys {...next}
        before={<button type="button" className={styles.reportKey} data-read-exception="primary-key-label" onClick={() => {
          sendEvent('watch_report_open', { from: 'verdict' });
          onReport();
        }}>See the full report</button>}
        after={<>
          {judged && <button type="button" className={styles.copyKey} onClick={() => { void copy(); }}>Copy the verdict</button>}
          {arrived >= 2 && <button type="button" className={styles.quietKey} onClick={onAllTurns}>Read all {arrived} turns at once</button>}
        </>}>
        {judged && <p role="status" aria-label="Verdict copy result" data-type-role="quiet">
          {copyResult === 'copied' ? 'The verdict was copied as text.'
            : copyResult === 'refused' ? 'The browser refused to copy the verdict.' : null}
        </p>}
      </VerdictKeys>
    </section>
  );
}
