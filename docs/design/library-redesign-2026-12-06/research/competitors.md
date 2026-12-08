# Competitors: a list of runs a person comes back to

Round: Library (`/sim?tab=library`), 2026-12-06. The job: a person opens the list of runs, finds one, opens it, sets two side by side, sees what each cost, and takes one away as a file.

How this file was made. Products were found with search tools (Firecrawl search and Serper, reranked) on 2026-12-08. Every claim below was read on the page named beside it on that day. What users say is quoted with its link and date; Reddit comments were matched to their thread by the public archive reader. A claim with no page behind it is marked UNVERIFIED. Nothing here is a claim about a product's internals, and no product was installed or run, so "not found" always means not found on the pages read. The products of the simulation category itself (MiroFish, Synthetic Users, Artificial Societies, AgentSociety) are read for their own job in [`../../chat-redesign-2026-12-06/research/competitors.md`](../../chat-redesign-2026-12-06/research/competitors.md); this file reads the screen a visitor compares Library with, which is the runs list of the tools where people keep runs today. The check of every line is in `citation-check.md`.

## How the products were chosen

- **Top:** the tools the people in `personas.md` name when they say where their runs live. Weights & Biases and MLflow are the two named in almost every thread read ("MLFlow is the de facto industry standard", r/MachineLearning, 2025-04-15, https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn7bq5q/; "I realized that W&B just has superior experiment tracking", the same thread, https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn8lvex/). LangSmith and Langfuse are the two the agent builders name for runs of agents (r/LangChain, 2026-03-03, https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/). No ranking by use or revenue was read: UNVERIFIED beyond those words.
- **Weak or generic:** forms of the same screen that leave a visitor with nothing, or that people name as the thing they left. The sign for each is given, or said to be missing.

## Top products

### Weights & Biases, the Runs tab

Read: https://docs.coreweave.com/products/wandb/track/project-page (the product's docs, now under CoreWeave), 2026-12-08.

