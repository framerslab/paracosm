/**
 * IP-based rate limiter with optional JSON-file persistence.
 *
 * Extracted from server-app.ts so the quota machinery can be unit-tested
 * without spinning up the whole HTTP server and so createMarsServer reads
 * more like a route file. Behavior is unchanged.
 *
 * Four buckets keyed by IP:
 *   - simStore / maxPerDay:        /setup and a hosted Digital Twin run
 *                                  (most expensive action, daily); across
 *                                  every address, simGlobal /
 *                                  maxSimGlobalPerDay
 *   - compileStore / maxCompilePerDay: /compile and a hosted Quickstart
 *                                  compile (~$0.10 per call, daily)
 *   - chatStore / maxChatPerHour:  /chat (hourly, users legitimately
 *                                  burst but scripts/loops flatten the
 *                                  budget if unlimited)
 *   - quickstartStore / maxQuickstartPerDay: the hosted Quickstart's
 *                                  grounding, actor and URL routes (daily)
 *
 * The IP is the connection's address unless the server names the one
 * proxy header it trusts (PARACOSM_CLIENT_IP_HEADER, see
 * readClientIpHeader); an IPv6 address counts as its /64 network
 * (clientAddressKey). Reading a limit adds no entry; only a charge does.
 *
 * When a persistencePath is supplied, state is loaded on construct and
 * flushed on every mutation via a 500ms-debounced atomic write
 * (tmp + rename); a run's charge or refund is written at once. pm2 restarts preserve user quotas. Missing or corrupt
 * files self-heal at next mutation.
 *
 * @module paracosm/cli/rate-limiter
 */

import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { readFileSync, existsSync, writeFileSync, renameSync, realpathSync } from 'node:fs';

/** The proxy headers a server can be told to read the client's address from. */
export type ClientIpHeader = 'cf-connecting-ip' | 'x-real-ip' | 'x-forwarded-for';
const CLIENT_IP_HEADERS: readonly ClientIpHeader[] = ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for'];

/**
 * Reads PARACOSM_CLIENT_IP_HEADER: the one header the proxy in front of the
 * server sets to the client's address. Unset or empty, the limits key on
 * the connection's address and every address header is ignored, since any
 * caller can send one. Set it only when every request reaches the server
 * through that proxy, which overwrites the header: `cf-connecting-ip` behind
 * Cloudflare, `x-real-ip` or `x-forwarded-for` behind a proxy that sets them.
 * Any other value logs a warning and keys on the connection's address.
 */
export function readClientIpHeader(env: NodeJS.ProcessEnv): ClientIpHeader | null {
  const raw = (env.PARACOSM_CLIENT_IP_HEADER ?? '').trim().toLowerCase();
  if (!raw) return null;
  if ((CLIENT_IP_HEADERS as readonly string[]).includes(raw)) return raw as ClientIpHeader;
  console.warn(`  [rate-limit] PARACOSM_CLIENT_IP_HEADER=${JSON.stringify(env.PARACOSM_CLIENT_IP_HEADER)} is not one of ${CLIENT_IP_HEADERS.join(', ')}; keying limits on the connection's address.`);
  return null;
}

/**
 * The eight 16-bit groups of an IPv6 address, or null for a value that is
 * not one. A trailing dotted IPv4 part (`::ffff:198.51.100.7`) is two groups.
 */
