/**
 * The hosted demo's consent bar and the analytics it gates.
 *
 * The pages talk to a real server of their own in hosted_demo mode, the mode
 * paracosm.agentos.sh runs in (tests-e2e/support/consent-server.ts), with
 * made-up Google Analytics and Clarity ids. Every vendor host, and the
 * shared Plausible instance, is answered by the test itself, so no case
 * reaches one. The count events the server forwards land in the support
 * server's sink, which the tests read.
 *
 * What it proves, on the landing page, the dashboard and the API docs:
 * - before any answer, the bar offers Reject all, Choose and Accept all,
 *   no request goes to Google, Microsoft, PostHog or Plausible itself, and
 *   the page sends one count event to the product's own endpoint, which
 *   forwards it as the page's public address;
 * - no page asks Google's font service for anything, before or after an
 *   answer: the fonts come from the site itself;
 * - the three keys stay on one row from 320 to 768 px wide, in that order,
 *   drawn alike, with text of 14 px or more and keys 44 px tall;
 * - Reject all ends the count; Accept all loads Google Analytics and
 *   Clarity; Choose turns on one purpose alone;
 * - the dashboard reads each purpose's answer from window.paracosmConsent,
 *   which enables the count before an answer and denies every purpose after Reject all, and which other
 *   code on the page cannot replace;
 * - a privacy signal (the Sec-GPC header, the DNT header alone, or
 *   navigator.globalPrivacyControl) shows no bar and loads nothing optional,
 *   and the footer's control then explains the signal instead of the bar;
 * - an earlier Reject all or count switch off holds while the bar asks
 *   again for a stored answer that is missing or out of date;
 * - a stored answer of another version, or given to other words, counts as
 *   none, and the words' hash covers every word the bar shows;
 * - Choose moves focus into the choices, Tab follows the order on screen,
 *   and Escape goes back to Choose; at 320 by 180 px the whole bar fits the
 *   screen, scrolls as one panel, and focus never lands off screen;
 * - the footer's Analytics choices control reopens the choices, also when
 *   the dashboard's own script does not load, with a focus ring of 3:1 or
 *   more in both looks, and turning a purpose off there clears that
 *   vendor's cookies;
 * - when the browser refuses to store an answer, the answer just given is
 *   the one that runs, and the bar says it could not be saved;
 * - turning recordings off stops Clarity on the page with no further
 *   upload, its own last one included, and a Clarity tag that arrives after
 *   a withdrawal, even one the browser refused to store, never records;
 * - answers given in one tab reach another open tab of the same browser
 *   without reloading it, and a withdrawal there stops a Clarity that would
 *   restart itself.
 *
 * It also writes pictures of the bar at 390 and 1440 px in both looks into
 * test-results/consent-bar-captures, which CI uploads.
 */
import { test, expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page, type Request, type Route } from '@playwright/test';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openTab, waitForRunConnection } from '../support/frame.js';
import { marsScenario } from '../../src/engine/scenarios/index.js';
import { SimulationKernel } from '../../src/engine/core/kernel.js';

test.skip(!!process.env.PARACOSM_E2E_BASE_URL, 'The hosted-demo server with analytics runs locally, on a port of its own.');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const BASE = 'http://127.0.0.1:3464';
const SINK = 'http://127.0.0.1:3465';
/** The ids tests-e2e/support/consent-server.ts gives the server. */
const GA_ID = 'G-E2E0TEST00';
const CLARITY_ID = 'e2econsent';
const CAPTURES = path.resolve(ROOT, 'test-results/consent-bar-captures');

/** The hosts a page may reach only after its purpose's yes, and Plausible's, which a page never reaches itself. */
const VENDOR_HOST = /(^|\.)(googletagmanager\.com|google-analytics\.com|clarity\.ms|posthog\.com|plausible\.io|analytics\.manic\.agency)$/;
/** Google's font service, which no page asks. */
const FONT_HOST = /^fonts\.(googleapis|gstatic)\.com$/;
/** Every host the test answers itself: the vendors and the shared Plausible instance. */
const ANSWERED_HOST = /^https:\/\/([a-z0-9-]+\.)*(googletagmanager\.com|google-analytics\.com|google\.com|clarity\.ms|bing\.com|posthog\.com|analytics\.manic\.agency)(:\d+)?\//;

// /docs answers a redirect to the module index, the page the API docs open on.
const DOCS_BUILT = existsSync(path.resolve(ROOT, 'docs/api/modules.html'));
const PAGES = ['/', '/sim', ...(DOCS_BUILT ? ['/docs/modules.html'] : [])];
const PHONE_WIDTHS = [320, 360, 390, 430, 480, 768];
/** Long enough for a script a page should not load to have asked for its host. */
const SETTLE_MS = 1500;

interface Watch {
  vendor: string[];
  counts: Request[];
  fonts: string[];
}

/** The visitors this worker has opened. */
let visitors = 0;

/**
 * A context whose browser identifies itself uniquely, so the sink's events
 * can be told apart by test, and which has an internet address of its own:
 * the server forwards so many count events a minute from one address, and
 * the tests together send more than that.
 */
