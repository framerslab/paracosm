/**
 * A digital twin's figures as drawn lines, one a figure from its first turn
 * to its last: the figure's name and its value stand at the line's end, its
 * first value under the line's start, each in the unit of the world the twin
 * ran in. The line is an image named by its values at every turn.
 *
 * Where the same subject ran with the change and without it, each figure has
 * one chart with both runs' lines on one scale: solid with the change, dashed
 * without it, each named at its end with its last value. On a phone the names
 * would not fit there, and the line under the chart says them.
 *
 * @module paracosm/dashboard/digital-twin/TwinFigureLines
 */
import type { CSSProperties, ReactNode } from 'react';
import type { Folds } from './TwinFold';
import styles from './TwinRunView.module.scss';
import { lineWords, measureChange, measureText, type TwinFigure } from './twinFigures';
import {
  ONLY_IN, SIDES, SIDE_NAMES, TWO_RUNS, endPlaces, endsWords, onlyIn, pairScale, pairWords, stretches, type DrawnPair, type Side,
} from './twinPair';

/** The figures shown until the reader asks for the rest: as many as a pair's Watch compares. */
const FIRST_FIGURES = 6;

/** Where a name stands beside its line's end, in hundredths of the chart's height. */
const endAt = (place: number): CSSProperties => ({ '--line-end': `${place}%` }) as CSSProperties;

/** A point's dot: a line of no length, whose round caps draw it whatever the chart's shape. */
function Dot({ x, y }: { x: string; y: string }) {
  return <line className={styles.lineDot} x1={x} x2={x} y1={y} y2={y} vectorEffect="non-scaling-stroke" />;
}

