/**
 * SQL-backed waitlist store. Mirrors `sqlite-run-history.ts`:
 * built on `@framers/sql-storage-adapter`. Given only `dbPath`, the
 * store opens better-sqlite3, or sql.js when the native module cannot
 * load; `STORAGE_ADAPTER` and `DATABASE_URL` have no effect, because
 * `createDatabase({ file })` fixes that order in Node. Another backend,
 * such as Postgres, takes `databaseOptions` (for example
 * `{ type: 'postgres', url }`). Email lookups are case-insensitive (we
 * lowercase on write).
 *
 * A signup starts unconfirmed. `insertOrGetExisting` returns a
 * confirmation token for it, drawn like the unsubscribe tokens in
 * `mail-suppression.ts` (32 random bytes in base64url, only its SHA-256
 * kept); `confirmByToken` sets `confirmed_at` when the owner of the
 * address uses it. The broadcast (`scripts/send-waitlist-broadcast.ts`)
 * mails confirmed signups only.
 *
 * @module paracosm/cli/server/waitlist-store
 */
import { createDatabase, type StorageAdapter, type DatabaseOptions } from '@framers/sql-storage-adapter';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Allowed values for the `user_type` column. The form's <select>
 * defaults to `hobbyist`; the route layer enforces this set via Zod
 * so anything stored in the column is one of these literals.
 */
export const WAITLIST_USER_TYPES = [
  'vc',
  'investor',
  'developer',
  'enterprise',
  'professional',
  'researcher',
  'hobbyist',
  'other',
] as const;

export type WaitlistUserType = typeof WAITLIST_USER_TYPES[number];

export interface WaitlistEntry {
  id: number;
  email: string;
  name: string | null;
  useCase: string | null;
  source: string | null;
  userType: WaitlistUserType;
  ip: string | null;
  createdAt: string;
  confirmedAt: string | null;
}

export interface InsertWaitlistInput {
  email: string;
  name?: string | null;
  useCase?: string | null;
  source?: string | null;
  userType?: WaitlistUserType;
  ip?: string | null;
}

export interface InsertWaitlistResult {
  id: number;
  position: number;
  alreadyExisted: boolean;
  /**
   * The token that confirms this signup, for a confirmation link: drawn
   * afresh for a new or still unconfirmed signup (an earlier token stops
   * working), `null` once the signup is confirmed. Only its hash is stored.
   */
  confirmToken: string | null;
}

export interface WaitlistStore {
  insertOrGetExisting(input: InsertWaitlistInput): Promise<InsertWaitlistResult>;
  count(): Promise<number>;
  findByEmail(email: string): Promise<WaitlistEntry | null>;
  listAll(): Promise<WaitlistEntry[]>;
  /**
   * Confirms the signup the token was drawn for: sets `confirmed_at` and
   * retires the token. `false` for an unknown, used or replaced token.
   */
  confirmByToken(token: string): Promise<boolean>;
}

export interface CreateWaitlistStoreOptions {
  /** SQLite file path, opened unless `databaseOptions` is given. */
  dbPath?: string;
  /** Direct override for `createDatabase`. Tests pass `{ file: ':memory:' }`. */
  databaseOptions?: DatabaseOptions;
}

interface WaitlistRow {
  id: number;
  email: string;
  name: string | null;
  use_case: string | null;
  source: string | null;
  user_type: string | null;
  ip: string | null;
  created_at: string;
  confirmed_at: string | null;
  confirm_token_hash: string | null;
}

/** The stored form of a confirmation token: its SHA-256 in hex. */
function confirmTokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function isSqliteAdapter(adapter: StorageAdapter): boolean {
  return adapter.kind === 'better-sqlite3' || adapter.kind === 'sqljs';
}

/**
 * Idempotent column-add migration. SQLite raises "duplicate column name"
 * when the column already exists; we swallow that and propagate any other
 * error. SQLite-only — Postgres tenants get the new columns inline in the
 * CREATE TABLE.
 */
async function ensureWaitlistColumns(adapter: StorageAdapter): Promise<void> {
  if (!isSqliteAdapter(adapter)) return;
  const newCols: ReadonlyArray<readonly [string, string]> = [
    // Free-form classification of what the visitor identifies as. Default
    // 'hobbyist' so existing rows from before this migration pick up a
    // sensible value without triggering NOT NULL violations.
    ['user_type', "TEXT NOT NULL DEFAULT 'hobbyist'"],
    // The SHA-256 of the signup's open confirmation token; NULL once it is
    // used. Rows from before this column have none and stay unconfirmed.
    ['confirm_token_hash', 'TEXT'],
  ];
  for (const [name, type] of newCols) {
    try {
      await adapter.exec(`ALTER TABLE waitlist ADD COLUMN ${name} ${type};`);
    } catch (err) {
      const msg = String((err as Error).message ?? err);
      if (!msg.includes('duplicate column name')) throw err;
    }
  }
}

