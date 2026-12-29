/**
 * A leader's mark beside their name, on their line and over their field: a
 * round amber point for the first, a square teal one for the second. The
 * shape tells the two apart where the colour does not.
 *
 * @module paracosm/dashboard/result/SideMark
 */
import type { Side } from './run-result';
import styles from './SideMark.module.scss';

export function SideMark({ side, className }: { side: Side; className?: string }) {
  return <span className={[styles.mark, className].filter(Boolean).join(' ')} data-side={side} aria-hidden="true" />;
}
