/**
 * The seven profiles a leader's six scores can start from, and the leaders
 * that fill the places a scenario writes none for when a visitor writes a
 * run's leaders.
 *
 * @module paracosm/dashboard/quickstart/first-screen/leaderProfiles
 */
import type { HexacoTrait } from './ScoreRows.js';

export interface LeaderProfile {
  id: string;
  /** The title of a leader made from it. */
  title: string;
  /** The profile as the list names it, with what stands out in it. */
  label: string;
  hexaco: Readonly<Record<HexacoTrait, number>>;
}

export const LEADER_PROFILES: readonly LeaderProfile[] = [
  { id: 'visionary', title: 'The Visionary', label: 'The Visionary (high O, low C)', hexaco: { openness: 0.95, conscientiousness: 0.35, extraversion: 0.85, agreeableness: 0.55, emotionality: 0.30, honestyHumility: 0.65 } },
  { id: 'engineer', title: 'The Engineer', label: 'The Engineer (high C, low O)', hexaco: { openness: 0.25, conscientiousness: 0.97, extraversion: 0.30, agreeableness: 0.60, emotionality: 0.70, honestyHumility: 0.90 } },
  { id: 'diplomat', title: 'The Diplomat', label: 'The Diplomat (high A, high HH)', hexaco: { openness: 0.60, conscientiousness: 0.55, extraversion: 0.70, agreeableness: 0.90, emotionality: 0.50, honestyHumility: 0.85 } },
  { id: 'maverick', title: 'The Maverick', label: 'The Maverick (high O, high E, low A)', hexaco: { openness: 0.90, conscientiousness: 0.40, extraversion: 0.95, agreeableness: 0.25, emotionality: 0.20, honestyHumility: 0.40 } },
  { id: 'guardian', title: 'The Guardian', label: 'The Guardian (high C, high Em, high HH)', hexaco: { openness: 0.30, conscientiousness: 0.85, extraversion: 0.40, agreeableness: 0.70, emotionality: 0.85, honestyHumility: 0.95 } },
  { id: 'strategist', title: 'The Strategist', label: 'The Strategist (balanced, low Em)', hexaco: { openness: 0.65, conscientiousness: 0.75, extraversion: 0.50, agreeableness: 0.45, emotionality: 0.20, honestyHumility: 0.55 } },
  { id: 'balanced', title: 'The Steward', label: 'Balanced (all 0.50)', hexaco: { openness: 0.50, conscientiousness: 0.50, extraversion: 0.50, agreeableness: 0.50, emotionality: 0.50, honestyHumility: 0.50 } },
];

/** The profile a place starts from, by its index: the seven in turn, and the last again from there. */
export const profileOfPlace = (index: number): LeaderProfile => LEADER_PROFILES[Math.min(index, LEADER_PROFILES.length - 1)];
