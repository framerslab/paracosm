/**
 * The answers the server writes into the page it sends (`#boot-answers`,
 * src/dashboard/src/earlyAnswers.ts), taken out of it, for a spec that
 * answers the page's reads itself: with them in, a view draws from the page
 * and may ask for nothing, so a read the spec holds or changes is never made.
 */
import type { Page } from '@playwright/test';

/** From here on `page` opens the dashboard with none of the server's answers in it. */
export async function withoutBootAnswers(page: Page): Promise<void> {
  await page.route(url => url.pathname === '/sim' || url.pathname.startsWith('/sim/'), async route => {
    if (route.request().resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    const body = await response.text();
    await route.fulfill({ response, body: body.replace(/<script\b[^>]*\bid="boot-answers"[^>]*>[\s\S]*?<\/script>/, '') });
  });
}

/** Holds every read of `paths` until the returned function lets them go. */
export async function holdReads(page: Page, ...paths: string[]): Promise<() => void> {
  let release: () => void = () => undefined;
  const held = new Promise<void>(done => { release = done; });
  await page.route(url => paths.includes(url.pathname), async route => {
    await held;
    await route.fallback();
  });
  return release;
}

/** Where each of `selectors` stands and how large it is, rounded to a px; null for one that is not there. */
export function boxesOf(page: Page, selectors: Readonly<Record<string, string>>): Promise<Record<string, [number, number, number, number] | null>> {
  return page.evaluate(wanted => Object.fromEntries(Object.entries(wanted).map(([name, selector]) => {
    const box = document.querySelector(selector)?.getBoundingClientRect();
    return [name, box ? [Math.round(box.left), Math.round(box.top), Math.round(box.width), Math.round(box.height)] : null];
  })), selectors);
}
