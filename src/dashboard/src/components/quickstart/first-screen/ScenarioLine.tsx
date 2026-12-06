/**
 * The scenario line, the first block of the Run tab: the scenario dropdown
 * holds the scenario's name, the page's one h1,
 * with the scenario's prompt under it; the sentences that say what the runs
 * share and what differs, what Start does and what ends the run; and one
 * line of the run's figures. On the host's keys the figures are the
 * scenario's own, as the home page's row and its brief state them, and
 * where the hosted demo runs fewer people, departments or turns one line
 * under them says so ("The demo runs 30 of 100 colonists and 3 of 5
 * departments for 6 turns."). On the visitor's key or a self-hosted server
 * they are the figures the run will use.
 *
 * Until GET /scenario has answered, and the server has said whose keys a
 * free run uses, the block draws shapes of its final size, so the page never
 * paints the fallback scenario's name and the words replace the shapes
 * without moving anything. A scenario that did not load is said beside the
 * broken-link mark with a Try now key, while the page keeps asking.
 *
 * While no free run is left on the host's keys and Start is replaced, the
 * middle sentence, which names Start, is left out: the limit is said once,
 * with the key that takes Start's place.
 *
 * @module paracosm/dashboard/quickstart/first-screen/ScenarioLine
 */
import { Fragment, useState } from 'react';
import { useScenarioContext, useScenarioLoad, useScenarioReady } from '../../../App';
import { BrokenLinkMark } from './marks';
import { ScenarioPicker, ScenarioPickerShape, type ScenarioPickerProps } from './ScenarioPicker';
import {
  effectiveDepartments,
  effectivePeople,
  effectiveTurns,
  eventsPerTurn,
  figureParts,
  figuresSpoken,
  payer,
  scenarioFigures,
  readLaunchSettings,
  safeLocalStorage,
  type RunFigures,
} from './effectiveLaunch';
import { useOnline } from './useOnline';
import { noFreeRunLeft, useServerFacts } from './useServerFacts';
import {
  DEMO_RUNS_WHOLE,
  OWN_KEY_RUNS,
  SERVER_KEYS_RUNS,
  demoCapLine,
  scenarioError,
  scenarioOffline,
  scenarioSentences,
  tryNow,
  trying as tryingWords,
} from './words';
import styles from './ScenarioLine.module.scss';

/** The figures the loading shapes are drawn over: a scenario's own, about as long as any run's. */
const LOADING_FIGURES: RunFigures = { people: 100, departments: 5, turns: 6, events: 2 };

/** The demo's line the loading shapes are drawn over, about as long as any scenario's. */
const LOADING_CAP = 'The demo runs 30 of 100 colonists and 3 of 5 departments for 6 turns.';

/** The figures as a grid of cells on a phone and one line from the tablet up, read as one sentence. */
function Figures({ figures, loading }: { figures: RunFigures; loading: boolean }) {
  const parts = figureParts(figures);
  const cells = (
    <span className={styles.cells} aria-hidden="true" data-testid={loading ? undefined : 'scenario-figures'}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && <span className={styles.dot}> · </span>}
          {loading
            ? <span className={styles.cell}><span className={styles.shape} data-shape>{part}</span></span>
            : <span className={styles.cell} data-figure>{part}</span>}
        </Fragment>
      ))}
    </span>
  );
  return (
    <p className={styles.figures}>
      {!loading && <span className="sr-only">{figuresSpoken(figures)}</span>}
      {cells}
    </p>
  );
}

export interface ScenarioLineProps {
  /** How many leaders the run takes: a pair ends in a verdict, 3 to 300 in a report. */
  size?: number;
  /** True from Start's press until the run opens or fails: the dropdown loads no other scenario. */
  locked?: boolean;
  onWrite?: () => void;
  /** Told the scenario on screen and its own text, for the brief section: the dropdown's. */
  onLoaded?: ScenarioPickerProps['onLoaded'];
  /** Told a chosen scenario's name before the page loads it: the dropdown's. */
  onChosen?: ScenarioPickerProps['onChosen'];
}

