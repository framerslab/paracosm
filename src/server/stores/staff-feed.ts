/**
 * What the staff channel was told, so nothing is told twice, across
 * restarts too. Built on `@framers/sql-storage-adapter` like the other
 * stores: given only `dbPath` it opens SQLite (better-sqlite3, or sql.js
 * when the native module cannot load); `databaseOptions` picks another
 * backend.
 *
 * One table of names: a thing told (`example-run:<id>`) with the time it
 * was told, and for each channel a marker (`last:<channel>`) holding the
 * time of its last message, absent until the channel's first check.
 *
 * @module paracosm/server/stores/staff-feed
 */
import { createDatabase, type DatabaseOptions, type StorageAdapter } from '@framers/sql-storage-adapter';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/** The record of what one server told its staff channels. */
export interface StaffFeedStore {
  /** The names among `names` told already. */
  told(names: readonly string[]): Promise<Set<string>>;
  /** Records `names` as told at `at` (an ISO time), all or none; a name told already keeps its first time. */
  markTold(names: readonly string[], at: string): Promise<void>;
  /** Forgets `names`, so the next message tells them. */
  forget(names: readonly string[]): Promise<void>;
  /** The time of `channel`'s last message, or null before its first check. */
  lastMessageAt(channel: string): Promise<string | null>;
  /**
   * Takes `channel`'s turn to send at `at` when its last message is no later
   * than `cutoff`. True for the one caller that took it.
   */
  takeTurn(channel: string, at: string, cutoff: string): Promise<boolean>;
  /** Releases the connection. */
  close(): Promise<void>;
}

/** Where the store keeps its table. */
export interface OpenStaffFeedStoreOptions {
  /** SQLite file path, opened unless `databaseOptions` is given. */
  dbPath?: string;
  /** Direct override for `createDatabase`. */
  databaseOptions?: DatabaseOptions;
}

const marker = (channel: string): string => `last:${channel}`;

/** Opens the store; the table is made on first use. */
export function openStaffFeedStore(options: OpenStaffFeedStoreOptions): StaffFeedStore {
  const { dbPath, databaseOptions } = options;
  let adapterPromise: Promise<StorageAdapter> | null = null;
  // An open that fails is not kept: the next call tries again.
  const getAdapter = (): Promise<StorageAdapter> => {
    if (adapterPromise) return adapterPromise;
    const opening = (async () => {
      if (dbPath && dbPath !== ':memory:' && !databaseOptions?.type) mkdirSync(dirname(dbPath), { recursive: true });
      const adapter = await createDatabase(databaseOptions ?? { file: dbPath ?? ':memory:' });
      try {
        await adapter.exec(`
          CREATE TABLE IF NOT EXISTS staff_feed_told (
            name TEXT PRIMARY KEY,
            told_at TEXT NOT NULL
          );
        `);
      } catch (err) {
        await adapter.close().catch(() => {});
        throw err;
      }
      return adapter;
    })();
    adapterPromise = opening;
    opening.catch(() => {
      if (adapterPromise === opening) adapterPromise = null;
    });
    return opening;
  };

  return {
    async told(names) {
      const found = new Set<string>();
      if (names.length === 0) return found;
      const adapter = await getAdapter();
      // In slices, below SQLite's limit on bound parameters.
      for (let i = 0; i < names.length; i += 500) {
        const slice = names.slice(i, i + 500);
        const rows = await adapter.all<{ name: string }>(
          `SELECT name FROM staff_feed_told WHERE name IN (${slice.map(() => '?').join(', ')})`,
          [...slice],
        );
        for (const row of rows) found.add(row.name);
      }
      return found;
    },

    async markTold(names, at) {
      if (names.length === 0) return;
      const adapter = await getAdapter();
      // All or none, so a batch that fails part way leaves every name to tell.
      await adapter.transaction(async (trx) => {
        for (const name of names) {
          await trx.run('INSERT INTO staff_feed_told (name, told_at) VALUES (?, ?) ON CONFLICT (name) DO NOTHING', [name, at]);
        }
      });
    },

    async forget(names) {
      if (names.length === 0) return;
      const adapter = await getAdapter();
      await adapter.transaction(async (trx) => {
        for (const name of names) await trx.run('DELETE FROM staff_feed_told WHERE name = ?', [name]);
      });
    },

    async lastMessageAt(channel) {
      const adapter = await getAdapter();
      const row = await adapter.get<{ told_at: string }>('SELECT told_at FROM staff_feed_told WHERE name = ?', [marker(channel)]);
      return row?.told_at ?? null;
    },

    async takeTurn(channel, at, cutoff) {
      const adapter = await getAdapter();
      const result = await adapter.run(
        'UPDATE staff_feed_told SET told_at = ? WHERE name = ? AND told_at <= ?',
        [at, marker(channel), cutoff],
      );
      return result.changes === 1;
    },

    async close() {
      if (!adapterPromise) return;
      const adapter = await adapterPromise.catch(() => null);
      adapterPromise = null;
      await adapter?.close();
    },
  };
}

/** The marker name of `channel`, for the first check that writes it. */
export function staffFeedMarker(channel: string): string {
  return marker(channel);
}
