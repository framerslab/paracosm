/**
 * The scenarios Studio's creator starts from: Blank, the Template, and the
 * eight built-in scenarios as the visitor's own copies.
 *
 * @module paracosm/dashboard/studio/creator/startScenarios
 */
import scenarioTemplate from '../../../../../engine/schema/template.json' with { type: 'json' };

/** A built-in scenario by the id its file carries and the name the list shows at once. */
export interface BuiltinStart {
  id: string;
  name: string;
}

/**
 * The eight built-in scenarios, one for each scenario file in `scenarios/`,
 * in the list's order. The names stand in the page so the rows show at
 * once; each row's summary and figures come from the scenario's own file
 * (`GET /scenario/source?id=`).
 */
export const BUILTIN_STARTS: readonly BuiltinStart[] = [
  { id: 'mars-genesis', name: 'Mars Genesis' },
  { id: 'lunar-outpost', name: 'Lunar Outpost' },
  { id: 'deep-ocean-station', name: 'Deep Ocean Station' },
  { id: 'atlas-lab', name: 'Atlas Lab' },
  { id: 'corporate-quarterly', name: 'Q-Scope Corp' },
  { id: 'dual-superintelligence-council', name: 'Dual Superintelligence Council' },
  { id: 't2d-glp1-protocol', name: 'T2D + GLP-1 Care' },
  { id: 'product-first-week', name: 'First Week With a Tool' },
];

/** A scenario file as text, two spaces a level, as the creator writes one. */
export function scenarioText(scenario: unknown): string {
  return JSON.stringify(scenario, null, 2);
}

/**
 * Blank: the parts every scenario needs, empty, so the first thing typed
 * is a value. It holds an id of its own and no title, so the problems list
 * names each part to fill, the title first, in the file's order.
 */
export const BLANK_SCENARIO_TEXT = scenarioText({
  id: 'my-scenario',
  labels: { name: '' },
  setup: { defaultTurns: null, defaultPopulation: null, defaultStartTime: null },
  departments: [],
  world: { metrics: {} },
  metrics: [],
  events: [],
  presets: [{ id: 'default', label: 'Default', leaders: [] }],
});

/** The Template: the small scenario beside the scenario schema, which runs as it is. */
export const TEMPLATE_SCENARIO_TEXT = scenarioText(scenarioTemplate);

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * A built-in's file as the visitor's own copy: the same file, key for key,
 * under an id and a title of its own (`mars-genesis-copy`, "Mars Genesis
 * copy"). Every other part is the file's own, in the file's order.
 */
export function copyOfScenario(source: Record<string, unknown>): Record<string, unknown> {
  const id = typeof source.id === 'string' ? source.id : 'scenario';
  const copy: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (key === 'id') copy.id = `${id.slice(0, 64 - '-copy'.length)}-copy`;
    else if (key === 'labels' && isObject(value) && typeof value.name === 'string') copy.labels = { ...value, name: `${value.name} copy` };
    else copy[key] = value;
  }
  if (!('id' in source)) return { id: `${id}-copy`, ...copy };
  return copy;
}

/**
 * A copy's file with what {@link copyOfScenario} changed put back: the
 * source's id, and the title without its " copy". A copy nobody has changed
 * reads as the version it was made from, though its source has been renamed
 * since.
 */
export function copyAsItsSource(text: string, source: Record<string, unknown>): string {
  let copy: unknown;
  try {
    copy = JSON.parse(text);
  } catch {
    return text;
  }
  if (!isObject(copy)) return text;
  const back: Record<string, unknown> = { ...copy, id: source.id };
  // The compiler's mark a copy carries of a scenario a model wrote is no part of the source's file.
  if (!('provenance' in source)) delete back.provenance;
  if (isObject(copy.labels) && typeof copy.labels.name === 'string' && copy.labels.name.endsWith(' copy')) {
    back.labels = { ...copy.labels, name: copy.labels.name.slice(0, -' copy'.length) };
  }
  return JSON.stringify(back);
}

/** A row's figures as Run writes them: "100 people · 5 departments · 6 turns". */
export function figuresOf(source: unknown): string | null {
  if (!isObject(source)) return null;
  const setup = isObject(source.setup) ? source.setup : {};
  const people = setup.defaultPopulation;
  const turns = setup.defaultTurns;
  const departments = Array.isArray(source.departments) ? source.departments.length : null;
  if (typeof people !== 'number' || typeof turns !== 'number' || departments === null) return null;
  const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
  return [count(people, 'person', 'people'), count(departments, 'department', 'departments'), count(turns, 'turn', 'turns')].join(' · ');
}

/** A scenario's one-line summary, as its file gives it. */
export function summaryOf(source: unknown): string | null {
  if (!isObject(source) || !isObject(source.labels)) return null;
  const summary = source.labels.summary;
  return typeof summary === 'string' && summary.trim() ? summary.trim() : null;
}
