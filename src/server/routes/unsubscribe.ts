/**
 * `/unsubscribe?t=<token>`, the link in the footer and the
 * List-Unsubscribe header of every Paracosm email
 * (`../services/optional-mail.ts`).
 *
 * - GET (and HEAD) only asks. Link scanners and mail previews follow links,
 *   so a GET shows a page with one button and changes nothing.
 * - POST stops all mail to the address the link was sent to, at once. A
 *   mail program's one-click POST (RFC 8058, body
 *   `List-Unsubscribe=One-Click`) and the page's button do the same thing.
 *   There is no origin check, since a webmail posts from its own site, and
 *   the token is all it needs: it can only suppress.
 * - Nothing is ever emailed about an unsubscribe.
 * - An unknown token answers 404 and records nothing. A server that never
 *   sent mail has no mail store and creates none.
 *
 * @module paracosm/cli/server/unsubscribe-route
 */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync } from 'node:fs';
import { unsubscribePageHtml } from '../site-pages.js';
import { openMailStore, UNSUBSCRIBE_TOKEN_PATTERN } from '../stores/mail-suppression.js';

export interface UnsubscribeRouteOptions {
  /** The mail store the broadcast script writes (`mailDbPath(APP_DIR)`). */
  mailDbPath: string;
}

const SUPPORT_EMAIL = 'team@frame.dev';

type PageState = 'ask' | 'already' | 'done' | 'unknown';

/** The whole HTML page for one state. `token` goes into the form only for a token that passed the pattern. */
function page(state: PageState, token: string): string {
  const action = `/unsubscribe?t=${token}`;
  const nothingElse =
    '<p data-text="body">Paracosm sends no account, sign-in or receipt email, so after this no email from Paracosm reaches this address.</p>';
  const deletion = `<p data-text="body">To have the address deleted from our list as well, write to <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>`;
  const bodies: Record<PageState, { title: string; html: string }> = {
    ask: {
      title: 'Unsubscribe from Paracosm email',
      html: `<div class="sp-actions">
<p data-text="body">Press the button and Paracosm sends no more email to the address this link was sent to. It takes effect at once, and we send no email to confirm it.</p>
<form method="post" action="${action}"><button class="sp-action" data-read-exception="primary" type="submit">Unsubscribe</button></form>
</div>
${nothingElse}
${deletion}`,
    },
    already: {
      title: 'This address is unsubscribed',
      html: `<p data-text="body">This address is unsubscribed. Paracosm sends it no more email.</p>
${nothingElse}
${deletion}`,
    },
    done: {
      title: 'You are unsubscribed',
      html: `<p data-text="body">You are unsubscribed. Paracosm sends no more email to this address, starting now, and no email to confirm it.</p>
${nothingElse}
${deletion}`,
    },
    unknown: {
      title: 'This link is not valid',
      html: `<p data-text="body">This unsubscribe link is not valid. If Paracosm email keeps reaching you, write to <a href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> and we will stop it.</p>`,
    },
  };
  const { title, html } = bodies[state];
  return unsubscribePageHtml(title, html);
}

/** Answers with a page: never cached, never indexed, and no Referer carrying the token. */
function send(res: ServerResponse, status: number, state: PageState, token: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex',
    'Referrer-Policy': 'no-referrer',
  });
  res.end(page(state, token));
}

/**
 * Answers `/unsubscribe`. Returns false for any other path, so the caller
 * goes on to its next route.
 */
export async function handleUnsubscribeRoute(
  req: IncomingMessage,
  res: ServerResponse,
  options: UnsubscribeRouteOptions,
): Promise<boolean> {
  let url: URL;
  try {
    url = new URL(req.url ?? '/', 'http://localhost');
  } catch {
    return false;
  }
  if (url.pathname !== '/unsubscribe') return false;

  const method = req.method ?? 'GET';
  if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
    res.writeHead(405, { Allow: 'GET, HEAD, POST', 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Method not allowed');
    return true;
  }
  // The body says nothing the link does not: discard it.
  if (method === 'POST') req.resume();

  const token = url.searchParams.get('t') ?? '';
  // Only a well-formed token is looked up or echoed into the page; and a
  // server with no mail store has sent no link, so it knows no token.
  if (!UNSUBSCRIBE_TOKEN_PATTERN.test(token) || !existsSync(options.mailDbPath)) {
    send(res, 404, 'unknown', '');
    return true;
  }

  const store = openMailStore({ dbPath: options.mailDbPath });
  try {
    if (method === 'POST') {
      const known = await store.unsubscribeByToken(token);
      send(res, known ? 200 : 404, known ? 'done' : 'unknown', token);
      return true;
    }
    const found = await store.findToken(token);
    if (!found) send(res, 404, 'unknown', token);
    else send(res, 200, found.suppressed ? 'already' : 'ask', token);
    return true;
  } catch (err) {
    console.warn('[unsubscribe] mail store failed:', err instanceof Error ? err.message : String(err));
    res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' });
    res.end(`Unsubscribe is not available right now. Try the link again in a minute, or write to ${SUPPORT_EMAIL}.`);
    return true;
  } finally {
    await store.close().catch((err: unknown) => {
      console.warn('[unsubscribe] mail store did not close:', err instanceof Error ? err.message : String(err));
    });
  }
}