- **What it ships for this job:** "Use the Runs tab to filter, group, and sort your runs." The docs show sorting by "Created Timestamp". Columns can be pinned, hidden and dragged into another order; "It shows a large number of columns by default", and "To view all visible columns, scroll the page horizontally."
- **Screen states (empty, loading, error, limit):** UNVERIFIED. The docs page shows a filled table only.
- **Price:** not read in this round: UNVERIFIED.
- **Does well, in users' words:** "I can use it to sort out different tests" (r/MachineLearning, 2026-02-10, https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kztxh/); "I realized that W&B just has superior experiment tracking" (r/MachineLearning, 2025-04-15, link above).
- **Does badly, in users' words:** "I got hundreds of runs and it is hard to keep them organized in W&B." (r/MachineLearning, 2026-02-10, https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kxxlv/); "after a few weeks, I always end up with hundreds of runs and forget why I ran half of them" (the same thread's post, https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/); "It seems to me that comet UI is much faster than W&B" (r/MachineLearning, 2024-02-05, https://www.reddit.com/r/MachineLearning/comments/1ajg85m/d_any_larger_teams_switching_away_from_wandb/kp0zmnt/); "the cost for just a bunch of fillers for what at its core is just a dashboard is outrageous" (the same thread, https://www.reddit.com/r/MachineLearning/comments/1ajg85m/d_any_larger_teams_switching_away_from_wandb/kp1a32d/).
- **Learn:** sort, filter and group sit together above the table, and the table is the screen.
- **Do not copy:** a table that opens with "a large number of columns" and scrolls sideways. A row has to say what the run was without a scroll.

### MLflow, the runs search

Read: https://mlflow.org/docs/latest/ml/search/search-runs/, 2026-12-08.

- **What it ships for this job:** a search box over the runs of an experiment. "In order to filter your MLflow runs, you will need to write search queries, which are pseudo-SQL" (for example `metrics.loss > 0.8`).
- **Screen states:** UNVERIFIED beyond the filled table the page shows.
- **Price:** free, open source (said by its users, https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn7bq5q/); the licence page was not read: UNVERIFIED.
- **Does well, in users' words:** "It's also literally one `pip install` before you start the server." (r/MachineLearning, 2025-04-15, the comment linked above).
- **Does badly, in users' words:** "comparison between runs is really restricted" (r/MachineLearning, 2025-04-15, https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn7xlvm/); "we had to rewrite the UI for our use cases because the web interface is really unusable" (r/MachineLearning, 2024-02-05, https://www.reddit.com/r/MachineLearning/comments/1ajg85m/d_any_larger_teams_switching_away_from_wandb/kp2jj45/).
- **Learn:** one search box that narrows the whole list.
- **Do not copy:** a query language as the only way to narrow a list. A date and a name are picked, not typed as a condition.

### LangSmith, the tracing table

Read: https://docs.langchain.com/langsmith/filter-traces-in-application, 2026-12-08.

- **What it ships for this job:** a filter bar at the top left of the Tracing page; its first dropdown holds "default and saved views"; "Add filter" builds a filter on an attribute or a full-text search; filters can be saved and copied.
- **Screen states:** UNVERIFIED.
- **Price:** not read in this round: UNVERIFIED.
- **Does well, in users' words:** "from the tracing timeline to the waterfall display it provided a ton of useful info" (r/LangChain, 2026-03-03, https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/o8f9pb2/).
- **Does badly, in users' words:** "LangSmith = vendor lock in of your *data*." (r/LangChain, 2026-03-04, https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/o8ofgkl/).
- **Learn:** a filter that can be copied. Paracosm's form of it is the address: the list's state lives in the link.
- **Do not copy:** runs that cannot leave the tool as a file.

### Langfuse, traces with their cost

Read: users' words only (the threads linked); its docs page for the traces table was not reached in this round: what the table itself holds is UNVERIFIED.

- **Does well, in users' words:** "You get per model cost breakdowns, latency, input and output payloads (config dependent), tool calls, etc. I'd have a tough time developing another agentic system without it. Would feel like flying blind." (r/LLMDevs, 2026-10-06, https://www.reddit.com/r/LLMDevs/comments/1wythgo/agent_runs_cost_10_each_and_i_cant_tell_where_the/pe60hgk/).
- **Does badly, in users' words:** "Langfuse = nightmare to self host (postgres, click house, redis, minio)." (r/LangChain, 2026-03-04, https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/o8ofgkl/); the value arrives only "once you've got the traces and spans correctly tagged up" (r/mlops, 2025-09-25, https://www.reddit.com/r/mlops/comments/1nptet5/anyone_else_feel_like_wb_langfuse_or_langchain/ng2zj4n/).
- **Learn:** the cost of a run is a figure on the run, not a total somewhere else.
- **Do not copy:** work the person must do before the list is worth opening.

## Weak or generic forms

### The blank history screen (a MiroFish demo's "Simulations" page)

Read: https://github.com/intercom-archive/gtm-mirofish-demo/blob/main/README.md and its picture https://github.com/intercom-archive/gtm-mirofish-demo/blob/main/docs/screenshots/simulations.png, 2026-12-08.

- **What it ships:** "Persistent simulation history with search, filter, and status tracking across all past runs." The README's own picture of that page shows a heading "Simulations", a "New Simulation" key, a glyph in a circle, "No simulation runs yet", "Run your first simulation from the home page to see your results here." and one key, "Run your first simulation".
- **What it got wrong:** the page that is meant to show finished work shows none, and tells the visitor to go and make some.
- **The sign it lost:** the repository now sits under an archive organisation (the link redirects to `intercom-archive`). No user's words about it were found.
- **What Paracosm does better today:** nothing on this screen. Its own first visit (`../live/library-1440-light.png`) is the same blank with three links where this one has a key. This is the fault the round fixes.
- **The mistake it warns against:** an empty list as the first thing a visitor sees.

### Neptune

Read: https://siliconangle.com/2025/12/03/openai-acquires-ai-tooling-provider-neptune-enhance-model-training-workflows/, 2026-12-08.

- **What it got right, in a user's words:** "I used Neptune for my undergraduate thesis, it was free and pretty simple." (r/deeplearning, 2025-10-30, https://www.reddit.com/r/deeplearning/comments/1ojorx1/how_are_you_actually_tracking_experiments_without/nm4qj9k/).
- **The sign it lost:** "Neptune plans to sunset its platform on March 4. It will provide guides, scripts and other technical resources to help companies move their data to competing platforms." (SiliconANGLE, 2025-12-03).
- **What Paracosm does better:** a run leaves as a file a person keeps, and Studio opens that file again (`src/dashboard/src/components/shared/RunReportDownloads.tsx`; the route is a run's panel on `/sim?tab=library`). No picture of ours is in this round's captures, since a first visit holds no run, so this line rests on the code and the route.
- **The mistake it warns against:** runs that live only where the tool lives.

### Aim

- **What it got right and wrong, in a user's words:** "I concur that AIM is super buggy and handles concurrency/parallelism pretty terribly. But I really liked the AIM UI and it is much better than MLFlow which looked so barebones in comparison." (r/MachineLearning, 2024-02-05, https://www.reddit.com/r/MachineLearning/comments/1ajg85m/d_any_larger_teams_switching_away_from_wandb/kp2c4ej/).
- **The sign it lost:** none read beyond that comment. Its release history was not read: UNVERIFIED.
- **The mistake it warns against:** a good-looking list over a store that fails. The list is only as good as the run behind each row opening every time.

### The spreadsheet beside the tool

- **What people do:** "W&B for all the runs, but Google docs (tables + free form text if entry is relevant) for the 'noteworthy' ones + eventually a link to the W&B run for each of these runs." (r/MachineLearning, 2026-02-10, https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4l65p1/); "Just manually save outputs of experiments to .csv files named "copy of copy of experiment 17 sep 24.csv", that works for a while." (r/mlops, 2025-09-25, https://www.reddit.com/r/mlops/comments/1nptet5/anyone_else_feel_like_wb_langfuse_or_langchain/ng1unxi/).
- **The sign it lost:** "I used W&B in the past, then switched to Excel sheets/CSV files and now back to W&B." (r/MachineLearning, 2026-02-10, https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kxxlv/).
- **The mistake it warns against:** a list that cannot say what a run was, so the person keeps a second list that can.

## What Paracosm does better

Each line needs both sides. Where no picture of ours exists in this round, the line says so and rests on the route and the file.

| Against | Theirs | Ours | In one sentence |
|---|---|---|---|
| Lists that need setup before they hold anything ("too many steps before you get value", https://www.reddit.com/r/mlops/comments/1nptet5/anyone_else_feel_like_wb_langfuse_or_langchain/) | an account, an SDK and tagged calls | a run made on the Run tab is in the list with no account and no code (`src/dashboard/src/components/library/hooks/useRunsList.ts`); no picture of a filled list in this round | The list fills itself from what the visitor already did. |
| Lists that show what ran (W&B, MLflow, LangSmith, Langfuse) | a record to read | Replay runs the kernel again and says whether the run comes out the same, "Kernel deterministic" or the step where it diverged (`src/dashboard/src/components/library/ReplayPanel.tsx`); no picture in this round | A run in this list can be checked, not only read. |
| Runs that stay in the tool (LangSmith's "vendor lock in of your *data*") | UNVERIFIED what each exports | a run downloads as the file Studio opens (`RunReportDownloads.tsx`); no picture in this round | The run is the visitor's file. |

A fourth claim, that a first visit shows a finished run, is cut: today's capture shows it does not.

## Lessons

Feature numbers are those of `../FEATURES.md`.

1. **Beat** the blank history (the MiroFish demo's page, and today's live screen): a first visit lists finished runs that open. Feature 2.
2. **Take** from Weights & Biases: sort, filter and search in one row directly above the table, and the table takes the screen. Features 1, 3, 4 and 5.
3. **Avoid** Weights & Biases' "large number of columns" and sideways scroll: six columns that say what the run was, and nothing to scroll sideways. Feature 1.
4. **Avoid** MLflow's query language as the way to narrow: presets for dates, a plain search box, named filters. Features 4 and 5.
5. **Beat** MLflow's "really restricted" comparison: two runs side by side from the list itself. Feature 10.
6. **Take** from Langfuse: what a run cost is a column of its row, and the totals sit above the list. Features 1 and 7.
7. **Take** from LangSmith's saved and copied filters, in Paracosm's own form: sort, range, search and page live in the address, so a link is the saved view. Features 3 to 6.
8. **Avoid** LangSmith's lock-in and Neptune's end: every run exports as a file, and the panel says where a run is kept. Features 9 and 12.
9. **Beat** the spreadsheet beside the tool: a row names the scenario, the leaders, the turns, the date, the cost and the outcome, and each run has a link of its own. Features 1 and 9.
10. **Take** from the people who "aggressively clean up failed runs": Delete is on the run, asks first, and failed runs can be told apart. Features 1 and 11.
