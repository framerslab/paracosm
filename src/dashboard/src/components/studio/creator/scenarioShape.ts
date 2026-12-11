/**
 * Tells a scenario file from the other JSON Studio's Author tab opens, by
 * what the file holds and never by the scenario schema: a scenario with
 * problems still opens in the creator, where its problems are listed.
 *
 * @module paracosm/dashboard/studio/creator/scenarioShape
 */

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Whether a parsed JSON value has the shape of a scenario file: an object
 * that holds two or more of a scenario's own parts (its names, its setup,
 * its world, its departments, its presets) and none of a saved run's
 * (`metadata`) or a bundle's (`artifacts`).
 */
export function looksLikeScenario(value: unknown): boolean {
  if (!isObject(value)) return false;
  if ('metadata' in value || 'artifacts' in value) return false;
  const parts = [
    isObject(value.labels),
    isObject(value.setup),
    isObject(value.world),
    Array.isArray(value.departments),
    Array.isArray(value.presets),
  ];
  return parts.filter(Boolean).length >= 2;
}

/** The scenario's title as its file gives it, or `fallback` when it gives none. */
export function scenarioTitleOf(value: unknown, fallback: string): string {
  if (!isObject(value) || !isObject(value.labels)) return fallback;
  const name = value.labels.name;
  return typeof name === 'string' && name.trim() ? name.trim() : fallback;
}
