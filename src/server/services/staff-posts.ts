/**
 * Tells a staff Discord channel of each example run the hosted demo
 * publishes for the first time: a saved session an admin pinned, or the run
 * the home page plays, which every visitor may open from the Library.
 *
 * - A check runs a minute after the server starts and every five minutes
 *   after. It reads the session store, so a save never waits for it.
 * - The first check ever records the examples already published and sends
 *   nothing: they are not news.
 * - At most one message an hour. Runs published meanwhile go out together
 *   with the next one, ten at most; the rest wait for the message after. A
 *   run is recorded as told before its message goes out, so a restart in
 *   between never tells it twice; the runs of a message Discord refuses are
 *   given back to the record and go out with the next hour's.
 * - A message tags nobody and holds a run's title and its replay link, no
 *   visitor's data. Sending never throws; a failure is logged by its kind
 *   alone, never with the webhook address.
 *
 * `PARACOSM_STAFF_POSTS_WEBHOOK_URL` holds the channel's webhook address;
 * unset, or not a Discord webhook address, the server sends nothing and
 * keeps no record. The record lives in `data/staff-feed.db` under `APP_DIR`.
 *
 * @module paracosm/server/services/staff-posts
 */
import type { SessionMeta, SessionStore } from '../stores/session.js';
import { openStaffFeedStore, staffFeedMarker, type StaffFeedStore } from '../stores/staff-feed.js';
import { SITE_ORIGIN } from '../site-pages.js';

/** The channel's name in the record. */
export const STAFF_POSTS_CHANNEL = 'posts';
/** At most one message in this long. */
export const STAFF_POSTS_WINDOW_MS = 60 * 60_000;
/** The first check after the server starts. */
export const STAFF_POSTS_FIRST_CHECK_MS = 60_000;
/** The checks after it. */
export const STAFF_POSTS_CHECK_MS = 5 * 60_000;

const SEND_TIMEOUT_MS = 5_000;
const MAX_LINES = 10;
/** Discord takes 2,000 characters; this leaves room for the last lines. */
const MAX_LIST_CHARS = 1_700;
const WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;

/** What one check did. */
export type StaffPostsOutcome = 'first-run' | 'none' | 'waiting' | 'sent' | 'refused' | 'failed';

/** The parts a test stands in for: Discord, time, and a look at each check. */
export interface StaffPostsSeams {
  /** Posts to Discord. Defaults to the global fetch. */
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
  /** Milliseconds from start to the first check. Defaults to {@link STAFF_POSTS_FIRST_CHECK_MS}. */
  firstCheckMs?: number;
  /** Milliseconds between later checks. Defaults to {@link STAFF_POSTS_CHECK_MS}. */
  checkEveryMs?: number;
  /** The clock. Defaults to `Date.now`. */
  now?: () => number;
  /** Told what each check did. */
  onCheck?: (outcome: StaffPostsOutcome) => void;
}

/** What {@link startStaffPosts} needs. */
export interface StartStaffPostsOptions extends StaffPostsSeams {
  /** The channel's webhook address, as the setting holds it. */
  webhookUrl: string | undefined;
  /** The saved sessions, whose pinned rows are the examples. */
  sessions: SessionStore;
  /** The record's SQLite file. */
  dbPath: string;
}

/** A running feed. */
export interface StaffPosts {
  /** Stops the checks and releases the record once a check under way ends. */
  stop(): void;
}

/** The address when `raw` is a Discord webhook address, else null. */
export function staffWebhookUrl(raw: string | undefined): string | null {
  const value = (raw ?? '').trim();
  return WEBHOOK.test(value) ? value : null;
}

/** The kind of a failed send, for the log: never the error's own words, which can hold the address. */
function failureKind(err: unknown): string {
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError') return 'timed out';
  if (name === 'AbortError') return 'aborted';
  if (err instanceof TypeError) return 'network error';
  return 'error';
}

/**
 * Posts `content` to the webhook, tagging nobody. True when Discord took it.
 * Never throws; a failure is logged by its kind alone.
 */
