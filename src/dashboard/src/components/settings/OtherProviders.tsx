/**
 * The providers beyond OpenAI and Anthropic, on a dashboard someone runs
 * themselves: a row for each model on their own computer, with its name and
 * its address while the runs use it, and one list of every other provider
 * the server knows, whose key is read from the server's own .env. The hosted
 * demo draws none of this: it runs on two providers alone.
 *
 * @module paracosm/dashboard/settings/OtherProviders
 */
import { useId, useRef } from 'react';
import type { ModelChoice, ProviderChoice } from '../../hooks/useLastLaunchConfig';
import { UseForRuns, useNextFocus } from './KeyRow';
import { isTieredProvider } from './modelTiers';
import type { ListedProvider } from './providers';
import { chosenProviderPart, modelAddress, withProviderChoice } from './runChoices';
import { inUse, modelPlace, type RunsOn, type SettingsServer } from './runsOn';
import {
  ADDRESS_FIELD, ADDRESS_FORM, ANOTHER_PROVIDER, CHOOSE_ONE, emptyAddress, everyRoleRunsOnIt, MODEL_FIELD, onThisComputer,
  PROVIDERS_DID_NOT_LOAD, PULL_FIRST, readsKeyFrom, takesNoKey,
} from './settingsWords';
import styles from './SettingsScreen.module.scss';

export interface OtherProvidersProps {
  choice: ModelChoice;
  onChoose: (change: (now: ModelChoice) => ModelChoice) => void;
  server: SettingsServer;
  runs: RunsOn;
  onUsed: () => void;
}

/** The model and, on this computer, the address the runs use on a provider, with what each empty one means. */
function ProviderFields({ provider, choice, onChoose }: Pick<OtherProvidersProps, 'choice' | 'onChoose'> & { provider: ListedProvider }) {
  const hint = useId();
  const { model = '', baseUrl = '' } = chosenProviderPart(choice, provider.id);
  const set = (part: ProviderChoice) =>
    onChoose(now => withProviderChoice(now, provider.id, { ...chosenProviderPart(now, provider.id), ...part }));
  const address = modelAddress(baseUrl);
  const place = modelPlace(provider, baseUrl);
  const addressNote = address === null ? ADDRESS_FORM
    : typeof place === 'object' ? `Prompts go to ${place.host}.`
      : address === '' && provider.urlEnv && provider.defaultBaseUrl ? emptyAddress(provider.urlEnv, provider.defaultBaseUrl) : null;
  return (
    <>
      <div className={styles.providerFields} data-testid="settings-provider-model" data-both={provider.local || undefined}>
        <div className={styles.labelled}>
          <label htmlFor="provider-model-input">{MODEL_FIELD}</label>
          <input
            id="provider-model-input"
            type="text"
            autoComplete="off"
            spellCheck={false}
            value={model}
            onChange={event => set({ model: event.target.value })}
            placeholder={provider.defaultModel ?? 'Model name'}
            className={`${styles.field} ${styles.code}`}
            aria-describedby={`${hint}-model`}
          />
        </div>
        {provider.local && (
          <div className={styles.labelled}>
            <label htmlFor="provider-base-url-input">{ADDRESS_FIELD}</label>
            <input
              id="provider-base-url-input"
              type="url"
              autoComplete="off"
              spellCheck={false}
              value={baseUrl}
              onChange={event => set({ baseUrl: event.target.value })}
              onBlur={() => {
                // Its short form is written out, so the address shown is the one a run goes to.
                if (address && address !== baseUrl) set({ baseUrl: address });
              }}
              placeholder={provider.defaultBaseUrl ?? 'http://localhost:11434'}
              className={`${styles.field} ${styles.code}`}
              aria-invalid={address === null || undefined}
              aria-describedby={addressNote ? `${hint}-address` : undefined}
            />
          </div>
        )}
      </div>
      <p id={`${hint}-model`} className={styles.fieldNote}>
        {provider.local
          ? <>{PULL_FIRST} <code>{`ollama pull ${model.trim() || provider.defaultModel || '<model>'}`}</code></>
          : everyRoleRunsOnIt(provider.defaultModel)}
      </p>
      {provider.local && addressNote && <p id={`${hint}-address`} role={address === null ? 'alert' : undefined} className={styles.fieldNote}>{addressNote}</p>}
    </>
  );
}

export function OtherProviders({ choice, onChoose, server, runs, onUsed }: OtherProvidersProps) {
  const root = useRef<HTMLDivElement>(null);
  const focusOn = useNextFocus(root);
  const selectId = useId();
  const others = (server.providers ?? []).filter(entry => !isTieredProvider(entry.id));
  if (others.length === 0) return <p className={styles.quietLine}>{PROVIDERS_DID_NOT_LOAD}</p>;

  const local = others.filter(entry => entry.local);
  const hosted = others.filter(entry => !entry.local);
  // Nobody's key is a provider chosen too: its row says what it waits for.
  const chosen = runs.by === 'nobody' || runs.by === 'server' ? hosted.find(entry => entry.id === runs.provider) : undefined;
  const sendRunsTo = (provider: string | undefined) => {
    onChoose(({ provider: _was, ...now }) => (provider === undefined ? now : { ...now, provider }));
    onUsed();
  };
  return (
    <div ref={root} className={styles.others}>
      {local.map(provider => {
        const used = inUse(runs, provider.id);
        const name = onThisComputer(provider.label);
        return (
          <div key={provider.id} role="group" aria-label={name} className={styles.row} data-provider={provider.id} data-state={used ? 'provider' : 'none'} data-use={used ? 'words' : 'button'}>
            <div className={styles.head}><h3 className={styles.name}>{name}</h3></div>
            <UseForRuns
              label={provider.label}
              inUse={used}
              onUse={() => { sendRunsTo(provider.id); focusOn(`[data-provider="${provider.id}"] [data-part="use"]`); }}
            />
            {used && <ProviderFields provider={provider} choice={choice} onChoose={onChoose} />}
          </div>
        );
      })}
      {hosted.length > 0 && (
        <div className={styles.row} data-state="choose">
          <label htmlFor={selectId} className={styles.name}>{ANOTHER_PROVIDER}</label>
          <select
            id={selectId}
            className={`pc-select ${styles.select}`}
            value={chosen?.id ?? ''}
            onChange={event => sendRunsTo(event.target.value || undefined)}
          >
            <option value="">{CHOOSE_ONE}</option>
            {hosted.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
        </div>
      )}
      {chosen && (
        <div role="group" aria-label={chosen.label} className={styles.row} data-provider={chosen.id} data-state="provider">
          <div className={styles.head}><h3 className={styles.name}>{chosen.label}</h3></div>
          <UseForRuns label={chosen.label} inUse={inUse(runs, chosen.id)} />
          <ProviderFields provider={chosen} choice={choice} onChoose={onChoose} />
          <p className={styles.fieldNote} data-testid="settings-provider-key-note">
            {chosen.keyEnv ? readsKeyFrom(chosen.label, chosen.keyEnv, chosen.keySet === true) : takesNoKey(chosen.label)}
          </p>
        </div>
      )}
    </div>
  );
}
