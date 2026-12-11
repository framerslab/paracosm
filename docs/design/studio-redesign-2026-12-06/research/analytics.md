# What visitors do on Studio's Author tab today: the analytics read

Round: Studio's Author tab (`/sim?tab=studio`), 2026-12-06 round, written 2026-12-08 from the code at master 3b3ea61. Read only and in aggregate; no id, address or typed word is in this file.

## Where it is measured

| Layer | Measures this screen? | How |
|---|---|---|
| The site's cookieless page count | No | Studio sits inside `/sim`. The count drops the query string, so a page view does not tell Studio from Run. |
| The dashboard's named events (`src/analytics/first-screen-events.ts`) | One event | `tab_change` with `to: studio`, sent when the tab is pressed (`src/dashboard/src/App.tsx` line 399). Nothing inside the tab sends an event: no file dropped, no saved run opened, no bundle read. No file under `src/dashboard/src/components/studio/` or `components/settings/` calls `sendEvent`, so Settings' scenario editor is not measured either. |
| Google Analytics 4 and PostHog | Only for a visitor who allowed measurement | The same layer the Chat round describes (`../../chat-redesign-2026-12-06/research/analytics.md`). After a yes to measurement both receive the dashboard's named events, `tab_change` among them. |
| Microsoft Clarity recordings | Only for a visitor who allowed recordings | The same layer the Chat round describes: page text masked, `tab_change` declared with no recording tag. |

## The figures

**Not read for this round.** The site's count is the shared self-hosted Plausible. The team sheet holds no key for its stats API, and reading its dashboard needs a browser login. That login is not the live site, and on the day of this round every session on this Mac was told to open no new browser. Two days earlier the Chat round read Chat's arrivals on the same count: fewer than twenty in 30 days, every one on a desktop and each moving on within seconds (`../../chat-redesign-2026-12-06/research/analytics.md`). Studio's arrivals were not recorded in that read.

| Question | Figure | Note |
|---|---|---|
| How many visits open Studio? | not read | `tab_change` with `to: studio` exists and can be read on the count |
| What do they do on the tab? | not measured | no event exists |
| How many open a saved run here? | not measured | no event exists |
| How many edit a scenario in Settings? | not measured | no event exists |

## What it means for this round

- No figure decides a feature here. The round decides from the code, the live captures, the personas and the competitors, and `../DECISIONS.md` says so.
- One fact of the live screen explains the most: a visitor who arrives holding no saved run finds a drop zone and one key, and nothing else to do (`../live/studio-1440-dark.png`). A scenario file dropped there is refused with "This JSON is not a run or a bundle of runs." (`StudioTab.tsx` line 91).

## Events the build adds

Issue #453 asks for named events on Create, Save, Run and Download. Every event goes through `sendEvent` and the fixed list in `src/analytics/first-screen-events.ts`, declared as `rule(false, fields)` like `tab_change`. Each goes to the site's count under the count purpose, and to Google Analytics 4 and PostHog under the measure purpose. Its name is never sent to a recording. The fields carry fixed values only: no title, no id, no typed word, no file name. Recordings of this screen stay masked, since the page keeps `data-clarity-mask` on its body.

| Control | Event | Fields (fixed values) |
|---|---|---|
| The Author tab comes into view, by any way in | `studio_arrive` | `from`: tab, address, history, edit |
| A scenario opened in the creator: a row of Start from, a dropped or chosen scenario file, a row of Your scenarios, or "Edit this scenario" from Watch, Reports, Run or Settings | `studio_create` | `from`: blank, template, builtin, file, yours, watch, reports, run, settings |
| A file dropped or chosen on the tab | `studio_file_open` | `kind`: scenario, run, bundle, refused |
| Save pressed | `studio_save` | `result`: saved, refused_size, refused_limit, offline, failed |
| Run pressed | `studio_run` | `result`: opened, prepared, refused_limit, failed; `key`: host, own, server |
| Download pressed | `studio_download` | `result`: downloaded, failed |
| Copy link pressed | `studio_copy_link` | `result`: copied, refused |
| The view switch | `studio_view` | `to`: form, both, json, preview |
| Run accepts the run of the scenario Studio handed it | `studio_run_started` | `key`: host, own, server |

`studio_run` with `result: prepared` means the scenario was prepared on this press and the Run tab opened. `opened` means it was prepared earlier and the Run tab opened at once.

`studio_arrive` counts arrivals, which `tab_change` does not: `tab_change` is sent from the frame's tab row alone (`changeFrameTab`, `src/dashboard/src/App.tsx` line 399), while the tab also opens from an address (`?tab=studio`, read by `src/dashboard/src/tab-routing.ts`), from the back and forward keys and from Edit this scenario. It is sent once each time the Author tab comes into view: `tab` for the frame's tab row, `address` for a load or reload of an address on the tab (a bookmark, a typed or pasted address, a copied creator address), `history` for the back or forward key, `edit` for Edit this scenario from Watch, Reports, Run or Settings. A change inside the tab, a re-render or a change of view sends none.

`studio_run_started` says that the run Studio handed over is the one that started, which `run_started` cannot: `run_started` carries `key` alone, names no scenario and is not sent when the server's own key pays (`src/dashboard/src/components/quickstart/first-screen/StartBand.tsx` line 640). When Run opens from Studio, the page keeps the scenario's id in this tab's sessionStorage, never sent anywhere. When Run accepts a run (StartBand's `onAccepted`, line 637) and its scenario is that id, the page sends `studio_run_started` once with the key that pays and clears the id. Choosing another scenario on Run, or an accepted run of another scenario, clears it and sends nothing.

## The figures this change should move

| Figure | Before | Read again |
|---|---|---|
| Of the visitors who open Studio, the share who open a scenario in the creator: unique visitors with `studio_create` over unique visitors with `studio_arrive` | Zero by construction: the tab holds no creator today. `studio_arrive` ships with build step 3, the first step a visitor sees, so the base is read from then. `tab_change` to studio is read for the 14 days before as a reference only and labelled tab presses alone, a smaller population than arrivals; it is never the base of the share. Under about twenty visitors a figure is marked small; no step waits for it | 14 days after the creator is live (build step 4), the same number of days before and after set side by side |
| Of the visitors who open a scenario in the creator, the share who start a run of it: unique visitors with `studio_run_started` over unique visitors with `studio_create` | Does not exist | 14 days after Run on the creator is live (build step 9), read beside the first figure |

Both figures count unique visitors for each event, as Plausible reports them for a goal on the site's count. They are the hosted demo's alone: the site's count is sent only in hosted_demo mode (`siteAnalytics`, `src/server/server-app.ts` line 955), so a self-hosted server sends no event to it; `studio_run_started` carries `server` among its keys so that no accepted run is left out by the key that pays. Google Analytics 4 and PostHog give the same for the visitors who allowed measurement. A cell under about twenty visitors is marked small, and no "improved" is written on it.
