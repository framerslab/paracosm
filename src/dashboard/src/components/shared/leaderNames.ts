/**
 * A judge's words with the leaders' names where it wrote their letters.
 *
 * The judge scores a pair as leaders "A" and "B", and verdicts written before
 * it was told to use names say "B leads 43 vs 37" and "A's run". The page
 * names the leaders and shows no letters, so a reader cannot tell who B is.
 *
 * "B" standing alone is always the leader. "A" can be the article, which is a
 * capital at the head of a sentence and in a headline that capitalises its
 * words: there it is read as the leader when a verb, a vowel, a figure or the
 * clause's end follows it ("A leads", "A earned more", "A 37, B 43", "Winner:
 * A", never "A bold approach", "A failed tank" or "After A Slow Start"). A
 * letter that names something else ("Plan B", "Tank A", "A/B") or stands in a
 * person's name ("Lyndon B. Johnson") is left as it is.
 *
 * @module paracosm/dashboard/shared/leaderNames
 */

/** What a leader does, right after the letter, whatever follows: what tells "A leads 99.1%" from "A bold approach". */
const DOES = new Set([
  'also', 'always', 'became', 'began', 'bought', 'broke', 'brought', 'built', 'builds', 'came', 'chose', 'chooses', 'clearly', 'converted', 'dealt',
  'did', 'does', 'drew', 'drove', 'ended', 'ends', 'fed', 'fell', 'finished', 'finishes', 'forged', 'forges', 'fought', 'found', 'gained', 'gains',
  'gave', 'got', 'grew', 'had', 'has', 'held', 'holds', 'is', 'kept', 'keeps', 'lags', 'leads', 'led', 'loses', 'lost', 'made', 'makes', 'met',
  'narrowly', 'never', 'only', 'outperformed', 'outperforms', 'overcame', 'paid', 'prioritised', 'prioritized', 'pushed', 'pushes', 'ran', 'reached',
  'reaches', 'relied', 'reused', 'reuses', 'rose', 'runs', 'sank', 'saw', 'sent', 'shows', 'showed', 'slightly', 'sought', 'spends', 'spent', 'stayed',
  'stays', 'still', 'stood', 'struck', 'suffered', 'takes', 'then', 'took', 'trailed', 'trails', 'turned', 'used', 'uses', 'versus', 'vs', 'was', 'went',
  'wins', 'withstood', 'won', 'would', 'wrote',
]);

/** Words in s and ed that are one thing and no verb: "crisis", "loss", "series", "hundred". */
const ONE_THING = '(?:[a-z]*(?:ss|us|is|ics)|bias|gas|headquarters|hundred|lens|means|series|species)\\b';

/** Any other word with a verb's shape: "survived", "maintains", "beat", and not "need" or "crisis". */
const VERB_SHAPED = new RegExp(`^(?!${ONE_THING})(?:beat|[a-z]{2,}[^e]ed|[a-z]{3,}s)$`, 'i');

/** A number, a small word, or the clause's end: none of them is the noun an article stands before. */
const NO_NOUN = '(?:\\s+(?:\\d|(?:a|all|an|at|back|behind|better|both|by|down|every|fewer|for|from|higher|in|into|its|it|less|lower|more|most|no|not|off|on|only|out|over|the|their|them|through|to|twice|under|until|up|well|with|without|worse)(?![-\\w]))'
  + '|\\s*(?:[.;:!?)]|,\\s+(?:B|and|but|so|while|whereas)\\b|$))';

/**
 * What follows a verb and never an article: no noun, the other leader, or many things. It tells "A survived with fewer
 * deaths", "A beats B on food" and "A protected colonists" from "A failed tank", "A systems failure" and "A measured, careful plan".
 */
const AFTER_A_VERB = new RegExp(`^(?:${NO_NOUN}|\\s+B\\b|\\s+(?!${ONE_THING})(?:[a-z]{3,}s|people|children)(?:\\s+(?:and|or)\\b|${NO_NOUN}))`, 'i');

/**
 * What never follows the article "A": a vowel's sound ("A earned more", and not "A one-off"), the clause's end, or a figure
 * of the leader's own ("A 37, B 43", and not "A 12-point lead").
 */
const NEVER_AFTER_AN_ARTICLE = /^(?:\s+(?!eu|one\b|once\b)[aeio]|[^\S\n\r]*(?:[,;:!?\n\r—–]|-\s|\(\d|$)|\s+\d[\d.,]*(?:%|\s+[a-z]+s)?\s*(?:[,;.)]|(?:vs|versus|against)\b|$))/i;

/** Small words a headline capitalises, which no article stands before: "B Beats A With Food". */
const SMALL = /^(?:because|before|but|by|despite|during|for|from|since|so|than|that|the|their|them|then|this|through|to|under|until|when|where|whereas|which|while|who|with|without)$/i;

/** Words before a letter that make it the name of a thing in the scenario: "Tank A", "Modules A and B". */
const THING = /\b(?:appendix|bay|block|category|class|exhibit|gate|grade|group|hepatitis|level|line|model|module|option|part|phase|plan|point|schedule|section|sector|series|site|stage|tank|team|tier|type|unit|version|vitamin|wing|zone)s?\s(?:[AB](?:,|\s(?:and|or|&))\s)?$/i;

/** The head of a sentence, a list item, a quotation or the words after a dash: where the article "A" is a capital. */
const HEAD = /(?:^|[.!?:]\s+|[\n\r]\s*|(?:^|\s)[-•*]\s+|[—–]\s*|["“‘(]\s*)$/;

/** A letter among a person's names: "Lyndon B. Johnson", whoever that is. */
const amongNames = (before: string, after: string): boolean =>
  /(?:^|[^\p{L}])\p{Lu}[\p{L}'’]+\s+$/u.test(before) && /^\.\s+\p{Lu}/u.test(after);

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
    const place = at + whole.length - 1;
    // A letter inside a leader's own name stands for nobody else.
    if (names.some(own => { const from = text.lastIndexOf(own, place); return own !== '' && from >= 0 && place < from + own.length; })) return whole;
    // "A/B", "B-roll", "B12", "A.J." and "U.S.A." name no leader.
    if (/(?:[/\-_&\d]|\b[A-Z]\.)$/.test(before) || /^(?:[/\-_&\d]|\.[A-Za-z])/.test(after)) return whole;
    if (noun) return name;
    if (THING.test(before) || amongNames(before, after)) return whole;
    if (letter === 'B' || /^['’]s\b/.test(after) || NEVER_AFTER_AN_ARTICLE.test(after) || /[:—–]\s*$/.test(before) && /^[.)]/.test(after)) return name;
    const [, next = '', rest = ''] = /^\s+([A-Za-z]+)([\s\S]*)$/.exec(after) ?? [];
    if (!HEAD.test(before) && (!/^[A-Z]/.test(next) || SMALL.test(next))) return name;
    return DOES.has(next.toLowerCase()) || VERB_SHAPED.test(next) && AFTER_A_VERB.test(rest) ? name : whole;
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
