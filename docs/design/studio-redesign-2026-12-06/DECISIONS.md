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

**The pictures do not hold the build.** Steps 1 and 2 of the build order below, the schema and the server step, have no look, and the server checks inside step 9 have none either. The visible steps build to `FEATURES.md`'s layouts, which are direction 1, the live look refined, and are marked provisional. When the picks land, the build takes the picked direction's changes.

## What is built

Read from master 3b3ea61:

- **The Author tab** (`src/dashboard/src/components/studio/StudioTab.tsx`) holds Author and Branches. Author is one drop area (`FileDropArea`): "Drop a saved run or a bundle of runs. Bundles can be up to 10 MB." with Choose a file. Under it, "Saved run · Opens on Watch" and "Bundle of runs · Opens in Studio".
  - A file whose JSON holds `events[].type` opens as a run. Anything else is refused with "This JSON is not a run or a bundle of runs." (line 91), a scenario file included.
  - A bundle holds at most 50 runs and 10 MB (`parseStudioInput.ts`), and opens in `StudioArtifactView` with Promote and Compare.
- **Scenarios are edited only in Settings** (`src/dashboard/src/components/settings/ScenarioEditor.tsx`), as a JSON textarea checked only by `JSON.parse` ("Valid JSON" for any text that parses, lines 109 to 113). Its keys are Load Active, Template, Import and Save source JSON; Seed Enrichment is a fold of six fields; then Store in Memory, Compile Scenario and Save to Disk. A compile reloads the page.
- **The server** (`src/server/server-app.ts`):
  - `POST /scenario/store` keeps a scenario in memory: 256 KiB at most (line 211), 10 a visitor (line 213), 20 an address (line 222) and 100 in all (line 215). A scenario is dropped after 24 idle hours (line 228) and at a restart. It answers 409 for an id the catalog holds (line 3212), the visitor's own compiled scenario included.
  - A pick cookie's id is at most 1,024 bytes percent-encoded (line 205). `/sim/scenario/<id>` is served at line 5635. It sets the pick cookie and redirects to `/sim?tab=quickstart` with no id in the address (line 5640), so a browser that blocks cookies lands on the default, Mars Genesis (line 1725).
  - `POST /compile` takes 256 KiB, five a day an address on the host's key (`src/server/rate-limiter.ts` line 154). On the visitor's own key a compile from the scenario alone spends none of that count. A compile with a seed spends one when it searches the web or reads a seed URL through the host's scraping key, since both are paid by the host (lines 3704 to 3747). Past the count a seed URL read that way answers 429 and asks for the seed as `seedText`; a seed with web search compiles with the search off. A second compile of an id the catalog holds answers 409 (`scenarioIdTaken`, line 1581, checked at line 3667), the maker's own included.
  - A scenario compiled from the editor enters the shared catalog (line 3816) and is listed to every visitor; only a compile from Run's Write your own is marked private (line 968). A stored one is its visitor's alone, and every request with no valid visitor cookie is the one anonymous visitor all such requests share (`readVisitorId`, `src/server/live-runs.ts` line 50).
  - `GET /scenario?id=` answers a projection for Run's display (`projectScenarioForClient`, line 154, sent at line 2799). It leaves out the world, the score list, the events, the effects, the knowledge, each department's instructions and model, and the hooks. No route answers a scenario's file.
  - A run file records its scenario's id and name alone (`src/runtime/io/build-artifact.ts` line 249), though the run file's schema has room for a version (`src/engine/schema/primitives.ts` line 103).
- **No scenario schema with field paths exists.** `isRunnableScenarioPackage` (`src/cli/custom-scenarios.ts` line 28) is a yes-or-no check of a prepared package: it asks for a hooks object (line 65), which no file in `scenarios/` carries, since preparing writes the hooks. The files ship in another shape, which the loader lifts into a package (`liftDataDrivenDraft`, line 81): effects as a table keyed by category, no `ui.eventRenderers`, a `dataDrivenHooks` block (all but T2D + GLP-1 Care), and for Mars Genesis and Lunar Outpost a `knowledgeRef` in place of `knowledge`.
  - The compiler writes the package's form: effects as a list, `ui.eventRenderers` drawn from the events, the knowledge inline and no `dataDrivenHooks` (`src/engine/compiler/index.ts` lines 538 to 605). It reads `json.knowledge` alone and starts from an empty bundle when a file holds a `knowledgeRef` (line 469); the built-in loader supplies the bundle beside the file (`src/engine/scenarios/index.ts` lines 93 to 96).
  - The one route that deletes a scenario, `DELETE /admin/scenarios/` with an id (`server-app.ts` line 4405), needs the admin token and drops the id from every visitor's store.
  - `DraftScenarioSchema` (`src/engine/compiler/compile-from-seed.ts` line 72) has field rules, including a measure's `better`, higher or lower (line 104). The engine's score type carries the same two values (`MetricDefinition.better`, `src/engine/types.ts` line 211), and its readers know no third (`src/cli/verdict-scores.ts` line 84, `src/engine/registries/effects.ts` line 108).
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

