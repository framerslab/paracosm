/**
 * The one line under the colony fields that says what their tiles and marks
 * are: a tile at full strength was born in the turn on screen, and each older
 * turn's is dimmer.
 *
 * @module paracosm/dashboard/viz/grid/TileKey
 */
import { TILE_OPACITY } from './fieldTiles';
import { MarkGlyph } from './FieldMarks';
import styles from './Field.module.scss';

export function TileKey({ className, gap = false }: {
  className?: string;
  /** A person on a field is alive there and dead in the other colony. */
  gap?: boolean;
}) {
  return (
    <p className={[styles.key, className].filter(Boolean).join(' ')} data-testid="tile-key">
      <span>
        <svg width="73" height="16" viewBox="0 0 73 16" aria-hidden="true" focusable="false">
          {[4, 3, 2, 1].map((strength, i) => <rect key={strength} className={styles.keyTile} x={i * 19} width="16" height="16" fillOpacity={TILE_OPACITY[strength]} />)}
        </svg>
        Born this turn, then 1, 2 and 3 turns older
      </span>
      <span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle className={styles.keyRing} cx="8" cy="8" r="5" /></svg>
        Person
      </span>
      {gap && <span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle className={styles.keyGap} cx="8" cy="8" r="5" /></svg>
        Dead in the other colony
      </span>}
      <span><MarkGlyph kind="tool" size={18} />Tool</span>
      <span><MarkGlyph kind="source" size={18} />Source</span>
    </p>
  );
}
