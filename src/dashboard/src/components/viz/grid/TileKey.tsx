/**
 * The line under the colony fields that says what their tiles and marks are,
 * in the words and the order the home page's key has. A mark is in the key
 * where the run draws it: the key stays the same from turn to turn, so no turn
 * moves the fields.
 *
 * @module paracosm/dashboard/viz/grid/TileKey
 */
import type { CSSProperties, ReactNode } from 'react';
import { TILE_OPACITY } from './fieldTiles';
import { MarkGlyph } from './FieldMarks';
import styles from './Field.module.scss';

/** A mood and the colour Visualization's Mood view rings a person in. */
export interface MoodSwatch {
  mood: string;
  color: string;
}

/**
 * The key under a run's result, where the fields show the run at one turn and
 * mark no source and no tool: what a ring, a square and a cross are.
 */
export function ResultKey({ className, gap = false }: {
  className?: string;
  /** Someone is alive in one colony and dead in the other. */
  gap?: boolean;
}) {
  return (
    <p className={[styles.key, styles.resultKey, className].filter(Boolean).join(' ')} data-testid="tile-key">
      <span>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle className={styles.keyRing} cx="8" cy="8" r="5" /></svg>
        A person
      </span>
      <span>
        <svg width="35" height="16" viewBox="0 0 35 16" aria-hidden="true" focusable="false">
          {[4, 2].map((strength, i) => <rect key={strength} className={styles.keyTile} x={i * 19} width="16" height="16" fillOpacity={TILE_OPACITY[strength]} />)}
        </svg>
        Game of Life squares: bright ones are new, dim ones older
      </span>
      {gap && <>
        <span>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path className={styles.keyGap} strokeLinecap="round" d="M3 3l10 10M13 3L3 13" /></svg>
          Died here, alive in the other colony
        </span>
        <span>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><circle className={styles.keyGap} cx="8" cy="8" r="5" /></svg>
          Alive only here
        </span>
      </>}
    </p>
  );
}

export function TileKey({ className, featured = false, gap = false, lost = false, rejected = false, higher = false, sources = true, moods, reuse = false, note, end }: {
  className?: string;
  /** Sources are marked on these fields: false where a view marks only tools. */
  sources?: boolean;
  /** Visualization's Mood view: each person's outer ring takes their mood's colour. */
  moods?: readonly MoodSwatch[];
  /** Visualization's Forge view: a line joins a tool to the department that used it again. */
  reuse?: boolean;
  /** Words that lead the key: what the view on screen counts. */
  note?: ReactNode;
  /** Some people on these fields are named there: their ring is double. */
  featured?: boolean;
  /** Someone is alive in one colony and dead in the other. */
  gap?: boolean;
  lost?: boolean;
  /** The judge turned a tool down. */
  rejected?: boolean;
  /** The higher of two leaders' figures has its mark. */
  higher?: boolean;
  /** What closes the line's last line, as Visualization's keyboard list does. Phrasing content only. */
  end?: ReactNode;
}) {
  return (
    <p className={[styles.key, className].filter(Boolean).join(' ')} data-testid="tile-key">
      {note && <span className={styles.keyNote}>{note}</span>}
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
      {moods && moods.length > 0 && <span>
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
          <circle className={styles.keyRing} cx="10" cy="10" r="4.5" /><circle className={styles.keyMood} cx="10" cy="10" r="8" />
        </svg>
        Outer ring: mood
      </span>}
      {moods?.map(({ mood, color }) => <span key={mood}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <circle className={styles.keySwatch} cx="8" cy="8" r="5.5" style={{ '--swatch': color } as CSSProperties} />
        </svg>
        {mood}
      </span>)}
      <span><MarkGlyph kind="tool" size={18} />Tool</span>
      {rejected && <span><MarkGlyph kind="tool" rejected size={18} />Rejected tool</span>}
      {reuse && <span>
        <svg width="28" height="16" viewBox="0 0 28 16" aria-hidden="true" focusable="false">
          <path className={styles.keyReuseCase} d="M2 4h12v8h12" /><path className={styles.keyReuse} d="M2 4h12v8h12" />
        </svg>
        Line: a tool used again on a later turn
      </span>}
      {sources && <span><MarkGlyph kind="source" size={18} />Source</span>}
      {higher && <span><span className={styles.keyHigher} aria-hidden="true">▴</span>Higher figure</span>}
      {end}
    </p>
  );
}
