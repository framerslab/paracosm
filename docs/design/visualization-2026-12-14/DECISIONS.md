# Visualization: decisions (14 December 2026)

Issue #449. The Visualization tab (`/sim?tab=viz`) is rebuilt so its fields take the screen. The pictures in `pictures/` were drawn by an image model from the live screens (`live/`) and set the direction; where a picture and a row below differ, the row wins. The run view's decisions (`../run-view-2026-12-14/DECISIONS.md`) bind here for tiles, keys, light fields and cards: this tab draws the run view's own field, key line and cards.

## For every screen
1. Nothing a person can do or read on the live screen is lost. The live screen's controls, figures and links, and where each stands now, are listed in the pull request. A figure or control used on every visit stays in view; the rest may go in a labelled menu.
2. One system: the live header with its capitals, every block on the header's edges, the same key shape and corner as the live site, Inter and JetBrains Mono, body 18 px and nothing under 15 px, targets 44 px.
3. Every mark has a key or a word: tile brightness, single and double rings, forge lines, event marks.
4. People beat tiles: near-white rings (near-black in the light look) on a ground-coloured disc, 4.5:1 against any tile.
5. A colour means one thing. Amber is the first chosen leader and teal the second. Births, deaths, forges and crises are told apart by shape, in the ink colour; only a rejected tool and a death use rust.
6. More than two leaders: a ranked list of leaders with a figure each, sorted by that figure, and two of them chosen to stand side by side. It holds at 300, windowed. On a phone the same list picks the one leader shown.

## Visualization (`viz-living-full-dark`, `viz-forge-full-dark`, `viz-divergence-dark`, `viz-many-dark`)
- One row of views, search and filter; the fields; the timeline. Above each field: the leader's number, name and archetype, the turn, the year and how many are alive. Under it: morale, food, deaths and population with their change. Mood mix, ages and departments open from the field's own key.
- The timeline marks the current turn. Speed, Diff, Help, full size, the keyboard list and the saved-run line all stay.
- Forge: approved and rejected tools differ by shape and colour, a line means a later tool reused an earlier one, and the key says both.

## What the build does
| Where | The build |
|---|---|
| Height | The fields take at least 60% of the tab's own height (the panel between the saved-run line and the status bar) in all five views, at 2, 24 and 300 leaders, in both looks, at 390 and 1440 px. The rows round them take what they need and no more. |
| The row | One row from 320 px: the five views (tabs from 600 px, a menu on a phone), Find, the events menu, Turn story, Diff, Help and More (palette, stats, export, settings). Forge adds the forged toolbox key. A row wider than the window scrolls sideways with its Previous and Next keys. |
| The field | The run view's field: Game of Life tiles that age in four steps, people as rings on a ground-coloured disc, a featured person's double ring and name, the turn's sources and tools as marks, a card on what a pointer is on, and a press that pins the card over the fields (a sheet at the foot on a phone). |
| Views | Living draws the field as Watch does. Mood fills each person's disc with the colour of their mood and the key names the moods. Forge dims the tiles and marks every tool forged up to the turn, approved (a framed square) or rejected (a rust cross), with a line from a tool to the department that used it again on a later turn. Ecology tints a quadrant for each of food, water, power and volume. Divergence marks who is alive in one colony and dead in the other and says how many. |
| Under a field | Morale, food, deaths and population, each with its change since the turn before ("down 2 points"); a figure the run does not record reads "not sent". |
| The field's key | "Mood, ages, departments" in the field's head opens the colony's mood mix, ages, Earth and native counts and departments over the top of the field; Escape, a press outside or Close puts it away. |
| Turn story | The turn's crisis and each leader's choice and losses, the sentence comparing the two colonies' losses, the run's population and morale lines with the gap between the colonies, in a panel the Turn story key opens under the row. |
| Timeline | Previous, Play or Pause, Next, the turn line with every turn's number and the current one ringed, the scrubber, each turn's events under it as marks with their counts, the speed menu and Latest; the events' key beside it. |
| Key line | Under the timeline, the run view's key line, with the mood colours in Mood, the forge marks and the reuse line in Forge, and the count of people alive in one colony only in Divergence. |
| Keyboard list | Under the key line, as today, with its key to the full list. |
| Many leaders | The ranked list (Show, Highest or Lowest first, Find a leader from 12 leaders) on the left with a bar and a figure a leader, the chosen leader's field in amber and the one set beside it in teal. On a phone the list folds behind a Leaders key and picks the one field shown. |
| Phone | One field at a time: the pair's two names as tabs, or the Leaders key. |
