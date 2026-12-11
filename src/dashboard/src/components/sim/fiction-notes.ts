/**
 * The fiction lines of the bundled scenarios that carry one, for a run
 * recorded before the run's first frame named its scenario's line.
 * tests/cli/server-app-run-per-visitor.test.ts keeps this equal to the
 * `labels.fictionNote` of every scenario under scenarios/.
 */
export const BUNDLED_FICTION_NOTES: Readonly<Record<string, string>> = Object.freeze({
  'corporate-quarterly': 'Fiction. Not financial advice.',
  'product-first-week': 'Fiction. Not a study of real users.',
  't2d-glp1-protocol': 'Fiction. Not medical advice.',
});

/**
 * The fiction line a run's verdict shows: the line its first frame carried,
 * or, for an older recording whose frame carried none, the line of the
 * bundled scenario it names. Never the visitor's current scenario's.
 */
export function fictionNoteOf(recorded: string | undefined, scenarioId: string | undefined): string | undefined {
  const own = recorded?.trim();
  if (own) return own;
  return scenarioId !== undefined && Object.hasOwn(BUNDLED_FICTION_NOTES, scenarioId) ? BUNDLED_FICTION_NOTES[scenarioId] : undefined;
}