async function open(browser: Browser, name: string, options: BrowserContextOptions = {}): Promise<{ context: BrowserContext; page: Page; watch: Watch; agent: string }> {
  const agent = `paracosm-consent-e2e/${name.replace(/[^a-z0-9]+/gi, '-')}-${Math.random().toString(36).slice(2, 10)}`;
  const address = `198.18.${1 + test.info().workerIndex % 250}.${1 + visitors++ % 250}`;
  const context = await browser.newContext({
    baseURL: BASE, userAgent: agent, ...options,
    extraHTTPHeaders: { 'x-real-ip': address, ...options.extraHTTPHeaders },
  });
  await context.route(ANSWERED_HOST, route => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  const page = await context.newPage();
  const watch: Watch = { vendor: [], counts: [], fonts: [] };
  page.on('request', request => {
    const url = new URL(request.url());
    if (VENDOR_HOST.test(url.hostname)) watch.vendor.push(request.url());
    if (FONT_HOST.test(url.hostname)) watch.fonts.push(request.url());
    if (request.method() === 'POST' && url.origin === BASE && url.pathname === '/api/event') watch.counts.push(request);
  });
  return { context, page, watch, agent };
}

function bar(page: Page) {
  return page.getByRole('region', { name: 'Analytics choices' });
}

function keys(page: Page) {
  const region = bar(page);
  return [
    region.getByRole('button', { name: 'Reject all', exact: true }),
    region.getByRole('button', { name: 'Choose', exact: true }),
    region.getByRole('button', { name: 'Accept all', exact: true }),
  ];
}

async function stored(page: Page): Promise<{ purposes: Record<string, boolean>; words: string; version: number } | null> {
  await page.waitForLoadState('load');
  const raw = await page.evaluate(() => localStorage.getItem('analytics_consent_purposes'));
  return raw === null ? null : JSON.parse(raw) as { purposes: Record<string, boolean>; words: string; version: number };
}

/** Whether a loaded font face of the family is on the page. */
function loadedFace(page: Page, family: string): Promise<boolean> {
  return page.evaluate(async name => {
    await document.fonts.ready;
    return Array.from(document.fonts).some(face => face.family.replace(/["']/g, '') === name && face.status === 'loaded');
  }, family);
}

/**
 * Clarity's tag as it behaves: it runs what was queued before it loaded,
 * starts recording either way, sends what it records every 150 ms, and,
 * like clarity-js's consentv2 when analytics storage is denied, stops and
 * starts again 300 ms later without cookies. Only its stop call ends it,
 * and, as clarity-js's stop does, it sends one last upload by beacon then.
 */
const CLARITY_TAG = `(function () {
  var queued = (window.clarity && window.clarity.q) || [];
  var timer = null, restart = null;
  function begin() {
    if (timer) return;
    timer = setInterval(function () { fetch('https://www.clarity.ms/collect', { method: 'POST', body: 'events' }).catch(function () {}); }, 150);
  }
  function end() { clearInterval(timer); timer = null; }
  var api = {
    start: begin,
    stop: function () {
      clearTimeout(restart);
      if (timer) navigator.sendBeacon('https://www.clarity.ms/collect', 'last');
      end();
    },
    consentv2: function (state) {
      if (state && state.analytics_Storage === 'denied' && timer) { end(); restart = setTimeout(begin, 300); }
    },
    consent: function (value) { if (value === false) api.consentv2({ analytics_Storage: 'denied' }); },
  };
  window.clarity = function (method) {
    var call = api[method];
    if (call) return call.apply(null, Array.prototype.slice.call(arguments, 1));
  };
  window.clarity.v = 'test';
  while (queued.length) window.clarity.apply(null, queued.shift());
  begin();
})();`;

/** Answers Clarity's tag with CLARITY_TAG in this context; registered after open()'s route, so it wins. */
async function withClarityTag(context: BrowserContext): Promise<void> {
  await context.route(/^https:\/\/www\.clarity\.ms\/tag\//, route => route.fulfill({ status: 200, contentType: 'text/javascript', body: CLARITY_TAG }));
}

/** Answers Clarity's tag with CLARITY_TAG only when the returned function is called. */
async function withLateClarityTag(context: BrowserContext): Promise<() => void> {
  let release: () => void = () => {};
  const released = new Promise<void>(resolveRelease => { release = resolveRelease; });
  await context.route(/^https:\/\/www\.clarity\.ms\/tag\//, async route => {
    await released;
    await route.fulfill({ status: 200, contentType: 'text/javascript', body: CLARITY_TAG });
  });
  return release;
}

/** The uploads Clarity's tag sent, of every request seen so far. */
function uploads(watch: Watch): string[] {
  return watch.vendor.filter(url => url.startsWith('https://www.clarity.ms/collect'));
}

/** The project key tests-e2e/support/consent-server.ts gives the server. */
const POSTHOG_KEY = 'phc_fixture000000000000000000000000000000000000000';

/**
 * PostHog's browser SDK as a capture runs in posthog-js 1.457
 * (packages/browser/src/posthog-core.ts, capture and _runBeforeSend): the
 * event's properties take the project key as `token`, the page's
 * before_send runs, an event whose before_send removed `token` is dropped
 * (ingest refuses an event without its project key), and the rest goes out
 * as one POST to the project's host at /e/.
 */
const POSTHOG_SDK = `(function () {
  var init = window.posthog._i[0];
  var token = init[0], options = init[1];
  options.loaded({
    capture: function (name, properties) {
      var event = { event: name, properties: Object.assign({}, properties, { token: token, distinct_id: 'fixture-visitor', $current_url: location.href }) };
      if (typeof options.before_send === 'function') event = options.before_send(event);
      if (!event || !event.properties || event.properties.token == null) return;
      fetch(options.api_host + '/e/', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(event) }).catch(function () {});
    },
  });
})();`;

/**
 * Answers PostHog's SDK with POSTHOG_SDK in this context and returns the
 * events the context's pages send to PostHog's ingest host, as they leave.
 * open()'s route answers the host itself, so nothing reaches PostHog.
 */
async function withPostHogSdk(context: BrowserContext): Promise<Array<{ event: string; properties: Record<string, unknown> }>> {
  await context.route('https://us-assets.i.posthog.com/static/array.js', route => route.fulfill({ contentType: 'text/javascript', body: POSTHOG_SDK }));
  const sent: Array<{ event: string; properties: Record<string, unknown> }> = [];
  context.on('request', request => {
    const url = new URL(request.url());
    if (request.method() === 'POST' && url.hostname === 'us.i.posthog.com' && url.pathname === '/e/') sent.push(request.postDataJSON());
  });
  return sent;
}

/** The contrast of two CSS colours, each as rgb() or rgba() with full alpha. */
function contrast(first: string, second: string): number {
  const luminance = (color: string) => {
    const [r, g, b] = (color.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number).map(channel => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** Waits until a page has stopped Google Analytics and then sends nothing to any vendor for 1.5 s. */
async function goesQuiet(page: Page, watch: Watch, label: string): Promise<void> {
  // The tag is turned off, or the page was reloaded and loaded none.
  await expect.poll(() => page.evaluate(id => {
    const flags = window as unknown as Record<string, unknown>;
    return flags[`ga-disable-${id}`] === true || !('dataLayer' in window);
  }, GA_ID), { timeout: 10_000 }).toBe(true);
  // Past the restart a cookieless Clarity would make.
  await page.waitForTimeout(1000);
  const seen = watch.vendor.length;
  await page.waitForTimeout(SETTLE_MS);
  expect(watch.vendor.slice(seen), label).toEqual([]);
}

const pageviews = (watch: Watch) => watch.counts.filter(request => request.postDataJSON().n === 'pageview');

async function forwarded(agent: string): Promise<Array<{ body: {
  name?: string; url?: string; domain?: string; referrer?: string; props?: Record<string, string>;
}; forwardedFor?: string }>> {
  const response = await fetch(`${SINK}/received`);
  const all = await response.json() as Array<{ body: { name?: string; url?: string; domain?: string }; userAgent: string | null }>;
  return all.filter(event => event.userAgent === agent);
}

const optionalControls = [
  ['count', /Plausible/], ['measure', /Google Analytics/], ['record', /Microsoft Clarity/],
] as const;

async function choosePurposes(page: Page, purposes: readonly string[]) {
  for (const [purpose, label] of optionalControls) {
    const toggle = bar(page).getByRole('switch', { name: label });
    const enabled = await toggle.getAttribute('aria-checked') === 'true';
    if (enabled !== purposes.includes(purpose)) await toggle.click();
  }
  await bar(page).getByRole('button', { name: 'Save choices', exact: true }).click();
  await expect(bar(page)).toBeHidden();
}

async function observeVendorCalls(context: BrowserContext) {
  await context.addInitScript(() => {
    const state = window as unknown as {
      gtag: (...args: unknown[]) => void;
      clarity: (...args: unknown[]) => void;
      recordedEvents: { measure: unknown[][]; record: unknown[][] };
    };
    state.recordedEvents = { measure: [], record: [] };
    const observe = (purpose: 'measure' | 'record') => (...args: unknown[]) => {
      if (args[0] === 'event' && args[1] !== 'page_view') state.recordedEvents[purpose].push(args);
    };
    state.gtag = observe('measure');
    state.clarity = observe('record');
  });
}

async function vendorCalls(page: Page) {
  return page.evaluate(() => (window as unknown as {
    recordedEvents: { measure: unknown[][]; record: unknown[][] };
  }).recordedEvents);
}

async function useRunControls(page: Page) {
  await openTab(page, 'sim');
  await openTab(page, 'quickstart');
  await page.getByTestId('leaders').getByRole('tab').nth(1).click();
}

const runVisit = { state: 'ready', entry: 'from_tab' };
const pairChange = { to: '2' };
const gaContext = {
  page_location: BASE + '/sim',
  page_title: 'Simulate one scenario side by side under different leaders | Paracosm',
  page_referrer: '',
};

function namedPosts(watch: Watch, from: number) {
  return watch.counts.slice(from).map(request => request.postDataJSON()).filter(payload => payload.n !== 'pageview');
}

for (const purposes of [['measure'], ['record'], ['count'], ['count', 'measure', 'record']] as const) {
  test(`Run controls send to exactly the chosen destinations (${purposes.join(', ')})`, async ({ browser }) => {
    const { context, page, watch, agent } = await open(browser, purposes.join('-'), {
      viewport: { width: 390, height: 844 },
    });
    try {
      await observeVendorCalls(context);
      await page.goto('/sim?name=private-marker#private-marker', { referer: 'https://example.test/private-marker' });
      await expect.poll(() => namedPosts(watch, 0)).toEqual([
        { n: 'qs_view', u: '/sim', p: { state: 'ready', entry: 'direct' } },
      ]);
      expect(await vendorCalls(page)).toEqual({ measure: [], record: [] });
      if (purposes.length === 3) {
        await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
        await expect(bar(page)).toBeHidden();
      } else {
        await bar(page).getByRole('button', { name: 'Choose', exact: true }).click();
        await choosePurposes(page, purposes);
      }

      const before = watch.counts.length;
      await useRunControls(page);
      const frames = [
        ['tab_change', { to: 'sim' }], ['tab_change', { to: 'quickstart' }],
        ['qs_view', runVisit], ['qs_pair_switch', pairChange],
      ] as const;
      const chosen: readonly string[] = purposes;
      const measured = frames.map(([n, p]) => ['event', n, { ...p, ...gaContext }]);
      expect(await vendorCalls(page)).toEqual({
        measure: chosen.includes('measure') ? measured : [],
        record: chosen.includes('record') ? [['event', 'qs_view']] : [],
      });
      await expect.poll(() => namedPosts(watch, before)).toEqual(chosen.includes('count')
        ? frames.map(([n, p]) => ({ n, u: '/sim', p }))
        : []);
      const sinkNames = async () => (await forwarded(agent)).map(row => row.body.name).filter(name => name !== 'pageview').sort();
      await expect.poll(sinkNames).toEqual(chosen.includes('count')
        ? ['qs_view', ...frames.map(([name]) => name)].sort()
        : ['qs_view']);

      if (purposes.length === 3) {
        await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
        await choosePurposes(page, ['measure', 'record']);
        const withdrawnAt = watch.counts.length;
        await page.getByTestId('leaders').getByRole('tab').nth(1).press('ArrowLeft');
        expect(watch.counts.slice(withdrawnAt)).toEqual([]);
        expect(await vendorCalls(page)).toEqual({
          measure: [...measured, ['event', 'qs_pair_switch', { to: '1', ...gaContext }]],
          record: [['event', 'qs_view']],
        });

        const other = await context.newPage();
        await other.goto('/');
        await other.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
        await bar(other).getByRole('button', { name: 'Reject all', exact: true }).click();
        await expect.poll(() => page.evaluate(() => (window as unknown as {
          paracosmConsent: { allows: (purpose: string) => boolean };
        }).paracosmConsent.allows('measure'))).toBe(false);
        const calls = await vendorCalls(page);
        await useRunControls(page);
        expect(await vendorCalls(page)).toEqual(calls);
        expect(watch.counts.slice(withdrawnAt)).toEqual([]);
        await page.goto('/sim');
        await useRunControls(page);
        expect(await vendorCalls(page)).toEqual({ measure: [], record: [] });
        expect(watch.counts.slice(withdrawnAt)).toEqual([]);
      }
    } finally {
      await context.close();
    }
  });
}

for (const signal of ['Sec-GPC', 'DNT', 'navigator', 'storage refusal'] as const) {
  test(`Run actions respect ${signal} even when vendor functions exist`, async ({ browser }) => {
    const { context, page, watch } = await open(browser, signal, {
      viewport: { width: 390, height: 844 },
      extraHTTPHeaders: signal === 'Sec-GPC' || signal === 'DNT' ? { [signal]: '1' } : {},
    });
    try {
      await observeVendorCalls(context);
      if (signal === 'navigator') {
        await context.addInitScript(() => {
          Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true });
        });
      }
      await page.goto('/sim');
      if (signal === 'storage refusal') {
        await page.evaluate(() => {
          Storage.prototype.setItem = function () { throw new DOMException('Storage full.', 'QuotaExceededError'); };
        });
        await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
        await expect(bar(page).getByText('could not be saved on this device')).toBeVisible();
      }
      const before = watch.counts.length;
      if (signal !== 'storage refusal') expect(before).toBe(0);
      // Avoid the still-visible storage notice intercepting the pair switch.
      await page.getByRole('navigation', { name: 'Sections' }).scrollIntoViewIfNeeded();
      await useRunControls(page);
      expect(watch.counts.slice(before)).toEqual([]);
      expect(await vendorCalls(page)).toEqual({ measure: [], record: [] });
      expect(watch.vendor).toEqual([]);
    } finally {
      await context.close();
    }
  });
}

test.describe('the consent bar on the hosted demo', () => {
  for (const pathname of PAGES) {
    test(`before any answer on ${pathname}, the bar offers three keys, no vendor is asked and one count event goes to the site's own endpoint`, async ({ browser }) => {
      const { context, page, watch, agent } = await open(browser, `first-${pathname}`);
      try {
        const count = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/api/event');
        await page.goto(`${pathname}?utm_source=e2e#top`, { referer: 'https://ticket-123.internal/' });
        await expect(bar(page)).toBeVisible();
        for (const key of keys(page)) await expect(key).toBeVisible();
        await count;
        await page.waitForTimeout(SETTLE_MS);

        expect(watch.vendor, 'no request to Google, Microsoft, PostHog or Plausible before an answer').toEqual([]);
        expect(watch.fonts, 'no request to Google\'s font service').toEqual([]);
        expect(await loadedFace(page, 'Inter'), 'Inter loads from the site itself').toBe(true);
        expect(pageviews(watch), 'one page view to the site itself').toHaveLength(1);
        expect(await page.evaluate(() => localStorage.getItem('plausible_ignore'))).toBeNull();

        // The server forwards it under the site's Plausible domain, path only.
        // The landing page's replay starts by itself in view and counts that start as the landing page's.
        if (pathname === '/') {
          const pause = page.locator('#lp-replay .lp-play');
          await pause.scrollIntoViewIfNeeded();
          await expect(pause).toBeInViewport({ ratio: 1 });
        }
        await expect.poll(async () => (await forwarded(agent)).map(row => row.body.name).sort())
          .toEqual(pathname === '/sim' ? ['pageview', 'qs_view'] : pathname === '/' ? ['lp_replay', 'pageview'] : ['pageview']);
        const events = await forwarded(agent);
        if (pathname === '/') {
          expect(events.find(row => row.body.name === 'lp_replay')?.body).toEqual({
            name: 'lp_replay', url: 'https://paracosm.agentos.sh/', domain: 'paracosm.agentos.sh', props: { action: 'auto_start', motion: 'full' },
          });
        }
        const event = events.find(row => row.body.name === 'pageview')!;
        if (pathname === '/sim') {
          const named = watch.counts.filter(request => request.postDataJSON().n !== 'pageview');
          expect(named.map(request => request.postDataJSON())).toEqual([
            { n: 'qs_view', u: '/sim', p: { state: 'ready', entry: 'direct' } },
          ]);
          const headers = await named[0].allHeaders();
          expect(headers.referer).toBeUndefined();
          expect(headers.cookie).toBeUndefined();
          expect(JSON.stringify(events)).not.toContain('ticket-123');
          expect(JSON.stringify(events)).not.toContain('utm_source');
        }
        expect(event.body.name).toBe('pageview');
        expect(event.body.domain).toBe('paracosm.agentos.sh');
        expect(event.body.url).toBe(`https://paracosm.agentos.sh${pathname}`);
        expect(event.body, 'nothing of the referring page is forwarded').not.toHaveProperty('referrer');
      } finally {
        await context.close();
      }
    });
  }

  test('the three keys stay on one row from 320 to 768 px, with text of 14 px or more and keys 44 px tall', async ({ browser }) => {
    const { context, page } = await open(browser, 'row');
    try {
      for (const pathname of ['/', '/sim']) {
        for (const width of PHONE_WIDTHS) {
          await page.setViewportSize({ width, height: 800 });
          await page.goto(pathname);
          await expect(bar(page)).toBeVisible();
          const boxes = [];
          for (const key of keys(page)) {
            await expect(key).toBeVisible();
            const box = await key.boundingBox();
            expect(box, `${pathname} at ${width} px: a key has no box`).not.toBeNull();
            boxes.push(box!);
            const size = await key.evaluate(element => parseFloat(getComputedStyle(element).fontSize));
            expect(size, `${pathname} at ${width} px: key text size`).toBeGreaterThanOrEqual(14);
            expect(box!.height, `${pathname} at ${width} px: key height`).toBeGreaterThanOrEqual(44);
            expect(box!.x + box!.width, `${pathname} at ${width} px: a key runs past the screen`).toBeLessThanOrEqual(width + 0.5);
          }
          const tops = boxes.map(box => Math.round(box.y));
          expect(Math.max(...tops) - Math.min(...tops), `${pathname} at ${width} px: the keys sit on one row`).toBeLessThanOrEqual(1);
          const widths = boxes.map(box => Math.round(box.width));
          expect(Math.max(...widths) - Math.min(...widths), `${pathname} at ${width} px: the keys have equal weight`).toBeLessThanOrEqual(2);
          expect(boxes[0].x < boxes[1].x && boxes[1].x < boxes[2].x, `${pathname} at ${width} px: Reject all, Choose, Accept all from left to right`).toBe(true);
          const order = await bar(page).evaluate(region => Array.from(region.querySelectorAll('button'))
            .map(button => button.textContent?.trim() ?? '')
            .filter(name => ['Reject all', 'Choose', 'Accept all'].includes(name)));
          expect(order, `${pathname} at ${width} px: the keys' order in the page`).toEqual(['Reject all', 'Choose', 'Accept all']);
          const looks = [];
          for (const key of keys(page)) {
            looks.push(await key.evaluate(element => {
              const style = getComputedStyle(element);
              return ['font-size', 'font-weight', 'font-family', 'color', 'background-color', 'background-image', 'border-top-width', 'border-top-style', 'border-top-color', 'text-decoration-line', 'box-shadow', 'opacity']
                .map(property => `${property}: ${style.getPropertyValue(property)}`);
            }));
          }
          expect(looks[1], `${pathname} at ${width} px: Choose is drawn as Reject all is`).toEqual(looks[0]);
          expect(looks[2], `${pathname} at ${width} px: Accept all is drawn as Reject all is`).toEqual(looks[0]);
          const textSize = await bar(page).locator('p').first().evaluate(element => parseFloat(getComputedStyle(element).fontSize));
          expect(textSize, `${pathname} at ${width} px: the bar's text size`).toBeGreaterThanOrEqual(14);
        }
      }
    } finally {
      await context.close();
    }
  });

  test('Reject all ends the count and loads no vendor on the next page', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'reject');
    try {
      await page.goto('/');
      await expect(bar(page)).toBeVisible();
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(bar(page)).toBeHidden();
      expect(await page.evaluate(() => localStorage.getItem('plausible_ignore'))).toBe('true');
      expect((await stored(page))?.purposes).toEqual({ count: false, measure: false, record: false });

      const before = watch.counts.length;
      await page.goto('/sim');
      await page.waitForTimeout(SETTLE_MS);
      await expect(bar(page)).toBeHidden();
      expect(watch.counts.length, 'no count event after Reject all').toBe(before);
      expect(watch.vendor).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Accept all loads Google Analytics and Clarity, and the next page loads them without asking again', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'accept');
    try {
      await page.goto('/');
      await expect(bar(page)).toBeVisible();
      const google = page.waitForRequest(request => request.url().startsWith(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`));
      const clarity = page.waitForRequest(request => request.url().startsWith(`https://www.clarity.ms/tag/${CLARITY_ID}`));
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await Promise.all([google, clarity]);
      await expect(bar(page)).toBeHidden();
      expect((await stored(page))?.purposes).toEqual({ count: true, measure: true, record: true });

      const googleAgain = page.waitForRequest(request => request.url().startsWith('https://www.googletagmanager.com/gtag/js'));
      const clarityAgain = page.waitForRequest(request => request.url().startsWith('https://www.clarity.ms/tag/'));
      const count = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname === '/api/event');
      await page.goto('/sim');
      await Promise.all([googleAgain, clarityAgain, count]);
      await expect(bar(page)).toBeHidden();
      expect(watch.vendor.some(url => /(^|\.)(plausible\.io|analytics\.manic\.agency)$/.test(new URL(url).hostname))).toBe(false);
      expect(watch.fonts, 'no request to Google\'s font service after the yes').toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Choose shows strictly necessary as always on and one switch per purpose; measurement alone asks Google and not Microsoft', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'choose');
    try {
      await page.goto('/');
      await bar(page).getByRole('button', { name: 'Choose', exact: true }).click();
      await expect(bar(page).getByText('Always on')).toBeVisible();
      const switches = bar(page).getByRole('switch');
      await expect(switches).toHaveCount(3);
      const count = bar(page).getByRole('switch', { name: /Plausible/ });
      const measure = bar(page).getByRole('switch', { name: /Google Analytics/ });
      const record = bar(page).getByRole('switch', { name: /Microsoft Clarity/ });
      await expect(count).toHaveAttribute('aria-checked', 'true');
      await expect(measure).toHaveAttribute('aria-checked', 'false');
      await expect(record).toHaveAttribute('aria-checked', 'false');
      expect(watch.vendor, 'opening Choose asks no vendor').toEqual([]);
      await expect(bar(page).getByText(/full User-Agent/), 'the count row says what Plausible receives').toBeVisible();

      await measure.click();
      await expect(measure).toHaveAttribute('aria-checked', 'true');
      const google = page.waitForRequest(request => request.url().startsWith(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`));
      await bar(page).getByRole('button', { name: 'Save choices', exact: true }).click();
      await google;
      await expect(bar(page)).toBeHidden();
      await page.waitForTimeout(SETTLE_MS);
      expect(watch.vendor.filter(url => new URL(url).hostname.endsWith('clarity.ms')), 'no request to Microsoft without the recordings yes').toEqual([]);
      expect((await stored(page))?.purposes).toEqual({ count: true, measure: true, record: false });
    } finally {
      await context.close();
    }
  });

  test('the dashboard reads each purpose\'s answer from paracosmConsent: measure is false before an answer, true after Accept all and false after Reject all', async ({ browser }) => {
    const { context, page } = await open(browser, 'allows');
    await context.addInitScript(() => {
      const state = window as unknown as { consentReadyEvents: number };
      state.consentReadyEvents = 0;
      window.addEventListener('paracosm:consent-ready', () => { state.consentReadyEvents++; });
    });
    try {
      const allows = (purpose: string) => page.evaluate(name => {
        const consent = (window as unknown as { paracosmConsent?: { allows?: (purpose: string) => unknown } }).paracosmConsent;
        return typeof consent?.allows === 'function' ? consent.allows(name) : 'paracosmConsent.allows is missing';
      }, purpose);
      await page.goto('/sim');
      await expect(bar(page)).toBeVisible();
      const readiness = () => page.evaluate(() => {
        const state = window as unknown as { paracosmConsent?: { ready?: boolean }; consentReadyEvents: number };
        return { ready: state.paracosmConsent?.ready, events: state.consentReadyEvents };
      });
      expect(await readiness()).toEqual({ ready: true, events: 1 });
      expect(await allows('count'), 'count before any answer').toBe(true);
      expect(await allows('measure'), 'measure before any answer').toBe(false);
      expect(await allows('record'), 'record before any answer').toBe(false);

      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await expect(bar(page)).toBeHidden();
      expect(await allows('measure'), 'measure after Accept all').toBe(true);
      expect(await allows('record'), 'record after Accept all').toBe(true);
      expect(await allows('count'), 'count after Accept all').toBe(true);
      expect(await allows('anything'), 'a purpose the bar does not offer').toBe(false);

      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await expect(bar(page)).toBeVisible();
      await bar(page).getByRole('switch', { name: /Plausible/ }).click();
      await bar(page).getByRole('button', { name: 'Save choices', exact: true }).click();
      await expect(bar(page)).toBeHidden();
      expect(await allows('count'), 'count after turning its switch off').toBe(false);
      expect(await allows('measure'), 'measure after turning count off').toBe(true);
      expect(await allows('record'), 'record after turning count off').toBe(true);

      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(bar(page)).toBeHidden();
      expect(await readiness()).toEqual({ ready: true, events: 1 });
      expect(await allows('count'), 'count after Reject all').toBe(false);
      expect(await allows('measure'), 'measure after Reject all').toBe(false);
      expect(await allows('record'), 'record after Reject all').toBe(false);

      // Other code on the page cannot turn the answer into a yes.
      await page.evaluate(() => {
        const page = window as unknown as { paracosmConsent: { allows: (purpose: string) => boolean } };
        try { page.paracosmConsent = { allows: () => true }; } catch { /* a read-only property refuses */ }
        try { page.paracosmConsent.allows = () => true; } catch { /* a frozen object refuses */ }
      });
      expect(await allows('measure'), 'measure after other code tried to replace the answer').toBe(false);
    } finally {
      await context.close();
    }
  });

  test('a Sec-GPC header shows no bar and loads nothing optional, the count included', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'gpc-header', { extraHTTPHeaders: { 'Sec-GPC': '1' } });
    try {
      for (const pathname of ['/', '/sim']) {
        await page.goto(pathname);
        await page.waitForTimeout(SETTLE_MS);
        await expect(bar(page)).toBeHidden();
        expect(await page.evaluate(() => {
          const consent = (window as unknown as { paracosmConsent: { ready: boolean; allows: (purpose: string) => boolean } }).paracosmConsent;
          return [consent.ready, consent.allows('count'), consent.allows('measure'), consent.allows('record')];
        })).toEqual([true, false, false, false]);
      }
      expect(watch.vendor).toEqual([]);
      expect(watch.counts).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('a DNT: 1 header alone shows no bar and loads nothing optional, the count included', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'dnt-header', { extraHTTPHeaders: { DNT: '1' } });
    try {
      for (const pathname of PAGES) {
        await page.goto(pathname);
        expect(await page.evaluate(() => navigator.doNotTrack), 'the page itself sees no Do Not Track').not.toBe('1');
        await page.waitForTimeout(SETTLE_MS);
        await expect(bar(page)).toBeHidden();
      }
      expect(watch.vendor).toEqual([]);
      expect(watch.counts).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('a stored answer of another version, given to other words, or unreadable counts as none: the bar asks and nothing optional loads', async ({ browser }) => {
    const records = [
      JSON.stringify({ version: 0, purposes: { measure: true, record: true } }),
      JSON.stringify({ version: 1, purposes: { count: true, measure: true, record: true }, words: 'f'.repeat(64), at: '2026-01-01T00:00:00.000Z' }),
      JSON.stringify({ version: 1, purposes: { count: true, measure: true, record: true }, words: '', at: '2026-01-01T00:00:00.000Z' }),
      'not json',
    ];
    for (const [index, record] of records.entries()) {
      const { context, page, watch } = await open(browser, `stale-${index}`);
      try {
        await context.addInitScript(value => { localStorage.setItem('analytics_consent_purposes', value); }, record);
        await page.goto('/sim');
        await expect(bar(page), record).toBeVisible();
        await page.waitForTimeout(SETTLE_MS);
        expect(watch.vendor, record).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });

  test('the stored answer carries the hash of every word the bar shows, ready before any key can save it', async ({ browser }) => {
    const { context, page } = await open(browser, 'words');
    try {
      // A digest that takes its time: no key may save before it is done.
      await context.addInitScript(() => {
        const digest = SubtleCrypto.prototype.digest;
        SubtleCrypto.prototype.digest = function (this: SubtleCrypto, ...args: Parameters<SubtleCrypto['digest']>) {
          return new Promise(resolveLater => setTimeout(resolveLater, 800)).then(() => digest.apply(this, args));
        } as SubtleCrypto['digest'];
      });
      await page.goto('/');
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      const record = await stored(page);
      expect(record?.words, 'the answer carries a SHA-256').toMatch(/^[0-9a-f]{64}$/);
      expect(record?.version).toBe(1);

      // The hash is of the bar's words, all of them.
      const words = await page.evaluate(() => JSON.stringify((window as unknown as { __paracosmConsent: { words: unknown } }).__paracosmConsent.words));
      expect(record?.words).toBe(createHash('sha256').update(words).digest('hex'));
      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      const shown = await bar(page).evaluate(region => {
        const texts: string[] = [];
        const walker = document.createTreeWalker(region, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent?.trim();
          if (text) texts.push(text);
        }
        for (const element of Array.from(region.querySelectorAll('[aria-label]'))) texts.push(element.getAttribute('aria-label') ?? '');
        texts.push(region.getAttribute('aria-label') ?? '');
        return texts;
      });
      const hashed = new Set<string>();
      const collect = (value: unknown): void => {
        if (typeof value === 'string') hashed.add(value);
        else if (value && typeof value === 'object') Object.values(value).forEach(collect);
      };
      collect(JSON.parse(words));
      for (const text of shown) expect(hashed.has(text), `"${text}" is among the hashed words`).toBe(true);
      expect(shown.length).toBeGreaterThan(10);
    } finally {
      await context.close();
    }
  });

  test('an answer given to the count words before dashboard events asks again, and its no to the count holds', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'count-words', { viewport: { width: 390, height: 844 } });
    try {
      await page.goto('/');
      await expect(bar(page)).toBeVisible();
      const words = await page.evaluate(() => JSON.parse(JSON.stringify(
        (window as unknown as { __paracosmConsent: { words: unknown } }).__paracosmConsent.words,
      )) as { rows: Array<{ id: string; text: string }> });
      const count = words.rows.find(row => row.id === 'count')!;
      expect(count.text, 'the count row names the dashboard events it takes').toMatch(/^Counts page views and actions on the dashboard,/);
      count.text = 'Counts page views with no cookie. Our server holds your IP address in memory for one minute to limit repeated counts. Plausible receives your browser’s full User-Agent and your IP address, uses them for a daily visitor identifier, your browser and device and an approximate location, and stores neither.';
      const earlier = createHash('sha256').update(JSON.stringify(words)).digest('hex');
      await page.evaluate(hash => {
        localStorage.setItem('analytics_consent_purposes', JSON.stringify({
          purposes: { count: false, measure: true, record: true }, at: '2026-11-20T00:00:00.000Z', words: hash, version: 1,
        }));
        localStorage.setItem('plausible_ignore', 'true');
      }, earlier);

      const before = watch.counts.length;
      await page.goto('/sim');
      await expect(bar(page)).toBeVisible();
      await expect.poll(() => page.evaluate(() => {
        const consent = (window as unknown as { paracosmConsent: { ready: boolean; allows: (purpose: string) => boolean } }).paracosmConsent;
        return consent.ready && ['count', 'measure', 'record'].map(purpose => consent.allows(purpose));
      })).toEqual([false, false, false]);
      expect(watch.counts.slice(before), 'the earlier no to the count holds until a new answer').toEqual([]);
      expect(watch.vendor).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Choose moves focus to the first switch, Tab follows the order on screen, and Escape goes back to Choose with the first layer still there', async ({ browser }) => {
    // At phone width the bar is one column, so the order on screen is top to bottom.
    const { context, page } = await open(browser, 'focus', { viewport: { width: 390, height: 844 } });
    try {
      await page.goto('/');
      const choose = bar(page).getByRole('button', { name: 'Choose', exact: true });
      await choose.focus();
      await page.keyboard.press('Enter');
      const choices = page.getByRole('region', { name: 'Choose what runs' });
      await expect(choices).toBeVisible();
      await expect(bar(page).getByRole('switch', { name: /Plausible/ })).toBeFocused();

      const order = [
        bar(page).getByRole('switch', { name: /Plausible/ }),
        bar(page).getByRole('switch', { name: /Google Analytics/ }),
        bar(page).getByRole('switch', { name: /Microsoft Clarity/ }),
        bar(page).getByRole('button', { name: 'Save choices', exact: true }),
        bar(page).getByRole('link', { name: 'How each tool works', exact: true }),
        bar(page).getByRole('button', { name: 'Reject all', exact: true }),
        choose,
        bar(page).getByRole('button', { name: 'Accept all', exact: true }),
      ];
      // Where each element sits in the bar as laid out, whatever the choices' own scroll.
      const place = (locator: typeof choose) => locator.evaluate(element => {
        const rect = element.getBoundingClientRect();
        let y = rect.top;
        for (let parent = element.parentElement; parent; parent = parent.parentElement) y += parent.scrollTop;
        return { x: rect.left, y, height: rect.height, name: element.textContent?.trim() || element.getAttribute('aria-labelledby') || element.tagName };
      });
      let previous = await place(order[0]);
      for (const next of order.slice(1)) {
        await page.keyboard.press('Tab');
        await expect(next).toBeFocused();
        const box = await place(next);
        const below = box.y >= previous.y + previous.height - 1;
        const rightOnRow = Math.abs(box.y - previous.y) <= 1 && box.x > previous.x;
        expect(below || rightOnRow, `focus moves down the bar, then left to right along a row: ${JSON.stringify(previous)} then ${JSON.stringify(box)}`).toBe(true);
        previous = box;
      }

      await choose.focus();
      await page.keyboard.press('Escape');
      await expect(choices).toBeHidden();
      await expect(choose).toBeFocused();
      await expect(choose).toHaveAttribute('aria-expanded', 'false');
      await expect(bar(page)).toBeVisible();
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      expect((await stored(page))?.purposes).toEqual({ count: true, measure: true, record: true });
    } finally {
      await context.close();
    }
  });

  test('the Analytics choices control is on the dashboard page when its script does not load, with text of 14 px or more and a 44 px target on a phone', async ({ browser }) => {
    const { context, page } = await open(browser, 'shell-control', { viewport: { width: 390, height: 844 } });
    try {
      for (const pathname of [...PAGES, '/about', '/faq', '/contact']) {
        await page.goto(pathname);
        const control = page.getByRole('button', { name: 'Analytics choices', exact: true });
        await expect(control, pathname).toBeVisible();
        expect(await control.evaluate(element => parseFloat(getComputedStyle(element).fontSize)), `${pathname}: text size`).toBeGreaterThanOrEqual(14);
        expect((await control.boundingBox())!.height, `${pathname}: target height`).toBeGreaterThanOrEqual(44);
      }
      await page.goto('/');
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();

      // The dashboard's own script fails; the consent bar's still loads.
      await context.route(url => url.origin === BASE && url.pathname.endsWith('.js') && !url.pathname.startsWith('/brand/'), route => route.abort());
      await page.goto('/sim');
      const control = page.getByRole('button', { name: 'Analytics choices', exact: true });
      await expect(control).toBeVisible();
      expect(await control.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeGreaterThanOrEqual(14);
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await control.click();
      await expect(bar(page)).toBeVisible();
      await expect(bar(page).getByRole('switch', { name: /Google Analytics/ })).toHaveAttribute('aria-checked', 'true');
    } finally {
      await context.close();
    }
  });

  test('when the browser refuses to store an answer, the answer just given runs and the bar says it could not be saved', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'refused');
    try {
      await page.goto('/');
      const google = page.waitForRequest(request => request.url().startsWith(`https://www.googletagmanager.com/gtag/js?id=${GA_ID}`));
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await google;

      // From here on the browser stores nothing.
      await page.evaluate(() => {
        Storage.prototype.setItem = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
      });
      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();

      await expect(bar(page)).toBeVisible();
      await expect(bar(page).getByText('could not be saved on this device')).toBeVisible();
      expect(await page.evaluate(id => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], GA_ID), 'Google Analytics stays off').toBe(true);
      expect((await stored(page))?.purposes, 'the old answer is still what is stored').toEqual({ count: true, measure: true, record: true });

      const before = watch.counts.length;
      await page.evaluate(() => history.pushState({}, '', '/sim'));
      await page.waitForTimeout(SETTLE_MS);
      expect(watch.counts.length, 'no count after Reject all, though it was not stored').toBe(before);
      expect(await page.evaluate(id => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], GA_ID), 'Google Analytics is still off').toBe(true);
    } finally {
      await context.close();
    }
  });

  test('Accept all on a page opened after Reject all counts that page at once, without a reload', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'yes-after-no');
    try {
      await page.goto('/');
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await page.goto('/sim');
      await page.waitForTimeout(SETTLE_MS);
      await page.evaluate(() => { (window as unknown as { __sameDocument?: boolean }).__sameDocument = true; });
      const before = pageviews(watch).length;

      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await expect.poll(() => pageviews(watch).length, { timeout: 10_000, message: 'this page is counted after the yes' }).toBe(before + 1);
      expect(pageviews(watch)[before].postDataJSON()).toEqual({ n: 'pageview', u: '/sim' });
      expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true), 'the page was not reloaded').toBe(true);
    } finally {
      await context.close();
    }
  });

  test('when the earlier no to the count cannot be cleared, the yes just given still counts and the bar says it could not be saved', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'ignore-stuck');
    try {
      await page.goto('/');
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await page.goto('/sim');
      await page.waitForTimeout(SETTLE_MS);
      const before = pageviews(watch).length;

      // The answer itself stores; removing the earlier no to the count does not.
      await page.evaluate(() => {
        Storage.prototype.removeItem = function () { throw new DOMException('The operation is insecure.', 'SecurityError'); };
      });
      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await expect(bar(page).getByText('could not be saved on this device')).toBeVisible();
      await expect.poll(() => pageviews(watch).length, { timeout: 10_000, message: 'this page is counted after the yes' }).toBe(before + 1);

      await page.evaluate(() => history.pushState({}, '', '/'));
      await expect.poll(() => pageviews(watch).length, { timeout: 10_000, message: 'the next path of this page is counted too' }).toBe(before + 2);
    } finally {
      await context.close();
    }
  });

  test('navigator.globalPrivacyControl shows no bar and loads nothing optional, the count included', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'gpc-navigator');
    try {
      await context.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true, configurable: true });
      });
      for (const pathname of ['/', '/sim']) {
        await page.goto(pathname);
        await page.waitForTimeout(SETTLE_MS);
        await expect(bar(page)).toBeHidden();
      }
      expect(watch.vendor).toEqual([]);
      expect(watch.counts).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('the footer control reopens the choices at the answer given, and turning purposes off there clears their cookies', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'footer');
    try {
      await page.goto('/');
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await expect(bar(page)).toBeHidden();
      // The cookies the two vendors set, as their scripts would have.
      await context.addCookies(['_ga', '_ga_E2E0TEST00', '_clck', '_clsk'].map(name => ({ name, value: '1', domain: '127.0.0.1', path: '/' })));

      for (const pathname of ['/', '/sim']) {
        await page.goto(pathname);
        await expect(bar(page)).toBeHidden();
        await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
        await expect(bar(page)).toBeVisible();
        await expect(bar(page).getByRole('switch', { name: /Plausible/ })).toHaveAttribute('aria-checked', 'true');
        await expect(bar(page).getByRole('switch', { name: /Google Analytics/ })).toHaveAttribute('aria-checked', 'true');
        await expect(bar(page).getByRole('switch', { name: /Microsoft Clarity/ })).toHaveAttribute('aria-checked', 'true');
        await page.keyboard.press('Escape');
        await expect(bar(page)).toBeHidden();
      }

      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('switch', { name: /Google Analytics/ }).click();
      await bar(page).getByRole('switch', { name: /Microsoft Clarity/ }).click();
      await bar(page).getByRole('button', { name: 'Save choices', exact: true }).click();
      await expect(bar(page)).toBeHidden();
      const left = (await context.cookies(BASE)).map(cookie => cookie.name).filter(name => /^(_ga|_clck|_clsk)/.test(name));
      expect(left, 'the vendor cookies are gone').toEqual([]);
      expect((await stored(page))?.purposes).toEqual({ count: true, measure: false, record: false });

      const before = watch.vendor.length;
      await page.goto('/');
      await page.waitForTimeout(SETTLE_MS);
      expect(watch.vendor.slice(before), 'no vendor on the next page').toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('Reject all, Accept all, Reject all in one tab: the other open tab follows each without reloading, and its Clarity stops for good each time', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'two-tabs');
    try {
      await withClarityTag(context);
      await page.goto('/');
      const recording = page.waitForRequest(request => request.url().startsWith('https://www.clarity.ms/collect'));
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await recording;

      const other = await context.newPage();
      await other.goto('/sim');
      const answer = async (name: 'Reject all' | 'Accept all') => {
        await other.waitForLoadState('load');
        await other.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
        await bar(other).getByRole('button', { name, exact: true }).click();
        await other.waitForLoadState('load');
        await expect(bar(other)).toBeHidden();
      };

      // A mark on the first tab's document: a reload would lose it, and with it anything typed and unsent.
      const mark = () => page.evaluate(() => { (window as unknown as { __sameDocument?: boolean }).__sameDocument = true; });
      const sameDocument = () => page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true);
      await mark();
      await answer('Reject all');
      await goesQuiet(page, watch, 'the first tab sends nothing to a vendor after the first Reject all');
      expect(await sameDocument(), 'the first tab was not reloaded').toBe(true);

      // Google Analytics comes back on this page; recordings, ended on it, start with its next load.
      await answer('Accept all');
      await expect.poll(() => page.evaluate(id => (window as unknown as Record<string, unknown>)[`ga-disable-${id}`], GA_ID), { timeout: 10_000 }).toBe(false);
      const tagAgain = page.waitForRequest(request => request.url().startsWith(`https://www.clarity.ms/tag/${CLARITY_ID}`));
      await page.reload();
      await tagAgain;
      await page.waitForRequest(request => request.url().startsWith('https://www.clarity.ms/collect'));

      await mark();
      await answer('Reject all');
      await goesQuiet(page, watch, 'the first tab sends nothing to a vendor after the second Reject all');
      expect(await sameDocument(), 'the first tab was not reloaded').toBe(true);

      const before = watch.counts.length;
      await page.evaluate(() => history.pushState({}, '', '/sim'));
      await page.waitForTimeout(SETTLE_MS);
      expect(watch.counts.length, 'no count from the first tab after the other rejected').toBe(before);
    } finally {
      await context.close();
    }
  });

  test('Reject all while Clarity records stops it on the page with no further upload, its own last one included', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'stop-in-place');
    try {
      await withClarityTag(context);
      await page.goto('/');
      const recording = page.waitForRequest(request => request.url().startsWith('https://www.clarity.ms/collect'));
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await recording;
      await page.evaluate(() => { (window as unknown as { __sameDocument?: boolean }).__sameDocument = true; });

      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      // The count starts at the withdrawal: an upload sent before the click is not one after it.
      await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
      const before = uploads(watch).length;
      await page.waitForTimeout(SETTLE_MS);
      expect(uploads(watch).slice(before), 'no upload after Reject all').toEqual([]);
      expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument === true), 'the page was not reloaded').toBe(true);
      // Nothing on the page can start it again.
      await page.evaluate(() => { (window as unknown as { clarity?: (...args: unknown[]) => void }).clarity?.('start'); });
      await page.waitForTimeout(SETTLE_MS);
      expect(uploads(watch).slice(before), 'no upload after a later start call').toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('a Reject all the browser refused to store, with Clarity\'s tag arriving after it, never lets recording start', async ({ browser }) => {
    const { context, page, watch } = await open(browser, 'refused-late-tag');
    try {
      const release = await withLateClarityTag(context);
      await page.goto('/');
      const tag = page.waitForRequest(request => request.url().startsWith(`https://www.clarity.ms/tag/${CLARITY_ID}`));
      await bar(page).getByRole('button', { name: 'Accept all', exact: true }).click();
      await tag;

      // The browser stores nothing from here on, and the tag is still on its way.
      await page.evaluate(() => {
        Storage.prototype.setItem = function () { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); };
      });
      await page.getByRole('contentinfo').getByRole('button', { name: 'Analytics choices', exact: true }).click();
      await bar(page).getByRole('button', { name: 'Reject all', exact: true }).click();
      await expect(bar(page).getByText('could not be saved on this device')).toBeVisible();

      release();
      await page.waitForTimeout(SETTLE_MS * 2);
      expect(uploads(watch), 'Clarity never records').toEqual([]);
    } finally {
      await context.close();
    }
  });

  test('an earlier Reject all holds while the bar asks again for a stored answer that is missing or out of date', async ({ browser }) => {
    const records = [
      null,
      JSON.stringify({ version: 1, purposes: { count: false, measure: false, record: false }, words: 'f'.repeat(64), at: '2026-01-01T00:00:00.000Z' }),
    ];
    for (const [index, record] of records.entries()) {
      const { context, page, watch } = await open(browser, `ignore-${index}`);
      try {
        await context.addInitScript(value => {
          localStorage.setItem('plausible_ignore', 'true');
          if (value !== null) localStorage.setItem('analytics_consent_purposes', value);
        }, record);
        await page.goto('/sim');
        await expect(bar(page), String(record)).toBeVisible();
        await page.waitForTimeout(SETTLE_MS);
        expect(watch.counts, `${record}: no count before a new answer`).toEqual([]);
        await bar(page).getByRole('button', { name: 'Choose', exact: true }).click();
        await expect(bar(page).getByRole('switch', { name: /Plausible/ }), String(record)).toHaveAttribute('aria-checked', 'false');
        await page.evaluate(() => history.pushState({}, '', '/'));
        await page.waitForTimeout(SETTLE_MS);
        expect(watch.counts, `${record}: no count on the next page either`).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });

  test('under a privacy signal the footer control explains the signal and never opens the bar', async ({ browser }) => {
    const { context, page } = await open(browser, 'signal-footer', { extraHTTPHeaders: { DNT: '1' } });
    try {
      for (const pathname of PAGES) {
        await page.goto(pathname);
        const control = page.getByRole('button', { name: 'Analytics choices', exact: true }).first();
        await expect(control, pathname).toBeVisible();
        await control.click();
        const note = page.getByRole('dialog', { name: 'Privacy signal' });
        await expect(note, pathname).toBeVisible();
        await expect(note.getByText(/asks sites not to track/), pathname).toBeVisible();
        await expect(note.getByText(/nothing optional runs on this site/), pathname).toBeVisible();
        await expect(bar(page), `${pathname}: no bar`).toHaveCount(0);
        await expect(page.getByRole('switch'), `${pathname}: no switches`).toHaveCount(0);
        await expect(note.getByRole('button', { name: 'Close', exact: true }), pathname).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(note, pathname).toBeHidden();
        await expect(control, `${pathname}: focus goes back to the control`).toBeFocused();
      }
    } finally {
      await context.close();
    }
  });

  test('at 320 by 180 px the whole bar fits the screen, scrolls as one panel, and focus never lands off screen', async ({ browser }) => {
    const { context, page } = await open(browser, 'short', { viewport: { width: 320, height: 180 } });
    try {
      await page.goto('/');
      const choose = bar(page).getByRole('button', { name: 'Choose', exact: true });
      await choose.focus();
      await page.keyboard.press('Enter');
      await expect(bar(page).getByRole('switch', { name: /Plausible/ })).toBeFocused();

      const panel = await bar(page).evaluate(region => {
        const rect = region.getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom, overflowY: getComputedStyle(region).overflowY, scrolls: region.scrollHeight > region.clientHeight };
      });
      expect(panel.top, 'the bar starts on screen').toBeGreaterThanOrEqual(-0.5);
      expect(panel.bottom, 'the bar ends on screen').toBeLessThanOrEqual(180.5);
      expect(panel.overflowY, 'the bar scrolls').toBe('auto');
      expect(panel.scrolls, 'the bar holds more than the screen').toBe(true);

      // Every stop of the keyboard's way through the bar is on screen when it is focused.
      for (let step = 0; step < 8; step++) {
        const focused = await page.evaluate(() => {
          const element = document.activeElement as HTMLElement | null;
          if (!element || !element.closest('#pcc')) return null;
          const rect = element.getBoundingClientRect();
          return { top: rect.top, bottom: rect.bottom, name: element.textContent?.trim() || element.getAttribute('aria-labelledby') || element.tagName };
        });
        expect(focused, `step ${step}: focus stays in the bar`).not.toBeNull();
        expect(focused!.top, `step ${step}: ${focused!.name} starts on screen`).toBeGreaterThanOrEqual(-0.5);
        expect(focused!.bottom, `step ${step}: ${focused!.name} ends on screen`).toBeLessThanOrEqual(180.5);
        await page.keyboard.press('Tab');
      }
    } finally {
      await context.close();
    }
  });

  for (const look of ['light', 'dark'] as const) {
    test(`the dashboard page's own Analytics choices control has a focus ring of 3:1 or more in the ${look} look`, async ({ browser }) => {
      const { context, page } = await open(browser, `shell-focus-${look}`, { colorScheme: look });
      try {
        // The dashboard's script and stylesheet fail; the consent bar's still load.
        await context.route(url => url.origin === BASE && /\.(js|css)$/.test(url.pathname) && !url.pathname.startsWith('/brand/'), route => route.abort());
        await page.goto('/sim');
        const control = page.locator('#pcc-reopen');
        await expect(control).toBeVisible();
        for (let step = 0; step < 30; step++) {
          if (await control.evaluate(element => element === document.activeElement)) break;
          await page.keyboard.press('Tab');
        }
        await expect(control).toBeFocused();
        const ring = await control.evaluate(element => {
          const style = getComputedStyle(element);
          let background = 'rgba(0, 0, 0, 0)';
          for (let node: Element | null = element.parentElement; node; node = node.parentElement) {
            const color = getComputedStyle(node).backgroundColor;
            if (color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent') { background = color; break; }
          }
          return { color: style.outlineColor, style: style.outlineStyle, width: parseFloat(style.outlineWidth), background };
        });
        // A page with no background of its own shows the browser's: white in the light look, Chromium's #121212 in the dark one.
        const background = ring.background === 'rgba(0, 0, 0, 0)' ? (look === 'light' ? 'rgb(255, 255, 255)' : 'rgb(18, 18, 18)') : ring.background;
        expect(ring.style, 'a solid ring').toBe('solid');
        expect(ring.width, 'a ring 2 px wide or more').toBeGreaterThanOrEqual(2);
        expect(contrast(ring.color, background), `ring ${ring.color} on ${background}`).toBeGreaterThanOrEqual(3);
      } finally {
        await context.close();
      }
    });
  }

  test('pictures of the bar at 390 and 1440 px in both looks', async ({ browser }) => {
    mkdirSync(CAPTURES, { recursive: true });
    for (const look of ['dark', 'light'] as const) {
      for (const width of [390, 1440]) {
        const { context, page } = await open(browser, `picture-${look}-${width}`, {
          viewport: { width, height: width < 600 ? 844 : 900 },
          deviceScaleFactor: 2,
          colorScheme: look,
        });
        try {
          await context.addInitScript(value => { localStorage.setItem('paracosm-theme', value); }, look);
          await page.goto('/');
          await expect(bar(page)).toBeVisible();
          await page.screenshot({ path: path.join(CAPTURES, `bar-${look}-${width}.png`) });
          await bar(page).getByRole('button', { name: 'Choose', exact: true }).click();
          await expect(bar(page).getByRole('switch')).toHaveCount(3);
          await page.screenshot({ path: path.join(CAPTURES, `choices-${look}-${width}.png`) });
        } finally {
          await context.close();
        }
      }
    }
  });
});

