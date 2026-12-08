# Personas: who Library is for

Round: Library (`/sim?tab=library`), 2026-12-06. Product: Paracosm, an agent swarm simulation engine. A run plays two or more leaders through turns and is kept as a record that can be replayed, compared and exported. Library is the list of those records.

How this file was made. The product's six personas are kept in [`../../chat-redesign-2026-12-06/research/personas.md`](../../chat-redesign-2026-12-06/research/personas.md) (written 2026-12-06, with its own cold check). This file names the three of them this screen is for and adds what each says about this screen's job: keeping, finding, comparing and paying for runs. Every quote below is a real person's public words, found with search tools (Firecrawl search and Serper, reranked) on 2026-12-08 and then read at its source: Reddit threads whole through the public archives, each quote matched to its comment by the archive reader, and one Indie Hackers post as a scraped page. Each quote carries its link and the day it was written. Names of posters are left out; the link identifies the comment. Quotes marked "carried" come from the product file and were checked there.

Whose words these are. Nobody quoted here is writing about Paracosm. They keep machine-learning experiments, agent runs and model bills in other tools, and they describe the same job this screen does: a growing list of runs that has to be found again, compared and paid for. A want that no quote states is marked ASSUMED and decides nothing. The check of every line is in `citation-check.md`.

## 1. The returning run keeper (named for this screen)

The product's run watcher on the day they come back. They ran a scenario last week, ran it again with other leaders, and now want last week's run beside today's.

- **Job, in their words:** "find my old experiments" (quote 7).
- **Tool today:** the runs table of Weights & Biases or MLflow, with a spreadsheet or a document beside it for the runs that matter (quotes 2 and 5). What they pay was not read in this round: UNVERIFIED.
- **The first five things they look for:** what each run was, so it can be told from the next one (quotes 1 and 6); a way to sort and narrow the list (quotes 2 and 3); two runs set side by side (quote 8); a link to one run that they can keep in their own notes (quote 5); a way to clear out the runs that failed (quote 4).
- **What makes them leave in five minutes:** a list they cannot keep in order (quote 2); a comparison that is "really restricted" (quote 8); a list they call "really unusable" (quote 9); work that went with the browser's data (quotes 10 and 11). That these make them leave is ASSUMED: the quotes name the fault, and quote 9's team rewrote the screen instead of leaving.
- **What they would pay for:** ASSUMED. The nearest public words resent paying for the list alone: "the cost for just a bunch of fillers for what at its core is just a dashboard is outrageous" (r/MachineLearning, 2024-02-05, of Weights & Biases) https://www.reddit.com/r/MachineLearning/comments/1ajg85m/d_any_larger_teams_switching_away_from_wandb/kp1a32d/
- **Their words:** runs, sort out, organized, noteworthy, clean up, reproduce, compare, find.

Quotes:
1. "after a few weeks, I always end up with hundreds of runs and forget why I ran half of them. I can see the configs + charts, but don't really remember what I was trying to test." (r/MachineLearning, 2026-02-10) https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/
2. "I got hundreds of runs and it is hard to keep them organized in W&B." (r/MachineLearning, 2026-02-10) https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kxxlv/
3. "Then the argparse is dumped into wandb as a config file, so I can use it to sort out different tests." (r/MachineLearning, 2026-02-10) https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4kztxh/
4. "And I aggressively clean up failed runs (unless there's a reason I want to reference it)." (r/MachineLearning, 2026-02-10) https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4o4yv1/
5. "W&B for all the runs, but Google docs (tables + free form text if entry is relevant) for the 'noteworthy' ones + eventually a link to the W&B run for each of these runs." (r/MachineLearning, 2026-02-10) https://www.reddit.com/r/MachineLearning/comments/1r0uzf6/d_how_do_you_track_your_experiments/o4l65p1/
6. "Tried to reproduce a result from two months ago and genuinely couldn't figure out which hyperparameters I used." (r/deeplearning, 2025-10-30) https://www.reddit.com/r/deeplearning/comments/1ojorx1/how_are_you_actually_tracking_experiments_without/
7. "Good enough that I can actually find my old experiments now." (r/deeplearning, 2025-10-30, the same post, of the tool the poster moved to) https://www.reddit.com/r/deeplearning/comments/1ojorx1/how_are_you_actually_tracking_experiments_without/
8. "For me MLFlow is rarther a database that store some results but comparison between runs is really restricted." (r/MachineLearning, 2025-04-15) https://www.reddit.com/r/MachineLearning/comments/1jzjy7f/d_experiment_tracking_for_student_researchers/mn7xlvm/
9. "I'm using mlflow and we had to rewrite the UI for our use cases because the web interface is really unusable." (r/MachineLearning, 2024-02-05) https://www.reddit.com/r/MachineLearning/comments/1ajg85m/d_any_larger_teams_switching_away_from_wandb/kp2jj45/
10. "I had something really important saved in my local storage for a site i was using. Being the idiot that i am, i completely forgot that information was still in the local storage and i cleared all my cache and cookies, wiping that data in the local storage too." (r/chromeos, 2024-02-16, of another site that kept work in the browser) https://www.reddit.com/r/chromeos/comments/1askfza/help_me_retrieve_data_deleted_from_local_storage/
11. "I accidentally cleared site settings on Firefox, deleting my generated images" (r/firefox, 2023-05-20, of an image tool that kept its results in the browser) https://www.reddit.com/r/firefox/comments/13n997s/how_to_recover_local_storageoffline_website_data/

