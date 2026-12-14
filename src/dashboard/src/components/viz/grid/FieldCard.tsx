/**
 * The compact card beside what a person points at on a colony's field: a
 * person, a tile, a forged tool or a source. It takes no press of its own; a
 * press on what it describes pins the whole card.
 *
 * @module paracosm/dashboard/viz/grid/FieldCard
 */
import type { CSSProperties, ReactNode } from 'react';
import type { GridPosition } from '../viz-types';
import styles from './Field.module.scss';

/** The card's width, less on a field narrower than it. */
const CARD_WIDTH = 288;
const MARGIN = 6;
/** Kept clear between the card and the middle of what it describes. */
const CLEAR = 18;

export function FieldCard({ at, size, title, line, children, id }: {
  at: GridPosition;
  size: { w: number; h: number };
  title: ReactNode;
  /** The line under the title: a department and a mood, a verdict. */
  line?: ReactNode;
  children?: ReactNode;
  id?: string;
}) {
  const width = Math.min(CARD_WIDTH, size.w - 2 * MARGIN);
  const left = Math.max(MARGIN, Math.min(at.x - width / 2, size.w - width - MARGIN));
  // Over what it describes in the field's lower half, and under it in the upper one.
  const over = at.y > size.h / 2;
  const style: Record<string, string> = {
    '--card-left': `${left}px`, '--card-width': `${width}px`,
    ...(over ? { '--card-bottom': `${Math.max(MARGIN, size.h - at.y + CLEAR)}px` } : { '--card-top': `${at.y + CLEAR}px` }),
    '--card-room': `${Math.max(96, (over ? at.y : size.h - at.y) - CLEAR - MARGIN)}px`,
  };
  return (
    <div role="tooltip" id={id} data-testid="field-card" className={styles.card} data-over={over || undefined} style={style as CSSProperties}>
      <p className={styles.cardTitle}>{title}</p>
      {line && <p className={styles.cardLine}>{line}</p>}
      {children && <p className={styles.cardWords}>{children}</p>}
    </div>
  );
}