for (const purpose of ['count', 'measure', 'record', 'reject', 'gpc', 'dnt'] as const) {
  test(`small pages keep error and mail addresses out of analytics with ${purpose}`, async ({ browser }) => {
    const extraHTTPHeaders: Record<string, string> = purpose === 'gpc' ? { 'Sec-GPC': '1' } : purpose === 'dnt' ? { DNT: '1' } : {};
    const { page, context, watch, agent } = await open(browser, `small-pages-${purpose}`, { extraHTTPHeaders });
    try {
      if (purpose === 'measure' || purpose === 'record' || purpose === 'reject') {
        await context.addInitScript(() => {
          if (!localStorage.getItem('analytics_consent_purposes')) localStorage.setItem('plausible_ignore', 'true');
        });
      }
      const missing = '/no-such-folio?find=private-person';
      await page.goto('/about');
      if (purpose === 'count' || purpose === 'measure' || purpose === 'record') {
        const vendor = purpose === 'measure' ? page.waitForRequest(request =>
          request.url().startsWith('https://us-assets.i.posthog.com/static/array.js'))
          : purpose === 'record' ? page.waitForRequest(request => request.url().startsWith('https://www.clarity.ms/tag/'))
          : undefined;
        await keys(page)[1].click();
        await choosePurposes(page, [purpose]);
        if (vendor) await vendor;
      }
      if (purpose === 'reject') await keys(page)[0].click();
      if (purpose === 'count') {
        await expect.poll(async () => (await forwarded(agent)).map(event => event.body.name)).toEqual(['pageview']);
      }
      watch.vendor.length = 0;
      for (const [path, kind] of [[missing, 'page'], ['/docs/no-such-module.html', 'docs']]) {
        const sent = purpose === 'count' ? page.waitForResponse(response =>
          response.url().endsWith('/api/event') && response.request().postDataJSON()?.p?.kind === kind) : undefined;
        await page.goto(path);
        if (sent) expect((await sent).status()).toBe(202);
      }
      await page.goto('/unsubscribe?t=private-test-token');
      await expect(page.locator('#paracosm-consent-config')).toHaveCount(0);
      const expected = purpose === 'count' ? [
        { name: 'pageview', url: 'https://paracosm.agentos.sh/about', domain: 'paracosm.agentos.sh' },
        { name: 'page_404', url: 'https://paracosm.agentos.sh/404', domain: 'paracosm.agentos.sh', props: { kind: 'page' } },
        { name: 'page_404', url: 'https://paracosm.agentos.sh/404', domain: 'paracosm.agentos.sh', props: { kind: 'docs' } },
      ] : [];
      await expect.poll(async () => (await forwarded(agent)).map(event => event.body)).toEqual(expected);
      expect(watch.vendor).toEqual([]);
      for (const request of watch.counts) {
        expect(request.postData()).not.toMatch(/private-person|private-test-token|no-such-(folio|module)/);
        expect(request.headers()).not.toHaveProperty('referer');
      }
    } finally {
      await context.close();
    }
  });
}

