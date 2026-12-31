/**
 * Web search: one switch that lets departments look sources up while a run
 * plays, and the keys of the services they are looked up with. Until there
 * is a key a run can search with, the switch's place holds Add a search key;
 * the first one saved here turns the search on. A service with a key keeps
 * its row, and the others wait behind the button, which then names them.
 *
 * @module paracosm/dashboard/settings/WebSearch
 */
import { useId, useRef, useState } from 'react';
import type { ModelChoice } from '../../hooks/useLastLaunchConfig';
import { WordShape } from '../shared/WordShape';
import { KeyRow, useNextFocus } from './KeyRow';
import { profileSearches } from './modelTiers';
import { DEFAULT_PROFILE, type ServerKeys } from './runChoices';
import type { RunsOn, SettingsServer } from './runsOn';
import { visitorKeyTransportError } from './sessionProviderKeys';
import {
  ADD_SEARCH_KEY, keySaved, listed, NEXT_RUN_USES_IT, removedWords, SEARCH_BILLED, SEARCH_DOES, SEARCH_FREE, SEARCH_NEEDS_KEY, SEARCH_NEVER,
  SEARCH_ON_NEXT, SEARCH_SERVICES, SERVER_HAS_ONE, WEB_SEARCH,
} from './settingsWords';
import type { KeyName, TabKeys } from './useTabKeys';
import styles from './SettingsScreen.module.scss';

export interface WebSearchProps {
  keys: TabKeys;
  choice: ModelChoice;
  onChoose: (change: (now: ModelChoice) => ModelChoice) => void;
  server: SettingsServer;
  runs: RunsOn;
}

/** The services a run can search with: Cohere ranks what one of them found. */
const SEARCHERS = ['serper', 'tavily', 'firecrawl'] as const;

export function WebSearch({ keys, choice, onChoose, server, runs }: WebSearchProps) {
  const root = useRef<HTMLElement>(null);
  const headingId = useId();
  const lineId = useId();
  const noticeId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const focusOn = useNextFocus(root);

  const free = runs.by === 'free';
  // The keys a server of one's own holds; the hosted demo's are the host's, for no visitor's run.
  const serverKeys: NonNullable<ServerKeys['keys']> = (server.status === 'ready' && !server.hostedDemo && server.keys) || {};
  const savedHere = SEARCHERS.some(name => keys.saved(name) !== undefined);
  const hasKey = !free && (savedHere || !!serverKeys.brave || SEARCHERS.some(name => serverKeys[name]));
  // A search key of the tab's own settles nothing by itself: a free run searches with none.
  const waiting = server.status === 'loading' && (!savedHere || runs.by === 'unknown');
  const never = !profileSearches(choice.profileId ?? DEFAULT_PROFILE);
  const on = hasKey && !never && choice.webSearch === true;

  const line = free ? SEARCH_FREE
    : never ? SEARCH_NEVER
      : !hasKey ? `${SEARCH_DOES} ${SEARCH_NEEDS_KEY}`
        : on ? `${SEARCH_DOES} ${SEARCH_BILLED}` : SEARCH_DOES;
  // While the server has not answered, a key of the tab's own rules the free runs out, and the profile alone can settle the line.
  const lineWaits = waiting && !(runs.by === 'own' && never);

  const hasRow = (name: KeyName) => keys.saved(name) !== undefined || (!free && !!serverKeys[name]);
  const opened = open && !free;
  const rows = SEARCH_SERVICES.filter(({ name }) => opened || hasRow(name));
  const others = free ? [] : SEARCH_SERVICES.filter(({ name }) => !hasRow(name));
  const transport = opened ? visitorKeyTransportError() : undefined;

  const save = (name: KeyName, label: string, key: string): string => {
    // The first key a run can search with is added for the search, so it turns it on.
    const turnsOn = !savedHere && (SEARCHERS as readonly string[]).includes(name);
    const stored = keys.save(name, key);
    setOpen(false);
    if (turnsOn) onChoose(now => ({ ...now, webSearch: true }));
    return keySaved(label, stored, free || never ? '' : turnsOn ? SEARCH_ON_NEXT : on ? NEXT_RUN_USES_IT : '');
  };
  const showOthers = () => {
    setOpen(!open);
    if (!open && others.length > 0) focusOn(`#key-${others[0].name}`);
  };
  const removal = keys.removal && keys.removal.names.length === 1 && SEARCH_SERVICES.some(({ name }) => name === keys.removal?.names[0]) ? keys.removal : null;
  const addKey = (
    <button type="button" className={styles.button} data-part="add-search" aria-expanded={opened} aria-controls={opened ? listId : undefined} onClick={showOthers}>
      {ADD_SEARCH_KEY}
    </button>
  );

  return (
    <section ref={root} role="group" aria-labelledby={headingId} className={styles.search} data-testid="settings-search">
      <div className={styles.sectionHead}>
        <h2 id={headingId} className={styles.heading} data-text="heading" tabIndex={-1}>{WEB_SEARCH}</h2>
        {waiting ? runs.by === 'own' && <span className={styles.buttonRoom}><WordShape words={ADD_SEARCH_KEY} /></span> : hasKey ? (
          <button
            type="button"
            role="switch"
            aria-checked={on}
            aria-labelledby={headingId}
            aria-describedby={lineId}
            aria-disabled={never || undefined}
            className={styles.switch}
            onClick={() => { if (!never) onChoose(now => ({ ...now, webSearch: !on })); }}
          >
            <span className={styles.switchTrack} aria-hidden="true"><span className={styles.knob} /></span>
            <span aria-hidden="true">{on ? 'On' : 'Off'}</span>
          </button>
        ) : others.length > 0 && addKey}
      </div>
      <p id={lineId} className={styles.quietLine}>
        {lineWaits ? <WordShape words={runs.by === 'own' ? `${SEARCH_DOES} ${SEARCH_NEEDS_KEY}` : SEARCH_FREE} /> : line}
      </p>
      {transport && <p id={noticeId} role="status" className={styles.transport}>{transport}</p>}
      <div id={listId} className={`${styles.rows} ${styles.services}`}>
        {rows.map(({ name, label, does, keys: keyPage }) => (
          <KeyRow
            key={name}
            name={name}
            label={label}
            does={does}
            keyPage={keyPage}
            keys={keys}
            none={serverKeys[name] ? SERVER_HAS_ONE : ''}
            refusedBy={transport ? noticeId : undefined}
            onSave={key => save(name, label, key)}
            onRemoved={() => focusOn(opened || (!free && serverKeys[name]) ? `#key-${name}` : free ? 'h2' : '[data-part="add-search"]')}
          />
        ))}
        {hasKey && !opened && !waiting && others.length > 0 && (
          <div className={styles.waitingServices}>
            <span className={styles.quiet}>{listed(others.map(({ label }) => label))}</span>
            {addKey}
          </div>
        )}
      </div>
      <div role="status" className={styles.note}>
        {removal && (
          <>
            <span>{removedWords(removal)}</span>
            {removal.server === 'failed' && <button type="button" className={styles.button} onClick={keys.retry}>Try again</button>}
          </>
        )}
      </div>
    </section>
  );
}
