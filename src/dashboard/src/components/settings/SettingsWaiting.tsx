/**
 * The parts of Settings that wait for the server, as the tab and its
 * placeholder both draw them: each a bar over the words the hosted demo puts
 * there, so its box has the height it keeps when they come.
 *
 * Whose key pays is one of the things waited for, so nothing here says it:
 * the words stand in no text of the page (WordShape).
 *
 * @module paracosm/dashboard/settings/SettingsWaiting
 */
import { WordShape } from '../shared/WordShape';
import { FREE_RUN_MODELS, freeRunsSentence, keyStory, nothingOnScreen, ROLE_WORDS, serverWords } from './settingsWords';
import styles from './SettingsScreen.module.scss';

/** The figures the hosted demo runs on, which only give the bars their length. */
const DEMO = { aDay: 3, turns: 6, people: 30, idleMinutes: 30 } as const;
/** As long as the model names a free run uses. */
const MODEL_NAME = 'gpt-6.1-terra';

/** The sentence under API keys. */
export function SentenceWaiting() {
  return <p className={styles.sentence} aria-hidden="true"><WordShape words={freeRunsSentence(DEMO)} /></p>;
}

/** What happens to a key, after the first sentence, which waits for nothing. */
export function KeyStoryWaiting() {
  return <WordShape words={keyStory({ hosted: true, idleMinutes: DEMO.idleMinutes })} />;
}

/** What Clear lets go of while no run is on screen. */
export function NothingOnScreenWaiting() {
  return <WordShape words={nothingOnScreen(serverWords(true))} />;
}

/** The models under their heading: each role and what it does, and a bar for the model it runs on. */
export function ModelsWaiting() {
  return (
    <>
      <p className={styles.quietLine} aria-hidden="true"><WordShape words={FREE_RUN_MODELS} /></p>
      <div className={styles.table} data-placeholder-box="models" aria-hidden="true">
        <div className={styles.tableHead}><span>Role</span><span>Model</span></div>
        {Object.entries(ROLE_WORDS).map(([role, { name, does }]) => (
          <div key={role} className={styles.role}>
            <div className={styles.roleName}>
              <span className={styles.roleHead}><span className={styles.name}>{name}</span></span>
              <span className={styles.roleLine}>{does}</span>
            </div>
            <div className={styles.roleModel}><span className={styles.code}><WordShape words={MODEL_NAME} /></span></div>
          </div>
        ))}
      </div>
    </>
  );
}