async function bootstrap(adapter: StorageAdapter): Promise<void> {
  await adapter.exec(`
    CREATE TABLE IF NOT EXISTS waitlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      name TEXT,
      use_case TEXT,
      source TEXT,
      user_type TEXT NOT NULL DEFAULT 'hobbyist',
      ip TEXT,
      created_at TEXT NOT NULL,
      confirmed_at TEXT,
      confirm_token_hash TEXT
    );
  `);
  await adapter.exec(`CREATE INDEX IF NOT EXISTS waitlist_created_idx ON waitlist(created_at);`);
  await ensureWaitlistColumns(adapter);
  await adapter.exec(`CREATE INDEX IF NOT EXISTS waitlist_confirm_token_idx ON waitlist(confirm_token_hash);`);
}

function rowToEntry(row: WaitlistRow): WaitlistEntry {
  const userType = (row.user_type && (WAITLIST_USER_TYPES as readonly string[]).includes(row.user_type)
    ? (row.user_type as WaitlistUserType)
    : 'hobbyist');
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    useCase: row.use_case,
    source: row.source,
    userType,
    ip: row.ip,
    createdAt: row.created_at,
    confirmedAt: row.confirmed_at,
  };
}

export function createWaitlistStore(options: CreateWaitlistStoreOptions): WaitlistStore {
  const { dbPath, databaseOptions } = options;
  if (dbPath && dbPath !== ':memory:' && !databaseOptions?.type) {
    try { mkdirSync(dirname(dbPath), { recursive: true }); } catch { /* exists */ }
  }

  let adapterPromise: Promise<StorageAdapter> | null = null;
  function getAdapter(): Promise<StorageAdapter> {
    if (!adapterPromise) {
      adapterPromise = (async () => {
        const adapter = await createDatabase(
          databaseOptions ?? { file: dbPath ?? ':memory:' },
        );
        await bootstrap(adapter);
        return adapter;
      })();
    }
    return adapterPromise;
  }

  return {
    async insertOrGetExisting(input) {
      const adapter = await getAdapter();
      const normalized = input.email.trim().toLowerCase();
      const existing = await adapter.get<WaitlistRow>(
        `SELECT * FROM waitlist WHERE email = ? LIMIT 1`,
        [normalized],
      );
      if (existing) {
        const positionRow = await adapter.get<{ n: number }>(
          `SELECT COUNT(*) AS n FROM waitlist WHERE id <= ?`,
          [existing.id],
        );
        let confirmToken: string | null = null;
        if (!existing.confirmed_at) {
          confirmToken = randomBytes(32).toString('base64url');
          await adapter.run(
            `UPDATE waitlist SET confirm_token_hash = ? WHERE id = ?`,
            [confirmTokenHash(confirmToken), existing.id],
          );
        }
        return {
          id: existing.id,
          position: positionRow?.n ?? 0,
          alreadyExisted: true,
          confirmToken,
        };
      }
      const createdAt = new Date().toISOString();
      const confirmToken = randomBytes(32).toString('base64url');
      await adapter.run(
        `INSERT INTO waitlist (email, name, use_case, source, user_type, ip, created_at, confirm_token_hash)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          normalized,
          input.name ?? null,
          input.useCase ?? null,
          input.source ?? null,
          input.userType ?? 'hobbyist',
          input.ip ?? null,
          createdAt,
          confirmTokenHash(confirmToken),
        ],
      );
      const inserted = await adapter.get<WaitlistRow>(
        `SELECT * FROM waitlist WHERE email = ? LIMIT 1`,
        [normalized],
      );
      if (!inserted) throw new Error('Waitlist insert returned no row');
      const positionRow = await adapter.get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM waitlist WHERE id <= ?`,
        [inserted.id],
      );
      return {
        id: inserted.id,
        position: positionRow?.n ?? 1,
        alreadyExisted: false,
        confirmToken,
      };
    },

    async count() {
      const adapter = await getAdapter();
      const row = await adapter.get<{ n: number }>(`SELECT COUNT(*) AS n FROM waitlist`);
      return row?.n ?? 0;
    },

    async findByEmail(email) {
      const adapter = await getAdapter();
      const row = await adapter.get<WaitlistRow>(
        `SELECT * FROM waitlist WHERE email = ? LIMIT 1`,
        [email.trim().toLowerCase()],
      );
      return row ? rowToEntry(row) : null;
    },

    async listAll() {
      const adapter = await getAdapter();
      const rows = await adapter.all<WaitlistRow>(
        `SELECT * FROM waitlist ORDER BY id ASC`,
      );
      return rows.map(rowToEntry);
    },

    async confirmByToken(token) {
      if (!token) return false;
      const adapter = await getAdapter();
      const row = await adapter.get<{ id: number }>(
        `SELECT id FROM waitlist WHERE confirm_token_hash = ? AND confirmed_at IS NULL LIMIT 1`,
        [confirmTokenHash(token)],
      );
      if (!row) return false;
      await adapter.run(
        `UPDATE waitlist SET confirmed_at = ?, confirm_token_hash = NULL WHERE id = ? AND confirmed_at IS NULL`,
        [new Date().toISOString(), row.id],
      );
      return true;
    },
  };
}
