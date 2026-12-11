/**
 * The scenario file reference (docs/SCENARIO_FILE.md): its address, the
 * anchor of each form section in it, and the section an address from the
 * reference asks the creator to show (`section=`).
 *
 * @module paracosm/dashboard/studio/creator/scenarioReference
 */
import type { FormSection } from './ScenarioForm.js';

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

/** The form section an address names (`section=measures`), or null. */
export function sectionFromHref(href: string): FormSection | null {
  let named: string | null = null;
  try {
    named = new URL(href).searchParams.get('section');
  } catch {
    return null;
  }
  const found = (Object.entries(SECTION_ANCHORS) as Array<[FormSection, string]>).find(([, anchor]) => anchor === named);
  return found ? found[0] : null;
}
