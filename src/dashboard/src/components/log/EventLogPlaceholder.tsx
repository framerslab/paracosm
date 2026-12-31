/**
 * The Event Log while its run is read: the row of controls, the column heads
 * and as many rows as the panel holds, each a block in its own place. The
 * heads are the log's own and stand in both. Pure, so Settings' placeholder
 * draws it too while the tab's code is on its way.
 *
 * @module paracosm/dashboard/log/EventLogPlaceholder
 */
import { Placeholder, PlaceholderLine } from '../shared/Loading';
import { LOG_COLUMNS } from './eventLogWords';
import barStyles from './EventLogFilterBar.module.scss';
import styles from './EventLogRows.module.scss';

/** The column heads. They name the columns to the eye; a row's own cells name it to a screen reader. */
export function EventLogHeads() {
  return (
    <div className={styles.headBox} aria-hidden="true">
      <div className={styles.heads}>
        <span className={styles.no}>{LOG_COLUMNS.no}</span>
        <span className={styles.turn}>{LOG_COLUMNS.turn}</span>
        <span className={styles.leader}>{LOG_COLUMNS.leader}</span>
        <span className={styles.what}>{LOG_COLUMNS.what}</span>
        <span className={styles.kind}>{LOG_COLUMNS.kind}</span>
      </div>
    </div>
  );
}

/** How wide each row draws what happened, in turn. */
const ROWS = ['46%', '72%', '58%', '84%', '64%', '38%', '76%', '52%', '68%', '44%'] as const;

/** The controls, on a phone the count under them, and the rows under their heads. */
export function EventLogPlaceholder() {
  return (
    <>
      <div className={barStyles.bar} data-placeholder-box="log-controls">
        <div className={barStyles.row}>
          <Placeholder className={barStyles.outlineFind} />
          <Placeholder className={barStyles.outlineKey} />
          <Placeholder className={barStyles.outlineKey} />
          <Placeholder className={barStyles.outlineTurns} />
        </div>
        <div className={`${barStyles.under} ${barStyles.outlineUnder}`}><PlaceholderLine width="5.5em" /></div>
      </div>
      <EventLogHeads />
      <div className={`${styles.scroller} ${styles.still}`}>
        {ROWS.map((width, line) => (
          <div key={line} className={styles.item}>
            <div className={styles.row}>
              <span className={styles.no}><PlaceholderLine width="1.5em" /></span>
              <span className={styles.what}><PlaceholderLine width={width} /></span>
              <span className={styles.meta}>
                <span className={styles.turn}><PlaceholderLine width="1em" /></span>
                <span className={styles.leader}><PlaceholderLine width="5.5em" /></span>
                <span className={styles.kind}><PlaceholderLine width="8em" /></span>
              </span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
