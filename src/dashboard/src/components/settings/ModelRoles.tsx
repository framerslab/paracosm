/**
 * The model each role of a run is on. The cost profile puts one on every
 * role; a role changed here keeps its model under any profile, says so, and
 * goes back to the profile's own with Put back. What the page shows is what
 * the server resolves for the same launch (modelTiers.ts, runChoices.ts).
 *
 * @module paracosm/dashboard/settings/ModelRoles
 */
import type { ModelChoice } from '../../hooks/useLastLaunchConfig';
import { MODEL_TIERS, modelLabel, OFFERED_MODELS, TIER_LABELS, tierModels, type TieredProvider } from './modelTiers';
import { DEFAULT_PROFILE, handPicked, withRole } from './runChoices';
import styles from './SettingsPanel.module.scss';

const CHANGED = 'Changed';
const PUT_BACK = 'Put back';
/** Said of the event director while the commander is on a model put there by hand and the director is on none of its own. */
const FOLLOWS_COMMANDER = `It runs on the ${TIER_LABELS.commander.label}’s model until you choose one here.`;
/** Said in the row of a role whose saved model its provider does not list. */
const notOfferedWords = (saved: string, used: string): string => `${saved} is not offered here. This role uses ${used}.`;

/** The provider the roles run on, what Settings holds, and where a change to it is saved. */
export interface ModelRolesProps {
  provider: TieredProvider;
  choice: ModelChoice;
  /** Saves a change to what Settings holds. */
  onChoose: (change: (now: ModelChoice) => ModelChoice) => void;
}

/** A list a role, on the model a run gives it; a change is saved through `onChoose` as it is made. */
export function ModelRoles({ provider, choice, onChoose }: ModelRolesProps) {
  const { changed, notOffered } = handPicked(choice, provider);
  const models = tierModels(provider, choice.profileId ?? DEFAULT_PROFILE, changed);

  return (
    <fieldset className={`${styles.fieldset} ${styles.keyGroup}`} data-testid="settings-model-group">
      <legend className={styles.legend} data-text="heading">Model Tiers</legend>
      <div className={styles.keysIntro} data-text="body">
        <p className={styles.keysIntroPara}>
          The profile under Economics puts a model on each role. A role you change here keeps your model under every
          profile, until you put it back. Prices are USD per 1M tokens, in and out.
        </p>
        <p className={styles.keysIntroParaLast}>
          Departments write the tools and gain most from a stronger model. Agent reactions are short and many, so a
          cheap one suits them.
        </p>
      </div>
      <div className={`responsive-grid-2 ${styles.grid2}`}>
        {MODEL_TIERS.map(tier => {
          const { label, help } = TIER_LABELS[tier];
          const id = `model-${tier}`;
          const saved = notOffered[tier];
          const followsCommander = tier === 'director' && changed.commander !== undefined && changed.director === undefined;
          const describedBy = [changed[tier] && `${id}-changed`, saved && `${id}-not-offered`, `${id}-help`].filter(Boolean).join(' ');
          return (
            <div key={tier} data-tier={tier}>
              <div className={styles.tierHead}>
                <label htmlFor={id}>{label}</label>
                {changed[tier] && (
                  <>
                    <span id={`${id}-changed`}>{CHANGED}</span>
                    <button
                      type="button"
                      className={styles.putBack}
                      aria-label={`${PUT_BACK} ${label}`}
                      onClick={() => {
                        onChoose(now => withRole(now, provider, tier));
                        // The key leaves with the change: its role's list takes the focus.
                        document.getElementById(id)?.focus();
                      }}
                    >
                      {PUT_BACK}
                    </button>
                  </>
                )}
              </div>
              <select
                id={id}
                className={`pc-select ${styles.input}`}
                value={models[tier]}
                aria-describedby={describedBy}
                onChange={e => {
                  const model = e.target.value;
                  onChoose(now => withRole(now, provider, tier, model));
                }}
              >
                {OFFERED_MODELS[provider].map(model => (
                  <option key={model} value={model}>{modelLabel(model)}</option>
                ))}
              </select>
              {saved && <p id={`${id}-not-offered`} className={styles.fieldHint}>{notOfferedWords(saved, models[tier])}</p>}
              <div id={`${id}-help`} className={styles.fieldHint}>{followsCommander ? FOLLOWS_COMMANDER : help}</div>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}
