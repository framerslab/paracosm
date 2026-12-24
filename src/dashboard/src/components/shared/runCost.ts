/**
 * What a run, or one of its stages, cost as the page writes it: Reports' run
 * cost and its breakdown by stage, and Settings' Models and cost, read one
 * amount the same way.
 *
 * @module paracosm/dashboard/shared/runCost
 */

/** An amount in USD, to the cent, or to four places under a cent: "$7.42", "$0.0031". */
export function runCostWords(usd: number): string {
  if (usd < 0.0001) return '$0.0000';
  return `$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;
}
