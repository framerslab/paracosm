/**
 * Models and cost: how much a run may spend on its models, in one choice of
 * four, and the model each role runs on with its prices. While the run on
 * screen has its costs, each role says what it cost there, with a bar as
 * long as its share of the dearest one: the figures Reports breaks down,
 * beside the control that changes them.
 *
 * What the page shows is what the server resolves for the same launch
 * (modelTiers.ts, runChoices.ts). A free run's models are the host's, as
 * words with no price, since the visitor pays for none of them; a provider
 * with one model for every role shows that one.
 *
 * @module paracosm/dashboard/settings/ModelsAndCost
 */
import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { CostBreakdown } from '../../hooks/useGameState';
import type { ModelChoice } from '../../hooks/useLastLaunchConfig';
import { Chevron } from '../quickstart/first-screen/marks';
import { runCostWords } from '../shared/runCost';
import { ECONOMICS_PROFILE_OPTIONS, type DashboardEconomicsProfileId } from './economicsProfiles';
import { useNextFocus } from './KeyRow';
import {
  isTieredProvider, modelLabel, modelPrices, MODEL_TIERS, OFFERED_MODELS, profileLine, tierModels, verdictModel, type ModelTier, type TierModels,
} from './modelTiers';
import type { ListedProvider } from './providers';
import { chosenProviderPart, DEFAULT_PROFILE, handPicked, withRole } from './runChoices';
import type { RunsOn } from './runsOn';
import {
  BILLS_NOTHING, CHANGED, COST_AND_QUALITY, DEFAULT_MODEL, FREE_RUN_MODELS, HOLDS_FROM_NEXT, MODELS_AND_COST, NO_VERDICT, NOT_COUNTED,
  notOfferedWords, oneModelWords, PRICES_ARE, PUT_BACK, ROLE_WORDS, rolesMoved, RUN_ON_SCREEN_COST, RUNS_ON_LEADERS_MODEL,
} from './settingsWords';
import styles from './SettingsScreen.module.scss';

/** The run on screen as this panel reads it, for a run whose costs the page may show. */
export interface RunOnScreen {
  /** What it cost, and what each stage of it did (`GameState.cost`). */
  cost: CostBreakdown;
  /** The model each role ran on, from the run's own record. */
  models?: Readonly<Record<string, string>>;
  /** Its verdict, or why it has none; null until it ends. */
  verdict: Readonly<Record<string, unknown>> | null;
}

export interface ModelsAndCostProps {
  choice: ModelChoice;
  onChoose: (change: (now: ModelChoice) => ModelChoice) => void;
  runs: RunsOn;
  /** The provider the runs go to, as the server lists it. */
  listed?: ListedProvider;
  /** Its name. */
  label: string;
  /** The models a free run uses, by role, as GET /rate-limit names them. */
  freeModels?: Readonly<Record<string, string>>;
  runOnScreen: RunOnScreen | null;
}

type Role = ModelTier | 'verdict';
const ROLES: readonly Role[] = [...MODEL_TIERS, 'verdict'];

/** The stage of the run's costs a role's calls are counted under. */
const STAGE: Readonly<Record<Role, string>> = {
  departments: 'departments', commander: 'commander', director: 'director', judge: 'judge', agentReactions: 'reactions', verdict: 'verdict',
};

/** What a role cost in the run on screen, as its row writes it, and as a figure for its bar. */
interface RoleCost { words: string; usd?: number }

function roleCosts({ cost, verdict }: RunOnScreen): Record<Role, RoleCost> {
  const spent = (role: Role) => cost.breakdown?.[STAGE[role]]?.totalCostUSD;
  const figure = (role: Role): RoleCost => {
    const usd = spent(role) ?? 0;
    return { words: usd === 0 ? '$0.00' : runCostWords(usd), usd };
  };
  // A run judged before its verdict's frame said what the call cost has no figure for it.
  const judged = verdict !== null && verdict.skipped !== true;
  return {
    ...Object.fromEntries(MODEL_TIERS.map(tier => [tier, figure(tier)])) as Record<ModelTier, RoleCost>,
    verdict: spent('verdict') !== undefined ? figure('verdict') : { words: judged ? NOT_COUNTED : verdict ? NO_VERDICT.toLowerCase() : '' },
  };
}

