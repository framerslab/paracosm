/**
 * The figures a visitor sets for a run on the Run tab: its turns, the time a
 * turn covers, when it begins, how many people start and its seed. Only what
 * differs from the scenario's own is kept, for each scenario apart, in this
 * browser; where the browser stores nothing, the page keeps it until it is
 * left.
 *
 * @module paracosm/dashboard/quickstart/first-screen/runFigures
 */
import { scenarioStore } from './scenarioStore.js';

/** The figures of a run a visitor can set, in the order Run shows their fields. */
export const FIGURE_KEYS = ['turns', 'timePerTurn', 'startTime', 'population', 'seed'] as const;

export type FigureKey = (typeof FIGURE_KEYS)[number];

/** What a visitor set for one scenario. A figure they left alone is absent, and the scenario's own stands. */
export type ChosenFigures = Partial<Record<FigureKey, number>>;

/** localStorage key holding the figures set for each scenario, by the scenario's id. */
export const RUN_FIGURES_KEY = 'paracosm:runFigures';

/** The most people a run starts with (MAX_SIMULATION_POPULATION in src/cli/sim-config.ts). */
export const MAX_PEOPLE = 2000;
/** The largest seed: the random draws read 32 bits, and Run again still counts on from it. */
const MAX_SEED = 4_294_967_295;
/** The latest a run begins, in the scenario's own unit of time. */
const MAX_START = 999_999;
/** The longest a turn covers, in the scenario's own unit of time. */
const MAX_TIME_A_TURN = 50;

/** What a figure can hold: whole numbers from `min` to `max`. */
export interface FigureBounds {
  min: number;
  max: number;
}

/** Each figure's widest bounds; the server names the most turns, and a scenario the fewest people. */
export const FIGURE_BOUNDS: Readonly<Record<FigureKey, FigureBounds>> = {
  turns: { min: 1, max: Number.MAX_SAFE_INTEGER },
  timePerTurn: { min: 1, max: MAX_TIME_A_TURN },
  startTime: { min: 0, max: MAX_START },
  population: { min: 1, max: MAX_PEOPLE },
  seed: { min: 0, max: MAX_SEED },
};

const inBounds = (value: unknown, { min, max }: FigureBounds): value is number =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;

/** The figure a field's text names, or null for one that is no whole number inside its bounds. */
export function figureFrom(text: string, bounds: FigureBounds): number | null {
  const typed = text.trim();
  const value = /^\d+$/.test(typed) ? Number(typed) : null;
  return inBounds(value, bounds) ? value : null;
}

/** The stored figures that hold what they should. */
function figuresOf(saved: Record<string, unknown>): ChosenFigures {
  const figures: ChosenFigures = {};
  for (const key of FIGURE_KEYS) {
    const value = saved[key];
    if (inBounds(value, FIGURE_BOUNDS[key])) figures[key] = value;
  }
  return figures;
}

/** The figures set for each scenario. An empty set is kept too: the visitor put the scenario's own back. */
export const { read: readRunFigures, write: writeRunFigures } = scenarioStore(RUN_FIGURES_KEY, figuresOf);
