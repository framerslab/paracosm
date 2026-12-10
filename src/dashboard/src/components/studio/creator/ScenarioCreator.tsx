/**
 * Studio's scenario creator: a scenario file open for editing, checked
 * against Paracosm's scenario schema as the person types.
 *
 * This is the creator's first part (FEATURES.md, features 5 and 6 of the
 * round in docs/design/studio-redesign-2026-12-06): the JSON pane and the
 * problems list under it. The check runs in the page 300 ms after the last
 * change, with the schema the server checks a save and a compile with, and
 * lists each problem by its field, its line and that line quoted. A press
 * on a problem puts the caret on its line.
 *
 * @module paracosm/dashboard/studio/creator/ScenarioCreator
 */
import * as React from 'react';
import styles from './ScenarioCreator.module.scss';
import { useMediaQuery } from '../../viz/grid/useMediaQuery.js';
import { JsonPane, type JsonPaneHandle } from './JsonPane.js';
import { ProblemsList } from './ProblemsList.js';
import { checkScenarioText, problemCount, type ScenarioCheck, type ScenarioProblem } from './scenarioCheck.js';
import { scenarioTitleOf } from './scenarioShape.js';

/** How long after the last change the check runs. */
export const CHECK_DELAY_MS = 300;

/** Below this width the problems list folds under its heading and stands first while a problem stands. */
const PHONE_QUERY = '(max-width: 599.98px)';

/** The scenario file the creator opens with, its name and how it is closed. */
export interface ScenarioCreatorProps {
  /** The scenario file's text as it was opened. */
  initialText: string;
  /** What the head shows until the scenario has a title: the name of the file it was opened from. */
  filename: string;
  /** Leaves the creator for the tab's start. */
  onClose: () => void;
}

/** The scenario creator, open on one scenario file. */
export function ScenarioCreator({ initialText: opened, filename, onClose }: ScenarioCreatorProps): JSX.Element {
  // A file with CR-only line ends opens with LF ones, so the field, the drawn lines and the check read one text.
  const initialText = opened.replace(/\r(?!\n)/g, '\n');
  const [text, setText] = React.useState(initialText);
  const [check, setCheck] = React.useState<ScenarioCheck>(() => checkScenarioText(initialText));
  const [inHand, setInHand] = React.useState<ScenarioProblem | null>(null);
  const pane = React.useRef<JsonPaneHandle>(null);
  const head = React.useRef<HTMLElement>(null);
  const problemsAnchor = React.useRef<HTMLDivElement>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const checkedText = React.useRef(initialText);

  // The check follows the text by 300 ms, so it never runs on each key.
  React.useEffect(() => {
    if (text === checkedText.current) return;
    const timer = window.setTimeout(() => {
      checkedText.current = text;
      setCheck(checkScenarioText(text));
      setInHand(null);
    }, CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  // The creator takes the focus when it opens, as the loaded bar of a bundle does.
  React.useLayoutEffect(() => {
    head.current?.focus({ preventScroll: true });
  }, []);

  const goTo = React.useCallback((problem: ScenarioProblem) => {
    setInHand(problem);
    pane.current?.goToLine(problem.line);
  }, []);

  const count = check.problems.length;
  const title = scenarioTitleOf(check.value, filename);

  return (
    <div className={styles.creator} data-problems={count}>
      <section className={styles.head} aria-label="Scenario in the creator" tabIndex={-1} ref={head}>
        <button type="button" className={styles.back} onClick={onClose}>
          <span aria-hidden="true">← </span>All scenarios
        </button>
        <div className={styles.titleBlock}>
          <h2 className={styles.title} translate="no">{title}</h2>
          <p className={styles.statusLine}>
            {count > 0 ? (
              <a
                href="#scenario-problems"
                className={styles.statusLink}
                onClick={(event) => {
                  event.preventDefault();
                  const list = problemsAnchor.current?.querySelector<HTMLElement>('[role="listbox"]') ?? problemsAnchor.current?.querySelector<HTMLElement>('button');
                  list?.focus();
                  problemsAnchor.current?.scrollIntoView({ block: 'nearest' });
                }}
              >
                <span aria-hidden="true">⚠ </span>{problemCount(count)}
              </a>
            ) : problemCount(0)}
          </p>
        </div>
      </section>

      <div className={styles.work} data-problems-first={(phone && count > 0) || undefined}>
        <div className={styles.jsonPane}>
          <JsonPane ref={pane} text={text} onChange={setText} check={check} phone={phone} />
        </div>
        <div id="scenario-problems" ref={problemsAnchor} className={styles.problemsSlot}>
          <ProblemsList problems={check.problems} inHand={inHand} onGo={goTo} folds={phone} />
        </div>
      </div>
    </div>
  );
}
