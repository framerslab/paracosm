/**
 * What a pair's verdict says of the visitor's pick, in one plain line.
 *
 * @module paracosm/dashboard/sim/pick-line
 */
import type { PickSide } from '../quickstart/first-screen/runPick.js';

/** The verdict's line about a pick, and whether the judge chose the leader picked. */
export interface PickLine {
  words: string;
  /** True where the judge's winner is the leader picked; a tie matches neither. */
  matched: boolean;
}

/**
 * The line a judged verdict says of a pick: who the visitor picked, then who
 * the judge chose, that the judge chose the same leader, or that the judge
 * called a tie. The picked leader is named from `names` by its place; the
 * judge's choice by the verdict's `winnerName`, then by its place in `names`,
 * as the outcome over the line names it. Null for a verdict that judged
 * nothing (no winner "A", "B" or "tie" came back): such an end says no line.
 */
export function pickLine(pick: PickSide, verdict: Record<string, unknown> | null | undefined, names: readonly [string, string]): PickLine | null {
  if (!verdict) return null;
  const { winner } = verdict;
  if (winner !== 'A' && winner !== 'B' && winner !== 'tie') return null;
  const picked = names[pick === 'B' ? 1 : 0];
  if (winner === 'tie') return { words: `You picked ${picked}. The judge called it a tie.`, matched: false };
  if (winner === pick) return { words: `You picked ${picked}. The judge chose ${picked} too.`, matched: true };
  const named = typeof verdict.winnerName === 'string' && verdict.winnerName.trim();
  return { words: `You picked ${picked}. The judge chose ${named || names[winner === 'B' ? 1 : 0]}.`, matched: false };
}
