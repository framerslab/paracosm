/**
 * Work the page does once it has nothing better to do: asking for what a next
 * press may need.
 *
 * @module paracosm/dashboard/whenIdle
 */

/** Whether the browser asks sites to spare its connection. */
export function sparesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/**
 * Runs `steps` one after another once the page is idle, and returns what calls
 * off those that are left. None runs offline, or in a browser that spares its
 * connection. A step that fails is left for whoever needs it.
 */
export function inTurnWhenIdle(steps: ReadonlyArray<() => Promise<unknown>>): () => void {
  if (sparesData()) return () => {};
  let off = false;
  const run = async () => {
    for (const step of steps) {
      if (off || navigator.onLine === false) return;
      await step().catch(() => undefined);
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    const idle = window.requestIdleCallback(() => { void run(); }, { timeout: 3_000 });
    return () => { off = true; window.cancelIdleCallback(idle); };
  }
  const timer = setTimeout(() => { void run(); }, 1_500);
  return () => { off = true; clearTimeout(timer); };
}
