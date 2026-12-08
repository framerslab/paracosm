# Competitors: the pages a searcher meets before this one

Round: the new `/digital-twin` page, 2026-12-08. Every page below was read on 2026-12-08: the search results through Serper (Google's results page), each page's main content through Firecrawl. A claim with no page read behind it is marked UNVERIFIED. Nothing here is a claim about how a product works inside; it is what each page says and shows.

## How the pages were found

Six queries, the words a buyer types (the persona file's "The buyer's words"), run on 2026-12-08:

| Query | What ranks, in order |
|---|---|
| digital twin API | a 2019 paper on an API model for digital twins (a university copy and IEEE); **Azure Digital Twins APIs and SDKs** (Microsoft Learn, 2025-01-27); a LinkedIn article; Wikipedia, "Digital twin"; **Autodesk Tandem API** (a 2023 class); IBM, "What is a digital twin?"; a 2024 paper on a REST interface for twins of buildings. Related searches: "Azure Digital Twins" |
| LLM digital twin | an arXiv survey of language models for digital twin modelling (2025-03-04); a consultancy's blog post; an OpenReview paper; **Columbia DAPLab, Digital Twins** (2025-12-10); two papers on factory machines; a construction vendor; a post on the Twin-2K-500 data set |
| LLM digital twin of a person API | an avatar-clone skill page; **NN/g, "Digital Twins: Simulating Humans with Generative AI"** (2025-08-01); a how-to on a meeting stand-in; an arXiv study; two Reddit threads; the Twin-2K-500 repository; **neuroflash, Digital Twins API**; a 2026 study write-up |
| synthetic users API | **Synthetic Users**; an explainer; **NN/g, "Synthetic Users: If, When, and How"** (2024-06-21); a survey report on synthetic users; another product's docs under a like name; a list of seven tools |
| digital twin API LLM agents simulate customers | an arXiv paper on agents as customers (2025-09-25); Stanford HAI on simulating 1,000 people (2025-05-20); a vendor's playbook; Columbia DAPLab |
| agent-based simulation API LLM | an arXiv survey (2023-12-19); a 2024 paper; the Reddit thread persona 1 is built from; an explainer; a reading list; AgentTorch |

What the list says:

1. **"Digital twin API" is the machine sense.** Every product on the first page for it models equipment, buildings or plants. A page that wants this query has to say in its first sentence that it twins people, teams and markets, or the searcher reads two paragraphs before learning it is the wrong kind (persona 4).
2. **The person sense lives under "LLM digital twin" and "synthetic users".** Those results are papers, a usability authority's two articles and a few products. No result on those pages is an open-source library with a request a developer can copy; neuroflash's API page is the nearest.
3. **No page for either head query shows a run.** The products show a score, a quote or a form.

Paracosm's own pages were on none of the six first pages read.

## The top performers

Top by where they rank for the page's queries, and by being the names the personas' threads use.

### neuroflash, Digital Twins API

https://neuroflash.com/digital-twins-api/ (title "Digital Twins API - neuroflash"). On the first page for "LLM digital twin of a person API".

- **What it does well.** The first screen is a claim, two keys ("Get a free API key", "Read the docs") and a code block with a request and its response: `curl https://api.neuroflash.com/v1/twins/query` with a segment, a prompt and an input, answered by a score, a rationale, `profiles_polled` and `credits`. Under the keys: "Includes 5,000 free credits per day, self-serve, no subscription." Further down a visitor picks a use case and an audience and reads pre-made answers ("Pre-produced Digital Twins responses", the page's own label).
- **What it does badly.** The proof is a percentage: "85-95% prediction parity", "1,000,000+ real survey profiles", "80+ studies", with no study linked beside the figures on the page. The personas' threads distrust exactly this (persona 2, quote 3; the product file's persona 6, quote 4: "I'm yet to find on what basis is your accuracy score being built on"). The response is one score for one question: nothing to compare it with. Every section opens with a small uppercase label ("ONE KEY · 7 DOMAINS · 88 ENDPOINTS", "PLATFORM", "HOW TO START", "WORKFLOW").
- **Price for this job.** Free credits each day, then credits; the page names no price. UNVERIFIED beyond the page.
- **The one thing to learn.** The request and its response, as code, on the first screen, with a free way to make the call beside it.
- **The one thing not to copy.** An accuracy percentage as the headline proof, and a label above every heading.

### Synthetic Users

https://www.syntheticusers.com/ (title "Synthetic Users: the world's #1 synthetic research platform") and https://www.syntheticusers.com/pricing. First for "synthetic users API".

- **What it does well.** It says what it is for and what it is not: "Synthetic Users is designed as a discovery co-pilot, not a replacement for real research." It names the buyer's doubt on the page: "The most common question we get is: how do we know it's accurate?" and links its comparison studies.
- **What it does badly, in its buyers' words.** "the "can't give you a reason why" part is really the dealbreaker imo" (r/UXResearch, 2026-10-14, the product file's persona 4, quote 1, https://www.reddit.com/r/UXResearch/comments/1x5nvp5/synthetic_users_genuinely_useful_or_a_shortcut/pgp0bhy/). The only key on the first screen is "Book demo"; there is nothing to run. The proof row is figures: "85 - 92% Synthetic-organic parity", "21+ Peer-reviewed papers".
- **Price for this job.** "$40-63" a typical interview against "$80-120" for an agency, "on annual plans powered by a single Research Token pool" (the pricing page). The product file read annual plans from $12,500 on 2026-12-06.
- **The one thing to learn.** One sentence that places the tool before real research, never in place of it.
- **The one thing not to copy.** A call with a salesperson as the only way to see it work.

### Artificial Societies

https://societies.io/ (title "Artificial Societies | Simulate High-Value Audiences with AI"). Its launch thread is where four of the personas' quotes come from (https://news.ycombinator.com/item?id=44755654, 2025-08-01, 114 points).

- **What it does well.** A claim in three words a buyer remembers, "Simulate decisions that matter.", and named use cases with a case study each.
- **What it does badly.** The page asks for a demo booking with a form that asks how large the decision's impact is in dollars. Its proof is "89.6% top-line accuracy". Its launch readers asked for what the page still does not show: "the secret sauce shouldn't be secret. How is that determined what are the factors." (Hacker News, 2025-08-01, https://news.ycombinator.com/item?id=44758436) and "Is there any way to know [...] whether the actual outcome matched what your simulation predicted?" (Hacker News, 2025-08-02, https://news.ycombinator.com/item?id=44766808).
- **Price for this job.** Not on the page. UNVERIFIED.
- **The one thing to learn.** Say the job in the buyer's verb: simulate, before you act.
- **The one thing not to copy.** A method the page will not show.

### Azure Digital Twins APIs and SDKs

https://learn.microsoft.com/en-us/azure/digital-twins/concepts-apis-sdks (Microsoft Learn). Second for "digital twin API", and the query's related search. A different job: models of physical environments.

- **What it does well.** It is a reference a developer can act on: the interfaces by name, a table of SDKs by language, limits stated as numbers, and the page's last change dated.
- **What it does badly for a first reader.** It opens on the vendor's own structure ("Control plane overview", "Data plane overview"), and never says in a sentence what a twin is or shows one.
- **The one thing to learn.** Limits as plain numbers, and a date on the page.
- **The one thing not to copy.** Opening with how the service is organised, before what a call does.

### The two reference pages a careful reader has already met

- **NN/g, "Digital Twins: Simulating Humans with Generative AI"** (2025-08-01, https://www.nngroup.com/articles/digital-twins/): "A digital twin is a genAI-based model of a particular individual that can be used to predict both individual and population-level preferences and behaviors." It sets a twin (one person, much information) at one end of a line and a synthetic user (a group, little information) at the other, and ends on consent and transparency. A reader from here expects the page to say what the twin is built from.
- **Columbia DAPLab, Digital Twins** (2025-12-10, https://daplab.cs.columbia.edu/projects/digitaltwins/): "AI agents designed to simulate the behavior, preferences, and decision-making processes of specific human individuals", with three publications, one titled "LLM Generated Persona is a Promise with a Catch". A reader from here expects limits to be stated.

## The weak ones

Weak by a sign each: a product that left the category, a pitch its readers turned down, an announcement nobody took up, a page that ranks and says nothing.

### Roundtable, "Using AI to Simulate Surveys"

Launched on Hacker News on 2023-07-25 (https://news.ycombinator.com/item?id=36865625, 121 points): language models trained on survey data to answer surveys.

- **What it got wrong, in its readers' words.** "Either it's confirmatory and wasn't a question worth asking in the first place or it's surprising and people need real data to evaluate the response." (Hacker News, 2023-07-26, https://news.ycombinator.com/item?id=36872093). A reader tried the sandbox and found 16 per cent of a group would not buy a headset at $3.50; the company's account answered "One of our major weaknesses right now is sensitivity to price" (the same thread, https://news.ycombinator.com/item?id=36866049).
- **The sign it lost.** The company's site is now a different product: https://roundtable.ai/ carries the title "Proof of Human" and sells bot detection (read 2026-12-08).
- **What Paracosm already does better.** A run gives its control arm, the same subject, leader and seed with no change, so a surprising result has something to be read against (`README.md`, "Digital twins: subjects and interventions"; the form in `../live/run-digital-twin-1440-light.png` shows the seed and the turns).
- **The mistake it warns against.** An answer with nothing beside it to check it by.

### A tool pitched as "1000 AI Agents that predict A/B tests conversions"

A post in r/digital_marketing, 2025-04-13, score 0 (https://www.reddit.com/r/digital_marketing/comments/1jyb4hp/i_built_1000_ai_agents_that_predict_ab_tests/).

- **What it got wrong, in its readers' words.** "A/B testing is done to account for the unpredictable randomness of human decision making. [...] How can you possibly simulate that?" (2025-04-13, 7 points, persona 2's quote 5) and "If you don't even access the store data then there's no way this is any use/even real." (2025-04-14, https://www.reddit.com/r/digital_marketing/comments/1jyb4hp/i_built_1000_ai_agents_that_predict_ab_tests/mn1eq09/).
- **The sign it lost.** The post's score of 0 and its top replies.
- **What Paracosm already does better.** It does not claim to predict a conversion rate: the Run tab's own words are "Test one change on one person or organisation and read how they respond, turn by turn." (`../live/run-digital-twin-1440-light.png`).
- **The mistake it warns against.** The word "predict" with a number after it.

### WorldSim

A small open-source TypeScript engine (https://github.com/francemazzi/worldsim, 97 commits when read), announced in two threads on 2026-04-07 that scored 1 and 2 points.

- **What it got wrong.** Its author says so: "I'm still figuring out where it's actually useful vs just interesting." (r/LLMDevs, 2026-04-07, https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/oerpnyh/). The page is a README: a claim, tables of links, no run to watch.
- **The sign it lost.** The two announcements' scores, and a reader's question it could not answer yet: how personalities stay apart over a run (persona 1, quote 6).
- **What Paracosm already does better.** A hosted demo that runs in the browser with no account (`../live/run-digital-twin-1440-light.png`), and people defined by six numbers the run keeps (the HEXACO profile in `docs/HTTP_API.md`, the `leader` field).
- **The mistake it warns against.** An engine with no worked example on its page.
- **What it gets right, kept.** The thread it started is the best statement of what a developer wants first-class in such an interface (persona 1, quote 2).

### The blog post that ranks second for "LLM digital twin"

https://www.allwyncorp.com/blog/what-are-digital-twins-and-can-they-be-used-with-large-language-models (a consultancy's post; the page's title tag is the company's name alone).

- **What it got wrong.** It defines the words and lists three uses in general terms, with words run together in the text ("Oneof the primary roles", "physicalsystems"), no example, no code and nothing to try.
- **The sign.** It ranks on the phrase alone: a page with a worked example and a request to copy can outrank it. That it can is ASSUMED; that the page is thin is read.
- **What Paracosm already does better.** A request and a response that exist (`docs/HTTP_API.md`, the `simulate-intervention` section).
- **The mistake it warns against.** A page written for the phrase, with nothing only its author could have written.

## What Paracosm does better

Each line has their page and ours.

| | Theirs | Ours |
|---|---|---|
| Something to read a result against | neuroflash's response is one score and a rationale (https://neuroflash.com/digital-twins-api/) | A control arm: the same subject, leader and seed with no intervention (`README.md`, "Digital twins"; the seed on the form, `../live/run-digital-twin-1440-light.png`) |
| A way to see it work now | "Book demo" (https://www.syntheticusers.com/, https://societies.io/) | The Digital twin tab runs in the browser with no account (`../live/run-digital-twin-1440-light.png`, `../live/run-digital-twin-390-dark.png`) |
| The method, to read | "the secret sauce shouldn't be secret" was asked of a competitor (https://news.ycombinator.com/item?id=44758436) | The source is open under Apache-2.0, and the route's fields and status codes are written down (`docs/HTTP_API.md`) |
| A run, turn by turn | A score, a quote or a form on every page read | "read how they respond, turn by turn" (`../live/run-digital-twin-1440-light.png`) |

A line that was considered and cut: "more accurate". Nothing of ours measures it, and the page says nothing of the kind.

## Lessons

| # | Lesson | From | Changes |
|---|---|---|---|
| 1 | Take: the request and its response, as code, high on the page | neuroflash | Feature 5 |
| 2 | Take: a free way to try, said beside the key | neuroflash | Feature 2 |
| 3 | Avoid: an accuracy percentage as proof | neuroflash, Synthetic Users, Artificial Societies | Features 1 and 6 |
| 4 | Avoid: a small uppercase label above each heading | neuroflash | Every feature |
| 5 | Beat: a sales call as the only way on | Synthetic Users, Artificial Societies | Feature 2 |
| 6 | Take: one sentence that places the tool before real research | Synthetic Users | Feature 6 |
| 7 | Beat: say which kind of digital twin in the first sentence | Azure and every result for "digital twin API" | Feature 1 |
| 8 | Avoid: opening on how the service is organised | Azure | Features 1 and 4 |
| 9 | Beat: give every result something to be read against | Roundtable | Feature 4 |
| 10 | Avoid: a page with nothing running on it | WorldSim, the blog post | Features 2 and 3 |

## Limits

- One reading of each page on one day, as text. The competitors' first screens were not captured as pictures in this round; each "theirs" above is a link to the page read.
- "Top" is where a page ranked for six queries on one day and which names the personas' threads use; no traffic figure was read.
- No competitor's paying customer was interviewed. What their users say is what was written in public threads.