test('a private simulation address has one canonical count and measure context', async ({ browser }) => {
  const { page, context, watch, agent } = await open(browser, 'private-sim-path');
  try {
    const posthog = await withPostHogSdk(context);
    const path = '/sim/movie?tab=viz&find=private-finder&person=private-person';
    await page.goto(path);
    const tag = page.waitForRequest(request => request.url().startsWith('https://www.googletagmanager.com/gtag/js'));
    await keys(page)[2].click();
    await tag;
    await expect.poll(async () => (await forwarded(agent)).filter(row => row.body.name === 'pageview').map(row => row.body.url))
      .toEqual(['https://paracosm.agentos.sh/sim']);
    const contextRows = await page.evaluate(() => {
      const state = window as unknown as { dataLayer: ArrayLike<unknown>[] };
      return state.dataLayer.map(row => Array.from(row)).filter(row => row[0] === 'config' || row[1] === 'page_view');
    });
    expect(contextRows).toHaveLength(2);
    for (const row of contextRows) expect(row[2]).toMatchObject({ page_location: BASE + '/sim', page_referrer: '' });
    await expect.poll(() => posthog.filter(event => event.event === '$pageview').map(event => event.properties.$current_url))
      .toEqual([BASE + '/sim']);
    expect(watch.vendor.some(url => url.includes('clarity.ms'))).toBe(false);
    expect(JSON.stringify(watch.counts.map(request => request.postData()))).not.toMatch(/private-finder|private-person|movie/);
  } finally {
    await context.close();
  }
});

