/**
 * The problems of the scenario in hand, as Studio's creator lists them:
 * the count and the schema it was checked against, then one row a problem
 * with its sentence over the line of JSON it stands on. A press on a row
 * goes to that line.
 *
 * @module paracosm/dashboard/studio/creator/ProblemsList
 */
import * as React from 'react';
import styles from './ScenarioCreator.module.scss';
import { MAX_PROBLEM_ROWS, problemCount, type ScenarioProblem } from './scenarioCheck.js';

/** The line that names what the scenario was checked against. */
export const CHECKED_AGAINST = "Checked against Paracosm's scenario schema.";

/** The problems list's check of the file and what a press of a problem asks the creator. */
export interface ProblemsListProps {
  /** Every problem, in the list's order. */
  problems: readonly ScenarioProblem[];
  /** The problem whose line the caret was last sent to, if any. */
  inHand: ScenarioProblem | null;
  /** Goes to a problem's line. */
  onGo: (problem: ScenarioProblem) => void;
  /** Below 600 px the heading opens and shuts the rows. */
  folds: boolean;
}

/** The sentence a screen reader says for a row: "Turns, line 32, at most 100". */
function spokenRow(problem: ScenarioProblem): string {
  if (problem.kind !== 'field') return problem.sentence;
  return `${problem.field}, line ${problem.line}, ${problem.rule}`;
}

/** The problems list under the JSON: its heading, then at most 50 rows and a count of the rest. */
export function ProblemsList({ problems, inHand, onGo, folds }: ProblemsListProps): JSX.Element {
  const rows = problems.slice(0, MAX_PROBLEM_ROWS);
  const more = problems.length - rows.length;
  const [open, setOpen] = React.useState(true);
  const [active, setActive] = React.useState(0);
  const list = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  const count = problemCount(problems.length);
  const shown = !folds || open;
  const activeIndex = Math.min(active, Math.max(0, rows.length - 1));

  // The row in hand is the row the arrow keys start from.
  React.useEffect(() => {
    const index = inHand ? problems.indexOf(inHand) : -1;
    if (index >= 0 && index < MAX_PROBLEM_ROWS) setActive(index);
  }, [inHand, problems]);

  const move = (next: number) => {
    const index = Math.max(0, Math.min(rows.length - 1, next));
    setActive(index);
    list.current?.querySelector<HTMLElement>(`[data-row="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  };

  // The count and the schema's line share the heading's row with the key that folds the rows.
  const heading = (
    <span className={styles.problemsHeadWords}>
      <span className={styles.problemCount} data-problems={problems.length}>
        {problems.length > 0 && <span aria-hidden="true">⚠ </span>}
        <span role="status" aria-live="polite" aria-atomic="true">{count}</span>
      </span>
      <span className={styles.checkedAgainst}>{CHECKED_AGAINST}</span>
    </span>
  );

  return (
    <section className={styles.problems} aria-label="Problems of this scenario" data-has-problems={problems.length > 0 || undefined}>
      <div className={styles.problemsHead}>
        {heading}
        {folds && rows.length > 0 && (
          <button
            type="button"
            className={styles.problemsFold}
            aria-expanded={open}
            aria-controls={`${id}-rows`}
            aria-label={open ? 'Hide the problems' : 'Show the problems'}
            onClick={() => setOpen(value => !value)}
          >
            {open ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {rows.length > 0 && shown && (
        <div
          ref={list}
          id={`${id}-rows`}
          role="listbox"
          aria-label="Problems"
          tabIndex={0}
          aria-activedescendant={`${id}-row-${activeIndex}`}
          className={styles.problemRows}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') move(activeIndex + 1);
            else if (event.key === 'ArrowUp') move(activeIndex - 1);
            else if (event.key === 'Home') move(0);
            else if (event.key === 'End') move(rows.length - 1);
            else if (event.key === 'Enter' || event.key === ' ') onGo(rows[activeIndex]);
            else return;
            event.preventDefault();
          }}
        >
          {rows.map((problem, index) => (
            <div
              key={`${problem.path}:${problem.line}:${problem.rule}`}
              id={`${id}-row-${index}`}
              role="option"
              aria-selected={index === activeIndex}
              aria-label={spokenRow(problem)}
              data-row={index}
              data-in-hand={problem === inHand || undefined}
              className={styles.problemRow}
              onClick={() => {
                setActive(index);
                onGo(problem);
              }}
            >
              <span className={styles.problemSentence}>{problem.sentence}</span>
              <code className={styles.problemQuote} translate="no">{problem.quote.trim() || ' '}</code>
            </div>
          ))}
        </div>
      )}
      {more > 0 && shown && (
        <p className={styles.problemsMore}>{`and ${more.toLocaleString('en-US')} more ${more === 1 ? 'problem' : 'problems'}`}</p>
      )}
    </section>
  );
}
