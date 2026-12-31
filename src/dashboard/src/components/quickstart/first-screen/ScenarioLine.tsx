/**
 * The scenario line, the first block of the Run tab: the scenario dropdown
 * holds the scenario's name, the page's one h1,
 * with the scenario's prompt under it; the sentences that say what the runs
 * share and what differs, what Start does and what ends the run; and one
 * line of the run's figures, with Change at its end, which opens the fields
 * they are set in (RunFiguresForm.tsx); an address with `focus=run-settings`
 * opens them too. A figure set there holds in this browser for the scenario,
 * and every word of the screen and Start read it at once. On the host's keys
 * the figures are the scenario's own, or the ones set, as the home page's row
 * and its brief state them, and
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
import { Fragment, useId, useState } from 'react';
import { useScenarioContext, useScenarioLoad, useScenarioReady } from '../../../App';
import { useScenarioLabels } from '../../../hooks/useScenarioLabels';
import { requestsRunSettingsFocus } from '../../../tab-routing';
import { BrokenLinkMark } from './marks';
import { FiguresBlock, HowToRun, ScenarioLineWaiting } from './ScenarioLineWaiting';
import { ScenarioPicker, type ScenarioPickerProps } from './ScenarioPicker';
import {
  DEFAULT_SEED,
  chosenFigures,
  effectiveDepartments,
  effectivePeople,
  effectiveTurns,
  eventsPerTurn,
  fewestPeople,
  figureParts,
  figuresSpoken,
  hostTurnCap,
  mostTurns,
  payer,
  scenarioFigures,
  readLaunchSettings,
  safeLocalStorage,
  type RunFigures,
} from './effectiveLaunch';
import { FIGURE_BOUNDS, FIGURE_KEYS, writeRunFigures, type ChosenFigures, type FigureKey } from './runFigures';
import { RunFiguresForm, type FigureField } from './RunFiguresForm';
import { useOnline } from './useOnline';
import { noFreeRunLeft, useServerFacts } from './useServerFacts';
import {
  CHANGE_FIGURES,
  CHANGE_FIGURES_SPOKEN,
  DEMO_RUNS_WHOLE,
  DONE,
  DONE_SPOKEN,
  FREE_RUNS_FIGURES,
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

/** The figures as a grid of cells on a phone and one line from the tablet up, read as one sentence. */
function Figures({ figures }: { figures: RunFigures }) {
  return (
    <p className={styles.figures}>
      <span className="sr-only">{figuresSpoken(figures)}</span>
      <span className={styles.cells} aria-hidden="true" data-testid="scenario-figures">
        {figureParts(figures).map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <span className={styles.dot}> · </span>}
            <span className={styles.cell} data-figure>{part}</span>
          </Fragment>
        ))}
      </span>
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
  /** Told a figure of the run was set or put back, once the browser holds it: the rest of the screen reads it there. */
  onFigures?: () => void;
}