for (const width of [390, 1440]) {
  for (const look of ['dark', 'light'] as const) {
    for (const pathname of ['/', '/sim']) {
      for (const purpose of ['count', 'measure', 'record', 'reject'] as const) {
        test(`${pathname}: ${purpose} at ${width}px in ${look}`, async ({ browser }) => {
          const { context, page, watch } = await open(browser, purpose, {
            viewport: { width, height: width === 390 ? 844 : 900 },
            colorScheme: look,
          });
          try {
            await context.addInitScript(theme => {
              localStorage.setItem('paracosm-theme', theme);
              // Start with the cookieless count opted out so a choice can
              // be checked without counting the fresh page first.
              localStorage.setItem('plausible_ignore', 'true');
            }, look);
            await page.goto(pathname);
            await expect(bar(page)).toBeVisible();
            expect(watch.vendor).toEqual([]);
            expect(pageviews(watch)).toEqual([]);
            if (purpose === 'reject') {
              await bar(page).getByRole('button', { name: 'Reject all' }).click();
            } else {
              await bar(page).getByRole('button', { name: 'Choose' }).click();
              await choosePurposes(page, [purpose]);
            }
            // Let delayed tags ask for their hosts before checking absences.
            await page.waitForTimeout(SETTLE_MS);
            const hosts = watch.vendor.map(value => new URL(value).hostname);
            expect(hosts.some(host => /(^|\.)posthog\.com$/.test(host))).toBe(purpose === 'measure');
            expect(hosts.some(host => /(^|\.)googletagmanager\.com$/.test(host))).toBe(purpose === 'measure');
            expect(hosts.some(host => /(^|\.)clarity\.ms$/.test(host))).toBe(purpose === 'record');
            expect(hosts.some(host => /(^|\.)(plausible\.io|analytics\.manic\.agency)$/.test(host))).toBe(false);
            expect(pageviews(watch)).toHaveLength(purpose === 'count' ? 1 : 0);
          } finally {
            await context.close();
          }
        });
      }
    }
  }
}

