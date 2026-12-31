/**
 * What Chat reads from the server beside a run on screen: the example run's
 * record, and the hour's free messages.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { bootAnswer, earlyFetch } from '../../earlyAnswers';
import { within } from '../../within';
import type { ChatSourceEvent } from './chatRun';

/** Where the example run's record and the hour's free messages are read. */
export const EXAMPLE_RUN_ADDRESS = '/chat-example-run.json';
export const CHAT_COUNT_ADDRESS = '/rate-limit';

/** The example run's record, as the build ships it at /chat-example-run.json. */
export interface ChatExampleRecord {
  /** The saved session the record was cut from: where the server holds it, the run opens on Watch. */
  session?: string;
  scenario: string;
  settlementNoun?: string;
  leaders: Array<{ name: string; archetype?: string }>;
  events: Array<ChatSourceEvent & { leader: string }>;
}

/** Where the example run's record stands. */
export type ChatExampleState =
  | { status: 'idle' | 'loading' | 'failed' }
  | { status: 'ready'; record: ChatExampleRecord };

/**
 * Whether a response is a run record the panel can read: a scenario's
 * name, leaders that each have a name, and events that each have a type,
 * a leader and data. A record that fails is not held, so Try again asks
 * for it once more.
 */
export function isChatExampleRecord(value: unknown): value is ChatExampleRecord {
  const record = value as Partial<ChatExampleRecord> | null;
  const isObject = (entry: unknown): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null && !Array.isArray(entry);
  return isObject(record)
    && typeof record.scenario === 'string'
    && Array.isArray(record.leaders) && record.leaders.length > 0
    && record.leaders.every(leader => isObject(leader) && typeof leader.name === 'string' && leader.name !== '')
    && Array.isArray(record.events) && record.events.length > 0
    && record.events.every(event => isObject(event) && typeof event.type === 'string' && typeof event.leader === 'string' && isObject(event.data));
}

// The record does not change while the page is open, so a panel mounted
// again for another run reads the one already fetched.
let heldRecord: ChatExampleRecord | null = null;

/** Whether the page holds the example run's record already. */
export const exampleRunHeld = (): boolean => heldRecord !== null;

/**
 * Asks for the example run's record and gives `land` what came of it, ready
 * or failed. A record may take long on a slow line, so the read has no limit:
 * the panel counts the wait. What it returns lets go of the request, and
 * nothing of it lands after that.
 */
export function askExampleRun(land: (next: ChatExampleState) => void): () => void {
  const request = new AbortController();
  earlyFetch(EXAMPLE_RUN_ADDRESS, { signal: request.signal })
    .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then((record: unknown): ChatExampleState => {
      if (!isChatExampleRecord(record)) throw new Error('not a run record');
      heldRecord = record;
      return { status: 'ready', record };
    })
    .catch((): ChatExampleState => ({ status: 'failed' }))
    .then(next => { if (!request.signal.aborted) land(next); });
  return () => request.abort();
}

/**
 * The example run's record, fetched once it is wanted: when Chat is the
 * open tab and shows no run of the visitor's. The home page never asks for
 * it.
 *
 * @param wanted Whether Chat needs the example run now.
 */
export function useChatExampleRun(wanted: boolean): { state: ChatExampleState; retry: () => void } {
  const [state, setState] = useState<ChatExampleState>(() => (heldRecord ? { status: 'ready', record: heldRecord } : { status: 'idle' }));
  // One request at a time, by the way to let go of it: the state it sets must not start a second one.
  const letGo = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!wanted || state.status !== 'idle' || letGo.current) return;
    setState({ status: 'loading' });
    letGo.current = askExampleRun(next => {
      letGo.current = null;
      setState(next);
    });
  }, [wanted, state.status]);

  /** Try again: a request still out is let go of, and the next render asks for the record once more. */
  const retry = useCallback(() => {
    letGo.current?.();
    letGo.current = null;
    setState({ status: 'idle' });
  }, []);
  return { state, retry };
}

/** The hour's free messages of this visitor's address, as the server counts them. */
export interface ChatAllowance {
  limit: number;
  remaining: number;
  resetAt: number;
  /** Whose hour is spent, on a refusal: this address's, or the whole demo's. Absent while messages are left. */
  scope?: 'address' | 'demo';
}

/** Reads an allowance out of a `/rate-limit` or `/chat` answer; null where it holds none. */
export function readAllowance(source: unknown): ChatAllowance | null {
  const figures = source as Partial<ChatAllowance> | null | undefined;
  if (typeof figures?.limit !== 'number' || typeof figures.remaining !== 'number' || typeof figures.resetAt !== 'number') return null;
  return {
    limit: figures.limit,
    remaining: figures.remaining,
    resetAt: figures.resetAt,
    ...(figures.scope === 'address' || figures.scope === 'demo' ? { scope: figures.scope } : {}),
  };
}

/**
 * The figures to hold when new ones arrive. Answers to different people
 * can arrive in any order, each with the figures of the moment the server
 * counted it, so the latest to arrive is not always the newest: figures of
 * an earlier hour never replace a later hour's, and within one hour the
 * count left never rises.
 *
 * @param held The figures held, or null before any.
 * @param arrived The figures an answer or a read brought.
 */
export function newerAllowance(held: ChatAllowance | null, arrived: ChatAllowance): ChatAllowance {
  if (!held || arrived.resetAt > held.resetAt) return arrived;
  if (arrived.resetAt < held.resetAt) return held;
  return arrived.remaining <= held.remaining ? arrived : held;
}

/**
 * The figures to hold when the server refuses a message. A refusal is the
 * server's word as it stands, so its figures are held as they are, also
 * where they show more left than was held. One of an hour already past,
 * arriving late, says nothing of the hour now held.
 *
 * @param held The figures held, or null before any.
 * @param refused The figures the refusal brought.
 */