function ipv6Groups(address: string): number[] | null {
  let text = address;
  const dotted = /(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text);
  if (dotted) {
    const [a, b, c, d] = dotted.slice(1).map(Number);
    text = `${text.slice(0, dotted.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  if (fill < 0) return null;
  const groups = [...head, ...Array<string>(fill).fill('0'), ...tail].map(group => Number.parseInt(group, 16));
  return groups.length === 8 && groups.every(group => Number.isInteger(group) && group >= 0 && group <= 0xffff) ? groups : null;
}

/**
 * The key a client address is limited under. An IPv4 address is its own
 * key; an IPv4-mapped IPv6 address (`::ffff:198.51.100.7`) is the IPv4
 * address it carries; any other IPv6 address is its /64 network
 * (`2001:db8:1:2::/64`), since a subscriber or a server is handed a whole
 * /64 and can send from every address in it. Any other value is returned
 * as it is.
 */
export function clientAddressKey(address: string): string {
  const bare = address.split('%')[0];
  if (isIP(bare) !== 6) return address;
  const groups = ipv6Groups(bare);
  if (!groups) return address;
  if (groups.slice(0, 5).every(group => group === 0) && groups[5] === 0xffff) {
    return `${groups[6] >> 8}.${groups[6] & 255}.${groups[7] >> 8}.${groups[7] & 255}`;
  }
  return `${groups.slice(0, 4).map(group => group.toString(16)).join(':')}::/64`;
}

interface RateLimitEntry {
  count: number;
  resetAt: number; // epoch ms
}

/**
 * Supported rate-limit windows. Daily resets at next UTC midnight, hourly
 * resets on the hour, so the math is always easy to eyeball in logs.
 */
type WindowKind = 'daily' | 'hourly';

export interface RateLimitDecision {
  allowed: boolean;
  remaining: number;
  resetAt: number;
  limit: number;
  /**
   * Which limit a refusal comes from: the caller's own address (`address`)
   * or the total across every address (`demo`), the day's for a run and the
   * hour's for a chat message. Set by `check`, `consumeChat` and `checkChat`
   * on a refusal.
   */
  scope?: 'address' | 'demo';
}

/**
 * Reads a limit from the server's environment as a whole number of zero or
 * more, written in digits. Unset or empty gives `fallback`. Any other value
 * (abc, -1, 2.5, 10abc, 1e3) also gives `fallback` and logs one warning that
 * names it. parseInt would read those as NaN, a negative number or a
 * truncated one, and a NaN or negative RATE_LIMIT turns the limit off, which
 * on the hosted demo means unlimited use of the host's keys.
 */
export function readLimitFromEnv(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  if (/^\d+$/.test(raw.trim())) return Number(raw.trim());
  console.warn(`  [rate-limit] ${name}=${JSON.stringify(raw)} is not a whole number of zero or more; using ${fallback}.`);
  return fallback;
}

/**
 * A day's total across every address. `scripted` is the part of `count`
 * charged by requests no page of this site sent; left out, it is 0.
 */
interface DayTotal extends RateLimitEntry {
  scripted?: number;
}

/**
 * The most of a day's total that requests no page of this site sent may
 * use: a quarter, and 10 at least. A script on a pool of rotating addresses
 * then leaves the rest of the day to the visitors on the pages.
 */
function scriptedShare(ceiling: number): number {
  return Math.min(ceiling, Math.max(10, Math.floor(ceiling / 4)));
}

/** The total kept, or a new day's when the one kept is over. */
function totalOfToday(total: DayTotal): DayTotal {
  return total.resetAt > Date.now() ? total : { count: 0, resetAt: 0 };
}

/** How many more of the day's `ceiling` this caller may use; no ceiling is Infinity. */
function leftOfTotal(total: DayTotal, ceiling: number, fromPage: boolean): number {
  if (ceiling <= 0) return Number.POSITIVE_INFINITY;
  const { count, scripted = 0 } = totalOfToday(total);
  const left = ceiling - count;
  return Math.max(0, fromPage ? left : Math.min(left, scriptedShare(ceiling) - scripted));
}

export class IpRateLimiter {
  private simStore = new Map<string, RateLimitEntry>();
  private compileStore = new Map<string, RateLimitEntry>();
  private chatStore = new Map<string, RateLimitEntry>();
  private quickstartStore = new Map<string, RateLimitEntry>();
  /** Single-bucket global counter for /chat. Per-IP caps are
   *  trivially evaded by IP rotation (VPNs, proxy pools, residential
   *  proxies), so we additionally cap the hosted-key chat budget
   *  across all IPs. When this budget is exhausted, every non-keyed
   *  request gets 429'd until the hour rolls over. */
  private chatGlobal: RateLimitEntry = { count: 0, resetAt: 0 };
  /** The day's runs charged across every address, under each address's
   *  own count in simStore: rotating addresses does not get past it. */
  private simGlobal: DayTotal = { count: 0, resetAt: 0 };
  /** The day's compiles and Quickstart calls across every address, held the same way. */
  private compileGlobal: DayTotal = { count: 0, resetAt: 0 };
  private quickstartGlobal: DayTotal = { count: 0, resetAt: 0 };
  private maxPerDay: number;
  /** The most runs a day across every address; 0 is no ceiling. */
  private maxSimGlobalPerDay: number;
  private maxCompilePerDay: number;
  /** The most compiles, and Quickstart calls, a day across every address; 0 is no ceiling. */
  private maxCompileGlobalPerDay: number;
  private maxQuickstartGlobalPerDay: number;
  private maxChatPerHour: number;
  private maxChatGlobalPerHour: number;
  private maxQuickstartPerDay: number;
  private cleanupTimer: ReturnType<typeof setInterval>;
  private persistencePath: string | null = null;
  private saveWarningLogged = false;
  private persistTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    maxPerDay: number = 3,
    maxCompilePerDay: number = 5,
    maxChatPerHour: number = 30,
    persistencePath: string | null = null,
    maxChatGlobalPerHour: number = 500,
    maxQuickstartPerDay: number = 20,
    maxSimGlobalPerDay: number = 0,
    maxCompileGlobalPerDay: number = 0,
    maxQuickstartGlobalPerDay: number = 0,
  ) {
    this.maxCompileGlobalPerDay = maxCompileGlobalPerDay;
    this.maxQuickstartGlobalPerDay = maxQuickstartGlobalPerDay;
    this.maxSimGlobalPerDay = maxSimGlobalPerDay;
    this.maxQuickstartPerDay = maxQuickstartPerDay;
    this.maxPerDay = maxPerDay;
    this.maxCompilePerDay = maxCompilePerDay;
    this.maxChatPerHour = maxChatPerHour;
    this.maxChatGlobalPerHour = maxChatGlobalPerHour;
    this.persistencePath = persistencePath;
    if (persistencePath) {
      // A deploy may link this file into a writable state directory. Keep
      // atomic saves beside its target without replacing the root link.
      try { this.persistencePath = realpathSync(persistencePath); } catch { /* first save creates it */ }
    }
    this.cleanupTimer = setInterval(() => this.cleanup(), 60 * 60 * 1000);
    this.load();
  }

  /** Load persisted state from disk. Silently tolerates missing/corrupt files. */
  private load(): void {
    if (!this.persistencePath) return;
    try {
      if (!existsSync(this.persistencePath)) return;
      const raw = readFileSync(this.persistencePath, 'utf-8');
      const data = JSON.parse(raw) as {
        sim?: Record<string, RateLimitEntry>;
        compile?: Record<string, RateLimitEntry>;
        chat?: Record<string, RateLimitEntry>;
        quickstart?: Record<string, RateLimitEntry>;
        simGlobal?: DayTotal | null;
        compileGlobal?: DayTotal | null;
        quickstartGlobal?: DayTotal | null;
      };
      const now = Date.now();
      let skipped = false;
      const hydrate = (store: Map<string, RateLimitEntry>, src: Record<string, RateLimitEntry> | undefined) => {
        if (!src) return;
        for (const [ip, entry] of Object.entries(src)) {
          if (entry?.resetAt && entry.resetAt > now) store.set(ip, entry);
          else skipped = true;
        }
      };
      hydrate(this.simStore, data.sim);
      hydrate(this.compileStore, data.compile);
      hydrate(this.chatStore, data.chat);
      hydrate(this.quickstartStore, data.quickstart);
      const hydrateTotal = (total: DayTotal | null | undefined, store: Map<string, RateLimitEntry>): DayTotal => {
        if (total && Number.isInteger(total.count) && total.count >= 0 && Number.isFinite(total.resetAt)) {
          if (total.resetAt <= now) return { count: 0, resetAt: 0 };
          const { scripted } = total;
          return {
            count: total.count,
            resetAt: total.resetAt,
            ...(Number.isInteger(scripted) && Number(scripted) > 0 ? { scripted } : {}),
          };
        }
        // A file written before the ceiling holds no total: the day's is what its addresses have started.
        const resetAt = this.nextReset('daily');
        const started = [...store.values()].filter(entry => entry.resetAt === resetAt && entry.count > 0);
        return { count: started.reduce((sum, entry) => sum + entry.count, 0), resetAt };
      };
      this.simGlobal = hydrateTotal(data.simGlobal, this.simStore);
      this.compileGlobal = hydrateTotal(data.compileGlobal, this.compileStore);
      this.quickstartGlobal = hydrateTotal(data.quickstartGlobal, this.quickstartStore);
      if (skipped) this.persist();
    } catch {
      // Missing file, permission denied, corrupt JSON — start fresh.
    }
  }

  /** Debounced flush to disk. Writes atomically via tmp+rename. */
  private persist(): void {
    if (!this.persistencePath) return;
    if (this.persistTimer) return;
    this.persistTimer = setTimeout(() => this.save(), 500);
  }

  /**
   * Writes the state now, a pending debounced flush included. A run's charge
   * and its refund use it, and so do a compile's and a Quickstart request's,
   * so a restart right after one keeps the day's count.
   */
  private save(): void {
    if (this.persistTimer) clearTimeout(this.persistTimer);
    this.persistTimer = null;
    if (!this.persistencePath) return;
    try {
      const dump = (s: Map<string, RateLimitEntry>): Record<string, RateLimitEntry> => {
        const out: Record<string, RateLimitEntry> = {};
        for (const [ip, e] of s) out[ip] = e;
        return out;
      };
      const payload = JSON.stringify({
        sim: dump(this.simStore),
        compile: dump(this.compileStore),
        chat: dump(this.chatStore),
        quickstart: dump(this.quickstartStore),
        simGlobal: this.simGlobal,
        compileGlobal: this.compileGlobal,
        quickstartGlobal: this.quickstartGlobal,
      });
      const tmp = `${this.persistencePath}.tmp`;
      writeFileSync(tmp, payload, 'utf-8');
      renameSync(tmp, this.persistencePath);
      this.saveWarningLogged = false;
    } catch (error) {
      if (!this.saveWarningLogged) {
        console.warn(`  [rate-limit] Could not save limits: ${error instanceof Error ? error.message : String(error)}`);
        this.saveWarningLogged = true;
      }
    }
  }

  /** The client's address: the connection's, or, when the server trusts
   *  one proxy header (readClientIpHeader), that header's value; keyed by
   *  clientAddressKey, so the addresses of one IPv6 /64 share a limit.
   *
   *  Behind Cloudflare, `cf-connecting-ip` is set by Cloudflare on every
   *  request to the original client IP and Cloudflare strips any inbound
   *  copy, so it is reliable only for requests that came through
   *  Cloudflare. `x-forwarded-for` is read from its last entry, the one the
   *  trusted proxy appended; the entries before it are the caller's own.
   *  A header value that is not an IPv4 or IPv6 address (node:net isIP) is
   *  ignored, so a caller cannot make a key of any text they like. */
  static getIp(req: IncomingMessage, trustedHeader: ClientIpHeader | null = null): string {
    const socketIp = clientAddressKey(req.socket.remoteAddress || 'unknown');
    if (!trustedHeader) return socketIp;
    const raw = req.headers[trustedHeader];
    const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    if (!value) return socketIp;
    const candidate = trustedHeader === 'x-forwarded-for'
      ? (value.split(',').pop() ?? '').trim()
      : value.trim();
    return isIP(candidate) ? clientAddressKey(candidate) : socketIp;
  }

  private nextReset(kind: WindowKind): number {
    if (kind === 'daily') {
      const tomorrow = new Date();
      tomorrow.setUTCHours(24, 0, 0, 0);
      return tomorrow.getTime();
    }
    const nextHour = new Date();
    nextHour.setUTCMinutes(60, 0, 0);
    return nextHour.getTime();
  }

  private bump(
    store: Map<string, RateLimitEntry>,
    ip: string,
    limit: number,
    kind: WindowKind,
    mutate: boolean,
  ): RateLimitDecision {
    const now = Date.now();
    let entry = store.get(ip);
    let mutated = false;
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: this.nextReset(kind) };
      // A read leaves the store as it was: only a charge keeps an entry.
      if (!mutate) return { allowed: entry.count < limit, remaining: limit, resetAt: entry.resetAt, limit };
      store.set(ip, entry);
      mutated = true;
    }
    const allowed = entry.count < limit;
    if (allowed && mutate) {
      entry.count++;
      mutated = true;
    }
    const remaining = Math.max(0, limit - entry.count);
    if (mutated) this.persist();
    return { allowed, remaining, resetAt: entry.resetAt, limit };
  }

  /**
   * Check the simulation-per-day quota without consuming it: the address's
   * own count, then the day's total across every address. The runs left are
   * never more than that total has left, so a page promises none it would be
   * refused. While the total is spent, the answer is that refusal
   * (`scope: 'demo'`). `fromPage` is false for a request no page of this
   * site sent, which meets its share of the total first (scriptedShare).
   */
  check(ip: string, fromPage = true): RateLimitDecision {
    const ipResult = this.bump(this.simStore, ip, this.maxPerDay, 'daily', false);
    if (!ipResult.allowed) return { ...ipResult, scope: 'address' };
    return this.underTotal(ipResult, this.simGlobal, this.maxSimGlobalPerDay, fromPage);
  }

  /** An address's decision held to what the day's total leaves this caller. */
  private underTotal(ipResult: RateLimitDecision, total: DayTotal, ceiling: number, fromPage: boolean): RateLimitDecision {
    if (ceiling <= 0) return ipResult;
    const left = leftOfTotal(total, ceiling, fromPage);
    if (left <= 0) {
      const limit = fromPage ? ceiling : scriptedShare(ceiling);
      return { allowed: false, remaining: 0, resetAt: this.nextReset('daily'), limit, scope: 'demo' };
    }
    return { ...ipResult, remaining: Math.min(ipResult.remaining, left) };
  }

  /** The day's total with one more charged to it. */
  private charged(total: DayTotal, fromPage: boolean): DayTotal {
    const { count, resetAt, scripted = 0 } = totalOfToday(total);
    const scriptedNow = scripted + (fromPage ? 0 : 1);
    return {
      count: count + 1,
      resetAt: resetAt || this.nextReset('daily'),
      ...(scriptedNow > 0 ? { scripted: scriptedNow } : {}),
    };
  }

  /**
   * Record a simulation start, on the address's count and the day's total.
   * Call it in the same step as the `check` that admitted the run, with no
   * await between them: then of two starts at the last slot one gets it.
   */
  record(ip: string, fromPage = true): void {
    this.bump(this.simStore, ip, Number.POSITIVE_INFINITY, 'daily', true);
    this.simGlobal = this.charged(this.simGlobal, fromPage);
    this.save();
  }

  /** Gives back a simulation charged by `record` for a run that did not start, to both counts. */
  unrecord(ip: string, fromPage = true): void {
    const entry = this.simStore.get(ip);
    if (entry && entry.count > 0) {
      entry.count--;
      // A run charged the day before gives nothing back to the new day's total.
      if (entry.resetAt === this.simGlobal.resetAt && this.simGlobal.count > 0) {
        const scripted = (this.simGlobal.scripted ?? 0) - (fromPage ? 0 : 1);
        this.simGlobal = { count: this.simGlobal.count - 1, resetAt: this.simGlobal.resetAt, ...(scripted > 0 ? { scripted } : {}) };
      }
      this.save();
    }
  }

  /** Read the daily compile allowance without consuming it: the address's, held to the day's total. */
  checkCompile(ip: string, fromPage = true): RateLimitDecision {
    const ipResult = this.bump(this.compileStore, ip, this.maxCompilePerDay, 'daily', false);
    if (!ipResult.allowed) return ipResult;
    return this.underTotal(ipResult, this.compileGlobal, this.maxCompileGlobalPerDay, fromPage);
  }

  /**
   * Check AND consume a slot for /compile (daily bucket, ~$0.10/call). A
   * refusal charges neither count. With `hostPaid` false the caller's own
   * key pays for the model and only the web reading is the host's: it draws
   * on the Quickstart requests' total, so a request with any text for a key
   * cannot use up the free compiles.
   */
  consumeCompile(ip: string, fromPage = true, hostPaid = true): RateLimitDecision {
    const ipResult = this.bump(this.compileStore, ip, this.maxCompilePerDay, 'daily', false);
    if (!ipResult.allowed) return ipResult;
    const open = hostPaid
      ? this.underTotal(ipResult, this.compileGlobal, this.maxCompileGlobalPerDay, fromPage)
      : this.underTotal(ipResult, this.quickstartGlobal, this.maxQuickstartGlobalPerDay, fromPage);
    if (!open.allowed) return open;
    this.bump(this.compileStore, ip, this.maxCompilePerDay, 'daily', true);
    if (hostPaid) this.compileGlobal = this.charged(this.compileGlobal, fromPage);
    else this.quickstartGlobal = this.charged(this.quickstartGlobal, fromPage);
    this.save();
    return { ...open, remaining: open.remaining - 1 };
  }

  /** Check AND consume a slot for the hosted Quickstart's grounding, actor
   *  and URL routes (daily bucket of their own). A refusal charges neither count. */
  consumeQuickstart(ip: string, fromPage = true): RateLimitDecision {
    const ipResult = this.bump(this.quickstartStore, ip, this.maxQuickstartPerDay, 'daily', false);
    const open = ipResult.allowed
      ? this.underTotal(ipResult, this.quickstartGlobal, this.maxQuickstartGlobalPerDay, fromPage)
      : ipResult;
    if (!open.allowed) return open;
    this.bump(this.quickstartStore, ip, this.maxQuickstartPerDay, 'daily', true);
    this.quickstartGlobal = this.charged(this.quickstartGlobal, fromPage);
    this.save();
    return { ...open, remaining: open.remaining - 1 };
  }

  /** Check AND consume a slot for /chat (hourly bucket).
   *  Returns the FIRST tripwire to fail: either the per-IP bucket
   *  exhausted by this caller, or the global hourly cap exhausted
   *  by aggregate traffic across all IPs. The global cap only
   *  decrements when the per-IP slot was actually granted, so a
   *  blocked-by-IP attempt doesn't burn the shared budget. */
  consumeChat(ip: string): RateLimitDecision {
    const ipResult = this.bump(this.chatStore, ip, this.maxChatPerHour, 'hourly', true);
    if (!ipResult.allowed) return { ...ipResult, scope: 'address' };
    // Per-IP slot granted; now charge the global bucket.
    const now = Date.now();
    if (this.chatGlobal.resetAt <= now) {
      this.chatGlobal = { count: 0, resetAt: this.nextReset('hourly') };
    }
    if (this.chatGlobal.count >= this.maxChatGlobalPerHour) {
      // Global cap hit. Refund the per-IP slot we just took so the
      // caller can retry next hour without losing their per-IP budget
      // to a shared-quota miss.
      const ipEntry = this.chatStore.get(ip);
      if (ipEntry && ipEntry.count > 0) ipEntry.count--;
      return {
        allowed: false,
        remaining: 0,
        resetAt: this.chatGlobal.resetAt,
        limit: this.maxChatGlobalPerHour,
        scope: 'demo',
      };
    }
    this.chatGlobal.count++;
    return ipResult;
  }

  /**
   * Read the hour's chat allowance of one address without spending a
   * message: the figures `consumeChat` would answer with, so a page can say
   * them before the first question. While the hour's total across every
   * address is spent, the answer is that refusal (`scope: 'demo'`).
   */
  checkChat(ip: string): RateLimitDecision {
    const ipResult = this.bump(this.chatStore, ip, this.maxChatPerHour, 'hourly', false);
    if (!ipResult.allowed) return { ...ipResult, scope: 'address' };
    if (this.chatGlobal.resetAt > Date.now() && this.chatGlobal.count >= this.maxChatGlobalPerHour) {
      return {
        allowed: false,
        remaining: 0,
        resetAt: this.chatGlobal.resetAt,
        limit: this.maxChatGlobalPerHour,
        scope: 'demo',
      };
    }
    return ipResult;
  }

  /** Get stats for monitoring endpoints. */
  stats(): {
    totalIps: number;
    sim: Array<{ ip: string; count: number; resetAt: string }>;
    compile: Array<{ ip: string; count: number; resetAt: string }>;
    chat: Array<{ ip: string; count: number; resetAt: string }>;
  } {
    const dump = (s: Map<string, RateLimitEntry>) =>
      [...s.entries()].map(([ip, e]) => ({ ip, count: e.count, resetAt: new Date(e.resetAt).toISOString() }));
    return {
      totalIps: this.simStore.size + this.compileStore.size + this.chatStore.size,
      sim: dump(this.simStore),
      compile: dump(this.compileStore),
      chat: dump(this.chatStore),
    };
  }

  private cleanup(): void {
    const now = Date.now();
    let mutated = false;
    for (const store of [this.simStore, this.compileStore, this.chatStore, this.quickstartStore]) {
      for (const [ip, entry] of store) {
        if (now >= entry.resetAt) {
          store.delete(ip);
          mutated = true;
        }
      }
    }
    if (mutated) this.persist();
  }

  destroy(): void {
    clearInterval(this.cleanupTimer);
    if (this.persistTimer) clearTimeout(this.persistTimer);
  }
}