/**
 * Google's tag as it sends hits of its own (gtag.js): each reads the
 * address bar for the page (dl, dp) and the address before it for the
 * referrer (dr), as a page change from the browser's history does. One hit
 * goes by each way the tag sends one: fetch, sendBeacon with two events in
 * its body ("\r\n" between them), XMLHttpRequest and an image, and again as
 * a Request, a Blob body to sendBeacon and XMLHttpRequest, and a
 * URLSearchParams body. Each names its way in its event name (en), so the
 * test knows every one left.
 */
const GTAG_HITS = `(function () {
  var last = document.referrer;
  function hit(how) {
    var url = 'https://region1.google-analytics.com/g/collect?' + new URLSearchParams({
      v: '2', tid: '${GA_ID}', dl: location.href, dr: last, dt: document.title,
    }).toString();
    var line = new URLSearchParams({ en: 'via_' + how, dl: location.href, dp: location.pathname + location.search }).toString();
    if (how === 'beacon') navigator.sendBeacon(url, line + '\\r\\n' + new URLSearchParams({ en: 'via_beacon_second', dr: last }).toString());
    else if (how === 'xhr') { var request = new XMLHttpRequest(); request.open('POST', url); request.send(line); }
    else if (how === 'image') new Image().src = url + '&en=via_image';
    else if (how === 'request') fetch(new Request(url, { method: 'POST', mode: 'no-cors', body: line })).catch(function () {});
    else if (how === 'beacon_blob') navigator.sendBeacon(url, new Blob([line], { type: 'text/plain' }));
    else if (how === 'xhr_blob') { var blobbed = new XMLHttpRequest(); blobbed.open('POST', url); blobbed.send(new Blob([line])); }
    else if (how === 'params') fetch(url, { method: 'POST', mode: 'no-cors', body: new URLSearchParams(line) }).catch(function () {});
    else fetch(url, { method: 'POST', keepalive: true, mode: 'no-cors', body: line }).catch(function () {});
    last = location.href;
  }
  hit('fetch');
  var push = history.pushState;
  history.pushState = function () {
    var result = push.apply(this, arguments);
    hit('beacon');
    hit('xhr');
    hit('image');
    hit('request');
    hit('beacon_blob');
    hit('xhr_blob');
    hit('params');
    return result;
  };
})();`;

