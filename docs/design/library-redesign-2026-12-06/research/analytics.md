# What visitors do on Library today: the analytics read

Round: Library (`/sim?tab=library`), 2026-12-06. Read only and in aggregate; no id, address or typed word is in this file.

## Where it is measured

| Layer | Measures this screen? | How |
|---|---|---|
| The site's cookieless page count | No | Library sits inside `/sim`; the count drops the query string, so a page view does not tell Library from Run. |
| The dashboard's named events (`src/analytics/first-screen-events.ts`) | One event | `tab_change` with `to: library` (line 34 at master 3b3ea61). Nothing fires inside the tab: not a run opened, a view switched, a filter set or a page turned. |
| The run events (`RUN_EVENTS`, the same file, lines 61 to 65) | None from this tab | `simulation_replayed` is a numeric run event sent with `sendRunEvent` when a saved run is played back on the Watch tab (`src/dashboard/src/hooks/useSSE.ts`, the `terminal` callback). The Replay key of a run's panel is a different act, a check of the run's file against the engine (`useReplayRun.ts`, a POST to the run's replay route), and sends nothing today. |
| Google Analytics 4, PostHog and Microsoft Clarity | Only for a visitor who allowed them | As the Chat round's read describes (`../../chat-redesign-2026-12-06/research/analytics.md`). Not read for this round. |

## The figures

Not read for this round. The last read of the site's count was made on 2026-12-04 for the 30 days before it, for the Chat round, and found fewer than twenty `tab_change` events to chat, every one from a desktop, each a walk through the tabs. The count of `tab_change` events to library was not taken that day and this session held no reader for the count. So no figure decides a feature here; the round decides from the code, the live captures, the personas and the competitors, and `../DECISIONS.md` says so.

Two facts of the live screen stand in for a figure: a first visit shows five figure boxes reading 0, $0.00, $0.00, 0.0s and n/a, and then a dashed box with three links (`../live/`); and the table view has no sort, no date filter and no pager (`src/dashboard/src/components/library/RunTable.tsx`).

## Events

The issue's spec fixes this: opening, replaying, comparing and deleting a run send events; a sort, a filter or a page change sends none. Each event below goes through `sendEvent` and the fixed list in `src/analytics/first-screen-events.ts`, declared like `tab_change`, with fixed values only: no name, no id, no typed word. None goes through `sendRunEvent`, whose names are the numeric run events.

| Control | Event | Fields (fixed values) |
|---|---|---|
| The Library tab drawn, by a tab press or by an address that opens on it | `library_view` | `from`: tab, link |
| A run opened in the panel | `library_run_open` | `kind`: own, example, browser; `from`: table, gallery, link |
| A key of the open run's panel pressed | `library_panel_key` | `key`: watch, reports, compare, export_json, export_html, export_pdf, copy_link |
| The panel's Replay check answered | `library_run_check` | `result`: same, differs, failed, refused |
| Delete confirmed | `library_run_delete` | `kept`: server, browser |

`library_view` is sent once each time the tab is drawn, from the tab's own mount, so a visitor who lands on `/sim?tab=library` from a shared link is counted as one who opened Library; `tab_change` is sent only when a tab is pressed (`changeFrameTab` in `src/dashboard/src/App.tsx`) so it cannot count the visitors who arrive by a link. `simulation_replayed` keeps its meaning, a saved run played back, and is sent as today when Watch plays a run from the panel. None of the five events exists at master; the build adds them to the fixed list with the step that adds each control.

## The figures this change should move

| Figure | Before | Read again |
|---|---|---|
| Of the visitors who open Library, the share who open a run: unique visitors with `library_run_open` over unique visitors with `library_view` | Zero by construction on a first visit: there is no run to open. Not measured for returning visitors: no event exists | 14 days after the first-visit list is live, the same number of days before and after side by side |
| Of the visitors who open a run, the share who go on from the panel: unique visitors with `library_panel_key` of watch, reports or compare over unique visitors with `library_run_open` | Does not exist | 14 days after the panel is live |

A cell under about twenty visitors is marked small and no "improved" is written on it.