/** The width a model's name takes while it is not known, under a bar of its own line. */
const MODEL_SHAPE = 'a model’s name';

/** One role's row of the table: a table's row where the panel is wide, a block where it is narrow. */
function RoleRow({ role, line, aside, model, priced, prices, cost, share }: {
  role: Role;
  /** What the role does, or what is said in its place. */
  line: { words: ReactNode; stands: boolean };
  /** Beside the role's name: that it was changed, and the way back. */
  aside?: ReactNode;
  model: ReactNode;
  /** Whether the table has its two columns of prices; a role with no model, or one with no known price, leaves them empty. */
  priced: boolean;
  prices?: { input: string; output: string };
  cost?: RoleCost;
  /** The part of the dearest role's cost this one's is, from 0 to 1. */
  share?: number;
}) {
  return (
    <div role="row" className={styles.role} data-tier={role}>
      <div role="rowheader" className={styles.roleName}>
        <span className={styles.roleHead}><span className={styles.name}>{ROLE_WORDS[role].name}</span>{aside}</span>
        <span className={styles.roleLine} data-stands={line.stands || undefined}>{line.words}</span>
      </div>
      <div role="cell" className={styles.roleModel}>{model}</div>
      {priced && (
        <>
          <div role="cell" className={styles.price}>{prices && <>{prices.input}<span className={styles.onBlocks}> in,</span></>}</div>
          <div role="cell" className={styles.price}>{prices && <>{prices.output}<span className={styles.onBlocks}> out</span></>}</div>
        </>
      )}
      {cost && (
        <>
          <div role="cell" className={styles.cost} data-figure={cost.usd !== undefined || undefined}>{cost.words}</div>
          {share !== undefined && (
            <div className={styles.track} aria-hidden="true" data-testid="cost-bar">
              <span className={styles.bar} style={{ inlineSize: `${share * 100}%` }} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function ModelsAndCost({ choice, onChoose, runs, listed, label, freeModels, runOnScreen }: ModelsAndCostProps) {
  const root = useRef<HTMLElement>(null);
  const headingId = useId();
  const focusOn = useNextFocus(root);
  const [said, setSaid] = useState('');

  const free = runs.by === 'free';
  const waiting = runs.by === 'unknown';
  const provider = runs.by === 'free' || runs.by === 'unknown' ? null : runs.provider;
  const tiered = provider !== null && isTieredProvider(provider) ? provider : null;
  const profileId = choice.profileId ?? DEFAULT_PROFILE;

  const { changed, notOffered } = tiered ? handPicked(choice, tiered) : { changed: {} as TierModels, notOffered: {} as TierModels };
  // On a provider with one model for every role: the one named, else the provider's own default.
  const named = provider && !tiered ? chosenProviderPart(choice, provider).model?.trim() : undefined;
  const oneModel = named || listed?.defaultModel || DEFAULT_MODEL;
  const models: Record<ModelTier, string> = tiered ? tierModels(tiered, profileId, changed)
    : free ? { ...tierModels('openai', 'economy'), ...freeModels }
      : Object.fromEntries(MODEL_TIERS.map(tier => [tier, oneModel])) as Record<ModelTier, string>;
  const verdict = tiered ? verdictModel(tiered, profileId)
    : free ? verdictModel('openai', 'economy')
      : profileId === 'deterministic_first' ? null : oneModel;

  const costs = tiered && runOnScreen && runOnScreen.cost.totalCostUSD > 0 ? roleCosts(runOnScreen) : null;
  const dearest = costs ? Math.max(...ROLES.map(role => costs[role].usd ?? 0)) : 0;
  /** The model the run on screen used for a role, where it is another than the one the next run takes. */
  const wasOn = (role: Role): string | undefined => {
    if (!costs || !runOnScreen) return undefined;
    const used = role === 'verdict'
      ? (runOnScreen.verdict?.skipped === true ? undefined : runOnScreen.verdict?.verdictModel)
      : runOnScreen.models?.[role];
    const next = role === 'verdict' ? verdict : models[role];
    return typeof used === 'string' && used && used !== next ? used : undefined;
  };
  const moved = Object.keys(changed).length > 0 || ROLES.some(role => wasOn(role) !== undefined);

  const chooseProfile = (next: DashboardEconomicsProfileId) => {
    if (next === profileId) return;
    const after = tiered ? tierModels(tiered, next, changed) : models;
    setSaid(rolesMoved(ECONOMICS_PROFILE_OPTIONS.find(option => option.value === next)!.label, MODEL_TIERS.filter(tier => after[tier] !== models[tier]).length));
    onChoose(now => ({ ...now, profileId: next }));
  };
  const onChoiceKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const at = ECONOMICS_PROFILE_OPTIONS.findIndex(option => option.value === profileId);
    const next = ECONOMICS_PROFILE_OPTIONS[(at + step + ECONOMICS_PROFILE_OPTIONS.length) % ECONOMICS_PROFILE_OPTIONS.length];
    chooseProfile(next.value);
    focusOn(`[data-choice="${next.value}"]`);
  };

  const lineOf = (role: Role): { words: ReactNode; stands: boolean } => {
    const saved = role === 'verdict' ? undefined : notOffered[role];
    if (saved && role !== 'verdict') return { words: notOfferedWords(saved, models[role]), stands: true };
    const was = wasOn(role);
    if (was) return { words: <>was <span className={styles.code}>{was}</span></>, stands: true };
    if (role === 'director' && changed.commander !== undefined && changed.director === undefined) return { words: RUNS_ON_LEADERS_MODEL, stands: true };
    return { words: ROLE_WORDS[role].does, stands: false };
  };
  const words = (model: string | null) => (model === null
    ? <span className={styles.quiet}>{NO_VERDICT}</span>
    : <span className={model === DEFAULT_MODEL ? styles.quiet : styles.code}>{model}</span>);

  const row = (role: Role) => {
    const model = role === 'verdict' ? verdict : models[role];
    const cost = costs?.[role];
    const shared = {
      role,
      line: lineOf(role),
      cost,
      share: cost?.usd !== undefined && dearest > 0 ? cost.usd / dearest : undefined,
      // A free run's models and a model that bills nothing carry no price.
      priced: tiered !== null,
      prices: tiered && model ? modelPrices(model) : undefined,
    };
    if (!tiered || role === 'verdict') return <RoleRow key={role} {...shared} model={words(model)} />;
    const tier: ModelTier = role;
    const { name } = ROLE_WORDS[tier];
    const id = `model-${tier}`;
    return (
      <RoleRow
        key={role}
        {...shared}
        aside={changed[tier] && (
          <>
            <span id={`${id}-changed`} className={styles.quiet}>{CHANGED}</span>
            <button
              type="button"
              className={styles.link}
              aria-label={`${PUT_BACK} ${name}`}
              onClick={() => {
                onChoose(now => withRole(now, tiered, tier));
                // The key leaves with the change: its role's list takes the focus.
                focusOn(`#${id}`);
              }}
            >
              {PUT_BACK}
            </button>
          </>
        )}
        model={(
          <span className={styles.chooser}>
            <span className={styles.code} aria-hidden="true">{model}</span>
            <Chevron className={styles.chevron} />
            <select
              id={id}
              data-covers-words=""
              className={styles.cover}
              aria-label={`${name} model`}
              aria-describedby={changed[tier] ? `${id}-changed` : undefined}
              value={models[tier]}
              onChange={event => {
                const picked = event.target.value;
                onChoose(now => withRole(now, tiered, tier, picked));
              }}
            >
              {OFFERED_MODELS[tiered].map(offered => <option key={offered} value={offered}>{modelLabel(offered)}</option>)}
            </select>
          </span>
        )}
      />
    );
  };

  const choicesLine = tiered ? profileLine(tiered, profileId)
    : [oneModelWords(label, !!named), ...(profileId === 'deterministic_first' ? [ECONOMICS_PROFILE_OPTIONS.find(option => option.value === profileId)!.description] : [])].join(' ');

  return (
    <section
      ref={root}
      role="group"
      aria-labelledby={headingId}
      className={styles.models}
      data-testid="settings-model-group"
      aria-busy={waiting || undefined}
    >
      <div className={styles.modelsHead}>
        <h2 id={headingId} className={styles.heading} data-text="heading">{MODELS_AND_COST}</h2>
        {costs && runOnScreen && (
          <p className={styles.total} data-testid="settings-run-cost">
            <span className={styles.quiet}>{RUN_ON_SCREEN_COST}</span> <strong>{runCostWords(runOnScreen.cost.totalCostUSD)}</strong>
          </p>
        )}
        {runs.by === 'local' && <p className={`${styles.total} ${styles.quiet}`}>{BILLS_NOTHING}</p>}
      </div>
      {free && <p className={styles.quietLine}>{FREE_RUN_MODELS}</p>}
      {waiting && (
        <div className={styles.choices} aria-hidden="true">
          {ECONOMICS_PROFILE_OPTIONS.map(option => <span key={option.value} className={styles.choice}><span className={styles.shape}>{option.label}</span></span>)}
        </div>
      )}
      {!free && !waiting && (
        <>
          <div role="radiogroup" aria-label={COST_AND_QUALITY} className={styles.choices} data-row="cost and quality">
            {ECONOMICS_PROFILE_OPTIONS.map(option => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={option.value === profileId}
                tabIndex={option.value === profileId ? 0 : -1}
                data-choice={option.value}
                className={styles.choice}
                onClick={() => chooseProfile(option.value)}
                onKeyDown={onChoiceKey}
              >
                {option.label}
              </button>
            ))}
          </div>
          <select
            id="economics-select"
            aria-label={COST_AND_QUALITY}
            className={`pc-select ${styles.select} ${styles.choiceList}`}
            value={profileId}
            onChange={event => chooseProfile(event.target.value as DashboardEconomicsProfileId)}
          >
            {ECONOMICS_PROFILE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
          <p id="economics-note" className={styles.quietLine}>{choicesLine}</p>
        </>
      )}
      {waiting ? (
        <div className={styles.table} aria-hidden="true">
          {ROLES.map(role => (
            <div key={role} className={styles.role}>
              <div className={styles.roleName}><span className={styles.name}><span className={styles.shape}>{ROLE_WORDS[role].name}</span></span></div>
              <div className={styles.roleModel}><span className={styles.shape}>{MODEL_SHAPE}</span></div>
            </div>
          ))}
        </div>
      ) : (
        <div role="table" aria-labelledby={headingId} className={styles.table} data-priced={tiered ? '' : undefined} data-costed={costs ? '' : undefined}>
          <div role="row" className={styles.tableHead}>
            <span role="columnheader">Role</span>
            <span role="columnheader">Model</span>
            {tiered && <><span role="columnheader">In</span><span role="columnheader">Out</span></>}
            {costs && <span role="columnheader">Cost</span>}
          </div>
          {ROLES.map(row)}
        </div>
      )}
      {tiered && <p className={styles.foot}>{PRICES_ARE}{moved ? `. ${HOLDS_FROM_NEXT}` : ''}</p>}
      <div role="status" className="sr-only">{said}</div>
    </section>
  );
}
