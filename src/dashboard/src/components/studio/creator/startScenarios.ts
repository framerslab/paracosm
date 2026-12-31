/**
 * The scenarios Studio's creator starts from: Blank, the Template, and a
 * built-in scenario (builtinStarts.ts) as the visitor's own copy.
 *
 * @module paracosm/dashboard/studio/creator/startScenarios
 */
import scenarioTemplate from '../../../../../engine/schema/template.json' with { type: 'json' };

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
