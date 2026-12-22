/** Session storage key for when this browser tab last reloaded for a missing file. */
export const TAB_RELOAD_KEY = 'paracosm:tab-reload-at';

/** A page that reloaded for a missing file this recently does not reload again. */
export const TAB_RELOAD_GUARD_MS = 5 * 60_000;

export interface TabReloadDeps {
  origin: string;
  head: (url: string) => Promise<number>;
  storage: () => Pick<Storage, 'getItem' | 'setItem'>;
  reload: () => void;
  now: () => number;
}

export function createTabReload(deps: TabReloadDeps): (file: URL | undefined) => Promise<boolean> {
  void deps;
  return async () => false;
}
