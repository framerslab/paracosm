# Decisions: Studio's Author tab, a scenario creator beside opening saved runs (round of 2026-12-06)

Route: `/sim?tab=studio`, the Author tab. Repository: framerslab/paracosm. Written 2026-12-08 from the code at master 3b3ea61, the live captures in `live/` (v0.9.1263) and the research in `research/`.

The spec this round answers is issue #453's change of 6 December: a scenario creator in Studio. A visitor starts from blank, a template, a built-in or a dropped file; edits a form and the JSON side by side, each updating the other; reads schema problems by field and line; previews the scenario as Run shows it; and saves, runs, downloads and copies its link from one row. Owner's words: none in this record. The spec is the issue.

`FEATURES.md` holds the 13 features this record decides, each with its states, words, layouts, accessibility lines and QA steps. It passes the skill's check.

## The picture round: no engine could draw on 8 December

- `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`
- `seat missing: gemini (weekly quota of the Google AI Pro plan, "Individual quota reached", probed 2026-12-08 12:34 UTC, resets in 105 h 33 min, about 2026-12-12 22:07 UTC)`. The same answer stops the Gemini text seat, so it could not judge either.

No keyed image API was used and no quota was bought. **This round therefore has no drawn pictures and no picked pictures.** It does not stand in for them with code, HTML or text mock-ups.

What is ready for the first engine back:
- The image brief, `prompts/brief.md`.
- Eighteen prompts in `prompts/`, each 2,500 characters or fewer:
  - round 1: five directions and the arrival state;
  - round 2: the pick at 1,440 and 390 px, light and dark, empty and full;
  - round 3: two problems standing, the largest scenario, preparing on Run, and the ten-scenario limit on a phone.
- The references the prompts name: the live captures in `live/`, and Run's colony at turn 0 cropped into `refs/`.
- `contact-sheet.png`, today's screens. It is the bar every picture must beat.

When a seat answers, round 1 is drawn, measured with the contrast sampler, judged by an art director, Codex's critique and a cold refuter beside the live captures, and shown to the same twelve people (`research/reactions-finals.md`). The picks, their scores and each picture's floor line are then added to this record, and the pull request's Pictures section is filled in.

**The pictures do not hold the build.** Steps 1 and 2 of the build order below have no look, and the server tasks inside steps 7 and 10 have none either. The visible steps build to `FEATURES.md`'s layouts, which are direction 1, the live look refined, and are marked provisional. When the picks land, the build takes the picked direction's changes.

## What is built

Read from master 3b3ea61:

- **The Author tab** (`src/dashboard/src/components/studio/StudioTab.tsx`) holds Author and Branches. Author is one drop area (`FileDropArea`): "Drop a saved run or a bundle of runs. Bundles can be up to 10 MB." with Choose a file. Under it, "Saved run · Opens on Watch" and "Bundle of runs · Opens in Studio".
  - A file whose JSON holds `events[].type` opens as a run. Anything else is refused with "This JSON is not a run or a bundle of runs." (line 91), a scenario file included.
  - A bundle holds at most 50 runs and 10 MB (`parseStudioInput.ts`), and opens in `StudioArtifactView` with Promote and Compare.
- **Scenarios are edited only in Settings** (`src/dashboard/src/components/settings/ScenarioEditor.tsx`), as a JSON textarea checked only by `JSON.parse` ("Valid JSON" for any text that parses, lines 109 to 113). Its keys are Load Active, Template, Import and Save source JSON; Seed Enrichment is a fold of six fields; then Store in Memory, Compile Scenario and Save to Disk. A compile reloads the page.
- **The server** (`src/server/server-app.ts`):
  - `POST /scenario/store` keeps a scenario in memory: 256 KiB at most (line 211), 10 a visitor (line 213), 20 an address (line 222) and 100 in all (line 215). A scenario is dropped after 24 idle hours (line 228) and at a restart. It answers 409 for an id the catalog holds.
  - A pick cookie's id is at most 1,024 bytes percent-encoded (line 205). `/sim/scenario/<id>` is served at line 5635.
  - `POST /compile` takes 256 KiB, five a day an address on the host's key (`src/server/rate-limiter.ts` line 154), and has no limit on the visitor's own key.
  - A scenario compiled from the editor enters the shared catalog. A stored one is its visitor's alone.
- **No scenario schema with field paths exists.** `isRunnableScenarioPackage` (`src/cli/custom-scenarios.ts` line 28) is a yes-or-no check.
  - `DraftScenarioSchema` (`src/engine/compiler/compile-from-seed.ts` line 72) has field rules, including a measure's `better: higher | lower` (line 107). The engine's own measure type (`src/engine/types.ts`) has no such field.
  - Two of the built-ins break the draft schema's ranges: T2D + GLP-1 Care starts with 1 person, and the draft asks for 10 or more.
