/**
 * A run's trajectory as a short line in the accent, of as many points as
 * its record holds (up to eight). A record of fewer than two points draws
 * none, and the row's words stand alone.
 *
 * @module paracosm/dashboard/library/Trajectory
 */
import styles from './RunTable.module.scss';
import { trajectoryName } from './libraryRows.js';

/** A run's line, `role="img"` named by its count of points and its first and last values; none under two points. */
export function Trajectory({ points, width = 64, height = 20 }: { points: readonly number[]; width?: number; height?: number }) {
  if (points.length < 2) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const pad = 2;
  const path = points.map((value, index) => {
    const x = pad + (index / (points.length - 1)) * (width - pad * 2);
    const y = height - pad - ((value - min) / span) * (height - pad * 2);
    return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  return (
    <svg className={styles.trajectory} role="img" aria-label={trajectoryName(points)}
      width={width} height={height} viewBox={`0 0 ${width} ${height}`} data-points={points.length}>
      <path d={path} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
