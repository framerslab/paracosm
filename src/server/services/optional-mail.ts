/**
 * The one way Paracosm sends an email. Every email Paracosm sends is
 * optional (there are no accounts, so there is no sign-in, receipt or
 * account mail), and each one goes through `sendOptionalEmail`, which:
 *
 * 1. reads the suppression list and sends nothing to an address on it;
 * 2. draws the recipient's own unsubscribe token for this email;
 * 3. renders the email with the visible Unsubscribe link and the sender's
 *    postal address in its footer, and refuses to send without the address;
 * 4. sends it with `List-Unsubscribe: <https://…/unsubscribe?t=…>` and
 *    `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058), passed
 *    on Resend's send call. RFC 8058 asks that the DKIM signature cover
 *    both; a received email's `DKIM-Signature` `h=` list shows whether it does.
 *
 * The link opens `/unsubscribe` on the dashboard server
 * (`../routes/unsubscribe.ts`): a GET asks, a POST suppresses at once, and
 * no email is sent about it.
 *
 * @module paracosm/cli/server/optional-mail
 */
import { sendEmail } from './email.js';
import type { MailFooter, RenderedEmail } from './email-templates.js';
import { openMailStore } from '../stores/mail-suppression.js';

/** The public site the links in an email point to. */
export const DEFAULT_MAIL_LINK_BASE = 'https://paracosm.agentos.sh';

/**
 * The origin of a link base, such as `https://paracosm.agentos.sh`. Throws
 * unless the base is an https origin with no path, query, fragment or
 * credentials: List-Unsubscribe takes an https link, and the server
 * answers `/unsubscribe` at its root only.
 */
export function mailLinkOrigin(linkBase: string): string {
  let url: URL;
  try {
    url = new URL(linkBase);
  } catch {
    throw new Error(`The mail link base must be an https origin; got ${JSON.stringify(linkBase)}.`);
  }
  if (
    url.protocol !== 'https:' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== '' ||
    url.username !== '' ||
    url.password !== ''
  ) {
    throw new Error(`The mail link base must be an https origin; got ${JSON.stringify(linkBase)}.`);
  }
  return url.origin;
}

/** The unsubscribe page for one token, on the given site (an https origin). */
export function unsubscribeUrl(linkBase: string, token: string): string {
  return `${mailLinkOrigin(linkBase)}/unsubscribe?t=${token}`;
}

/** The RFC 8058 one-click headers for an unsubscribe link: https only, no mailto. */
export function listUnsubscribeHeaders(url: string): Record<string, string> {
  return {
    'List-Unsubscribe': `<${url}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/** One email for {@link sendOptionalEmail}: who it goes to, from whom, and how to render it. */
export interface SendOptionalEmailInput {
  /** The mail store (`mailDbPath(APP_DIR)`), shared with the dashboard server. */
  mailDbPath: string;
  from: string;
  to: string;
  replyTo?: string;
  /** The sender's postal address. Required: an empty one throws before anything is sent. */
  postalAddress: string;
  /** The site the unsubscribe link points to, an https origin. Defaults to {@link DEFAULT_MAIL_LINK_BASE}. */
  linkBase?: string;
  /** Renders the email with the footer it is given. */
  render: (footer: MailFooter) => RenderedEmail;
}

/** `sent`, `suppressed` (nothing sent), or `failed` (Resend refused or was unreachable). */
export type SendOptionalEmailResult = 'sent' | 'suppressed' | 'failed';

/**
 * Sends one optional email, the only kind Paracosm sends. Opens the mail
 * store, returns `suppressed` without sending when the address is on the
 * list, otherwise draws a token and renders the email. The store checks
 * suppression again as it starts delivery, then closes after delivery returns.
 *
 * @throws When the postal address is empty or the link base is not an
 *   https origin; nothing is drawn or sent then.
 */
export async function sendOptionalEmail(input: SendOptionalEmailInput): Promise<SendOptionalEmailResult> {
  const postalAddress = input.postalAddress.trim();
  if (!postalAddress) {
    throw new Error('A Paracosm email must carry the sender\'s postal address; none was given, so nothing was sent.');
  }
  // Checked before a token is drawn: a broken link base sends nothing.
  const linkOrigin = mailLinkOrigin(input.linkBase ?? DEFAULT_MAIL_LINK_BASE);

  // A suppressed address gets no email and no new link.
  const store = openMailStore({ dbPath: input.mailDbPath });
  try {
    if (await store.isSuppressed(input.to)) return 'suppressed';
    const token = await store.mintUnsubscribeToken(input.to);
    const url = unsubscribeUrl(linkOrigin, token);
    const rendered = input.render({ unsubscribeUrl: url, postalAddress });
    const message = {
      from: input.from,
      to: input.to,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: input.replyTo,
      headers: listUnsubscribeHeaders(url),
    };
    const ok = await store.sendIfAllowed(message.to, () => sendEmail(message));
    if (ok === null) return 'suppressed';
    return ok ? 'sent' : 'failed';
  } finally {
    await store.close();
  }
}
