/**
 * The server's answers a digital twin's run reads: a hook that asks until
 * one comes, and the question both the Digital twin card and Watch ask, one
 * world by its id.
 *
 * @module paracosm/dashboard/digital-twin/useAnswer
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ScenarioClientPayload } from '../../hooks/useScenario';

/** What the server answered: nothing yet, an answer, a failure that is asked again, or that it holds no such thing. */
export type Answer<T> = { status: 'loading' } | { status: 'ready'; value: T } | { status: 'failed' } | { status: 'gone' };

const FIRST_RETRY_MS = 2_000;
const LONGEST_RETRY_MS = 15_000;

/**
 * The server's answer for `key`, asked when the key is first given and
 * again by `again`. A failed read is asked again at 2 seconds and then at
 * doubling gaps up to 15, and at once when the browser comes back online;
 * an answer in hand stands while a later read fails. `ask` answers null for
 * what the server does not hold, which is not asked again. A null key asks
 * nothing.
 */
export function useAnswer<T>(
  key: string | null,
  ask: (key: string, signal: AbortSignal) => Promise<T | null>,
): { answer: Answer<T>; again: () => void } {
  const [held, setHeld] = useState<{ key: string; answer: Answer<T> } | null>(null);
  const reload = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (key === null) return undefined;
    const controller = new AbortController();
    let failures = 0;
    let failed = false;
    let latest = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (): void => {
      const request = ++latest;
      clearTimeout(timer);
      void ask(key, controller.signal).then((value) => {
        if (controller.signal.aborted || request !== latest) return;
        failures = 0;
        failed = false;
        setHeld({ key, answer: value === null ? { status: 'gone' } : { status: 'ready', value } });
      }).catch(() => {
        if (controller.signal.aborted || request !== latest) return;
        failed = true;
        setHeld((was) => (was !== null && was.key === key && was.answer.status === 'ready' ? was : { key, answer: { status: 'failed' } }));
        timer = setTimeout(load, Math.min(FIRST_RETRY_MS * 2 ** failures, LONGEST_RETRY_MS));
        failures += 1;
      });
    };
    const online = (): void => {
      if (failed) load();
    };
    reload.current = load;
    load();
    window.addEventListener('online', online);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('online', online);
      reload.current = () => undefined;
    };
  }, [key, ask]);
  const again = useCallback(() => reload.current(), []);
  return { answer: held !== null && held.key === key ? held.answer : { status: 'loading' }, again };
}

/** GET /scenario?id=: one world's clock, leaders and size, or null where the server holds no scenario of that id. */
export async function askWorld(id: string, signal: AbortSignal): Promise<ScenarioClientPayload | null> {
  const res = await fetch(`/scenario?${new URLSearchParams({ id })}`, { signal });
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const found = await res.json() as ScenarioClientPayload | null;
  if (!found || found.id !== id) throw new Error('The answer is another scenario.');
  return found;
}
