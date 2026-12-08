# What visitors do today: the analytics read for /digital-twin

Round: the new `/digital-twin` page, 2026-12-08. Read only and in aggregate; no id, address or typed word is in this file.

## Where it will be measured

The page does not exist, so nothing counts it today. What exists around it, read from the code at master 3b3ea61:

| Layer | Measures this page today? | How |
|---|---|---|
| The site's cookieless page count | No: the address answers 404 | Counted pages are read from `SITE_PAGE_PATHS` (`src/server/site-pages.ts`, `src/server/site-analytics.ts` line 42). Adding the page to that record makes `/digital-twin` its own counted path, as `/about` and `/faq` are |
| Named events (`src/analytics/first-screen-events.ts`) | No event names this page | The landing page's `lp_demo_open` (line 42; `from`: hero, header, closing, replay, replay_scenario, scenario, size, whatif) and `lp_copy` (line 46; `what`: install, example, fork; `result`: copied, refused) are the events for a demo key and a copy key. Both are counted as the landing page's (`countedPageOf`, line 112) |
| The Run tab's Digital twin section | One event | `mk_tab` with `to: twin` (line 36). `mk_start` holds `tab: simulation` alone (line 40), so a started twin run is not told from any other |
| Google Analytics 4, PostHog, Microsoft Clarity | Only after a visitor's yes, as on every page of the site | The consent bar's script (`assets/consent/`); not read for this round |

## The figures

None was read for this round. This unit holds no reader for the site's count, Search Console or Bing Webmaster Tools, and a page that does not exist has no figures of its own. What would have been read, and is the first thing the next round reads:

| Question | Where | State |
|---|---|---|
| How many visits open the Digital twin tab (`mk_tab`, `to: twin`), and from which page? | the site's count, 30 days | not read |
| Which non-branded queries reach the site, and does "digital twin" appear among them? | Search Console, the branded queries filter | not read |
| Which phrases do AI answers use when they fetch the site? | Bing Webmaster Tools, AI Performance | not read |
| Where do visits to `/about` and `/faq` come from, and on what device? | the site's count | not read |

One fact stands in for a figure. On 2026-12-08 the six queries this page is written for were run through Google (`competitors.md`, "How the pages were found"), and no page of this site was on any of the six first pages read. The page starts from no search position.

## What it means for this round

- No figure decides a feature here. The round decides from the code, the live captures, the personas and the competitors, and `../DECISIONS.md` says so.
- The order of the two keys follows the product file's first-time visitor ("at least try the thing") and the home page's own order (the run key, then the install line, `../live/home-1440-light.png`), not a count of presses.

## Events the build adds

The spec asks for the site's existing events with a new `from` value only when the allow-list and its tests change together. So:

| Control | Event | Fields (fixed values) | Counted as | Purpose |
|---|---|---|---|---|
| The page shown | the page view of `/digital-twin` | none | `/digital-twin`, through `SITE_PAGE_PATHS` | count |
| "Open the Digital twin tab", first screen | `lp_demo_open` | `from: twin_page` (a new value: added to line 43 and its tests in the same change) | the page that sent it | count; measure after a yes |
| "Open the Digital twin tab", closing line | `lp_demo_open` | `from: twin_page_closing` (new, the same change) | the page that sent it | count; measure after a yes |
| Copy, the install line | `lp_copy` | `what: install`; `result: copied` or `refused` | the page that sent it | count; measure after a yes |
| Copy, the request or the TypeScript example | `lp_copy` | `what: example`; `result: copied` or `refused` | the page that sent it | count; measure after a yes |
| Play on the clip | none | | | A press on a clip is not counted on the home page either; adding an event is a change to the allow-list this page does not need |

`countedPageOf` returns `/` for the landing page's events today. Whether the two events sent from this page count under `/digital-twin` or under `/` is the build's first decision in the allow-list's own file; this round asks for `/digital-twin`, so the page's presses can be read apart from the home page's.

No name, id or typed word is sent. Nothing loads before its purpose's yes: the page carries the site's consent bar as `/about` does.

## The figures this change should move

| Figure | Before | Read again |
|---|---|---|
| Of the visitors who open `/digital-twin`, the share who open the Digital twin tab from it: unique visitors with `lp_demo_open` and `from: twin_page` or `twin_page_closing`, over unique visitors to the page | Does not exist: the page is new | 14 days after the page is live; a cell under about twenty visitors is marked small and no "improved" is written on it |
| Visits that arrive on `/digital-twin` from a search engine, and the queries that brought them | Zero: no page of the site ranked for the six queries on 2026-12-08 | 28 days after the page is in the sitemap, from Search Console, beside the same six queries run again |