People:
- **Ines Okoro**, operations planner who ran the same scenario four times this month and must put two of the runs in a board paper on Friday. HEXACO: honestyHumility 0.70, emotionality 0.40, extraversion 0.45, agreeableness 0.55, conscientiousness 0.90, openness 0.50.
- **Dev Marsh**, hobbyist who ran three scenarios last night and wants the strangest one back. HEXACO: 0.50, 0.30, 0.65, 0.50, 0.25, 0.90.
- **Petra Lindahl**, analyst who cleared her browser yesterday and is afraid last week's run is gone. HEXACO: 0.65, 0.85, 0.35, 0.60, 0.70, 0.45.

## 2. The first-time visitor (named for this screen)

Someone who pressed Library in the header from the home page, a README or a forum link. No run, no key, no account. They want to see what a finished run looks like before they give the product anything.

- **Job, in their words:** "at least try the thing" (quote 7, carried).
- **Tool today:** none for this job; they try demos linked from Hacker News and GitHub.
- **The first five things they look for:** a finished example of what the product makes (quotes 1 and 2); one clear thing to press (quote 3); something of value before any setup (quotes 5 and 6); something that works with no key (quote 7); what it costs to go on (ASSUMED).
- **What makes them leave in five minutes:** a blank page that leaves them to guess (quotes 1 and 4); several equal links and no one action (quote 3); steps before anything shows (quotes 5 and 6). Quotes 1 to 4 are builders describing their own first-time users, so they are second-hand; that a visitor leaves for these reasons is ASSUMED beyond what those builders report.
- **What they would pay for:** nothing on the first visit (ASSUMED).
- **Their words:** example, blank, first thing, try, value, setup.

