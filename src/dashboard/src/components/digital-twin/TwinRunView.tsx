/**
 * A digital twin's run on Watch, from its first turn to its Result: the run
 * line with a mark a turn, one block a turn as it arrives, the world's people
 * where the world holds more than one, each figure as a drawn line, and, once
 * the run is over, the Result: the figures from the first turn to the last,
 * the decisions in order with their reasons, and the keys that go on from it.
 *
 * One view for every way a twin comes to Watch: the run the page started, a
 * run it came back to after a reload, one that was stopped or failed, and a
 * kept one opened by its link, from Library or from a file. App.tsx says
 * which (`phase`) and holds the playhead, so a visit to another tab keeps the
 * reader's place.
 *
 * On a phone one turn's block shows at a time, the run line its switch; from
 * a tablet up the blocks of the turns up to the one on screen show together,
 * two side by side, and on a desktop they stand in a column beside the people
 * and the figures.
 *
 * @module paracosm/dashboard/digital-twin/TwinRunView
 */
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { GameState } from '../../hooks/useGameState';
import type { RunPlayhead } from '../../hooks/useRunPlayhead';
import type { RunClock } from '../sim/watch-grid.helpers';
import { OneRowScroller } from '../shared/OneRowScroller';
import { RunPlayBar } from '../sim/RunPlayBar';
import watchStyles from '../sim/SimView.module.scss';
import { WatchGridPanels } from '../sim/WatchGridPanels';
import { REDUCED_MOTION_QUERY, useMediaQuery } from '../viz/grid/useMediaQuery';
import { TwinFigureLines } from './TwinFigureLines';
import { TwinFold, useFolds, type Folds } from './TwinFold';
import { TwinGiven } from './TwinGiven';
import styles from './TwinRunView.module.scss';
import { TwinDecisionWords, TwinTurnBlock, turnName } from './TwinTurnBlock';
import { twinFigures } from './twinFigures';
import { aboutParts, twinAbout, twinTurnAt, type TwinInputs, type TwinTurn } from './twinTurns';
import { clockText, twinTitle } from './twinWords';
import { useTwinWorld } from './useTwinWorld';

/** Where a twin's run stands: under way, stopped before its end, failed, or over with its result. */
export type TwinPhase = 'running' | 'stopped' | 'failed' | 'over';

/** What the view's keys do. A key with nothing to do is left out. */
export interface TwinKeys {
  /** Back to the Digital twin tab, on the name of the change. */
  onChangeOne: () => void;
  /** Writes the run's file; absent where the page holds none of the run's events. */
  onDownload?: () => void;
  /** Copies the saved run's address; absent for a run the server did not keep. */
  onCopyLink?: () => void;
  /** Takes the result, or a failure, off the page. */
  onClear: () => void;
  /** After a failure: back to the Digital twin tab with its fields kept. */
  onBack: () => void;
  /** After a failure: the same twin once more; absent where it would fail the same way. */
  onAgain?: () => void;
}

export interface TwinRunViewProps {
  /** Names the run on screen: what the reader opened and the place they read belong to one run. */
  run: string;
  phase: TwinPhase;
  /** The run's events as the page holds them. */
  state: GameState;
  /** The run's record: its result, or what a failed run's answer held. */
  artifact: RunArtifact | null;
  /** What the page started the run with; null for a run it did not start. */
  inputs: TwinInputs | null;
  playhead: RunPlayhead;
  /** The turns that have arrived. */
  turns: readonly number[];
  /** The run's number of turns; 0 while it is not known. */
  total: number;
  /** The run's own head stands over the view (PairRunHead.tsx). Without it the view names the twin itself. */
  headed: boolean;
  /** Why a failed run failed, in one sentence. */
  failure?: string | null;
  /** False for a run the server never opened: there is no turn of it to count, and no end. */
  opened?: boolean;
  /** The run's calls and cost may show: a run on the visitor's own key that the server acknowledged. */
  showUsage: boolean;
  /** When the page started the run, for its clock. */
  startedAt?: number;
  /** The page followed the run as it ran, so a reader who holds a turn is told when the Result comes. */
  live: boolean;
  /** The run ended while its reader was on another tab, and the page opened Watch on it: its Result takes the focus. Read as the view comes on the page. */
  takesFocus?: boolean;
  keys: TwinKeys;
}