export function ScenarioLine({ size = 2, locked = false, onWrite, onLoaded, onChosen, onFigures }: ScenarioLineProps) {
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const { failed, retryNow } = useScenarioLoad();
  const facts = useServerFacts();
  const online = useOnline();
  const [retrying, setRetrying] = useState(false);
  const labels = useScenarioLabels();
  const formId = useId();
  // An address that asks for the run's figures opens their fields, with the focus on the first once they are drawn.
  const [asked, setAsked] = useState(() => typeof window !== 'undefined' && requestsRunSettingsFocus(window.location.href));
  const [setting, setSetting] = useState(asked);

  // Read on each render: the Settings tab may have saved a key since.
  const settings = readLaunchSettings(safeLocalStorage());
  const who = payer(facts, settings.overrides);
  // Whose keys a run uses is known once the visitor holds a key or the server has said whether it is the hosted demo.
  const payerKnown = who === 'own' || facts.adminConfig.status !== 'loading';
  const figuresKnown = who === 'own' || typeof facts.adminConfig.hostedDemo === 'boolean';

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
          <HowToRun />
        </div>
      </section>
    );
  }

  if (!ready || !payerKnown) {
    return (
      <section className={styles.line} data-testid="scenario-line" aria-busy="true" data-loading>
        <ScenarioLineWaiting size={size} write={onWrite !== undefined} />
      </section>
    );
  }

  const turns = effectiveTurns(facts, scenario, settings, who);
  const atLimit = who === 'host' && noFreeRunLeft(facts);
  const chosen = chosenFigures(scenario.id, settings, who);
  const runs: RunFigures = {
    people: effectivePeople(facts, scenario, who, chosen),
    departments: effectiveDepartments(facts, scenario, who),
    turns,
    events: eventsPerTurn(scenario),
  };
  // On the host's keys the line states the scenario's own figures, or the ones set, and the demo's caps are said once under it.
  const own = scenarioFigures(scenario, chosen);
  const figures = who === 'host' ? own : runs;
  const capped = who === 'host'
    ? demoCapLine({
      noun: scenario.labels.populationNoun || 'people',
      people: { run: runs.people, own: own.people },
      departments: runs.departments !== undefined && own.departments !== undefined ? { run: runs.departments, own: own.departments } : undefined,
      turns: { run: runs.turns, own: own.turns },
    })
    : null;

  // The five fields: what each holds, what it can hold, and whether it is the visitor's. A figure a free run cuts back
  // to what it would run unset is no change.
  const { setup } = scenario;
  const unset = { ...settings, figures: { [scenario.id]: {} }, lastLaunch: null };
  const plain: ChosenFigures = {
    turns: effectiveTurns(facts, scenario, unset, who),
    timePerTurn: setup.defaultTimePerTurn,
    startTime: setup.defaultStartTime,
    population: effectivePeople(facts, scenario, who),
    seed: setup.defaultSeed ?? DEFAULT_SEED,
  };
  const now: ChosenFigures = { ...plain, ...chosen, turns, population: runs.people };
  const turnCap = who === 'host' ? hostTurnCap(facts) : undefined;
  const peopleCap = who === 'host' ? facts.adminConfig.demoCaps?.maxPopulation : undefined;
  const field = (key: FigureKey, label: string, more: Partial<FigureField> = {}): FigureField =>
    ({ label, value: now[key], changed: now[key] !== plain[key], bounds: FIGURE_BOUNDS[key], ...more });
  const fields: Record<FigureKey, FigureField> = {
    turns: field('turns', 'Turns', { bounds: { min: 1, max: turnCap ?? mostTurns(facts) }, held: turnCap !== undefined }),
    timePerTurn: field('timePerTurn', `${labels.Times} a turn`),
    startTime: field('startTime', `Start ${labels.time}`),
    population: field('population', labels.People, {
      bounds: { min: fewestPeople(scenario, who), max: peopleCap ?? FIGURE_BOUNDS.population.max }, held: peopleCap !== undefined,
    }),
    seed: field('seed', 'Seed'),
  };
  const keep = (figures: ChosenFigures) => {
    writeRunFigures(safeLocalStorage(), scenario.id, figures);
    onFigures?.();
  };
  /** Keeps one figure, or none where it is the scenario's own again. */
  const setFigure = (key: FigureKey, value: number | undefined) => {
    const { [key]: _was, ...others } = chosen;
    keep(value === undefined || value === plain[key] ? others : { ...others, [key]: value });
  };
  const changedAny = FIGURE_KEYS.some(key => fields[key].changed);

  return (
    <section className={styles.line} data-testid="scenario-line">
      <div className={styles.title}>
        <ScenarioPicker headingClassName={styles.heading} locked={locked} size={size} onWrite={onWrite} onLoaded={onLoaded} onChosen={onChosen} />
      </div>
      <div className={styles.body}>
        <HowToRun />
        <p className={styles.sentences} data-text="body" data-testid="scenario-sentences">
          {scenarioSentences({ n: size, turns, atLimit })}
        </p>
        {figuresKnown && (
          <FiguresBlock
            figures={<Figures figures={figures} />}
            change={(
              <button
                type="button"
                className={styles.change}
                aria-label={setting ? DONE_SPOKEN : CHANGE_FIGURES_SPOKEN}
                aria-expanded={setting}
                aria-controls={setting ? formId : undefined}
                onClick={() => {
                  setAsked(false);
                  setSetting(!setting);
                }}
              >
                {setting ? DONE : CHANGE_FIGURES}
              </button>
            )}
            form={setting && (
              <RunFiguresForm
                id={formId}
                fields={fields}
                onFigure={setFigure}
                onPutBack={() => keep({})}
                locked={locked}
                focusFirst={asked}
              />
            )}
            cap={(
              <p className={styles.cap} data-text="body" data-testid="scenario-demo-cap">
                {who === 'host' ? (capped ?? (changedAny ? FREE_RUNS_FIGURES : DEMO_RUNS_WHOLE)) : who === 'own' ? OWN_KEY_RUNS : SERVER_KEYS_RUNS}
              </p>
            )}
          />
        )}
      </div>
    </section>
  );
}
