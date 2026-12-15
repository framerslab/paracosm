/**
 * The address marks of a saved run played in place of a run (onePress.ts
 * writes them, the line over the run on Watch reads them): `instead`,
 * `asked` and `whatif`. They belong to that one replay. A tab change within
 * it keeps them; leaving it, or opening any other replay, drops them, so
 * another run never says it was played in place of a run.
 *
 * Free of React and the DOM, so the address helpers that import it run
 * under node:test.
 *
 * @module paracosm/dashboard/quickstart/first-screen/insteadAddress
 */

/** The address parameter that marks a saved run played in place of the visitor's typed what-if: `whatif=1`. */
export const INSTEAD_WHAT_IF_PARAM = 'whatif';

/** Every address parameter of a saved run played in place of a run. */
export const INSTEAD_PARAMS: readonly string[] = ['instead', 'asked', INSTEAD_WHAT_IF_PARAM];

/** Drops the marks of a saved run played in place of a run from `url`, in place, and returns it. */
export function forgetInstead(url: URL): URL {
  for (const name of INSTEAD_PARAMS) url.searchParams.delete(name);
  return url;
}