/** How long the people of a turn move before their field comes to rest, in milliseconds. */
const PEOPLE_REST_MS = 4_500;

/** The run's length so far, each second. A screen reader hears the turns, never the seconds. */
function Clock({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);
  return <span className={styles.count} aria-hidden="true">{clockText((now - since) / 1_000)}</span>;
}

/** The world's people at the turn on screen, moving as the turn comes and then at rest. */
function People({ state, turn, clock }: { state: GameState; turn: number; clock: RunClock | undefined }) {
  const [rests, setRests] = useState<number | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setRests(turn), PEOPLE_REST_MS);
    return () => window.clearTimeout(timer);
  }, [turn]);
  return (
    <div className={styles.people} data-testid="twin-people">
      {/* A twin has one field, whose starting people the run does not record. */}
      <WatchGridPanels state={state} turn={turn} paused={rests === turn} final clock={clock} vizLinks={false} />
    </div>
  );
}

/**
 * Whether focus may move to what has just come on screen: it is on the page
 * itself or on something that is not being written in, or the page has left
 * the tab it was on (`moved`).
 */
function focusIsFree(moved: boolean): boolean {
  if (document.querySelector('[aria-modal="true"]')) return false;
  const active = document.activeElement;
  if (moved || !active || active === document.body) return true;
  return active.closest('#tabpanel-sim') !== null && !active.matches('input, textarea, select');
}

function focusSoon(id: string): void {
  requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true }));
}

