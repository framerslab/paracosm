/**
 * The Privacy and Terms pages at /privacy and /terms, written into the frame
 * the About, FAQ and Contact pages share (src/server/site-pages.ts): the
 * one header and foot, the landing page's type scale, width and headings.
 *
 * Each page opens with one h1, a lead and an "Updated" line read from the
 * legal record below, then its clauses in order, each under an h2 with an id
 * a link can name (the consent bar's "How each tool works" opens
 * /privacy#analytics).
 *
 * The terms cover the site and the hosted demo at paracosm.agentos.sh. They
 * state only what Paracosm has: a demo without accounts or payments, capped
 * runs on the host's keys, a visitor's own model key, and code under
 * Apache-2.0. The exact sentences on a visitor's own key and on age are the
 * ones the home page's Terms section carried.
 */

/** A legal page of the site. */
export type LegalPage = 'privacy' | 'terms';

/**
 * The legal record: the day (UTC) each legal page's text last changed. The
 * page's "Updated" line and its sitemap entry's <lastmod>
 * (src/dashboard/public/sitemap.xml) carry this date; when a page's text
 * changes, set its date here and in the sitemap, which
 * tests/cli/server-app-site-pages.test.ts holds to this record.
 */
export const LEGAL_UPDATED: Readonly<Record<LegalPage, string>> = Object.freeze({
  privacy: '2026-12-25',
  terms: '2026-12-24',
});

/** Who runs the site and the hosted demo, as the Terms page names it. */
export const OPERATOR = Object.freeze({
  name: 'Framers Lab, Inc.',
  address: '1301 N Broadway STE 78768, Los Angeles, CA 90012, United States',
});

/** What a legal page is written with. */
export interface LegalPageContext {
  /** How long the server holds a visitor's API key after its last use, in minutes. */
  keyIdleMinutes: number;
}

const REPO = 'https://github.com/framerslab/paracosm';

/** A date of the legal record as the pages print it: "5 December 2026". */
export function legalDateWords(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}

const p = (words: string) => `<p data-text="body">${words}</p>`;
const list = (items: string[]) => `<ul data-text="body">${items.map((item) => `<li>${item}</li>`).join('\n      ')}</ul>`;

/** The page's first band: its one h1, its lead and its "Updated" line. */
function head(page: LegalPage, h1: string, lead: string): string {
  const iso = LEGAL_UPDATED[page];
  return `<section class="lp-sec sp-head" aria-labelledby="sp-title">
  <div class="lp-sec-col">
    <h1 class="sp-title" id="sp-title" data-text="heading">${h1}</h1>
    <p class="lp-sec-lead" data-text="body">${lead}</p>
    <p class="sp-updated" data-text="other">Updated <time datetime="${iso}">${legalDateWords(iso)}</time>.</p>
  </div>
</section>`;
}

/** One clause: its heading, which carries the id a link names, over its text. */
function clause(id: string, heading: string, parts: string[]): string {
  return `<section class="sp-clause" aria-labelledby="${id}">
      <h2 class="lp-h2" id="${id}" data-text="heading">${heading}</h2>
      <div class="sp-text">
      ${parts.join('\n      ')}
      </div>
    </section>`;
}

/** The page's second band: its clauses, one under another. */
function clauses(label: string, parts: string[]): string {
  return `<section class="lp-sec" aria-label="${label}">
  <div class="lp-sec-col sp-legal">
    ${parts.join('\n    ')}
  </div>
</section>`;
}