export async function sendStaffMessage(
  webhookUrl: string,
  content: string,
  fetchImpl: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<boolean> {
  try {
    const res = await fetchImpl(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (res.ok) return true;
    console.warn(`[staff-feed] Discord refused a staff message: HTTP ${res.status}`);
    return false;
  } catch (err) {
    console.warn(`[staff-feed] A staff message was not sent: ${failureKind(err)}`);
    return false;
  }
}

const toldName = (id: string): string => `example-run:${id}`;

/** A title flattened to one line of at most `limit` characters, safe inside a Discord link. */
function linkTitle(meta: SessionMeta, limit: number): string {
  const flat = (meta.title || meta.scenarioName || 'Untitled run').replace(/\s+/g, ' ').trim();
  const cut = flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
  return cut.replace(/[\\[\]()*_~`|<>]/g, '\\$&');
}

const replayLink = (id: string): string => `${SITE_ORIGIN}/sim?replay=${encodeURIComponent(id)}&tab=sim`;
const host = new URL(SITE_ORIGIN).host;

/**
 * The message for `runs`, oldest first, and the runs it links: ten at most,
 * within Discord's length. The runs it leaves out go with the next message.
 */
export function staffPostsMessage(runs: readonly SessionMeta[]): { text: string; told: SessionMeta[] } {
  if (runs.length === 1) {
    return { text: `**New example run**\n[${linkTitle(runs[0], 200)}](${replayLink(runs[0].id)}) · ${host}`, told: [runs[0]] };
  }
  const told: SessionMeta[] = [];
  const lines: string[] = [];
  for (const run of runs.slice(0, MAX_LINES)) {
    const line = `• [${linkTitle(run, 70)}](${replayLink(run.id)})`;
    if (lines.join('\n').length + line.length > MAX_LIST_CHARS) break;
    lines.push(line);
    told.push(run);
  }
  const left = runs.length - told.length;
  if (left > 0) lines.push(`${left} more in the next message`);
  return { text: [`**${told.length} new example runs** · ${host}`, ...lines].join('\n'), told };
}

/** What a feed carries from one check to the next. */
interface FeedState {
  /** Runs a refused message could not give back to the record, given back before the next check. */
  unforgotten: string[];
}

/** One check: what it found and did. */
async function check(
  sessions: SessionStore,
  told: StaffFeedStore,
  send: (content: string) => Promise<boolean>,
  nowMs: number,
  state: FeedState,
): Promise<StaffPostsOutcome> {
  if (state.unforgotten.length > 0) {
    await told.forget(state.unforgotten);
    state.unforgotten = [];
  }
  // Newest first from the store; told oldest first.
  const examples = (await sessions.listSessions({ owner: null })).filter(meta => meta.pinned).reverse();
  const at = new Date(nowMs).toISOString();
  if ((await told.lastMessageAt(STAFF_POSTS_CHANNEL)) === null) {
    await told.markTold([...examples.map(meta => toldName(meta.id)), staffFeedMarker(STAFF_POSTS_CHANNEL)], at);
    return 'first-run';
  }
  const already = await told.told(examples.map(meta => toldName(meta.id)));
  const fresh = examples.filter(meta => !already.has(toldName(meta.id)));
  if (fresh.length === 0) return 'none';
  if (!(await told.takeTurn(STAFF_POSTS_CHANNEL, at, new Date(nowMs - STAFF_POSTS_WINDOW_MS).toISOString()))) return 'waiting';
  const message = staffPostsMessage(fresh);
  const names = message.told.map(meta => toldName(meta.id));
  await told.markTold(names, at);
  if (await send(message.text)) return 'sent';
  try {
    await told.forget(names);
  } catch (err) {
    state.unforgotten = names;
    throw err;
  }
  return 'refused';
}

/**
 * Starts the checks when `webhookUrl` is a Discord webhook address, and
 * returns null, opening nothing, when it is not.
 */
export function startStaffPosts(options: StartStaffPostsOptions): StaffPosts | null {
  const webhookUrl = staffWebhookUrl(options.webhookUrl);
  if (webhookUrl === null) {
    if ((options.webhookUrl ?? '').trim() !== '') {
      console.warn('[staff-feed] PARACOSM_STAFF_POSTS_WEBHOOK_URL is not a Discord webhook address; no staff messages are sent');
    }
    return null;
  }
  const told = openStaffFeedStore({ dbPath: options.dbPath });
  const now = options.now ?? Date.now;
  const send = (content: string) => sendStaffMessage(webhookUrl, content, options.fetch);
  const state: FeedState = { unforgotten: [] };
  let stopped = false;
  let running: Promise<void> | null = null;

  const tick = (): void => {
    if (stopped || running) return;
    running = check(options.sessions, told, send, now(), state)
      .catch((err: unknown) => {
        console.warn(`[staff-feed] The example-run check failed: ${failureKind(err)}`);
        return 'failed' as const;
      })
      .then((outcome) => { if (!stopped) options.onCheck?.(outcome); })
      .finally(() => { running = null; });
  };

  const first = setTimeout(tick, options.firstCheckMs ?? STAFF_POSTS_FIRST_CHECK_MS);
  const every = setInterval(tick, options.checkEveryMs ?? STAFF_POSTS_CHECK_MS);
  first.unref?.();
  every.unref?.();
  console.log('[staff-feed] New example runs are told to the staff channel');

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      clearTimeout(first);
      clearInterval(every);
      void (running ?? Promise.resolve()).finally(() => told.close().catch(() => {}));
    },
  };
}