test('every Google hit on a replay carries the public page address, with no run id, turn or tab, the hits the tag sends on its own included', async ({ browser }) => {
  const { context, page } = await open(browser, 'google-hits');
  try {
    await context.route(url => url.hostname === 'www.googletagmanager.com' && url.pathname === '/gtag/js',
      route => route.fulfill({ contentType: 'text/javascript', body: GTAG_HITS }));
    const hits: Array<{ url: URL; lines: URLSearchParams[] }> = [];
    context.on('request', request => {
      const url = new URL(request.url());
      if (!/(^|\.)google-analytics\.com$/.test(url.hostname) || url.pathname !== '/g/collect') return;
      const body = request.postData() ?? '';
      hits.push({ url, lines: body === '' ? [] : body.split('\r\n').map(line => new URLSearchParams(line)) });
    });
    await page.goto('/sim?tab=sim&replay=private-replay&watchTurn=2');
    await keys(page)[2].click();
    await expect.poll(() => hits.length).toBeGreaterThan(0);
    await page.evaluate(() => history.pushState(null, '', '/sim?tab=sim&replay=private-replay&watchTurn=3'));
    const names = () => hits.flatMap(hit => [hit.url.searchParams.get('en'), ...hit.lines.map(line => line.get('en'))]).filter(Boolean);
    await expect.poll(() => new Set(names())).toEqual(new Set([
      'via_fetch', 'via_beacon', 'via_beacon_second', 'via_xhr', 'via_image',
      'via_request', 'via_beacon_blob', 'via_xhr_blob', 'via_params',
    ]));
    for (const hit of hits) {
      expect(hit.url.searchParams.get('dl')).toBe(BASE + '/sim');
      expect(hit.url.searchParams.has('dr')).toBe(false);
      for (const line of hit.lines) {
        if (line.has('dl')) expect(line.get('dl')).toBe(BASE + '/sim');
        if (line.has('dp')) expect(line.get('dp')).toBe('/sim');
        expect(line.has('dr')).toBe(false);
      }
    }
    expect(JSON.stringify(hits.map(hit => [hit.url.toString(), hit.lines.map(line => line.toString())])))
      .not.toMatch(/private-replay|watchTurn|tab%3Dsim|tab=sim/);
    // The public page is set for every event on the page before the tag's config.
    const rows = await page.evaluate(() => (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer.map(row => Array.from(row)));
    const set = rows.findIndex(row => row[0] === 'set' && (row[1] as { page_location?: string }).page_location === BASE + '/sim');
    expect(set).toBeGreaterThanOrEqual(0);
    expect(set).toBeLessThan(rows.findIndex(row => row[0] === 'config'));
  } finally {
    await context.close();
  }
});

test('PostHog gets the fixed fields of a dashboard event that Google Analytics gets, and no free-form text', async ({ browser }) => {
  const { context, page } = await open(browser, 'posthog-fields', { viewport: { width: 390, height: 844 } });
  try {
    await observeVendorCalls(context);
    const posthog = await withPostHogSdk(context);
    await page.goto('/sim');
    await keys(page)[2].click();
    await expect(bar(page)).toBeHidden();
    await expect.poll(() => posthog.filter(sent => sent.event === '$pageview')).toHaveLength(1);
    await useRunControls(page);
    const frames = [
      ['tab_change', { to: 'sim' }], ['tab_change', { to: 'quickstart' }],
      ['qs_view', runVisit], ['qs_pair_switch', pairChange],
    ] as const;
    const ingest = {
      token: POSTHOG_KEY, distinct_id: 'fixture-visitor',
      $current_url: BASE + '/sim', $process_person_profile: false, $geoip_disable: true,
    };
    await expect.poll(() => posthog.filter(sent => sent.event !== '$pageview'))
      .toEqual(frames.map(([event, fields]) => ({ event, properties: { ...fields, ...ingest } })));
    expect((await vendorCalls(page)).measure).toEqual(frames.map(([name, fields]) => ['event', name, { ...fields, ...gaContext }]));

    // Text a visitor typed, a seed, an address with a run id or a key off
    // the lists' shape never reaches PostHog, even from a caller that hands it.
    await page.evaluate(() => (window as unknown as {
      paracosmConsent: { capturePostHog: (name: string, fields: Record<string, string | number>) => void };
    }).paracosmConsent.capturePostHog('watch_view', {
      size: 'pair', state: 'Typed by a visitor', seed: 'Mars colony brief',
      link: 'https://paracosm.agentos.sh/sim?replay=private-replay', Name: 'erik', $set: 'pair', count: 1,
    }));
    await expect.poll(() => posthog.filter(sent => sent.event === 'watch_view'))
      .toEqual([{ event: 'watch_view', properties: { size: 'pair', count: 1, ...ingest } }]);
  } finally {
    await context.close();
  }
});

for (const width of [390, 1440]) {
  for (const look of ['dark', 'light'] as const) {
    test(`a finished simulation reports only its metrics at ${width}px in ${look}`, async ({ browser }) => {
      const { context, page, watch } = await open(browser, 'run-metrics', {
        viewport: { width, height: width === 390 ? 844 : 900 },
        colorScheme: look,
      });
      try {
        await context.addInitScript(theme => localStorage.setItem('paracosm-theme', theme), look);
        await observeVendorCalls(context);
        const posthog = await withPostHogSdk(context);
        const scenario = await (await context.request.get('/scenario')).json();
        const usageFrame = {
          type: 'turn_done', leader: 'Fixture leader', turn: 1,
          data: { title: 'private-marker', _cost: { totalTokens: 1200, totalCostUSD: 0.012, llmCalls: 2 } },
        };
        const sse = (frames: Array<[string, unknown]>) => frames
          .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');
        let launched = false;
        await page.route('**/rate-limit', route => route.fulfill({
          json: { allowed: true, remaining: 1, limit: 1, resetAt: Date.now() + 60000 },
        }));
        await page.route('**/setup', route => {
          launched = true;
          return route.fulfill({ json: { redirect: '/sim', runKey: 'fixture-run' } });
        });
        const run: Array<[string, unknown]> = [
          ['active_scenario', { id: scenario.id, runKey: 'fixture-run' }],
          ['sim', usageFrame],
          ['complete', {}],
          ['sim_saved', { status: 'saved', id: 'private-marker' }],
        ];
        // The server answers a stream with what it holds of the visitor's
        // run, then replay_done, then the run's frames as they happen
        // (src/server/server-app.ts, GET /events). A stream is served its
        // first body once; a stream opened again after that one closed gets
        // the replay of the finished run the server then holds. The
        // launch's frames come live, after the replay of a server that held
        // nothing.
        const held = (frames: Array<[string, unknown]>, first: string | null) => {
          let next = first;
          return (route: Route) => {
            const body = next ?? sse([['connected', {}], ...frames, ['replay_done', {}]]);
            next = null;
            return route.fulfill({ contentType: 'text/event-stream', body });
          };
        };
        const launchStream = held(run, sse([['connected', {}], ['replay_done', {}], ...run]));
        await page.route('**/events', route => (launched ? launchStream(route) : route.continue()));
        // A saved run's meta lists its cost (GET /sessions/:id); its replay's
        // frames carry none, as the server's replay of a saved run does.
        await page.route('**/sessions/private-replay', route => route.fulfill({
          json: { meta: { id: 'private-replay', totalCostUSD: 0.68, seedText: 'private-marker', title: 'private-marker' } },
        }));
        await page.route('**/sessions/private-replay/replay**', route => route.fulfill({
          contentType: 'text/event-stream',
          body: sse([
            ['sim', { type: 'turn_done', leader: 'Fixture leader', turn: 1, data: { title: 'private-marker' } }],
            ['complete', {}],
            ['replay_done', {}],
          ]),
        }));
        await page.goto('/sim');
        await bar(page).getByRole('button', { name: 'Accept all' }).click();
        await expect.poll(() => posthog.filter(sent => sent.event === '$pageview')).toHaveLength(1);
        await page.getByTestId('start-key').click();
        const metrics = {
          count: 1, duration_ms: expect.any(Number), cost_usd: 0.012, tokens: 1200,
        };
        await expect.poll(() => namedPosts(watch, 0).find(event => event.n === 'simulation_finished')).toEqual({
          n: 'simulation_finished', u: '/sim', p: metrics,
        });
        await expect.poll(() => namedPosts(watch, 0).find(event => event.n === 'simulation_saved')).toEqual({
          n: 'simulation_saved', u: '/sim', p: metrics,
        });
        const posts = namedPosts(watch, 0);
        expect(posts.filter(event => event.n === 'simulation_started')).toEqual([
          { n: 'simulation_started', u: '/sim', p: { count: 1, duration_ms: expect.any(Number) } },
        ]);
        expect(posts.filter(event => event.n === 'simulation_saved')).toEqual([
          { n: 'simulation_saved', u: '/sim', p: metrics },
        ]);
        const calls = await vendorCalls(page);
        expect(calls.measure).toContainEqual(['event', 'simulation_finished', { ...gaContext, ...metrics }]);
        expect(calls.record).toContainEqual(['event', 'simulation_finished']);
        // What leaves the page for PostHog: the event, the project key
        // ingest needs, and the run's metrics alone.
        await expect.poll(() => posthog.filter(sent => sent.event === 'simulation_finished')).toEqual([{
          event: 'simulation_finished', properties: {
            ...metrics, token: POSTHOG_KEY, distinct_id: 'fixture-visitor',
            $current_url: BASE + '/sim', $process_person_profile: false, $geoip_disable: true,
          },
        }]);
        expect(JSON.stringify(posts)).not.toContain('private-marker');

        await page.goto('/sim?tab=sim&replay=private-replay');
        // The replay reports the saved run's cost, from its meta, as a number.
        const replayed = { count: 1, duration_ms: expect.any(Number), cost_usd: 0.68 };
        await expect.poll(() => namedPosts(watch, 0).filter(event => event.n === 'simulation_replayed')).toEqual([
          { n: 'simulation_replayed', u: '/sim', p: replayed },
        ]);
        expect(JSON.stringify(namedPosts(watch, 0))).not.toContain('private-replay');
        await expect.poll(() => posthog.filter(sent => sent.event === 'simulation_replayed')).toEqual([{
          event: 'simulation_replayed', properties: {
            ...replayed, token: POSTHOG_KEY, distinct_id: 'fixture-visitor',
            $current_url: BASE + '/sim', $process_person_profile: false, $geoip_disable: true,
          },
        }]);
        expect(JSON.stringify(posthog)).not.toMatch(/private-marker|private-replay/);

        // A new tab finds the finished run in the server's replay, which
        // the page that watched it has counted already. The run after it,
        // whose frames come live, loses one of its two leaders to an error
        // and ends with complete: it is counted once, as failed, with the
        // spend of the whole run.
        const second: Array<[string, unknown]> = [
          ['active_scenario', { id: scenario.id, runKey: 'fixture-run-2' }],
          ['sim', { type: 'turn_done', leader: 'Second leader', turn: 1, data: { title: 'one', _cost: { totalTokens: 400, totalCostUSD: 0.004, llmCalls: 1 } } }],
          ['sim_error', { leader: 'Third leader', error: 'Fixture leader error' }],
          ['sim', { type: 'turn_done', leader: 'Second leader', turn: 2, data: { title: 'two', _cost: { totalTokens: 900, totalCostUSD: 0.009, llmCalls: 2 } } }],
          ['complete', {}],
        ];
        await page.close();
        const tab = await context.newPage();
        tab.on('request', request => {
          if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/event' && request.url().startsWith(BASE)) watch.counts.push(request);
        });
        // The feed's frames wait for the page's scenario (feedHold.ts), and a
        // fulfilled stream ends as soon as it is sent: a stream that answered
        // before the tab knew its scenario ended with its frames waiting, they
        // were dropped, and the reconnect replayed the second run as history,
        // so nothing counted it. A server's stream stays open; here the tab's
        // stream answers once GET /scenario has, and the page has drawn it.
        let scenarioAnswered = () => {};
        const scenarioKnown = new Promise<void>(resolve => { scenarioAnswered = resolve; });
        tab.on('requestfinished', request => {
          if (new URL(request.url()).pathname === '/scenario') scenarioAnswered();
        });
        const tabStream = held(second, sse([['connected', {}], ...run, ['replay_done', {}], ...second]));
        await tab.route('**/events', async route => {
          await scenarioKnown;
          await new Promise(resolve => setTimeout(resolve, 500));
          await tabStream(route);
        });
        await tab.goto('/sim');
        await expect.poll(() => namedPosts(watch, 0).filter(event => event.n === 'simulation_failed')).toEqual([
          { n: 'simulation_failed', u: '/sim', p: { count: 1, duration_ms: expect.any(Number), cost_usd: 0.009, tokens: 900 } },
        ]);
        expect(namedPosts(watch, 0).filter(event => event.n === 'simulation_finished')).toEqual([
          { n: 'simulation_finished', u: '/sim', p: metrics },
        ]);
        expect(namedPosts(watch, 0).filter(event => event.n === 'simulation_saved')).toEqual([
          { n: 'simulation_saved', u: '/sim', p: metrics },
        ]);
        expect(posthog.filter(sent => sent.event === 'simulation_finished')).toHaveLength(1);
      } finally {
        await context.close();
      }
    });
  }
}

test('measurement stops while an admin token is held and comes back once it is cleared, in this tab or another', async ({ browser }) => {
  const { context, page } = await open(browser, 'operator-token');
  try {
    const posthog = await withPostHogSdk(context);
    // The page views of the /sim tab; the other tab below is the landing page.
    const pageviews = () => posthog.filter(sent => sent.event === '$pageview' && sent.properties.$current_url === BASE + '/sim').length;
    const gaOff = () => page.evaluate(id => (window as unknown as Record<string, unknown>)['ga-disable-' + id], GA_ID);
    // As src/dashboard/src/admin-token.ts saves or clears the token and announces it.
    const announce = (held: boolean) => page.evaluate(on => {
      if (on) localStorage.setItem('paracosm:adminToken', 'e2e-admin-token');
      else localStorage.removeItem('paracosm:adminToken');
      window.dispatchEvent(new CustomEvent('paracosm:admin-token-changed', { detail: on }));
    }, held);
    const move = (to: string) => page.evaluate(path => history.pushState(null, '', path), to);
    await page.goto('/sim');
    await bar(page).getByRole('button', { name: 'Accept all' }).click();
    await expect.poll(pageviews).toBe(1);
    expect(await gaOff()).toBe(false);

    await announce(true);
    expect(await gaOff()).toBe(true);
    await move('/sim/held');
    await page.waitForTimeout(SETTLE_MS);
    expect(pageviews()).toBe(1);

    await announce(false);
    expect(await gaOff()).toBe(false);
    await move('/sim/cleared');
    await expect.poll(pageviews).toBeGreaterThan(1);

    // Another tab of the browser saves the token, then clears it.
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate(() => localStorage.setItem('paracosm:adminToken', 'e2e-admin-token'));
    await expect.poll(gaOff).toBe(true);
    await other.evaluate(() => localStorage.removeItem('paracosm:adminToken'));
    await expect.poll(gaOff).toBe(false);
    const before = pageviews();
    await move('/sim/other-tab');
    await expect.poll(pageviews).toBeGreaterThan(before);
  } finally {
    await context.close();
  }
});

test('a token this tab saved and another tab clears lets this tab measure again without a reload', async ({ browser }) => {
  const { context, page } = await open(browser, 'operator-token-cleared-elsewhere');
  try {
    const posthog = await withPostHogSdk(context);
    const pageviews = () => posthog.filter(sent => sent.event === '$pageview' && sent.properties.$current_url === BASE + '/sim').length;
    const gaOff = () => page.evaluate(id => (window as unknown as Record<string, unknown>)['ga-disable-' + id], GA_ID);
    await page.goto('/sim');
    await bar(page).getByRole('button', { name: 'Accept all' }).click();
    await expect.poll(pageviews).toBe(1);
    expect(await gaOff()).toBe(false);

    // This tab saves the token as src/dashboard/src/admin-token.ts does:
    // stored, then announced with detail true.
    await page.evaluate(() => {
      localStorage.setItem('paracosm:adminToken', 'e2e-admin-token');
      window.dispatchEvent(new CustomEvent('paracosm:admin-token-changed', { detail: true }));
    });
    expect(await gaOff()).toBe(true);

    // Another tab clears it. This tab announces nothing itself; the
    // dashboard's admin-token module reads that no token is left.
    const other = await context.newPage();
    await other.goto('/');
    await other.evaluate(() => localStorage.removeItem('paracosm:adminToken'));
    await expect.poll(gaOff).toBe(false);
    const before = pageviews();
    await page.evaluate(path => history.pushState(null, '', path), '/sim/cleared-elsewhere');
    await expect.poll(pageviews).toBeGreaterThan(before);
  } finally {
    await context.close();
  }
});

test('a run the server replays after a first connection closed before its replay ended is not counted; the next run, live, is', async ({ browser }) => {
  const { context, page } = await open(browser, 'replay-after-dropped-connection');
  try {
    const scenario = await (await context.request.get('/scenario')).json();
    // The answer is given on another page first, so the tab below counts from its first frame.
    await page.goto('/');
    await bar(page).getByRole('button', { name: 'Accept all' }).click();
    await page.close();

    const sse = (frames: Array<[string, unknown]>) => frames
      .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('');
    const turn = (tokens: number, cost: number) => ['sim', {
      type: 'turn_done', leader: 'Fixture leader', turn: 1,
      data: { title: 'one', _cost: { totalTokens: tokens, totalCostUSD: cost, llmCalls: 1 } },
    }] as [string, unknown];
    // A run that began before the tab opened, and one that opens after it caught up.
    const earlier: Array<[string, unknown]> = [
      ['active_scenario', { id: scenario.id, runKey: 'fixture-earlier' }], turn(500, 0.005), ['complete', {}],
    ];
    const later: Array<[string, unknown]> = [
      ['active_scenario', { id: scenario.id, runKey: 'fixture-later' }], turn(900, 0.009), ['complete', {}],
    ];
    // The first stream closes after connected, before any replay. The next
    // replays the earlier run, ends its replay, then the later run comes
    // live. After that the server holds the later run alone.
    const bodies = [
      sse([['connected', {}]]),
      sse([['connected', {}], ...earlier, ['replay_done', {}], ...later]),
    ];
    const tab = await context.newPage();
    const counts: Request[] = [];
    tab.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/event' && request.url().startsWith(BASE)) counts.push(request);
    });
    await tab.route('**/events', route => route.fulfill({
      contentType: 'text/event-stream',
      body: bodies.shift() ?? sse([['connected', {}], ...later, ['replay_done', {}]]),
    }));
    await tab.goto('/sim');
    const ends = () => namedPosts({ vendor: [], counts, fonts: [] }, 0)
      .filter(event => event.n === 'simulation_finished' || event.n === 'simulation_failed');
    await expect.poll(ends).toContainEqual(
      { n: 'simulation_finished', u: '/sim', p: { count: 1, duration_ms: expect.any(Number), cost_usd: 0.009, tokens: 900 } },
    );
    await tab.waitForTimeout(SETTLE_MS);
    expect(ends()).toEqual([
      { n: 'simulation_finished', u: '/sim', p: { count: 1, duration_ms: expect.any(Number), cost_usd: 0.009, tokens: 900 } },
    ]);
  } finally {
    await context.close();
  }
});

