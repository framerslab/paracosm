/**
 * What a visitor sets on the Run tab for one scenario, kept in this browser by
 * the scenario's id. Where the browser stores nothing, the page keeps it until
 * it is left.
 *
 * @module paracosm/dashboard/quickstart/first-screen/scenarioStore
 */

export const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** One kind of setting: reads what is kept for every scenario, and keeps it for one. */
export interface ScenarioStore<T> {
  read(storage: Pick<Storage, 'getItem'> | null): Record<string, T>;
  write(storage: Pick<Storage, 'getItem' | 'setItem'> | null, scenarioId: string, value: T): void;
}

/** The settings kept under one localStorage key. `valueOf` gives a stored record's sound parts; one that is no record is left out. */
export function scenarioStore<T>(key: string, valueOf: (saved: Record<string, unknown>) => T): ScenarioStore<T> {
  /** The settings as the page last wrote them, for a browser that did not store them. */
  let heldByPage: string | null = null;
  const read: ScenarioStore<T>['read'] = storage => {
    let saved: unknown;
    try {
      saved = JSON.parse(heldByPage ?? storage?.getItem(key) ?? 'null');
    } catch {
      return {};
    }
    if (!isRecord(saved)) return {};
    return Object.fromEntries(Object.entries(saved).flatMap(([scenarioId, value]) => (isRecord(value) ? [[scenarioId, valueOf(value)]] : [])));
  };
  return {
    read,
    write(storage, scenarioId, value) {
      const text = JSON.stringify({ ...read(storage), [scenarioId]: value });
      heldByPage = text;
      try {
        storage?.setItem(key, text);
        if (storage) heldByPage = null;
      } catch {
        // The page holds them.
      }
    },
  };
}
