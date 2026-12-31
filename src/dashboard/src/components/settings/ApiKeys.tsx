/**
 * API keys: a row for each model provider whose key a visitor can give, the
 * one the runs use marked in its own row, and under them where a key goes.
 * On a dashboard someone runs themselves the rows go on with the models on
 * their computer and the other providers its server knows (OtherProviders).
 *
 * A second key never moves the runs: the provider in use stays in use until
 * Use for runs is pressed on the other row, or its key is taken away.
 *
 * @module paracosm/dashboard/settings/ApiKeys
 */
import { useId, useRef, useState } from 'react';
import { readTabKeyOverrides, type ModelChoice } from '../../hooks/useLastLaunchConfig';
import { Chevron } from '../quickstart/first-screen/marks';
import { WordShape } from '../shared/WordShape';
import { AskRemove, KeyRow, useNextFocus } from './KeyRow';
import { isTieredProvider } from './modelTiers';
import { OtherProviders } from './OtherProviders';
import { KEY_PAGES, KEY_PROVIDERS, providerLabel } from './providers';
import { canUse, inUse, runsOn, runsUse, type RunsOn, type SettingsServer } from './runsOn';
import { visitorKeyTransportError } from './sessionProviderKeys';
import {
  API_KEYS, askRemoveAll, ENV_SENTENCE, FREE_RUNS_AGAIN, freeRunsSentence, keptWords, KEY_STORY, keySaved, keyStory, needsNoKey, NEXT_USES_IT,
  NO_KEY_ANYWHERE, NO_KEY_IS_SET, NOT_ADDED, OWN_KEY_SENTENCE, REFUSED_ON_OWN_SERVER, REFUSED_SENTENCE, REMOVE_ALL_KEYS, removedWords,
  RUN_IT_YOURSELF, SERVER_HAS_ONE, setLimitAt, type FreeRunFacts,
} from './settingsWords';
import { KeyStoryWaiting, SentenceWaiting } from './SettingsWaiting';
import type { KeyName, TabKeys } from './useTabKeys';
import styles from './SettingsScreen.module.scss';

export interface ApiKeysProps {
  keys: TabKeys;
  choice: ModelChoice;
  /** Makes a change over the choice as it is saved now. */
  onChoose: (change: (now: ModelChoice) => ModelChoice) => void;
  server: SettingsServer & { visitorKeyIdleMinutes?: number };
  runs: RunsOn;
  free: FreeRunFacts;
  /** Told once the runs are sent to another provider from here, so the status says so. */
  onUsed: () => void;
  /** The provider's row a link into Settings asks for, until it has the focus. */
  asked: KeyName | null;
  onAsked: () => void;
}

