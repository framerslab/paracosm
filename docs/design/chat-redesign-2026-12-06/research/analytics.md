# What visitors do on Chat today: the analytics read

Round: Chat (`/sim?tab=chat`), 2026-12-06. Read only and in aggregate; no id, address or typed word is in this file.

## Where it is measured

| Layer | Measures this screen? | How |
|---|---|---|
| The site's cookieless page count | No | Chat sits inside `/sim`; the count drops the query string, so a page view does not tell Chat from Run. |
| The dashboard's named events (`src/analytics/first-screen-events.ts`) | One event | `tab_change` with `to: chat` (line 34 at master 0e98512). Nothing fires inside the tab: not a person chosen, a message sent or an answer read. |
| Session recordings and product analytics | No | None is loaded on `/sim`. |

## The figures

Read on 2026-12-04 for the 30 days before it, and not read again for this round two days later.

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

All through `sendEvent` and the fixed list of events in `src/analytics/first-screen-events.ts`, under the count purpose the visitor allowed, with fixed values only: no name, no id, no typed word.

| Control | Event | Fields (fixed values) |
|---|---|---|
| A person chosen (a row, a ring, a starting row, a link, the other colony's tab) | `chat_person_choose` | `from`: list, grid, find, start, colony, link, watch, reports, viz |
| Send, or a pressed question | `chat_message_send` | `how`: typed, question; `turn`: first, later |
| An answer arrives, stops or fails | `chat_answer` | `result`: answered, stopped, failed, limit_visitor, limit_demo, busy |
| Drew on N events opened | `chat_sources_open` | none |

## The figures this change should move

| Figure | Before | Read again |
|---|---|---|
| Of the visits that open Chat, the share that send a first message (`chat_message_send` with `turn: first` over `tab_change` to chat) | Not measurable: no event. On the example run and on a saved run it is zero by construction, since no person can be chosen there today | 14 days after the build is live, the same number of days before and after set side by side |
| Of the visits that send a message, the share that open an answer's events (`chat_sources_open` over `chat_answer` with `result: answered`) | Does not exist | The same day |

A cell under about twenty events is marked small and no "improved" is written on it.
