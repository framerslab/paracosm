/**
 * Settings: whose key a run uses, the models it runs on and what they cost,
 * web search, and what this browser keeps, on one screen of two columns, with
 * the event log on a tab beside it. What is chosen here holds from that
 * moment, for Run's Start, Run again and the leaders a run writes. Under the
 * columns, behind one shut row, stands the run form (RunForm.tsx), until Run
 * can do all it does.
 *
 * What the server says of itself, its keys, its providers and its limits,
 * is read once for the page (useServerFacts); opening Settings asks for it
 * again and keeps the answer in hand until the new one comes.
 *
 * @module paracosm/dashboard/settings/SettingsPanel
 */
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { readModelChoice, writeModelChoice, type ModelChoice } from '../../hooks/useLastLaunchConfig';
import type { SimEvent } from '../../hooks/useSSE';
import { setSubTabUrlParam, settingsKeyFocusField, SETTINGS_KEY_REQUEST } from '../../tab-routing';
import { EventLogPanel, type LogFeed } from '../log/EventLogPanel';
import { hostTurnCap, safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import { formatResetTime } from '../quickstart/first-screen/launchFailure';
import { Chevron } from '../quickstart/first-screen/marks';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { limitScope, noFreeRunLeft, useServerFacts } from '../quickstart/first-screen/useServerFacts';
import { ApiKeys } from './ApiKeys';
import { ModelsAndCost, type RunOnScreen } from './ModelsAndCost';
import { providerLabel } from './providers';
import { RunForm } from './RunForm';
import { runsOn, runsUse } from './runsOn';
import { settingsPanelId, SettingsTabRow, settingsTabId, type SettingsView } from './SettingsTabRow';
import { OFFLINE, RUN_FORM, RUN_FORM_HOLDS, runsNow, SETTINGS_DID_NOT_LOAD, type FreeRunFacts } from './settingsWords';
import { StoredData, type StoredDataProps } from './StoredData';
import { useConsentCover } from './useConsentCover';
import { useTabKeys, type KeyName } from './useTabKeys';
import { WebSearch } from './WebSearch';
import styles from './SettingsScreen.module.scss';

export interface SettingsPanelProps {
  /** What the page knows of the feed the events come from, which the log reads for its waiting, failed and missing states. */
  logFeed?: LogFeed;
  /** What this browser keeps, and how the page lets go of it. */
  storedData?: Omit<StoredDataProps, 'hosted' | 'adminWrite'>;
  /** The run's events, which the Event log tab lists. */
  events?: SimEvent[];
  /** The tab to open on: an address that names the event log opens it. */
  initialSubTab?: SettingsView;
  /** The run on screen with its costs, where the page may show them; null for none. */
  runOnScreen?: RunOnScreen | null;
}

/** sessionStorage key: the run form stands open in this tab. A scenario picked in it reloads the page, which finds it open. */
const FORM_OPEN_KEY = 'paracosm:settingsRunForm';

function formWasOpen(): boolean {
  try {
    return window.sessionStorage.getItem(FORM_OPEN_KEY) === 'open';
  } catch {
    return false;
  }
}

function keepFormOpen(open: boolean): void {
  try {
    if (open) window.sessionStorage.setItem(FORM_OPEN_KEY, 'open');
    else window.sessionStorage.removeItem(FORM_OPEN_KEY);
  } catch { /* storage unavailable: the form is shut after a reload */ }
}

export function SettingsPanel({
  events = [], logFeed, initialSubTab = 'config', storedData, runOnScreen = null,
}: SettingsPanelProps = {}) {
  const root = useRef<HTMLDivElement>(null);
  const formId = useId();
  const [view, setView] = useState<SettingsView>(initialSubTab);
  // The tab stays in the address, so a reload or a shared link lands on it; the address names the log alone.
  const chooseView = useCallback((next: SettingsView) => {
    setView(next);
    setSubTabUrlParam(next === 'config' ? null : next);
  }, []);

  // A row asked for by a link takes the focus once the rows are drawn. The header's status asks for one while Settings
  // is open already, on either tab.
  const [asked, setAsked] = useState<KeyName | null>(() => settingsKeyFocusField(window.location.href));
  useEffect(() => {
    const ask = () => {
      chooseView('config');
      setAsked('openai');
    };
    window.addEventListener(SETTINGS_KEY_REQUEST, ask);
    return () => window.removeEventListener(SETTINGS_KEY_REQUEST, ask);
  }, [chooseView]);

  // The form keeps what was typed in it once it was opened, shut again or behind the event log.
  const [formOpen, setFormOpen] = useState(formWasOpen);
  const [formSeen, setFormSeen] = useState(formOpen);
  const turnForm = () => {
    setFormSeen(true);
    setFormOpen(!formOpen);
    keepFormOpen(!formOpen);
  };

  const facts = useServerFacts();
  const server = facts.adminConfig;
  useEffect(() => {
    if (server.status !== 'loading') facts.refreshAdminConfig({ keep: server.status === 'ready' });
  }, []);

  // The provider, the cost profile, the models and web search, as last chosen here, launched or not. Each is saved as it
  // is chosen, so Start, Run again, the leaders, a brief's compile, the Digital twin tab and Studio take it at once.
  const [choice, setChoice] = useState(() => readModelChoice(safeLocalStorage()));
  /** Makes a change over what is saved now, which another tab may have changed since this one read it. */
  const choose = useCallback((change: (now: ModelChoice) => ModelChoice) => {
    const storage = safeLocalStorage();
    const next = change(readModelChoice(storage));
    writeModelChoice(storage, next);
    setChoice(next);
  }, []);

  const keys = useTabKeys();
  const online = useOnline();
  const runs = runsOn(choice, keys.overrides, server);
  const label = (id: string) => providerLabel(id, server.providers);
  const noneLeft = noFreeRunLeft(facts);
  const count = facts.rateLimit.status === 'ready' ? facts.rateLimit.answer : undefined;
  const free: FreeRunFacts = {
    aDay: count?.limit,
    turns: hostTurnCap(facts),
    people: server.demoCaps?.maxPopulation,
    ...(noneLeft ? { spent: { returnAt: count ? formatResetTime(count.resetAt) || undefined : undefined, everyones: limitScope(facts) === 'demo' } } : {}),
  };

  const didNotLoad = server.status === 'error' && runs.by === 'unknown';
  const status = !online ? OFFLINE : didNotLoad ? SETTINGS_DID_NOT_LOAD
    : runsUse(runs, { label, refused: runs.by === 'own' && keys.refused(runs.provider as KeyName), noneLeft });
  // Said once where a press sent the runs to another provider, until a key or the tab changes.
  const [sentTo, setSentTo] = useState(false);
  useEffect(() => setSentTo(false), [keys.overrides, view]);
  const provider = runs.by === 'free' || runs.by === 'unknown' ? undefined : runs.provider;

  useConsentCover(root);
  // The tab row's right end, where the open Event log writes its count.
  const [logCount, setLogCount] = useState<HTMLElement | null>(null);

  return (
    <div ref={root} className={styles.root} data-view={view} data-testid="settings-screen">
      <SettingsTabRow
        view={view}
        onView={chooseView}
        status={status}
        spoken={sentTo && online && !didNotLoad ? runsNow(status) : undefined}
        onRetry={online && didNotLoad ? () => facts.refreshAdminConfig() : undefined}
        end={view === 'log' ? <div ref={setLogCount} /> : undefined}
      />
      <div
        id={settingsPanelId('config')}
        role="tabpanel"
        aria-labelledby={settingsTabId('config')}
        hidden={view !== 'config'}
        className={styles.panel}
        data-view="config"
      >
        {view === 'config' && (
          <>
            <div className={styles.columns}>
              <div className={styles.left}>
                <ApiKeys
                  keys={keys}
                  choice={choice}
                  onChoose={choose}
                  server={server}
                  runs={runs}
                  free={free}
                  onUsed={() => setSentTo(true)}
                  asked={asked}
                  onAsked={() => setAsked(null)}
                />
              </div>
              <div className={styles.right}>
                <ModelsAndCost
                  choice={choice}
                  onChoose={choose}
                  runs={runs}
                  listed={server.providers?.find(entry => entry.id === provider)}
                  label={provider === undefined ? '' : label(provider)}
                  freeModels={count?.models}
                  runOnScreen={runOnScreen}
                />
                <WebSearch keys={keys} choice={choice} onChoose={choose} server={server} runs={runs} />
              </div>
              <div className={styles.leftFoot}>
                {storedData && (
                  <StoredData
                    {...storedData}
                    hosted={server.status === 'ready' ? server.hostedDemo === true : undefined}
                    adminWrite={server.adminWrite === true}
                  />
                )}
              </div>
            </div>
            <p className={styles.scenariosLine} data-testid="settings-scenarios-line">
              Scenarios are made and edited in Studio. <a href="/sim?tab=studio">Open Studio</a>
            </p>
          </>
        )}
        <div className={styles.formPart}>
          <h2 className={styles.formHead}>
            <button
              type="button"
              className={styles.formRow}
              aria-expanded={formOpen}
              aria-controls={formId}
              onClick={turnForm}
            >
              <span className={styles.name}>{RUN_FORM}</span>
              <span className={styles.quiet}>{RUN_FORM_HOLDS}</span>
              <Chevron className={styles.chevron} />
            </button>
          </h2>
          <div id={formId} hidden={!formOpen}>
            {formSeen && <RunForm overrides={keys.overrides} choice={choice} server={server} />}
          </div>
        </div>
      </div>
      <div
        id={settingsPanelId('log')}
        role="tabpanel"
        aria-labelledby={settingsTabId('log')}
        hidden={view !== 'log'}
        className={styles.panel}
        data-view="log"
      >
        {view === 'log' && <EventLogPanel events={events} feed={logFeed} countSlot={logCount} />}
      </div>
    </div>
  );
}
