# The run view: decisions (14 December 2026)

Issue #594. The pictures in `pictures/` were drawn by an image model (gpt-6.3-astra) from the live screens and the May 2026 recording. They set the direction; the build uses the product's own components and data.

## Picked
- **Watch: `b1-watch-dark`** (light: `b2-watch-light`). Two colony fields take the screen's height under the play bar; the trace is a column at the right that scrolls inside itself. A cold reading of the three layouts beside the live screen picked it: the trace stays visible beside both fields, and a person's card opens on the field.
- **From `c1-watch-dark`:** the decision line under each field, and the pinned tool card (inputs, outputs, judge, confidence, source). The card opens at the head of the trace column, never between the two fields.
- **Home: `a2-home-dark`**, with the sentence that says what Paracosm is kept on the first screen.
- **Phone: `a3-watch-phone`**, with fewer boxes: the turn line and the play keys are one control.
- **Many leaders: `c2-watch-24`**, changed as below.

## What the pictures get wrong, and what the build does
| # | Fault | The build |
|---|---|---|
| 1 | Nothing says what a tile is | A tile is a Game of Life cell that grew from a person's mood and department. Full strength: born this turn. Each older age is dimmer, in three steps. A one-line key under the fields says so, and hovering a tile names the person and department it grew from |
| 2 | Full-strength tiles beat the people | Only this turn's tiles are at full strength. People stand over the tiles on a ground-coloured disc, with rings and names at 4.5:1 or more against any tile |
| 3 | The two fields do not show where they differ | The gap marks of today's Watch stay: a person alive in one colony and dead in the other is marked, and the better figure keeps its mark |
| 4 | The figures lost their change | Each figure shows its change since the last turn ("down 15.25 points") |
| 5 | No tool is rejected | A rejected tool has a rust mark, the word Rejected and the judge's reason, in the trace and on its card. A fixture with a rejection is in the spec |
| 6 | Fewer people drawn than the population | Every living person is drawn |
| 7 | The trace has no order | Every line carries its turn and stands in the order the run recorded it, newest first while playing. Pointing at a line lights its mark on the field, and pointing at a mark lights its line |
| 8 | Too many outlines | The fields have no frame beyond their tiles; the columns are parted by space and one hairline. The crisis title and the decision are the heaviest words after the leader's name |
| 9 | The saved-run line and Latest are missing | Both stay |
| 10 | The header is redrawn | The live header stays exactly as it is, and every block keeps the header's edges |
| 11 | 24 leaders: colours alternate and no small field has a figure | Small fields share one neutral tile colour, the selected leader and a pinned second leader take amber and teal, each small field shows one chosen figure, and the grid sorts by it |
| 12 | In the light look the fields are black panels set on cream (`b2-watch-light`) | The fields take `library-full-light`'s treatment on every screen: a lightly tinted paper ground, burnt gold tiles for leader 1 and deep teal for leader 2, darker for this turn's births and paler with age, rings in near-black |
| 13 | People stand on each other, so a ring cannot be read or pressed | Each person has one tile of their own for the whole run, the same in both colonies (`viz/grid/crowd.ts`). The home page and Watch place people by that one rule |
| 14 | Half the people carry the double ring | A double ring means a person named on the field. Watch names three: the first of those the run's first roster features who are alive. Their names cover nobody |
| 15 | The key leaves marks out | The key reads "Game of Life tiles grow from moods, strongest when new", then Person, Featured, Alive only here, Dead only here, Tool, Rejected tool, Source and Higher figure, each where the run draws it. The home page has the same words in the same order, without Higher figure |
| 16 | The turn in full repeats the stage | Under the stage stand the whole crisis, the figures the stage has no room for and each leader's account. A title or a figure on the stage is not shown again |
| 17 | The field stands still for most of each turn: people step to their places in the first half second | A move takes 70% of the turn's hold with a gentle ease, and the tiles step a generation every half second through the turn. The spec compares the field at 0.5, 2 and 4 s into a turn, with a tolerance, and fails unless each interval changes it. Reduced motion keeps its still check |
| 18 | A decision's outcome reads differently on the two pages, and the pages name different people at a turn | Watch says each outcome in the home page's sentence (`outcomeWords`: "Risky choice, it worked.", "Cautious choice, it failed." and so on) at the card's own size, with no tag in capitals. Both pages name people by one function (`namedAt` in crowd.ts): at most three of the run's people of note alive that turn. A unit test reads the saved run 694fff92 on both pages and finds the same names at every turn |
| 19 | On a phone each line of the trace passes in under half a second: 11 to 20 lines come in 4.4 s, each in the last one's place | The strip shows at most three of a turn's lines, 2 s each at 1x and never under 1.5 s: both decisions and one tool first, then sources. Its key, "All 15", pauses the run and opens the whole trace. The list from 600 px up is unchanged |
| 20 | On a phone two lines stand over a finished saved run's field, the saved run and its verdict, and the field starts about 36% of the way down | One row says both ("Saved run: Dietrich Voss wins") and opens the whole sentence and the way to the verdict in place. The field starts in the first 30% of the screen. On Watch the row names the result only at the verdict |

## Kept from the May 2026 version
Tiles that fill the field, sources and tools arriving one at a time, cards with the judge's reason, and the run's totals as figures.
