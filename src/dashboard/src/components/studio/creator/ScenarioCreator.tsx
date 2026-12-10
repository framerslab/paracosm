/**
 * Studio's scenario creator: a scenario file open for editing, checked
 * against Paracosm's scenario schema as the person types.
 *
 * This is the creator's first part (FEATURES.md, feature 6 of the round in
 * docs/design/studio-redesign-2026-12-06): the JSON as text and the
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
import { ProblemsList } from './ProblemsList.js';
import { checkScenarioText, problemCount, type ScenarioCheck, type ScenarioProblem } from './scenarioCheck.js';
import { scenarioTitleOf } from './scenarioShape.js';

/** How long after the last change the check runs. */
export const CHECK_DELAY_MS = 300;

/** Below this width the problems list folds under its heading and stands first while a problem stands. */
const PHONE_QUERY = '(max-width: 599.98px)';

export interface ScenarioCreatorProps {
  /** The scenario file's text as it was opened. */
  initialText: string;
  /** The name of the file it was opened from, shown until the scenario has a title. */
  filename: string;
  /** Leaves the creator for the tab's start. */
  onClose: () => void;
}

/**
 * The 0-based offsets of a 1-based line of `text`: where it starts and
 * where it ends, before its line break.
 */
export function lineOffsets(text: string, line: number): { start: number; end: number } {
  let start = 0;
  for (let n = 1; n < line; n += 1) {
    const next = text.indexOf('\n', start);
    if (next < 0) return { start: text.length, end: text.length };
    start = next + 1;
  }
  const end = text.indexOf('\n', start);
  return { start, end: end < 0 ? text.length : end };
}

/** The scenario creator, open on one scenario file. */
export function ScenarioCreator({ initialText, filename, onClose }: ScenarioCreatorProps): JSX.Element {
  const [text, setText] = React.useState(initialText);
  const [check, setCheck] = React.useState<ScenarioCheck>(() => checkScenarioText(initialText));
  const [inHand, setInHand] = React.useState<ScenarioProblem | null>(null);
  const field = React.useRef<HTMLTextAreaElement>(null);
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
    const area = field.current;
    if (!area) return;
    setInHand(problem);
    const { start, end } = lineOffsets(area.value, problem.line);
    area.focus({ preventScroll: true });
    area.setSelectionRange(start, end);
    // The line is brought into view: the text above it, laid out alone,
    // is as tall as the line is far down the field.
    const whole = area.value;
    area.value = whole.slice(0, start);
    const above = area.scrollHeight;
    area.value = whole;
    area.setSelectionRange(start, end);
    area.scrollTop = Math.max(0, above - area.clientHeight / 2);
    area.scrollIntoView({ block: 'nearest' });
  }, []);

  const count = check.problems.length;
  const title = scenarioTitleOf(check.value, filename);
  const lines = React.useMemo(() => text.split('\n').length, [text]);

  return (
    <div className={styles.creator} data-problems={count}>
      <section className={styles.head} aria-label="Scenario in the creator" tabIndex={-1} ref={head}>
        <button type="button" className={styles.back} onClick={onClose}>
          <span aria-hidden="true">← </span>Open another file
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
          <label className={styles.jsonLabel} htmlFor="scenario-json">
            Scenario JSON
          </label>
          <textarea
            id="scenario-json"
            ref={field}
            className={styles.jsonField}
            value={text}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            translate="no"
            aria-invalid={count > 0}
            aria-describedby="scenario-json-foot"
            onChange={event => setText(event.target.value)}
          />
          <p id="scenario-json-foot" className={styles.jsonFoot}>
            {`${lines.toLocaleString('en-US')} ${lines === 1 ? 'line' : 'lines'}`}
          </p>
        </div>
        <div id="scenario-problems" ref={problemsAnchor} className={styles.problemsSlot}>
          <ProblemsList problems={check.problems} inHand={inHand} onGo={goTo} folds={phone} />
        </div>
      </div>
    </div>
  );
}
