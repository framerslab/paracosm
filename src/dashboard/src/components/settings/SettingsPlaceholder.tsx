/**
 * Settings before its code or the server's answers are in: the tab row, the
 * two columns with their headings and what each row is called, and a block in
 * the box of everything the page has to be told. The boxes are as tall as the
 * hosted demo's words make them (SettingsWaiting), so nothing moves when the
 * words land.
 *
 * Pure: it is drawn while the tab's module loads and written into the page's
 * HTML by the build. What this browser holds, a key or a kept run, is not
 * known to it, so those boxes are blocks too.
 *
 * @module paracosm/dashboard/settings/SettingsPlaceholder
 */
import { DEFAULT_HISTORY_CAP } from '../../hooks/useLocalHistory.helpers';
import { EventLogPlaceholder } from '../log/EventLogPlaceholder';
import logStyles from '../log/EventLogPanel.module.scss';
import tabStyles from '../quickstart/RunSectionTabs.module.scss';
import { BACK_TO_RUN } from '../quickstart/first-screen/words';
import { Placeholder } from '../shared/Loading';
import { WordShape } from '../shared/WordShape';
import { KeyStoryWaiting, ModelsWaiting, NothingOnScreenWaiting, SentenceWaiting } from './SettingsWaiting';
import {
  API_KEYS, CLEAR, EVENT_LOG, FREE_RUNS_USE_OURS, keptWords, KEY_PROVIDER_NAMES, MODELS_AND_COST, noneKept, RUN_IT_YOURSELF, RUN_ON_SCREEN,
  RUNS_KEPT, SEARCH_FREE, setLimitAt, SETTINGS, STORED_DATA, WEB_SEARCH,
} from './settingsWords';
import styles from './SettingsScreen.module.scss';

const link = `${styles.link} ${styles.nowrap}`;

function Tab({ name, chosen }: { name: string; chosen: boolean }) {
  return <span className={`${tabStyles.tab} ${styles.tab}`} aria-selected={chosen} data-chosen={chosen}>{name}</span>;
}

function KeysPlaceholder() {
  return (
    <div className={styles.keys} data-placeholder-box="keys">
      <div className={styles.sectionHead}><h2 className={styles.heading} data-text="heading">{API_KEYS}</h2></div>
      <SentenceWaiting />
      <div className={styles.rows}>
        {Object.entries(KEY_PROVIDER_NAMES).map(([id, name]) => (
          <div key={id} className={styles.row} data-state="field">
            <div className={styles.head}><h3 className={styles.name}>{name}</h3></div>
            <span className={`${styles.link} ${styles.getKey}`}><WordShape words="Get a key" /></span>
            <div className={styles.fieldPart}>
              <div className={styles.fieldRow} data-placeholder-box={`key-${id}`}><Placeholder className={styles.fieldShape} /></div>
            </div>
          </div>
        ))}
      </div>
      <div className={styles.storyPart}>
        <p className={styles.story}><WordShape words={keptWords(true)} />{' '}<KeyStoryWaiting /></p>
        <div className={styles.links}>
          <span className={styles.link}><WordShape words={setLimitAt(KEY_PROVIDER_NAMES.openai)} /></span>
          <span className={styles.link}><WordShape words={RUN_IT_YOURSELF} /></span>
        </div>
      </div>
    </div>
  );
}

function StoredPlaceholder() {
  return (
    <div className={`${styles.keys} ${styles.stored}`} data-placeholder-box="stored">
      <h2 className={styles.heading} data-text="heading">{STORED_DATA}</h2>
      <div className={styles.rows}>
        <div className={styles.row} data-state="none">
          <div className={styles.head}><h3 className={styles.name}>{RUNS_KEPT}</h3></div>
          <p className={styles.none}><WordShape words={noneKept(DEFAULT_HISTORY_CAP)} /></p>
        </div>
        <div className={styles.row} data-state="none">
          <div className={styles.head}><h3 className={styles.name}>{RUN_ON_SCREEN}</h3></div>
          <p className={styles.none}><NothingOnScreenWaiting /></p>
          <div className={styles.controls}><span className={styles.button}>{CLEAR}</span></div>
        </div>
      </div>
    </div>
  );
}

/** Settings' placeholder. `view` is the tab the address opens on: the settings, or the event log (`sub=log`). */
export function SettingsPlaceholder({ view = 'config' }: { view?: 'config' | 'log' }) {
  return (
    <div className={styles.root} data-view={view}>
      <div className={styles.tabFrame} data-placeholder-box="settings-tabs">
        <div className={styles.tabRow}>
          <div className={styles.tabs}>
            <Tab name={SETTINGS} chosen={view === 'config'} />
            <Tab name={EVENT_LOG} chosen={view === 'log'} />
          </div>
          <div className={styles.status}>
            <p className={styles.statusWords}><WordShape words={FREE_RUNS_USE_OURS} /></p>
            <span className={link}>{BACK_TO_RUN}</span>
          </div>
        </div>
      </div>
      {view === 'log' ? (
        <div className={styles.panel} data-view="log">
          <div className={logStyles.panel}><div className={logStyles.outlines}><EventLogPlaceholder /></div></div>
        </div>
      ) : (
        <div className={styles.panel} data-view="config">
          <div className={styles.columns}>
            <div className={styles.left}><KeysPlaceholder /></div>
            <div className={styles.right}>
              <div className={styles.models}>
                <div className={styles.modelsHead}><h2 className={styles.heading} data-text="heading">{MODELS_AND_COST}</h2></div>
                <ModelsWaiting />
              </div>
              <div className={styles.search} data-placeholder-box="search">
                <div className={styles.sectionHead}><h2 className={styles.heading} data-text="heading">{WEB_SEARCH}</h2></div>
                <p className={styles.quietLine}><WordShape words={SEARCH_FREE} /></p>
                <div className={`${styles.rows} ${styles.services}`} />
              </div>
            </div>
            <div className={styles.leftFoot}><StoredPlaceholder /></div>
          </div>
          {/* The links are words here: a placeholder takes no focus. */}
          <p className={styles.scenariosLine}>
            The scenario, its leaders, the turns and the seed are set on <a>Run</a>. Scenario files are edited in <a>Studio</a>.
          </p>
        </div>
      )}
    </div>
  );
}