Quotes:
1. "Now they're alone with a blank page and they have to guess what "done" looks like. A lot of people don't guess. They close the tab and tell themselves they'll come back, and they don't." (Indie Hackers, 2026-10-19, a founder on the empty first screen of their own product) https://www.indiehackers.com/post/my-dashboards-empty-state-was-the-first-screen-every-new-user-saw-and-it-said-nothing-fNZ1XRtw9Lk6tkLs0aju
2. "Show a finished example, not a blank." (Indie Hackers, 2026-10-19, the same post) https://www.indiehackers.com/post/my-dashboards-empty-state-was-the-first-screen-every-new-user-saw-and-it-said-nothing-fNZ1XRtw9Lk6tkLs0aju
3. "If there are three buttons on an empty screen, there's really zero." (Indie Hackers, 2026-10-19, the same post) https://www.indiehackers.com/post/my-dashboards-empty-state-was-the-first-screen-every-new-user-saw-and-it-said-nothing-fNZ1XRtw9Lk6tkLs0aju
4. "for someone who just installed it, a blank screen leaves them wondering what to do, and that's usually where they drop off." (Indie Hackers, 2026-10-20, a comment under the same post, of the commenter's notes app) https://www.indiehackers.com/post/my-dashboards-empty-state-was-the-first-screen-every-new-user-saw-and-it-said-nothing-fNZ1XRtw9Lk6tkLs0aju#comment-vHYsFHHPBoI2FAbbC31l
5. "the UX feels… bad? Like either bloated, too many steps before you get value, or just generally annoying to learn." (r/mlops, 2025-09-25, of run and trace tools) https://www.reddit.com/r/mlops/comments/1nptet5/anyone_else_feel_like_wb_langfuse_or_langchain/
6. "the setup overhead for most of these tools is brutal before you see any real value." (r/mlops, 2025-10-05) https://www.reddit.com/r/mlops/comments/1nptet5/anyone_else_feel_like_wb_langfuse_or_langchain/nhy9ozp/
7. Carried: "It seems like Google, of all companies, can afford to let prospective developers at least try the thing they want you to pay for." (Hacker News, 2024-07-03, of a Google developer demo) https://news.ycombinator.com/item?id=40868985
8. Carried: "As a total novice, the ability to run a bunch of experiments quickly and cheaply, even if there isn't a 1:1 mapping to the real world, seems like a huge win." (Hacker News, 2025-08-02) https://news.ycombinator.com/item?id=44767346

People:
- **Maya Brandt**, student who followed a forum link on her phone between lectures. HEXACO: 0.55, 0.50, 0.70, 0.60, 0.30, 0.85.
- **Colin Reyes**, staff engineer who reads what is on a page before he presses anything. HEXACO: 0.65, 0.35, 0.30, 0.45, 0.90, 0.55.
- **Aiko Tran**, designer wary of pasting a key into a site she has not used. HEXACO: 0.75, 0.85, 0.40, 0.65, 0.60, 0.50.

## 3. The agent builder who watches the bill (named for this screen)

The product's agent builder, on the day the invoice arrives. A developer who runs multi-agent systems on their own model key and needs to know what each run cost and which runs were wasted.

- **Job, in their words:** "tell where the money goes" (quote 1).
- **Tool today:** Langfuse or LangSmith, or their own table of model calls (quotes 2 and 5). Prices were not read in this round: UNVERIFIED.
- **The first five things they look for:** what each run cost (quote 1); which runs failed and what those cost (quote 3); cost, time and model on one row (quote 5); the total for a stretch of days, to find the day a bill jumped (quote 4); their runs out of the tool as a file (quote 6).
- **What makes them leave in five minutes:** a total with no figure for each run (quotes 1 and 4); failed runs that do not show (quote 3). That these make them leave is ASSUMED.
- **What they would pay for:** a tool that shows the cost of each run: "I'd have a tough time developing another agentic system without it." (quote 2). That they pay for it is ASSUMED: quote 2's author runs theirs locally.
- **Their words:** cost per run, where the money goes, failed runs, spend, breakdown, flying blind.

Quotes:
1. "Agent runs cost $10+ each and I can't tell where the money goes." (r/LLMDevs, 2026-10-06, the post's title) https://www.reddit.com/r/LLMDevs/comments/1wythgo/agent_runs_cost_10_each_and_i_cant_tell_where_the/
2. "You get per model cost breakdowns, latency, input and output payloads (config dependent), tool calls, etc. I'd have a tough time developing another agentic system without it. Would feel like flying blind." (r/LLMDevs, 2026-10-06, of Langfuse run locally) https://www.reddit.com/r/LLMDevs/comments/1wythgo/agent_runs_cost_10_each_and_i_cant_tell_where_the/pe60hgk/
3. "Failed runs were about a third of spend and they were invisible, because the run that eventually succeeded looked cheap on its own." (r/AI_Agents, 2026-08-10) https://www.reddit.com/r/AI_Agents/comments/1vkiwun/how_are_you_guys_measuring_your_cost_per_agent_run/p2ugriq/
4. "Sometimes the bill spikes and I genuinely don't know: Which project caused it" (r/LLMDevs, 2026-03-22) https://www.reddit.com/r/LLMDevs/comments/1s0cuh8/anyone_else_getting_unexpected_ai_bills_how_are/
5. "they track all the data you need, prompts, timings, token, model...also is a good way to present all this information to customers" (r/LangChain, 2026-03-03, of trace tools) https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/o8e720s/
6. "LangSmith = vendor lock in of your *data*." (r/LangChain, 2026-03-04) https://www.reddit.com/r/LangChain/comments/1rjktte/langsmith_vs_langfuse/o8ofgkl/

People:
- **Tomasz Wren**, backend engineer who has to say on Monday what last week's forty runs cost. HEXACO: 0.60, 0.40, 0.35, 0.40, 0.90, 0.60.
- **Rin Castell**, tinkerer who tries every new agent framework the week it ships and never reads a total. HEXACO: 0.50, 0.30, 0.60, 0.55, 0.25, 0.95.
- **Noor Haddad**, sole maintainer who pays for every model call herself. HEXACO: 0.70, 0.80, 0.40, 0.55, 0.70, 0.50.

## The product's other personas, not named for this screen

- **The skeptical researcher** comes for the reason behind an answer, which lives on Chat and Reports. On Library they meet one thing only, the exported run file, which persona 3's quote 6 already asks for.
- **The colony-sim player** plays one colony at a time and keeps a chronicle, not a ledger of runs. That they would use a sortable list is ASSUMED and decides nothing here.
- **The team lead who pays** meets a run through a link someone sent or a file someone exported, not through this list. ASSUMED.

## What this file does not show

No session with a real visitor of Paracosm was run for this round, and the site's own analytics hold too few visits to this tab to rank anything (`analytics.md`). The quotes say what people who keep runs in other tools ask of a list of runs; they do not say that those people would use this one.