export function ScenarioLine({ size = 2, locked = false, onWrite, onLoaded, onChosen }: ScenarioLineProps) {
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const { failed, retryNow } = useScenarioLoad();
  const facts = useServerFacts();
  const online = useOnline();
  const [retrying, setRetrying] = useState(false);

  // Read on each render: the Settings tab may have saved a key since.
  const settings = readLaunchSettings(safeLocalStorage());
  const who = payer(facts, settings.overrides);
  // Whose keys a run uses is known once the visitor holds a key or the server has said whether it is the hosted demo.
  const payerKnown = who === 'own' || facts.adminConfig.status !== 'loading';
  const figuresKnown = who === 'own' || typeof facts.adminConfig.hostedDemo === 'boolean';

  const guide = (
    <ol className={styles.steps} aria-label="How to run a scenario" data-text="body">
      <li>Pick a scenario above, or write your own and press Compile.</li>
      <li>Choose who leads.</li>
      <li>Press Start, watch the run on Watch, and read the Report.</li>
    </ol>
  );

  if (!ready && failed) {
    const press = () => {
      if (retrying) return;
      setRetrying(true);
      void retryNow().finally(() => setRetrying(false));
    };
    return (
      <section className={styles.line} data-testid="scenario-line">
        <div className={styles.body}>
          <div className={styles.failure}>
            <BrokenLinkMark className={styles.brokenLink} />
            <p role="status" className={styles.failureText} data-text="body">
              {online ? scenarioError : scenarioOffline}
            </p>
            <button
              type="button"
              className={styles.tryNow}
              onClick={press}
              aria-disabled={retrying ? 'true' : undefined}
            >
              {retrying ? tryingWords : tryNow}
            </button>
          </div>
          {guide}
        </div>
      </section>
    );
  }

  if (!ready || !payerKnown) {
    return (
      <section className={styles.line} data-testid="scenario-line" aria-busy="true" data-loading>
        <div className={styles.title} aria-hidden="true">
          <ScenarioPickerShape
            headingClassName={styles.heading}
            shapeClassName={styles.shape}
            showWrite={onWrite !== undefined}
            words={scenarioSentences({ n: size, turns: LOADING_FIGURES.turns, atLimit: false })}
          />
        </div>
        <div className={styles.body}>
          {guide}
          <p className={styles.sentences} aria-hidden="true">
            <span className={styles.shape} data-shape>
              {scenarioSentences({ n: size, turns: LOADING_FIGURES.turns, atLimit: false })}
            </span>
          </p>
          <Figures figures={LOADING_FIGURES} loading />
          {/* The line under the figures holds its room for every payer, so nothing moves when the words come. */}
          <p className={styles.cap} aria-hidden="true" data-testid="scenario-demo-cap-shape">
            <span className={styles.shape} data-shape>{LOADING_CAP}</span>
          </p>
        </div>
      </section>
    );
  }

  const turns = effectiveTurns(facts, scenario, settings, who);
  const atLimit = who === 'host' && noFreeRunLeft(facts);
  const runs: RunFigures = {
    people: effectivePeople(facts, scenario, who),
    departments: effectiveDepartments(facts, scenario, who),
    turns,
    events: eventsPerTurn(scenario),
  };
  // On the host's keys the line states the scenario's own figures, and the demo's caps are said once under it.
  const own = scenarioFigures(scenario);
  const figures = who === 'host' ? own : runs;
  const capped = who === 'host'
    ? demoCapLine({
      noun: scenario.labels.populationNoun || 'people',
      people: { run: runs.people, own: own.people },
      departments: runs.departments !== undefined && own.departments !== undefined ? { run: runs.departments, own: own.departments } : undefined,
      turns: { run: runs.turns, own: own.turns },
    })
    : null;
  return (
    <section className={styles.line} data-testid="scenario-line">
      <div className={styles.title}>
        <ScenarioPicker headingClassName={styles.heading} locked={locked} onWrite={onWrite} onLoaded={onLoaded} onChosen={onChosen} />
      </div>
      <div className={styles.body}>
        {guide}
        <p className={styles.sentences} data-text="body" data-testid="scenario-sentences">
          {scenarioSentences({ n: size, turns, atLimit })}
        </p>
        {figuresKnown && <Figures figures={figures} loading={false} />}
        {figuresKnown && (
          <p className={styles.cap} data-text="body" data-testid="scenario-demo-cap">
            {who === 'host' ? (capped ?? DEMO_RUNS_WHOLE) : who === 'own' ? OWN_KEY_RUNS : SERVER_KEYS_RUNS}
          </p>
        )}
      </div>
    </section>
  );
}