/** The decisions in order, each with its turn, what came of it and its reason. */
function Decisions({ turns, unit, folds }: { turns: readonly TwinTurn[]; unit?: string; folds: Folds }) {
  const decided = turns.flatMap((data) => data.happenings.flatMap((one, index) => (one.decision ? [{ data, index, decision: one.decision }] : [])));
  return (
    <section className={styles.part} aria-labelledby="twin-decisions">
      <h3 id="twin-decisions" data-type-role="section-heading">The decisions, in order</h3>
      {decided.length === 0 ? <p data-type-role="body">This run holds no decision.</p> : (
        <ol className={styles.decisions}>
          {decided.map(({ data, index, decision }) => (
            <li key={`${data.turn}:${index}`} data-twin-decision={data.turn}>
              <p data-type-role="quiet">{turnName(data.turn, data.time, unit)}</p>
              <TwinDecisionWords decision={decision} folds={folds} name={`${data.turn}:${index}:reasoning`} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function TwinRunView({
  run, phase, state, artifact, inputs, playhead, turns, total, headed, failure = null, opened = true, showUsage, startedAt, live, takesFocus = false, keys,
}: TwinRunViewProps) {
  const phone = useMediaQuery('(width < 600px)');
  const desktop = useMediaQuery('(width >= 1100px)');
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const folds = useFolds();
  const about = twinAbout(inputs, artifact);
  const world = useTwinWorld(about.worldId);
  const unit = world.clock?.unit ?? unitOf(artifact);
  const leader = state.actorIds[0];
  const side = leader === undefined ? undefined : state.actors[leader];

  const named = about.worldId !== undefined;
  const figures = useMemo(() => twinFigures(state, artifact, world.measures, named), [state, artifact, world.measures, named]);
  const read = useMemo(() => turns.map((turn) => twinTurnAt(state, artifact, turn)), [turns, state, artifact]);
  const { selected, newest } = playhead;
  const atEnd = selected === 'end';
  const onScreen = typeof selected === 'number' ? selected : newest;
  const blocks = atEnd ? [] : read.filter(({ turn }) => (phone ? turn === onScreen : onScreen !== null && turn <= onScreen));
  const ended = phase !== 'running';
  // A world of one person has no field: its one person is the subject.
  const peopled = side?.agentSnapshots.some((roster) => roster.length > 1) === true;

  const body = useRef<HTMLDivElement>(null);
  // The turn that comes on screen is brought into view, but never from under a reader who is at another turn's block.
  const last = useRef(selected);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = selected;
    const view = body.current;
    if (!view || from === selected || from === null) return;
    if (phone || typeof selected !== 'number') {
      view.scrollTop = 0;
      return;
    }
    const box = view.getBoundingClientRect();
    const placeOf = (turn: number) => view.querySelector(`[data-twin-turn="${turn}"]`)?.getBoundingClientRect();
    if (playhead.mode === 'follow' && typeof from === 'number') {
      const before = placeOf(from);
      if (before && (before.top > box.bottom || before.bottom < box.top)) return;
    }
    const at = placeOf(selected);
    if (at) view.scrollTo({ top: view.scrollTop + at.top - box.top, behavior: reduced ? 'auto' : 'smooth' });
  }, [selected, phone, reduced, playhead.mode]);

  // The end of a run the reader watched takes focus to its Result, and a failure to its sentence. A kept run opens where it opens.
  const moved = useRef(takesFocus);
  const watched = useRef(phase === 'running' || takesFocus);
  useEffect(() => {
    if (!watched.current || phase === 'running' || phase === 'over' && !atEnd) return;
    watched.current = false;
    if (phase === 'stopped') return;
    // Both stand at the top of the view, wherever the reader had read to.
    if (body.current) body.current.scrollTop = 0;
    if (focusIsFree(moved.current)) focusSoon(phase === 'failed' ? 'twin-failure' : 'twin-result-heading');
  }, [phase, atEnd]);

  const turnTitle = (turn: number) => {
    const data = read.find((one) => one.turn === turn);
    const title = data?.happenings.find((one) => one.title)?.title;
    return { label: `${turnName(turn, data?.time, unit)}${title ? `: ${title.text}` : ''}`, authored: title?.authored === true };
  };
  const focusTurn = () => requestAnimationFrame(() => {
    body.current?.querySelector<HTMLElement>('[data-on-screen] > h2')?.focus({ preventScroll: true });
  });

  // The line of the run's own counts. Its calls and cost are the visitor's alone to see, on their own key.
  const cost = (phase === 'over' ? artifact?.cost : undefined) as { totalUSD?: number; llmCalls?: number } | undefined;
  const calls = cost?.llmCalls ?? state.cost.llmCalls;
  const spent = cost?.totalUSD ?? state.cost.totalCostUSD;
  const tools = side?.tools ?? artifact?.forgedTools?.length;
  const sources = side?.citations ?? artifact?.citations?.length;
  const counts = [
    phase === 'over' ? (turns.length > 0 ? `${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}` : null)
      : `turn ${newest ?? 0}${total > 0 ? `/${total}` : ''}`,
    showUsage ? `${calls} ${calls === 1 ? 'call' : 'calls'}` : null,
    showUsage ? `${spent.toFixed(3)} USD` : null,
    tools === undefined ? null : `${tools} ${tools === 1 ? 'tool' : 'tools'}`,
    sources === undefined ? null : `${sources} ${sources === 1 ? 'source' : 'sources'}`,
  ].filter((part): part is string => part !== null);
  const ticks = phase === 'running' ? startedAt : undefined;
  const facts = [...aboutParts(about), ...(phase === 'over' && turns.length > 0 ? [`${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}`] : [])];

  const people = peopled && onScreen !== null ? <People state={state} turn={onScreen} clock={world.clock} /> : null;
  const lines = phone && !atEnd ? null : <TwinFigureLines figures={figures} upTo={atEnd ? undefined : onScreen ?? 0} folds={folds} />;
  const drawsLines = lines !== null && figures.some((figure) => figure.points.some((point) => atEnd || point.turn <= (onScreen ?? 0)));

  const beside = (people !== null || drawsLines) && <div key="side" className={styles.side}>{people}{lines}</div>;
  // A run the server never opened has neither turns nor an end to say anything of.
  const main = opened && (
    <div key="main" className={styles.main}>
      {atEnd ? (
        <>
          <Decisions turns={read} unit={unit} folds={folds} />
          {/* One row of keys at every width; past its room it scrolls sideways. */}
          <OneRowScroller label="result keys" role="group" ariaLabel="Result actions" rowClassName={styles.keyRow}>
            <button type="button" className={styles.key} onClick={keys.onChangeOne}>Change one thing</button>
            {keys.onDownload && <button type="button" className={styles.key} onClick={keys.onDownload}>Download the record</button>}
            {keys.onCopyLink && <button type="button" className={styles.key} onClick={keys.onCopyLink}>Copy link</button>}
            <button type="button" className={styles.key} onClick={keys.onClear}>Clear</button>
          </OneRowScroller>
        </>
      ) : blocks.length > 0 ? (
        <div className={styles.turns}>
          {blocks.map((data) => (
            <TwinTurnBlock key={`${run}:${data.turn}`} data={data} figures={figures} unit={unit}
              latest={data.turn === newest} onScreen={data.turn === onScreen} ended={ended} folds={folds} />
          ))}
        </div>
      ) : phase === 'running' ? (
        <div className={styles.part} data-testid="twin-waiting">
          <p data-type-role="headline">Waiting for the first turn…</p>
          {/* The run opens once its world is ready: on a dashboard on this computer the first run on a model writes it. */}
          {side === undefined && <p data-type-role="quiet">The first run on a model writes its world before turn 1, which takes minutes on a local model.</p>}
        </div>
      ) : (
        <p data-type-role="body">No turn had arrived when the run ended.</p>
      )}
    </div>
  );
  // The order a reader tabs through is the order on screen: on a phone the people stand over the turn, on a tablet the
  // Result's figures over its decisions, and everywhere else the turns or the decisions come first.
  const parts = phone || (atEnd && !desktop) ? [beside, main] : [main, beside];

  return (
    <div className={watchStyles.root} data-watch-root="" data-testid="twin-run" data-twin-phase={phase}>
      {(turns.length > 0 || phase === 'running') && (
        <RunPlayBar playhead={playhead} arrivedTurns={turns} maxTurns={phase === 'over' ? newest ?? 1 : total}
          stopped={phase === 'stopped' || phase === 'failed'} endName="Result" announces={live}
          turnTitle={turnTitle} focusTurn={focusTurn} focusVerdict={() => focusSoon('twin-result-heading')} onPlay={() => undefined} />
      )}
      <div ref={body} className={watchStyles.scrollableBody}>
        <div className={styles.page} data-testid="twin-page" data-at-end={atEnd || undefined}>
          <div className={styles.intro}>
            {!headed && (
              <>
                <h2 data-type-role="headline">{twinTitle(about.names)}</h2>
                {facts.length > 0 && <p data-type-role="quiet">{facts.join(' · ')}</p>}
              </>
            )}
            {opened && counts.length > 0 && (
              <p className={styles.counts} data-testid="twin-counts">
                {/* The line wraps at its dots alone. */}
                {counts.map((part, index) => (
                  <Fragment key={part}>
                    {index > 0 && ' '}
                    <span className={styles.count}>{part}{index < counts.length - 1 || ticks !== undefined ? ' ·' : ''}</span>
                  </Fragment>
                ))}
                {ticks !== undefined && <>{' '}<Clock since={ticks} /></>}
              </p>
            )}
            {phase === 'failed' && failure && (
              <section className={styles.failure} aria-label="Why the run ended">
                <p id="twin-failure" tabIndex={-1} role="alert" data-type-role="headline">
                  <span className={styles.failureMark} aria-hidden="true">▲ </span>{failure}
                </p>
                <OneRowScroller label="failure keys" rowClassName={styles.keyRow}>
                  <button type="button" className={styles.key} onClick={keys.onBack}>Back to the Digital twin</button>
                  {/* Where the same twin would be refused again, the second key takes the failure off the page: no key stands alone. */}
                  {keys.onAgain
                    ? <button type="button" className={styles.key} onClick={keys.onAgain}>Try again</button>
                    : <button type="button" className={styles.key} onClick={keys.onClear}>Clear</button>}
                </OneRowScroller>
              </section>
            )}
          </div>

          {atEnd && (
            <div className={styles.result}>
              <h2 id="twin-result-heading" tabIndex={-1} data-type-role="outcome">Result</h2>
              {turns.length > 0 && <p data-type-role="body">{turns.length === 1 ? `Turn ${turns[0]}` : `From turn ${turns[0]} to turn ${turns[turns.length - 1]}`}</p>}
            </div>
          )}

          {parts}

          <div className={styles.about}>
            <TwinFold folds={folds} name="given" byItself={turns.length === 0} heading label="What this run was given">
              <TwinGiven inputs={inputs} artifact={artifact} turns={phase === 'over' ? turns.length : total} />
            </TwinFold>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The word a record gives one step of its world's time, for a world the server holds no more. */
function unitOf(artifact: RunArtifact | null): string | undefined {
  const unit = (artifact?.trajectory as { timeUnit?: { singular?: unknown } } | undefined)?.timeUnit?.singular;
  return typeof unit === 'string' && unit.trim() ? unit.trim().toLowerCase() : undefined;
}
