/**
 * The scenario file reference (docs/SCENARIO_FILE.md): its address, the
 * anchor of each form section in it, and the part an address from the
 * reference asks the creator to show (`section=`): a section of the form,
 * or the place in the JSON of a part the form leaves to it.
 *
 * @module paracosm/dashboard/studio/creator/scenarioReference
 */
import type { FormSection } from './ScenarioForm.js';
import type { JsonPath } from './jsonLines.js';
import { startingPreset } from './previewFacts.js';

/** The reference's page. */
export const SCENARIO_REFERENCE = 'https://github.com/framerslab/paracosm/blob/master/docs/SCENARIO_FILE.md';

/** The anchor of each form section in the reference, as its heading reads it. */
export const SECTION_ANCHORS: Readonly<Record<FormSection, string>> = {
  Basics: 'basics',
  Setting: 'setting',
  People: 'people',
  Leaders: 'leaders',
  Measures: 'measures',
  'Events and turns': 'events-and-turns',
};

/** The reference opened at a form section. */
export function referenceAt(section: FormSection): string {
  return `${SCENARIO_REFERENCE}#${SECTION_ANCHORS[section]}`;
}

/** The parts a section is about in the scenario in hand: the first one the file has is the place. */
export type PartsOf = (scenario: unknown) => readonly JsonPath[];

/** The key people a run starts with: those of the preset the form edits, else the presets. */
function keyPeople(scenario: unknown): readonly JsonPath[] {
  const presets: unknown = typeof scenario === 'object' && scenario !== null ? (scenario as { presets?: unknown }).presets : undefined;
  const index = Array.isArray(presets) ? startingPreset(presets) : -1;
  return index >= 0 ? [['presets', index, 'personnel'], ['presets']] : [['presets']];
}

/** The reference's sections no form section holds, by anchor. */
export const JSON_ANCHORS: Readonly<Record<string, PartsOf>> = {
  'key-people': keyPeople,
  world: () => [['world']],
  display: () => [['ui'], ['theme']],
  policies: () => [['policies']],
  knowledge: () => [['knowledge'], ['knowledgeRef']],
  'run-time-rules': () => [['dataDrivenHooks'], ['hooks']],
  'other-parts': () => [['version'], ['engineArchetype'], ['sourceUrl'], ['names']],
};

/** Where the reference's Edit this part in Studio opens the creator. */
export type ReferencePlace = { form: FormSection } | { json: PartsOf };

/** The place an address names (`section=measures`), or null. */
export function placeFromHref(href: string): ReferencePlace | null {
  let named: string | null = null;
  try {
    named = new URL(href).searchParams.get('section');
  } catch {
    return null;
  }
  if (named === null) return null;
  const form = (Object.entries(SECTION_ANCHORS) as Array<[FormSection, string]>).find(([, anchor]) => anchor === named);
  if (form) return { form: form[0] };
  return Object.hasOwn(JSON_ANCHORS, named) ? { json: JSON_ANCHORS[named] } : null;
}
