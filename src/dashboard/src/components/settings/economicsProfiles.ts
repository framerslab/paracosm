/** The four cost profiles a run takes, by the id a launch posts. */
export type DashboardEconomicsProfileId =
  | 'economy'
  | 'balanced'
  | 'quality'
  | 'deterministic_first';

/** The four choices of cost and quality, cheapest first, each with the line that says what it means for a run. */
export const ECONOMICS_PROFILE_OPTIONS: ReadonlyArray<{
  value: DashboardEconomicsProfileId;
  label: string;
  description: string;
}> = [
  {
    value: 'economy',
    label: 'Economy',
    description: 'The cheapest of the four, with a cheaper verdict.',
  },
  {
    value: 'balanced',
    label: 'Balanced',
    description: 'A strong model writes the tools, cheaper ones do the rest.',
  },
  {
    value: 'quality',
    label: 'Quality',
    description: 'Stronger models in most roles. It costs the most.',
  },
  {
    value: 'deterministic_first',
    label: 'Deterministic first',
    description: 'No verdict and no web search, so two runs differ less.',
  },
];

/** True for one of the four cost profiles above. */
export const isEconomicsProfileId = (value: unknown): value is DashboardEconomicsProfileId =>
  ECONOMICS_PROFILE_OPTIONS.some(option => option.value === value);