function Line({ figure, points }: { figure: TwinFigure; points: TwinFigure['points'] }) {
  const { metric, label } = figure;
  const [first, last] = [points[0], points[points.length - 1]];
  const values = points.map((point) => point.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const x = (turn: number): number => (first.turn === last.turn ? 50 : 2 + (96 * (turn - first.turn)) / (last.turn - first.turn));
  const y = (value: number): number => (low === high ? 50 : 10 + (80 * (high - value)) / (high - low));
  const at = points.map((point) => ({ turn: point.turn, x: x(point.turn).toFixed(2), y: y(point.value).toFixed(2) }));
  return (
    <figure className={styles.figure} data-twin-figure={metric.id}>
      {/* The words round the line are in its name, so a screen reader hears them once. */}
      <div className={styles.lineBox} role="img" aria-label={lineWords(figure, points)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {points.length > 1 && <polyline points={at.map((point) => `${point.x},${point.y}`).join(' ')} vectorEffect="non-scaling-stroke" data-turns={at.map((point) => point.turn).join(' ')} />}
          {at.map((point) => <Dot key={point.turn} x={point.x} y={point.y} />)}
        </svg>
        {/* The end's own words stand at the end's height, inside the line's box. */}
        <div className={styles.lineEnd} aria-hidden="true" style={endAt(Math.min(70, Math.max(30, y(last.value))))}>
          <span className={styles.lineName}>{label}</span>
          <span data-type-role="figure">{measureText(metric, last.value)}</span>
        </div>
      </div>
      <figcaption className={styles.lineStart} aria-hidden="true" data-type-role="quiet">
        {points.length > 1
          ? `${measureText(metric, first.value)} at turn ${first.turn}, ${measureChange(metric, first.value, last.value)} by turn ${last.turn}`
          : `at turn ${last.turn}`}
      </figcaption>
    </figure>
  );
}

/** One measure of the two runs: both lines on one scale. */
function PairLine({ drawn, last, over }: { drawn: DrawnPair; last: number; over: Readonly<Record<Side, boolean>> }) {
  const { figure, points } = drawn;
  const { metric, label } = figure;
  const scale = pairScale(figure, last);
  const only = onlyIn(figure, over);
  const ends = { with: points.with.at(-1), without: points.without.at(-1) };
  const places = endPlaces({
    with: ends.with ? scale.y(ends.with.value) : null,
    without: ends.without ? scale.y(ends.without.value) : null,
  });
  const at = (point: { turn: number; value: number }) => ({ x: scale.x(point.turn).toFixed(2), y: scale.y(point.value).toFixed(2) });
  return (
    <figure className={styles.figure} data-twin-figure={metric.id} data-twin-pair="">
      <p className={styles.lineName} aria-hidden="true">{label}</p>
      {/* The words round the chart are in its name, so a screen reader hears them once. */}
      <div className={`${styles.lineBox} ${styles.pairBox}`} role="img" aria-label={pairWords(drawn, only)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {SIDES.filter((side) => points[side].length > 0).map((side) => (
            <g key={side} className={side === 'without' ? styles.withoutLine : undefined} data-twin-line={side}
              data-turns={points[side].map((point) => point.turn).join(' ')}>
              {stretches(points[side]).filter((line) => line.length > 1).map((line) => (
                <polyline key={line[0].turn} points={line.map((point) => `${at(point).x},${at(point).y}`).join(' ')} vectorEffect="non-scaling-stroke" />
              ))}
              {points[side].map((point) => <Dot key={point.turn} {...at(point)} />)}
            </g>
          ))}
        </svg>
        {SIDES.map((side) => {
          const end = ends[side];
          return end && (
            <div key={side} className={`${styles.lineEnd} ${styles.pairEnd}`} aria-hidden="true" data-twin-end={side} style={endAt(places[side])}>
              <span className={styles.lineName}>{SIDE_NAMES[side]}</span>
              <span data-type-role="figure">{measureText(metric, end.value)}</span>
            </div>
          );
        })}
      </div>
      <figcaption className={styles.pairStart} aria-hidden="true" data-type-role="quiet">
        {SIDES.map((side) => points[side].length > 0 && <span key={side} data-twin-values={side}>{endsWords(metric, side, points[side])}</span>)}
        {only && <span data-twin-only={only}>{ONLY_IN[only]}</span>}
      </figcaption>
    </figure>
  );
}

/** The charts under their heading, the first few until the reader asks for the rest. */
function Lines({ folds, lead, children }: { folds: Folds; lead?: ReactNode; children: readonly ReactNode[] }) {
  const all = folds.isOpen('figures', false);
  return (
    <section className={styles.lines} aria-labelledby="twin-figures" data-testid="twin-figures">
      <h3 id="twin-figures" data-type-role="section-heading">The figures, turn by turn</h3>
      {lead}
      {all ? children : children.slice(0, FIRST_FIGURES)}
      {children.length > FIRST_FIGURES && (
        <button type="button" className={styles.fold} aria-expanded={all} onClick={() => folds.toggle('figures', false)}>
          <span className={styles.foldMark} aria-hidden="true" />
          <span>{`Show all ${children.length} figures`}</span>
        </button>
      )}
    </section>
  );
}

/** One run's lines: the figures with a point to draw (twinFigures.ts, `drawnFigures`). */
export function TwinFigureLines({ drawn, folds }: { drawn: ReadonlyArray<{ figure: TwinFigure; points: TwinFigure['points'] }>; folds: Folds }) {
  return (
    <Lines folds={folds}>
      {drawn.map(({ figure, points }) => <Line key={figure.metric.id} figure={figure} points={points} />)}
    </Lines>
  );
}

/** Both runs' lines: the measures with a point to draw (twinPair.ts, `drawnPairs`). */
export function TwinPairLines({ drawn, last, over, folds }: {
  drawn: readonly DrawnPair[];
  /** The longer run's last turn. */
  last: number;
  /** Which of the runs are over: a measure one of them lacks is said to be missing only then. */
  over: Readonly<Record<Side, boolean>>;
  folds: Folds;
}) {
  // The two are named together once both have a point: before that the chart holds one run, named at its end.
  const both = SIDES.every((side) => drawn.some(({ points }) => points[side].length > 0));
  return (
    <Lines folds={folds} lead={both && (
      <>
        <p className={styles.pairKey} data-testid="twin-pair-key">
          <span className={styles.pairMark} aria-hidden="true" />{SIDE_NAMES.with}{' · '}
          <span className={styles.pairMark} data-line="without" aria-hidden="true" />{SIDE_NAMES.without}
        </p>
        <p data-type-role="body" data-testid="twin-pair-note">{TWO_RUNS}</p>
      </>
    )}>
      {drawn.map((each) => <PairLine key={each.figure.key} drawn={each} last={last} over={over} />)}
    </Lines>
  );
}
