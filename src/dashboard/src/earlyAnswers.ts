/**
 * Answers the page has before a view asks for them, so the view draws its
 * content in its first frame and not a wait.
 *
 * There are two sources. The server writes what it knows of this visitor into
 * the page it sends (`#boot-answers`, src/server/dashboard-page.ts), and a
 * view reads it as its first state ({@link bootAnswer}). And a key of the
 * header has its tab's first reads asked for as the pointer rests on it, or the
 * keyboard or a press comes to it ({@link readEarly}), which the tab then takes
 * in place of its own ({@link earlyFetch}).
 *
 * Both are of the moment they were read: a page older than
 * {@link BOOT_LIFE_MS} is not read from, and a read made early serves one
 * view, which opens within {@link EARLY_LIFE_MS} of it. One that no view came
 * for by then ends there. A view that asks again after a change drops what was
 * read before it ({@link forgetEarly}).
 *
 * @module paracosm/dashboard/earlyAnswers
 */

/** The element the server writes the answers into (src/server/dashboard-page.ts). */
export const BOOT_ANSWERS_ID = 'boot-answers';
/** How long the answers the page came with may stand in for a read. */
export const BOOT_LIFE_MS = 10_000;
/** How long a read made as a key was come to waits for the press: a later one opens the tab on a read of its own. */
export const EARLY_LIFE_MS = 3_000;

/** What the server writes into the page, each under the address that answers it. */
export interface BootAnswers {
  '/scenario'?: unknown;
  '/admin-config'?: unknown;
  '/rate-limit'?: unknown;
  '/sessions'?: unknown;
  /** Written where the page opens on Studio. */
  '/scenarios/mine'?: unknown;
  /** Whether the server holds a run for this visitor: `false` says Watch and Reports have none to wait for. */
  run?: boolean;
}

function now(): number {
  return typeof performance === 'undefined' ? Date.now() : performance.now();
}

let boot: BootAnswers | null | undefined;

function readBoot(): BootAnswers | null {
  if (typeof document === 'undefined') return null;
  try {
    const written = document.getElementById(BOOT_ANSWERS_ID)?.textContent;
    const answers: unknown = written ? JSON.parse(written) : null;
    return typeof answers === 'object' && answers !== null && !Array.isArray(answers) ? answers as BootAnswers : null;
  } catch {
    return null;
  }
}

/**
 * What the server wrote into the page for `name`; undefined where it wrote
 * nothing, and once the page is older than {@link BOOT_LIFE_MS}, when a view
 * that opens reads it afresh.
 */
export function bootAnswer<Name extends keyof BootAnswers>(name: Name): BootAnswers[Name] | undefined {
  if (now() > BOOT_LIFE_MS) return undefined;
  if (boot === undefined) boot = readBoot();
  return boot?.[name];
}

const taken = new Set<keyof BootAnswers>();

/**
 * {@link bootAnswer} for a view that comes and goes: its first opening takes
 * the answer, and a later one, which may follow a change the visitor made,
 * reads its own.
 */
export function takeBootAnswer<Name extends keyof BootAnswers>(name: Name): BootAnswers[Name] | undefined {
  if (taken.has(name)) return undefined;
  taken.add(name);
  return bootAnswer(name);
}

/** A read asked for early: until when it waits for its view, its whole answer, and what ends it on its way. */
interface EarlyRead { until: number; answer: Promise<Response | null>; end: AbortController; timer: ReturnType<typeof setTimeout> }

/** The reads asked for early that no view has taken, by address. */
const early = new Map<string, EarlyRead>();

/** The whole answer to `path`, its body with it, so that whoever takes it waits for nothing more; null for a read that failed or was ended. */
async function wholeAnswer(path: string, signal: AbortSignal): Promise<Response | null> {
  try {
    const response = await fetch(path, { cache: 'no-store', signal });
    // A 403 is an answer too: this server keeps that list to itself, which the view reads as it is.
    if (!response.ok && response.status !== 403) return null;
    const { status, headers } = response;
    return new Response(await response.arrayBuffer(), { status, headers });
  } catch {
    return null;
  }
}

/**
 * Asks for `path` now, for the view that is about to read it. A read already
 * on its way or just in is not asked for twice. `life` is how long the answer
 * waits for that view: longer for one that cannot change, such as a finished
 * run's recording.
 */
export function readEarly(path: string, life = EARLY_LIFE_MS): void {
  const held = early.get(path);
  if (held && now() < held.until) return;
  forgetEarly(path);
  const end = new AbortController();
  early.set(path, {
    until: now() + life,
    answer: wholeAnswer(path, end.signal),
    end,
    timer: setTimeout(() => forgetEarly(path), life),
  });
}

/** Takes the early read of `path` out of those that wait for a view. */
function takeEarly(path: string): EarlyRead | undefined {
  const held = early.get(path);
  if (held) clearTimeout(held.timer);
  early.delete(path);
  return held;
}

/** Drops an early read of `path`, or every one, and ends it on its way: what was asked about has changed since, or the view is asking for it anew. */
export function forgetEarly(path?: string): void {
  for (const each of path === undefined ? [...early.keys()] : [path]) takeEarly(each)?.end.abort();
}

/** Rejects when `signal` aborts, for a wait on something that does not listen to it. */
export function whenAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(signal.reason);
    else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  });
}

/**
 * `fetch` for a read that {@link readEarly} may have asked for: the early
 * answer where there is a fresh one, else a read of its own. An early read
 * that failed is asked for again here, so a view sees only its own failures;
 * a refusal (403) is the answer it would get again. A view that leaves
 * (`init.signal`) ends the early read it took: nothing of it lands afterwards,
 * and nothing of it goes on coming in.
 */
export async function earlyFetch(path: string, init?: RequestInit): Promise<Response> {
  const held = takeEarly(path);
  if (held && now() < held.until) {
    try {
      const answer = await (init?.signal ? Promise.race([held.answer, whenAborted(init.signal)]) : held.answer);
      if (answer) return answer;
    } catch (left) {
      held.end.abort();
      throw left;
    }
  }
  held?.end.abort();
  return fetch(path, init);
}

/** Forgets every early answer, for a test that starts anew. */
export function resetEarlyAnswersForTest(): void {
  boot = undefined;
  taken.clear();
  forgetEarly();
}
