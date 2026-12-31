/**
 * The scenario line while the scenario and whose keys a run uses are on
 * their way: the three steps, which wait for nothing, and a bar in place of
 * every other word, in the line's own boxes. The steps and the block that
 * holds the figures are the line's own parts. Pure, for the Run tab's
 * placeholder as well.
 *
 * @module paracosm/dashboard/quickstart/first-screen/ScenarioLineWaiting
 */
import { Fragment, type ReactNode } from 'react';
import { WordShape } from '../../shared/WordShape';
import { CHANGE_FIGURES, GO_WRITE, LOADING_NAME, LOADING_PREMISE, NBSP, READ_WHOLE_SCENARIO, countOf, scenarioSentences } from './words';
import pickerStyles from './ScenarioPicker.module.scss';
import styles from './ScenarioLine.module.scss';

/** The figures the bars are drawn over: a scenario's own, about as long as any run's. */
const FIGURES = [countOf(100, 'person', 'people'), countOf(5, 'department', 'departments'), countOf(6, 'turn', 'turns'), `up to 2${NBSP}events a turn`] as const;

/** The demo's line the bars are drawn over, about as long as any scenario's. */
const CAP = 'The demo runs 30 of 100 colonists and 3 of 5 departments for 6 turns.';

/** How a run is made, in three numbered steps. */
export function HowToRun() {
  return (
    <ol className={styles.steps} aria-label="How to run a scenario" data-text="body">
      <li>Pick a scenario above, or write your own and press Compile.</li>
      <li>Choose who leads.</li>
      <li>Press Start, watch the run on Watch, and read the Report.</li>
    </ol>
  );
}

/**
 * The figures, Change and the line under them, in one grid: Change stands at
 * the figures' end where they have room for it, and at that line's end on a
 * phone, so it never takes a row of its own.
 */
export function FiguresBlock({ figures, change, form, cap }: { figures: ReactNode; change: ReactNode; form?: ReactNode; cap: ReactNode }) {
  return (
    <div className={styles.run}>
      <div className={styles.runGrid}>
        {figures}
        {change}
        {form}
        {cap}
      </div>
    </div>
  );
}

/** The scenario's premise and the key's line under it, as bars. */
export function PromptShape() {
  return (
    <p className={pickerStyles.prompt} aria-hidden="true">
      <span className={`${pickerStyles.promptText} ${pickerStyles.promptShape}`}><WordShape words={LOADING_PREMISE} /></span>
      <span className={pickerStyles.readLabel}><WordShape words={READ_WHOLE_SCENARIO} /></span>
    </p>
  );
}

/** The line's two parts, inside its section. `write` keeps the place of the key that goes to the brief. */
export function ScenarioLineWaiting({ size = 2, write = true }: { size?: number; write?: boolean }) {
  return (
    <>
      <div className={styles.title} aria-hidden="true">
        <div className={pickerStyles.picker}>
          <div className={pickerStyles.entrances} data-row="scenario entrances">
            <div className={pickerStyles.anchor}>
              <div className={pickerStyles.control} data-chooses="true" data-off="true" data-placeholder-box="run-scenario">
                <p className={`${styles.heading} ${pickerStyles.name}`}><WordShape words={LOADING_NAME} /></p>
              </div>
            </div>
            {write && <span className={`${pickerStyles.writeOwn} ${pickerStyles.writeOwnShape}`}><WordShape words={GO_WRITE} /></span>}
          </div>
          <PromptShape />
        </div>
      </div>
      <div className={styles.body}>
        <HowToRun />
        <p className={styles.sentences} aria-hidden="true"><WordShape words={scenarioSentences({ n: size, turns: 6, atLimit: false })} /></p>
        {/* Change and the line under the figures hold their room for every payer, so nothing moves when the words come. */}
        <FiguresBlock
          figures={(
            <p className={styles.figures}>
              <span className={styles.cells} aria-hidden="true">
                {FIGURES.map((part, i) => (
                  <Fragment key={part}>
                    {i > 0 && <span className={styles.dot}> · </span>}
                    <span className={styles.cell}><WordShape words={part} /></span>
                  </Fragment>
                ))}
              </span>
            </p>
          )}
          change={<span className={`${styles.change} ${styles.changeShape}`} aria-hidden="true"><WordShape words={CHANGE_FIGURES} /></span>}
          cap={<p className={styles.cap} aria-hidden="true" data-testid="scenario-demo-cap-shape"><WordShape words={CAP} /></p>}
        />
      </div>
    </>
  );
}