1. **One scenario source schema, exported once, checks the page and the server alike; the prepared package keeps its own check.** It is a library task that comes first: a Zod schema in `src/engine/schema/` for a scenario file as an author writes it, taking both forms a file reaches the tab in (a file from `scenarios/`, and the package Run's Write your own compiled less its hooks), built from `DraftScenarioSchema`'s fields with the run's own bounds (1 to 100 turns, 1 to 2,000 people), carrying a measure's `better` as the engine's two values. Effects as a table or a list, ui with or without `eventRenderers`, and knowledge inline or a `knowledgeRef` naming one of the two knowledge files all pass; it never asks for hooks, which preparing writes, nor for a `dataDrivenHooks` block; `isRunnableScenarioPackage` stays the check of a prepared package at the output of `POST /compile` and at a run's setup. Reason: no schema with field paths exists, and the issue asks that "validation uses the same schema the server checks on run". Evidence: VS Code checks JSON against a named schema (`research/competitors.md`). (Feature 6.)
2. **The check runs as the person types and lists every problem with its field, line and the line quoted.** Save and Run stay off until the list is empty, and the list names the schema it checked against. Evidence: Swagger's editor lists problems and a press goes to the line; AnyLogic's reviewers say "error messages were sometimes hard to interpret". (Feature 6.)
3. **The tab opens on a start list, not a drop zone:** Blank, Template, the seven built-ins as copies under ids of their own, and the visitor's saved scenarios beside them. A dropped or chosen file opens too. Evidence: RimWorld's players copy an existing scenario and give it a unique name; a newcomer to SillyTavern's card format said "We have no idea where to start". (Feature 1.)
4. **The form and the JSON are one thing with two faces, tied field to line.** The form is in the order a run meets the parts (Basics, Setting, People, Leaders, Measures, Events and turns), never drawn from the schema by a generator. Evidence: Home Assistant's users ask that the form and the file be "synced"; builders of generated forms report "a ton of special case 'if' statements". (Features 3 and 5.)
5. **The JSON carries no syntax colours:** keys in the quiet tone, values in the ink, and the field in hand at weight 600. Reason: the screen's two text tones hold everywhere (Readability). (Feature 5, Not taken.)
6. **The preview is Run's own parts fed the draft.** It shows the title, the brief, the figures line, the demo line, the colony at turn 0 from the scenario's key people, and the turn track. When a scenario names no key people, the colony says so in Run's sentence and no crowd is invented. Reason: the live grid is the product's signature, and the colony is one for every leader. Evidence: RimWorld's players find the result of an edit only by starting a game. (Feature 7.)
7. **Save keeps the scenario on the server as the visitor's own, and in this browser as they type.** Only Discard changes and Delete ask first. Evidence: RimWorld "will ask if you want to save the scenario even if you've already saved the scenario"; Substack's writers lost hours with no autosave. Server task, in build step 2: each refusal carries its figure (10, 256 KB, 24 hours). Saving again under an id the visitor has prepared keeps the prepared version for Run and the link. (Feature 8.)
8. **Run is one press: it saves, prepares if needed (the seven parts) and opens the Run tab** with the scenario chosen and its brief filled. The line under the keys says which key pays and how many of today's five free preparations are left. On the visitor's own key a preparation grounded with a Brief or a Link reads the web through the host's keys, so it keeps the address's count, and past it the line says what the page can do instead. This replaces Compile Scenario as a key a person must know to press first. After an edit it prepares again under the same id, and the earlier preparation answers until the new one is done (decision 15). (Feature 9.)
9. **Copy link works once the scenario is prepared, and a prepared scenario is listed to its maker alone.** Server task, in build step 2 (decision 15): today a compile from the editor enters the shared catalog, which every visitor sees. Here a scenario prepared from the tab opens for anyone with its address and is listed only to its maker. The link opens in a browser that keeps cookies, a new one included; in one that blocks them the Run tab says so and shows nothing else as the linked scenario. Reason: nothing a visitor writes is shown to every visitor under the product's name. (Feature 10, Not taken.)
10. **One head row, and a view switch that is part of the row, never a setting.** On desktop the row holds Form, Both and JSON beside Save, Run, Download, Copy link and More. On a phone the view switch is Form, JSON and Preview, and the keys are pinned at the foot. The choice is kept in the address. Evidence: VS Code users landed in the JSON and could not find the form again. (Feature 11.)
11. **Settings' editor leaves for one link.** One place edits a scenario, and Watch, Reports and Run carry "Edit this scenario". (Feature 12, and the Cuts table in `FEATURES.md`.)
12. **The scenario file reference is one docs page written from the same schema,** linked both ways. (Feature 13.)
13. **Not taken:** a tree view, repair by guessing, a node canvas, syntax colours, comments in the JSON, a generated form, a second prompt box, a public gallery. Each is listed with its reason under Not taken in `FEATURES.md`.
14. **The file a person edits is read through its own route, apart from Run's display projection.** `GET /scenario/source?id=` answers the scenario's file with its digest: a built-in's own file from `scenarios/`, the source a Studio preparation was sent, a saved draft as saved. `GET /scenario?id=` keeps answering Run's projection. Reason: the projection leaves out the world, the score list, the events, the effects, the knowledge and the departments' instructions, so a copy made from it would lose them. Test: a copy of Mars Genesis downloads as `scenarios/mars.json` apart from its id and title. (Features 1 and 12.)
15. **Studio's server work lands before Save and Run reach the screen.** Build step 2 makes a compile from Studio a preparation listed to its maker alone and opened by its id, which its maker prepares again under the same id while the earlier preparation answers until the new one is done. Reason: today a compile enters the catalog every visitor lists, and a second compile or save of its id answers 409. Test: a second visitor's list does not hold it, and the maker saves and prepares the same id twice. (Features 8, 9 and 10.)
16. **Every write to the server needs a visitor cookie.** A save or a Studio preparation with none answers 403 with `no_visitor`. In a browser that blocks cookies, Save and Run are off and Download stays. Reason: every request with no cookie is one anonymous visitor all such requests share, so a draft saved under it would be read by every other cookie-less visitor. (Features 8 and 9.)
17. **A run records the version of the scenario it played.** The run file gains an optional `sourceDigest` in `metadata.scenario`, and Edit this scenario says when the version the server holds now is another. A scenario its maker keeps to themselves never opens for another visitor from a run; the creator says so. (Feature 12.)
18. **A file's kind is told by its shape, never by the schema.** A scenario with problems, a download of one included, opens in the creator with its problems listed. (Feature 2.)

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
| 5. Three columns (`r1-d5`) | Form, JSON and the preview column side by side, as the wide layout | Morale in hand, its line 289 banded, the preview column whole | Three panes in step |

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
| "Which direction is better" for a measure | Carried in the new schema as the engine's own two values, Higher and Lower | The engine's score type and the draft schema both hold `better`, higher or lower (`src/engine/types.ts` line 211, `compile-from-seed.ts` line 104); a third value, Either, drawn at first, was taken out by the review of this round |
| — | The example's JSON line numbers are mars.json's own (Turns at line 32, the second department at 58) | This session's reading of `scenarios/mars.json`; the first list had lines 10 and 20, which the file does not hold |
| — | Two citations corrected | The citation check (`research/citation-check.md`) |

**What the personas changed:** the start list first, the form first on a phone, units and ranges on every field, a link to hand a scenario on. **What the competitors changed:** the tree, the repair, the canvas and the generated form are not taken, and the problems list follows Swagger's editor. **What the analytics changed:** nothing; the figures were not read (`research/analytics.md`).

## Events and the figures to read after the build

`research/analytics.md` holds the nine events: `studio_arrive`, `studio_create`, `studio_file_open`, `studio_save`, `studio_run`, `studio_run_started`, `studio_download`, `studio_copy_link` and `studio_view`. Each has fixed values only, and each is added in the build step that adds its control; `studio_arrive` ships with build step 3, the first step a visitor sees.

The two figures to move:
- the share of Studio's arrivals who open a scenario in the creator: unique visitors with `studio_create` over unique visitors with `studio_arrive`, which is sent each time the tab comes into view by any way in (`tab_change` counts presses of the frame's tab row alone, `src/dashboard/src/App.tsx` line 399, and is kept as a labelled reference);
- the share of those who start a run of it: unique visitors with `studio_run_started`, sent once when Run accepts a run of the very scenario Studio handed over, matched by an id this browser tab keeps and never sends (`run_started` names no scenario and is skipped when the server's key pays, `StartBand.tsx` line 640).

Both are read 14 days after the steps that make them possible are live, on the hosted demo's count alone.

## Build order

`FEATURES.md`'s Short today, in order, with the library and server tasks where they fall, the server's first. Each step lands with a failing end-to-end or node test first, and with its events. Issue #453's done-when test (create from a template, an invalid edit showing its field and line with Save off, Save, and the scenario opening on the Run tab with its brief filled) is written in step 8 and grows with each later step. No step lets a visitor save or prepare from this tab before step 2 is live, so a draft or a preparation is never listed to another visitor, never shared by the cookie-less visitors and never refused under its own id.

1. Export one scenario source schema from the engine (`ScenarioSourceSchema` in `src/engine/schema/`) for both forms a scenario file reaches the tab in (the files in `scenarios/` and a Write your own package less its hooks), with the list of knowledge files a `knowledgeRef` may name, with the run's bounds, a measure's `better` as higher or lower, and no hooks rule, beside `template.json`, the one template every test opens, and `scenarioSourceDigest`. `POST /scenario/store` and the scenario sent to `POST /compile` are checked with it and answered 422 with each problem's path. `isRunnableScenarioPackage` stays the check of a prepared package at the compile's output and at a run's setup. Node test: every file in `scenarios/` but the two knowledge files, and a compiler package less its hooks, passes the source schema and fails the prepared check; `template.json` passes the source schema, and the package `POST /compile` makes from it passes the prepared check.
2. The server step, each part with a node test, before any step that lets the page save or prepare:
   - `GET /scenario/source?id=` answers a scenario's file and its digest (a built-in's file from `scenarios/` indexed by id at boot, a disk file as read, a Studio preparation's source, a saved draft, a Write your own package less its hooks), or 403 `private` for a scenario another visitor keeps to themselves. Test: its answer for `mars-genesis` equals the parsed `scenarios/mars.json`.
   - `GET /scenarios/mine` lists this visitor's saved drafts and Studio preparations, drafts with no hooks included.
   - A save or a Studio preparation with no valid visitor cookie answers 403 `no_visitor` and keeps nothing. Test: two cookie-less requests, the second finds nothing of the first.
   - `"studio": true` on `POST /compile` makes a Studio preparation: its maker recorded, a Studio mark kept beside the private mark, listed in `GET /scenarios` to its maker alone, opened by any visitor who names its id (`GET /scenario?id=`, `POST /scenario/switch`, `GET /sim/scenario/`), prepared again under its id by its maker with the earlier preparation answering until the new one is done, and its source's digest kept beside it. Tests: a second visitor's `GET /scenarios` does not list it and that visitor's `GET /scenario?id=` answers it; the maker stores and prepares the same id twice with no 409; another visitor's store or compile of that id answers 409.
   - `POST /scenario/store` saves a draft beside the visitor's own Studio preparation of the same id; every other catalog id keeps its 409. Each refusal carries its figure.
   - `DELETE /scenarios/mine?id=` deletes this visitor's own saved draft and own Studio preparation of that id, retiring the id as `evictCompiled` does (line 1520), and nothing another visitor keeps. It answers 403 `no_visitor` with no cookie, 409 while that preparation runs and 404 when this visitor holds neither. Test: a second visitor's draft of the same id survives the first visitor's delete.
   - A Studio preparation of a file with a `knowledgeRef` sends the compiler the bundle the reference names, and keeps the file as sent for the source route and Download. Test: the packages prepared from copies of Mars Genesis and Lunar Outpost hold the topics of `mars-knowledge.json` and `lunar-knowledge.json`.
   - The redirect of `GET /sim/scenario/` carries `pick=` with the id beside its Set-Cookie.
   - The run file's `metadata.scenario` gains an optional `sourceDigest` (`RunMetadataSchema` and its exported JSON schema), which the run writer fills from the digest kept beside the scenario the run played. Test: a run of a Studio preparation records the digest `GET /scenario/source?id=` answers.
3. Feature 6: the check as the person types, problems by field and line, Save and Run off while a problem stands; `studio_arrive`.
4. Feature 1: the start list (Blank, Template, the seven built-ins as copies read from `GET /scenario/source?id=`, a dropped file) in place of the drop zone.
5. Feature 5: the JSON pane with numbered lines, its foot row, Format and Copy.
6. Feature 3: the form in a run's order, tied to the JSON field to line; Better when as Higher and Lower.
7. Feature 11: the head row and the views in the address.
8. Feature 8: Save, the browser's copy and Your scenarios from `GET /scenarios/mine`; Delete through `DELETE /scenarios/mine`; Save off in a browser that blocks cookies.
9. Feature 9: Run saves, prepares under the same id and opens the Run tab with the scenario chosen and its brief filled; Run off in a browser that blocks cookies; `GET /rate-limit` gains the preparing count; Stop ends the compile on the server.
10. Feature 7: the preview from Run's own parts, the colony at turn 0 from the key people.
11. Feature 10: Download and Copy link; the Run tab's line for a link opened in a browser that blocks cookies.
12. Feature 4: the leaders side by side with a Gap column; a list with a find field from three; trait fields that keep a file's own figures.
13. Feature 2: saved runs and bundles open from the same place, told apart by the file's shape, never by the schema.
14. Feature 12: "Edit this scenario" from Watch, Reports and Run, a built-in and a Write your own scenario opening as the visitor's copy, comparing the run's digest with the file's and saying when a scenario is its maker's alone; Settings' editor becomes one link.
15. Feature 13: the scenario file reference in the docs, linked both ways.

## What the build changed

Lines added while building, where the code asked for something the spec did not say. Each names the step and the file that decides it.

- **Build step 1, the parts a source file may leave out.** The spec gives each part where the two forms agree the rule `isRunnableScenarioPackage` holds. The compiler already fills a missing labels, ui, events, effects, score list and knowledge with defaults (`src/engine/compiler/index.ts`), but it takes a file's theme, setup, world and policies whole, so a file that left a part of one out compiled into a package the prepared check refused. The compiler is left as it is, since it also restores at boot the scenarios a server saved, which must load as they were saved (`tests/engine/compiler/compiled-before-world.test.ts`). `withScenarioSourceDefaults`, beside the schema, gives a copy of a file each default it leaves out (the theme's colours, a policy, a world table, the setup's `configurableSections`) and keeps every part the file gives; `POST /compile` prepares that copy. The source schema therefore asks for the parts a person writes (id, title, setup's turns, people and start, the departments and the measures in `world.metrics`) and holds every other part to its rule only when the file has it.
- **Build step 1, a scenario written on Run's Write your own.** Feature 6 (QA 13 and 15) and feature 12 (QA 10) open such a scenario as the visitor's copy with "No problems". The server saves one with its theme as a line of text (`DraftScenarioSchema`, `compile-from-seed.ts`), with no `defaultSeed` and with no presets (`tests/fixtures/compiler/persisted/compiled/saltmere-delta-council.json`, recorded 12 November 2026), and Run plays it: Run gives the run a seed and writes its leaders at the start. So the schema takes a theme as colours or as a line of text, a setup with no seed, and a file that names no leaders. This changes one line of feature 4: a scenario with no leaders (Blank, or a file whose default preset names none) is no problem, and the Leaders section says Run writes them; a file that names one leader is the problem "a run needs 2 leaders".
- **Build step 1, the counts the schema holds.** 2 to 8 departments, 2 to 12 measures (`world.metrics`), and 2 to 300 leaders in the preset a run starts with (the one whose id is `default`, or the first) where it names any; two leaders with one name, two departments with one id and a header entry naming no measure are problems. A department id takes underscores as well, 2 to 48 characters, since four built-ins use them (`alignment_research`, `behavioral_psych`). A department's instructions run to 4,000 characters, since the draft schema's 400 is a bound on what a model proposes.
- **Build step 1, the parts a run reads one way only.** The schema holds a file to what the run does with it, so a file that passes plays as written: a measure and a capacity start at a number and a status at text or a true or false (the kernel keeps nothing else of them, `src/engine/core/kernel.ts`), and a field that names its type starts at a value of it; a header entry names a measure, a capacity, the head count or morale, since the header reads a run's figures by id (`StatsBar.tsx`); an effects list holds one table, since a run reads the first alone (`EffectRegistry.forScenario`); a key person has an age, a department and a role, which the roster is built from; a research topic's facts and counterpoints are lists; a `dataDrivenHooks` block holds the parts the hook builder maps over, so a file saved to the server's disk loads again at a restart; a version and a theme colour the file gives are not empty.
- **Build step 1, the id.** An id is 3 to 64 lowercase letters, digits and hyphens, so an id written in the creator never reaches 1,024 bytes as a link, and the problem "1,112 bytes as a link" cannot stand for one. A file on the server's disk may still carry a longer id; the pick refusal for it stays and its test now reads such a file.
- **Build step 1, the digest.** `scenarioSourceDigest` is the SHA-256 of the file's JSON with no spaces and its keys in the file's own order. Spacing does not change it; a value, a key or an order does, since an order is part of a scenario: a run draws the measures in the order `world.metrics` holds them and reads the first and the last kind of event `knowledge.categoryMapping` names (`src/runtime/orchestrator/index.ts`).
- **Build step 1, the order of the server's answers.** `POST /scenario/store` answers 400 for a missing or non-text id, 409 for an id the shared catalog holds, 413 past 256 KiB, then 422 from the schema; a disk write checks the admin credential and the file name first. `POST /compile` answers 422 after its cross-site, model-policy and 409 checks and before the day's compile count moves, so a refused compile costs nothing. A 422 names its first three problems in its error, for a reader that shows the error alone, and lists the first hundred with the count of all.
- **Build step 1, a store of one leader.** `POST /scenario/store` kept a prepared package whose first preset named one leader, and Run wrote the other at the start. Such a store now answers 422 with `presets.0.leaders: a run needs 2 leaders`; a store that names none is kept as before. A scenario file in the server's scenarios folder is not checked and still loads with one.
- **Build step 1, Settings' editor until step 14.** Its Template now loads `template.json`, so Template and then Compile passes the check. Its Load Active fills the text with Run's display projection, which leaves out the world, the events and the departments' instructions (decision 14); a compile of that text under an id of its own is now refused with 422, its error naming the first parts that are missing, where it used to compile a scenario that had lost them.

