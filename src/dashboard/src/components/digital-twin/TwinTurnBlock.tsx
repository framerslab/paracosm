/**
 * One turn of a digital twin's run on Watch: what happened, what the
 * departments read of it, what was decided and why, the figures it moved, and
 * its lines of the log. A part whose words are still to come says so; once
 * the run is over or was stopped, a part that never came says that.
 *
 * @module paracosm/dashboard/digital-twin/TwinTurnBlock
 */
import { Fragment } from 'react';
import type { ProcessedEvent } from '../../hooks/useGameState';
import type { SimEvent } from '../../hooks/useSSE';
import { eventWords } from '../log/eventLogWords';
import { AiWritten } from '../shared/AiWritten';
import { outcomeSaid } from '../shared/outcomeWords';
import { turnTime } from '../shared/turnTime';
import { departmentName } from '../sim/trace';
import { TwinFold, type Folds } from './TwinFold';
import styles from './TwinRunView.module.scss';
import { measureChange, measureText, movedIn, type TwinFigure } from './twinFigures';
import type { TwinHappening, TwinPassage, TwinTurn } from './twinTurns';
import { eventKind } from './twinWords';

/** A turn by its number and the time it stands at: "Turn 2, Week 3". */
export function turnName(turn: number, time: number | undefined, unit: string | undefined): string {
  const at = turnTime(turn, time, unit);
  return at ? `Turn ${turn}, ${at}` : `Turn ${turn}`;
}

/** A model's words, marked as its own. */
export function Said({ passage }: { passage: TwinPassage }) {
  return <AiWritten authored={passage.authored}>{passage.text}</AiWritten>;
}

/** What was decided and why, in full: the choice, what came of it, the reason, and the whole reasoning in a fold. */
export function TwinDecisionWords({ decision, folds, name }: {
  decision: NonNullable<TwinHappening['decision']>;
  folds: Folds;
  /** The fold's own name among the view's. */
  name: string;
}) {
  return (
    <>
      <p data-type-role="decision"><Said passage={decision.choice} /></p>
      {decision.outcome && <p data-type-role="body" data-twin-outcome={decision.outcome}>{outcomeSaid(decision.outcome)}</p>}
      {decision.reason && <p data-type-role="body" data-twin-reason=""><Said passage={decision.reason} /></p>}
      {(decision.reasoning || decision.policies.length > 0) && (
        <TwinFold folds={folds} name={name} label="Full reasoning and policies">
          {decision.reasoning && <p data-type-role="body"><Said passage={decision.reasoning} /></p>}
          {decision.policies.length > 0 && (
            <ul className={styles.policies}>{decision.policies.map((policy, index) => <li key={index}><Said passage={policy} /></li>)}</ul>
          )}
        </TwinFold>
      )}
    </>
  );
}

/** What each department reported. One whose report has not come is reading while the turn goes on, and sent none once it is over. */
function Reads({ reads, waits }: { reads: TwinHappening['reads']; waits: boolean }) {
  return (
    <ul className={styles.reads}>
      {reads.map(({ department, report, sources }) => (
        <li key={department} data-twin-read={department}>
          <span className={styles.readBy}>{departmentName(department)}</span>{' '}
          {report ? <Said passage={report} /> : <span data-type-role="quiet">{waits ? 'is reading…' : 'sent no report.'}</span>}
          {sources > 0 && <span data-type-role="quiet">{` ${sources} ${sources === 1 ? 'source' : 'sources'}`}</span>}
        </li>
      ))}
    </ul>
  );
}

/**
 * An event in the Event Log's words. A twin's run is of one subject, so the
 * people and the morale a turn ends with say nothing of it and are left out.
 */
function logWords(event: ProcessedEvent) {
  const counts = event.type === 'turn_done' || event.type === 'systems_snapshot';
  return eventWords({ type: event.type, leader: '', data: counts ? { error: event.data.error } : event.data } as SimEvent);
}

function Log({ events }: { events: readonly ProcessedEvent[] }) {
  return (
    <ul className={styles.log}>
      {events.map((event) => {
        const said = logWords(event);
        return (
          <li key={event.id} className={styles.logLine} data-twin-log="">
            <span className={styles.logKind}>{eventKind(event.type)}</span>
            <span>{said.lead}<AiWritten authored={said.authored}>{said.text}</AiWritten></span>
          </li>
        );
      })}
    </ul>
  );
}

