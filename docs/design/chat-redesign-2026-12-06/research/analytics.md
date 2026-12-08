# What visitors do on Chat today: the analytics read

Round: Chat (`/sim?tab=chat`), 2026-12-06. Read only and in aggregate; no id, address or typed word is in this file.

## Where it is measured

| Layer | Measures this screen? | How |
|---|---|---|
| The site's cookieless page count | No | Chat sits inside `/sim`; the count drops the query string, so a page view does not tell Chat from Run. |
| The dashboard's named events (`src/analytics/first-screen-events.ts`) | One event | `tab_change` with `to: chat` (line 34 at master 0e98512). Nothing fires inside the tab: not a person chosen, a message sent or an answer read. |
| Google Analytics 4 and PostHog | Only for a visitor who allowed measurement | On the hosted demo the server adds the consent bar's script to `/sim` (`withSiteAnalytics`, `src/server/server-app.ts` line 5680). After a yes to measurement it loads both (`loadMeasure`, `assets/consent/consent.js`), reports the page as `/sim` with no query string, and receives the dashboard's named events, `tab_change` among them (`src/dashboard/src/analytics/send.ts` lines 54 to 71). Not read for this round. |
| Microsoft Clarity recordings | Only for a visitor who allowed recordings | Loaded after a yes to recordings (`loadRecord`), with the page's text masked by `data-clarity-mask` on its body (`src/server/site-analytics.ts` line 149), and not while the address carries `find` or `person` (`canRecord`). `tab_change` is declared with no recording tag. Not read for this round. |

Neither measurement nor recordings run under a privacy signal, while an admin token is held, or while the address carries a token or `load` parameter (`thirdPartiesAllowed`).

## The figures

Read on 2026-12-04 for the 30 days before it, from the site's count alone, and not read again for this round two days later.

| Question | Figure | Note |
|---|---|---|
| How many visits open Chat? | Fewer than twenty `tab_change` events to chat in the window | **small**: too few to rank anything |
| On what device? | Every one on a desktop | small |
| What do they do next? | Each went on to another tab within seconds; none of those visits started or watched a run | small; the pattern of a walk through the tabs, not of use |
| Who chooses a person, sends a message, reads an answer? | Not measured | no event exists |

## What it means for this round

- The screen is nearly unvisited and what happens inside it is not measured, so no figure decides a feature here. The round decides from the code, the live captures, the personas and the competitors, and `../DECISIONS.md` says so.
- Two facts of the live screen explain the walk-through better than any figure: with no run the tab shows a sentence and two inactive controls, and on the saved run the home page opens it shows one sentence and no control (`../live/`, `src/dashboard/src/App.tsx` line 1724).
- Every measured visit came from a desktop. The phone layout stays a real layout: the header's menu holds Chat there, and a link from Watch or Reports can open it on any device.

## Events the build adds

All through `sendEvent` and the fixed list of events in `src/analytics/first-screen-events.ts`, each declared as `rule(false, fields)` like `tab_change`: it goes to the site's count under the count purpose and to Google Analytics 4 and PostHog under the measure purpose, and its name is never sent to a recording. Fixed values only: no name, no id, no typed word. Recordings of this screen stay masked, since the page keeps `data-clarity-mask` on its body.

| Control | Event | Fields (fixed values) |
|---|---|---|
| Chat shown, once a page load, the first time it shows (a tab, the address, a link) | `chat_open` | `from`: tab, address, link |
| A person chosen (a row, a ring, a starting row, a link, the other colony's tab) | `chat_person_choose` | `from`: list, grid, find, start, colony, link, watch, reports, viz |
| Send, or a pressed question | `chat_message_send` | `how`: typed, question; `turn`: first, later |
| An answer arrives, stops or fails | `chat_answer` | `result`: answered, stopped, failed, limit_visitor, limit_demo, busy |
| An event's link to Watch pressed (the events stand open for the answer in view, so opening them measures nothing) | `chat_source_follow` | `where`: spine, under, more |

## The figures this change should move

| Figure | Before | Read again |
|---|---|---|
| Of the visitors who open Chat, the share who send a first message: unique visitors with `chat_message_send` and `turn: first` over unique visitors with `chat_open` | Read on today's panel from the day build step 1 adds the events it can send to the day step 2 replaces the panel, on live runs alone, since on the example run and a saved run it is zero by construction (no person can be chosen there today). Under about twenty visitors it is marked small; no step waits for it | 14 days after step 2 is live, the same number of days before and after set side by side |
| Of the visitors who send a message, the share who check an answer against the run: unique visitors with `chat_source_follow` over unique visitors with `chat_message_send` | Does not exist: no answer names its events today | 14 days after step 5 is live, read beside the first figure |

Both figures count unique visitors for each event, as Plausible reports them for a goal on the site's count; Google Analytics 4 and PostHog give the same for the visitors who allowed measurement. A visitor who opens Chat twice, or opens it from the address with no tab press, counts once. A cell under about twenty visitors is marked small and no "improved" is written on it.