- **Build step 2, where a Studio preparation lives.** A Studio preparation is held in the server's memory and never written to disk, as a private compile is not: its maker's mark would otherwise have to be written with it, and a restart that dropped the mark would list the scenario to every visitor. A restart drops it with the drafts; the browser's copy (step 8) keeps the work and Run prepares it again.
- **Build step 2, the order of a save's refusals.** A store under an id the shared catalog holds answers 409 before the cookie is asked for, so a request with no cookie learns the id is taken; then 403 `no_visitor`, 413, 422 and the counts. A second Studio preparation of an id while one is compiling answers 409, and `DELETE /scenarios/mine` answers 409 while its preparation compiles or a run the server holds plays it.
- **Build step 2, which file the source route answers.** The visitor's own saved draft comes first, then the catalog entry's source: the file `POST /compile` was sent, a built-in's or a curated scenario's own file, or for a Write your own scenario and a scenario restored at boot the package less its hooks. Mars Genesis and Lunar Outpost answer from the engine's own copies of their files, so a server whose scenarios folder lacks them still answers. A scenario file on disk that is in no catalog (T2D + GLP-1 Care) answers too, so all seven built-ins open as copies.
- **Build step 2, the digest a run records.** Every run records the digest of its scenario's source when it starts, not only a run of a Studio preparation, so Edit this scenario (step 14) can compare any run. The run file's shape version rises from 9 to 10. The server reads a digest at once with Node's own hash, the value `scenarioSourceDigest` gives the page through the Web Crypto API: a run starts before `POST /setup` answers, and nothing waits between the check that an id is free and the preparation's entry under it.
- **Build step 2, knowledge by reference on every compile.** The spec names a Studio preparation. `POST /compile` gives the compiler the bundle a `knowledgeRef` names whether or not the request is a Studio preparation, since any compile of such a file otherwise starts from an empty bundle (`src/engine/compiler/index.ts`); the file as sent is kept for the source route.

