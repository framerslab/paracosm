/**
 * `POST /chat` answering as the answer is written.
 *
 * A request that carries `stream: true` is answered as server-sent events
 * on the request's own response: `words` events, each with the next piece
 * of the answer, then one `answer` event with everything a whole answer
 * carries (the finished reply, the records it drew on, the usage and the
 * hour's allowance), or one `failed` event where the model call failed
 * after the stream opened. A request refused before the model is asked
 * (a bad body, a limit, a run the server does not hold) is answered in
 * JSON with its status, as a request that does not stream is.
 *
 * The line a reply ends on to name its records is the route's to read: it
 * is held back from the words sent, from its first letter. A caller that
 * goes away mid-answer (Stop on the page closes the request) ends the
 * model's stream with it.
 *
 * @module paracosm/server/chat-stream
 */
import type { ServerResponse } from 'node:http';
import { answerLengthSoFar } from './chat-sources.js';

/** The response of a streamed answer: what the route writes the reply to while the model writes it. */
export interface AnswerStream {
  /** Aborts when the caller goes away before the answer has ended. */
  readonly signal: AbortSignal;
  /** Whether the caller has gone away. */
  readonly gone: boolean;
  /** Sends what of the reply so far is answer and has not been sent yet. */
  words(soFar: string): void;
  /** Ends the stream on its last event: the whole answer, or what failed. */
  end(event: 'answer' | 'failed', data: unknown): void;
}

/**
 * Opens a streamed answer on a response: writes the event-stream head and
 * returns what the route sends the reply through.
 *
 * @param res The request's response, with no head written yet.
 * @param headers Headers every answer of the route carries (CORS).
 */
export function openAnswerStream(res: ServerResponse, headers: Record<string, string>): AnswerStream {
  res.writeHead(200, {
    ...headers,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, no-transform',
    Connection: 'keep-alive',
    // A proxy that buffers a response would hold the words until the answer ended.
    'X-Accel-Buffering': 'no',
  });
  const abort = new AbortController();
  // The caller can leave while the person's agent is still being built,
  // before this stream is opened: the response is closed already, and no
  // `close` will be heard for it.
  let gone = res.destroyed || res.closed;
  if (gone) abort.abort();
  res.on('close', () => {
    if (res.writableEnded) return;
    gone = true;
    abort.abort();
  });
  let sent = 0;
  const write = (event: string, data: unknown): void => {
    if (gone || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  return {
    signal: abort.signal,
    get gone() {
      return gone;
    },
    words(soFar) {
      const upTo = answerLengthSoFar(soFar);
      if (upTo <= sent) return;
      write('words', { text: soFar.slice(sent, upTo) });
      sent = upTo;
    },
    end(event, data) {
      write(event, data);
      if (!res.writableEnded) res.end();
    },
  };
}

/** What the route reads of a reply, whole or streamed. */
export interface ChatReply {
  text?: string;
  usage?: Record<string, unknown>;
  model?: unknown;
  modelId?: unknown;
}

/** The part of an agent's session the chat route uses. */
export interface ChatSession {
  send(message: string): Promise<ChatReply>;
  stream?: (message: string, options?: { abortSignal?: AbortSignal }) => {
    fullStream: AsyncIterable<{ type: string; text?: string; error?: unknown }>;
    text: Promise<string>;
    usage: Promise<Record<string, unknown> | undefined>;
    responseModel?: Promise<string | undefined>;
  };
}

/**
 * Asks a session for a reply and sends its words through `stream` as they
 * are written. A session that cannot stream (a test's stub, an older
 * agent) answers whole, and its words go out as one piece.
 *
 * Resolves with the reply as far as it was written when the caller went
 * away; rejects where the model's stream reported an error to a caller
 * who is still there.
 *
 * @param session The person's session.
 * @param message What the session is sent.
 * @param stream The open answer stream.
 */
export async function replyAsWritten(session: ChatSession, message: string, stream: AnswerStream): Promise<ChatReply> {
  // Nobody is left to answer: the model is not asked.
  if (stream.gone) return { text: '' };
  if (typeof session.stream !== 'function') {
    const whole = await session.send(message);
    stream.words(String(whole.text ?? ''));
    return whole;
  }
  const written = session.stream(message, { abortSignal: stream.signal });
  // The aggregates settle whether or not anyone reads them: none may go unhandled.
  const settled = <T>(promise: Promise<T> | undefined): Promise<T | undefined> =>
    promise ? promise.then(value => value, () => undefined) : Promise.resolve(undefined);
  const usage = settled(written.usage);
  const model = settled(written.responseModel);
  const text = settled(written.text);
  let soFar = '';
  try {
    for await (const part of written.fullStream) {
      if (stream.gone) break;
      if (part.type === 'error') throw part.error instanceof Error ? part.error : new Error(String(part.error));
      if (part.type !== 'text' || typeof part.text !== 'string') continue;
      soFar += part.text;
      stream.words(soFar);
    }
  } catch (error) {
    if (!stream.gone) throw error;
  }
  if (stream.gone) return { text: soFar };
  return { text: (await text) || soFar, usage: await usage, model: await model };
}
