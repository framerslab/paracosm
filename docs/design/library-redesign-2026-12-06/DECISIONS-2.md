# Decisions: Library, the picture round (14 December 2026)

Issue #510. The pictures in `pictures/` were drawn by an image model (gpt-6.3-astra) from the live screens and set the direction; `PROVENANCE.md` lists each one. Where a picture and a row below differ, the row wins. `FEATURES.md` binds wherever this file is silent. The run view's decisions (issue #594: `docs/design/run-view-2026-12-14/`) bind on the fields, their key, their cards and their colours, and their rows that apply here are repeated under "From the run view".

## Picked

- **Structure 3, the list and the open run** (`pictures/structure-3-run-open.jpg`, drawn from `prompts/r1-d3-run-open.txt`). The list of runs at the left, the open run at the right with its two fields large, the verdict under them and one row of keys.
- **The screens:** `library-full-dark` and `library-full-light` (a visitor with runs), `library-first-dark` (a first visit), `library-phone-dark` (390 px), `library-many-dark` (a run of 12 leaders open), `library-table-dark` (the table view of 1,248 runs).

## For every screen

1. Nothing a person can do or read on the live screen is lost. Before the build, the live screen's controls, figures, links and sentences are listed with where each one is now. A figure or control used on every visit stays in view; the rest may go in a labelled menu.
2. One system: the live header with its capitals, every block on the header's edges, the same key shape and corner as the live site, Inter and JetBrains Mono, body 18 px and nothing under 15 px, targets 44 px.
3. Every mark has a key or a word: tile brightness, single and double rings, the marks of sources and tools, and the Library's result line.
4. People beat tiles: near-white rings (near-black in the light look) on a ground-coloured disc, 4.5:1 against any tile.
5. A colour means one thing. Amber is the first chosen leader and teal the second.
6. More than two leaders: a ranked list of leaders with a figure each, sorted by that figure, and two of them chosen to stand side by side. It holds at 300, drawing only the rows in view. On a phone the same list picks the one leader shown.

## Library

- The list and the open run, as drawn. A row leads with the run's own title ("B Engineers Mars into Prosperity"), then the scenario and leaders, so two runs of one scenario read apart. Run time stays.
- The table stays as a second view for many runs: one line a run, sortable both ways by each header, with the date range, the pager with its jump to a page, and a way to choose two runs to compare. The gallery gives way to the list, which shows everything a card showed.
- The result line says what it measures.
- A run of three leaders or more opens on rule 6.
- The first visit's left column also says what a run costs and takes, and holds the key to start one.
- On a phone: Watch, and a labelled menu with Reports, Compare, Export, Copy link and, set apart, Delete.

## From the run view

- A tile is a Game of Life cell that grew from a person's mood and department. Full strength: born this turn. Each older turn is dimmer, in three steps. A one-line key under the fields says so.
- Only this turn's tiles are at full strength. People stand over the tiles on a ground-coloured disc, with rings and names at 4.5:1 or more against any tile.
- The fields have no frame beyond their tiles; the columns are parted by space and one hairline.
- The live header stays exactly as it is, and every block keeps the header's edges.
- In the light look the fields take `library-full-light`'s treatment: a lightly tinted paper ground, burnt gold tiles for leader 1 and deep teal for leader 2, darker for this turn's births and paler with age, rings in near-black.

## What the pictures get wrong, and what the build does

| # | The picture | The build |
|---|---|---|
| 1 | A row shows the scenario first (`library-full-dark`) | The row leads with the run's title, then the scenario and the leaders; a run with no saved title leads with its scenario |
| 2 | The result line has no word | A word under the line names what it draws: each run's population turn by turn, the winner's or else the first leader's |
| 3 | The fields have no key (every picture) | The run view's key line stands under the fields |
| 4 | No run time in the list or the panel | The panel's facts keep the run time, the table has a Run time column that sorts both ways, and the figures keep the total |
| 5 | The view switch is missing beside an open run (`library-full-dark`) | List and Table stay at the right of the title row in both views |
| 6 | The phone opens a run in place under its row (`library-phone-dark`) | The open run takes the list's width with Runs to go back, as live: its report and its leaders' records are too long to stand inside a row. Its content is the picture's: the leader picker, one field, the figure, Watch and More |
| 7 | The first visit has no word on what a run costs and takes, and no key to start one (`library-first-dark`) | A line under the sentence gives the example's cost and run time beside a Start a run key |
| 8 | The table names its first column Run but shows the scenario (`library-table-dark`) | The column is Scenario, as its cells and its sort are |