## What the review of this round changed

The automated reviews on pull request #523 raised 15 findings against this round's first push and 14 threads against the fold of those (rows 16 to 29). Each was checked against the code at master 3b3ea61, the base of this branch, whose own commits touch this folder alone, or against `FEATURES.md`. All 29 hold, one of them in part. Each row gives the finding, the line that decides it and what changed in this folder.

| # | Finding | Verdict | What changed |
|---|---|---|---|
| 1 | The editor read a scenario through Run's display projection | Holds: `GET /scenario?id=` answers `projectScenarioForClient` (`server-app.ts` lines 154 and 2799), which leaves out the world, the score list, the events, the effects, the knowledge and the departments' instructions | A source route, `GET /scenario/source?id=`, in build step 2; features 1 and 12 read it; a Download of a Mars Genesis copy is compared with `scenarios/mars.json` (feature 1, QA 13 and 14); decision 14 |
| 2 | An edited scenario could not be saved or prepared again under its id | Holds: the store answers 409 for a catalog id (line 3212), a compile answers 409 through `scenarioIdTaken` (lines 1581 and 3667), and a first preparation puts the id in the catalog (line 3816) | Build step 2: the maker saves and prepares the same id again, the earlier preparation answering until the new one is done (feature 8, QA 14; feature 9, QA 6 and 16); decision 15 |
| 3 | Run was built before the server work that keeps preparations out of other visitors' lists | Holds: the build order put Run at step 8 and the server task at step 10, and a compile enters the catalog every visitor lists (lines 3816 and 2876; only the private mark of line 968 hides one) | The server work is build step 2, before Save and Run; feature 9 names it with a second-visitor test (QA 15); decision 15 |
| 4 | A browser with cookies off could save through Run into a scope every cookie-less visitor shares | Holds: with no valid cookie `readVisitorId` answers the one anonymous visitor (`src/server/live-runs.ts` lines 50 to 59), the store keys by it (line 3221), and the spec turned Save off and left Run on | Save and Run are off with cookies blocked and Download stays; the server answers 403 `no_visitor` to a save or a Studio preparation with no cookie (build step 2; feature 8, QA 13; feature 9, QA 17); decision 16 |
| 5 | The source check carried the runtime rule that hooks exist | Holds, more widely than the finding says: `isRunnableScenarioPackage` asks for a hooks object (`src/cli/custom-scenarios.ts` line 65) and no file in `scenarios/` carries one, and the files ship in the shape the loader lifts (line 81: effects as a table, no `ui.eventRenderers`), so every built-in copy would fail at Save | A source schema for the editor, the store and the compile's input, in the files' own shape and with no hooks rule, and the prepared check kept at the compile's output and a run's setup, with a node test of both (feature 6, QA 13 and 14; decision 1; build step 1). Found while checking it: a saved draft with no hooks is neither listed nor picked (lines 2892 and 1737), so feature 8 says Run's picker lists a scenario once Run has prepared it, and Your scenarios reads `GET /scenarios/mine` |
| 6 | A link opened in a browser that blocks cookies lost its scenario | Holds in part: a new browser that accepts cookies opens the link, since the redirect sets the pick (line 5663); one that blocks them is redirected with no id (line 5640) and resolves to Mars Genesis (line 1725) | The promise is a browser that keeps cookies; the redirect carries `pick=` and the Run tab says what happened in a browser that blocks them; QA tells a new profile from a blocking one (feature 10, QA 6 and 10) |
| 7 | Schema success decided a file's kind, so an invalid download could not reopen | Holds: feature 2 named the scenario schema as the scenario test, and feature 10 reopens an invalid download | Feature 2 tells the kind by shape, after the run test `StudioTab.tsx` makes today (lines 79 to 87), and the schema's problems show in the creator (feature 2, QA 6 and 7); decision 18 |
| 8 | Template both had and lacked leaders | Holds: feature 4's empty state named Template, while features 1 and 8 open and save Template with no problem | Template carries two leaders from `template.json`, the one fixture of the schema, Save and Run tests; the empty state names Blank and a file with none (feature 4, QA 12 and 13) |
| 9 | Better when offered Either, which the engine cannot hold | Holds: `better` is higher or lower in `MetricDefinition` (`src/engine/types.ts` line 211), the draft schema (line 104) and the verdict's reader (`verdict-scores.ts` line 84), and the outcome step reads every other value as higher (`effects.ts` line 108) | Two choices, Higher and Lower, an unset direction read as Higher, and the score entry Better when writes named (feature 3, Integration, QA 15 and 16). This record's earlier line that the engine's measure type had no such field is corrected under What is built and in the evidence table |
| 10 | The trait step of 0.05 refused Mars Genesis's 0.97 | Holds: Dietrich Voss's conscientiousness is 0.97 (`scenarios/mars.json` line 451) | A trait field takes any figure from 0 to 1 and never rounds one the person has not changed; Up and Down move by 0.05 (feature 4, QA 10 and 11) |
| 11 | An old run could open a newer version of its scenario without saying so | Holds: a run file records the scenario's id and name alone (`build-artifact.ts` line 249), and the id reads the version the server holds now | The run file gains an optional `sourceDigest` (build step 2); Edit this scenario compares it and says when the version differs or the file records none (feature 12, QA 7 and 9); decision 17 |
| 12 | A shared run promised a copy of a scenario only its maker can read | Holds: a compile from Run's Write your own reads for its maker alone (lines 968 to 970), and a run file carries no source | A copy opens when this visitor can read the file; for a private scenario the start view says so and the source route answers 403 `private` (feature 12, QA 8) |
| 13 | The creation rate's base counted tab presses, not arrivals | Holds: `tab_change` is sent from the frame's tab row alone (`App.tsx` line 399) | `studio_arrive`, sent once each time the tab comes into view by the tab row, an address, the back and forward keys or Edit this scenario, is the base; `tab_change` is kept as a labelled reference (`research/analytics.md`) |
| 14 | A later, unrelated run counted as Studio's success | Holds: `run_started` carries the key alone, names no scenario and is skipped when the server's key pays (`StartBand.tsx` line 640) | `studio_run_started`, sent once when Run accepts a run of the scenario Studio handed over, matched by an id kept in the browser tab and never sent; it carries server among its keys, and the figures are the hosted demo's alone (`research/analytics.md`) |
| 15 | The three-column picture banded the wrong line | Holds: line 288 of `scenarios/mars.json` holds Morale's type and line 289 its starting value | Line 289 and "Line 289, column 20" in `prompts/brief.md`, the three-column prompt and the directions table above |
| 16 | The own-key exemption from the compile count was stated without its exception | Holds: on the visitor's own key a compile with a seed spends the address's count when it searches or reads a seed URL through the host's scraping key, and past it a seed URL answers 429 (`server-app.ts` lines 3704 to 3747) | What is built states the exception; the Pays for line, feature 9's limit state, Integration, Words and QA 18 say a grounded preparation on the visitor's key keeps the count and that a Brief, sent as `seedText`, is never refused that way; decision 8 |
| 17 | A Write your own scenario opened in the creator would fail the source schema | Holds: the compiler writes effects as a list, `ui.eventRenderers` and no `dataDrivenHooks` (`src/engine/compiler/index.ts` lines 538 to 605), while the source schema was written for the files' form alone | The source schema takes both forms for effects, ui and knowledge and asks for no `dataDrivenHooks` block (feature 6, Integration, QA 13 and 15; decision 1; build step 1). A Write your own scenario opens as the visitor's copy, so its private compile is untouched and Save and Run take the copy's id (feature 12, Does, arrival line, QA 10) |
| 18 | The phone's row of four keys does not fit at Run's stated width | Holds: with Run at 116 px the four keys need 402 px of the 358 a 390 px phone leaves, and at 360 px even 344 px exceeds the 328 left | Below 600 px the pinned row holds Save and Run, Run taking the rest (218 px at 320 px); Stop stands in Save's place while Run works, and Run then takes the 216 px Stop leaves, a width the review's follow-up corrected; Download and Copy link sit in More in the title's row. From 600 px they fold into More while Run works. The arithmetic and features 8 to 11's layouts, target sizes, reflow and QA follow, and the phone prompt draws two pinned keys |
| 19 | Delete had no route a visitor may call | Holds: the one delete route needs the admin token and drops the id from every visitor's store (`server-app.ts` line 4405) | `DELETE /scenarios/mine?id=` in build step 2, owner-checked, with 403, 404 and 409 answers; the page removes the browser's copy only after a 200 or a 404; when no answer arrives the server may have deleted it, so the page says so, keeps the browser's copy, and Try again takes a 404 as done, as the review's follow-up asked (feature 8, Does, States, Integration, Words, QA 15 and 16) |
| 20 | A built-in copy lost its knowledge when prepared | Holds: `mars.json` (line 628) and `lunar.json` (line 616) carry a `knowledgeRef`, and the compiler reads `json.knowledge` alone (`compiler/index.ts` line 469) | Before a Studio preparation the server sends the bundle a `knowledgeRef` names, and the file keeps its reference for the source route and Download; an unknown name is a problem in the list (feature 6; feature 9, Integration, QA 19; build step 2) |
| 21 | The brief's text floor was 14 px | Holds: `FEATURES.md`'s smallest size is 15 px | `prompts/brief.md` reads 15 px |
| 22 | The arrival prompts asked for a filled key and wrong built-in rows | Holds: no key is filled on arrival (Readability, primary action), and the rows carry each built-in's own summary and Run's figures, "100 people" | The empty prompts at both widths and in both looks draw no filled key; the rows carry each scenario's `labels.summary` and "N people" figures |
| 23 | Direction 2's prompt left out the schema check's label | Holds: every tile with a scenario open names the check (brief) | Directions 2 and 4 carry "No problems" and "Checked against Paracosm's scenario schema." under the JSON |
| 24 | Direction 4's preview lacked the brief, the demo line and the turn track, and direction 3's the brief | Holds: the preview is Run's six parts (feature 7) | Both prompts draw the title, the brief, the figures, the demo line, the colony and the track |
| 25 | The light redraws at 1,440 px named the phone's top bar | Holds: the light rendering line named `studio-390-light.png` for every width | Each light redraw names the live capture at its own width |
| 26 | The phone arrival prompt left out the summaries and said "100 colonists" | Holds, as row 22 | The phone arrival prompt and its light redraw carry the summaries and "N people" |
| 27 | The ten-scenario list was out of order, and the limit's list was placed under a row pinned at the foot | Holds: Your scenarios is newest edit first with an edit time on each row (feature 1), and feature 8's phone layout put the list "under the row" | The prompt lists the four rows newest first, each with its time; feature 8's phone layout puts the list above the pinned row |
| 28 | The problem prompts asked for a filled key | Holds: Run turns quiet while a problem stands (Readability, primary action) | Both problem prompts draw no filled key |
| 29 | The phone problem prompt lacked "JSON · 2", the quoted lines and the check's label | Holds: feature 6 names all three | The phone prompt carries them, and both problem prompts quote each row's line ("defaultTurns": 101, and line 58's "label": "Engineering", once the second department's id is gone) |

