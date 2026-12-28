/**
 * The keys this tab holds, as Settings shows them: what is saved, which the
 * provider refused, and what the server said once one was taken away. API
 * keys and Web search read the same ones, so a key saved or removed in one
 * is known to the other at once.
 *
 * Taking a key away takes it out of the tab first and asks the server after:
 * POST /forget-keys, with the key's name, lets go of the run and the chats
 * that hold it there and leaves the others. An answer that does not come
 * leaves the key gone from the tab, and the request can be made again;
 * offline it is made once the browser is back online.
 *
 * @module paracosm/dashboard/settings/useTabKeys
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeCredential } from '../../../../engine/provider/credentials.js';
import {
  forgetTabKeyOverrides, KEY_NAMES, KEY_OVERRIDES_CHANGED, KEY_REQUEST_FIELDS, readStoredTabKeys, readTabKeyOverrides, writeTabKeyOverrides,
  type KeyOverrides,
} from '../../hooks/useLastLaunchConfig';
import { readTabRun, tabRunHeader } from '../../tab-run';
import { isKeyRefused, REFUSED_KEYS_CHANGED } from './refusedKeys';

/** A field a visitor's key is kept under. */
export type KeyName = keyof KeyOverrides;

/** The last keys taken away, and where the server stands with them. */
export interface Removal {
  names: readonly KeyName[];
  /** Asked and not answered, let go, unanswered, or waiting for the browser to be online. */
  server: 'asked' | 'done' | 'failed' | 'offline';
}

export interface TabKeys {
  /** The keys as a request from this tab reads them. */
  overrides: KeyOverrides;
  /** The key saved under a name, as a request carries it; undefined for none, a blank one or a masked one. */
  saved(name: KeyName): string | undefined;
  /** Every name a key is saved under. */
  names: readonly KeyName[];
  /** Whether the provider refused the key saved under a name. */
  refused(name: KeyName): boolean;
  /** Whether this tab's own storage holds the key, or the page alone does and a reload loses it. */
  stored(name: KeyName): boolean;
  /** Saves a key, and answers whether this tab's storage took it; where it did not, the page holds it. */
  save(name: KeyName, key: string): boolean;
  remove(names: readonly KeyName[]): void;
  removal: Removal | null;
  /** Asks the server again to let go of what it holds. */
  retry(): void;
}

export function useTabKeys(): TabKeys {
  const [overrides, setOverrides] = useState(readTabKeyOverrides);
  const [removal, setRemoval] = useState<Removal | null>(null);
  // Each request's place, so only the last one's answer is said, and the place
  // of a request a key saved since leaves unsaid.
  const turn = useRef(0);
  const unsaid = useRef(0);
  // The keys taken away that the server has not said it let go of, each with
  // the place of the request that took it away: the next request names them
  // too, so one that was not answered is not forgotten.
  const owed = useRef(new Map<KeyName, number>());

  useEffect(() => {
    // A new object each time, so a refusal of the key in hand is drawn too.
    const read = () => setOverrides(readTabKeyOverrides());
    window.addEventListener(KEY_OVERRIDES_CHANGED, read);
    window.addEventListener(REFUSED_KEYS_CHANGED, read);
    read();
    return () => {
      window.removeEventListener(KEY_OVERRIDES_CHANGED, read);
      window.removeEventListener(REFUSED_KEYS_CHANGED, read);
    };
  }, []);

  const letGo = useCallback(async (names: readonly KeyName[], quiet = false): Promise<void> => {
    turn.current += 1;
    const asked = turn.current;
    for (const name of names) owed.current.set(name, asked);
    if (quiet) unsaid.current = asked;
    const say = (server: Removal['server']) => {
      if (asked === turn.current && asked !== unsaid.current) setRemoval({ names, server });
    };
    if (navigator.onLine === false) {
      say('offline');
      window.addEventListener('online', () => {
        if (asked === turn.current) void letGo(names, asked === unsaid.current);
      }, { once: true });
      return;
    }
    say('asked');
    const named = new Map(owed.current);
    let answered = false;
    try {
      answered = (await fetch('/forget-keys', {
        method: 'POST',
        // The run this tab started can hold a key of the visitor's too, also
        // where the browser's visitor id is not the one it was started under.
        headers: { ...tabRunHeader(readTabRun()?.runKey), 'Content-Type': 'application/json' },
        body: JSON.stringify({ keys: KEY_NAMES.filter(name => named.has(name)).map(name => KEY_REQUEST_FIELDS[name]) }),
      })).ok;
    } catch {
      // Unanswered: Try again asks once more.
    }
    // A key taken away once more since then is settled by its own request.
    if (answered) for (const [name, place] of named) if (owed.current.get(name) === place) owed.current.delete(name);
    say(answered ? 'done' : 'failed');
  }, []);

  const save = useCallback((name: KeyName, key: string) => {
    unsaid.current = turn.current;
    setRemoval(null);
    // What runs on the new key is not to be stopped for the one it replaced.
    if (navigator.onLine !== false) owed.current.delete(name);
    writeTabKeyOverrides({ ...readTabKeyOverrides(), [name]: key.trim() });
    return readStoredTabKeys()[name] === key.trim();
  }, []);

  const remove = useCallback((names: readonly KeyName[]) => {
    forgetTabKeyOverrides(names);
    void letGo(names);
  }, [letGo]);

  const saved = (name: KeyName) => normalizeCredential(overrides[name]);
  return {
    overrides,
    saved,
    names: KEY_NAMES.filter(name => saved(name) !== undefined),
    refused: name => isKeyRefused(name, overrides),
    stored: name => saved(name) !== undefined && normalizeCredential(readStoredTabKeys()[name]) === saved(name),
    save,
    remove,
    removal,
    retry: () => { if (removal) void letGo(removal.names); },
  };
}
