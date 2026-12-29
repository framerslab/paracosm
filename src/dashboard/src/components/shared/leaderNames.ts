/**
 * A judge's words with the leaders' names where it wrote their letters.
 *
 * The judge scores a pair as leaders "A" and "B", and verdicts written before
 * it was told to use names say "B leads 43 vs 37" and "A's run". The page
 * names the leaders and shows no letters, so a reader cannot tell who B is.
 *
 * "B" standing alone is always the leader. "A" can be the article, which is a
 * capital only at the head of a sentence: there it is read as the leader when
 * a verb follows it ("A leads", never "A bold approach"). A letter that names
 * something else ("Plan B", "Tank A", "A/B") is left as it is.
 *
 * @module paracosm/dashboard/shared/leaderNames
 */

/** What a leader does, right after the letter: what tells "A leads 99.1%" from "A bold approach". */
const DOES = new Set([
  'also', 'always', 'became', 'built', 'builds', 'chose', 'chooses', 'clearly', 'converted', 'did', 'does', 'ended', 'ends', 'finished', 'finishes',
  'forged', 'forges', 'gained', 'gains', 'grew', 'had', 'has', 'held', 'holds', 'is', 'kept', 'keeps', 'lags', 'leads', 'led', 'loses', 'lost',
  'made', 'makes', 'narrowly', 'never', 'only', 'outperformed', 'outperforms', 'prioritised', 'prioritized', 'pushed', 'pushes', 'ran', 'reached',
  'reaches', 'relied', 'reused', 'reuses', 'runs', 'shows', 'showed', 'slightly', 'spends', 'spent', 'stayed', 'stays', 'still', 'suffered', 'takes',
  'then', 'took', 'trailed', 'trails', 'turned', 'used', 'uses', 'versus', 'vs', 'was', 'wins', 'won',
]);

/** Words before a letter that make it the name of a thing in the scenario: "Tank A", "Modules A and B". */
const THING = /\b(?:appendix|bay|block|category|class|exhibit|gate|grade|group|hepatitis|level|line|model|module|option|part|phase|plan|point|schedule|section|sector|series|site|stage|tank|team|tier|type|unit|version|vitamin|wing|zone)s?\s(?:[AB](?:,|\s(?:and|or|&))\s)?$/i;

/** The head of a sentence, a list item or a quotation: where the article "A" is a capital. */
const HEAD = /(?:^|[.!?:]\s+|[\n\r]\s*|(?:^|\s)[-•*]\s+|["“‘(]\s*)$/;

/**
 * @param text The judge's words.
 * @param names The two leaders' names, in launch order: leader A's, then leader B's.
 */
export function withLeaderNames(text: string, names: readonly [string, string]): string {
  return text.replace(/(\b(?:Leader|Colony|Run|Actor|Side|Lab|Station)\s+)?\b([AB])\b/g, (whole: string, noun: string | undefined, letter: string, at: number) => {
    const name = names[letter === 'A' ? 0 : 1];
    if (!name) return whole;
    const before = text.slice(0, at);
    const after = text.slice(at + whole.length);
    // "A/B", "B-roll", "B12" and "A.J." name no leader.
    if (/[/\-_&\d]$/.test(before) || /^(?:[/\-_&\d]|\.[A-Za-z])/.test(after)) return whole;
    if (noun) return name;
    if (THING.test(before)) return whole;
    if (letter === 'B' || /^['’]s\b/.test(after) || !HEAD.test(before)) return name;
    const next = /^\s+([A-Za-z]+)/.exec(after)?.[1].toLowerCase();
    return next !== undefined && (DOES.has(next) || /^\s+(?:and|or)\s+B\b/.test(after)) ? name : whole;
  });
}

/** What the judge writes of a run, in the verdict's own fields. */
const WRITTEN = ['headline', 'summary', 'keyDivergence', 'reasoning'] as const;

/**
 * A pair's verdict with the leaders' names in the judge's words. Every screen
 * reads this one; what the run saves and sends keeps the words as the judge
 * wrote them. Any other verdict, and one that names no leaders, is as it was.
 */
export function namedVerdict<T extends Record<string, unknown>>(verdict: T | null): T | null {
  if (!verdict || (verdict.winner !== 'A' && verdict.winner !== 'B' && verdict.winner !== 'tie')) return verdict;
  const names = (['leaderA', 'leaderB'] as const).map(side => {
    const name = (verdict[side] as { name?: unknown } | null | undefined)?.name;
    return typeof name === 'string' ? name.trim() : '';
  });
  if (!names[0] || !names[1]) return verdict;
  const written = WRITTEN.flatMap(field => (typeof verdict[field] === 'string'
    ? [[field, withLeaderNames(verdict[field] as string, [names[0], names[1]])] as const] : []));
  return { ...verdict, ...Object.fromEntries(written) };
}
