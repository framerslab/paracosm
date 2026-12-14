# The home page's first screen

Issue #594. `design-1440-dark.jpg` sets the direction; the build uses the product's own components and data. The `live-*` pictures are the page before the change.

## What the first screen holds
1. The site's header, unchanged.
2. The claim, one sentence that says what Paracosm is, and one row of keys: Run a what-if, Star on GitHub, `npm install paracosm`.
3. The saved run, 60 per cent or more of the screen's height, at the header's edges: both colonies' fields with every living person, each turn's crisis, four figures with their change, each leader's decision, and the trace.

Under the run: every measure with both values, the gap and the trend; both leaders' trait scores; what the run started from; the trust line.

## How the picture changed in the build
| In the picture | In the build |
|---|---|
| Nothing says what a tile is | A line under the fields says it, and a tile's card names the person it grew from |
| All tiles look alike | A tile born this turn is at full strength, and the three turns before it are each a step fainter |
| A few people | Every living person, one to a tile |
| Names stand over people and tiles alike | Each named person has tiles beside them set aside for the name, so a name covers nobody. A double ring means the person is named here, and a field short of tiles shows fewer names |
| Nothing shows where the colonies differ | A ring in rust on a person alive in this colony alone, and a cross on one dead in this colony alone |
| Figures with no change | Each figure says its change since the turn before, and the better colony's is marked |
| No decision | What came of the decision, in words, and the decision, on one line over each field. A press opens the whole |
| No rejected tool | A rejected tool has its own mark, the word Rejected and the judge's reason |
| A card between the two fields | A card keeps to its own colony's field, clear of the figures |
| Dark panels in the light look | A lightly tinted ground, burnt gold and deep teal tiles, people in near-black |
| The header is redrawn | The site's own header |

## What the home page shares with Watch
- The tile rule, the words for an outcome, the marks and their words, and the colours of both fields.
- The totals: a leader's tool counts once however many departments forged it, and a source counts once by its address. The saved run forged 19 tools and cited 19 sources.
- The home page holds a turn for 9 seconds and Watch for 6, since here a turn's sources and tools arrive one at a time.

## The tile rule
`src/dashboard/src/components/viz/grid/golAges.ts` holds it for Watch and the home page alike: Conway's B3/S23, twelve generations a turn, people planting the pattern of their mood a few at a time, and each tile keeping the turn and the person it grew from.
