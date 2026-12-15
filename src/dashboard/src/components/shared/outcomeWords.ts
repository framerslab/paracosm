/**
 * What came of a leader's decision, in words a first-time visitor can read.
 * The engine classes each decision by how bold it was and whether it worked;
 * Watch and the home page say both with these.
 *
 * @module paracosm/dashboard/shared/outcomeWords
 */
const WORDS: Readonly<Record<string, string>> = {
  risky_success: 'Risky choice, it worked.',
  risky_failure: 'Risky choice, it failed.',
  conservative_success: 'Cautious choice, it worked.',
  conservative_failure: 'Cautious choice, it failed.',
};

/** An outcome class in words; '' for one the engine does not name. */
export function outcomeWords(outcome: string | null | undefined): string {
  return (outcome && Object.hasOwn(WORDS, outcome) ? WORDS[outcome] : undefined) ?? '';
}

/** What came of a decision as a page says it: the sentence for an outcome the engine names, else the recorded value in plain words. */
export function outcomeSaid(outcome: string): string {
  return outcomeWords(outcome) || outcome.replace(/_/g, ' ');
}