function Moved({ figures, data, ended }: { figures: readonly TwinFigure[]; data: TwinTurn; ended: boolean }) {
  const recorded = figures.flatMap((figure) => {
    const value = figure.points.find((point) => point.turn === data.turn)?.value;
    return value === undefined ? [] : [{ figure, value }];
  });
  const moves = movedIn(figures, data.turn);
  if (recorded.length === 0) {
    return <p data-type-role="quiet">{data.closed ? 'No figure was recorded for this turn.'
      : ended ? 'The run stopped before this turn’s figures came.' : 'The figures come when the turn is over.'}</p>;
  }
  // A record that holds no value from before its first turn has nothing to set that turn's against.
  const opens = recorded.every(({ figure }) => figure.start === undefined && figure.points[0].turn === data.turn);
  if (opens) {
    return (
      <ul className={styles.moves}>
        {recorded.map(({ figure, value }) => (
          <li key={figure.metric.id} className={styles.move} data-twin-value={figure.metric.id}>
            <span>{figure.label}</span>
            <span data-type-role="figure">{measureText(figure.metric, value)}</span>
            <span data-type-role="quiet">first value</span>
          </li>
        ))}
      </ul>
    );
  }
  if (moves.length === 0) return <p data-type-role="quiet">No figure moved this turn.</p>;
  return (
    <ul className={styles.moves}>
      {moves.map(({ figure, from, to }) => {
        const [before, after] = [measureText(figure.metric, from), measureText(figure.metric, to)];
        return (
          <li key={figure.metric.id} className={styles.move} data-twin-move={figure.metric.id} data-from={before} data-to={after}>
            <span>{figure.label}</span>
            <span data-type-role="figure">
              {before}<span aria-hidden="true"> → </span><span className="sr-only"> to </span>{after}
            </span>
            <span data-type-role="quiet">{measureChange(figure.metric, from, to)}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** One turn's block. `latest` is the newest turn that has arrived, whose reads stand open. */
export function TwinTurnBlock({ data, figures, unit, latest, onScreen, ended, folds, which, beside = false }: {
  data: TwinTurn;
  figures: readonly TwinFigure[];
  /** The world's word for one step of its time. */
  unit?: string;
  latest: boolean;
  /** The run line stands on this turn. */
  onScreen: boolean;
  /** The run goes on no more: it is over, was stopped or failed. */
  ended: boolean;
  folds: Folds;
  /** Which of two runs the turn is of, where both stand on the page: "with the change". */
  which?: string;
  /** The block is of the run that stands beside the one on screen. */
  beside?: boolean;
}) {
  const { turn, happenings } = data;
  const id = `${beside ? 'beside' : 'twin'}-turn-${turn}`;
  const waits = !ended && !data.closed;
  return (
    <article className={styles.turn} aria-labelledby={id} data-twin-turn={beside ? undefined : turn} data-beside-turn={beside ? turn : undefined}
      data-on-screen={onScreen || undefined}>
      <h2 id={id} tabIndex={-1} data-type-role="turn-title">{turnName(turn, data.time, unit)}{which && `, ${which}`}</h2>
      {happenings.length === 0 && (
        <p data-type-role="body">{waits ? 'What happens in this turn is being written…'
          : data.events.length === 0 ? 'This page holds no events of this turn.' : 'The run stopped before anything happened in this turn.'}</p>
      )}
      {happenings.map((one, index) => {
        const part = happenings.length > 1 ? `, ${index + 1} of ${happenings.length}` : '';
        return (
          <Fragment key={index}>
            {(one.title || one.description) && (
              <div className={styles.part}>
                <h3 data-type-role="section-heading">{`What happened${part}`}</h3>
                {one.title && <p data-type-role="event-title"><Said passage={one.title} /></p>}
                {one.description && <p data-type-role="body"><Said passage={one.description} /></p>}
              </div>
            )}
            {one.reads.length > 0 && (
              <TwinFold folds={folds} name={`${turn}:${index}:reads`} byItself={latest} heading label={`What the departments read${part}`}>
                <Reads reads={one.reads} waits={waits} />
              </TwinFold>
            )}
            <div className={styles.part}>
              <h3 data-type-role="section-heading">{`What was decided, and why${part}`}</h3>
              {one.decision
                ? <TwinDecisionWords decision={one.decision} folds={folds} name={`${turn}:${index}:reasoning`} />
                : <p data-type-role="body">{one.lost || data.closed ? 'No decision came back.' : waits ? 'Deciding…' : 'The run stopped before this decision.'}</p>}
            </div>
          </Fragment>
        );
      })}
      <div className={styles.part}>
        <h3 data-type-role="section-heading">What moved</h3>
        <Moved figures={figures} data={data} ended={ended} />
      </div>
      {data.error && <p data-type-role="body">{`The turn ended with an error: ${data.error}`}</p>}
      {data.events.length > 0 && (
        <TwinFold folds={folds} name={`${turn}:log`} label="Show the log" note={`${data.events.length} ${data.events.length === 1 ? 'event' : 'events'}`}>
          <Log events={data.events} />
        </TwinFold>
      )}
    </article>
  );
}
