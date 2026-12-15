/**
 * The line under the colony fields that says what their tiles and marks are,
 * in the words and the order the home page's key has. A mark is in the key
 * where the run draws it: the key stays the same from turn to turn, so no turn
 * moves the fields.
 *
 * @module paracosm/dashboard/viz/grid/TileKey
 */
import { TILE_OPACITY } from './fieldTiles';
import { MarkGlyph } from './FieldMarks';
import styles from './Field.module.scss';

export function TileKey({ className, featured = false, gap = false, lost = false, rejected = false, higher = false }: {
  className?: string;
  /** Some people on these fields are named there: their ring is double. */
  featured?: boolean;
  /** Someone is alive in one colony and dead in the other. */
  gap?: boolean;
  lost?: boolean;
  /** The judge turned a tool down. */
  rejected?: boolean;
  /** The higher of two leaders' figures has its mark. */
  higher?: boolean;
}) {
  return (
    <p className={[styles.key, className].filter(Boolean).join(' ')} data-testid="tile-key">
      <span>
        <svg width="73" height="16" viewBox="0 0 73 16" aria-hidden="true" focusable="false">
          {[4, 3, 2, 1].map((strength, i) => <rect key={strength} className={styles.keyTile} x={i * 19} width="16" height="16" fillOpacity={TILE_OPACITY[strength]} />)}
        </svg>
        Game of Life tiles grow from moods, strongest when new
      </span>
      <span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle className={styles.keyRing} cx="8" cy="8" r="5" /></svg>
        Person
      </span>
      {featured && <span>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <circle className={styles.keyRing} cx="10" cy="10" r="5" /><circle className={styles.keyOuter} cx="10" cy="10" r="8.5" />
        </svg>
        Featured
      </span>}
      {gap && <span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle className={styles.keyGap} cx="8" cy="8" r="5" /></svg>
        Alive only here
      </span>}
      {lost && <span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path className={styles.keyGap} strokeLinecap="round" d="M3 3l10 10M13 3L3 13" /></svg>
        Dead only here
      </span>}
      <span><MarkGlyph kind="tool" size={18} />Tool</span>
      {rejected && <span><MarkGlyph kind="tool" rejected size={18} />Rejected tool</span>}
      <span><MarkGlyph kind="source" size={18} />Source</span>
      {higher && <span><span className={styles.keyHigher} aria-hidden="true">▴</span>Higher figure</span>}
    </p>
  );
}
