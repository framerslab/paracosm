/**
 * What a file read on Studio's Author tab is, in the tab's words: the kind
 * line for a scenario, a saved run (a digital twin's named as one) or a
 * bundle, and the sentence for JSON
 * that is none of the three, naming what it lacks and what it holds.
 *
 * @module paracosm/dashboard/studio/fileKind
 */

/** "a", "a and b", "a, b and c". */
function listWords(words: readonly string[]): string {
  return words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

/**
 * What the file area answers for JSON that is none of the three kinds: what
 * it lacks of each (a scenario's id, a run's events, a bundle's runs) and
 * the first three keys found in it.
 */
export function notAStudioFile(name: string, value: unknown): string {
  const object = typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const lacks = [
    !object || !('id' in object) ? 'no id' : null,
    !object || !Array.isArray(object.events) ? 'no events' : null,
    !object || !Array.isArray(object.artifacts) ? 'no runs' : null,
  ].filter((part): part is string => part !== null);
  const keys = object ? Object.keys(object).slice(0, 3) : [];
  const found = Array.isArray(value) ? ' It holds a list.' : keys.length > 0 ? ` It holds ${listWords(keys)}.` : ' It holds nothing.';
  return `${name} is not a scenario, a saved run or a bundle${lacks.length > 0 ? `: it holds ${listWords(lacks)}` : ''}.${found}`;
}

/**
 * What the file area answers for a bundle of runs (`{ "artifacts": [...] }`)
 * that Studio cannot open: the file's name and the reader's own reason
 * ("Bundle is empty", "Bundle item 2: ...").
 */
export function bundleRefused(name: string, reason: string): string {
  const said = reason.trim();
  return `${name} is a bundle Studio cannot open. ${/[.!?]$/.test(said) ? said : `${said}.`}`;
}

/**
 * The kind line: what a file read on the tab is, and where it opens. A
 * digital twin's run file (`twin_watch`) is named as one: it opens on Watch
 * in the twin's own view.
 */
export function kindLine(name: string, kind: 'scenario' | 'run_watch' | 'twin_watch' | 'run_studio' | 'bundle', runs = 0): string {
  if (kind === 'scenario') return `${name} is a scenario. It opens here to edit.`;
  if (kind === 'bundle') return `${name} is a bundle of ${runs} runs. Opening it in Studio…`;
  if (kind === 'twin_watch') return `${name} is a digital twin’s saved run. Opening it on Watch…`;
  return `${name} is a saved run. Opening it ${kind === 'run_watch' ? 'on Watch' : 'in Studio'}…`;
}
