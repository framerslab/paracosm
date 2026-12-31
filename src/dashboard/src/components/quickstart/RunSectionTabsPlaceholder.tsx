/**
 * The Run tab's row before its code or its run is known: the two tabs by
 * name with the chosen one marked, and a bar in the run line's place. Pure.
 *
 * @module paracosm/dashboard/quickstart/RunSectionTabsPlaceholder
 */
import { RUN_SECTIONS, type RunSection } from '../../tab-routing';
import { WordShape } from '../shared/WordShape';
import own from './first-screen/RunPlaceholder.module.scss';
import styles from './RunSectionTabs.module.scss';

/** Each tab's name. */
export const RUN_SECTION_NAMES: Record<RunSection, string> = {
  simulation: 'Simulation',
  twin: 'Digital twin',
};

/** The run line's place at the row's right, while the run it names is not known. */
export function RunLineWaiting() {
  return (
    <p className={styles.line} aria-hidden="true">
      <span className={styles.short}><WordShape words="Scenario name · 2 leaders" /></span>
      <span className={styles.whole}><WordShape words="Scenario name · 2 leaders · 6 turns · about 3½ min" /></span>
    </p>
  );
}

/** The row itself, with `section` chosen. */
export function RunSectionTabsPlaceholder({ section }: { section: RunSection }) {
  return (
    <div className={styles.row} data-placeholder-box="run-tabs">
      <div className={styles.tabs}>
        <div className={styles.list}>
          {RUN_SECTIONS.map(id => (
            <span key={id} className={`${styles.tab} ${id === section ? own.chosen : ''}`} data-chosen={id === section}>
              <span className={styles.name}>{RUN_SECTION_NAMES[id]}</span>
            </span>
          ))}
        </div>
      </div>
      <RunLineWaiting />
    </div>
  );
}
