import { Placeholder } from '../shared/Loading';
import areaStyles from '../files/FileDropArea.module.scss';
import tabStyles from '../quickstart/RunSectionTabs.module.scss';
import { BUILTIN_STARTS, figuresLine } from './creator/builtinStarts';
import listStyles from './creator/StartList.module.scss';
import {
  BUILTINS_HEAD, CHOOSE_A_FILE, FILES_NOTE, FILE_KINDS, OWN_STARTS, SCENARIO_FILE_REFERENCE,
  SCENARIO_REFERENCE, START_FROM, START_HEADING, START_LEAD, STUDIO_SUB_TABS, YOUR_SCENARIOS,
} from './startWords';
import own from './StudioPlaceholder.module.scss';
import styles from './StudioTab.module.scss';

/** A row of the Start from list, in the list's own classes. */
function Row({ name, lines }: { name: string; lines: readonly string[] }) {
  return (
    <div className={listStyles.row}>
      <span className={listStyles.name}>{name}</span>
      {lines.map(line => <span key={line} className={listStyles.second}>{line}</span>)}
    </div>
  );
}

/** The creator while the scenario an address names is read: its title, its row of keys and its panes. */
export function CreatorPlaceholder() {
  return (
    <div className={own.creator}>
      <Placeholder className={own.title} />
      <Placeholder className={own.keys} />
      <Placeholder className={own.panes} />
    </div>
  );
}

/**
 * Studio while its code loads: the start screen itself, in the tab's own
 * classes, since every word of it is known. Only the visitor's own scenarios
 * are waited for, so a block stands in the box of their first row. An address
 * that opens another screen (`opens`) shows the tab row and what that screen
 * is known to hold: a scenario named in the address opens in the creator, and
 * Branches keeps its own page.
 *
 * It reads nothing of the browser, so the build can write it into the page
 * the server sends (src/shell/frames.tsx).
 */
export function StudioPlaceholder({ opens = 'start' }: { opens?: 'start' | 'scenario' | 'branches' }) {
  return (
    <div className={styles.tab}>
      <div className={tabStyles.row}>
        <div className={tabStyles.tabs}>
          <div className={tabStyles.list}>
            {STUDIO_SUB_TABS.map(({ id, label }) => {
              const chosen = (opens === 'branches') === (id === 'branches');
              return (
                <button key={id} type="button" tabIndex={-1} data-chosen={chosen}
                  className={`${tabStyles.tab} ${chosen ? own.chosen : ''}`}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {opens === 'branches' && <div className={own.branches}><Placeholder className={own.title} /><Placeholder className={own.lines} /></div>}
      {opens === 'scenario' && <CreatorPlaceholder />}
      {opens === 'start' && (
        <div>
          <section className={areaStyles.area}>
            <div className={areaStyles.headRow}>
              <h2 className={areaStyles.heading}>{START_HEADING}</h2>
              <button type="button" tabIndex={-1} className={areaStyles.choose}>{CHOOSE_A_FILE}</button>
            </div>
            <p className={areaStyles.lead}>{START_LEAD}</p>
            <div className={styles.startColumns}>
              <section className={listStyles.start}>
                <h3 className={listStyles.heading}>{START_FROM}</h3>
                <div className={listStyles.list} data-placeholder-box="start-list">
                  {OWN_STARTS.map(({ key, name, lines }) => <Row key={key} name={name} lines={lines} />)}
                  <div className={listStyles.group}>
                    <div className={listStyles.groupHead}>
                      <span className={listStyles.groupName}>{BUILTINS_HEAD.name}</span>
                      <span className={listStyles.second}>{BUILTINS_HEAD.line}</span>
                    </div>
                    {BUILTIN_STARTS.map(start => <Row key={start.id} name={start.name} lines={[start.summary, figuresLine(start)]} />)}
                  </div>
                </div>
              </section>
              <div className={styles.startSide}>
                <section className={listStyles.start}>
                  <h3 className={listStyles.heading}>{YOUR_SCENARIOS}</h3>
                  <Placeholder box="your-scenarios" className={listStyles.waitingRow} />
                </section>
                <aside className={styles.filesLine}>
                  <ul>
                    {FILE_KINDS.map(({ name, rest }) => <li key={name}><strong>{name}</strong>{` · ${rest}`}</li>)}
                  </ul>
                  <p>{FILES_NOTE}</p>
                  <p><a tabIndex={-1} href={SCENARIO_REFERENCE} className={styles.referenceLink}>{SCENARIO_FILE_REFERENCE}</a></p>
                </aside>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
