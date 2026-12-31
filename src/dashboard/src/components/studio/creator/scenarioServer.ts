/**
 * What Studio's creator asks of the server: a save of a scenario as the
 * visitor's own, the visitor's own list, a delete, and a Studio
 * preparation read part by part. Each answer is read into the few
 * outcomes the creator has words for.
 *
 * @module paracosm/dashboard/studio/creator/scenarioServer
 */

import { earlyFetch } from '../../../earlyAnswers.js';
import type { KeptScenario } from './creatorStore.js';
import { GROUNDED_ELSEWHERE } from './grounding.js';
import { modelCallFields } from '../../../hooks/useLastLaunchConfig.js';
import { safeLocalStorage } from '../../quickstart/first-screen/effectiveLaunch.js';
import { markKeyRefused } from '../../settings/refusedKeys.js';

/** What a save answered. */
export type SaveOutcome =
  | { kind: 'saved' }
  /** The id belongs to a scenario every visitor sees, or to another visitor's. */
  | { kind: 'id_taken'; message: string }
  /** The browser sent no visitor cookie. */
  | { kind: 'no_visitor' }
  /** The file is past the most a saved scenario holds. */
  | { kind: 'too_large'; limitBytes?: number }
  /** The visitor holds the most scenarios the server keeps for one. */
  | { kind: 'limit'; limit?: number }
  /** The server's own store is full. */
  | { kind: 'store_full' }
  /** The scenario breaks the schema: the server's own list, which the page's check should have held back. */
  | { kind: 'problems'; message: string }
  /** No answer came. */
  | { kind: 'no_answer' }
  /** Another refusal, with the server's words when it gave any. */
  | { kind: 'refused'; status: number; message?: string };

async function bodyOf(res: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await res.json();
    return typeof body === 'object' && body !== null && !Array.isArray(body) ? body as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

const textOf = (value: unknown): string | undefined => (typeof value === 'string' && value ? value : undefined);
const numberOf = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** Saves a scenario as the visitor's own (`POST /scenario/store`). */
export async function saveScenario(scenario: unknown, signal?: AbortSignal): Promise<SaveOutcome> {
  let res: Response;
  try {
    res = await fetch('/scenario/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scenario, saveToDisk: false }),
      signal,
    });
  } catch {
    return { kind: 'no_answer' };
  }
  if (res.ok) return { kind: 'saved' };
  const body = await bodyOf(res);
  const message = textOf(body.error);
  if (res.status === 409) return { kind: 'id_taken', message: message ?? 'This id is taken on this server.' };
  if (res.status === 403 && body.error === 'no_visitor') return { kind: 'no_visitor' };
  if (res.status === 413) return { kind: 'too_large', limitBytes: numberOf(body.limitBytes) };
  if (res.status === 422) return { kind: 'problems', message: message ?? 'The scenario breaks the scenario schema.' };
  if (res.status === 507) return numberOf(body.idleMs) !== undefined ? { kind: 'store_full' } : { kind: 'limit', limit: numberOf(body.limit) };
  return { kind: 'refused', status: res.status, message };
}

/** A row of the visitor's own list (`GET /scenarios/mine`). */
export interface MineRow {
  id: string;
  name: string;
  draft: boolean;
  prepared: boolean;
  savedAt?: string;
  preparedAt?: string;
  /** True where the preparation read a brief or a link besides the file. */
  grounded?: boolean;
  /** Which preparation of the id the server holds: a later one under the same id has another. */
  revision?: string;
}

/**
 * The browser's record of a visitor's own scenario it never kept, from the
 * server's answer. A draft is saved; a Studio preparation with no draft is
 * prepared and not saved, so Save still has something to do. The file and
 * the visitor's list are two answers: where they name two preparations (the
 * id was prepared again between them), the file opens with none recorded.
 */
