import { checkedFirstScreenEvent, checkedRunEvent, countedPageOf, type FirstScreenEventName, type RunEventName } from '../../../analytics/first-screen-events.js';

type Purpose = 'count' | 'measure' | 'record';

interface AnalyticsPage extends Window {
  paracosmConsent?: {
    allows?: (purpose: Purpose) => unknown;
    capturePostHog?: (name: string, fields: Record<string, string | number>) => void;
  };
  gtag?: (...args: unknown[]) => void;
  clarity?: (...args: unknown[]) => void;
}

interface Delivery {
  name: string;
  fields: Record<string, string | number>;
  count: boolean;
  record: boolean;
  dashboard?: boolean;
  countPath?: '/' | '/sim' | '/404' | '/digital-twin';
  measure?: boolean;
}

function allows(page: AnalyticsPage, purpose: Purpose): boolean {
  try {
    return page.paracosmConsent?.allows?.(purpose) === true;
  } catch {
    return false;
  }
}

/** Delivers already checked fields under the site's current consent choices. */
export function deliverEvent(event: Delivery, w?: Window): void {
  const target = w ?? (typeof window === 'undefined' ? undefined : window);
  if (!target) return;
  const page: AnalyticsPage = target;
  const { name, fields, count, record } = event;

  if (count && allows(page, 'count')) {
    try {
      void page.fetch('/api/event', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        keepalive: true,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        body: JSON.stringify({ n: name, u: event.countPath ?? '/sim', p: fields }),
      }).catch(() => {});
    } catch {
      // The site count is optional.
    }
  }

  if (event.measure !== false && allows(page, 'measure')) {
    try {
      const params = event.dashboard || count ? {
        ...fields,
        page_location: page.location.origin + '/sim',
        page_title: 'Simulate one scenario side by side under different leaders | Paracosm',
        page_referrer: '',
      } : forgePageContext(page, fields);
      page.gtag?.('event', name, params);
    } catch {
      // A vendor failure leaves the action and other destinations working.
    }
    try {
      page.paracosmConsent?.capturePostHog?.(name, fields);
    } catch {
      // Measurement is optional.
    }
  }

  if (record && allows(page, 'record')) {
    try {
      // Clarity's custom events take only a name. Numeric tags are scoped
      // to the recording and leave the event name available for filtering.
      for (const [field, value] of Object.entries(fields)) {
        if (typeof value === 'number') page.clarity?.('set', name + '_' + field, String(value));
      }
      page.clarity?.('event', name);
    } catch {
      // Recording is optional.
    }
  }
}

function forgePageContext(page: Window, fields: Record<string, string | number>): Record<string, string | number> {
  try {
    const { origin, pathname } = page.location;
    if (typeof origin === 'string' && typeof pathname === 'string') {
      if (pathname === '/sim' || pathname.startsWith('/sim/')) {
        return { ...fields, page_location: origin + '/sim', page_referrer: '' };
      }
      return { ...fields, page_location: origin + pathname };
    }
  } catch {
    // Preserve the forge event's fields when the page address is unavailable.
  }
  return fields;
}

/** Validates and sends a first-screen event for each allowed purpose. */
export function sendEvent(name: FirstScreenEventName, fields: Readonly<Record<string, string>>, w?: Window): void {
  const checked = checkedFirstScreenEvent(name, fields);
  if (checked) deliverEvent({ ...checked, dashboard: countedPageOf(checked.name) === '/sim', countPath: countedPageOf(checked.name) }, w);
}

/**
 * A saved run's spend, read from its session's meta (GET /sessions/:id):
 * its total cost in dollars (`totalCostUSD`, or `costUSD` as the examples
 * list names it) and its tokens (`totalTokens`) where the meta holds them.
 * A replay's frames carry no cost of their own, so its event takes these.
 * Any other field of the meta, its seed text and title among them, is never
 * read.
 */
export function savedRunUsage(meta: unknown): { totalCostUSD?: number; totalTokens?: number } {
  if (typeof meta !== 'object' || meta === null) return {};
  const field = (key: string): unknown => Object.getOwnPropertyDescriptor(meta, key)?.value;
  const usage: { totalCostUSD?: number; totalTokens?: number } = {};
  const cost = [field('totalCostUSD'), field('costUSD')].find(value => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  if (typeof cost === 'number') usage.totalCostUSD = cost;
  const tokens = field('totalTokens');
  if (typeof tokens === 'number' && Number.isSafeInteger(tokens) && tokens >= 0) usage.totalTokens = tokens;
  return usage;
}

/** Sends a run action using only elapsed milliseconds and reported usage totals. */
export function sendRunEvent(
  name: RunEventName,
  durationMs: number,
  usage?: { totalCostUSD?: number; totalTokens?: number },
): void {
  const checked = checkedRunEvent(name, {
    count: 1,
    duration_ms: Math.max(0, Math.round(durationMs)),
    ...(usage?.totalCostUSD !== undefined && { cost_usd: usage.totalCostUSD }),
    ...(usage?.totalTokens !== undefined && { tokens: usage.totalTokens }),
  });
  if (checked) deliverEvent({ ...checked, dashboard: true });
}