/** The Privacy page's main content: how the site counts visits, what it keeps and for how long. */
export function privacyMain(ctx: LegalPageContext): string {
  return [
    head('privacy', 'Privacy', 'How this site counts visits, what it keeps and for how long.'),
    clauses('Privacy, in full', [
      clause('analytics', 'Analytics and your choices', [
        p(`This site’s pages, the dashboard at <a href="/sim">/sim</a> and the API docs included, use up to four tools to understand which pages people visit and where they get stuck. The count runs before you answer. A bar at the bottom of the page offers Reject all, Choose and Accept all. Analytics choices, in the footer of every page, opens the same choices again, and this browser keeps your answer for each purpose.`),
        list([
          `<strong>Count visits: Plausible Analytics</strong>, on until you turn it off. It runs on our own server and uses no cookies. Page views and dashboard events reach it through this site's server, which sends the page as one of this site's pages (the landing page, the dashboard or an API docs page, with no query or other address details) and no referrer. It also sends the full User-Agent your browser sends and one IP address, yours. Plausible uses them for a daily visitor identifier, a hash of them and this site's domain under a salt it deletes every 24 hours, and works out your browser, operating system, device type and an approximate location (country, region and city) from them. It stores neither, as its <a href="https://plausible.io/data-policy" target="_blank" rel="noopener">data policy</a> says. To limit repeated counts, this site's server holds your IP address in memory for one minute from your first count (an IPv6 address by its first 64 bits), then deletes it; it never writes it to disk. Reject all or its switch stops it, and this browser sends no more counts.`,
          `<strong>Measure use: Google Analytics 4</strong>, off until you turn it on. Google is our processor. It records the pages you view and their titles, how you arrived and what you do on each page. It also notes your device and browser and a coarse location derived from your IP address. Its cookies, <code>_ga</code> and <code>_ga_*</code>, tell visitors and their visits apart. Google signals and ad personalization are off for this site. Turning it off removes its cookies from this site in your browser.`,
          `<strong>Measure use: PostHog</strong>, off until you turn it on. <a href="https://posthog.com/dpa" target="_blank" rel="noopener">PostHog is our processor</a>. It measures page views, simulation activity and the actions on this site that Google Analytics 4 measures, without setting analytics cookies or recording sessions. Run events include a count, elapsed time and any reported cost in dollars and tokens; a replay of a saved run reports the cost that run recorded. Other events carry the same fixed choices and ranges Google Analytics 4 receives, such as the number of leaders or the turn reached. They carry no prompts, briefs, orders, names, credentials, account identifiers or run ids.`,
          `<strong>Record sessions: Microsoft Clarity</strong>, off until you turn it on. Microsoft and we are each an independent controller of what Clarity collects, under <a href="https://clarity.microsoft.com/terms" target="_blank" rel="noopener">Clarity's terms</a>. It records clicks, scrolling and mouse movement as session replays and heatmaps. It masks the text and images on the page before anything leaves your browser, apart from the page title. Its cookies, <code>_clck</code> and <code>_clsk</code> plus Microsoft's own, recognize a returning browser and connect the pages of one visit. Turning it off removes <code>_clck</code> and <code>_clsk</code> from this site in your browser.`,
        ]),
        p(`Viewing the Run screen, opening a leader’s full prompt, pressing Start, a run opening or failing to start, the first turn of a run started from the home page reaching Watch (with the seconds it took), seeing the daily limit, a saved run playing in place of a run at that limit, and choosing a replay or Settings at that limit each send an event. Plausible counts these actions while count is on. Google Analytics 4 measures them with your permission. Microsoft Clarity marks them by name when you allow recording.`),
        p(`On the home page, pressing Run a what-if, Demo or the replay’s link to the demo, copying the install line, the saved run starting by itself or reaching its verdict, and playing, pausing or stepping it each send an event. Plausible counts these actions while count is on. Google Analytics 4 measures them with your permission. Microsoft Clarity marks them by name when you allow recording. Switching between the light and dark looks sends an event to Plausible and Google Analytics 4 alone.`),
        p(`Opening How it works, switching between the two leaders and choosing a section also send events to Plausible while count is on and to Google Analytics 4 with your permission. The event fields carry only fixed choices and ranges for the number of leaders. The count also sends the User-Agent and IP address described above.`),
        p(`In Chat, the tab showing for the first time, choosing a person, sending a message, an answer arriving, being stopped or failing, and opening on Watch a turn an answer drew on each send an event, to Plausible while count is on and, with your permission to measure use, to Google Analytics 4 and PostHog. These events carry fixed choices alone, such as whether a message was typed or a suggested question: no name, no person's id and no word of a question or an answer. Microsoft Clarity is not sent their names.`),
        p(`The count also covers About, FAQ, Contact, Privacy and Terms under their public paths. A missing page sends one count while count is on. The count gives only whether the missing page was in the API reference or elsewhere on the site. The address you tried stays out of analytics. Google Analytics and PostHog receive the public page address without its query or the referring address. The email unsubscribe page uses no analytics.`),
        p(`If your browser sends a privacy signal, Global Privacy Control or Do Not Track, these pages show no bar and run none of the four tools, the count included. Analytics choices then says so in place of the choices.`),
      ]),
      clause('cookies', 'Cookies this site sets', [
        p(`Strictly necessary, and always on: the dashboard sets two cookies of its own. <code>paracosm_scenario</code> is set when you pick a scenario or start a run in a scenario other than the one you picked. It holds only that scenario's id and lasts 30 days, so the dashboard reopens on your pick. <code>paracosm_visitor</code> holds a random id this server gives your browser the first time you open the dashboard. It lasts 30 days and identifies your browser to this server alone.`),
      ]),
      clause('runs', 'Runs and replays', [
        p(`To run a simulation, we send its prompts to OpenAI or Anthropic, depending on the model used. This includes any orders you write for a leader and, in a Digital Twin run, the subject and the change you describe. A Digital Twin run that finishes is saved for replay, as the next paragraphs describe; one that fails or is stopped is not. Our server also holds a Digital Twin run's events, which can repeat what you typed, until you start another run or clear it, or until nobody has read or watched it for ${ctx.keyIdleMinutes} minutes. Until then anyone who has that run's key can read them.`),
        p(`Our server saves finished runs for replay. A saved run includes the scenario, its leaders, the sequence of turns, decisions and results. It can also hold the brief you started from. A saved Digital Twin run includes the subject and the change you described, with its result. Your visitor cookie lets this browser list your saved runs. Everyone can also see runs our team has pinned.`),
        p(`Anyone with a replay link can watch that run and see what it shows, including any orders you wrote that appear in the replay and, for a Digital Twin run, the subject and the change you described. For your own unpinned run, the original brief is visible only to your browser.`),
        p(`We keep your saved replay until ten newer runs are saved for your browser. The demo has room for 50 unpinned replays in total, so a replay can be removed sooner. Team runs that we pin stay outside these limits.`),
        p(`This browser keeps a separate history of runs on this device. Clearing this site's data in your browser removes that local history. Saved replays on our server follow the limits above.`),
      ]),
      clause('limits', 'Usage limits', [
        p(`To apply its usage limits, the server keeps your IP address with a count of your requests: runs, Digital Twin runs included, compiles, chat messages, run imports and other Quickstart requests such as generating leaders, grounding a scenario or reading a page. It counts full prompt reads separately by IP address in memory for one minute. It counts a compile on your own model key too when that compile uses this site's web search or reads a page through it. Each count ends at the next UTC midnight, or at the next UTC hour for chat. The server deletes ended counts from memory at its hourly cleanup and then updates its saved copy. It also clears ended counts from the saved copy when it starts. It holds your address to limit simultaneous runs on your own model key and open live views, until the run is dropped or the view closes.`),
      ]),
      clause('keys', 'Your API keys', [
        p(`If you add API keys, we use them for the runs and chats you start. This tab keeps them until it closes or you remove them in Settings. Our server holds them in memory while in use and for up to ${ctx.keyIdleMinutes} minutes afterward, then drops them. Each key is sent only to the provider it belongs to.`),
      ]),
      clause('children', 'Children', [
        p(`Paracosm is for a general audience. It is not directed to children under 13, and we do not knowingly collect personal information from them. If you believe a child under 13 has used it, write to <a href="mailto:team@frame.dev">team@frame.dev</a> and we will delete what we hold.`),
      ]),
      clause('email', 'Email', [
        p(`If you gave this site your email address, we use it only to email you about Paracosm. Every email has an Unsubscribe link: one click stops all our email to that address at once, and we send nothing to confirm it. To have the address deleted as well, write to <a href="mailto:team@frame.dev">team@frame.dev</a>.`),
      ]),
      clause('questions', 'Your own install and questions', [
        p(`A copy of Paracosm you install from npm or run from the repository loads none of these tools. Questions about this site's data go to <a href="mailto:team@frame.dev">team@frame.dev</a>.`),
      ]),
    ]),
  ].join('\n');
}

