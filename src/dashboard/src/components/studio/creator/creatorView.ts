/**
 * The scenario creator's views: the form and the JSON side by side, the
 * form alone or the JSON alone, and below 600 px the preview alone. The choice is kept in this browser a width
 * class and written in the address as `view=`, left out for the width's
 * own view at rest.
 *
 * @module paracosm/dashboard/studio/creator/creatorView
 */

/** A view of the creator. */
export type CreatorView = 'form' | 'both' | 'json' | 'preview';

/** A class of widths that has its own views: below 600 px, 600 to 1,099 px, and from 1,100 px. */
export type WidthClass = 'phone' | 'mid' | 'wide';

/** The views each width class has, in the switch's order. */
export const CREATOR_VIEWS: Readonly<Record<WidthClass, readonly CreatorView[]>> = {
  phone: ['form', 'json', 'preview'],
  mid: ['form', 'json'],
  wide: ['form', 'both', 'json'],
};

/** The view each width class shows at rest. */
export const REST_VIEW: Readonly<Record<WidthClass, CreatorView>> = { phone: 'form', mid: 'form', wide: 'both' };

/** The address parameter that names the view. */
export const VIEW_PARAM = 'view';

const ALL_VIEWS: readonly string[] = ['form', 'both', 'json', 'preview'];

function isView(value: string | null | undefined): value is CreatorView {
  return !!value && ALL_VIEWS.includes(value);
}

/** The view an address names, or null when it names none or one no width has. */
export function viewFromHref(href: string): CreatorView | null {
  const named = new URL(href).searchParams.get(VIEW_PARAM);
  return isView(named) ? named : null;
}

/** The address with `view` named, or with none when `view` is null; every other part stays. */
export function hrefWithView(href: string, view: CreatorView | null): string {
  const url = new URL(href);
  if (view) url.searchParams.set(VIEW_PARAM, view);
  else url.searchParams.delete(VIEW_PARAM);
  return url.toString();
}

const storageKey = (width: WidthClass) => `paracosm:studioView:${width}`;

/** The view this browser last chose at this width class, or null. A browser that blocks storage keeps none. */
export function keptView(width: WidthClass): CreatorView | null {
  try {
    const kept = window.localStorage.getItem(storageKey(width));
    return isView(kept) ? kept : null;
  } catch {
    return null;
  }
}

/** Keeps the view chosen at this width class in this browser. */
export function keepView(width: WidthClass, view: CreatorView): void {
  try {
    window.localStorage.setItem(storageKey(width), view);
  } catch {
    // A browser that blocks storage keeps the choice for the page alone.
  }
}

/** The address parameter that names the scenario open in the creator. */
export const SCENARIO_PARAM = 'scenario';

/** The id of the scenario an address names, or null. */
export function scenarioFromHref(href: string): string | null {
  const named = new URL(href).searchParams.get(SCENARIO_PARAM);
  return named && named.trim() ? named : null;
}

/** The address with the scenario `id` named, or with none when `id` is null; every other part stays. */
export function hrefWithScenario(href: string, id: string | null): string {
  const url = new URL(href);
  if (id) url.searchParams.set(SCENARIO_PARAM, id);
  else url.searchParams.delete(SCENARIO_PARAM);
  return url.toString();
}