- **Run's first screen** already draws a scenario the way this tab's preview needs to:
  - `ScenarioLine.tsx`: the figures line, and the demo line from `words.ts` line 43;
  - `SharedColonyPanel.tsx` with `startingColony.ts`: the key people at turn 0 on the living grid;
  - the turn track.
  Mars Genesis and Lunar Outpost name five key people; the other five built-ins name none.

## What the live look does well

The live tab is calm, legible and on brand: the mark and the mono top bar, the amber underline on Author, Inter at large sizes in near-white on the warm near-black (or ink on paper), one clear key, hairlines in place of boxes (`live/studio-1440-dark.png`, `live/studio-390-light.png`). Its failing is what it holds, not how it looks. Every candidate keeps this frame and type, and must beat this screen as a screen a person can make a scenario on.

## The real counts

`FEATURES.md`'s Counts line, each with its file and line. In short:
- 7 built-in scenarios;
- 0 to 10 saved scenarios a visitor;
- 2 to 8 departments, 2 to 12 measures, 2 to 300 leaders (2 on the host's key);
- 0 to 5 key people in the built-ins;
- 1 to 100 turns, 1 to 2,000 people;
- a file of 16 to 33 KB in the built-ins, and 256 KB at most to save.

Round 3's largest-scenario tile draws 300 leaders, 12 measures, 8 departments and 100 turns. The leaders' section is a table at two and a list with a find field from three (feature 4).

## The comparisons the live screens make, kept or beaten

| View today | Where | This round |
|---|---|---|
| A bundle's runs compared side by side, and one promoted | Studio, `StudioArtifactView` | Kept as it is; a bundle opens from the same place (feature 2) |
| Two leaders side by side, each with six score bars | Run, the leaders' cards | Beaten in the creator: one table, a column a leader and a Gap column, the widest gap named; from three leaders a list with a find field (feature 4). Run's cards are unchanged |
| The scenario as Run shows it: figures, demo line, colony at turn 0, turn track | Run's first screen | Kept by drawing the same parts beside the editor from the draft (feature 7) |
| The JSON beside nothing | Settings' editor | Beaten: the form and the JSON tied field to line (features 3 and 5) |

Nothing a live screen compares is lost.

## Decisions

Each decision gives its reason and the evidence behind it. A SIMULATED reaction raised some of the questions; none decides on that alone.

1. **One scenario file schema, exported once, checks the page and the server alike.** It is a library task that comes first: a Zod schema in `src/engine/schema/` built from `DraftScenarioSchema`'s fields with the run's own bounds (1 to 100 turns, 1 to 2,000 people), carrying a measure's `better`. Reason: no schema with field paths exists, and the issue asks that "validation uses the same schema the server checks on run". Evidence: VS Code checks JSON against a named schema (`research/competitors.md`). (Feature 6.)
2. **The check runs as the person types and lists every problem with its field, line and the line quoted.** Save and Run stay off until the list is empty, and the list names the schema it checked against. Evidence: Swagger's editor lists problems and a press goes to the line; AnyLogic's reviewers say "error messages were sometimes hard to interpret". (Feature 6.)
3. **The tab opens on a start list, not a drop zone:** Blank, Template, the seven built-ins as copies under ids of their own, and the visitor's saved scenarios beside them. A dropped or chosen file opens too. Evidence: RimWorld's players copy an existing scenario and give it a unique name; a newcomer to SillyTavern's card format said "We have no idea where to start". (Feature 1.)
4. **The form and the JSON are one thing with two faces, tied field to line.** The form is in the order a run meets the parts (Basics, Setting, People, Leaders, Measures, Events and turns), never drawn from the schema by a generator. Evidence: Home Assistant's users ask that the form and the file be "synced"; builders of generated forms report "a ton of special case 'if' statements". (Features 3 and 5.)
5. **The JSON carries no syntax colours:** keys in the quiet tone, values in the ink, and the field in hand at weight 600. Reason: the screen's two text tones hold everywhere (Readability). (Feature 5, Not taken.)
6. **The preview is Run's own parts fed the draft.** It shows the title, the brief, the figures line, the demo line, the colony at turn 0 from the scenario's key people, and the turn track. When a scenario names no key people, the colony says so in Run's sentence and no crowd is invented. Reason: the live grid is the product's signature, and the colony is one for every leader. Evidence: RimWorld's players find the result of an edit only by starting a game. (Feature 7.)
7. **Save keeps the scenario on the server as the visitor's own, and in this browser as they type.** Only Discard changes and Delete ask first. Evidence: RimWorld "will ask if you want to save the scenario even if you've already saved the scenario"; Substack's writers lost hours with no autosave. Server task: each refusal carries its figure (10, 256 KB, 24 hours). (Feature 8.)
8. **Run is one press: it saves, prepares if needed (the seven parts) and opens the Run tab** with the scenario chosen and its brief filled. The line under the keys says which key pays and how many of today's five free preparations are left. This replaces Compile Scenario as a key a person must know to press first. (Feature 9.)
9. **Copy link works once the scenario is prepared, and a prepared scenario is listed to its maker alone.** Server task: today a compile from the editor enters the shared catalog, which every visitor sees. Here a scenario prepared from the tab opens for anyone with its address and is listed only to its maker. Reason: nothing a visitor writes is shown to every visitor under the product's name. (Feature 10, Not taken.)
10. **One head row, and a view switch that is part of the row, never a setting.** On desktop the row holds Form, Both and JSON beside Save, Run, Download, Copy link and More. On a phone the view switch is Form, JSON and Preview, and the keys are pinned at the foot. The choice is kept in the address. Evidence: VS Code users landed in the JSON and could not find the form again. (Feature 11.)
11. **Settings' editor leaves for one link.** One place edits a scenario, and Watch, Reports and Run carry "Edit this scenario". (Feature 12, and the Cuts table in `FEATURES.md`.)
12. **The scenario file reference is one docs page written from the same schema,** linked both ways. (Feature 13.)
13. **Not taken:** a tree view, repair by guessing, a node canvas, syntax colours, comments in the JSON, a generated form, a second prompt box, a public gallery. Each is listed with its reason under Not taken in `FEATURES.md`.

## Directions for the pictures

**The rut.** This category's page is a code editor with a sidebar tree of keys and a status bar reading "Valid JSON", which is today's Settings editor. Its predictable opposite is a wizard of steps that hides the file. The literal reading of "Studio" is a creative canvas of nodes.

**Seven candidate worlds from the personas' own world:**
- a lab notebook's methods table (the researcher);
- a pull request's diff (the builder);
- a spreadsheet of parameters (the researcher);
- a colony game's setup screen (the player);
- a flight plan filed before departure;
- a theatre's prompt book with cues in the margin;
- a ship's manifest.

They span three material families: paper and print, working software, and game objects.

**The directions drawn.** Five present-day product directions, all in Paracosm's brand. Direction 1 is the live look refined. No historical or print metaphor was drawn; the rule allows at most one.

**Faces.** Every direction keeps Inter and the mono face of the live site. A round that refines a brand keeps its faces, so the "two faces outside the defaults" field does not apply.

| Direction | Point of view | The feature its tile shows working | Dominant move |
|---|---|---|---|
| 1. Live look refined (`r1-d1`) | Run's frame continued: the preview as a band over the form and JSON tied side by side | Turns in hand in the form, its line 32 banded in the JSON | The tie between the field and its line |
| 2. Colony first (`r1-d2`) | The scenario is led by what a run starts from | People at the start in hand, the colony at turn 0 drawn large with its five named key people | The grid, large |
| 3. Ledger (`r1-d3`) | The researcher's parameter table: every value with its unit and range in tabular figures | The measures and turns as one table, the JSON as a narrow margin | The table of values |
| 4. Run order (`r1-d4`) | The six sections as a track drawn like Run's turn track | Leaders in hand: the traits table with a Gap column and score bars | The section track |
| 5. Three columns (`r1-d5`) | Form, JSON and the preview column side by side, as the wide layout | Morale in hand, its line 288 banded, the preview column whole | Three panes in step |

Colour strategy for all five: the live tokens in both looks. The ground and panels differ by tone. The accent marks a selection, the field in hand and the grid, never running text. The one filled key is rust.

## What the evidence changed

The round's first draft was written from the issue and the code, before any research. It is kept in the round's working notes. Each line below says what moved and why.

| Draft before the evidence | Now | What changed it |
|---|---|---|
| A start list, Your scenarios and one drop target that tells a scenario, a run and a bundle apart | Kept, with the built-ins as copies under ids of their own, and the start list first on a phone | RimWorld's players start from a copy with a unique name (`research/personas.md`, persona 4); the phone reaction (SIMULATED, Carla) raised the order |
| A head row with Form, Both and JSON | Kept; the phone's switch is Form, JSON and Preview, and the keys pin at the foot | Home Assistant's phone users say the editor is "an even worse experience on mobile"; the arithmetic of the row at 320 to 390 px |
| A preview of Run's block, with a start grid showing the free run's cut | The colony is drawn only from the key people at turn 0, and a scenario with none says so in Run's sentence | The code: `startingColony.ts` generates the rest of the colony at the run, and five of seven built-ins name no key people |
| Problems listed by field and line | Kept, and each row quotes its JSON line | Swagger's editor; AnyLogic's reviews; Sophie's reaction (SIMULATED) |
| The JSON in two tones, no hue | Kept | The Readability figures; no persona asked for colours |
| Run saves, prepares and opens Run | Kept; the line says which key pays and how many free preparations are left | The rate limiter (5 a day); Aiko's reaction (SIMULATED) asked for Run's sentence about the free run |
| Copy link only after the first prepare | Kept, plus a server task: a prepared scenario opens by link and is listed to its maker alone | The code: a compile today enters the shared catalog |
| Autosave in the browser, a confirm only before discarding | Kept | RimWorld's save question; Substack's lost posts |
| Validation "against the scenario schema" | A library task first: no schema with field paths exists, and the draft schema's ranges refuse two built-ins | The code at `custom-scenarios.ts` line 28 and `compile-from-seed.ts` lines 72 to 117 |
| "Which direction is better" for a measure | Carried in the new schema | The engine's measure type has no such field; the draft schema has `better` |
| — | The example's JSON line numbers are mars.json's own (Turns at line 32, the second department at 58) | This session's reading of `scenarios/mars.json`; the first list had lines 10 and 20, which the file does not hold |
| — | Two citations corrected | The citation check (`research/citation-check.md`) |

**What the personas changed:** the start list first, the form first on a phone, units and ranges on every field, a link to hand a scenario on. **What the competitors changed:** the tree, the repair, the canvas and the generated form are not taken, and the problems list follows Swagger's editor. **What the analytics changed:** nothing; the figures were not read (`research/analytics.md`).

## Events and the figures to read after the build

`research/analytics.md` holds the seven events: `studio_create`, `studio_file_open`, `studio_save`, `studio_run`, `studio_download`, `studio_copy_link` and `studio_view`. Each has fixed values only, and each is added in the build step that adds its control.

The two figures to move:
- the share of Studio's visitors who open a scenario in the creator;
- the share of those who start a run of it.

Both are read 14 days after the steps that make them possible are live.

## Build order

`FEATURES.md`'s Short today, in order, with the library and server tasks where they fall. Each step lands with a failing end-to-end or node test first, and with its events. Issue #453's done-when test (create from a template, an invalid edit showing its field and line with Save off, Save, and the scenario opening on the Run tab with its brief filled) is written in step 7 and grows with each later step.

1. Export one scenario file schema from the engine, with the run's bounds and a measure's `better`. The server checks with it on store and compile.
2. Feature 6: the check as the person types, problems by field and line, Save and Run off while a problem stands.
3. Feature 1: the start list (Blank, Template, the seven built-ins as copies, a dropped file) in place of the drop zone.
4. Feature 5: the JSON pane with numbered lines, its foot row, Format and Copy.
5. Feature 3: the form in a run's order, tied to the JSON field to line.
6. Feature 11: the head row and the views in the address.
7. Feature 8: Save, the browser's copy and Your scenarios; the server's refusals carry their figures.
8. Feature 9: Run saves, prepares and opens the Run tab with the scenario chosen and its brief filled.
9. Feature 7: the preview from Run's own parts, the colony at turn 0 from the key people.
10. Feature 10: Download and Copy link; the server opens a prepared scenario by link and lists it to its maker alone.
11. Feature 4: the leaders side by side with a Gap column; a list with a find field from three.
12. Feature 2: saved runs and bundles open from the same place, told apart by what the file holds.
13. Feature 12: "Edit this scenario" from Watch, Reports and Run; Settings' editor becomes one link.
14. Feature 13: the scenario file reference in the docs, linked both ways.

## Skills run

| Skill or tool | Step | What it changed |
|---|---|---|
| product-designer | the whole round | this record and `FEATURES.md` |
| `features.sh check` | the list | passes; rerun after the line-number fix |
| verify-claim.sh, the Reddit archive reader, Hacker News's record, Firecrawl scrape | personas, competitors, citation check | the quotes and their days; two corrections |
| generating-image-mockups, Antigravity backend | pictures | nothing drawn: the seat's weekly quota was out. The prompts follow its limits (2,500 characters, three references, hex codes in the rendering line, each quoted line named) |
| contrast sampler, Codex critique, art director, cold refuter, persona panel | judging | not run: there are no pictures to judge; owed when a seat returns |
| rules read (a cold read of the list) | between the list and the pictures | owed: no cold seat could start on this machine on 8 December |

## Owed, in order

1. Round 1's pictures from the first seat back (Codex, Thu 10 Dec 07:27 UTC), then Gemini's set (about Sat 12 Dec 22:07 UTC). Each is measured, judged, refuted and shown to the twelve people, and the picks are recorded here.
2. Rounds 2 and 3 from the picks.
3. A cold rules read of `FEATURES.md`, and a cold second reading of the personas and competitors against `research/citation-check.md`.
4. The analytics base: unique visitors with `tab_change` to studio, for the 14 days before step 3 is live.
