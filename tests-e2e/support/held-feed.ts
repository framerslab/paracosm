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

/** The element the server writes what it knows of the visitor into, as src/dashboard/src/earlyAnswers.ts reads it. */
const BOOT_ANSWERS = /<script[^>]*\bid="boot-answers"[^>]*>([\s\S]*?)<\/script>/;

/**
 * Has the dashboard's page say whether the server holds a run for this
 * visitor, as the server writes it there. A test that stands in for the feed
 * answers for that feed: the server behind it holds no run of its own.
 */
export async function pageSaysRun(page: Page, holdsRun: () => boolean): Promise<void> {
  await page.route(url => url.pathname === '/sim', async route => {
    if (route.request().resourceType() !== 'document') {
      await route.fallback();
      return;
    }
    const response = await route.fetch();
    const html = await response.text();
    const written = BOOT_ANSWERS.exec(html);
    const answers = JSON.stringify({ ...(written?.[1].trim() ? JSON.parse(written[1]) as object : {}), run: holdsRun() }).replaceAll('<', '\\u003c');
    const element = `<script type="application/json" id="boot-answers">${answers}</script>`;
    await route.fulfill({ response, body: written ? html.replace(written[0], () => element) : html.replace(/<body[^>]*>/, body => body + element) });
  });
}

/** Answers a stream's address from a server of the test's own, which sends frames without ending the response that carries them. */
async function heldStream(page: Page, address: string, initial: string[]) {
  let stream: ServerResponse | undefined;
  /** The frames a browser that connects is handed first, as the server's buffer replays them. */
  let replayed = initial;
  const server = createServer((_req, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*');
    stream = response;
    stream.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' });
    stream.write(replayed.join(''));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const at = server.address();
  if (!at || typeof at === 'string') throw new Error('The test feed has no port.');
  await observeFeed(page);
  await page.route(address, route => route.fulfill({
    status: 307,
    headers: { location: `http://127.0.0.1:${at.port}/feed` },
  }));
  return {
    send(...frames: string[]) {
      if (!stream) throw new Error('The browser has not connected to the test feed.');
      stream.write(frames.join(''));
    },
    /** Hands a browser that connects from now on these frames first, as a reload is handed the server's buffer. */
    replay(...frames: string[]) {
      replayed = frames;
    },
    /** Whether the frames a browser is handed first open a run. */
    holdsRun: () => replayed.some(frames => /^event: active_scenario$/m.test(frames)),
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** The visitor's live feed, sent over HTTP without ending the response that delivered it. The page says of it what its first frames hold. */
export async function openHeldFeed(page: Page, initial: string[]) {
  const feed = await heldStream(page, '**/events', initial);
  await pageSaysRun(page, feed.holdsRun);
  return feed;
}

/** A saved run's replay, sent as the test sends it: the server's own comes whole, and here a run can be half in. */
export function openHeldReplay(page: Page, initial: string[]) {
  return heldStream(page, '**/sessions/*/replay*', initial);
}