## Skills run

| Skill or tool | Step | What it changed |
|---|---|---|
| product-designer | the whole round | this record and `FEATURES.md` |
| `features.sh check` | the list | passes; rerun after the line-number fix and after each review's fold |
| the two automated reviews of pull request #523, each finding checked against the code at 3b3ea61 | the folds | the section above, and the changes it lists |
| verify-claim.sh, the Reddit archive reader, Hacker News's record, Firecrawl scrape | personas, competitors, citation check | the quotes and their days; two corrections |
| generating-image-mockups, Antigravity backend | pictures | nothing drawn: the seat's weekly quota was out. The prompts follow its limits (2,500 characters, three references, hex codes in the rendering line, each quoted line named) |
| contrast sampler, Codex critique, art director, cold refuter, persona panel | judging | not run: there are no pictures to judge; owed when a seat returns |
| rules read (a cold read of the list) | between the list and the pictures | owed: no cold seat could start on this machine on 8 December |

## Owed, in order

1. Round 1's pictures from the first seat back (Codex, Thu 10 Dec 07:27 UTC), then Gemini's set (about Sat 12 Dec 22:07 UTC). Each is measured, judged, refuted and shown to the twelve people, and the picks are recorded here.
2. Rounds 2 and 3 from the picks.
3. A cold rules read of `FEATURES.md`, and a cold second reading of the personas and competitors against `research/citation-check.md`.
4. The analytics base: unique visitors with `studio_arrive` from build step 3 on, and `tab_change` to studio for the 14 days before, kept as a reference to tab presses alone.