test('forking a saved scenario counts the launch without its input', async ({ browser }) => {
  const { context, page, watch } = await open(browser, 'fork-metrics');
  try {
    const { id, labels, setup } = marsScenario;
    const leader = 'Aria Chen';
    const startedAt = '2026-11-02T00:00:00.000Z';
    const turns = [1, 2];
    const kernel = new SimulationKernel(11, leader, [], { startTime: setup.defaultStartTime, scenario: marsScenario });
    const snapshots = turns.map(turn => {
      kernel.advanceTurn(turn, setup.defaultStartTime + turn, marsScenario.hooks?.progressionHook);
      return kernel.toSnapshot(id);
    });
    const run = {
      schemaVersion: 3,
      startedAt,
      completedAt: startedAt,
      events: turns.flatMap(turn => ['turn_start', 'turn_done'].map(type => ({
        type, leader, data: { turn, time: turn, title: 'private-marker' },
      }))),
      results: [{
        leader, summary: {}, fingerprint: null,
        artifact: {
          metadata: { runId: 'private-marker', scenario: { id, name: labels.name }, mode: 'turn-loop', startedAt, seed: 11 },
          scenarioExtensions: { kernelSnapshotsPerTurn: snapshots },
        },
      }],
      verdict: null,
    };
    const fileUrl = BASE + '/fixture-fork.json';
    await page.route(fileUrl, async route => {
      await waitForRunConnection(page);
      await route.fulfill({ json: run });
    });
    await page.route('**/setup', route => route.fulfill({ json: { redirect: '/sim', runKey: 'fixture-fork' } }));
    await page.goto(`/sim?load=${encodeURIComponent(fileUrl)}&autoload=1&tab=reports`);
    await bar(page).getByRole('button', { name: 'Accept all' }).click();
    const forkName = /^Fork at .* 1$/;
    await page.getByRole('button', { name: forkName }).first().click();
    await page.getByRole('dialog', { name: forkName }).getByRole('button', { name: 'Fork', exact: true }).click();
    await expect.poll(() => namedPosts(watch, 0).filter(event => event.n === 'simulation_forked')).toEqual([
      { n: 'simulation_forked', u: '/sim', p: { count: 1, duration_ms: expect.any(Number) } },
    ]);
    expect(JSON.stringify(namedPosts(watch, 0))).not.toContain('private-marker');
  } finally {
    await context.close();
  }
});

test('a run launched from the page before is counted to its finish, once, though its opening arrives in the stream\'s replay', async ({ browser }) => {
  const { context, page } = await open(browser, 'launched-run-handed-over');
  try {
    const scenario = await (await context.request.get('/scenario')).json();
    await page.goto('/');
    await bar(page).getByRole('button', { name: 'Accept all' }).click();
    // What a launch leaves for the page it opens (scenario-sync.ts, markRunLaunchHandoff).
    await page.evaluate(() => sessionStorage.setItem('paracosm:runLaunchHandoff', JSON.stringify({ runKey: 'fixture-launched', usedVisitorKey: false })));
    const counts: Request[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/event' && request.url().startsWith(BASE)) counts.push(request);
    });
    const frame = ([event, data]: [string, unknown]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    // The run opened before this page's stream did, so its opening comes before replay_done; its turn and its end come live.
    // Every later connection replays the whole run again.
    const opening: [string, unknown] = ['active_scenario', { id: scenario.id, runKey: 'fixture-launched' }];
    const rest: Array<[string, unknown]> = [['sim', {
      type: 'turn_done', leader: 'Fixture leader', turn: 1,
      data: { title: 'one', _cost: { totalTokens: 900, totalCostUSD: 0.009, llmCalls: 1 } },
    }], ['complete', {}]];
    const bodies = [[['connected', {}], opening, ['replay_done', {}], ...rest] as Array<[string, unknown]>];
    await page.route('**/events', route => route.fulfill({
      contentType: 'text/event-stream',
      body: (bodies.shift() ?? [['connected', {}], opening, ...rest, ['replay_done', {}]] as Array<[string, unknown]>).map(frame).join(''),
    }));
    await page.goto('/sim');
    const ends = () => namedPosts({ vendor: [], counts, fonts: [] }, 0)
      .filter(event => event.n === 'simulation_finished' || event.n === 'simulation_failed');
    const finish = { n: 'simulation_finished', u: '/sim', p: { count: 1, duration_ms: expect.any(Number), cost_usd: 0.009, tokens: 900 } };
    await expect.poll(ends).toEqual([finish]);
    await page.waitForTimeout(SETTLE_MS);
    expect(ends()).toEqual([finish]);
  } finally {
    await context.close();
  }
});

test('Run again counts its run once at the start and once at the finish', async ({ browser }) => {
  const { context, page } = await open(browser, 'run-again');
  try {
    const scenario = await (await context.request.get('/scenario')).json();
    await page.goto('/');
    await bar(page).getByRole('button', { name: 'Accept all' }).click();
    // The launch Run again repeats (useLastLaunchConfig.ts).
    await page.evaluate(id => localStorage.setItem('paracosm:lastLaunchConfig', JSON.stringify({ scenarioId: id, seed: 950, turns: 1, actors: [] })), scenario.id);
    const counts: Request[] = [];
    page.on('request', request => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/event' && request.url().startsWith(BASE)) counts.push(request);
    });
    // The page opens on a finished run, seen before; the launch's page finds the new run already open.
    let launched = false;
    await page.route('**/setup', route => { launched = true; return route.fulfill({ json: { redirect: '/sim', runKey: 'fixture-again' } }); });
    await page.route('**/events', route => {
      const frames: Array<[string, unknown]> = [
        ['connected', {}], ['active_scenario', { id: scenario.id, runKey: launched ? 'fixture-again' : 'fixture-first' }],
        ['sim', { type: 'turn_done', leader: 'Fixture leader', turn: 1, data: { title: 'one', _cost: { totalTokens: 900, totalCostUSD: 0.009, llmCalls: 1 } } }],
        ['complete', {}], ['replay_done', {}],
      ];
      return route.fulfill({
        contentType: 'text/event-stream',
        body: frames.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(''),
      });
    });
    await page.goto('/sim?tab=sim');
    await page.getByRole('button', { name: 'Open run actions menu', exact: true }).click();
    const again = page.getByRole('menuitem', { name: /^Run again with seed\+1/ });
    await expect(again).toBeVisible();
    await again.click();
    const run = () => namedPosts({ vendor: [], counts, fonts: [] }, 0)
      .filter(event => /^simulation_(started|finished|failed)$/.test(event.n)).map(event => event.n);
    await expect.poll(run).toEqual(['simulation_started', 'simulation_finished']);
    await page.waitForTimeout(SETTLE_MS);
    expect(run()).toEqual(['simulation_started', 'simulation_finished']);
  } finally {
    await context.close();
  }
});
