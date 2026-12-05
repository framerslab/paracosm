import { createServer, type ServerResponse } from 'node:http';
import { once } from 'node:events';
import type { Page } from '@playwright/test';

type FeedWindow = Window & { feedFrames: Record<string, number> };

/** Observe frames received by the browser's native EventSource. */
export async function observeFeed(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = (window as FeedWindow).feedFrames = {};
    window.EventSource = class extends EventSource {
      constructor(url: string | URL, options?: EventSourceInit) {
        super(url, options);
        for (const type of ['active_scenario', 'replay_done', 'sim', 'error']) {
          this.addEventListener(type, () => { seen[type] = (seen[type] ?? 0) + 1; });
        }
      }
    };
  });
}

export function frameCount(page: Page, type: string): Promise<number> {
  return page.evaluate(name => (window as FeedWindow).feedFrames?.[name] ?? 0, type);
}

/** Send frames over HTTP without ending the response that delivered them. */
export async function openHeldFeed(page: Page, initial: string[], failFirst = false) {
  let stream: ServerResponse | undefined;
  let requests = 0;
  const server = createServer((_req, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*');
    if (++requests === 1 && failFirst) {
      response.writeHead(503).end();
      return;
    }
    stream = response;
    stream.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    stream.write(initial.join(''));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('The test feed has no port.');
  await observeFeed(page);
  await page.route('**/events', route => route.fulfill({
    status: 307,
    headers: { location: `http://127.0.0.1:${address.port}/feed` },
  }));
  return {
    send(...frames: string[]) {
      if (!stream) throw new Error('The browser has not connected to the test feed.');
      stream.write(frames.join(''));
    },
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