export function refusedAllowance(held: ChatAllowance | null, refused: ChatAllowance): ChatAllowance {
  return held && refused.resetAt < held.resetAt ? held : refused;
}

/** How long after a failed read of the hour's figures the next one is made: 5 s, then twice as long each time, to a minute. */
function retryAfter(failures: number): number {
  return Math.min(60_000, 5_000 * 2 ** Math.min(failures, 4));
}

/** The free messages as this page knew them last: the panel made anew for another run shows them while it reads them again. */
let lastKnown: ChatAllowance | null = null;

/**
 * The hour's free messages, read from `GET /rate-limit` when Chat opens and
 * before any question, in a read that spends no message. Null until the
 * figures arrive, and where the server sets no limit: the screen then shows
 * no line, never a guessed number. Each answer brings the figures again.
 * A page that opens on Chat starts from the count the server wrote into it,
 * where it wrote one, and reads none until that hour ends.
 *
 * @param wanted Whether Chat is the open tab.
 * @returns The figures, and `asked`: true while the first read of them is out and no answer has brought them, so the screen keeps their line's place.
 */
export function useChatAllowance(wanted: boolean): {
  allowance: ChatAllowance | null;
  asked: boolean;
  setAllowance: (next: ChatAllowance, refusal?: boolean) => void;
} {
  const [page] = useState(() => (wanted && lastKnown === null ? bootAnswer('/rate-limit') as { chat?: unknown } | null | undefined : undefined));
  // An answer with no figures is one too: this server sets no limit, and there is no line to wait for.
  const [allowance, hold] = useState<ChatAllowance | null>(() => (page ? readAllowance(page.chat) : lastKnown));
  const [asked, setAsked] = useState(!page);
  useEffect(() => { if (allowance) lastKnown = allowance; }, [allowance]);
  /** The hour the last read that arrived was for: null before any, so the first open reads. */
  const readFor = useRef<number | null>(page ? 0 : null);
  const [hour, setHour] = useState(0);
  /** Reads that failed in a row: each one puts the next further off. */
  const [failures, setFailures] = useState(0);
  /** Whether the figures held are those of a panel before this one: the visitor may have another address by now. */
  const inherited = useRef(!page && allowance !== null);
  // One rule for every figure that arrives, from a read or with an answer; the first takes the place of inherited ones.
  const setAllowance = useCallback((next: ChatAllowance, refusal = false) => {
    const first = inherited.current;
    inherited.current = false;
    hold(held => (first ? next : refusal ? refusedAllowance(held, next) : newerAllowance(held, next)));
  }, []);

  useEffect(() => {
    if (!wanted || readFor.current === hour) return undefined;
    let left = false;
    let retry: number | undefined;
    within(async signal => {
      const response = await earlyFetch(CHAT_COUNT_ADDRESS, { signal });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json() as { chat?: unknown } | null;
    })
      .then(answer => {
        if (left) return;
        setAsked(false);
        const read = readAllowance(answer?.chat);
        // A read made because an hour ended, answered with that same hour's figures: this
        // browser's clock runs ahead of the server's. It is made again shortly, like a failed
        // one, so a spent hour does not stay on screen past its end.
        if (read && hour !== 0 && read.resetAt <= hour) {
          retry = window.setTimeout(() => setFailures(count => count + 1), retryAfter(failures));
          return;
        }
        // The read is done once it has arrived, never before: a failed one is made again.
        readFor.current = hour;
        setFailures(0);
        if (read) setAllowance(read);
      })
      .catch(() => {
        // The line stays as it was, and the read is made again while Chat is open.
        if (left) return;
        setAsked(false);
        retry = window.setTimeout(() => setFailures(count => count + 1), retryAfter(failures));
      });
    return () => {
      left = true;
      if (retry !== undefined) window.clearTimeout(retry);
    };
  }, [wanted, hour, failures, setAllowance]);

  // The count belongs to an hour: once that hour ends the figures are read
  // again, so a page left open never shows the hour before's count.
  const resetAt = allowance?.resetAt;
  useEffect(() => {
    if (!wanted || resetAt === undefined) return;
    const wait = Math.max(0, resetAt - Date.now()) + 1_000;
    const timer = window.setTimeout(() => setHour(resetAt), Math.min(wait, 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [wanted, resetAt]);

  // An answer to a question can bring the figures before the first read does.
  return { allowance, asked: asked && allowance === null, setAllowance };
}

/**
 * Whether this server holds a saved run, asked once for each id: the
 * example run's turns link to Watch only where its saved session can be
 * replayed there. False until the server answers, and for no id. A check
 * that failed (no connection, a server error) is made again the next time
 * the id is asked for; a run the server says it does not hold is not.
 *
 * @param sessionId The saved run's id, or null to ask nothing.
 */
export function useSavedRunHeld(sessionId: string | null): boolean {
  const [held, setHeld] = useState<{ id: string; held: boolean } | null>(null);
  const asked = useRef<string | null>(null);

  useEffect(() => {
    if (!sessionId || asked.current === sessionId) return;
    asked.current = sessionId;
    fetch(`/sessions/${encodeURIComponent(sessionId)}`)
      .then(response => {
        // A server that failed says nothing of the run: it is asked again the next time the id is.
        if (!response.ok && response.status !== 404) asked.current = null;
        setHeld({ id: sessionId, held: response.ok });
      })
      .catch(() => {
        asked.current = null;
        setHeld({ id: sessionId, held: false });
      });
  }, [sessionId]);

  return held !== null && held.id === sessionId && held.held;
}