/** The Terms page's main content: the terms for using the site and the hosted demo. */
export function termsMain(ctx: LegalPageContext): string {
  return [
    head('terms', 'Terms', `These terms are an agreement between you and ${OPERATOR.name}, the company behind Frame.dev, which runs this site and the hosted demo of Paracosm at paracosm.agentos.sh. You accept them when you use the site or the demo.`),
    clauses('Terms, in full', [
      clause('site', 'What this site is', [
        p(`Paracosm is open-source software that simulates a what-if as timelines from one shared start. This site describes it, serves its API reference and runs a hosted demo of its dashboard at <a href="/sim">/sim</a>, which you use in a browser without an account.`),
        p(`These terms cover the site and the hosted demo. A copy of Paracosm you install from npm or run from the repository runs on your own machine, under its license and not under these terms.`),
      ]),
      clause('code', 'The code and its license', [
        p(`Paracosm's code is published under the Apache License 2.0, in <a href="${REPO}/blob/master/LICENSE">LICENSE</a>. That license governs the code: copying it, changing it, distributing it and running it yourself. Nothing in these terms limits what the license gives you.`),
      ]),
      clause('demo', 'The hosted demo and its limits', [
        p(`The demo runs on the host's API keys, so you can try Paracosm without a key of your own. A run on the host's keys is capped in turns, population, departments and leaders, and each IP address has a daily run limit. Compiling a scenario, chat and the demo's other requests have limits of their own.`),
        p(`The demo is there for trying Paracosm. We may change its limits, pause it or stop it at any time.`),
      ]),
      clause('keys', 'Your own API keys', [
        p(`You can add your own OpenAI or Anthropic API key in <a href="/sim?tab=settings#key-openai">Settings</a>. A run you start on your own key is not held to the demo's run caps or its daily run limit, and your provider bills you for it under your agreement with them. A Digital Twin run on the host's keys counts toward the daily limit, and one on your own key does not.`),
        p(`If you add your own API key, you confirm it is yours and that your provider's terms let you use it here.`),
        p(`The tab keeps your key until it closes or you remove it in Settings. Our server holds it in memory while in use and for up to ${ctx.keyIdleMinutes} minutes afterward, then drops it, and each key goes only to the provider it belongs to. The <a href="/privacy#keys">Privacy</a> page says so in full.`),
      ]),
      clause('age', 'Who can use it', [
        p(`Under 18? You need a parent's or guardian's permission to use this. Not for children under 13.`),
      ]),
      clause('use', 'Using it fairly', [
        list([
          `Do not use the site or the demo to break the law, or to make or share content that is unlawful.`,
          `Do not try to get around the demo's limits, to overload it, to break it or to reach parts of the service you were not given.`,
          `Do not scrape the site or call the demo in a way that burdens it. The code is open, so heavy use belongs on your own copy.`,
          `On your own key, follow your provider's usage policies.`,
        ]),
      ]),
      clause('output', 'What a model writes', [
        p(`A run's events, reports, choices and chat replies are text generated by AI models from OpenAI or Anthropic. Generated text can be wrong, incomplete or out of date. A simulation shows what could follow from its inputs and does not predict what will happen.`),
        p(`Nothing a run produces is legal, medical, financial or other professional advice. Check what matters before you rely on it.`),
      ]),
      clause('content', 'What you enter', [
        p(`What you type or upload for a run, such as a brief, a URL, a PDF or orders for a leader, stays yours. You allow us to handle it to run your simulation and to save and replay the finished run, as the <a href="/privacy#runs">Privacy</a> page describes. Anyone who has a run's replay link can watch that run.`),
        p(`You confirm that you have the right to use what you enter. Do not enter personal or confidential information: a run's prompts go to a model provider.`),
      ]),
      clause('service', 'Changes to the service', [
        p(`We work to keep the site and the demo available but do not promise that they will be available or free of errors. We may change, limit or remove features, saved replays included.`),
      ]),
      clause('warranty', 'No warranty', [
        p(`The site and the demo are provided as they are and as available, without warranties of any kind, express or implied, to the extent the law allows.`),
      ]),
      clause('liability', 'Liability', [
        p(`To the extent the law allows, ${OPERATOR.name} is not liable for indirect, incidental or consequential losses from your use of the site or the demo, and its total liability to you for them is limited to 100 US dollars. Nothing in these terms limits rights that the law of the place where you live does not allow to be limited.`),
      ]),
      clause('ending', 'Stopping', [
        p(`You can stop using the site and the demo at any time. We may limit or block use that breaks these terms.`),
      ]),
      clause('law', 'Law', [
        p(`These terms are governed by the laws of the State of Delaware, United States, without regard to its rules on conflicts of law. Nothing in them takes away rights you have under the laws of the place where you live.`),
      ]),
      clause('changes', 'Changes to these terms', [
        p(`When these terms change, this page shows the new text and the date under its title changes. A change applies to your use of the site and the demo from that date.`),
      ]),
      clause('contact', 'Contact', [
        p(`${OPERATOR.name}, ${OPERATOR.address}.`),
        p(`With any question about these terms, write to the address on the <a href="/contact">Contact</a> page.`),
      ]),
    ]),
  ].join('\n');
}
