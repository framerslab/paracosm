# Decisions: Library, the runs a visitor can open (round of 2026-12-06)

Screen: `/sim?tab=library`, framerslab/paracosm. Spec answered: the body of issue #510. Written 2026-12-08 from the code at master 3b3ea61, the live captures in `live/` and the research in `research/`. The feature list is [`FEATURES.md`](FEATURES.md).

**Where this round stands.** What the screen holds is decided: every feature, control, state and word, the layouts at four widths, the readability figures and the acceptance steps. **The look is not decided, because no picture of this round has been drawn.** Both drawing engines were at their plan limits on the day (see "The picture round"). The prompts are written and wait for the first engine back; until its pictures are drawn, measured and judged, nothing in this file picks a direction, and no picture is shown as picked.

## What is built today

- `src/dashboard/src/components/library/LibraryTab.tsx` composes the tab: a heading "Library" set in capitals in the accent, a Gallery and Table switch with Gallery first, `SavedRuns`, the figures strip, the search field, the filter row, a recently viewed strip, the gallery or the table, and the run's dialog. A second dialog, `CompareModal`, opens over it for a submission's leaders.
- `SavedRuns.tsx` lists the server's saved replays under "Saved runs" (or "No saved runs yet.") and the browser's own kept runs under "Kept in this browser", with Restore and "Clear this list". These stand above the figures as two lists apart from the run records.
- `HeroStatsStrip.tsx` draws five boxes, Runs, Spent, Avg / run, Total time and Replay match. Measured on the live screen: labels 11 px in capitals, values 24 px (`research/live-measures.json`). On a first visit they read 0, $0.00, $0.00, 0.0s and n/a.
- `SearchBar.tsx` and `FilterChips.tsx` with `AddFilterPopover.tsx`: a search over scenario, leader and archetype, and a dashed "+ Filter" key at 10 px that opens Mode, Scenario and Leader. The scenario and leader lists are built from the page in view.
- `RunTable.tsx`: one row a leader record with Scenario, Mode, Leader, Cost, Time and Started. Plain headers, no sort, no pager. `RunGallery.tsx`: cards, a submission's leaders grouped into one card, with "‹ Prev", "page 1 of 1" and "Next ›" and an offset in the address.
- `EmptyState.tsx`: a glyph, "No runs in your library yet.", "Try one of these to get started:" and three links.
- `RunDetailDrawer.tsx`: a dialog over a backdrop that holds focus, with Replay (its result reads "Kernel deterministic" or "Diverged at"), a share link, three downloads, the swarm and the report.
- The server: `GET /api/v1/runs` takes search, mode, scenario, leader, limit and offset and orders by the day made, newest first (`src/server/routes/platform-api.ts`, `src/server/stores/sqlite-run-history.ts` line 366). `GET /api/v1/runs/aggregate` gives the five figures. No route removes one run. `GET /sessions` listed no stored run to a new visitor on 2026-12-08, so a first visit has nothing to open.

**What the live look does well.** The frame is calm and the product's own: warm parchment and warm near-black grounds, Inter under the header's JetBrains Mono marks, one amber underline for where you are. The search field is wide and plain. The four totals it shows (runs, spent, average, time) are the right four. The address already carries the list's state, the view and the open run. The gallery already treats a submission's leaders as one run. This round keeps all of that and finishes it; nothing of the brand is replaced.

## What visitors do today

Not measured for this screen. The site's count tells Library from the other tabs only by one event, `tab_change` to library, and that count was not read for this round; the last read of the tabs (2026-12-04, for the Chat round) found them nearly unvisited. So no figure decides a feature here. The record is `research/analytics.md`, with the events the build sends and the two figures this change should move.

## Comparisons the live screens make, and what this round does with each

| Live view | What it compares, and its cap | This round |
|---|---|---|
| A submission's card in the gallery, "Compare" (`BundleCard.tsx` to `CompareModal.tsx`) | The leaders of one submission: every leader's trajectory overlaid in one chart, and one cell a leader with its own line. No cap on leaders | Kept, moved out of its dialog into the run's panel (feature 10). At 300 leaders the cells are the field of feature 9 |
| Pinned leaders (`PinnedDiffPanel.tsx`, `usePinnedRuns.ts`) | Up to 3 leaders side by side on five measures: fingerprint, timeline, decision rationale, metric trajectory, swarm. A fourth pin gives up the oldest, silently | Kept at 3, and the screen now says so: "Showing the 3 most recently pinned." (feature 10) |
| The table's rows | Cost, time and day of leader records, read down a column that cannot be sorted | Beaten: one row a run, six columns, each sortable both ways (features 1 and 3) |
| Two runs made at different times | Not possible today | Added: two runs side by side from the list, each figure beside the other's; one at a time on a phone with the other's figure under each (feature 10) |
| The recently viewed strip | The last 5 opened runs as cards | Cut (see the cut table); the open run is marked in the list and lives in the address |

No comparison the live screen makes is lost.

## The cut

Each block, control and sentence of today's screen, and what becomes of it.

