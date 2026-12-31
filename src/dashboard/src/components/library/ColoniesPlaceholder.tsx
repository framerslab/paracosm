/**
 * What stands for a run's colonies in the Library's open run while its replay
 * is read: the same grid, heads, fields and key as WatchGridPanels draws
 * (`layout="library"`), each a quiet block in its own box, so the verdict and
 * the keys under them stand where they will. The words that set a box's
 * height are in it, unseen: the leaders' names the row knows, and a colony's
 * facts and the key as a run of the engine's writes them.
 *
 * Pure: it reads nothing, and its widths are the stylesheet's. The Library's
 * own placeholder (LibraryPlaceholder.tsx) draws it with no props, as a pair.
 *
 * @module paracosm/dashboard/library/ColoniesPlaceholder
 */
import type { ReactNode } from 'react';
import { Placeholder, PlaceholderLine } from '../shared/Loading';
import gridStyles from '../sim/WatchGridPanels.module.scss';
import panelStyles from './RunPanel.module.scss';
import styles from './ColoniesPlaceholder.module.scss';
import { TileKey } from '../viz/grid/TileKey';

/** The ranked list's row height, from which only the rows in view are drawn. */
export const RANK_ROW = 48;
/** How many rows the ranked list shows before it scrolls. */
export const RANK_ROWS_SHOWN = 5;
/** How many leaders a run has before a find field stands over their list. */
export const FIND_FROM = 13;

/** The line over a run's ranked leaders. */
export function rankedWords(count: number): string {
  return `${count.toLocaleString()} leaders, ranked by population at the last turn`;
}

/** A block over words that are there for their size and not to be read. */
export function UnreadWords({ children }: { children: ReactNode }) {
  return (
    <span className={styles.words} aria-hidden="true">
      <span className={styles.unseen}>{children}</span>
      <Placeholder className={styles.cover} />
    </span>
  );
}

/**
 * @param names The run's first two leaders, as its row names them.
 * @param count How many leaders the run has: one colony for one, two for more, and on a phone the first with the two leaders' switch over it.
 * @param turns The turns the run played.
 */
export function ColoniesPlaceholder({ names = [], count = 2, turns = 6 }: {
  names?: readonly string[];
  count?: number;
  turns?: number;
}) {
  const places = count === 1 ? [0] : [0, 1];
  return (
    <div className={gridStyles.pair} data-layout="library" data-watch-place={1}>
      {count === 2 && <div className={gridStyles.placeSwitch}><div className={styles.switch}><Placeholder fill /></div></div>}
      {places.map(place => (
        <div key={place} className={gridStyles.column} data-place={place + 1}>
          <div className={gridStyles.panel} data-placeholder-box={`colony-${place + 1}`}>
            <p className={gridStyles.colonyHead}><UnreadWords><b>{names[place] ?? 'Dietrich Voss'}</b> · 48 of 48 alive</UnreadWords></p>
            <p className={gridStyles.colonyFacts}>
              <UnreadWords>{`The Visionary · Turn\u00a0${turns} · Year\u00a02075, 40\u00a0years\u00a0in · 6\u00a0departments`}</UnreadWords>
            </p>
            <div className={styles.field}><Placeholder fill /></div>
          </div>
          {/* The column's foot, empty in the Library, keeps its gap. */}
          <div className={gridStyles.below} />
        </div>
      ))}
      <div className={styles.key}>
        <div className={styles.unseen}><TileKey className={gridStyles.legend} featured gap={count > 1} lost={count > 1} /></div>
        <Placeholder className={styles.cover} />
      </div>
    </div>
  );
}

/** What stands for the ranked leaders of a run of three and more (LeadersRanked, RunPanel.tsx) while they are read: their count is known, so the list's height is. */
export function RankedPlaceholder({ count }: { count: number }) {
  return (
    <div className={panelStyles.ranked} data-placeholder-box="ranked">
      <div className={panelStyles.rankedHead}><span>{rankedWords(count)}</span></div>
      {count >= FIND_FROM && <div className={styles.switch}><Placeholder fill /></div>}
      <div className={panelStyles.rankedScroll} style={{ blockSize: `${Math.min(RANK_ROW * RANK_ROWS_SHOWN, RANK_ROW * count + 2)}px`, overflow: 'hidden' }}>
        {Array.from({ length: Math.min(count, RANK_ROWS_SHOWN) }, (_, index) => (
          <div key={index} className={styles.rankedRow} style={{ blockSize: `${RANK_ROW}px` }}><PlaceholderLine width={index % 2 ? '45%' : '55%'} /></div>
        ))}
      </div>
    </div>
  );
}
