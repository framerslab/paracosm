/**
 * The shared colony panel while the scenario is on its way: its header, a
 * field of empty cells in the drawing's size, a bar in place of the caption
 * and the key line, which waits for nothing. The header and the key line are
 * the panel's own. Pure, for the Run tab's placeholder as well.
 *
 * @module paracosm/dashboard/quickstart/first-screen/ColonyWaiting
 */
import type { CSSProperties } from 'react';
import { COLONY_KEY, TURN_ZERO_MARK, colonyCaption, colonyFigures } from './words';
import styles from './SharedColonyPanel.module.scss';

/** The panel's header, in the grid's own type: the turn mark and the figures. Hidden from a screen reader: the drawing's name says the same. */
export function ColonyHeader({ figures, loading }: { figures?: string; loading?: boolean }) {
  return (
    <p className={styles.header} aria-hidden="true">
      <span className={styles.turn} data-testid="colony-turn">{TURN_ZERO_MARK}</span>
      {figures !== undefined && (
        loading
          ? <span className={styles.figures}><span className={styles.shape} data-shape>{figures}</span></span>
          : <span className={styles.figures} data-testid="colony-figures">{figures}</span>
      )}
    </p>
  );
}

/** The key line: each of the grid's three marks beside its word. */
export function ColonyKey() {
  const glyph = { color: 'var(--vis)' } as CSSProperties;
  return (
    <div className={styles.keyBox}>
      <ul className={styles.key} data-testid="colony-key" data-row="colony key">
        <li className={styles.keyItem}>
          <svg className={styles.keyGlyph} style={glyph} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <rect x="2" y="2" width="12" height="12" fill="currentColor" />
          </svg>
          <span>{COLONY_KEY.department}</span>
        </li>
        <li className={styles.keyItem}>
          <svg className={styles.keyGlyph} style={glyph} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="3.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
          <span>{COLONY_KEY.person}</span>
        </li>
        <li className={styles.keyItem}>
          <svg className={styles.keyGlyph} style={glyph} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
            <circle cx="8" cy="8" r="3" fill="none" stroke="currentColor" strokeWidth="1.6" />
            <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1" />
          </svg>
          <span>{COLONY_KEY.featured}</span>
        </li>
      </ul>
    </div>
  );
}

/** The panel's inside before the colony is known. */
export function ColonyShape({ size = 2 }: { size?: number }) {
  return (
    <>
      <div className={styles.grid}>
        <ColonyHeader figures={colonyFigures({ keyPeople: 5 })} loading />
        <div className={`${styles.frame} ${styles.cells}`} data-testid="colony-field" />
      </div>
      <p className={styles.caption} aria-hidden="true">
        <span className={styles.shape} data-shape>{colonyCaption({ leaders: size, population: 30, keyPeople: 5 })}</span>
      </p>
      <ColonyKey />
    </>
  );
}