| Today | Verdict | Reason |
|---|---|---|
| The heading "LIBRARY" in capitals in the accent | Kept, reset | "Library" in sentence case in the ink; no word of the screen is in capitals |
| "Saved runs" and "No saved runs yet." | Merged | Into the one table; a second sentence saying the same as the empty box confused a careful reader (SIMULATED) |
| "Kept in this browser", Restore, "Clear this list" | Merged | Rows of the same table; Watch restores; Delete removes one run; where a run is kept is a line in its panel (feature 12) |
| Five figure boxes | Merged into one line of four | The issue's spec; the boxes took the first third of the screen and showed zeros |
| The "Replay match" total | Cut | No quote asks for it; each run's own Replay result stays in its panel |
| Figures at zero on a first visit | Cut | Nothing to total; a money figure with no run read as a page that charges (SIMULATED) |
| The search field | Kept | With its words fitted to the phone |
| The "⌘K" hint box | Cut as a box | The shortcut stays; a 10 px boxed hint is under the size floor |
| "+ Filter" and its popover of Mode, Scenario, Leader | Cut and replaced | By the date range and one scenario filter in the control row; the search covers leaders; the kinds of run are the engine's names |
| Gallery as the first view | Moved | Table is the default (the issue's spec); Gallery is the second view on the same order and pager |
| Open, Replay and Share keys on every card and row | Cut from the list | A row is one target; the keys live in the run's panel, once |
| The mode badge in capitals on cards and rows | Cut | The engine's own word, in capitals; nobody asked what kind a run is |
| "‹ Prev", "page 1 of 1", "Next ›" on the gallery only | Replaced | By the full pager under both views (feature 6) |
| The dashed empty box, its glyph and three links | Cut and replaced | By example runs that open (feature 2); "If there are three buttons on an empty screen, there's really zero." |
| The run's dialog over a backdrop | Replaced | By a panel beside the list; a record never opens in a modal |
| The compare dialog | Replaced | By the comparison in the panel's place |
| The recently viewed strip | Cut | It repeats the list; reopen if the list's events show visitors reopening one run from deep pages |

## The rut, and the structures considered

The page this category always ships is today's live screen: a heading, a row of stat cards, a search box, a grid of cards and an empty box with a glyph and links. Its predictable opposite is a dense grid under a toolbar of chips. The literal reading of the word "library" is shelves, spines and catalogue cards. None of the three is drawn.

Library is a whole screen inside an established world, so the visual system stays fixed (the product's grounds, its two faces, its amber and rust, the shared header) and what varies is the structure. Seven structures were written from what the screen holds; five are briefed for the picture round, in `prompts/r1-*.txt`:

| # | Structure | What a visitor would remember | Briefed |
|---|---|---|---|
| 1 | The live look finished: figures as one line of text, the table taking the screen | Their runs, at once | yes, the bar every other one must beat |
| 2 | Trace rows: the right third of each row is that run's result drawn large, like a recorder's paper | Every run has a shape | yes |
| 3 | A run always open: the list at the left, the open run at the right with its living grids | The colony, beside the list | yes |
| 4 | A day line: runs hang from a line of days down the left edge, the product's turn line stood upright | When they worked, and the gaps | yes |
| 5 | A field of runs: one strip of cells above the table, one cell a run, in the living grid's cell language | The whole library in one glance | yes |
| 6 | Shelves by scenario: one section a scenario | Where each scenario's runs are | no: it breaks under a sort by cost or date, which is the list's main use |
| 7 | A calendar of runs: a month grid with a mark a run | The month | no: it hides cost and outcome, the two things the personas ask for |

The designer's own reading, which ranks nothing because the designer wrote the briefs: structure 3 answers the first visit best (a finished run is on the screen with one example row), and structure 2 gives the list something of its own. The judges decide.

## Decided

| # | Decision | Reason |
|---|---|---|
| 1 | A row is a run, not a leader record, named by its run key (the `bundleId` of a run of two leaders and more, the `runId` of a run of one). The list asks for it with `group=run`; without it GET /api/v1/runs keeps answering one row a leader record, as docs/HTTP_API.md documents | The issue's spec lists "leaders" as one column of a run; a pair as two rows and 300 leaders as 300 rows cannot be scanned. The gallery already groups them. Callers of today's route enumerate leader artifacts by `runId` and keep doing so |
| 2 | Table is the default view, Gallery the second | The issue's spec; in the simulation nobody chose the gallery |
| 3 | Six columns: Scenario, Leaders, Turns, Date, Cost, Outcome. Mode and Time leave the row | The issue's spec; time stays in the figures and the panel |
| 4 | Outcome is written in the product's own report words: "Verdict:", "Ranked first:", "Stopped at turn", "Failed at turn", "No verdict", with the run's trajectory line beside it | Reports already calls a pair's result a verdict and a larger run's a ranking; the screen is simulation software, so no word frames a run as a contest. The line is the record's own values, up to eight, as many as the record holds |
| 5 | A first visit lists the server's example runs as rows, with one sentence on how a visitor's own runs get there; on desktop and wide the first example is open beside them | "Show a finished example, not a blank."; with one example, rows alone would be one row on an empty screen |
| 6 | The figures, the control row and the view switch are not drawn until the visitor has a run | Nothing to total, narrow or switch; it also brings the first screen under two thirds of today's counts |
| 7 | Four figures on one line: runs, spent, the average a run, the total run time; never at zero; they follow the range, the search and the scenario | The issue's spec; "I can't tell where the money goes" asks for totals over a stretch of days |
| 8 | The control row is the search, the date range and the scenario filter. On a phone it is the search and a Filters key | One row from 320 px; a query language and a popover of the engine's words are both avoided |
| 9 | Every column header sorts, descending on the first press and ascending on the next; `sortBy` and `sortOrder` in the address; the default is date, newest first | The issue's spec; "so I can use it to sort out different tests" |
| 10 | Date presets are written to the address as `range`; a custom range as `from` and `to` | An addition to the issue's list of address names: a shared link to "7 days" has to mean the last seven days on the day it is opened, which two fixed dates cannot say |
| 11 | `page` replaces `offset` in the address; 24 runs a page; the pager is not drawn for one page; an old link's offset is read once and rewritten | The issue's spec, and the pager rule every list follows |
| 12 | A run opens in a panel beside the list, never a dialog; on a phone it takes the tab's width with a back key | A record opens in place; the list has to stay in use so a second run can be picked |
| 13 | The panel's keys are Watch, Reports, Compare, Replay, Export, Copy link, Delete. Watch is the one filled key. Replay keeps its name and answers in a sentence | The issue's spec names Replay, Compare, Export and Delete; Watch and Reports are where its step 2 sends a visitor. "Kernel deterministic" is the engine's phrase |
| 14 | Compare picks its second run from the list, with no tick box on every row | Two runs side by side need two presses, not a column of 24 controls |
| 15 | Delete removes one named run after a question whose keys are "Keep it" and "Delete this run", focus on the first, neither coloured as danger | It cannot be undone, so it asks; a state is never told by colour alone |
| 16 | The three lists of today become one table; the panel says where a run is kept; the foot of the list says what "kept for this browser" means | People learn that a site kept their work in the browser after it is gone |
| 17 | The living grid is in the run's panel, drawn by the product's own component from the run's last turn: one grid a leader for a pair, one cell a leader from three up. It is not on gallery cards | The signature stays and carries the run's data; a grid a card would be 24 more requests a page |
| 18 | Every word is sentence case; the phone's strings were fitted at their real sizes before any picture | The search's placeholder and the Filters key's second line did not fit a 390 px screen as first written |
| 19 | Title case for headings and keys, which the interface guidelines ask for, is not followed | The product's own words are sentence case ("Try again", "Go to Run") |

**Not decided.**
- The structure and finish of the screen's look: the picture round decides it.
- The phone's first visit when the server holds one example: rows alone, as the list says, or the first example open in place under its row. Both are briefed (`prompts/r2-first-visit-390-dark.txt` and `prompts/r3-first-visit-390-dark-open.txt`); the pictures and the simulated readers of them decide, and feature 2 is corrected if the second wins.

## What the personas changed

- **A first visit opens onto finished runs.** The first-time visitor's quotes ("Show a finished example, not a blank."; "they have to guess what "done" looks like") made feature 2 the first thing to build, ahead of the table itself.
- **Three links became one sentence with one link.** "If there are three buttons on an empty screen, there's really zero."
- **Cost is a column and a total over a range.** The agent builder's quotes ("Agent runs cost $10+ each and I can't tell where the money goes."; "Sometimes the bill spikes and I genuinely don't know: Which project caused it") put Cost in every row and made the figures follow the date range.
- **Failed and stopped runs are named.** "Failed runs were about a third of spend and they were invisible": Outcome says "Failed at turn 1" and sorts, so they can be found and counted.
- **Delete exists.** "I aggressively clean up failed runs."
- **Each run has a link of its own.** "eventually a link to the W&B run for each of these runs": the open run lives in the address and the panel has Copy link.
- **The screen says where runs are kept.** The quotes about work lost with a browser's data, and Petra Lindahl's simulated walk, made feature 12 and its foot line.
- **A note on a run was asked for and not taken** (see Not taken in the list).

## What the competitors changed

- **Beat** the blank history page (a MiroFish demo's "No simulation runs yet", and today's own screen): feature 2.
- **Take** from Weights & Biases the sort, filter and search directly above a table that is the screen; **avoid** its "large number of columns" and sideways scroll: six fixed columns.
- **Avoid** MLflow's query language as the way to narrow a list; **beat** its "really restricted" comparison with two runs side by side.
- **Take** from Langfuse that cost is a figure on the run.
- **Take** LangSmith's saved and copied filters in Paracosm's own form, the address; **avoid** its lock-in and Neptune's end with a run that exports as a file and a line that says where it is kept.

## What the evidence changed

Each decision beside the real words for and against it. Links and dates are in `research/personas.md` and `research/competitors.md`.

| Decision | For | Against | Rests on |
|---|---|---|---|
| Example runs on a first visit (5) | "Show a finished example, not a blank." (2026-10-19); "a blank screen leaves them wondering what to do" (2026-10-20); "at least try the thing" (2024-07-03) | none found | Real quotes, the first two from builders about their own users |
| The first example open at desktop (5) | none | none | SIMULATED and the designer's reasoning only. First to test on the pictures |
| No figures, controls or switch before a first run (6) | none | none | SIMULATED (five of nine found the zero boxes the loudest thing) and the captures. First to test on the built page |
| One sentence with one link (5) | "If there are three buttons on an empty screen, there's really zero." (2026-10-19) | none found | A real quote, second-hand |
| Six sortable columns (3, 9) | "so I can use it to sort out different tests" (2026-02-10); "hundreds of runs and it is hard to keep them organized" (2026-02-10) | Weights & Biases ships many more columns, pinned and hidden, and its users keep using it | Real quotes; the six are the issue's spec |
| Cost in the row and totals over a range (3, 7, 10) | "Agent runs cost $10+ each and I can't tell where the money goes." (2026-10-06); "Sometimes the bill spikes" (2026-03-22) | none found | Real quotes |
| Outcome in words, failed runs named (4) | "Failed runs were about a third of spend and they were invisible" (2026-08-10) | none found | A real quote |
| Two runs side by side (14) | "comparison between runs is really restricted" (2025-04-15) | In the simulation nobody asked to compare, because the captures held no run. The quote wins | A real quote |
| Delete, one run, asking first (15) | "I aggressively clean up failed runs (unless there's a reason I want to reference it)." (2026-02-10) | The same person deletes "aggressively", which a question on every delete slows. Kept, since the file cannot be brought back; selecting many is under Not taken | A real quote |
| Where a run is kept (16) | "i cleared all my cache and cookies, wiping that data in the local storage too" (2024-02-16) | none found | Real quotes about other sites |
| Export on every run (13) | "LangSmith = vendor lock in of your *data*." (2026-03-04); Neptune's end (2025-12-03) | none found | A real quote and a dated fact |
| Table before Gallery (2) | none | none | The issue's spec and SIMULATED |
| The pager (11) | none by name | none | The list has no upper bound, and the screen does not scroll as a page |
| No note on a run | Against this decision: "an extra argparse flag that just takes in a string I write in, so I can write a tiny note to myself" (2026-02-10) | | A real want, left out; the first thing to reopen |

Nobody quoted is writing about Paracosm. The decisions marked SIMULATED or "none" are the first the pictures and the built page have to test.

## What the review of this round changed

An automated review of the first version of this round (pull request #521, head b3317d2) read the feature list against the server and dashboard code and named fifteen points. Fourteen were checked against the code at master and held; each changed the list as below. The fifteenth is the missing pictures, which this file already records as owed.

| Point | What the code showed | What changed |
|---|---|---|
| Example runs could not open | An admin's save writes a session row and no run record; GET /api/v1/runs/:runId reads only run records, under the visitor's scope | The list's opening names two kinds of row; an example opens from GET /sessions/:id and its replay, with Watch, Reports, Compare and Copy link and no Replay, Export or Delete (features 2, 9, 10) |
| Delete reached every run outside the hosted demo | `runScopeFor` answers "every run" on a local server and under the platform API, which is right for a read | Delete states its reach by mode: the cookie's owner on the hosted demo, the one person's own server locally with a sentence that says so, the admin token under the platform API; a pinned session is never removed (feature 11) |
| Compare could not mix an own run and an example | Examples leave the list once a visitor has a run, and Compare picked only from the list | The control row stays in use while choosing; "Example runs" lists them; Compare is inactive only when both kinds together are one run (feature 10) |
| A server can hold no example | The home page plays its run from a digest the build writes, which seeds no session; the server links to it only when the store holds it | Counts: example runs from 0 (a fresh or local server), 1 on the hosted demo; the empty sentence covers it (feature 2) |
| One run could show as two rows | A browser entry has only a timestamp id; a record learns its session id late or never | The launch's run key is written on each record and on the browser's entry and joins the three (feature 12) |
| Browser-only runs broke the pages and totals | The server pages and sums its own records; rows added in the browser after paging cannot keep a page of 24 or a total | Runs kept in this browser only stand in their own group above the first page; the pager and the figures count the server's runs (features 6, 7, 12) |
| Today's API callers would lose leader rows | GET /api/v1/runs is documented as one row a leader artifact, each with its run id | Grouping is opt-in with `group=run`; the route without it is unchanged (feature 1, decision 1) |
| A day range across a clock change | One UTC offset cannot hold both sides of a change | The address keeps days; the request carries two instants the browser computes for each boundary day (feature 4, with a step on 25 Oct 2026 in London) |
| Reports after a replay is let go | The Reports tab reads a saved session and stops at "not found" when it is gone | Reports shows the report in the panel from the run's file once the replay is gone (feature 9) |
| Delete could leave leaders behind | A run of several leaders is several records sharing a `bundleId` | Delete is addressed by the run key and removes every record, file and the shared replay in one step (feature 11) |
| Visitors arriving by a link were not in the base | `tab_change` is sent only on a tab press | `library_view` is sent when the tab is drawn, however it was reached, and is the base of the first figure |
| Watch and Reports from the panel were not counted | No event names a key pressed in the panel | `library_panel_key` with a fixed list of keys |
| The panel's Replay check used another event's name | `simulation_replayed` is a numeric run event for a saved run played back | `library_run_check` with its result; `simulation_replayed` keeps its meaning |
| A short run's line was named as eight points | The record keeps every point of a run of eight or fewer | The line has as many points as the record holds, and its name says how many; a run with fewer than two draws none (features 1, 8, the prompts) |

## Events

In `research/analytics.md`: `library_view` (the tab drawn, by a press or a link), `library_run_open`, `library_panel_key` (each key of the panel), `library_run_check` (the panel's Replay check) and `library_run_delete`, each with fixed values and sent through `sendEvent`. `simulation_replayed` keeps its meaning, a saved run played back. A sort, a filter or a page change sends none. The two figures the change should move, each read again 14 days after its step is live: of the visitors who open Library (`library_view`), the share who open a run; and of those, the share who press Watch, Reports or Compare in the panel.

Library is an app screen inside `/sim` and not a page a search result opens on, so this round makes no search decision.

## The picture round

**Owed. No picture of this round exists.**

- `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`. Probed on 2026-12-08, again at 12:57 UTC: the tool answered that its usage limit was reached until that time.
- `seat missing: gemini (weekly quota, resets about 2026-12-12 22:07 UTC)`. Probed on 2026-12-08 at 11:00 UTC: every Gemini model of the plan answered "Individual quota reached", and so did the image generator itself when one picture was asked for by hand. No picture came back. Probed again at 12:50 UTC: the same answer, "Resets in 105h16m".
- No keyed image service was used and nothing was bought. A layout written in words or drawn in code is not a design of this screen, so none stands in for the pictures.

What is ready (`prompts/`, each under 2,500 characters with every word quoted, and `PROVENANCE.md` for the references):

1. Round 1, five structures of the full state at 1440 px in the dark look: `r1-d1-live-refined`, `r1-d2-trace-rows`, `r1-d3-run-open`, `r1-d4-day-spine`, `r1-d5-run-field`.
2. Round 2, the picked structure as eight screens: the full state and the first visit, at 1440 and 390 px, dark and light (`r2-*`). They are written on structure 1's treatment, the neutral base; the paragraph that names the structure is swapped for the picked one before drawing.
3. Round 3, the sizes and states the first two do not show: 1,248 runs with the pager at page 7 of 52, a run of 300 leaders open, two runs side by side, the phone's first visit with the example open in place, and the delete question on a phone (`r3-*`).

How it is judged, in this order, when the pictures exist: a cold art director with the pictures and the live captures and nothing else scores appeal, currency and distinctness, and says of each picture whether it beats the live screen, holds at the largest sizes, reads as simulation software and carries the living grid with real data; a cold refuter sees only the leading picture beside the live screen and says whether it is boring, dated or generic, and a yes sends the look back; every picture is measured from its pixels for the readability floor, pass or fail, which ranks nothing; then the same nine simulated people read the leading screens. A picture that does not beat the live screen is not picked. The art director, the refuter and the readers are none of them the session that wrote these briefs.

The contact sheet in `live/contact-sheet.jpg` holds today's four captures, the bar. A contact sheet of the round's own pictures is made when they are drawn.

## Build rules that do not wait for the pictures

- The figures are those of the list's Readability section: body 18 px, every other word 15 px, the ink and the quiet tone from the product's tokens, two faces, two weights, no capitals.
- The tab does not scroll as a page; the table scrolls inside its panel under a header that stays, and the pager stays at the panel's foot. Thin scrollbars.
- Days, times, money and counts are formatted with the browser's locale, in tabular numerals, and a figure does not break from its unit across a line.
- Sheets and the delete question keep their scroll to themselves and clear the phone's safe area at the foot.
- Placeholders end with an ellipsis; working keys read "Replaying…", "Deleting…", "Preparing…".
- The components (keys in every state, fields, edges, type) are written as CSS on the product's own page and judged from CI's captures at 390 and 1,440 px in both looks. No picture is traced to a pixel.

## Seats and engines

- **Research.** One session with search tools (Firecrawl search and scrape, Serper), the public Reddit archive reader for every Reddit quote, and the product's own code and live site. No second agent ran, so the citation check is mechanical (`research/citation-check.md`) and the reactions were simulated by the session that wrote the list (`research/reactions.md`).
- **Drawing.** None: both seats missing, as above.
- **Judging.** None, for want of pictures. The cold seats that judged the Chat round ran on the same plan that is now at its quota.
- **Not run.** The week-long simulation of each person and the panel of forty generated readers: both make paid model calls, and this round made none.

## Skills run

| Skill | Step | What it changed |
|---|---|---|
| product-designer | all | This round: the list, the research files, the prompts, this file |
| The research method's tools (search, scrape, archive reader) | 4 | Every quote and competitor line; three personas named for this screen; ten lessons |
| copywriting | 6 | Six lines: the first-visit sentence and the two Replay results lost a colon reveal; the foot line said "an empty list" where the screen shows examples; the delete sentence took an active verb; a link's name was shortened |
| web-design-guidelines (its bundled rules) | 10 | Placeholders end with an ellipsis; dates and money follow the browser's locale; curly quotes around a quoted search; a Try again key beside the totals error; heading levels named. Title case not followed (decision 19) |
| ui-ux-pro-max (its interface guidance search) | 7 | Nothing: its lines on tables on a phone, empty states, focus under fixed bars and named confirmations agree with the list |
| impeccable (its new-work reference, sections 3 and 4, read only) | 10a | The round varies structure and keeps the visual system fixed; seven structures written, five briefed |
| generating-image-mockups | 11 | Its engine rules shaped the prompts (length, quoted words, three references). No picture drawn: both seats missing |
| The rules read by a second reader, the art director, the refuter, the panel | 10, 11 | Not run: no second agent on the day, and no pictures |

## Build order

The list's "Short today", as steps. Steps 1 to 9 build to the list and do not wait for the pictures; step 10 does.

1. Server: GET /api/v1/runs and its aggregate take `group=run` (one row a run key, with the leaders' run ids, the leader count, turns, summed cost and outcome), `sortBy`, `sortOrder`, `createdFrom` and `createdBefore`, `q`, `scenario` and `page`; without `group` the route answers as today. Each leader record and the browser's entry carry the launch's run key. An end-to-end test first.
2. Feature 2: the pinned sessions listed to every visitor as example rows on a first visit, with the sentence and its link, and opened from the session store (facts, living grids, Watch, Reports, Compare, Copy link); "No example run is stored on this server." where none is pinned; no figure at zero.
3. Feature 1: the table as the default view with six columns, the trajectory line of as many points as the record holds, and the three-line row under 600 px.
4. Feature 7: the four figures on one line, drawn from the first run on, counting the server's runs.
5. Feature 12: the three lists as one table joined by the run key, the group of runs kept in this browser only above the first page, the kept line and the foot line.
6. Features 3, 4, 6 and 5: sort from the headers, the date range (days in the address, instants in the request), the pager and the control row, each with its address names; the test of the issue's checks 2 and 3 lands here.
7. Feature 9: the run's panel beside the list in place of the dialog, with Watch, Reports (in the panel once a replay was let go), Replay, Export and Copy link, each kind of run read from its own store.
8. Feature 11: one run deleted whole after its question, through DELETE /api/v1/runs/by-key/:runKey, whose reach is set by the server's mode and never removes a pinned session.
9. Feature 10, then feature 8: two runs side by side, either of them an example, and the leaders' comparison in the panel's place; the gallery on the shared order and pager. The five events and the docs page land with the step that adds each control.
10. The picture round, when an engine is back: draw, measure and judge rounds 1 to 3; record the pick here. Then the look's components on the built page, read cold from CI's captures at 390 and 1,440 px in both looks beside the live screen.

## Build notes: where the code changed the list

Lines added while steps 1 to 9 were built, each where the code showed the list wrong.

- **Example runs are the pinned sessions and the home page's stored run.** The list reads an example as a session an admin pinned. On the hosted demo the home page's run (session 694fff92) is in the session store unpinned (its GET /sessions/:id answers no `pinned`), so a pinned-only list showed a first visit nothing. `GET /sessions/examples` lists every pinned session and the session the build's replay digest names (`dist/landing-replay.json`, the one the home page already links to) while the store holds it. Its turns, cost and verdict are read from its saved frames, since its record holds no turn count and no cost.
- **A failed load's key reads Retry.** The list writes "Try again" beside "Your runs did not load." and "The example runs did not load."; the dashboard's one loading rule (`src/dashboard/src/components/shared/Loading.tsx`, merged in #515) gives every failed load a Retry key, and the Library keeps it so the product says one thing.
- **A server that keeps its run history private shows its examples.** The run history routes are off by default on a hosted demo (`PARACOSM_ENABLE_RUN_HISTORY_ROUTES`), and the list's request answers 403 there; Library reads that answer as no run of the visitor's and shows the first visit's example runs, which come from the session store, rather than a failure.
- **A filter picks whole runs.** The search, the scenario, the kind and the leader pick the runs one of whose leaders matches, inside the caller's own records, and every leader of such a run is counted in its row and its figures.
- **Steps 5 and 7 land together.** A saved replay that a run record holds is reached through its run's row, and its Watch key and the line that says where it is kept are the panel's. So the one table and the panel in place of the dialog are built in one change, and step 6 comes after them.
- **A saved replay no record holds is a row of its own.** The list assumes every saved replay has records. In the code it need not: an admin's save, a run the CLI saved, a server with its run history off, and a run whose record failed to insert all leave a saved session with no record. Such a session (one `GET /sessions` answers `recorded: false` for) stands at the head of the first page under "Saved replays, N", beside "Kept in this browser only, N". Its panel says "Kept on this server, for this browser."
- **Copy link copies a link anyone can open.** On the hosted demo a Library link to a visitor's own run opens only in that visitor's browser, so Copy link copies the run's saved replay link where it has one, the link the product's share keys already copy, and the run's Library link where it has none. It reuses the product's share note, so a refused or unanswered copy says what the share keys say and leaves the link to copy by hand.
- **Replay answers in a sentence, with the server's place under it.** "The replay differs at turn 2, where morale was 0.12 and is now 0.58." reads the turn and the field from the server's place; the place itself, in full, stands under the sentence, so nothing the server named is cut.
- **Custom days are the browser's own date fields.** From and To are date fields, which a visitor can type into and which open the browser's own calendar, so the screen draws no calendar of its own; a day the field cannot read never leaves it.
- **The pager's arrows are glyphs on a phone.** "Previous" and "Next" as words do not fit one row at 320 px beside the field, Go and "1 of 52"; on a phone the keys show ‹ and ›, and their names stay "Previous page" and "Next page".
- **The pager drops its numbered keys wherever the list is too narrow for them.** Previous, five numbered keys, Next, the field, Go and "Page 7 of 52" need about 760 px; the list is narrower than that between a phone's width and about 800 px, and beside an open run at desktop width. The pager measures its own row: it drops the numbered keys as a phone does, and on a list narrower still takes the phone's row (‹, ›, "7 of 52"), so it stays one row inside the list at every width.
- **The scenario key opens a dialog.** The list names its key a `button` with `aria-haspopup="listbox"`; its popover also holds the Close key every popover has, beside the list of scenarios, so it is a dialog named "Scenario" that holds the `listbox`, and the key says `dialog`, as the date range's and Sort by's keys do.
- **The arrow keys check a preset without applying it.** The presets are a `radiogroup`: Up, Down, Left and Right check the preset they move to and the checked one is the group's one Tab stop, as in any radio group. A preset is applied (the list, the address and the back key follow it) when it is pressed or picked with Enter or Space, so moving through the group does not read the list once a preset or add a back-key entry for each.
- **Beside an open run, Sort by joins the control row.** The list takes the three-line rows when a run is open, so its headers are not drawn; a Sort by key in the row holds the six orders, as the phone's Filters sheet does.
- **Delete's replay and files go first, its records last.** The records and the saved replays live in two stores (`runs.db` and `sessions.db`), which share no transaction. The route refuses the whole run when one record is out of reach, checks every record's file, then deletes the replay they share, then the files, and last every record under the key in one transaction. A delete that stops part way leaves the records that name what is left, so the same delete again finishes it; a file already gone is no failure.
- **A saved replay no record holds is deleted by its id.** The route's key is a run key; when no record holds it, it names a saved replay of the caller's, which is deleted the same way, never a pinned one.
- **The comparison's measures are the row's and the replay's.** Two runs side by side read, for each: scenario, date, leaders, turns, cost, run time, outcome, the run's line, and each colony at the last turn where the run's saved replay is held. These are the figures a row and its replay carry for any scenario; the home page's pair figures are its scenario's own and are not on every run's record.
- **An old link's `bundleId` opens that run.** The bundle dialog is gone from Library; a link that names `bundleId` opens the run of that key, whose panel compares its leaders.
- **An old link to one leader opens that leader.** A `runId` that names a leader's record opens its run on that leader's record in the panel.
- **A link whose run could not be read is not a run missing.** The list names one line for a run gone, "This run is not on this server." A lookup the server did not answer (an error, a dropped connection) says "This run did not load." with Retry, and only an answer that holds no run under the key says the run is not here. On a first visit such a link opens in place of the example a first visit opens by itself.
- **A saved replay counts as its record's once the record links it.** A record that shares only the replay's run key, its link not yet written, leaves the replay a row of its own, so a link that never lands still leaves the replay in reach; the list is read again once the link is written, and the replay then stands in its run's row.
- **A link opens a run the page does not hold.** The list resolves a `runId` against the rows loaded, so a link to an older run, or one a search hides, opened on a guess and said the run was not on the server. `GET /api/v1/runs` takes `runKey` (a run key, or a leader record's id): the panel reads the run whole once the list has answered without it, and a run already open stays open while a search, a filter or a page takes its row off the list.
- **Example runs are listed as the visitor's runs are, without their figures.** With "Example runs" chosen in the scenario filter, the examples follow the search, the range and the order, and their headers sort. The four figures count the visitor's own runs, so they are not drawn while the list shows the examples, and the examples still show when the visitor's own list fails to load.
- **A page holds 24 runs, whatever an old link said.** The address keeps the page alone, so an old link's `limit` and `offset` open the page of 24 that holds its first run, the same after a reload. A page past the last opens the last page and says "There are 52 pages. Showing page 52.", as a jump past the last does.
- **A run still running is not deleted.** The list's Delete assumes a finished run. A run still running, or whose save is under way, would write its records or its replay back after the delete, so the server answers it 409 and the question says "This run is still running or being saved. Delete it once it ends." The replay and the files go before the records, so a delete that stops part way can be asked again; only the run's own output files (`v3-*.json`) in the runs folder are removed.
- **A deleted run leaves the server's memory too.** A finished run the server still holds in memory, for its Watch and its results, is let go once its records are deleted, so `/results?run=` and `/events?run=` answer it as a run unknown, and a tab still showing it is told the run was cleared.
- **A delete that cannot finish removes nothing first.** A store that cannot delete records answers `501 delete_not_supported` before the replay or a file goes. A file the server cannot check (no permission, an I/O error) stops the delete before anything goes and answers `500 delete_failed`, which names no path of the server.
- **Keys pressed in an open popover, sheet or question stay in it.** The Library's window keys (/, Cmd or Ctrl+K, j, k, the arrows, Enter and Escape) skip a key pressed inside an open dialog, so a key on the Filters sheet, a popover's Close or the range's Apply keeps focus where it is. While a delete is asked its keys are disabled, so the question itself holds focus; a delete that fails gives it to Keep it.
- **The questions stack their keys by the window's width.** The Replace and delete questions are drawn over the whole window, outside the Library's size container, so their keys stand one above the other below 600 px of window, not of the Library.
- **A comparison's second run is found as the open run is.** The list resolves `with` against the rows loaded. A second run picked on another page, or a link whose second run the page does not hold, keeps both runs whole: the row it was while a page, a search or a filter takes it away, else the run read from the server by its key. A `with` that names a run on no source opens the first run's panel, and the address drops `with`.
- **The phone's switch tells two runs of one day apart.** It names each run by its date; two runs of one day add the time ("8 Dec 2026, 09:00"), and two of one minute add "first" and "second". The keys move with the arrow keys, Home and End, as a tab list's do.
- **Either column says when its file did not load.** The list names the second column's line, "The second run's file did not load."; the first column says "This run's file did not load.", the panel's own words, and each has its Retry.
- **Compare counts every run, whatever the filters show.** The visitor's own runs are counted by the server across every scenario (`GET /api/v1/runs/scenarios`), so a search that leaves only the open run in view keeps Compare in use, and the second run is found once the search is cleared.
- **A link's second run that did not load stays in the link.** A source that did not answer (the server's lookup, the saved replays, the examples) is not a run missing: the first run's panel stands with "The second run did not load." and Retry, and `with` stays in the address. Only an answer that holds no such run drops `with`, and a second run this browser keeps is looked for once the browser's runs are known.
- **One run named twice is one run.** A link whose `runId` and `with` name the same run (the run, and one of its leader records) opens that run's panel alone, and the address drops `with`.
- **The back key ends the picking of a second run.** The pick belongs to the run open when Compare was pressed; a search or a page while picking keeps it, and the back key ends it, so a row pressed after the back key opens that row.
- **The pager waits for a new list's count.** While the answer to a new search, range, scenario or order has not come, the list before's page count says nothing of the new list, so the pager is not drawn; a page of the same list keeps it, so Next and the page keys keep their place while the next page loads.
- **A run's line is drawn on every card and in every comparison.** The table drops its line under 1,100 px, where its six columns need the width. A card and a comparison have the room at every width, so each draws its own: a card's line fills the card above its words, or 96 px at their left on a phone. A figure that never changes is drawn across the middle.
- **"Show the values" opens rows in the same table.** Beside a run's line, the key sits under the word Trajectory and opens one row a point, so each value stands in its run's column; the shorter of two lines says "No value" past its end, and a run whose record holds no line says "Not recorded". A run's own leaders open a table of one row a leader.
- **The leaders' comparison takes the panel's width and the screen's type.** Its cells, moved from a dialog nearly as wide as the window, were laid out by the window's width and ran past the panel. They now take as many columns as their holder has room for. Its words are 15 px and more in the reading face, its Pin and Open keys 44 px tall, in the panel and in the dialogs on Studio and the Run tab that share them. The panel's facts already say the leaders, the cost and the run time, so the dialog's three figure boxes are not repeated there. Pinned side by side, each leader stands over its own column; one whose file did not load says so on a line of its own.
- **A run of three leaders and more is titled by their count.** The list holds the first two leaders' names alone, so the panel's title reads "Lunar Outpost, 12 leaders", as the row does.
- **Offline, one sentence stands over the list and one in the panel.** The list gives each feature its own offline line; on the screen they are one: the sentence over the rows or cards (what loaded before, or that the server's runs show when back online, or that the examples do), with "inactive while offline" in the name of every control that asks the server. A run's panel names its inactive keys in one line. As the connection returns, the list, the figures, the saved replays, the examples and an open run are read again, with no key to press. A popover, the Filters sheet or the Export menu open as the connection drops closes and does not return by itself; a delete question stays, its Delete inactive.
- **Offline, Watch and Reports of a saved replay are inactive too.** The list names Compare, Replay, Export and Delete. Watch and Reports of a saved replay are links to a page the server sends, which offline would leave the visitor on the browser's own error page. A run only this browser keeps is watched, exported and deleted here, so those keys stay in use.
- **A run read before shows as read.** The last five runs and the last five saved replays a panel read are held in the page, for a read that does not reach the server; nothing is stored in the browser. A run deleted, or one the server no longer has (its answer is "not found" or "gone"), goes from them at once; any other server error leaves the read kept. Every run open as the connection returns is read again, the one read before the drop included, and what it shows stays until the answer comes.
- **Offline, what is not this list's says so or stays away.** Figures read for an earlier search or filter are not shown over the list offline; the sentence over the list stands alone until they are read. A second run a link names beside the open one that was not read says "You are offline. The second run opens when you are back online.", and is read as the connection returns. A pinned leader whose read was under way as the connection dropped is read again once it is back.
- **A refused Replay is counted.** The panel's Replay check has a fourth answer the list did not name: the server refuses a run whose file lacks what a replay needs. `library_run_check` counts it as `refused`.

- **The open example's figures stand under its grids.** The living grids are the Watch tab's own (`WatchGridPanels`, its report layout); the words "Aria Chen's colony at turn 6: 37 of 53 alive" are a list under them.
- **A shortened figure is written in the visitor's own locale.** The list writes "1.2K runs" and "$1.1K"; the figures shorten through `Intl.NumberFormat` in the visitor's locale, as the table's dates and costs do, so a British visitor reads "1.2k runs" and "$1.1k" and an American one "1.2K runs" and "$1.1K". The list's spelling is the en-US one.

## Hand-off

- **To the build:** `FEATURES.md` at this commit, the features of "Short today" in the order above, each with its controls, states, words, layouts, accessibility lines and integration as written. A test that walks each feature's QA steps comes first. The pictures, when they exist, pick a direction; they are never the specification of a component.
- **To QA:** the same file, feature by feature and step by step, on the route in CI and on the live site after the release; every text's size and contrast measured against the Readability section at 320, 390, 768, 1,100 and 1,440 px in both looks; every row one row at 320, 360, 390, 430, 480 and 768 px.

## Where it is built

`src/dashboard/src/components/library/` (`LibraryTab`, `RunTable`, `RunGallery`, `RunCard`, `BundleCard`, `HeroStatsStrip`, `SearchBar`, `FilterChips`, `AddFilterPopover`, `EmptyState`, `SavedRuns`, `RecentlyViewedStrip`, `RunDetailDrawer`, `ReplayPanel`, the hooks beside them), `src/dashboard/src/components/compare/`, `src/server/routes/platform-api.ts`, `src/server/stores/sqlite-run-history.ts`, `src/server/stores/session.ts`, `src/server/services/run-record.ts`, `src/server/server-app.ts` (the `/setup` insert and the sessions routes), `src/dashboard/src/hooks/useLocalHistory.helpers.ts`, `src/analytics/first-screen-events.ts`, `docs/HTTP_API.md`, and `tests-e2e/specs/`.
