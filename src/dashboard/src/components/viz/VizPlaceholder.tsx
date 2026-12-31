/**
 * What Visualization shows with no field to draw: the run's page as blocks
 * while a run is on its way ({@link VizPlaceholder}), and one sentence when
 * there is no run ({@link VizEmpty}). Both are pure, so the build writes
 * either into the page's HTML and the tab draws the same one.
 *
 * @module paracosm/dashboard/viz/VizPlaceholder
 */
import type { ReactNode } from 'react';
import { Placeholder, PlaceholderLine } from '../shared/Loading';
import { WordShape } from '../shared/WordShape';
import emptyStyles from '../layout/EmptyTab.module.scss';
import { GRID_MODE_NAMES } from './grid/GridModePills';
import fieldStyles from './VizField.module.scss';
import rowStyles from './VizTimeline.module.scss';
import styles from './SwarmViz.module.scss';
import own from './VizPlaceholder.module.scss';

/** The tab with no run: one sentence, in the page's column, where the other tabs' empty pages stand. */
export function VizEmpty({ place }: {
  /** The scenario's own word for its place; without it, on a page that has no scenario yet, a bar keeps the word's room. */
  place?: string;
}) {
  return <VizWords>Run a simulation to see the {place ?? <WordShape words="colony" />} visualization.</VizWords>;
}

/** The tab's words where there is nothing to draw. `said` makes them a status a screen reader hears. */
export function VizWords({ said = false, children }: { said?: boolean; children: ReactNode }) {
  return (
    <div className={emptyStyles.empty} data-viz-empty="">
      <div className={emptyStyles.copy}><p data-text="body" role={said ? 'status' : undefined}>{children}</p></div>
    </div>
  );
}

/** The four figures under a field, each a label with its value over its change. */
const FIGURES = ['morale', 'food', 'deaths', 'population'] as const;

/**
 * Visualization while its run is on its way: the row of views and keys, a
 * pair's two fields with their heads and figures (a phone shows one), the
 * timeline and the key line, in the tab's own boxes.
 */
export function VizPlaceholder() {
  return (
    <div className={styles.root}>
      <div className={styles.toolbar} data-placeholder-box="viz-toolbar">
        <div className={`${styles.row} ${own.row}`}>
          <div className={own.views}>{GRID_MODE_NAMES.map(name => <span key={name}>{name}</span>)}</div>
          <Placeholder className={own.menu} />
          <Placeholder className={own.key} />
          <Placeholder className={own.select} />
          <Placeholder className={own.wide} />
          <Placeholder className={own.key} />
          <Placeholder className={own.wide} />
          <Placeholder className={own.wide} />
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.stage}>
          <div className={styles.fields}>
            <div className={styles.fieldRow}>
              {(['a', 'b'] as const).map((side, index) => (
                <div key={side} className={`${fieldStyles.column} ${index === 1 ? own.second : ''}`} data-side={side}>
                  <div className={`${fieldStyles.head} ${own.head}`}>
                    <span className={fieldStyles.who}><PlaceholderLine width="8em" /></span>
                    <span className={fieldStyles.facts}><PlaceholderLine width="16em" /></span>
                  </div>
                  <div className={fieldStyles.field} data-placeholder-box={`viz-field-${index + 1}`}><Placeholder fill /></div>
                  <div className={fieldStyles.figures}>
                    {FIGURES.map(figure => (
                      <div key={figure}>
                        <PlaceholderLine width="5.5em" className={fieldStyles.value} />
                        <PlaceholderLine width="7em" className={fieldStyles.change} />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className={rowStyles.timeline} data-placeholder-box="viz-timeline">
          <Placeholder className={own.keys} />
          <Placeholder className={own.line} />
        </div>
        <div className={`${styles.keyRow} ${own.keyRow}`}><Placeholder className={own.keyLine} /></div>
      </div>
    </div>
  );
}
