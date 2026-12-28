/**
 * The run this browser tab started, and the token that says so.
 *
 * The server holds a run for the visitor whose `paracosm_visitor` cookie its
 * launch carried, and a page's requests carry whichever id the browser holds
 * by then. That can be another one: two tabs opened before the browser held
 * an id are each given one and it keeps the last, and an id ends after its 30
 * days. So a run has a token, which only the tab that started it is given
 * (`/setup` answers it; for a Digital Twin, whose answer comes once its run is
 * over, the page makes it and names it in the request). The tab keeps it here,
 * in its session storage, which a reload keeps and no other tab reads (a
 * duplicate of the tab starts with a copy, and so follows the same run), and
 * brings it with the requests that are about that run: the stream that does
 * not find it by the cookie, Stop and Clear, chat, a key removed in Settings, and the
 * launch of the run that takes its place.
 *
 * It goes in a request header. The launch of a Digital Twin alone names it in
 * its body, beside the run's key, since the run opens with it. It is in no
 * address, event, saved file or link. It reaches its own run alone and is good
 * while the server holds that run.
 *
 * @module paracosm/dashboard/tab-run
 */

/** The run a tab started: its key, which is no secret, and its token, which is. */
export interface TabRun {
  runKey: string;
  runToken: string;
}

/** The header the server reads a tab's run in: `<run key>.<token>`. */
const RUN_TOKEN_HEADER = 'X-Paracosm-Run-Token';
/** A run's token as the server takes it: 256 bits or more in base64url. */
const RUN_TOKEN = /^[A-Za-z0-9_-]{43,128}$/;
const TAB_RUN_KEY = 'paracosm:tabRun';

type TabStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** Read inside each caller's try: the read throws where storage is blocked. */
const tabStorage = (): TabStorage => window.sessionStorage;

/** A token for a run this page is about to start: 256 random bits. */
export function newRunToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Keeps the run this tab has just started, in place of the one before it. A
 * launch that names no token leaves the tab none, and so does storage that is
 * blocked: its stream then follows the visitor cookie alone.
 */
export function keepTabRun(runKey: unknown, runToken: unknown, storage: () => TabStorage = tabStorage): void {
  try {
    if (typeof runKey === 'string' && runKey && typeof runToken === 'string' && RUN_TOKEN.test(runToken)) {
      storage().setItem(TAB_RUN_KEY, JSON.stringify({ runKey, runToken }));
    } else {
      storage().removeItem(TAB_RUN_KEY);
    }
  } catch { /* storage unavailable */ }
}

/** The run this tab started last, or null when it holds none. */
export function readTabRun(storage: () => TabStorage = tabStorage): TabRun | null {
  try {
    const kept = JSON.parse(storage().getItem(TAB_RUN_KEY) ?? 'null') as Partial<TabRun> | null;
    return typeof kept?.runKey === 'string' && typeof kept.runToken === 'string'
      ? { runKey: kept.runKey, runToken: kept.runToken }
      : null;
  } catch {
    return null;
  }
}

/** Lets go of the run named, where it is the one this tab started: the page cleared it, or the server holds it no more. */
export function forgetTabRun(runKey: string, storage: () => TabStorage = tabStorage): void {
  if (readTabRun(storage)?.runKey !== runKey) return;
  try {
    storage().removeItem(TAB_RUN_KEY);
  } catch { /* storage unavailable */ }
}

/** The header that says a request about `runKey` comes from the tab that started that run; none for any other run. */
export function tabRunHeader(runKey: string | null | undefined, storage: () => TabStorage = tabStorage): Record<string, string> {
  const run = runKey ? readTabRun(storage) : null;
  return run && run.runKey === runKey ? { [RUN_TOKEN_HEADER]: `${run.runKey}.${run.runToken}` } : {};
}

const DROPPED_RUN_KEY = 'paracosm:droppedRun';

/**
 * Notes the run this tab took off its page while the server went on holding
 * it (a digital twin's result the visitor cleared), in place of the one
 * before it. The feed replays that run on every connect, a reload's among
 * them, and the tab skips it.
 */
export function noteDroppedRun(runKey: string, storage: () => TabStorage = tabStorage): void {
  try {
    storage().setItem(DROPPED_RUN_KEY, runKey);
  } catch { /* storage unavailable: the page skips the run until it is loaded again */ }
}

/** The run {@link noteDroppedRun} noted last in this tab, or null for none. */
export function readDroppedRun(storage: () => TabStorage = tabStorage): string | null {
  try {
    return storage().getItem(DROPPED_RUN_KEY);
  } catch {
    return null;
  }
}
