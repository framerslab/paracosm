/**
 * A page asks for a tab's file by the name its own release gave it. A
 * release keeps the dashboard files of the releases before it (their names
 * carry a hash of their content, so releases stand side by side) and the
 * deploy removes those no release has served for 3 days. A page open longer
 * than that asks for a file that is gone, and Try again would ask for the
 * same file for good. So when the server answers that a tab's file is gone,
 * the page reloads, once, and the reloaded page asks for the current
 * release's files.
 *
 * The reload happens only on a clear answer: 404 or 410 from this site. No
 * answer (offline, a dropped connection) or a server error (a restart under
 * way) keeps the page and its Try again. A reloaded page that finds its file
 * gone too does not reload again within {@link TAB_RELOAD_GUARD_MS}: the time
 * of the last reload is kept in the browser tab's session storage, which a
 * reload keeps. Without session storage there is no guard, so no reload.
 */

/** Session storage key for when this browser tab last reloaded for a missing file. */
export const TAB_RELOAD_KEY = 'paracosm:tab-reload-at';

/** A page that reloaded for a missing file this recently does not reload again. */
export const TAB_RELOAD_GUARD_MS = 5 * 60_000;

/** How long the check waits for the server's answer about a file. */
export const TAB_FILE_CHECK_MS = 5_000;

export interface TabReloadDeps {
  /** The page's own origin: a file on another site is not judged. */
  origin: () => string;
  /** Asks the server for a file's headers and answers its status. */
  head: (url: string, signal?: AbortSignal) => Promise<number>;
  /** The browser tab's session storage; may throw where storage is off. */
  storage: () => Pick<Storage, 'getItem' | 'setItem'>;
  reload: () => void;
  now: () => number;
}

/**
 * Returns the check a tab calls after its file failed to load. It answers
 * true when the page is reloading, so the tab keeps its loading view, and
 * false when the tab should show its failure.
 */
export function createTabReload(deps: TabReloadDeps): (file: URL | undefined) => Promise<boolean> {
  /** Set once this page has begun to reload, so a second tab waits with it. */
  let reloading = false;

  return async function reloadIfGone(file) {
    if (!file || file.origin !== deps.origin()) return false;
    // A server that takes the request and never answers would leave the tab on
    // its loading view for good, so the check gives up after TAB_FILE_CHECK_MS.
    const check = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let status: number;
    try {
      const deadline = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          check.abort();
          reject(new Error('The server did not answer about the file in time.'));
        }, TAB_FILE_CHECK_MS);
      });
      status = await Promise.race([deps.head(file.origin + file.pathname + file.search, check.signal), deadline]);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
    if (status !== 404 && status !== 410) return false;
    if (reloading) return true;
    const now = deps.now();
    try {
      const storage = deps.storage();
      const last = Number(storage.getItem(TAB_RELOAD_KEY));
      const since = now - last;
      if (last > 0 && since >= 0 && since < TAB_RELOAD_GUARD_MS) return false;
      storage.setItem(TAB_RELOAD_KEY, String(now));
    } catch {
      return false;
    }
    reloading = true;
    deps.reload();
    return true;
  };
}

/** The check as the browser runs it. */
export const reloadIfTabFileGone = createTabReload({
  origin: () => window.location.origin,
  head: (url, signal) => fetch(url, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin', signal }).then(response => response.status),
  storage: () => window.sessionStorage,
  reload: () => window.location.reload(),
  now: () => Date.now(),
});

/**
 * The page's own entry script, from the same release as its tabs: when a
 * tab's failure names no file (Safari's does not, nor a stylesheet's), the
 * entry script answers whether this page's release is gone.
 */
export function entryScriptUrl(): URL | undefined {
  if (typeof document === 'undefined') return;
  for (const script of Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'))) {
    const url = new URL(script.src, window.location.href);
    if (url.origin === window.location.origin && url.pathname.startsWith('/assets/index-')) return url;
  }
}
