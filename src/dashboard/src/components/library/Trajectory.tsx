/**
 * A run's trajectory as a line of as many points as its record holds (up
 * to eight). A record of fewer than two points draws none, and the words
 * beside it stand alone. The line takes the colour of the text around it
 * and no place of its own: the table, the gallery's card and the comparison
 * each say where it stands and at which widths it is drawn.
 *
 * @module paracosm/dashboard/library/Trajectory
 */
import { trajectoryName } from './libraryRows.js';

export interface TrajectoryProps {
  points: readonly number[];
  /** The drawing's width and height in px; the table's row by default. */
  width?: number;
  height?: number;
  /** The place and colour its holder gives it. */
  className?: string;
  /** True where the line fills a box its holder sizes, its stroke kept at one weight. */
  fill?: boolean;
  /** The line's name when its holder says what it measures (the list's result line); its points and values otherwise. */
  label?: string;
}

/** A run's line, `role="img"` named by its count of points and its first and last values; none under two points. */
export function Trajectory({ points, width = 64, height = 20, className, fill = false, label }: TrajectoryProps) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  // A figure that never changes is drawn across the middle, not along the foot.
  const span = max - min;
  const pad = 2;
  const path = points.map((value, index) => {
    const x = pad + (index / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - (span === 0 ? 0.5 : (value - min) / span) * (height - pad * 2);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className={className} role="img" aria-label={label ?? trajectoryName(points)}
      width={width} height={height} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio={fill ? 'none' : undefined} data-points={points.length}>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect={fill ? 'non-scaling-stroke' : undefined} />
    </svg>
  );
}
