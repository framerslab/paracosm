/**
 * A digital twin's figures as drawn lines, one a figure from its first turn
 * to its last: the figure's name and its value stand at the line's end, its
 * first value under the line's start, each in the unit of the world the twin
 * ran in. The line is an image named by its values at every turn.
 *
 * @module paracosm/dashboard/digital-twin/TwinFigureLines
 */
import type { CSSProperties } from 'react';
import type { Folds } from './TwinFold';
import styles from './TwinRunView.module.scss';
import { lineWords, measureChange, measureText, pointsTo, type TwinFigure } from './twinFigures';

/** The figures shown until the reader asks for the rest: as many as a pair's Watch compares. */
const FIRST_FIGURES = 6;

function Line({ figure, points }: { figure: TwinFigure; points: TwinFigure['points'] }) {
  const { metric, label } = figure;
  const [first, last] = [points[0], points[points.length - 1]];
  const values = points.map((point) => point.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const x = (turn: number): number => (first.turn === last.turn ? 50 : 2 + (96 * (turn - first.turn)) / (last.turn - first.turn));
  const y = (value: number): number => (low === high ? 50 : 10 + (80 * (high - value)) / (high - low));
  const at = points.map((point) => `${x(point.turn).toFixed(2)},${y(point.value).toFixed(2)}`);
  return (
    <figure className={styles.figure} data-twin-figure={metric.id}>
      {/* The words round the line are in its name, so a screen reader hears them once. */}
      <div className={styles.lineBox} role="img" aria-label={lineWords(figure, points)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
          {points.length > 1 && <polyline points={at.join(' ')} vectorEffect="non-scaling-stroke" data-turns={points.map((point) => point.turn).join(' ')} />}
          {at.map((place, index) => {
            const [cx, cy] = place.split(',');
            return <line key={points[index].turn} className={styles.lineDot} x1={cx} x2={cx} y1={cy} y2={cy} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        {/* The end's own words stand at the end's height, inside the line's box. */}
        <div className={styles.lineEnd} aria-hidden="true" style={{ '--line-end': `${Math.min(70, Math.max(30, y(last.value)))}%` } as CSSProperties}>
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

/** The figures' lines up to a turn; every turn with none given. */
export function TwinFigureLines({ figures, upTo, folds }: { figures: readonly TwinFigure[]; upTo?: number; folds: Folds }) {
  const drawn = figures.flatMap((figure) => {
    const points = pointsTo(figure, upTo);
    return points.length > 0 ? [{ figure, points }] : [];
  });
  if (drawn.length === 0) return null;
  const all = folds.isOpen('figures', false);
  const shown = all ? drawn : drawn.slice(0, FIRST_FIGURES);
  return (
    <section className={styles.lines} aria-labelledby="twin-figures" data-testid="twin-figures">
      <h3 id="twin-figures" data-type-role="section-heading">The figures, turn by turn</h3>
      {shown.map(({ figure, points }) => <Line key={figure.metric.id} figure={figure} points={points} />)}
      {drawn.length > FIRST_FIGURES && (
        <button type="button" className={styles.fold} aria-expanded={all} onClick={() => folds.toggle('figures', false)}>
          <span className={styles.foldMark} aria-hidden="true" />
          <span>{`Show all ${drawn.length} figures`}</span>
        </button>
      )}
    </section>
  );
}
