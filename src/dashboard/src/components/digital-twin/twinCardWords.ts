/**
 * The digital twin card's words that wait on nothing, which the card and its
 * placeholder share.
 *
 * @module paracosm/dashboard/digital-twin/twinCardWords
 */
/** The address parameter that names a twin scenario to open the card on. */
export const TWIN_SCENARIO_PARAM = 'twin';
export const TWIN_CARD_TITLE = 'Run a digital twin';
export const TWIN_CARD_ASIDE = 'any subject · any intervention';
export const TWIN_CARD_COPY = 'Define a subject (patient, market segment, jurisdiction, vehicle, anything) and an intervention to apply to it. '
  + 'Paracosm runs a real LLM-driven simulation across a five-department analysis team and returns a typed RunArtifact with the trajectory.';
export const TWIN_EXAMPLES = 'Examples';

/** The lines of a card opened on one of the examples an address can name, by the example's scenario, as the hosted demo says them. */
export const TWIN_EXAMPLE_LINES = {
  'product-first-week': {
    blurb: 'First Week With a Tool: a shift nurse new to the tool meets a three-step setup in short breaks on a phone.',
    cap: 'The demo runs 1 person for 2 of 4 turns.',
    lasts: '2 turns cover 2 days, Day 1 to Day 3. The change lasts 7 days, past the last turn.',
    run: 'This twin runs in First Week With a Tool, decided by Cautious Methodical Evaluator, for 2 turns.',
  },
  't2d-glp1-protocol': {
    blurb: 'T2D + GLP-1 Care: a type 2 diabetes patient on a 12-week semaglutide and lifestyle protocol.',
    cap: 'The demo runs 1 patient for 2 of 6 turns.',
    lasts: '2 turns cover 2 weeks, Week 1 to Week 3. The change lasts 84 days (12 weeks), past the last turn.',
    run: 'This twin runs in T2D + GLP-1 Care, decided by Cautious Methodical Evaluator, for 2 turns.',
  },
} as const;
export type TwinExample = keyof typeof TWIN_EXAMPLE_LINES;

/** The example an address's query opens the card on; undefined where it names none the card has. */
export function twinExampleIn(search: string): TwinExample | undefined {
  const named = new URLSearchParams(search).get(TWIN_SCENARIO_PARAM);
  return named !== null && Object.hasOwn(TWIN_EXAMPLE_LINES, named) ? named as TwinExample : undefined;
}