export function keptFromServer(o: {
  id: string;
  title: string;
  text: string;
  /** Where the file came from, as GET /scenario/source names it. */
  kind: string;
  digest: string;
  /** Which preparation the file is of, as the same answer names it. */
  revision?: string;
  /** Its row in the visitor's own list, for its times; undefined when the list was not read. */
  row?: MineRow;
  now: number;
}): KeptScenario {
  const time = (value: string | undefined): number | undefined => {
    const at = value ? Date.parse(value) : NaN;
    return Number.isFinite(at) ? at : undefined;
  };
  const savedAt = time(o.row?.savedAt);
  const preparedAt = time(o.row?.preparedAt);
  return {
    id: o.id,
    title: o.title,
    text: o.text,
    editedAt: savedAt ?? preparedAt ?? o.now,
    problems: 0,
    ...(o.kind === 'draft' ? { saved: { text: o.text, at: savedAt ?? o.now } } : {}),
    ...(o.kind === 'studio' && o.digest && o.row?.revision === o.revision ? {
      preparedDigest: o.digest,
      preparedAt: preparedAt ?? o.now,
      preparedId: o.id,
      ...(o.row?.grounded ? { preparedGround: GROUNDED_ELSEWHERE } : {}),
      ...(o.revision ? { preparedRevision: o.revision } : {}),
    } : {}),
  };
}

/** What GET /scenarios/mine answers: whether this browser has a visitor of its own, how many drafts it may keep, and its scenarios. */
export interface MineAnswer { visitor: boolean; limit: number; rows: MineRow[] }

/** The answer's body, checked; null for one that is no answer. */
export function mineOf(body: unknown): MineAnswer | null {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { scenarios, visitor, limit } = body as { scenarios?: unknown; visitor?: unknown; limit?: unknown };
  if (!Array.isArray(scenarios) && visitor !== false) return null;
  const rows = Array.isArray(scenarios)
    ? scenarios.filter((row): row is MineRow => typeof row === 'object' && row !== null && typeof (row as MineRow).id === 'string')
    : [];
  if (Array.isArray(scenarios) && scenarios.length && !rows.length) return null;
  return { visitor: visitor === true, limit: numberOf(limit) ?? 10, rows };
}

/** The visitor's own scenarios on the server, or null when the list did not load. */
export async function readMine(signal?: AbortSignal): Promise<MineAnswer | null> {
  try {
    const res = await earlyFetch('/scenarios/mine', { signal });
    return res.ok ? mineOf(await res.json()) : null;
  } catch {
    return null;
  }
}

/** What a delete answered: done (a 404 counts, since nothing is left to delete), in use, or no answer. */
export type DeleteOutcome = 'deleted' | 'in_use' | 'no_visitor' | 'no_answer' | 'refused';

/** Deletes the visitor's own draft and preparation of `id` (`DELETE /scenarios/mine?id=`). */
export async function deleteMine(id: string): Promise<DeleteOutcome> {
  try {
    const res = await fetch(`/scenarios/mine?${new URLSearchParams({ id })}`, { method: 'DELETE' });
    if (res.ok || res.status === 404) return 'deleted';
    if (res.status === 409) return 'in_use';
    if (res.status === 403) return 'no_visitor';
    return 'refused';
  } catch {
    return 'no_answer';
  }
}

/** The seven parts a preparation writes, as the product names them, by the server's name for each. */
export const PREPARED_PARTS: ReadonlyArray<{ hook: string; name: string }> = [
  { hook: 'progression', name: 'Progression' },
  { hook: 'prompts', name: 'Department prompts' },
  { hook: 'fingerprint', name: 'Fingerprint' },
  { hook: 'politics', name: 'Politics' },
  { hook: 'reactions', name: 'Reactions' },
  { hook: 'director', name: 'Director instructions' },
  { hook: 'milestones', name: 'Milestones' },
];

/** A part's state while a preparation runs. */
export type PartState = 'waiting' | 'writing' | 'done' | 'kept from last time';

/** What a preparation ended with. */
export type PrepareOutcome =
  /**
   * `searchSkipped` where the server ran no search it was asked for: the day's count of them was used.
   * `revision` names this preparation of the id, as the visitor's own list names it after.
   */
  | { kind: 'prepared'; id: string; searchSkipped: boolean; revision?: string }
  | { kind: 'stopped' }
  /** The day's free preparations are used: this address's, or with `demo` the demo's across every address. */
  | { kind: 'limit'; message?: string; limit?: number; resetAt?: number; demo?: boolean }
  | { kind: 'no_visitor' }
  /** A part failed, or the server ended the stream with an error. */
  | { kind: 'failed'; message: string; part?: string }
  /** The server refused before it started. */
  | { kind: 'refused'; status: number; message?: string }
  | { kind: 'no_answer' };

/** The state the server's word for a part's progress stands for. */
function partState(status: unknown): PartState {
  if (status === 'done' || status === 'fallback') return 'done';
  if (status === 'cached' || status === 'restored') return 'kept from last time';
  return 'writing';
}

