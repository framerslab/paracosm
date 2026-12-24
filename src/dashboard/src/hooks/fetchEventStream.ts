/**
 * An event stream read with fetch, for the one stream an EventSource cannot
 * open: a request that carries a header of its own (tab-run.ts). An
 * EventSource takes an address and nothing else, and a run's token goes in no
 * address.
 *
 * It has the part of EventSource the run feed uses: a listener for each event
 * name, `onerror` once the stream fails or ends, and `close()`, after which
 * nothing more is heard. It does not reconnect; the feed opens the next one.
 *
 * @module paracosm/dashboard/hooks/fetchEventStream
 */

/** What the run feed reads a stream through: an EventSource, or a {@link FetchEventStream}. */
export interface EventStream {
  addEventListener(type: string, listener: (event: Event) => void): void;
  onerror: ((event: Event) => void) | null;
  close(): void;
}

/** The event a block of the stream carries, or null for one with no data (a comment, a field alone). This site's server ends its lines with a line feed. */
function eventOf(block: string): MessageEvent | null {
  let type = 'message';
  const data: string[] = [];
  // Cut at line feeds alone: U+2028 and U+2029 can stand in a frame's JSON.
  for (const line of block.split('\n')) {
    const colon = line.indexOf(':');
    const value = line.slice(colon + (line[colon + 1] === ' ' ? 2 : 1));
    if (line.startsWith('event:')) type = value;
    else if (line.startsWith('data:')) data.push(value);
  }
  return data.length > 0 ? new MessageEvent(type, { data: data.join('\n') }) : null;
}

/**
 * A stream of server-sent events read with fetch, so its request can carry a
 * header. It is heard as an EventSource is, by event name, says it is over
 * through `onerror`, once, and does not reconnect.
 */
export class FetchEventStream extends EventTarget implements EventStream {
  onerror: ((event: Event) => void) | null = null;
  private readonly closing = new AbortController();

  /** Opens the stream at `url`, on this site, with these request headers. */
  constructor(url: string, headers: Record<string, string>) {
    super();
    void this.read(url, headers);
  }

  close(): void {
    this.closing.abort();
  }

  private async read(url: string, headers: Record<string, string>): Promise<void> {
    const { signal } = this.closing;
    try {
      const response = await fetch(url, { headers: { Accept: 'text/event-stream', ...headers }, cache: 'no-store', signal });
      if (response.ok && response.body && response.headers.get('content-type')?.startsWith('text/event-stream')) {
        await this.hear(response.body, signal);
      } else {
        // An answer that is no stream (429 over the open streams, a proxy's page) is a failed one.
        await response.body?.cancel();
      }
    } catch { /* The connection failed or was cut: the stream is over, as below. */ }
    if (!signal.aborted) this.onerror?.(new Event('error'));
  }

  /** Sends each event of the stream to its listeners, in order, until it ends or is closed. */
  private async hear(body: ReadableStream<Uint8Array>, signal: AbortSignal): Promise<void> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return;
      // A run's result is one long block over many reads: look for its end in what is new.
      let from = Math.max(0, text.length - 1);
      text += decoder.decode(value, { stream: true });
      for (let end = text.indexOf('\n\n', from); end >= 0; end = text.indexOf('\n\n', from)) {
        const event = eventOf(text.slice(0, end));
        text = text.slice(end + 2);
        from = 0;
        if (event) this.dispatchEvent(event);
        if (signal.aborted) return;
      }
    }
  }
}
