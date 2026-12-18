/**
 * A leader's trait scores as a leader's card lists them: the six HEXACO
 * traits, in the order and words of the home page's traits table, for a
 * HEXACO leader; for a leader on another trait model, that model's own axes
 * with their names, never HEXACO's.
 *
 * The home page's card (landing/homeRun.ts) and Watch's (LeaderCard.tsx)
 * read the same rows, and the home page's traits table under its run reads
 * its rows from `HEXACO_TRAITS`.
 *
 * @module paracosm/dashboard/shared/leaderTraits
 */
import { aiAgentModel } from '../../../../engine/traits/ai-agent.js';

/** The six HEXACO traits, each its key in a leader's scores and its name, in the order the home page lists them. */
export const HEXACO_TRAITS: ReadonlyArray<readonly [key: string, label: string]> = [
  ['honestyHumility', 'Honesty-Humility'],
  ['emotionality', 'Emotionality'],
  ['extraversion', 'Extraversion'],
  ['agreeableness', 'Agreeableness'],
  ['conscientiousness', 'Conscientiousness'],
  ['openness', 'Openness'],
];

/** The short keys some records hold HEXACO scores under. */
const HEXACO_SHORT: Readonly<Record<string, string>> = {
  honestyHumility: 'HH', emotionality: 'Em', extraversion: 'E', agreeableness: 'A', conscientiousness: 'C', openness: 'O',
};

/** The trait models a card names, by id: the model's name and its axes in order. */
const MODELS: Readonly<Record<string, { name: string; axes: ReadonlyArray<readonly [string, string]> }>> = {
  hexaco: { name: 'HEXACO', axes: HEXACO_TRAITS },
  [aiAgentModel.id]: { name: aiAgentModel.name, axes: aiAgentModel.axes.map(axis => [axis.id, axis.label] as const) },
};

/** One row of a leader's card: a trait's key, its name and the leader's score, 0 to 1. */
export interface TraitRow {
  key: string;
  label: string;
  value: number;
}

/** The scores a card shows: the trait model they are on and one row a trait. No rows for a leader with no recorded scores. */
export interface LeaderTraits {
  modelId: string;
  modelName: string;
  rows: TraitRow[];
}

/** What a leader's record holds of its traits: its HEXACO scores, its profile on its own trait model, or both. */
export interface TraitSource {
  hexaco?: unknown;
  traitProfile?: unknown;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isScore = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** An axis id as words: `risk-tolerance` reads Risk tolerance. */
function axisWords(id: string): string {
  const words = id.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * The rows a leader's card shows. A leader whose profile is on another trait
 * model shows that model's axes, each with its own name (an axis of a model
 * the dashboard does not know reads by its id); any other leader shows its
 * HEXACO scores. A trait the record holds no number for has no row, and a
 * record whose every score is 0, a placeholder some records hold, has none.
 */
export function leaderTraits(leader: TraitSource): LeaderTraits {
  const profile = isRecord(leader.traitProfile) && typeof leader.traitProfile.modelId === 'string' && isRecord(leader.traitProfile.traits)
    ? { modelId: leader.traitProfile.modelId, traits: leader.traitProfile.traits } : null;
  const ofScores = (modelId: string, modelName: string, rows: TraitRow[]): LeaderTraits =>
    ({ modelId, modelName, rows: rows.some(row => row.value !== 0) ? rows : [] });
  if (profile && profile.modelId !== 'hexaco') {
    const model = MODELS[profile.modelId];
    const axes = model?.axes ?? Object.keys(profile.traits).map(id => [id, axisWords(id)] as const);
    const rows = axes.flatMap(([key, label]) => isScore(profile.traits[key]) ? [{ key, label, value: profile.traits[key] as number }] : []);
    return ofScores(profile.modelId, model?.name ?? axisWords(profile.modelId), rows);
  }
  const scores = isRecord(leader.hexaco) ? leader.hexaco : profile?.traits ?? {};
  const rows = HEXACO_TRAITS.flatMap(([key, label]) => {
    const value = isScore(scores[key]) ? scores[key] : scores[HEXACO_SHORT[key]];
    return isScore(value) ? [{ key, label, value }] : [];
  });
  return ofScores('hexaco', 'HEXACO', rows);
}

/** How a card's scores are named to analytics: the model, or `none` for a card with no scores. */
export function traitModelField(traits: LeaderTraits): 'hexaco' | 'ai_agent' | 'other' | 'none' {
  if (traits.rows.length === 0) return 'none';
  if (traits.modelId === 'hexaco') return 'hexaco';
  return traits.modelId === aiAgentModel.id ? 'ai_agent' : 'other';
}

/** A score as the card and the traits table write it: two decimals. */
export function scoreText(value: number): string {
  return value.toFixed(2);
}

/** How far a score's bar fills, 0 to 100 per cent. */
export function barShare(value: number): number {
  return Math.round(Math.max(0, Math.min(1, value)) * 1000) / 10;
}
