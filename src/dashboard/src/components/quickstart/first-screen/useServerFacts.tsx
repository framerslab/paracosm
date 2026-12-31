/**
 * What the server answers that the Run tab's first screen reads: the day's
 * free runs (GET /rate-limit), whether this is the hosted demo and its caps
 * (GET /admin-config), and the saved runs (GET /sessions, through
 * useSessions). The server writes the first of these into the page it sends
 * (earlyAnswers.ts), and the page asks for what it did not write. The fork dialog refreshes /admin-config when it opens. The
 * day's count is read again once its reset time has come while none is left, and
 * a read of /admin-config that failed is tried again, at 2 seconds and then
 * at longer gaps up to 15. A press of Start that the server
 * refuses at the day's limit is kept too, so the screen says the limit
 * even when the count it last read said a run was left; while it is kept
 * and the count could not be read, the count is asked for again at the same
 * gaps, so the screen learns the reset time and, once the refused day has
 * reset, that a run is left. Every field of an answer is
 * checked before it is used; a field that is missing or of the wrong kind is
 * left out, so the words that read it are left out rather than drawn blank.
 *
 * @module paracosm/dashboard/quickstart/first-screen/useServerFacts
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { bootAnswer } from '../../../earlyAnswers';
import { savedSessions, useSessions, type SessionsStatus, type StoredSessionMeta } from '../../../hooks/useSessions';
import { within } from '../../../within';
import type { ServerKeys } from '../../settings/runChoices';
import { readListedProviders, type ListedProvider } from '../../settings/providers';

/** Whose limit a refused free run met: this internet address's own, or the demo's ceiling across every address. */
export type LimitScope = 'address' | 'demo';

/** Reads a refusal's `scope`; undefined where it names none this page knows. */
export const readLimitScope = (value: unknown): LimitScope | undefined => (value === 'address' || value === 'demo' ? value : undefined);

/** The day's count of free runs for this internet address. */
export interface RateLimitAnswer {
  allowed: boolean;
  remaining: number;
  limit: number;
  /** When the count resets, in milliseconds since the epoch. */
  resetAt: number;
  /** Whose limit is met, while no run is left. */
  scope?: LimitScope;
  turns?: number;
  provider?: string;
  models?: Record<string, string>;
  compile?: { remaining: number; limit: number; resetAt: number; scope?: LimitScope };
}

/** The host's caps on a run on its keys. */
export interface DemoCaps {
  maxTurns?: number;
  maxActors?: number;
  maxPopulation?: number;
  maxActiveDepartments?: number;
}

/** A saved run as the list names it. */
export type SessionRow = StoredSessionMeta & { pinned?: boolean };

export type RateLimitState = { status: 'loading' | 'ready' | 'unlimited' | 'error'; answer?: RateLimitAnswer };
/**
 * GET /admin-config as the first screen reads it: whether the server is the
 * hosted demo and the host's caps on a run on its keys (`demoCaps`), the
 * bounds on a run's leaders and turns (`run`), the default number of
 * runs a batch starts at once (`batch.maxConcurrency`), and which keys the
 * server's environment holds (`keys`). Settings reads the rest: whether the
 * server takes admin writes, the minutes it keeps a visitor's key after its
 * last use, and the providers it runs on.
 */
export interface AdminConfigState extends ServerKeys {
  status: 'loading' | 'ready' | 'error';
  demoCaps?: DemoCaps;
  run?: { minActors?: number; maxActors?: number; maxTurns?: number };
  batch?: { maxConcurrency: number };
  adminWrite?: boolean;
  visitorKeyIdleMinutes?: number;
  providers?: readonly ListedProvider[];
}

export interface ServerFacts {
  /** `refresh` asks again and answers what the server said, so a press of Start reads the count it acts on. */
  rateLimit: RateLimitState & { refresh(): Promise<RateLimitState> };
  adminConfig: AdminConfigState;
  /**
   * Asks for the server's settings again. The fork dialog waits for the new
   * answer before a fork can be submitted; with `keep`, the answer in hand
   * stands until another comes, as when Settings opens.
   */
  refreshAdminConfig(options?: { keep?: boolean }): void;
  /** `refresh` asks again and settles once the answer is in. */
  sessions: { status: SessionsStatus; rows: SessionRow[]; refresh(): Promise<void> };
  /** True once a press of Start was refused at the day's limit (POST /setup answered 429 with none left). */
  limitMet: boolean;
  /** Whose limit that refusal named. */
  limitMetScope?: LimitScope;
  /**
   * Keeps that the day's limit was met, until a count read after that day's
   * reset says a run is left, or the page leaves. `resetAt` is that day's
   * reset time: the refusal's own, or the count's read before the press.
   * `scope` is whose limit it named.
   */
  markLimitMet(resetAt?: number, scope?: LimitScope): void;
}