/**
 * Prepares a scenario as the visitor's own Studio preparation (`POST
 * /compile` with `"studio": true`), reading the route's stream: each part
 * as its state changes, then the outcome. `signal` stops it. It is written
 * where Settings says: on a model on this machine, with no hosted key, else
 * on the keys in `request`.
 */
export async function prepareScenario(
  request: Record<string, unknown>,
  onPart: (hook: string, state: PartState) => void,
  signal: AbortSignal,
): Promise<PrepareOutcome> {
  const { apiKey, anthropicKey, ...rest } = request as { apiKey?: string; anthropicKey?: string };
  let res: Response;
  try {
    res = await fetch('/compile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...rest, ...modelCallFields({ apiKey, anthropicKey }, safeLocalStorage()), studio: true }),
      signal,
    });
  } catch {
    return signal.aborted ? { kind: 'stopped' } : { kind: 'no_answer' };
  }
  if (!res.ok) {
    const body = await bodyOf(res);
    const message = textOf(body.error);
    if (res.status === 429) return { kind: 'limit', message, limit: numberOf(body.limit), resetAt: numberOf(body.resetAt), ...(body.scope === 'demo' ? { demo: true } : {}) };
    if (res.status === 403 && body.error === 'no_visitor') return { kind: 'no_visitor' };
    return { kind: 'refused', status: res.status, message };
  }
  const reader = res.body?.getReader();
  if (!reader) return { kind: 'failed', message: 'The server sent no stream.' };
  const decoder = new TextDecoder();
  let buffer = '';
  let event = '';
  let lastPart: string | undefined;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith('event: ')) {
          event = line.slice(7).trim();
          continue;
        }
        if (!line.startsWith('data: ')) continue;
        let data: Record<string, unknown>;
        try {
          data = JSON.parse(line.slice(6)) as Record<string, unknown>;
        } catch {
          continue;
        }
        if (event === 'progress' && typeof data.hook === 'string') {
          lastPart = data.hook;
          onPart(data.hook, partState(data.status));
        } else if (event === 'error') {
          if (data.code === 'key_refused') markKeyRefused(textOf(data.provider));
          return { kind: 'failed', message: textOf(data.error) ?? 'The server stopped preparing.', part: lastPart };
        } else if (event === 'complete' && typeof data.id === 'string') {
          return { kind: 'prepared', id: data.id, searchSkipped: data.searchSkipped === true, revision: textOf(data.revision) };
        }
      }
    }
  } catch {
    return signal.aborted ? { kind: 'stopped' } : { kind: 'no_answer' };
  }
  return signal.aborted ? { kind: 'stopped' } : { kind: 'failed', message: 'The server ended before the scenario was prepared.', part: lastPart };
}

/**
 * The kinds of source `GET /scenario/source` answers for a scenario every
 * visitor runs as it stands: a built-in's own file, and a runnable file an
 * administrator saved to the server's disk. A `file` is a scenario file in
 * no catalog (a draft saved to disk that is not runnable), which the pick
 * of its id never opens; a Studio preparation is one maker's and may have
 * read more than its file; a compiled scenario may have read a brief.
 */
const PUBLISHED_KINDS: ReadonlySet<unknown> = new Set(['builtin', 'disk']);

/**
 * True when the scenario every visitor sees under `id` is this very version
 * and runs as it stands (`GET /scenario/source` with `shipped=1`), so the
 * pick of `id` opens it: see {@link PUBLISHED_KINDS}.
 */
export async function catalogHolds(id: string, digest: string): Promise<boolean> {
  if (!digest) return false;
  try {
    const res = await fetch(`/scenario/source?${new URLSearchParams({ id, shipped: '1' })}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const body = await bodyOf(res);
    return body.digest === digest && PUBLISHED_KINDS.has(body.kind);
  } catch {
    return false;
  }
}

/** What the pick of a scenario answered: picked, another version has the id now, or the server refused it or did not answer. */
export type ChooseOutcome = 'chosen' | 'changed' | 'refused';

/**
 * Makes `id` the visitor's chosen scenario (`POST /scenario/switch`), only
 * while it still names the version `held` names: a preparation's revision,
 * or a published file's digest.
 */
export async function chooseScenario(id: string, held: { revision?: string; digest?: string } = {}): Promise<ChooseOutcome> {
  try {
    const res = await fetch('/scenario/switch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...held }),
    });
    if (res.ok) return 'chosen';
    return res.status === 409 && (await bodyOf(res)).error === 'changed' ? 'changed' : 'refused';
  } catch {
    return 'refused';
  }
}