export function ApiKeys({ keys, choice, onChoose, server, runs, free, onUsed, asked, onAsked }: ApiKeysProps) {
  const root = useRef<HTMLElement>(null);
  const headingId = useId();
  const noticeId = useId();
  const storyId = useId();
  const [askingAll, setAskingAll] = useState(false);
  const [told, setTold] = useState(false);
  const focusOn = useNextFocus(root);

  const known = server.status === 'ready';
  const waiting = server.status === 'loading';
  const hosted = server.hostedDemo === true;
  const label = (id: string) => providerLabel(id, server.providers);
  const savedProviders = KEY_PROVIDERS.filter(id => keys.saved(id) !== undefined);
  const refusedInUse = runs.by === 'own' && keys.refused(runs.provider as KeyName);
  const transport = visitorKeyTransportError();
  // Each provider's field stands open while there is no key a run could go out on but the demo's own.
  const nobodysKey = savedProviders.length === 0
    && (runs.by === 'free' || runs.by === 'unknown' || (runs.by === 'nobody' && isTieredProvider(runs.provider)));

  const sentence = refusedInUse ? (known && !hosted ? REFUSED_ON_OWN_SERVER : REFUSED_SENTENCE)
    : !known ? (runs.by === 'own' ? OWN_KEY_SENTENCE : null)
      : hosted ? (runs.by === 'own' ? OWN_KEY_SENTENCE : freeRunsSentence(free))
        : runs.by === 'nobody' && isTieredProvider(runs.provider) ? NO_KEY_ANYWHERE : ENV_SENTENCE;

  /** Saves a provider's key, keeps the runs where they were when another key of the tab had them, and says both. */
  const save = (name: KeyName, key: string): string => {
    if (runs.by === 'own' && runs.provider !== name) {
      const { provider } = runs;
      onChoose(now => (now.provider === provider ? now : { ...now, provider }));
    }
    const stored = keys.save(name, key);
    // The keys as they are now, since this draw still holds the ones from before.
    const next = runsOn(runs.by === 'own' ? { ...choice, provider: runs.provider } : choice, readTabKeyOverrides(), server);
    const usesIt = next.by === 'unknown' || next.by === 'free' || next.by === 'nobody' || next.provider === name;
    return keySaved(label(name), stored, usesIt ? NEXT_USES_IT : `${runsUse(next, { label })}.`);
  };

  const sendRunsTo = (provider: string) => {
    onChoose(now => ({ ...now, provider }));
    onUsed();
  };

  const removal = keys.removal;
  const then = runs.by === 'free' ? FREE_RUNS_AGAIN : runs.by === 'nobody' ? NO_KEY_IS_SET : runs.by === 'unknown' ? '' : `${runsUse(runs, { label })}.`;
  const removalWords = removal && (
    <>
      <span>{removedWords(removal, then)}</span>
      {removal.server === 'failed' && <button type="button" className={styles.button} onClick={keys.retry}>Try again</button>}
    </>
  );
  const oneRemoved = (name: KeyName) => (removal?.names.length === 1 && removal.names[0] === name ? removalWords : null);

  // The provider whose own limit the link goes to: the one in use, else one with a key here, else the first.
  const limitAt = runs.by === 'own' && isTieredProvider(runs.provider) ? runs.provider : savedProviders[0] ?? KEY_PROVIDERS[0];
  const story = keyStory({ hosted: known ? hosted : undefined, idleMinutes: server.visitorKeyIdleMinutes });
  const storyShut = savedProviders.length > 0;
  const limitLink = (
    <a className={styles.link} href={KEY_PAGES[limitAt].limit} target="_blank" rel="noopener noreferrer">
      {setLimitAt(label(limitAt))}<span className="sr-only">, in a new tab</span>
    </a>
  );
  const yourselfLink = waiting ? <span className={styles.link}><WordShape words={RUN_IT_YOURSELF} /></span>
    : hosted ? <a className={styles.link} href="/#get-started">{RUN_IT_YOURSELF}</a> : null;
  const listed = runs.by === 'local' ? server.providers?.find(entry => entry.id === runs.provider) : undefined;

  return (
    <section ref={root} role="group" aria-labelledby={headingId} className={styles.keys} data-testid="settings-key-group">
      <div className={styles.sectionHead}>
        <h2 id={headingId} className={styles.heading} data-text="heading">{API_KEYS}</h2>
        {keys.names.length >= 2 && !askingAll && (
          <button
            type="button"
            className={styles.button}
            data-part="remove-all"
            onClick={() => { setAskingAll(true); focusOn('[data-part="keep"]'); }}
          >
            {REMOVE_ALL_KEYS}
          </button>
        )}
      </div>
      {askingAll && keys.names.length > 0 && (
        <div className={styles.askAll}>
          <AskRemove
            question={askRemoveAll(keys.names.length)}
            remove={REMOVE_ALL_KEYS}
            keep="Keep them"
            onRemove={() => {
              setAskingAll(false);
              keys.remove(keys.names);
              focusOn(`#key-${KEY_PROVIDERS[0]}`);
            }}
            onKeep={() => { setAskingAll(false); focusOn('[data-part="remove-all"]'); }}
          />
        </div>
      )}
      <div role="status" className={styles.note}>{removal && removal.names.length > 1 ? removalWords : null}</div>
      {sentence === null
        ? <SentenceWaiting />
        : <p className={styles.sentence} data-text="body">{sentence}</p>}
      {transport && <p id={noticeId} role="status" className={styles.transport}>{transport}</p>}
      <div className={styles.rows}>
        {KEY_PROVIDERS.map(id => (
          <KeyRow
            key={id}
            name={id}
            label={label(id)}
            keyPage={KEY_PAGES[id].keys}
            keys={keys}
            none={waiting ? <WordShape words={NOT_ADDED} /> : known && !hosted && server.keys?.[id] ? SERVER_HAS_ONE : NOT_ADDED}
            open={nobodysKey}
            inUse={inUse(runs, id)}
            onUse={known || keys.saved(id) !== undefined ? (canUse(id, choice, keys.overrides, server) ? () => sendRunsTo(id) : undefined) : undefined}
            refusedBy={transport ? noticeId : undefined}
            onSave={key => save(id, key)}
            removed={oneRemoved(id)}
            asked={asked === id}
            onAsked={onAsked}
          />
        ))}
        {known && !hosted && <OtherProviders choice={choice} onChoose={onChoose} server={server} runs={runs} onUsed={onUsed} />}
      </div>
      {runs.by === 'local' ? (
        <p className={styles.story} data-testid="settings-provider-key-note">
          {needsNoKey(label(runs.provider), runs.place, { variable: listed?.urlEnv ?? 'its address', fallback: listed?.defaultBaseUrl ?? 'its own port' })}
        </p>
      ) : (
        <div className={styles.storyPart} data-testid="visitor-key-notes">
          <p id={storyId} className={styles.story}>
            {keptWords(savedProviders.every(id => keys.stored(id)))}
            {(!storyShut || told) && (waiting ? <>{' '}<KeyStoryWaiting /></> : ` ${story}`)}
          </p>
          <div className={styles.links}>
            {storyShut && (
              <button type="button" className={`${styles.link} ${styles.more}`} aria-expanded={told} aria-controls={storyId} onClick={() => setTold(!told)}>
                <span>{KEY_STORY}</span><Chevron className={styles.chevron} />
              </button>
            )}
            {limitLink}
            {(!storyShut || told) && yourselfLink}
          </div>
        </div>
      )}
      {runs.by === 'local' && savedProviders.length > 0 && <p className={styles.story}>{keptWords(savedProviders.every(id => keys.stored(id)))}</p>}
    </section>
  );
}
