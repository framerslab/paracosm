# The end of a run and its report

Issue: [#729](https://github.com/framerslab/paracosm/issues/729). Pictures: `before/` is the live site on 28 December 2026, `after/` is the build.

## What was wrong

- The verdict named the winner and then gave four paragraphs, two of them with "A" and "B" in place of the leaders' names.
- The figures stood in a table with no word on which of them decided the run.
- The report repeated the verdict, then listed every turn whole, one under the other.
- Nothing on either page moved, though the run is a story over turns.

## What readers say

Public reviews and posts about tools that tell people how something came out, read on 28 December 2026 before the design. Each led to the decision numbered beside it.

- "They only care about recommendations" ([a review of Simul8](https://www.capterra.com/p/114609/SIMUL8-Professional/reviews/)). **1**
- "if you don't tell me WHY it does NOTHING to actually make me better!!!" ([a review of a chess app's game report](https://itunes.apple.com/us/rss/customerreviews/page=1/id=329218549/sortby=mosthelpful/json)). **1** and **7**
- "It always starts with a long grandiose preamble and then sounds way too academic" ([on reports a model writes](https://news.ycombinator.com/item?id=49741677)). **2**
- "just show me the numbers then" ([on an article of statistics](https://news.ycombinator.com/item?id=50741781)). **3** and **6**
- "it is hard to find the game you want in a 9 game set when every row looks the same" ([on a page of replays](https://github.com/Confetti3/SF4-Ember-Netplay/issues/262)). **6**
- A race of lines "forces you to wait for the animation to finish, whereas a static chart shows you everything simultaneously" ([on animated charts](https://news.ycombinator.com/item?id=21535972)). **5**
- "you don't know how your game is scored" ([on a game's grade](https://news.ycombinator.com/item?id=29590407)). No single score, under Left out
- "Right now we only see "Inconclusive", which can be confusing" ([on a test's result page](https://github.com/growthbook/growthbook/issues/4265)). A tie, a run nobody judged and a run that stopped each have a headline of their own

## Who reads it

Three readers made from those words. Nobody who uses Paracosm was asked. The pictures in `after/` were read again with each reader's question on 29 December 2026.

| Reader | Asks | Answered on |
|---|---|---|
| Someone at the end of a first run | Who won, and why? | The headline and the short sentences under it, at 1440 (`watch-1440-dark.png`) and on a phone (`report-390-dark.png`) |
| Someone who weighs the simulation for their work | By how much, and who says so? | Both end values and the judge's four scores beside them, with its reasons a press away (`report-1440-dark.png`) |
| Someone who was sent a link | What happened, in order? | One turn whole, with what each leader chose and how it came out, and the bar that plays the run (`report-1440-dark-3-turns.png`) |

## Decided

1. **One result, on Watch and at the head of the report, in the same words.** A headline that names the winner and by how much, up to three short sentences that say why, one figure over the run's turns, the judge's scores, and the two colonies. All of it stands on the first screen at 1440 by 900.
2. **The page's words are made from the run's own figures, by rule.** The judge's prose is kept whole and opens in place. A sentence says that a plan cost something only where the run recorded that as the plan's outcome.
3. **The figure shown is the one the winner ended furthest ahead on.** The space between the two lines is filled in the colour of whoever leads, and the turn where the lead changed for good is marked.
4. **The two leaders keep one colour and one shape everywhere:** a round amber point and a square teal one. The shape tells them apart where the colour does not.
5. **The report plays.** Its bar runs the lines, the fields and the words from turn to turn, on a playhead of its own. Under reduced motion the key steps from turn to turn.
6. **Who led is one table:** a row a figure, four squares a turn, lit from the side of whoever led. The widest gap stands first, and a row opens on its own lines.
7. **One turn at a time stands in full,** with its reasons, reports, people and tools as four tabs. The address names it.
8. **A run of three leaders or more** opens on what a typical leader ended with and who stands out, then the judge's ranking, then one line a figure with every leader on it. The rest follows two leaders the reader picks.
9. **The colonies are the live field,** drawn from the run, at every size.

## Left out

- **A single score for each leader.** The judge gives four, and adding them up would hide where the two differ.
- **A sentence for every figure.** The table says it, and the page names one figure alone.
- **Quartiles, a Pareto front and a table of differences from the median for larger runs.** The line of every leader shows the same spread, and the end table sorts by any figure.
