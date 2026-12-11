/**
 * Reads a `/chat` answer that arrives as it is written.
 *
 * A request that carries `stream: true` is answered as server-sent events
 * (src/server/chat-stream.ts): `words` events, each with the next piece of
 * the answer, then one `answer` event with everything a whole answer
 * carries, or one `failed` event where the model failed after the stream
 * opened.
 */

/** What a streamed answer ended on. */
export interface StreamedAnswer {
  /** The `answer` event's data: the same fields a whole answer carries. Null where the stream ended without one. */
  answer: Record<string, unknown> | null;
  /** The `failed` event's data. Null where the stream did not fail. */
  failed: Record<string, unknown> | null;
  /** The words that arrived, in order. */
  words: string;
}

/**
 * Reads a streamed answer to its last event, calling `onWords` with the
 * answer so far each time more of it arrives. Resolves as soon as the
 * `answer` or `failed` event is read; rejects where the read is aborted
 * or the connection drops before that.
 *
 * @param body The response's body.
 * @param onWords Called with all the words that have arrived so far.
 */
export async function readAnswerStream(
  body: ReadableStream<Uint8Array>,
  onWords: (soFar: string) => void,
): Promise<StreamedAnswer> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const result: StreamedAnswer = { answer: null, failed: null, words: '' };
  let buffer = '';

  const take = (frame: string): void => {
    // A frame's fields are its lines, cut at line feeds alone: a reply can
    // hold other characters a pattern would take for the end of a line
    // (U+2028, U+2029), and they belong to the data.
    const fields = frame.split('\n');
    const event = fields.find(field => field.startsWith('event: '))?.slice('event: '.length);
    const line = fields.find(field => field.startsWith('data: '))?.slice('data: '.length);
    if (!event || line === undefined) return;
    let data: unknown;
    try {
      data = JSON.parse(line);
    } catch {
      return;
    }
    if (!data || typeof data !== 'object') return;
    if (event === 'words') {
      const text = (data as { text?: unknown }).text;
      if (typeof text !== 'string' || text === '') return;
      result.words += text;
      onWords(result.words);
    } else if (event === 'answer') {
      result.answer = data as Record<string, unknown>;
    } else if (event === 'failed') {
      result.failed = data as Record<string, unknown>;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let cut = buffer.indexOf('\n\n');
    while (cut >= 0) {
      take(buffer.slice(0, cut));
      buffer = buffer.slice(cut + 2);
      cut = buffer.indexOf('\n\n');
    }
    // The last event is in: the answer is whole, whatever the connection
    // does after it, so a drop after `answer` or `failed` loses nothing.
    if (result.answer || result.failed) {
      reader.cancel().catch(() => undefined);
      return result;
    }
    if (done) break;
  }
  return result;
}
