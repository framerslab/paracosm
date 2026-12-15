/**
 * The one foot of every page: the landing page, the About, FAQ, Contact,
 * Privacy and Terms pages, the API docs, the dashboard, a missing page and
 * the email unsubscribe page all write it from here, so its links are the
 * same list everywhere. This module holds only strings, so the dashboard's
 * build reads it as the server does. Its keys work through mountSiteFoot
 * (assets/site-header.js), which every page runs.
 */
import { AGENTOS_HREF, BLOG_HREF, FOOT_WORDS, GITHUB_HREF } from '../../assets/site-header.js';

/**
 * Frame.dev's accounts, which frame.dev's own footers link, each with the
 * network's mark (Simple Icons, CC0) and the value its press counts as.
 */
const FRAME_SOCIALS: ReadonlyArray<{ network: string; name: string; href: string; mark: string }> = [
  { network: 'x', name: 'Frame.dev on X', href: 'https://x.com/framerslab', mark: 'M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z' },
  { network: 'linkedin', name: 'Frame.dev on LinkedIn', href: 'https://www.linkedin.com/company/framerslab', mark: 'M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z' },
  { network: 'github', name: 'Frame.dev on GitHub', href: 'https://github.com/framerslab', mark: 'M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12' },
  { network: 'discord', name: 'Frame.dev on Discord', href: 'https://wilds.ai/discord', mark: 'M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z' },
];

/**
 * Frame.dev's social keys: one row of the network marks, drawn in the page
 * in the text's colour and hidden from a screen reader, each key named and
 * opening its account in a new tab. A press counts on the landing page as
 * lp_social_open with its network (assets/landing-replay.js).
 */
export const footerSocialsHtml = `<ul class="ft-social" aria-label="Frame.dev on social media">${FRAME_SOCIALS.map(({ network, name, href, mark }) =>
  `<li><a href="${href}" target="_blank" rel="noopener noreferrer" aria-label="${name}" data-lp-social="${network}">` +
  `<svg class="ft-mark" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">` +
  `<path fill="currentColor" d="${mark}"/></svg></a></li>`).join('')}</ul>`;

/** A link of the foot. One that leaves the site opens in a new tab. */
export interface FootLink { readonly label: string; readonly href: string; readonly external: boolean }

/** The foot's links, in order, on one row at every width that scrolls sideways where it is wider than the foot. */
export const FOOT_LINKS: readonly FootLink[] = Object.freeze([
  Object.freeze({ label: 'Demo', href: '/sim', external: false }),
  Object.freeze({ label: 'Docs', href: '/docs', external: false }),
  Object.freeze({ label: 'Digital twin API', href: '/digital-twin', external: false }),
  Object.freeze({ label: 'GitHub', href: GITHUB_HREF, external: true }),
  Object.freeze({ label: 'npm', href: 'https://www.npmjs.com/package/paracosm', external: true }),
  Object.freeze({ label: 'Blog', href: BLOG_HREF, external: false }),
  Object.freeze({ label: 'About', href: '/about', external: false }),
  Object.freeze({ label: 'FAQ', href: '/faq', external: false }),
  Object.freeze({ label: 'Contact', href: '/contact', external: false }),
  Object.freeze({ label: 'Privacy', href: '/privacy', external: false }),
  Object.freeze({ label: 'Terms', href: '/terms', external: false }),
]);

/** The name of the foot's navigation. */
export const FOOT_NAME = 'Footer';
/** The control that opens the consent choices again, the last item of the links. */
export const FOOT_CHOICES = 'Analytics choices';
/** The foot's closing line as plain words. Frame.dev and AgentOS are links in the markup. */
export const FOOT_LINE = 'Paracosm · Apache-2.0 · Frame.dev · Built on AgentOS';

const newTab = ' target="_blank" rel="noopener noreferrer"';

/**
 * What a page's foot holds besides its links:
 * - `choices`: `control` writes the Analytics choices key, hidden until the
 *   consent script shows it (assets/consent/consent.js); `slot` leaves an
 *   empty item the dashboard moves its own control into; `none` writes
 *   neither, for a page that runs no analytics.
 * - `credit`: markup under the closing line, the API docs' generator credit.
 */
export interface FootOptions { choices?: 'control' | 'slot' | 'none'; credit?: string }

/**
 * An arrow key at an end of the foot's row, which moves the row most of its
 * width the way it points. It stands only while the row is wider than the
 * foot (mountSiteFoot), so with scripts off the row scrolls by itself alone.
 */
function stepKey(way: -1 | 1): string {
  return `<button type="button" class="ft-step" data-step="${way}" aria-label="${way < 0 ? FOOT_WORDS.earlier : FOOT_WORDS.later}" hidden>` +
    '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
    `<path d="${way < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}"/></svg></button>`;
}

/**
 * The inside of the foot, two rows:
 * - the links, Analytics choices where the page offers them, then
 *   Frame.dev's four social keys, on one row that scrolls sideways where it
 *   is wider than the foot, with Earlier and Later at its ends while it does;
 * - one line naming Paracosm, its licence, Frame.dev and AgentOS, and at its
 *   right Hide foot, which folds the foot to one line holding Show links (and
 *   Analytics choices where the page offers them). The key shows only where
 *   scripts run (mountSiteFoot), so with scripts off the foot stands open.
 * Its styles are assets/site-header.css ("the foot"), which every page reads.
 */
export function siteFootInnerHtml(options: FootOptions = {}): string {
  const choices = options.choices ?? 'control';
  const links = FOOT_LINKS.map(({ label, href, external }) =>
    `<li><a href="${href}"${external ? newTab : ''}>${label}</a></li>`).join('');
  const last = choices === 'control'
    ? `<li class="ft-choices"><button type="button" data-consent-open hidden>${FOOT_CHOICES}</button></li>`
    : choices === 'slot' ? '<li class="ft-choices" data-foot-choices></li>' : '';
  return `<div class="ft-inner">
    <div class="ft-row" data-row="Foot links">
      ${stepKey(-1)}
      <div class="ft-scroll" data-fade-start data-fade-end>
        <nav class="ft-links" aria-label="${FOOT_NAME}">
          <ul class="ft-list" role="list">${links}${last}</ul>
        </nav>
        ${footerSocialsHtml}
      </div>
      ${stepKey(1)}
    </div>
    <div class="ft-base" data-row="Foot line">
      <p class="ft-copy"><span translate="no">Paracosm</span> · Apache-2.0 · <a href="https://frame.dev"${newTab}>Frame.dev</a> · <span class="ft-keep">Built on <a href="${AGENTOS_HREF}"${newTab}>AgentOS</a></span></p>
      <button type="button" class="ft-fold"><span class="ft-fold-hide">${FOOT_WORDS.hide}</span><span class="ft-fold-show">${FOOT_WORDS.show}</span></button>
    </div>
    ${options.credit ? `<div class="ft-credit">${options.credit}</div>` : ''}
  </div>`;
}

/** The whole foot of a page the server writes. `className` adds a page's own class to it. */
export function siteFootHtml(options: FootOptions & { className?: string } = {}): string {
  return `<footer class="ft${options.className ? ` ${options.className}` : ''}" role="contentinfo">
  ${siteFootInnerHtml(options)}
</footer>`;
}
