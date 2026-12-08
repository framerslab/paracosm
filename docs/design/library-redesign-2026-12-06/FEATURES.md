# FEATURES: Library, the runs a visitor can open (round of 2026-12-06)

Route: /sim?tab=library
Repository: framerslab/paracosm
Decided by: the product designer of this round, 2026-12-08, from the code at master 3b3ea61, the live captures in `live/` and the research in `research/`
Owner's words: none in this file; the spec this list answers is the body of issue #510
Pays for: Paracosm sells no plan. A run on the hosted demo is paid by the host's key within its daily allowance, and a visitor who brings their own model key in Settings pays their provider for each run. The person who pays is that visitor, and what they need from this screen is to know what they bought: every run they made, what it was, when, what it cost and how it came out, found again in seconds, opened where it stands, set beside another, checked by replay, taken away as a file and removed when it was a mistake. Each of those is a feature below or stands under Not taken with its reason, and no state is a dead end. The first use is free: a first visit lists finished example runs that open with no key, and the way to a run of one's own is a link in the sentence beside them, never a step in front of them.
Short today: 2, 1, 7, 12, 3, 4, 6, 5, 9, 11, 10, 8
Personas: returning run keeper (the runs table of Weights & Biases or MLflow, with a spreadsheet beside it), first-time visitor (demos linked from forums and READMEs), agent builder who watches the bill (Langfuse, LangSmith or their own table of calls) | research/personas.md
Reactions: 9 people on the pictures of today's screen, engine A, 2026-12-08 | research/reactions.md
Competitors read: top Weights & Biases, MLflow, LangSmith, Langfuse; weak a MiroFish demo's blank history page, Neptune, Aim, the spreadsheet beside the tool | research/competitors.md
Counts: runs in the list: minimum 0, typical not known (no figure is read for it), maximum unbounded (the run store keeps every record, "No retention cap", src/server/stores/sqlite-run-history.ts line 11), 24 a page (DEFAULT_LIMIT, src/dashboard/src/components/library/hooks/useRunsList.ts line 18) and at most 500 a request (MAX_LIMIT, src/server/routes/platform-api.ts line 12); example runs: minimum 0 (a fresh or local server pins no session; the home page plays its run from the digest the dashboard's build writes, dist/landing-replay.json, which seeds no session, and the server links to it only when the store holds that session, landingRunHref in src/server/server-app.ts), 1 on the hosted demo (the home page's stored run, session 694fff92, src/dashboard/src/landing/pinned-run.json, saved there by an admin), maximum as many as the server pins (pinned rows stand outside the ring, src/server/stores/session.ts line 166); saved replays one browser keeps on the server: 10 (DEFAULT_MAX_SESSIONS, src/server/stores/session.ts line 43), 50 across all browsers (DEFAULT_MAX_TOTAL_SESSIONS, line 50); runs kept in the browser itself: 5 (DEFAULT_HISTORY_CAP, src/dashboard/src/hooks/useLocalHistory.helpers.ts line 21); leaders a run: minimum 2, typical 2, maximum 300 (MIN_SIMULATION_ACTORS and MAX_SIMULATION_ACTORS, src/cli/sim-config.ts lines 879 and 882; 2 on the host's key, DEMO_EXECUTION.maxActors, line 441); turns a run: minimum 1, typical 6, maximum 100 (MAX_SIMULATION_TURNS, line 890); leaders set side by side in a comparison: 3 (PIN_LIMIT, src/dashboard/src/components/compare/hooks/usePinnedRuns.ts line 15); runs set side by side: 2 on desktop and wide, 1 at a time on a phone

This list states the screen as it is to be built. Each feature's "Exists on master" line says what stands there today, and "Short today" is the build order.

**A row is a run.** One row stands for one run: the scenario, its leaders, its turns, the day it was made, what it cost and how it came out. Today's table lists one row a leader record, so a pair shows as two rows and a run of 300 leaders as 300; the gallery already groups them (`groupRunsByBundle.ts`). The list, its count, its figures and its pager all count runs.

**A run's key.** The server records one row a leader (one RunRecord a finished leader, each with its own `runId`); the leaders of one launch share a `bundleId` when there are two or more (src/server/server-app.ts, the `/setup` handler). A run is therefore named by its run key: the `bundleId` of a run of two leaders and more, or the `runId` of a run of one. Every request of this screen that names a run (open, compare, delete) names it by that key, and every leader record, file and saved replay under it moves together. The launch also mints a key of its own, `launchRunKey`, which the saved replay keeps as `runKey`; the build writes it on each leader record and on the browser's copy so the three stores name one run alike (feature 12).

**Two kinds of row, read from two places.** A visitor's own run is a run record and opens from the run history store. An example run is a saved replay an admin pinned (POST /admin/sessions/save writes a session row and no run record), so it opens from the session store: its facts from GET /sessions/:id and its turns from GET /sessions/:id/replay, read with the reducer the Watch tab uses. Every feature below that opens, compares or plays a run says which it reads for each kind.

**The fixture every picture and test uses.** The example run is the stored run the home page plays (session 694fff92): Mars Genesis, seed 950, 6 turns from 2035, Aria Chen (The Visionary) and Dietrich Voss (The Engineer), saved 18 November 2026, its last recorded cost $0.35 (`_cost.totalCostUSD` 0.3455), its verdict "Dietrich Voss" with the line "Engineer wins on survival and prosperity despite slight morale edge A", its title "B Engineers Mars into Prosperity". Both colonies start from the same 30 people; at turn 6 Aria Chen's lists 53 people, 37 alive, and Dietrich Voss's lists 55, 43 alive. The returning visitor's library holds 16 runs, newest first: 8 Dec 2026 09:14, Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, $0.34, Verdict: Dietrich Voss; 7 Dec 21:40, Mars Genesis, the same pair, 6 turns, $0.31, Verdict: Aria Chen; 6 Dec 16:02, Lunar Outpost, 12 leaders, 8 turns, $2.48, Ranked first: Sarah Lindgren; 5 Dec 11:27, Mars Genesis, the same pair, 3 turns, $0.09, Stopped at turn 3; 4 Dec 19:55, Deep Ocean Station, Ingrid Halvorsen and Takeshi Morimoto, 8 turns, $0.42, Verdict: Takeshi Morimoto; 2 Dec 10:08, Q-Scope Corp, Priya Kapoor and Marcus Reinhardt, 12 turns, $0.58, Verdict: Priya Kapoor; 30 Nov 14:31, Mars Genesis, 40 leaders, 6 turns, $6.20, Ranked first: Dietrich Voss; 28 Nov 08:47, Lunar Outpost, Sarah Lindgren and Raj Patel, 8 turns, $0.41, Verdict: Raj Patel; then eight older runs, each a Mars Genesis pair of 6 turns, of $0.30, $0.33, $0.44, $0.02 (Failed at turn 1), $0.61, $0.32, $0.40 and $0.29. The sixteen costs add up to $13.54, which is $0.85 a run, and the sixteen run times add up to 1 h 45 min. The 7 days preset on 8 December holds the first six runs: $4.22, $0.70 a run, 39 min. The many-runs state holds 1,248 runs, 52 pages of 24, $1.1K spent, $0.88 a run. The largest run has 300 leaders and reads "300 leaders" and "Ranked first: Dietrich Voss". Days, times, money and counts are written here as a reader in the United Kingdom sees them; the built screen formats each with the browser's own locale, and a figure never breaks from its unit across a line.

## Readability
- ink: light #1a1208 on #f0e6d2 14.95:1 (--text-1 on --bg-deep) and in a field #1a1208 on #ffffff 18.52:1 (--text-1 on --bg-input); dark #f5f0e4 on #0a0806 17.58:1 (--text-1 on --bg-deep) and in a field #f5f0e4 on #0e0c0a 17.17:1 (--text-1 on --bg-input)
- quiet tone: light #4a3e2c on #f0e6d2 8.41:1 (--text-3 on --bg-deep) and in a field #4a3e2c on #ffffff 10.41:1; dark #d8ccb0 on #0a0806 12.55:1 (--text-2 on --bg-deep) and in a field #d8ccb0 on #0e0c0a 12.26:1
- glyphs and edges: light key, field, row and panel edge #6a5c44 on #f0e6d2 5.25:1 (--edge-control on --bg-deep), focus ring #6b4700 on #f0e6d2 6.71:1 (--amber on --bg-deep), primary key edge #8e2c0c on #f0e6d2 6.74:1 (--rust on --bg-deep), primary key label #faf6ee on #8e2c0c 7.74:1 (--text-contrast on --rust); dark key, field, row and panel edge #a89878 on #0a0806 7.07:1 (--edge-control on --bg-deep), focus ring #e8b44a on #0a0806 10.53:1 (--amber on --bg-deep), primary key edge #e06530 on #0a0806 5.78:1 (--rust on --bg-deep), primary key label #0a0806 on #e06530 5.78:1 (--text-contrast on --rust)
- accent: light #6b4700 on #f0e6d2 6.71:1 (--amber on --bg-deep); dark #e8b44a on #0a0806 10.53:1 (--amber on --bg-deep); uses: the sorted column's arrow glyph, the 4 px rule down the open run's row, the chosen view's 3 px underline, the focus ring, a run's trajectory line, the wordmark's second half; never running text
- problem colour: none: a problem is written in the ink beside a warning glyph drawn in the accent, so it never rests on colour
- body size: 18 px (--font-read-body)
- other words: 15 px (--font-read)
- smallest: 15 px (--font-read)
- line height: body 1.55, other words 1.4
- line length: body 45 to 72 characters on tablet, desktop and wide (a phone column 288 to 358 px wide holds 30 to 40 characters of 18 px text, the width's own limit)
- faces: Inter, JetBrains Mono (code: a run's id and file name; and the shared frame's short marks in the header)
- weights: 400, 600
- capitals: "PARACOSM", "RUN", "WATCH", "STUDIO", "VISUALIZATION", "LIBRARY", "DOCS", "ABOUT", "MORE"
- first screen: controls 3, text styles 8, rules and boxes 5, colours 6; replaced screen: controls 7, text styles 16, rules and boxes 11, colours 9
- primary action: Watch, the one filled key, in an open run's panel; the list has no filled key
- views: Table (default), Gallery: the two-key switch at the right of the title row, kept in the address as `view=gallery`
- pictures shown: each run's trajectory as a line of up to eight points in its row and on its card, as many as the record holds (a run stopped at turn 3 draws 3, a run with fewer than two draws none), drawn from the record's own values; an open run's colonies as the living grid at the head of its panel, one grid a leader for a pair and one cell a leader from three leaders up; drawn states: empty the example run's two living grids in the open panel beside the example rows, and for a search with no match the table's header over one outlined row, loading rows drawn as outlines at their final height and the figures as outlined blocks at their final width, error the warning glyph beside the sentence that says what failed, above whatever rows did load

Named exceptions, the only three. First, the label on the one filled key, light #faf6ee on #8e2c0c 7.74:1 and dark #0a0806 on #e06530 5.78:1: the product's tokens fix the key's fill and its label pair for every screen (--rust and --text-contrast in src/dashboard/src/theme/tokens.css), so the label is held at that measured figure, never under 4.5:1; a higher figure is reached by tuning --rust once in the tokens for every screen, never on this screen alone. Second, COSM, the wordmark's second half in the accent, a logotype outside the word figure. Third, JetBrains Mono beyond code: the shared frame's short capital marks in the header, which this screen does not set; no sentence, heading, label, figure or key of this screen is set in it, and figures stand in Inter's tabular numerals.

How the first screen was counted. Both counts are of the tab below the shared header, on a first visit at 1440 px. Today: Gallery, Table, the search field, + Filter and three links are 7 controls; 16 text styles are measured in `research/live-measures.json`; the view switch, five figure boxes, the search field, its key hint, the dashed filter key, the dashed empty box and the chosen view's chip are 11 rules and boxes; three grounds, a chip tone, the ink, a quiet tone, a placeholder tone, the accent and the border are 9 colours. Built: the link to the Run tab, the example rows and the open example run are 3 controls (an example a visitor can use counts as one control and one box, whatever it holds); the heading, the sentence, a label, a cell, a quiet second line, a key label, the panel's title and a figure are 8 text styles; the table's header rule, the rows' rules as one, the panel's edge, the panel as the one box and the filled key are 5; the ground, the ink, the quiet tone, the edge, the accent and the primary key's fill with its fixed label are 6 colours. The living grid inside the open example is the live component with its own tile colours, counted with the example. The search, the date range, the scenario filter, the figures row and the view switch are not drawn on a first visit: they join the screen with the visitor's first run.

Both looks are reached by the frame's look switch at the right of the header on every /sim tab; this screen adds no switch of its own, keeps the list's order, range, search, page and open run when the look changes, and every QA step names its look. The dark look's grounds are the product's warm near-black tones, never flat grey. The tab opens with its heading, "Library", in sentence case; no label stands above any heading, and no word of this screen is set in capitals.

The widths. Phone is under 600 px of the tab's width, tablet from 600, desktop from 1,100, wide from 1,440. The tab never scrolls as a page: the title row, the figures row and the control row stay put, the table scrolls inside its own panel under a header that stays, and the pager stays at the panel's foot. Scrollbars are thin (the frame's).

## 1. The runs table
- Exists on master: partial (the table is the second view behind Gallery, lists one row a leader record with Scenario, Mode, Leader, Cost, Time and Started, and has no turns, no outcome and no pager, src/dashboard/src/components/library/RunTable.tsx and LibraryTab.tsx)
- Does: Lists the visitor's runs, one row a run, in six columns: Scenario, Leaders, Turns, Date, Cost, Outcome. It is the default view and takes the screen: its first row starts within the first 30 per cent of the tab's height.
- Wanted by: returning run keeper: "after a few weeks, I always end up with hundreds of runs and forget why I ran half of them" https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/ | agent builder who watches the bill: "Agent runs cost $10+ each and I can't tell where the money goes." https://www.reddit.com/r/LLMDevs/comments/1wythgo/agent_runs_cost_10_each_and_i_cant_tell_where_the/
- Controls:
  - a row: rest; hover (the row's ground one step lighter, a pointer); focus (the ring); open (a 4 px accent rule down its left edge and `aria-current`); pressed or Enter opens the run in the panel (feature 9). The whole row is one target and holds no second control.
  - the Leaders cell: two leaders by name ("Aria Chen, Dietrich Voss"); from three up the count ("12 leaders", "300 leaders"), the names in the panel. A leader's name a model wrote keeps the product's AI-written mark.
  - the Outcome cell: words first, then the run's trajectory line 64 px wide, of as many points as the record holds up to eight (`summaryTrajectory`, src/server/services/run-summary-trajectory.ts, which keeps every point of a run of eight or fewer); a record with fewer than two points draws no line and the words stand alone: "Verdict: Dietrich Voss" for a pair, "Ranked first: Sarah Lindgren" from three leaders up, "Stopped at turn 3", "Failed at turn 1", "No verdict" for a run that ended without one.
  - the Cost cell: "$0.34"; "under $0.01" below a cent; "Not recorded" where the record holds none.
- States:
  - empty: with no run of the visitor's own the table lists the example runs (feature 2); it is never an empty frame.
  - loading: the header row, then six rows drawn as outlines at their final height; rows already shown stay until the new ones arrive.
  - error: "Your runs did not load." beside a warning glyph and a Try again key, above the example rows, which come from another request.
  - offline: "You are offline. The list shows what loaded before; it refreshes when you are back online." above the rows already shown; rows open only if their run was read before.
  - at a limit: the list has none of its own; a page holds 24 runs and the pager carries the rest (feature 6). A run whose replay the server has let go (it keeps the last saved replays of one browser, 10 at master) stays in the list with its record and report, and its panel says so (feature 12).
  - signed out: every visitor: Paracosm has no accounts. The list holds the runs made in this browser, which the server knows by this browser's cookie.
- Integration: the run records through the run history store on @framers/sql-storage-adapter at ^0.9.7 (src/server/stores/sqlite-run-history.ts), read by GET /api/v1/runs with a new parameter `group=run`: with it the list, its `total` and the aggregate count one row a run key, each row carrying the key, its leaders' `runId`s, the leader count, the turns, the summed cost and the outcome; without it the route answers one row a leader record exactly as docs/HTTP_API.md documents, so every caller of today keeps its leader rows. The build adds each run's turns and outcome to its records when the run is stored
- Words: "Library" / "Scenario" / "Leaders" / "Turns" / "Date" / "Cost" / "Outcome" / "12 leaders" / "Verdict: Dietrich Voss" / "Ranked first: Sarah Lindgren" / "Stopped at turn 3" / "Failed at turn 1" / "No verdict" / "under $0.01" / "Not recorded" / "Your runs did not load." / "Try again" / "You are offline. The list shows what loaded before; it refreshes when you are back online."
- Layouts: phone each run is a row of three lines and no column header: the scenario in the ink at 16 px with the date at the right in the quiet tone, the leaders, then turns, cost and outcome on one line in the quiet tone ("6 turns · $0.34 · Verdict: Dietrich Voss"), 88 px tall; tablet the six columns with the trajectory line dropped; desktop the six columns at 56 px a row, Scenario and Leaders and Outcome sharing the free width, Turns 88 px, Date 176 px, Cost 112 px, and when a run is open the list narrows to 44 per cent and takes the phone's three-line rows; wide the same with the list at 40 per cent beside an open run
- Accessibility:
  - contrast: scenario, leaders and outcome #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; column headers, turns, date and cost #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; row edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1; the open row's rule and the trajectory glyph #6b4700 on #f0e6d2 6.71:1 and #e8b44a on #0a0806 10.53:1; ring #6b4700 on #f0e6d2 6.71:1 and #e8b44a on #0a0806 10.53:1. Outcome is always words; the line beside it repeats nothing the words leave out.
  - focus: Tab reaches the first row after the control row, the arrow keys move row to row, Enter opens; the ring is 2 px and the focused row scrolls into view inside the panel, never under the header row or the pager.
  - target size: a row is 88 px tall on a phone and 56 px on desktop, the full width of the list; both over 44 px.
  - reflow: at 320 px the row has no sideways scroll; the scenario and the leaders each cut with an ellipsis on one line and read whole in the panel; the third line, 43 characters at its longest, wraps to a fourth under 390 px and is never cut.
  - text spacing: at 200 per cent text the phone's row grows to five lines and nothing overlaps; with the spacing overrides the cells wrap inside their columns.
  - motion: none: rows appear without movement, and the open row's rule is drawn at once.
  - names and roles: the visible heading "Library" is the tab's `h2` under the page's one `h1`, and an open run's title is an `h3`; a `table` with a caption "Your runs, 16" (the count read from the server); each column header a `columnheader`; each row names itself "Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, 8 December 2026, $0.34, Verdict: Dietrich Voss"; the load, error and offline sentences are `role="status"` and take no focus.
  - media: the trajectory line is `role="img"` named "Trajectory, 8 points, from 0.42 to 0.61" with the run's own count of points and its own first and last values ("Trajectory, 3 points, from 0.42 to 0.37" for the run stopped at turn 3); the row's words carry the outcome without it.
  - errors: "Your runs did not load." stands above the list beside the Try again key; a row whose run is gone says so in its panel (feature 9).
- QA:
  1. Open /sim?tab=library with the 16-run fixture -> the first row reads Mars Genesis, Aria Chen, Dietrich Voss, 6, 8 Dec 2026 09:14, $0.34, Verdict: Dietrich Voss, and its top edge is within the first 30 per cent of the tab's height, 1440 px, light, a visitor with runs
  2. The same at 390 px -> each run is three lines, the first reading "Mars Genesis" and "8 Dec", and no column header shows, 390 px, dark, a visitor with runs
  3. Count the rows against a store of one pair run -> one row, not two, 1440 px, light, a visitor with one run
  4. Open a store holding a run of 300 leaders -> its row reads "300 leaders" and "Ranked first: Dietrich Voss" on one line, 1440 px and 390 px, dark, a visitor with runs
  5. Fail GET /api/v1/runs -> "Your runs did not load." with Try again above the example rows, 1440 px, light, a visitor with runs
  6. Measure every text in the table -> none under 15 px, ink 12:1 or more, other words 7:1 or more, 390 and 1440 px, both looks, a visitor with runs
  7. Set the width to 320, 360, 390, 430, 480 and 768 px -> no sideways scroll at any; from 390 px no row takes a fourth line at 100 per cent text, and at 320 and 360 px the third line wraps once with nothing cut, both looks, a visitor with runs
  8. Request GET /api/v1/runs without `group` against a store of one pair run -> two rows, each with its own runId, as docs/HTTP_API.md documents; with group=run -> one row naming both runIds and `total` 1, 1440 px, light, a visitor with one run
  9. Read the 5 Dec row (stopped at turn 3) and the $0.02 row (failed at turn 1) -> a line of 3 points named "Trajectory, 3 points, …", and no line beside "Failed at turn 1", 1440 px, dark, a visitor with runs
- Competitors: Weights & Biases: "Use the Runs tab to filter, group, and sort your runs", a table that "shows a large number of columns by default" https://docs.coreweave.com/products/wandb/track/project-page | MLflow: a runs table behind a search box https://mlflow.org/docs/latest/ml/search/search-runs/

## 2. Example runs on a first visit
- Exists on master: no (a first visit shows "No saved runs yet.", five figures at zero and a dashed box with three links, src/dashboard/src/components/library/EmptyState.tsx; the server lists no stored run to a new visitor, GET /sessions answered an empty list on 2026-12-08)
- Does: With no run of their own, a visitor sees the server's stored example runs as rows of the same table, each marked "Example run", and one sentence says how their own runs get here. On desktop and wide the first example is open in the panel, so the screen shows what a finished run is.
- Wanted by: first-time visitor: "Show a finished example, not a blank." https://www.indiehackers.com/post/my-dashboards-empty-state-was-the-first-screen-every-new-user-saw-and-it-said-nothing-fNZ1XRtw9Lk6tkLs0aju | SIMULATED: first-time visitor, Maya Brandt and Aiko Tran; returning run keeper, Petra Lindahl
- Controls:
  - an example row: the same states as a row of feature 1; its second line reads "Example run" in the quiet tone.
  - the link in the sentence, "Run tab": rest (underlined, in the ink), hover, focus (the ring); it opens /sim?tab=quickstart.
  - the open example: the panel of feature 9 with Watch, Reports, Compare and Copy link. Replay, Export and Delete are not drawn: an example is a saved replay with no run file on this server, and the replay check and the file both need that file. Close leaves the list alone on the screen, and it stays closed until the visitor opens a row.
- States:
  - empty: the server pins no example run, as on a fresh or local server (Counts): the sentence "Runs you start on the Run tab are kept here." and, under it, "No example run is stored on this server." with the link; the table's header is not drawn, and nothing is open at the right.
  - loading: the sentence, then three outlined rows and an outlined panel at their final sizes.
  - error: "The example runs did not load." beside a warning glyph and Try again; the sentence and its link stay.
  - offline: "You are offline. Example runs load when you are back online." under the sentence.
  - at a limit: none of its own: an example opens with no key and counts against no allowance. The sentence never states the demo's free-run allowance; the Run tab does.
  - signed out: every visitor. Once the visitor has a run of their own the examples leave the list and are reached by the scenario filter's last entry, "Example runs" (feature 5).
- Integration: the stored sessions through the session store on @framers/sql-storage-adapter at ^0.9.7 (src/server/stores/session.ts, its pinned rows), listed by GET /sessions, which on the hosted demo answers a visitor their own saved runs and the pinned ones (src/server/server-app.ts); each row of that answer carries `pinned` (SessionMeta), and a pinned row is an example. An example opens from the same store, never from the run history store: its facts from GET /sessions/:id and its turns, living grids and figures from GET /sessions/:id/replay, read with the Watch tab's reducer; Watch and Reports open it by its session id, as `replay=694fff92`
- Words: "Library" / "Runs you start on the Run tab are kept here. Open one of these to see what a finished run looks like." / "Example run" / "No example run is stored on this server." / "The example runs did not load." / "You are offline. Example runs load when you are back online."
- Layouts: phone the heading, the sentence, then the example rows in the three-line form, nothing open; tablet the same with the six columns; desktop the sentence and the example rows in the left 44 per cent and the first example open at the right; wide the same at 40 and 60 per cent
- Accessibility:
  - contrast: the sentence #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; "Example run" #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; the link's underline edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1
  - focus: the link, then the first example row, then the open panel's keys; opening the tab moves focus nowhere, and the open example takes none.
  - target size: the link's line is 44 px tall on a phone with 12 px of padding above and below; an example row is 88 px.
  - reflow: at 320 px the sentence wraps to five lines and the rows hold their three lines with no sideways scroll.
  - text spacing: at 200 per cent text the sentence and the rows grow downward and the list scrolls inside its panel.
  - motion: none: the example is open when the tab is drawn; nothing slides in.
  - names and roles: the table's caption reads "Example runs, 1" with the server's count; a row names itself "Example run, Mars Genesis, Aria Chen and Dietrich Voss, 6 turns, 18 November 2026, $0.35, Verdict: Dietrich Voss"; the panel is a `region` named by the run's title, not a dialog.
  - media: the open example's living grids carry the text equivalent of feature 9.
  - errors: "The example runs did not load." stands where the rows would, beside Try again.
- QA:
  1. Open /sim?tab=library in a fresh browser -> the heading "Library", the sentence, and a row reading Mars Genesis, Aria Chen, Dietrich Voss, 6, 18 Nov 2026, $0.35, Verdict: Dietrich Voss with "Example run" under the scenario; no figure reads 0, 1440 px, light, a first visit
  2. The same -> the first example is open at the right with its two living grids, 37 of 53 alive and 43 of 55 alive, and the key Watch, 1440 px, dark, a first visit
  3. The same at 390 px -> the sentence, then the example row in three lines; nothing is open; pressing the row opens the run full width, 390 px, light, a first visit
  4. Press Watch in the open example -> the run plays on the Watch tab with no key asked for, 1440 px, light, a first visit
  5. Press "Run tab" in the sentence -> /sim?tab=quickstart opens, 390 px, dark, a first visit
  6. Count the controls, text styles, rules and boxes and colours of the first screen -> 3, 8, 5 and 6 at most, 1440 px, light, a first visit
  7. Pin a session with POST /admin/sessions/save on a server whose run history holds no record of it, then open Library in a fresh browser -> its row opens, the panel draws its two living grids and figures from the saved replay, Watch plays it, and the panel shows no Replay, Export or Delete key, 1440 px, light, a first visit
  8. Open Library on a local server with an empty session store -> "No example run is stored on this server." with the link to the Run tab, no table header and nothing open, 1440 and 390 px, dark, a first visit
- Competitors: a MiroFish demo's history page: "No simulation runs yet" and one key, "Run your first simulation" https://github.com/intercom-archive/gtm-mirofish-demo/blob/main/docs/screenshots/simulations.png | UNVERIFIED: what Weights & Biases, MLflow, LangSmith and Langfuse show a new account

## 3. Sort from the column headers
- Exists on master: no (the headers are plain cells, src/dashboard/src/components/library/RunTable.tsx; the store orders by the day made, newest first, and takes no other order, src/server/stores/sqlite-run-history.ts line 366)
- Does: Each of the six column headers is a button. The first press sorts by that column descending, the next ascending. The order lives in the address, so a reload, the back key and a shared link restore it, and Table and Gallery share it.
- Wanted by: returning run keeper: "so I can use it to sort out different tests" https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kztxh/ | SIMULATED: agent builder, Tomasz Wren
- Controls:
  - a column header: rest (the label in the quiet tone); hover; focus (the ring); sorted descending (the label in the ink with a down arrow glyph in the accent, `aria-sort="descending"`); sorted ascending (an up arrow, `aria-sort="ascending"`). Scenario and Outcome sort by their words, Leaders by the count of leaders, Turns and Cost by their numbers, Date by the day made.
  - Sort by, on a phone: one entry of the Filters sheet (feature 5) listing the six columns; pressing one sorts descending, pressing it again ascending, and its line reads "Date, newest first" or "Date, oldest first" in words for each column. An order other than the default shows in the line of what is set, under the control row.
- States:
  - empty: with one row the headers sort as with many; the order shows in the arrow.
  - loading: the pressed header shows its arrow at once and the rows stay until the new order arrives.
  - error: "The list did not sort. Try again." under the header row; the old order and its arrow return.
  - offline: the same sentence as the table's offline line; the headers are inactive and their name says "inactive while offline".
  - at a limit: none: every run can be ordered; the server sorts through a fixed list of six columns and no other name is accepted.
  - signed out: every visitor; the order is kept in the address, not in an account.
- Integration: GET /api/v1/runs with `sortBy` (scenario, leaders, turns, date, cost, outcome) and `sortOrder` (desc, asc) through the run history store on @framers/sql-storage-adapter at ^0.9.7; the default is date, desc
- Words: "Scenario" / "Leaders" / "Turns" / "Date" / "Cost" / "Outcome" / "Sort by" / "Date, newest first" / "Date, oldest first" / "Cost, highest first" / "Cost, lowest first" / "The list did not sort. Try again."
- Layouts: phone no header row; Sort by sits in the Filters sheet and an order other than the default shows as words in the line of what is set under the control row ("Cost, highest first"); tablet the header row with its buttons; desktop the same, and when a run is open and the list takes the three-line rows the header row gives way to the same Sort by entry; wide as desktop
- Accessibility:
  - contrast: an unsorted header #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; the sorted header #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; the arrow glyph #6b4700 on #f0e6d2 6.71:1 and #e8b44a on #0a0806 10.53:1. The sorted column is told by its arrow and its weight, never by colour alone.
  - focus: the six headers follow the control row in reading order; Enter and Space press; focus stays on the header after the list reorders.
  - target size: a header button is 44 px tall and as wide as its column; a Sort by line in the sheet is 48 px tall.
  - reflow: at 320 px there is no header row to wrap; the sheet's six lines stack.
  - text spacing: at 200 per cent text a header wraps to two lines inside its column and the arrow stays beside the last word.
  - motion: none: the rows are redrawn in place without movement.
  - names and roles: each header is a `button` inside a `columnheader` with `aria-sort`; after a sort a status line says "Sorted by cost, highest first, 16 runs".
  - media: none: the arrow is named by `aria-sort`, not by an image.
  - errors: "The list did not sort. Try again." stands under the header row.
- QA:
  1. Press Cost -> the first row is the $6.20 run, the address holds sortBy=cost and sortOrder=desc, Cost shows a down arrow, 1440 px, light, a visitor with runs
  2. Press Cost again -> the first row is the $0.02 run, the address holds sortOrder=asc, the arrow points up, 1440 px, light, a visitor with runs
  3. Reload, then press the browser's back key -> the order follows the address each time, 1440 px, dark, a visitor with runs
  4. Switch to Gallery -> the first card is the same run as the table's first row, 1440 px, dark, a visitor with runs
  5. Open Filters, press Sort by, press Cost twice -> "Cost, lowest first" and the first row is the $0.02 run, 390 px, light, a visitor with runs
  6. Request sortBy=artifactPath -> the server answers with the default order and the address is corrected to sortBy=date, 1440 px, light, a visitor with runs
- Competitors: Weights & Biases: sorting from the Runs tab, the docs show "Created Timestamp" https://docs.coreweave.com/products/wandb/track/project-page | MLflow: UNVERIFIED: whether its table sorts from headers

## 4. The date range
- Exists on master: no (the list takes search, mode, scenario and leader and no dates, src/dashboard/src/components/library/hooks/useRunsList.ts and src/server/routes/platform-api.ts)
- Does: One control in the control row narrows the list, its count and the figures row to the runs made in a range of days: Today, 7 days, 30 days, 90 days, 12 months, This year, All and Custom. The range lives in the address.
- Wanted by: agent builder who watches the bill: "Sometimes the bill spikes and I genuinely don't know: Which project caused it" https://www.reddit.com/r/LLMDevs/comments/1s0cuh8/anyone_else_getting_unexpected_ai_bills_how_are/ | SIMULATED: agent builder, Tomasz Wren; returning run keeper, Ines Okoro
- Controls:
  - the range key: reads the chosen range ("All", "7 days", "2 Dec to 8 Dec 2026"); rest, hover, focus, open.
  - the list of presets: a popover of eight lines, the chosen one marked with a tick glyph and `aria-checked`; it closes by Escape, a press outside and its Close key, and focus returns to the range key.
  - Custom: two typed day fields, From and To, in the popover with a calendar under them; Apply is inactive until both hold a day; a To before its From swaps them and says "The two days were swapped."
- States:
  - empty: a range with no run: the header row over one outlined row and "No run was made in this range." with the key "Show all runs".
  - loading: the key shows the new range at once; rows and figures stay until the new ones arrive.
  - error: "The range did not apply. Try again." under the control row; the old range returns.
  - offline: the key is inactive and its name says "inactive while offline".
  - at a limit: none: a range can be any days; a day typed in a form the field cannot read stays in the field with "Type a day as 2026-12-08." beside it.
  - signed out: every visitor; the range is kept in the address.
- Integration: the address keeps the preset as `range` (today, 7d, 30d, 90d, 12m, year, all) or a custom range as `from` and `to` (YYYY-MM-DD, local days), so a shared "7 days" means the seven days before the day it is opened. The request never carries a day or an offset: the browser turns the range into two instants, `createdFrom` (the start of its first day) and `createdBefore` (the start of the day after its last), each computed with the browser's own time zone rules for that day, so a range across a clock change holds whole local days. GET /api/v1/runs and GET /api/v1/runs/aggregate take the two instants, both ISO 8601 in UTC, through the run history store on @framers/sql-storage-adapter at ^0.9.7
- Words: "Date range" / "Today" / "7 days" / "30 days" / "90 days" / "12 months" / "This year" / "All" / "Custom" / "From" / "To" / "Apply" / "Close" / "No run was made in this range." / "Show all runs" / "The two days were swapped." / "Type a day as 2026-12-08." / "The range did not apply. Try again."
- Layouts: phone the range is the first entry of the Filters sheet, its eight presets as a full-width list and Custom's two fields stacked; tablet the range key in the control row after the search field; desktop the same, the popover 320 px wide under the key, filling its width and scrolling only downward; wide as desktop
- Accessibility:
  - contrast: the key's words #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; a preset line #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; field labels #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; key and field edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1; the tick glyph #6b4700 on #f0e6d2 6.71:1 and #e8b44a on #0a0806 10.53:1
  - focus: the key opens with Enter, Space or the down arrow; the arrows move through the presets; Tab reaches From, To, the calendar, Apply and Close; Escape closes and returns focus to the key.
  - target size: the key is 44 px tall; each preset line is 48 px; a calendar day is 44 px square on a phone and 36 px on desktop.
  - reflow: at 320 px the sheet's list and the two fields stack with no sideways scroll; the calendar is seven columns of 40 px.
  - text spacing: at 200 per cent text the key grows to two lines and the control row stays one row by giving the search field less width.
  - motion: the popover appears without movement; under reduced motion nothing changes.
  - names and roles: the key is a `button` with `aria-haspopup="dialog"` named "Date range, 7 days"; the presets are a `radiogroup`; the fields are labelled inputs; after a change a status line says "7 days, 6 runs".
  - media: none: the control holds no image or sound.
  - errors: "Type a day as 2026-12-08." stands beside the field it is about; "The range did not apply. Try again." under the control row.
- QA:
  1. Choose 7 days on 8 December 2026 -> six rows, every date from 2 to 8 December, the figures read 6 runs, $4.22 spent, $0.70 a run, 39 min, and the address holds range=7d, 1440 px, light, a visitor with runs
  2. Choose Custom, type 2026-11-28 and 2026-11-30, press Apply -> two rows, the key reads "28 Nov to 30 Nov 2026", the address holds from and to, 1440 px, dark, a visitor with runs
  3. Press Escape with the popover open, then open it and press outside, then press Close -> it closes each time and focus is on the key, 1440 px, light, a visitor with runs
  4. Choose Today with no run made today -> "No run was made in this range." and "Show all runs", which returns the 16, 390 px, light, a visitor with runs
  5. Open the range in the Filters sheet -> eight preset lines 48 px tall, 390 px and 320 px, dark, a visitor with runs
  6. Reload with range=7d in the address -> the six rows and the key reading "7 days", 1440 px, light, a visitor with runs
  7. In a browser set to Europe/London, with runs made at 23:30 on 24 Oct 2026, 00:30 on 25 Oct and 23:30 on 26 Oct local time (the clocks go back on 25 Oct), choose Custom 2026-10-25 to 2026-10-26 -> the 00:30 and the 26 Oct runs are listed and the 24 Oct run is not, and the figures count two runs, 1440 px, light, a visitor with runs
- Competitors: LangSmith: a filter bar whose first dropdown holds default and saved views https://docs.langchain.com/langsmith/filter-traces-in-application | MLflow: dates are typed as a condition on `start_time` in its query language https://mlflow.org/docs/latest/ml/search/search-runs/

## 5. Search and the scenario filter
- Exists on master: partial (the search field and `q` exist, src/dashboard/src/components/library/SearchBar.tsx; the filters are a dashed 10 px "+ Filter" key opening Mode, Scenario and Leader, AddFilterPopover.tsx; the scenario list is built from the page in view only, LibraryTab.tsx)
- Does: One control row above the table: a search field over scenario, leader and archetype, the date range (feature 4) and a scenario filter. On a phone the row is the search field and a Filters key that opens a sheet with the range, the scenario and Sort by.
- Wanted by: returning run keeper: "I got hundreds of runs and it is hard to keep them organized in W&B." https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kxxlv/ | SIMULATED: first-time visitor, Maya Brandt; agent builder, Rin Castell (the dashed "+ Filter" did not read as a control)
- Controls:
  - the search field: empty (the placeholder in the quiet tone); typing (the list follows 300 ms after the last key); filled (a Clear key at its right end); focus (the ring; Cmd K or Ctrl K puts focus here).
  - the scenario filter: a key reading "All scenarios" or the chosen scenario; its list holds every scenario the visitor has run, read from the server and not from the page in view, with the count of runs beside each ("Mars Genesis, 12"), and "Example runs" as its last entry.
  - a filter carried in an old link (`mode`, `leader`): shown as a line under the control row, "Kind: turn-loop" with a Remove key, so no filter acts unseen.
  - Filters, on a phone: a one-line key that reads "Filters", or "Filters, 2" with the count of what is set; what is set stands as one line of words under the control row ("7 days · Mars Genesis · Cost, highest first"), which is not drawn while nothing is set; the sheet closes by Escape, a press outside and its Close key.
  - the placeholder: "Search by scenario, leader or archetype…" from 600 px; on a phone, where the field holds about 27 characters of 15 px text, "Search runs…", with the full words in the field's name.
- States:
  - empty: a search with no match: the header row over one outlined row and "No run matches “voss 2025”." with the key "Clear search".
  - loading: the field keeps the typed words; rows stay until the new ones arrive.
  - error: "The search did not run. Try again." under the control row.
  - offline: the field and the keys are inactive and say "inactive while offline".
  - at a limit: a search holds 200 characters at most; the field stops there and says "A search holds 200 characters."
  - signed out: every visitor; search and scenario are kept in the address as `q` and `scenario`.
- Integration: GET /api/v1/runs with `q` and `scenario`, and a list of the visitor's scenarios with their counts, through the run history store on @framers/sql-storage-adapter at ^0.9.7
- Words: "Search by scenario, leader or archetype…" / "Search runs…" / "Filters, 2" / "7 days · Mars Genesis · Cost, highest first" / "Clear" / "All scenarios" / "Example runs" / "Filters" / "Close" / "Remove" / "No run matches “voss 2025”." / "Clear search" / "The search did not run. Try again." / "A search holds 200 characters."
- Layouts: phone one row: the search field taking the free width and the Filters key 96 px wide; tablet one row: the search field, the range key, the scenario key; desktop the same with the search field at most 480 px wide; wide as desktop
- Accessibility:
  - contrast: typed words #1a1208 on #ffffff 18.52:1 and #f5f0e4 on #0e0c0a 17.17:1; the placeholder #4a3e2c on #ffffff 10.41:1 and #d8ccb0 on #0e0c0a 12.26:1; key words #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; field and key edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1
  - focus: the search field, the range key, the scenario key, then the table; the sheet holds focus while open and returns it to the Filters key.
  - target size: the field and each key are 44 px tall on every width; Clear is 44 px square.
  - reflow: at 320 px the row is the field at 180 px and the Filters key at 96 px with 12 px between, one row, no wrap; the line of what is set under it is text and wraps to two lines.
  - text spacing: at 200 per cent text the row stays one row: the field narrows to 140 px and the placeholder cuts with an ellipsis, its full words in the field's name.
  - motion: the sheet rises from the foot on a phone in 160 ms; under reduced motion it appears at once.
  - names and roles: the field is a `searchbox` named "Search runs by scenario, leader or archetype"; the scenario key a `button` with `aria-haspopup="listbox"`; after a change a status line says "3 runs match".
  - media: none: the search glyph is decoration and hidden from a screen reader.
  - errors: "A search holds 200 characters." and "The search did not run. Try again." stand under the control row.
- QA:
  1. Type "lunar" -> two rows, both Lunar Outpost, the address holds q=lunar, 1440 px, light, a visitor with runs
  2. Type "voss 2025" -> "No run matches “voss 2025”." and "Clear search", which returns the 16, 1440 px, dark, a visitor with runs
  3. Choose Mars Genesis in the scenario filter -> every row is Mars Genesis and the key reads "Mars Genesis", 1440 px, light, a visitor with runs
  4. Open /sim?tab=library&mode=turn-loop -> "Kind: turn-loop" with Remove under the control row, 1440 px, light, a visitor with runs
  5. Measure the control row at 320, 360, 390, 430, 480 and 768 px -> one row, every control 44 px tall, no text under 15 px, both looks, a visitor with runs
  6. Press Cmd K -> focus is in the search field, 1440 px, dark, a visitor with runs
- Competitors: MLflow: "you will need to write search queries, which are pseudo-SQL" https://mlflow.org/docs/latest/ml/search/search-runs/ | LangSmith: "Add filter" on an attribute or a full-text search https://docs.langchain.com/langsmith/filter-traces-in-application

## 6. The pager
- Exists on master: partial (the gallery has "‹ Prev", "page 1 of 1" and "Next ›" and keeps an offset in the address; the table has no pager; no numbered keys and no jump, src/dashboard/src/components/library/RunGallery.tsx)
- Does: Under the list, on one row: Previous, numbered page keys, Next, a number field labelled Page with a Go key, and "Page 7 of 52". The page lives in the address as `page`. It serves Table and Gallery alike and is not drawn while the list fits one page.
- Wanted by: none: no quote asks for a pager by name; it is built because the list has no upper bound (Counts) and the screen never scrolls as a page, and the returning run keeper's "hundreds of runs" https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/ is the size it must hold
- Controls:
  - Previous and Next: rest, hover, focus, inactive at the first and the last page (the word "inactive" in the name).
  - numbered keys: the first, the last, the current and one each side, with "…" between gaps (1 … 6 7 8 … 52); the current page in the ink with a 3 px accent underline and `aria-current="page"`.
  - the Page field with Go: takes digits; Enter or Go jumps; a number over the last page goes to the last and says "There are 52 pages. Showing page 52."; zero, a negative or a word goes to page 1 and says "Showing page 1."
- States:
  - empty: one page or fewer: the pager is not drawn.
  - loading: the pressed key shows as current at once; rows stay until the page arrives.
  - error: "Page 8 did not load. Try again." in the pager's row; the page stays where it was.
  - offline: every key is inactive and says "inactive while offline".
  - at a limit: a page holds 24 runs; a `limit` in an old link above 500 is held at 500 by the server.
  - signed out: every visitor; the page is kept in the address.
- Integration: GET /api/v1/runs with `group=run`, `page` and its count of runs through the run history store on @framers/sql-storage-adapter at ^0.9.7; an old link's `offset` is read once and rewritten as `page`. The pager counts the server's runs alone: the runs kept in this browser only stand in their own group above the first page (feature 12), so no page boundary or "Page N of M" depends on what one browser holds
- Words: "Previous" / "Next" / "Page" / "Go" / "Page 7 of 52" / "There are 52 pages. Showing page 52." / "Showing page 1." / "Page 8 did not load. Try again."
- Layouts: phone one row: Previous, the Page field with Go, "7 of 52", Next; the numbered keys are dropped first and the arrows never; tablet Previous, three numbered keys, Next, the field, "Page 7 of 52"; desktop Previous, the numbered keys as above, Next, the field with Go, "Page 7 of 52" at the right; wide as desktop
- Accessibility:
  - contrast: key words #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; "Page 7 of 52" and an inactive key's words #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; key and field edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1; the current page's underline edge #6b4700 on #f0e6d2 6.71:1 and #e8b44a on #0a0806 10.53:1
  - focus: Previous, the numbered keys, Next, the field, Go; after a jump focus stays in the pager and the first row scrolls to the top of the panel.
  - target size: every key is 44 px tall and at least 44 px wide on a phone; the field is 64 px wide.
  - reflow: at 320 px the row is Previous 44 px, the field 64 px, Go 44 px, "7 of 52" and Next 44 px, one row, no wrap.
  - text spacing: at 200 per cent text the numbered keys are dropped at every width and the row stays one row.
  - motion: none: the list is redrawn in place.
  - names and roles: a `nav` named "Pages"; Previous and Next are buttons named "Previous page" and "Next page"; the field is named "Page number"; after a jump a status line says "Page 7 of 52, runs 145 to 168".
  - media: none: the pager holds no image or sound.
  - errors: the clamp sentences and "Page 8 did not load. Try again." stand in the pager's row.
- QA:
  1. With 1,248 runs, press Next -> page 2, the address holds page=2, "Page 2 of 52", 1280 px, light, a visitor with runs
  2. Type 7 in Page and press Enter -> page 7, rows 145 to 168, the address holds page=7, the key 7 is current, 1280 px, dark, a visitor with runs
  3. Type 99 and press Go -> page 52 and "There are 52 pages. Showing page 52.", 390 px, light, a visitor with runs
  4. Type "abc" -> page 1 and "Showing page 1.", 320 px, dark, a visitor with runs
  5. Reload at page=7, then press the back key -> the list, the address and "Page N of M" move together, 1280 px, light, a visitor with runs
  6. Measure the pager at 320, 390 and 1280 px -> one row, Previous and Next present at each, numbered keys absent at 320 and 390, both looks, a visitor with runs
  7. Open the 16-run fixture -> no pager, 1440 px, light, a visitor with runs
- Competitors: none found: no page read for this round shows a competitor's pager

## 7. The figures row
- Exists on master: partial (five boxes, Runs, Spent, Avg / run, Total time and Replay match, their values at 24 px and their labels at 11 px in capitals, shown at zero on a first visit, src/dashboard/src/components/library/HeroStatsStrip.tsx)
- Does: Four figures on one line above the control row: runs, spent, the average a run, and the total run time, for the runs the list holds under its range, search and scenario. It is not drawn until the visitor has a run.
- Wanted by: agent builder who watches the bill: "Failed runs were about a third of spend and they were invisible, because the run that eventually succeeded looked cheap on its own." https://www.reddit.com/r/AI_Agents/comments/1vkiwun/how_are_you_guys_measuring_your_cost_per_agent_run/p2ugriq/ | SIMULATED: agent builder, Tomasz Wren (the right set) and Noor Haddad (one line)
- Controls:
  - the figures: read, not pressed; they follow the date range, the search and the scenario filter.
  - Try again: drawn only beside the error line; rest, hover, focus, working ("Trying…").
- States:
  - empty: no run of the visitor's own: the row is not drawn; no figure ever reads 0, $0.00 or n/a.
  - loading: four outlined blocks at the figures' final widths; on a change of range the old figures stay until the new ones arrive.
  - error: "The totals did not load." beside a warning glyph, with a Try again key on the same line, in the row's place; the list below is not held back.
  - offline: the figures last read stay, with "as of 8 Dec, 09:14" after them.
  - at a limit: none of its own; a server that withholds usage shows the runs and the total time alone, and the Cost column goes with them.
  - signed out: every visitor; the figures are of this browser's runs.
- Integration: GET /api/v1/runs/aggregate through the run history store on @framers/sql-storage-adapter at ^0.9.7: the build counts runs, not leader records, and takes the list's range, search and scenario. The figures are the server's runs; the runs kept in this browser only are counted in their own group's line (feature 12), never added to these four
- Words: "16 runs" / "$13.54 spent" / "$0.85 a run" / "1 h 45 min run time" / "The totals did not load." / "Try again" / "Trying…" / "as of 8 Dec, 09:14"
- Layouts: phone four cells in one row across the width, each figure at 16 px in the ink over its word at 15 px in the quiet tone ("16" over "runs", "$13.54" over "spent", "$0.85" over "a run", "1 h 45" over "run time"), 48 px tall; tablet one line of four figures at 18 px with their words after them; desktop the same line in the title row between the heading and the view switch, figures at 20 px; wide as desktop
- Accessibility:
  - contrast: figures #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; their words #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1
  - focus: the row takes no focus while it shows figures; the Try again key of its error line is one stop, before the control row.
  - target size: the Try again key of the error line is 44 px tall; the figures are not pressed, and a phone cell is 48 px tall for reading.
  - reflow: at 320 px the four cells are 72 px wide each; a figure of four digits and over is shortened ("$1.1K", "1.2K runs") so no cell wraps.
  - text spacing: at 200 per cent text the phone's row becomes two rows of two cells; nothing is cut.
  - motion: none: a figure changes without counting up.
  - names and roles: a `group` named "Totals for the runs listed"; each figure is read with its word ("13 dollars 54 spent"); a change of range announces "6 runs, $4.22 spent" once.
  - media: none: the row holds no image or sound.
  - errors: "The totals did not load." stands in the row's place beside its Try again key.
- QA:
  1. Open the 16-run fixture -> "16 runs", "$13.54 spent", "$0.85 a run", "1 h 45 min run time" on one line, none over 22 px, 1440 px, light, a visitor with runs
  2. The same -> four cells in one row 48 px tall, 390 px, dark, a visitor with runs
  3. Open in a fresh browser -> no figures row and no "0", "$0.00" or "n/a" anywhere, 1440 and 390 px, light, a first visit
  4. Choose 7 days -> "6 runs", "$4.22 spent", "$0.70 a run", "39 min run time", 1440 px, light, a visitor with runs
  5. Open the 1,248-run store -> "1.2K runs" and "$1.1K" in the phone's cells with no wrap at 320 px, dark, a visitor with runs
  6. Add the costs of the 16 rows by hand -> $13.54, the figure shown, 1440 px, light, a visitor with runs
- Competitors: Langfuse: "per model cost breakdowns, latency" in a user's words https://www.reddit.com/r/LLMDevs/comments/1wythgo/agent_runs_cost_10_each_and_i_cant_tell_where_the/pe60hgk/ | UNVERIFIED: what totals its traces table shows

## 8. The gallery view
- Exists on master: partial (the gallery is the default view, groups a submission's leaders into one card and reverses its own page, src/dashboard/src/components/library/RunGallery.tsx, RunCard.tsx and BundleCard.tsx; its cards carry Open, Replay and Share keys, a mode badge in capitals and relative times)
- Does: The same runs, order, range, search and page as the table, as cards: each card draws the run's trajectory large, with the scenario, the leaders, the date, the cost and the outcome under it. It is the second view, chosen by the switch in the title row.
- Wanted by: none: nobody quoted asks for cards, and in the simulation nobody chose the gallery; it is kept because the issue's spec keeps both views, and it is the one place the list shows each run as a drawn result before it is opened
- Controls:
  - the view switch: two keys, Table and Gallery, the chosen one in the ink with a 3 px accent underline and `aria-pressed`; it sits at the right of the title row and is not drawn on a first visit.
  - a card: rest, hover, focus, open (the 4 px accent rule down its left edge); pressed or Enter opens the run in the panel. A card holds no second control.
- States:
  - empty: the same sentences as the table's (features 2, 4 and 5); on a first visit the examples are rows, never cards.
  - loading: cards drawn as outlines at their final size.
  - error: the table's sentence, "Your runs did not load.", with Try again.
  - offline: the table's offline sentence above the cards already shown.
  - at a limit: 24 cards a page; the pager carries the rest.
  - signed out: every visitor; the view is kept in the address as `view=gallery`.
- Integration: the same request as the table, GET /api/v1/runs through the run history store on @framers/sql-storage-adapter at ^0.9.7; each card's line is the record's own summary trajectory, so a card asks the server for nothing more
- Words: "Table" / "Gallery" / "View"
- Layouts: phone one card a row, 132 px tall, the trajectory at the left 96 px wide; tablet two cards a row; desktop three a row, two when a run is open; wide four a row, two when a run is open
- Accessibility:
  - contrast: the scenario #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; leaders, date, cost and outcome #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; card edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1; the trajectory glyph #6b4700 on #f0e6d2 6.71:1 and #e8b44a on #0a0806 10.53:1
  - focus: the switch's two keys, then the cards in reading order; the arrow keys move card to card.
  - target size: each switch key is 44 px tall and 72 px wide or more; a card is its whole area.
  - reflow: at 320 px one card a row with no sideways scroll; the switch stays in the title row beside the heading.
  - text spacing: at 200 per cent text a card grows downward and its words wrap under the trajectory.
  - motion: none: a card's line is drawn whole, never animated in.
  - names and roles: the switch is a `group` named "View" of two buttons with `aria-pressed`; the cards are a `list`; a card names itself as a table row does.
  - media: each trajectory is `role="img"` named as in feature 1.
  - errors: the table's sentences, in the same place.
- QA:
  1. Press Gallery -> cards in the table's order, the first Mars Genesis of 8 Dec, the address holds view=gallery, 1440 px, light, a visitor with runs
  2. Sort by cost in Table, then press Gallery -> the first card is the $6.20 run, 1440 px, dark, a visitor with runs
  3. Count a pair run's cards -> one, 1440 px, light, a visitor with one run
  4. Open at 390 px -> one card a row, the switch in the title row, no key inside a card, 390 px, light, a visitor with runs
  5. Open in a fresh browser -> no switch; the examples are rows, 1440 px, dark, a first visit
- Competitors: none found: the runs lists read for this round are tables

## 9. A run's panel beside the list
- Exists on master: partial (a run opens in a dialog over a backdrop that holds focus, src/dashboard/src/components/library/RunDetailDrawer.tsx; it has Replay, a share link, three downloads, the swarm and the report; it has no Watch, Reports, Compare or Delete key and the list cannot be used while it is open)
- Does: Pressing a run opens it beside the list, which stays in use. The panel shows what the run was (title, scenario, leaders, turns, date, cost, run time, outcome), its colonies as the living grid, and one row of keys: Watch, Reports, Compare, Replay, Export, Copy link, Delete. The open run lives in the address as `runId`, which holds its run key, or for an example `example:` and its session id (`runId=example:694fff92`); an old link that names one leader's record opens the run that record belongs to.
- Wanted by: returning run keeper: "eventually a link to the W&B run for each of these runs" https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4l65p1/ and "Tried to reproduce a result from two months ago and genuinely couldn't figure out which hyperparameters I used." https://www.reddit.com/r/deeplearning/comments/1ojorx1/how_are_you_actually_tracking_experiments_without/ | agent builder who watches the bill: "LangSmith = vendor lock in of your *data*." https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/o8ofgkl/
- Controls:
  - Close: at the panel's top right, 44 px; Escape does the same; focus returns to the run's row.
  - Watch: the one filled key; opens the run on the Watch tab. Inactive, with its reason beside it, when the server holds no replay of the run (feature 12).
  - Reports and Compare: plain keys; Compare starts feature 10. Reports opens the run's report on the Reports tab by its saved replay's id (`replay=` and that id) while the server holds that replay; once the replay was let go, the Reports tab cannot read it (it asks GET /sessions/:id and stops at "not found"), so Reports then shows the report inside the panel, drawn from the run's own file by the report view the dialog uses today (`ReportViewAdapter`); the key keeps its word, and its name reads "Reports, shown in this panel".
  - Replay: rest; working ("Replaying…", inactive); done, as a sentence under the keys: "The replay gave the same result, step for step." or "The replay differs at turn 4, where morale was 0.61 and is now 0.58."; failed: "The replay did not run. Try again."
  - Export: opens a menu of three, "Run file (.json)", "Report (.html)", "Report (.pdf)"; while a file is made the key reads "Preparing…".
  - Copy link: copies the run's link and says "Link copied." or shows the link in a field with "Copy it from here." when the browser refuses.
  - More, on a phone: holds Replay, Export, Copy link and Delete, so the key row stays one row.
  - the leaders list, from three leaders up: one line a leader with rank, name, archetype and result, in a list that draws only the lines in view and has a find field over it at 13 leaders and more.
- States:
  - empty: none of its own: the panel shows only with a run. A `runId` the server does not know: "This run is not on this server." with the key "Back to the list"; the row leaves the list.
  - loading: the panel's frame at once with the row's own facts in it, the grid and the report drawn as outlines.
  - error: "This run's file did not load." beside a warning glyph, with Try again; the row's own facts and the Delete key stay, the other keys are inactive.
  - offline: "You are offline. This run opens when you are back online." unless it was read before, when it shows as read and Replay and Export are inactive.
  - at a limit: the replay of this run was let go: "The server keeps the last 10 replays for a browser, and this run's replay was let go. Its record and report are here." with the figure read from the server; Watch is inactive, Reports shows the report in the panel from the run's file, and Export works.
  - signed out: every visitor; an example run shows Watch, Reports, Compare and Copy link (feature 2).
- Integration: by the row's kind (the opening of this list). A visitor's own run: GET /api/v1/runs/:runId for a run of one leader, GET /api/v1/bundles/:bundleId for the leaders of a larger run, GET /api/v1/runs/:runId/swarm for each leader's grid and POST /api/v1/runs/:runId/replay for each leader's record, the check reading "the same result" only when every leader's does, through the run history store on @framers/sql-storage-adapter at ^0.9.7; Watch and Reports open its saved replay by that replay's id while the server holds it. An example run: GET /sessions/:id and GET /sessions/:id/replay through the session store on the same adapter. The living grid is the dashboard's own component drawing the run's last snapshot
- Words: "Close" / "Watch" / "Reports" / "Compare" / "Replay" / "Replaying…" / "The replay gave the same result, step for step." / "The replay differs at turn 4, where morale was 0.61 and is now 0.58." / "The replay did not run. Try again." / "Export" / "Run file (.json)" / "Report (.html)" / "Report (.pdf)" / "Preparing…" / "Copy link" / "Link copied." / "Copy it from here." / "More" / "Find a leader" / "This run is not on this server." / "Back to the list" / "This run's file did not load." / "You are offline. This run opens when you are back online." / "37 of 53 alive" / "43 of 55 alive"
- Layouts: phone the run takes the tab's whole width with "Runs" as a back key at its top left; one grid at a time with a two-key switch naming the leaders, the other leader's figure in the quiet tone under each figure; keys Watch, Reports, Compare, More; tablet the same full width with both grids side by side; desktop the panel is the right 56 per cent, its edge a 1 px rule on the page's ground, both grids side by side, all seven keys in one row; wide the right 60 per cent. From three leaders up the two grids give way to one field of cells, one cell a leader filled to its result, and the leaders list under it.
- Accessibility:
  - contrast: the title and figures #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; labels and the other leader's figure #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; key and panel edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1; primary key label #faf6ee on #8e2c0c 7.74:1 and primary key label #0a0806 on #e06530 5.78:1; primary key edge #8e2c0c on #f0e6d2 6.74:1 and primary key edge #e06530 on #0a0806 5.78:1; an inactive key's words #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1 with the reason in words beside it
  - focus: opening moves focus to the panel's title; Tab goes on through the keys and the panel's content and then back to the list, with no trap, since the panel is no dialog; Escape closes; on a phone the back key is first.
  - target size: every key is 44 px tall; Close and the back key are 44 px square; a leader's line is 48 px.
  - reflow: at 320 px the run is one column; the key row is Watch, Reports, Compare and More at 64 px or more each, one row.
  - text spacing: at 200 per cent text the keys keep one row by moving Compare into More, and the figures stack one a line.
  - motion: the panel appears without sliding; the living grid's own motion stops under reduced motion and shows its last frame.
  - names and roles: a `region` named by the run's title, `aria-current` on its row; Replay's result and "Link copied." are `role="status"`; the two-key leader switch is a `tablist`.
  - media: each living grid is `role="img"` named "Dietrich Voss's colony at turn 6: 43 of 55 alive", and the same figures stand as text under it; the field of cells is named "300 leaders by result" with the leaders list as its text equivalent.
  - errors: each sentence stands in the panel beside what failed, with Try again or Back to the list.
- QA:
  1. Press the first row -> the run opens at the right, the list stays and scrolls, the address holds runId, the row shows the accent rule, 1440 px, light, a visitor with runs
  2. Press another row with the panel open -> the panel shows that run with no close between, 1440 px, dark, a visitor with runs
  3. Press Escape, then reopen and press Close -> the panel closes each time and focus is on the run's row, 1440 px, light, a visitor with runs
  4. Open a run at 390 px -> the run takes the whole width, "Runs" returns to the list at the same scroll place, and the browser's back key does the same, 390 px, light, a visitor with runs
  5. Press Replay -> "Replaying…", then "The replay gave the same result, step for step.", 1440 px, dark, a visitor with runs
  6. Press Export, then Run file (.json) -> a .json file downloads that Studio's Open a run file accepts, 1440 px, light, a visitor with runs
  7. Open the 300-leader run -> one field of 300 cells and a leaders list with a find field; typing "voss" leaves the matching lines, 1440 px and 390 px, dark, a visitor with runs
  8. Open /sim?tab=library&runId=run_unknown -> "This run is not on this server." and Back to the list, 1440 px, light, a visitor with runs
  9. Tab from the last key of the panel -> focus leaves the panel for the list, and no element behind the panel is inert, 1440 px, light, a visitor with runs
  10. Evict a run's saved replay (eleven saves from one browser), open that run, press Reports -> the report shows inside the panel from the run's file, Watch is inactive with the at-a-limit sentence, and no "not found" stop appears, 1440 px, dark, a visitor with runs
- Competitors: LangSmith: a Details view of one trace with the same filters as the table https://docs.langchain.com/langsmith/filter-traces-in-application | Weights & Biases: UNVERIFIED: how a run opens from its Runs tab

## 10. Compare two runs
- Exists on master: partial (a submission's leaders compare in a dialog: an overlay of every leader's trajectory, one cell a leader, and up to three pinned leaders side by side on five measures, src/dashboard/src/components/compare/CompareModal.tsx and PinnedDiffPanel.tsx; two runs made at different times cannot be compared, and a single run's card has no Compare key)
- Does: From an open run, Compare asks for a second run in the list and sets the two side by side in the panel's place, on the measures the home page's demo shows for a pair, with each run's figure beside the other's. A run of three leaders and more keeps today's comparison of its own leaders, moved from a dialog into the panel.
- Wanted by: returning run keeper: "comparison between runs is really restricted" https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn7xlvm/
- Controls:
  - Compare, in the panel: rest; choosing (the list shows the line "Pick a run to set beside Mars Genesis, 8 Dec." over it with a Cancel key, and every other row reads as pickable). The control row stays in use while choosing, so the second run can be found by search, range or scenario; the scenario filter's "Example runs" lists the examples, so a visitor's own run and an example can be set side by side either way round.
  - a row while choosing: pressing it sets that run as the second; the first run's row is marked "First" in words.
  - the comparison: two columns headed by each run's scenario, date and leaders; a Swap key; a Close comparison key that returns to the first run's panel.
  - pinning, inside a run of three leaders and more: a Pin key on each leader's cell, up to 3, the oldest pin given up for a fourth with "Showing the 3 most recently pinned."
- States:
  - empty: the visitor's runs and the example runs together are one run: Compare is inactive and says "Compare needs a second run." A visitor with one run of their own and an example has two, and Compare works.
  - loading: both columns' frames at once with each row's own facts; the measures drawn as outlines.
  - error: "The second run's file did not load." in its column with Try again; the first column stays.
  - offline: Compare is inactive and says "inactive while offline".
  - at a limit: two runs side by side; within a run three leaders are pinned side by side at most, and the sentence above says so when a fourth is pinned.
  - signed out: every visitor; an example run can be either side.
- Integration: each side is read by its kind, as the panel reads it (feature 9): a visitor's own run through GET /api/v1/runs/:runId or GET /api/v1/bundles/:bundleId on the run history store, an example through GET /sessions/:id/replay on the session store, both on @framers/sql-storage-adapter at ^0.9.7; both sides are reduced to the same measures before they are set side by side. A run's own leaders come from GET /api/v1/bundles/:bundleId. The comparison lives in the address as `runId` and `with`, each a run key or, for an example, `example:` and its session id (`with=example:694fff92`)
- Words: "Compare" / "Pick a run to set beside Mars Genesis, 8 Dec." / "Cancel" / "First" / "Swap" / "Close comparison" / "Compare needs a second run." / "Pin" / "Unpin" / "Showing the 3 most recently pinned." / "The second run's file did not load."
- Layouts: phone one run at a time with a two-key switch naming the runs by date, and under every figure the other run's figure in the quiet tone; tablet two columns across the whole width, the list hidden behind a "Runs" back key; desktop the two columns take the panel's 56 per cent while the list stays at the left; wide 60 per cent
- Accessibility:
  - contrast: figures #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; the other run's figure and the column heads' second lines #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; column edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1. The two runs are told apart by their headed columns and their dates in words, never by a colour a run.
  - focus: pressing Compare moves focus to the line over the list; picking a row moves it to the comparison's first heading; Escape cancels the choosing, and a second Escape closes the comparison.
  - target size: Swap, Close comparison, Cancel and each Pin key are 44 px tall; the phone's two-key switch is 44 px tall across the width.
  - reflow: at 320 px one run a screen with the switch; no figure is cut, and the other run's figure wraps under it.
  - text spacing: at 200 per cent text the desktop's two columns stack into one with the switch, as on a phone.
  - motion: none: the columns appear without movement; the grids' own motion stops under reduced motion.
  - names and roles: the choosing line is `role="status"`; the comparison is a `region` named "Mars Genesis, 8 Dec, beside Mars Genesis, 7 Dec"; each measure is a row of a `table` with the two runs as its columns.
  - media: each trajectory chart has a table of its values behind a "Show the values" key.
  - errors: "The second run's file did not load." stands in the second column.
- QA:
  1. Open the 8 Dec run, press Compare, press the 7 Dec row -> two columns headed "8 Dec 2026, Verdict: Dietrich Voss" and "7 Dec 2026, Verdict: Aria Chen", the address holds runId and with, 1440 px, light, a visitor with runs
  2. Press Swap -> the columns change sides and the address follows, 1440 px, dark, a visitor with runs
  3. The same comparison at 390 px -> one run at a time, a switch naming both dates, each figure with the other's under it, 390 px, light, a visitor with runs
  4. Press Compare on a server with no example and one run of the visitor's own -> the key is inactive and reads "Compare needs a second run.", 1440 px, light, a visitor with one run
  5. Open the 12-leader run, pin four leaders -> three columns and "Showing the 3 most recently pinned.", 1440 px, dark, a visitor with runs
  6. Open the 300-leader run's comparison -> one cell a leader, 300 cells, each named by its leader on focus, 1440 px, light, a visitor with runs
  7. Press Escape while choosing, then twice in a comparison -> the choosing ends; the comparison closes to the first run's panel, 1440 px, light, a visitor with runs
  8. With one run of the visitor's own and the stored example, press Compare, choose "Example runs" in the scenario filter, press the example -> the two side by side, the address holds with=example:694fff92, 1440 px, dark, a visitor with one run
- Competitors: MLflow: "comparison between runs is really restricted" in a user's words https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn7xlvm/ | Weights & Biases: UNVERIFIED: how its workspace compares two runs

## 11. Delete a run
- Exists on master: no (the server has no route that removes one run; the store can only wipe every run, src/server/stores/run-history.ts; the browser's own list has "Clear this list" for all of its runs at once, src/dashboard/src/components/library/SavedRuns.tsx)
- Does: Delete, in a run's panel, asks first, then removes that one run whole: every leader record under its run key, each leader's file in the runs folder, the saved replay they share on the server, and its copy in this browser. A run of 300 leaders goes as one run, and no leader of it is left behind to bring the row back. An example run has no Delete.
- Wanted by: returning run keeper: "And I aggressively clean up failed runs (unless there's a reason I want to reference it)." https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4o4yv1/
- Controls:
  - Delete: a plain key at the end of the panel's key row, never filled; rest, hover, focus.
  - the question: a small dialog over the panel with the run named in it, a "Delete this run" key and a "Keep it" key; it closes by Escape, a press outside and its Close key at the top right, each meaning Keep it, and focus returns to Delete. Focus opens on "Keep it".
  - after deleting: the panel closes, the row leaves the list, the figures follow, and a status line reads "Run deleted." for 6 seconds.
- States:
  - empty: deleting the last run returns the screen to the first-visit list of example runs.
  - loading: "Deleting…" on the key, both keys inactive.
  - error: "The run was not deleted. Try again." in the dialog; nothing is removed.
  - offline: Delete is inactive and says "inactive while offline".
  - at a limit: none: any run of the visitor's own can be deleted, one at a time.
  - signed out: every visitor. Who may delete is set by the server's mode, and the route states it itself rather than borrowing the read scope (`runScopeFor` in src/server/server-app.ts answers "every run" outside the hosted demo, which is right for a read and wrong for a removal). On the hosted demo a run can be deleted only from the browser that made it, which the server knows by its cookie's owner key; a run under another owner key or under none is answered "not found" and stays. On a local server, which answers only its own host names and is one person's, Delete reaches every run on it, as the list does, and the dashboard says so in the question ("This server is yours: deleting removes the run for everyone who uses it."). Under the platform API the route asks the admin token, as every /api/v1 route there does.
- Integration: a new DELETE /api/v1/runs/by-key/:runKey, addressed by the run key (the opening of this list), through the run history store and the session store on @framers/sql-storage-adapter at ^0.9.7: in one transaction it removes every record under the key that the mode above lets this caller reach, each record's artifact file inside the runs folder, and the saved session those records link to, unless that session is pinned; if any record under the key is out of reach, nothing is removed and the answer is "not found". The run history store gains `deleteRunsByKey(runKey, scope)` beside `wipeAll`. The browser's own copy is removed through the dashboard's history hook by the same key
- Words: "Delete" / "Delete this run?" / "Mars Genesis, 5 Dec 2026, Aria Chen and Dietrich Voss. Deleting removes its record, its file and its replay from this server and this browser. A file you exported stays yours." / "This server is yours: deleting removes the run for everyone who uses it." / "Delete this run" / "Keep it" / "Close" / "Deleting…" / "Run deleted." / "The run was not deleted. Try again."
- Layouts: phone the question is a sheet at the foot, its two keys full width and stacked, "Keep it" first; tablet a dialog 400 px wide; desktop the same, centred over the panel; wide as desktop
- Accessibility:
  - contrast: the question and its sentence #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; key words #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1; dialog and key edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1. "Delete this run" is told from "Keep it" by its words and its place, not by a colour.
  - focus: the dialog holds focus while open; it opens on "Keep it"; Escape closes and returns focus to Delete; after a delete focus goes to the next row of the list.
  - target size: both keys are 44 px tall and 120 px wide or more; Close is 44 px square.
  - reflow: at 320 px the sheet's sentence wraps and the two keys stack full width.
  - text spacing: at 200 per cent text the dialog grows to the tab's height and scrolls inside itself.
  - motion: the sheet rises in 160 ms on a phone; under reduced motion it appears at once.
  - names and roles: `role="alertdialog"` named "Delete this run?" and described by its sentence; "Run deleted." is `role="status"`.
  - media: none: the dialog holds no image or sound.
  - errors: "The run was not deleted. Try again." stands in the dialog above its keys.
- QA:
  1. Open the 5 Dec run, press Delete -> the question names "Mars Genesis, 5 Dec 2026, Aria Chen and Dietrich Voss" and focus is on "Keep it", 1440 px, light, a visitor with runs
  2. Press Escape, then reopen and press outside, then reopen and press Close -> the dialog closes each time, the run stays listed, focus is on Delete, 1440 px, dark, a visitor with runs
  3. Press "Delete this run" -> the row is gone, "Run deleted." shows, the figures read 15 runs and $13.45 spent, 1440 px, light, a visitor with runs
  4. Request the deleted run's link -> "This run is not on this server.", 1440 px, light, a visitor with runs
  5. Send the DELETE from another browser -> the server answers "not found" and the run stays, 1440 px, light, a visitor with runs
  6. Open an example run -> no Delete key, 1440 and 390 px, dark, a first visit
  7. Open the question at 390 and 320 px -> a sheet with two stacked keys 44 px tall, "Keep it" first, light, a visitor with runs
  8. Delete the 6 Dec Lunar Outpost run of 12 leaders -> the server holds none of its 12 records, none of their 12 files and not its saved replay; the row does not come back on reload, and the figures read 15 runs and $11.06 spent, 1440 px, dark, a visitor with runs
  9. On a local server, open the question -> it carries "This server is yours: deleting removes the run for everyone who uses it.", and the run is deleted, 1440 px, light, a visitor with runs
  10. Send DELETE /api/v1/runs/by-key/694fff92, the example's session id, with the admin token on the hosted demo -> the answer is "not found", the pinned session stays, and the example is listed to a fresh browser, 1440 px, light, a first visit
- Competitors: none found: no page read for this round shows how a competitor deletes a run; users say they do it ("aggressively clean up failed runs") https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4o4yv1/

## 12. Where a run is kept
- Exists on master: partial (three lists stand apart: "Saved runs" from the server's saved replays, "Kept in this browser" with Restore and "Clear this list", and the run records; no sentence says where runs are kept or why a list is empty on another device, src/dashboard/src/components/library/SavedRuns.tsx and src/dashboard/src/components/layout/frameWords.ts)
- Does: The three lists become the one table. Each run's panel says in one line where it is kept, and the first-visit sentence says that runs are kept for this browser. A run the browser holds and the server does not stays a row, opens from the browser's copy, and can be taken away as a file. Those rows, at most the browser's 5, stand in a group of their own at the head of the first page under the line "Kept in this browser only, 2", filtered and sorted in the browser by the same controls; the server's pages, its "Page N of M" and the four figures count the server's runs alone, so no page boundary or total depends on what one browser holds.
- Wanted by: returning run keeper: "i cleared all my cache and cookies, wiping that data in the local storage too" https://www.reddit.com/r/chromeos/comments/1askfza/help_me_retrieve_data_deleted_from_local_storage/ | SIMULATED: returning run keeper, Petra Lindahl and Ines Okoro
- Controls:
  - the kept line, in the panel: one of three sentences (Words); no control of its own.
  - Watch, for a run kept in this browser only: it restores the browser's copy to the Watch tab; while another run is running it is inactive with "Watch opens once the run on screen ends."; while another finished run is on screen it asks "Replace the run on screen with this one?" with "Replace" and "Keep it", a dialog that closes by Escape, a press outside and its Close key.
  - "Where runs are kept": a link at the foot of the list to the docs page on Library and saved runs.
- States:
  - empty: the browser holds no run and the server knows none for it: the first-visit list (feature 2), whose sentence says runs are kept here.
  - loading: the kept line is drawn as an outline until the server answers which it holds.
  - error: the server did not say what it holds: the browser's own runs are listed with "Kept in this browser. The server's list did not load." in each panel.
  - offline: the browser's own runs are listed and open; "You are offline. Runs kept on the server show when you are back online." stands over the list.
  - at a limit: the browser keeps its last 5 runs and the server the last 10 replays for a browser (both figures read from the code and the server, never typed into a sentence); a run past either keeps its record, and its panel says which part was let go.
  - signed out: every visitor. The foot line reads "Runs are kept for this browser. If you clear its data or use another browser, they are not listed here. Export a run to keep it as a file."
- Integration: the server's saved replays through the session store and the records through the run history store, both on @framers/sql-storage-adapter at ^0.9.7, joined with the browser's own ring (src/dashboard/src/hooks/useLocalHistory.ts) by the launch's run key so that one run is one row. Today the three share no key: a browser entry carries only its own timestamp id (LocalHistoryEntry in useLocalHistory.helpers.ts), and a record learns its session id later and only when the save succeeds (`linkSessionId`). The build writes the key `/setup` mints (`launchRunKey`, which the saved replay already keeps as `runKey`) on each leader record at insert and on the browser's entry when it is written (the dashboard holds it as `sse.runKey`), and the list answers it on each row. A browser entry written before the build carries no key: it stands as its own row in the browser-only group, marked "Kept in this browser only", until it leaves the ring of 5
- Words: "Kept on this server, for this browser." / "Kept in this browser only. Export it to keep a file." / "Kept in this browser only, 2" / "The server keeps the last 10 replays for a browser, and this run's replay was let go. Its record and report are here." / "Runs are kept for this browser. If you clear its data or use another browser, they are not listed here. Export a run to keep it as a file." / "Where runs are kept" / "Watch opens once the run on screen ends." / "Replace the run on screen with this one?" / "Replace" / "Keep it" / "Kept in this browser. The server's list did not load." / "You are offline. Runs kept on the server show when you are back online."
- Layouts: phone the kept line under the run's figures and the foot line under the pager, each wrapping to three lines at most; tablet the same on two lines; desktop the kept line in the panel's head under the date, the foot line at the list panel's foot beside the pager's row on its own line; wide as desktop
- Accessibility:
  - contrast: the kept line and the foot line #4a3e2c on #f0e6d2 8.41:1 and #d8ccb0 on #0a0806 12.55:1; the link's words #1a1208 on #f0e6d2 14.95:1 and #f5f0e4 on #0a0806 17.58:1 with an underline edge #6a5c44 on #f0e6d2 5.25:1 and #a89878 on #0a0806 7.07:1
  - focus: the link is the last stop of the list panel, after the pager; the Replace dialog holds focus and opens on "Keep it".
  - target size: the link's line is 44 px tall on a phone; Replace and Keep it are 44 px tall.
  - reflow: at 320 px the foot line wraps to four lines and the link stands on its own line under it with no sideways scroll.
  - text spacing: at 200 per cent text both lines grow downward inside the list panel, which scrolls.
  - motion: none: the lines are text.
  - names and roles: the kept line is plain text in the panel's head, read with the run's facts; the foot line is a `note`; the Replace question is `role="alertdialog"`.
  - media: none: the lines hold no image or sound.
  - errors: "Kept in this browser. The server's list did not load." stands in each panel it is true of.
- QA:
  1. Make a run, open Library -> one row for it, not one under "Saved runs" and another under "Kept in this browser", and no heading "Saved runs", 1440 px, light, a visitor with one run
  2. Open that run -> "Kept on this server, for this browser." under its date, 1440 px, dark, a visitor with one run
  3. Clear the server's replay of a run the browser holds -> its row stays, its panel reads "Kept in this browser only. Export it to keep a file.", Watch restores it, 1440 px, light, a visitor with runs
  4. Read the foot of the list -> the three sentences of the foot line and the link "Where runs are kept", which opens the docs page, 1440 and 390 px, light, a visitor with runs
  5. Open Library in a second browser -> the first-visit list, whose sentence says runs you start are kept here, 1440 px, dark, a first visit
  6. Press Watch on a browser-kept run while a run is running -> the key is inactive with "Watch opens once the run on screen ends.", 1440 px, light, a visitor with runs
  7. Finish a run whose browser entry is written before the server links its saved replay, then open Library -> one row for it, not two, 1440 px, light, a visitor with one run
  8. With 1,248 server runs and 2 runs kept in this browser only -> "Kept in this browser only, 2" and its two rows above page 1's 24 rows, "Page 1 of 52", and the figures read 1.2K runs; page 2 starts at run 25 of the server's list, 1440 px, dark, a visitor with runs
- Competitors: Neptune: "Neptune plans to sunset its platform on March 4." https://siliconangle.com/2025/12/03/openai-acquires-ai-tooling-provider-neptune-enhance-model-training-workflows/ | UNVERIFIED: what any competitor's list says about where runs are kept

## Not taken
- A note or a name a visitor writes on a run: asked for in a real quote ("an extra argparse flag that just takes in a string I write in, so I can write a tiny note to myself", https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kztxh/), and left out of this round because the issue's spec fixes the row's six columns and a note needs a new field on the record and an editing state; the saved run's own title stands in the panel. Reopen when the record takes a visitor's text.
- Grouping rows, pinned and hidden columns: Weights & Biases ships them (https://docs.coreweave.com/products/wandb/track/project-page); left out because six fixed columns need no arranging, and its own users find the result "hard to keep them organized". Reopen if a seventh column is asked for.
- A query language for the list: MLflow's way (https://mlflow.org/docs/latest/ml/search/search-runs/); left out for the presets, the search field and the scenario filter.
- Saved filters: LangSmith ships them (https://docs.langchain.com/langsmith/filter-traces-in-application); left out because the address holds the list's whole state and a link is the saved view.
- The living grid on every card of the gallery: left out because each grid needs a request for its run's swarm, 24 a page; the card draws the trajectory the record already holds. Reopen if the record carries a summary of the colony's last turn.
- The "Replay match" total across runs: cut from the figures row; no quote asks for it and a first-time reader took it for noise (SIMULATED: Colin Reyes). Each run's own Replay result stays in its panel.
- The "Recently viewed" strip of five cards: cut; the open run is marked in the list and its link is in the address. Reopen if the list's analytics show visitors reopening the same run from deep pages.
- Filters by kind of run and by leader as controls: cut from the control row; the search covers leaders, and the kinds (turn-loop, batch-trajectory, batch-point) are the engine's own names. An old link that carries one filters as before, and the screen shows it with a Remove key.
- Selecting many rows to delete or export at once: left out; Delete asks about one named run. Reopen if visitors keep hundreds of runs, which the list's analytics will show.
- Accounts, so that runs follow a person across browsers: outside this screen; Paracosm has none. The foot line says what that means, and Export is the way a run leaves the browser.
