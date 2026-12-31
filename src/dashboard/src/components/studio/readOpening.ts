import { within } from '../../within.js';
import { keptScenario } from './creator/creatorStore.js';
import { digestOfText } from './creator/fileDigest.js';
import { readMine } from './creator/scenarioServer.js';

interface SourceAnswer {
  kind?: string;
  digest?: string;
  revision?: string;
  source?: unknown;
  provenance?: unknown;
}

/**
 * The source and, for a preparation, whose it is. Both reads share the
 * opening's time. Only the answer that came in time reaches the creator.
 * Edit also compares the browser's file with the version the run played.
 */
export async function readOpening(id: string, edit = false) {
  try {
    return await within(async signal => {
      let status = 0;
      let answer: SourceAnswer | null = null;
      try {
        const res = await fetch(`/scenario/source?${new URLSearchParams({ id })}`, { cache: 'no-store', signal });
        status = res.status;
        if (res.ok) answer = await res.json() as SourceAnswer | null;
      } catch {
        // With no server answer, Edit can still open the browser's file.
      }
      signal.throwIfAborted();
      const kept = edit ? keptScenario(id) : null;
      const keptDigest = kept ? await digestOfText(kept.text) : '';
      const mine = !kept && answer?.source && (answer.kind === 'draft' || answer.kind === 'studio')
        ? await readMine(signal) : null;
      return { status, answer, mine, kept, keptDigest };
    });
  } catch {
    return { status: 0, answer: null, mine: null, kept: edit ? keptScenario(id) : null, keptDigest: '' };
  }
}