/** Whose limit is met: what the count says while it has no run left, else what the kept refusal said. */
export function limitScope(facts: Pick<ServerFacts, 'rateLimit' | 'limitMetScope'>): LimitScope | undefined {
  const count = facts.rateLimit.status === 'ready' ? facts.rateLimit.answer : undefined;
  return count?.remaining === 0 ? count.scope : facts.limitMetScope;
}

/** Whether this internet address has no free run left today: the count says none, or a press was refused at the limit. */
export function noFreeRunLeft(facts: Pick<ServerFacts, 'rateLimit' | 'limitMet'>): boolean {
  return facts.limitMet || (facts.rateLimit.status === 'ready' && facts.rateLimit.answer?.remaining === 0);
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;

/** A positive count that can be represented exactly. */
export const isPositiveCount = (value: unknown): value is number => isWhole(value) && value > 0;

const RUN_ROLES = ['commander', 'departments', 'judge', 'director', 'agentReactions'] as const;

function runModels(value: unknown): Record<string, string> | undefined {
  if (!isObject(value)) return undefined;
  const models: Record<string, string> = {};
  for (const role of RUN_ROLES) {
    const id = typeof value[role] === 'string' ? value[role].trim() : '';
    if (/^[A-Za-z0-9][A-Za-z0-9._:/-]*$/.test(id)) models[role] = id;
  }
  return Object.keys(models).length ? models : undefined;
}

/** GET /rate-limit's answer: unlimited, a whole count, or an error when a field is missing. */
export function parseRateLimit(body: unknown): RateLimitState {
  if (!isObject(body)) return { status: 'error' };
  if (body.unlimited === true) return { status: 'unlimited' };
  const { allowed, remaining, limit, resetAt } = body;
  if (typeof allowed !== 'boolean' || !isWhole(remaining) || !isWhole(limit) || !isWhole(resetAt)) return { status: 'error' };
  const provider = typeof body.provider === 'string' ? body.provider.trim() : '';
  const models = runModels(body.models);
  const scope = readLimitScope(body.scope);
  const compileScope = isObject(body.compile) ? readLimitScope(body.compile.scope) : undefined;
  const compile = isObject(body.compile) && isWhole(body.compile.remaining) && isWhole(body.compile.limit) && isWhole(body.compile.resetAt)
    ? { remaining: body.compile.remaining, limit: body.compile.limit, resetAt: body.compile.resetAt, ...(compileScope ? { scope: compileScope } : {}) }
    : undefined;
  return {
    status: 'ready',
    answer: {
      allowed, remaining, limit, resetAt,
      ...(scope ? { scope } : {}),
      ...(isPositiveCount(body.turns) ? { turns: body.turns } : {}),
      ...(provider ? { provider } : {}),
      ...(models ? { models } : {}),
      ...(compile ? { compile } : {}),
    },
  };
}

/** GET /admin-config's answer: hostedDemo and each key's presence where they are booleans, and each cap that is a whole number above 0. */
export function parseAdminConfig(body: unknown): AdminConfigState {
  if (!isObject(body)) return { status: 'error' };
  const out: AdminConfigState = { status: 'ready' };
  const hostedDemo = body.hostedDemo;
  if (typeof hostedDemo === 'boolean') out.hostedDemo = hostedDemo;
  if (isObject(body.keys)) {
    out.keys = Object.fromEntries(Object.entries(body.keys).filter((entry): entry is [string, boolean] => typeof entry[1] === 'boolean'));
  }
  const demoCaps = body.demoCaps;
  if (isObject(demoCaps)) {
    const caps: DemoCaps = {};
    for (const key of ['maxTurns', 'maxPopulation', 'maxActiveDepartments', 'maxActors'] as const) {
      const value = demoCaps[key];
      if (isPositiveCount(value)) caps[key] = value;
    }
    out.demoCaps = caps;
  }
  if (isObject(body.run)) {
    const { minActors, maxActors, maxTurns } = body.run;
    const run: NonNullable<AdminConfigState['run']> = {};
    if (isPositiveCount(minActors) && isPositiveCount(maxActors) && minActors <= maxActors) {
      run.minActors = minActors;
      run.maxActors = maxActors;
    }
    if (isPositiveCount(maxTurns)) run.maxTurns = maxTurns;
    if (Object.keys(run).length) out.run = run;
  }
  if (isObject(body.batch) && isPositiveCount(body.batch.maxConcurrency)) {
    out.batch = { maxConcurrency: body.batch.maxConcurrency };
  }
  if (typeof body.adminWrite === 'boolean') out.adminWrite = body.adminWrite;
  const idle = body.visitorKeyIdleMinutes;
  if (typeof idle === 'number' && Number.isFinite(idle) && idle > 0) out.visitorKeyIdleMinutes = idle;
  const providers = readListedProviders(body.providers);
  if (providers.length > 0) out.providers = providers;
  return out;
}

const ServerFactsContext = createContext<ServerFacts | null>(null);

/** How long after the reset time the count is read again, so the server's own clock has passed it. */
const RESET_READ_MARGIN_MS = 1_000;
/** The longest wait a browser's timer holds (2^31 - 1 milliseconds). */
const LONGEST_TIMER_MS = 2_147_483_647;
/** A read of /admin-config that failed is tried again after this long, then at twice the gap each time. */
const SETTINGS_RETRY_FIRST_MS = 2_000;
/** The longest gap between two tries of /admin-config. */
const SETTINGS_RETRY_MAX_MS = 15_000;
/**
 * The count is asked for again after this long, then at twice the gap each
 * time: a read of /rate-limit that failed while a refusal is kept, a count
 * with no run left whose reset time has passed by this page's clock, and a
 * read made for a count with no run left that failed.
 */
const COUNT_RETRY_FIRST_MS = 2_000;
/** The longest gap between two of those tries. */
const COUNT_RETRY_MAX_MS = 15_000;

/** One read of GET /rate-limit, checked. It changes nothing on the page. */
async function readRateLimit(): Promise<RateLimitState> {
  try {
    return await within(async signal => {
      const res = await fetch('/rate-limit', { cache: 'no-store', signal });
      return res.ok ? parseRateLimit(await res.json()) : { status: 'error' } as const;
    });
  } catch {
    return { status: 'error' };
  }
}

/** What the server wrote into the page for `path`, checked by `parse`; loading where it wrote nothing that holds. */
function bootState<State extends { status: string }>(path: '/rate-limit' | '/admin-config', parse: (body: unknown) => State): State | { status: 'loading' } {
  const body = bootAnswer(path);
  const read = body === undefined ? undefined : parse(body);
  return read && read.status !== 'error' ? read : { status: 'loading' };
}

/** Asks the server and gives its answers to the first screen. */
export function ServerFactsProvider({ children }: { children: ReactNode }) {
  const [rateLimit, setRateLimit] = useState<RateLimitState>(() => bootState('/rate-limit', parseRateLimit));
  const [adminConfig, setAdminConfig] = useState<AdminConfigState>(() => bootState('/admin-config', parseAdminConfig));
  const [adminConfigRequest, setAdminConfigRequest] = useState(0);
  const refreshAdminConfig = useCallback(({ keep = false }: { keep?: boolean } = {}) => {
    if (!keep) setAdminConfig({ status: 'loading' });
    setAdminConfigRequest(request => request + 1);
  }, []);
  const [limitMet, setLimitMet] = useState(false);
  const [limitMetScope, setLimitMetScope] = useState<LimitScope | undefined>(undefined);
  const sessions = useSessions();
  // The reset time of the day the kept refusal belongs to, when a count was read before it.
  const refusedDay = useRef<number | undefined>(undefined);
  const markLimitMet = useCallback((resetAt?: number, scope?: LimitScope) => {
    refusedDay.current = resetAt;
    setLimitMetScope(scope);
    setLimitMet(true);
  }, []);
  const refreshSessions = useCallback(() => savedSessions.refresh(), []);

  const refreshRateLimit = useCallback(async (): Promise<RateLimitState> => {
    const next = await readRateLimit();
    setRateLimit(next);
    return next;
  }, []);

  // The count the page came with is the one just read: it is not asked for again.
  const countInHand = useRef(rateLimit.status !== 'loading');
  useEffect(() => {
    if (countInHand.current) return;
    void refreshRateLimit();
  }, [refreshRateLimit]);

  // With no free run left, the count is read again once its reset time has
  // come, so a page left open offers Start again without a reload. A reset
  // time that has already passed by this page's clock (an answer that came
  // after the reset, or a clock ahead of the server's, whose read at the
  // reset time the server still answers for the old day) is read again after
  // a short wait, then at twice the gap each time, until the server names a
  // later day or a run is left. The effect runs again with each answer. A
  // read that fails keeps the count the page has and is tried again at the
  // same gaps, so the reads go on. An answer that arrives after another
  // answer has reached the page is left unused, and the effect reads again
  // from the one on the page.
  const noneLeft = limitMet || (rateLimit.status === 'ready' && rateLimit.answer?.remaining === 0);
  const countAnswer = rateLimit.status === 'ready' ? rateLimit.answer : undefined;
  const pastResetWait = useRef(COUNT_RETRY_FIRST_MS);
  useEffect(() => {
    if (!noneLeft) pastResetWait.current = COUNT_RETRY_FIRST_MS;
    if (!noneLeft || countAnswer === undefined) return undefined;
    const until = countAnswer.resetAt - Date.now();
    let wait: number;
    if (until > 0) {
      pastResetWait.current = COUNT_RETRY_FIRST_MS;
      wait = until + RESET_READ_MARGIN_MS;
      if (wait > LONGEST_TIMER_MS) return undefined;
    } else {
      wait = pastResetWait.current;
      pastResetWait.current = Math.min(wait * 2, COUNT_RETRY_MAX_MS);
    }
    let cancelled = false;
    let failedWait = COUNT_RETRY_FIRST_MS;
    let timer: number | undefined;
    const read = () => {
      void readRateLimit().then((next) => {
        if (cancelled) return;
        if (next.status === 'error') {
          timer = window.setTimeout(read, failedWait);
          failedWait = Math.min(failedWait * 2, COUNT_RETRY_MAX_MS);
          return;
        }
        setRateLimit(next);
        // A run is left again: a refusal kept from before the reset no longer holds.
        if (next.status === 'ready' && (next.answer?.remaining ?? 0) > 0) setLimitMet(false);
      });
    };
    timer = window.setTimeout(read, wait);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [noneLeft, countAnswer]);

  // A kept refusal ends with any count for a later day than the refused
  // one that has a run left: the read straight after the refusal, a read
  // asked again below, or the read at the reset time above.
  useEffect(() => {
    if (!limitMet) return;
    const day = refusedDay.current;
    const answer = rateLimit.status === 'ready' ? rateLimit.answer : undefined;
    if (answer && day !== undefined && answer.resetAt > day && answer.remaining > 0) setLimitMet(false);
  }, [limitMet, rateLimit]);

  // A refusal is kept and the count could not be read: no reset time is
  // known, so the read above sets no timer. The count is asked for again
  // until it answers; the effect above reads each answer.
  const countUnread = limitMet && rateLimit.status === 'error';
  useEffect(() => {
    if (!countUnread) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    let wait = COUNT_RETRY_FIRST_MS;
    const read = () => {
      void refreshRateLimit().then((next) => {
        if (next.status !== 'error' || cancelled) return;
        timer = window.setTimeout(read, wait);
        wait = Math.min(wait * 2, COUNT_RETRY_MAX_MS);
      });
    };
    timer = window.setTimeout(read, wait);
    wait = Math.min(wait * 2, COUNT_RETRY_MAX_MS);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [countUnread, refreshRateLimit]);

  // As with the count: the settings the page came with are read again only when they are asked for.
  const configInHand = useRef(adminConfig.status === 'ready');
  useEffect(() => {
    if (configInHand.current && adminConfigRequest === 0) return undefined;
    let cancelled = false;
    let timer: number | undefined;
    let wait = SETTINGS_RETRY_FIRST_MS;
    const read = () => {
      within(async signal => {
        const res = await fetch('/admin-config', { cache: 'no-store', signal });
        return res.ok ? parseAdminConfig(await res.json()) : { status: 'error' } as const;
      })
        .catch(() => ({ status: 'error' } as const))
        .then((state) => {
          if (cancelled) return;
          // An answer kept while it was asked for again stands over a read that failed.
          setAdminConfig(kept => (state.status === 'error' && kept.status === 'ready' ? kept : state));
          if (state.status !== 'error') return;
          // The read failed: the page says so where it matters, and asks again by itself.
          timer = window.setTimeout(read, wait);
          wait = Math.min(wait * 2, SETTINGS_RETRY_MAX_MS);
        });
    };
    read();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [adminConfigRequest]);

  const value = useMemo<ServerFacts>(() => ({
    rateLimit: { ...rateLimit, refresh: refreshRateLimit },
    adminConfig,
    refreshAdminConfig,
    sessions: { status: sessions.status, rows: sessions.sessions as SessionRow[], refresh: refreshSessions },
    limitMet,
    limitMetScope,
    markLimitMet,
  }), [rateLimit, refreshRateLimit, adminConfig, refreshAdminConfig, sessions.status, sessions.sessions, refreshSessions, limitMet, limitMetScope, markLimitMet]);

  return <ServerFactsContext.Provider value={value}>{children}</ServerFactsContext.Provider>;
}

/** The server's answers, inside ServerFactsProvider. */
export function useServerFacts(): ServerFacts {
  const facts = useContext(ServerFactsContext);
  if (!facts) throw new Error('useServerFacts must be used within ServerFactsProvider');
  return facts;
}

/** The server's answers inside ServerFactsProvider, or null where a view renders without it. */
export function useServerFactsIfProvided(): ServerFacts | null {
  return useContext(ServerFactsContext);
}
