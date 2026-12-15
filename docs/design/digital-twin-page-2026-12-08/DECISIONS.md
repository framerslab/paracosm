# Decisions: the new /digital-twin page (round of 2026-12-08)

Decided by the product designer of this round on 2026-12-08. The spec this round answers is the body of issue #483 (it has no later change). The feature list is `FEATURES.md` beside this file, and the research is in `research/`. Any line here can be overturned; nothing in it waits for a pick.

**The state of the round, first.** The research, the feature list, the words and these decisions are done. **No picture was drawn, so no look is picked and nothing was judged.** Both drawing seats were out on the day: `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)` and `seat missing: gemini (weekly quota, resets 2026-12-12 22:07 UTC)`, each confirmed by a request the seat refused. The round's five picture prompts and its brief are written and wait in `prompts/` for the first seat back. What the build can start without a picture, and what it must not settle until one is judged, is said under "The pictures" and "Build order".

## What is built today

Read at master 3b3ea61 and on the live site (captures in `live/`, taken 2026-12-08 at 1440 and 390 px in both looks with one headless browser).

- **The page.** It does not exist. `https://paracosm.agentos.sh/digital-twin` answers 404. `SITE_PAGE_PATHS` in `src/server/site-pages.ts` (lines 29 to 35) holds about, faq, contact, privacy and terms.
- **The template it will share** (`live/about-1440-light.png`, `live/faq-390-light.png`): `sitePageHtml` in the same file writes one document for each small page: the shared header (`assets/site-header.js`), a head band with one h1 (`.sp-title`, 40 px at 1440, 28 px at 390, weight 600) and a lead at 18 px, then bands with an h2 at 28 px and text at 18 px on a line of at most 72 characters, in a column 1200 px wide, over the shared foot (`src/server/site-footer-links.ts`). The head carries a title, a description, a canonical link, Open Graph tags and one JSON-LD block whose type each page names (`WORDS`, lines 166 to 197).
- **What a searcher for a digital twin API meets instead** (`live/home-1440-light.png`): the home page, whose title is "Paracosm: Open-Source Digital Twin API to Simulate What-Ifs" and whose lead begins "Paracosm is an open-source digital twin API." over a replay of a Mars colony run.
- **The product the page explains** (`live/run-digital-twin-1440-light.png`, `live/run-digital-twin-390-dark.png`): the Run tab's Digital twin section at `/sim?tab=quickstart&make=twin`. A heading, "Test one change on one person or organisation and read how they respond, turn by turn.", three examples (Patient · treatment, Jurisdiction · ordinance, Market · launch), a form for a subject and an intervention whose empty fields show "patient-001", "Maria Chen" and "12-week semaglutide protocol", and under it "Run digital twin", "Clear" and "2 turns · seed 11 · economy preset" (`src/dashboard/src/components/digital-twin/InterventionDemoCard.tsx`).
- **The route.** `POST /api/quickstart/simulate-intervention` (`docs/HTTP_API.md`, from line 795): one subject, one intervention, an optional leader, 1 to 6 turns (2 by default), seed 11 by default; it returns the run's `RunArtifact`. The route runs the arm with the intervention. The control arm, the same subject, leader and seed with no intervention, runs from TypeScript with `twin.simulate()` (`README.md`, "Digital twins: subjects and interventions").
- **Clips that exist** (`assets/demo/`): `digital-twin-maria-2-hero.mp4`, a patient, linked from the README; `digital-twin-atlas-lab-hero.mp4`, an organisation, 55 seconds, recorded on an earlier interface of the dashboard. Neither shows the worked example in today's tab.

**What the live look does well.** The small pages are calm and the product's own: warm parchment and warm near-black grounds, Inter for words under JetBrains Mono for the wordmark, the header links and code, one amber underline for where you are, one filled rust key, hairline edges, and a column that leaves the right third of a wide screen empty so the text reads at 72 characters. This round keeps all of it. What the template has never held is a picture of the product, and this page adds one.

## Where the page sits

- **Address:** `/digital-twin`, a child of the home page, a sibling of `/about` and `/faq`, served by the same frame.
- **Links in:** a row in the header's More menu (its Paracosm group, above FAQ); a link in the foot after Docs; the words "digital twin API" in the home page's lead; the FAQ's digital twin answer; `README.md`'s Digital twins section; `docs/HTTP_API.md`'s section for the route; `llms.txt` and `llms-full.txt`; the sitemap with a lastmod date. Feature 7 holds the words of each.
- **Links out:** the demo's Digital twin tab (twice: the filled key, and a text link in the closing sentence); the page's own request section; the HTTP API docs' section; `/faq`; the repository and the package page.
- **The spec's words "the header's Docs".** At master Docs is a plain link to `/docs` and holds no menu (`assets/site-header.js` line 107), so the page's place in the header is More's menu. If the build finds the API docs' home has a list of guides, the page is listed there too.

## What visitors do today

`research/analytics.md` holds the read. The page does not exist, no event names it, and this round could read neither the site's count nor its search data. So no figure decides a feature in this round. One fact stands in: on 2026-12-08 no page of the site was on the first page of Google's results for any of the six queries this page is written for.

## What the page compares, and the counts

| View today | What it compares | This round |
|---|---|---|
| The Digital twin tab's result | One arm: the final state against the initial state ("Final state · delta vs initial", `DigitalTwinPanel.tsx` line 321) | Untouched. The page's figure sets the two arms of one recorded run side by side, which no screen of the product does today (feature 4) |
| The home page's replay | Two leaders of one colony, turn by turn | Untouched; a different comparison, not repeated on this page |

Counts, read from the code and the docs: a twin run compares 2 arms, always 2; a run over HTTP is 1 to 6 turns, 2 by default and 2 in the demo's tab; a subject carries at most 40 signals and 40 markers. The figure is specified and tested at 1, at the recording's own count and at 6 turns, each arm named in words.

The product's signature, the living grid, is not part of a twin run's own screen (one subject; `DigitalTwinPanel.tsx` holds a state, a trajectory and a fingerprint), so this page draws none. The brand's mark stays in the header.

## The cut

A page of this kind is the first screen and at most three further blocks. Every candidate block was asked: would it fit a competitor's page unchanged, and does the screen above it already prove it?

| Block | Fate | Reason |
|---|---|---|
| The first screen: the heading, the lead, the line on which kind of twin, the key row, the clip | Kept | Only this product can show this run |
| One run, two arms, with the figure | Kept | The one thing no page read shows: a result with its control beside it |
| The call: the request, the response, the TypeScript example | Kept | The developer's first question, and the request is this product's own |
| What a twin run tells you, with the demo's limits | Kept, short | The product person's first question; said once, at the end |
| How it works in three steps | Merged into "One run, two arms" | The figure is the explanation |
| The route's status codes and every field | Moved to `docs/HTTP_API.md`, linked | A copy would drift |
| Questions and answers | Moved to `/faq`, whose digital twin answer links here | The site has one FAQ |
| The six trait values and how a leader is written | Moved: the home page and `/about` explain them | Not this page's subject |
| A list of industries or use cases | Cut | Fits any competitor's page unchanged |
| An accuracy or parity figure | Cut | None exists, and the personas distrust it |
| Logos and testimonials | Cut | The product has none to show |
| A second filled key at the end | Cut | The closing sentence holds a text link to the same tab |
| A form that runs a twin on the page | Cut | The demo's tab is that form; a stand-in would be a simpler copy of the app's own screen |

## The rut, and the directions

The page this category ships by default: a centred claim, two keys, a row of three figures with per cent signs, three cards of use cases, a booking form. Its predictable opposite: a docs page of tables with no picture. The literal reading of "digital twin": two human silhouettes, or a wireframe head. None is this product's. What is true of Paracosm and of no page read is that a run has a control arm from the same seed, that the request is one a developer can read in a minute, and that the product can be watched running in a browser tab with no account.

The visual system is fixed: the product's tokens, Inter and JetBrains Mono, its mark and its header. So the directions differ in structure and in what carries the first screen. Seven were written down, from the audience's whole world and four families of material:

1. The site's own small page, finished (the product's own material).
2. Two lines leaving one node, the brand's branching mark drawn large (the product's own material).
3. A call going in and a run coming out: three panes that touch (software: a terminal beside a screen).
4. The request itself as the picture (software: a code pane).
5. A ruled record sheet with two columns (print: a trial's protocol sheet).
6. A chart recorder's strip with two pens (an instrument). Not drawn: its idea, two traces, is in direction 2 without the borrowed machine.
7. A railway board with two tracks from one platform (mechanical). Not drawn: a metaphor with nothing of the product in it.

Five are briefed, each as one first screen at 1440 by 900 in the dark look (`prompts/r1-*.txt`): d1 the live look refined; d2 two arms; d3 request, run, response; d4 the call; d5 the record sheet, the set's one print metaphor. Every tile shows the product working: the Digital twin tab with the worked example filled in, or the request and the response as code.

## Decided

| # | Decision | Reason and source |
|---|---|---|
| 1 | The heading names the category and one thing the ranking pages do not say: "Digital twin API: run one person with your change and without it" | The category noun is the search's own; the trait is the control arm. No heading read on a competing page claims it (`research/competitors.md`). The developer asks what a tool does that a prompt does not (persona 1, quote 4) |
| 2 | One quiet line under the lead says this is the people kind of digital twin | Every first-page result for "digital twin API" is the machine kind (`research/competitors.md`); persona 4's quotes 4 and 5; all three simulated machine searchers (S1) |
| 3 | The filled key opens the demo's Digital twin tab; no form, no booking, no account | "at least try the thing" (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868985); the top competitors' only way on is a booked call |
| 4 | The request and its 200 response are on the page as code, with Copy visible at rest | Persona 1, quote 2; the one competing page that shows a request is the one that ranks for the API query. On the home page the code pane's Copy hides until the pane is pointed at (`assets/landing.css` line 2547); on this page copying is the developer's main act, so the key stays visible |
| 5 | The worked example is Dana Okafor and "Three-step setup", the one `README.md` and `docs/HTTP_API.md` use | One example in three places cannot drift, and the repository's doc-example check can hold all three. It is not medical, as the spec asks |
| 6 | The two arms are drawn from a recording of that example made in CI, never from typed figures | A figure typed by hand would be a made-up result shown as real. Persona 3's quote 4 asks for the data |
| 7 | The page says where each arm runs: the HTTP route and the demo's tab run the arm with the change; the control arm runs from TypeScript | It is what the code does today (`docs/HTTP_API.md`, "The run is the arm with the intervention."). A heading that implied more would state an unbuilt thing |
| 8 | No accuracy, parity or prediction figure, and the word "predict" is not on the page | No study of this product exists. Persona 2, quote 3; the product file's persona 6, quote 4; the fate of the tool pitched on predicting A/B tests |
| 9 | The last block says in three short paragraphs what a twin run is for and what it is not | Persona 2, quotes 4 and 6; Synthetic Users' own sentence, the one thing on its page worth taking |
| 10 | The clip plays only after a press, for every visitor, and its play key sits in the row under the picture | The spec asks for the poster until a press under reduced motion; one behaviour for all is simpler and costs a visitor one press. Nothing is drawn over a product shot on a first screen (the site's rule) |
| 11 | The two arms are a figure with a text equivalent, not a table | The site's rule for tables (sorting, a date filter) fits a list of records, not four turns of one run |
| 12 | The phone shows one arm at a time behind a two-part switch, each value carrying the other arm's value under it | Two arms of turn cells do not fit 358 px side by side at 15 px type; the comparison is kept under every figure |
| 13 | The demo's turn count on the key and in the last block is read from the server when the page is written | The demo's limits change in one place (`InterventionDemoCard.tsx` line 228, the server's caps) |
| 14 | The title is "Digital twin API in TypeScript, for people and teams | Paracosm" (63 characters) and the description is the 159 characters in feature 8 | Both lead with the phrase and with the words of the repository's and the package's descriptions ("Digital twin API in TypeScript"); the title carries "people and teams" so a searcher who means machines can tell from the result |
| 15 | The JSON-LD type is TechArticle | Under "Search facts" below |
| 16 | The page's events are the site's own demo-open and copy events with new `from` values | The spec asks for exactly this; `research/analytics.md` names the values and the file that holds the list |

## The heading: what was tried

Each line a first-time reader must be able to say what the product is from. Under each: the category noun, the verb, where, and what a cold reader said.

1. **"Digital twin API: run one person with your change and without it"** (taken)
   `category noun: digital twin API | verb: run [one person] with your change and without it | where: the lead and the title say TypeScript and the browser | cold reader said: "[NEED: a cold reader; none could be started in this round]"`
   Swap: neuroflash "One API for the entire neuroflash stack." (https://neuroflash.com/digital-twins-api/); Synthetic Users "From 1 to 1 million interviews, before lunch." (https://www.syntheticusers.com/); Artificial Societies "Simulate decisions that matter." (https://societies.io/); Azure, its product's name with "APIs and SDKs"; all read 2026-12-08. A run with a control beside it is not observed on the pages read.
2. "Digital twin API for people and teams"
   `category noun: digital twin API | verb: none | where: none | cold reader said: "[NEED]"`. Not taken: it names the kind and no job, and a competitor that twins survey respondents could say it. Its words went to the title.
3. "Digital twin API: one subject, one change, and the same run without it"
   `category noun: digital twin API | verb: none | where: none | cold reader said: "[NEED]"`. Not taken: "subject" is the interface's word, not a visitor's.
4. "Test a change on a simulated person before you ship it"
   `category noun: none | verb: test a change | where: none | cold reader said: "[NEED]"`. Not taken: without the category noun a visitor from the search does not find its words on the first screen.

The cold reads (a stranger given the heading alone; five readers on the drawn first screen for five seconds) did not run: no second reader could be started. They are the first check when the first screen is drawn.

## Search facts

- **The query.** "digital twin API" is the head term the spec names; its first page is the machine sense. The person sense is searched as "LLM digital twin", "synthetic users API" and "AI digital twin of a person" (`research/personas.md`, "The buyer's words"; `research/competitors.md`, "How the pages were found"). The page carries the head term in its title, heading, lead and description, and the person sense in its quiet line and its last block.
- **The structured data's type and what it can earn.** TechArticle: a headline, a description, the page's address, a date of last change, the site as its part, the software as its subject, the publisher, and the clip's poster as its image. It can help a result show the right title, date and picture. It earns no software rich result: Google asks for the site's own ratings or reviews for that (https://developers.google.com/search/docs/appearance/structured-data/software-app, read for the designer's method on 2026-11-30, not read again today), and the page has none. It carries no FAQ markup: none is earned since 7 May 2026 (https://developers.google.com/search/updates, the same reading).
- **The page's preferred picture.** The clip's poster: the Digital twin tab with the worked example's result, captured by CI, with no caption burned into it. The clips that exist carry a burned-in caption line; this page's poster is captured without one.
- **The Search generative AI setting.** Not read: this round held no access to Search Console. The build's owner reads it once (Settings, Search generative AI) and writes it here.

## What the personas changed

- **The line that says which kind of twin** (feature 1) exists because of persona 4 and the search results; the first draft had no such line.
- **The request key in the first row** (feature 2) exists because persona 1 names what they want "first-class in the API" (quote 2), and two simulated developers and a researcher looked for the request first (S2, SIMULATED).
- **The figure of two arms** (feature 4) is the page's answer to the one want every persona shares: something to read a result against (persona 1, quote 2; persona 3, quote 4; persona 2, quote 8).
- **The last block** (feature 6) was written from the product person's words: "pre-research" (quote 4), "LLMs always sound confident" (quote 3).
- **The worked example is not a patient.** The spec asks it; three simulated people left or wavered at the tab's patient fields (S4, SIMULATED, no real evidence beside it).
- **No price and no trait values on the page:** no simulated person looked for either here.

## What the competitors changed

- Take, neuroflash: the request and its response as code, and a free way to try said beside the key (features 5 and 2).
- Take, Synthetic Users: one sentence that places the tool before real research (feature 6).
- Avoid, neuroflash, Synthetic Users, Artificial Societies: a percentage as proof (decision 8).
- Avoid, neuroflash: a label above each heading (feature 1, QA step 5).
- Beat, Synthetic Users and Artificial Societies: a booked call as the only way on (decision 3).
- Beat, Azure and the whole first page for the head term: say which kind of twin in the first screen (decision 2).
- Beat, Roundtable: give a result something to be read against (decision 6).
- Avoid, WorldSim and the ranking blog post: a page with nothing running on it (feature 3).

## What the evidence changed

Each decision beside the real words for it and against it. Where a simulated reaction and a real quote disagree, the quote wins.

| Decision | For | Against | Outcome |
|---|---|---|---|
| Lead with the control arm (1, 6, 7) | "a way to define what success and failure look like that's separate from the agent's own judgment" (r/LLMDevs, 2026-04-09, https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/of3i3m7/); "whether the actual outcome matched what your simulation predicted?" (Hacker News, 2025-08-02, https://news.ycombinator.com/item?id=44766808) | Both quotes ask for a check against what really happened. A control arm is a second simulation, not an outcome | Kept, and narrowed: the page calls a difference between the arms "a lead to check" and says a second pair of runs with another seed is a fair test (feature 6). It never calls the control arm a validation |
| Say it is a simulation and place it before research (9) | "framed as "pre-research" rather than a straight replacement for real humans" (r/UXResearch, 2025-11-21, https://www.reddit.com/r/UXResearch/comments/1i0xi5e/ab_testing_and_uxr_is_too_slow_what_if_ai_agents/nq2thzg/) | "Literally anything is better than depending on AI for original thinking or unique insights." (r/ProductManagement, 2025-11-02, https://www.reddit.com/r/ProductManagement/comments/1omlemk/do_you_use_synthetic_users_ai_personas_for_user/nmqd261/) | Kept. The page does not argue with the second reader; it says what a run is for in one sentence and makes no claim that would need defending |
| No accuracy figure (8) | "LLMs always sound confident about their answers, whether right or wrong." (r/Marketresearch, 2025-08-30, https://www.reddit.com/r/Marketresearch/comments/1n3sp9t/reconciling_academic_data_on_synthetic_users_with/nbgyli1/) | "shows calibration against real user responses instead of vibes" (r/AI_Agents, 2026-04-12, https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/ofq5oei/): a developer wants calibration shown | Kept, with the gap named: the product has no calibration to show. Not taken reopens the figure when a comparison with real outcomes is published |
| The request on the page (4) | "three things i'd want first-class" (the same r/LLMDevs comment) | None found | Kept |
| A free run one press away (3) | "at least try the thing they want you to pay for" (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868985) | "I appreciate the simplicity of a system that allows you to provide your own API key." (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40869680, from the product's persona file) | Kept: the free run first, the visitor's own key said beside it in the last block |
| The line on the machine kind of twin (2) | "Some people use "digital twin" to mean any simulation or digital model." (r/ControlTheory, 2026-10-20, https://www.reddit.com/r/ControlTheory/comments/1xb37if/what_do_you_think_about_digital_twins/phxx4c4/) | "Isn't a digital twin bassically just a very good model?" (r/engineering, 2021-11-03, https://www.reddit.com/r/engineering/comments/qlx6bd/this_weeks_annoying_buzzword_digital_twin/hj60kff/): to some readers the distinction is not worth a sentence | Kept as one quiet line, not a section |
| People kept apart and stable over a run: said nowhere on the page | | "agents with similar initialization priors form consensus way too fast" (r/LangChain, 2026-04-07, https://www.reddit.com/r/LangChain/comments/1seq66e/using_llm_agents_to_simulate_user_behavior_before/oerrogr/); "how are you anchoring personalities so drift doesn't eat the scenario" (r/LLMDevs, 2026-04-07, https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/oevcc0g/) | A real want this page does not answer. A twin run has one subject and one leader, so the question of many agents agreeing belongs to the home page's runs; the leader's six trait values are in the HTTP API docs the page links. Named here so the next round tests whether a sentence is owed |
| A non-medical example (5) | The spec; S4 (SIMULATED) | no real evidence found | Kept on the spec's word. It rests on no real quote, and it is the first thing a real session should test |

## Events

| Control | Event | Fields | Purpose |
|---|---|---|---|
| The page shown | the page view of `/digital-twin` | none | count |
| Run a digital twin | the landing page's demo-open event | `from`: the page's own new value | count; measure after a yes |
| The Digital twin tab link in the closing sentence | the same event | `from`: the page's own new closing value | count; measure after a yes |
| Copy on the install line | the landing page's copy event | `what`: install; `result`: copied or refused | count; measure after a yes |
| Copy on a code pane | the same event | `what`: example; `result`: copied or refused | count; measure after a yes |

`research/analytics.md` names the file and lines. The new values and their tests change together, as the spec asks. Nothing loads before its purpose's yes.

**The figures this change should move.** Of the visitors who open the page, the share who open the Digital twin tab from it: before, none (the page is new); read 14 days after it is live. Visits that reach the page from a search engine, and their queries: before, zero; read 28 days after the page is in the sitemap, beside the same six queries run again. A cell under about twenty visitors is marked small and no "improved" is written on it.

## The pictures

**Not drawn.** What exists:

| File | What it is |
|---|---|
| `live/` (16 captures), `live-contact-sheet-1440.jpg`, `live-contact-sheet-390.jpg` | Today's screens, the bar every candidate must beat: About, FAQ, the Run tab's Digital twin section and the home page's first screen |
| `prompts/brief.md` | The brief for the first drawing seat: the spec, the jobs, the features every tile must show with their words, the five directions |
| `prompts/r1-d1-live-refined.txt` to `prompts/r1-d5-protocol-sheet.txt` | One prompt a direction, each under 2,500 characters with every quoted word in it, for one first screen at 1440 by 900 in the dark look |

What happens when a seat answers, in order, with nothing waiting between the steps:

1. Round 1: the five directions drawn, each with the live About page, the live Digital twin tab and the home page's first screen attached as its references.
2. Each tile measured from its pixels with the designer's sampler (the heading, the lead, the quiet line, the key's labels, the caption, a line of code), and its floor line written beside it: pass or fail, ranking nothing.
3. A cold art director on the tiles beside the live captures: appeal, currency and distinctness, whether each beats the live screen, whether the job's control is among the first three things seen. A cold refuter on the leader: would it be called boring, dated or generic.
4. Round 2: the leader as screens at 1440 and 390 px in both looks: the first screen; the two-arm figure at 1 turn, at the recording's count and at 6; the call; the last block; and the clip's error state, the figure's empty state and a refused copy as tiles of their own. The figure's tiles use the recording's values, so build step 2 comes first.
5. The same twelve simulated people on the candidate finals (`research/reactions.md`), and the cold reads of the heading on the drawn first screen.
6. The picks, with what was not followed, written here.

**What is decided without a picture, and what is not.** Decided: every feature, word, state and link in `FEATURES.md`; the search facts; the events; that the page is the shared small-page frame with the site's own tokens. Not decided: how the first screen is arranged (the clip beside the texts or under them; whether the two arms appear on it), which of the five directions carries the page, and the look of the figure's cells. The build may start on what is decided. For the first screen it uses direction d1, the About page's own column with the clip under the key row, **as a provisional arrangement**: it is the template the spec names and the cheapest to change.

## The judging

None ran. No tile exists to judge, no floor line was measured, and no look is recorded as picked. `seat missing: art director, refuter (nothing to judge)`.

## Found on the way, for other screens

These are not this page's work. Each is named so its own round or issue can take it.

1. **The Digital twin tab's empty fields show a patient** ("patient-001", "Maria Chen", "12-week semaglutide protocol"), and its first example is "Patient · treatment". A visitor sent from a page whose example is a product change lands on a clinical form. The tab also reads an example from its address only for an example with a bundled scenario (`InterventionDemoCard.tsx` lines 247 to 256), so the page's key cannot open the tab with the worked example filled in.
2. **A twin run with no `scenarioId` runs in a world compiled from `scenarios/t2d-glp1-protocol.json`** (`docs/HTTP_API.md`, the `scenarioId` line). The docs' own example, Dana Okafor and a three-step setup, names no scenario, so its result may read in a diabetes clinic's measures. Build step 2 finds out by recording it; if it does, the example names a scenario whose measures fit, in the page, the README and the HTTP API docs together.
3. **The demo's tab and the HTTP route run one arm.** The control arm exists in the package alone. The page says so; a tab that ran both arms would let the page's key show what its heading says.
4. **The README links a clip of a patient** (`digital-twin-maria-2-hero.mp4`) as "Watch a twin run". When the worked example's clip exists, the README's link is the first candidate to point at it.

## Build rules for the look

From the tokens and the template, not from a picture:

- The page is `sitePageHtml`'s frame: `.sp-head` for the first screen, `band()` for each block, the column and paddings of `/about`. No new token, no new typeface, no new weight.
- Code is the site's code pane (`.lp-code`), dark in both looks, with one change on this page: Copy is visible at rest.
- The install line and its Copy are the home page's (`.lp-install`), with their words.
- One filled key on the page. Every other key is outlined at the edge tone.
- No small uppercase word above a heading; no badge, pill or chip; no per cent sign beside the words accuracy, parity or predict.
- Body text 18 px at 1.55, other words 15 px at 1.4, nothing under 15 px; two faces; the monospace for code and the figure's values alone.
- The clip's poster and every picture of the product are the product's own interface captured by CI.
- The components are judged from CI's captures at 390 and 1440 px in both looks, beside `live/`, when they exist; no picture is redrawn to reach a figure.

## Seats and engines

| Seat | State |
|---|---|
| Drawing, Codex | `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`, confirmed by a refused request on 2026-12-08 |
| Drawing, Gemini through the Antigravity CLI | `seat missing: gemini (weekly quota, resets 2026-12-12 22:07 UTC)`: the plan's weekly allowance for Gemini models was at 0 per cent, and the image generator answered the same refusal when driven by a model that had allowance left |
| Any keyed image model | not used: this round draws on subscription seats alone |
| Persona and competitor research | the round's one session, with the search tools; no agent a persona |
| Reactions | the same session, twelve people, engine A; `paracosm: not run`; `persona panel: not run` |
| Citation check | by tool (the thread reader, the items, a string search of the saved pages); `seat missing: a cold citation reader` |
| Rules read | the list's checker and a self-read; `seat missing: a cold rules reader` |
| Art director, refuter, component review | nothing to judge |
| Cold reads of the heading | `seat missing: a cold reader` |

One session did every part of this round, because the machine it ran on could start no second agent that day. Every place where the method asks for a second, cold reader is marked above, and each is owed before the look is recorded as decided.

## Skills run

| Skill | Step | What it changed |
|---|---|---|
| product-designer | the whole run | This record and `FEATURES.md` |
| The research tools (search, page reader, thread reader) | personas, competitors | Four personas from 28 checked Reddit quotes and 8 Hacker News quotes; nine competitor pages; the finding that the head term's first page is the machine sense |
| copywriting, its first-time-visitor tests | the words | The heading took the category noun and a job (four candidates, three turned down); the title took "for people and teams"; the cold reads are marked owed |
| generating-image-mockups | the pictures | Both seats probed and found out; the prompts written to its limits for the Antigravity route (under 2,500 characters, colour codes in the rendering line alone, three references) |
| site-architecture, seo, schema | not invoked as skills | Their questions (the page's parent and links, its query, title, description and structured data) are answered above from the code and the search results |
| landing-page-conversion-audit, cro, seo-audit, fresh-eyes-qa | not run | The page does not exist, so there is no page to walk or score; the first-time walk is owed when CI can capture the built page |
| ui-ux-pro-max, design-taste-frontend, web-design-guidelines | not run | The layout rules came from the site's own template and the round's rules read; a fresh read of the guidelines is marked owed in `research/rules-read.md` |
| product-decision-board | not seated | No pick was contested: every decision above has a recommended answer and its reason, and the look has no candidates yet |

## Build order

One line a step. Steps 1 to 6 need no picture. Step 7 is provisional until the pictures are judged.

1. Add the page to the small-page frame: its path in `SITE_PAGE_PATHS`, its title, description, canonical link, Open Graph tags and TechArticle JSON-LD, its sitemap entry with a lastmod date, its counted path; a failing real-path test first (feature 8).
2. Record the worked example in CI: both arms, the same subject, leader and seed, trimmed to each turn's decision and measures, checked by a schema; read which world it ran in and settle finding 2 (feature 4).
3. Write the first screen's words and key row, with the demo's turn count read from the server and the two events' new values added with their tests (features 1 and 2).
4. Write "The call": the three code panes from the docs' own strings, Copy visible at rest, the page's TypeScript example added to the doc-example check (feature 5).
5. Write "One run, two arms": the text, the figure from the recording at desktop, the switch at phone, the empty state (feature 4).
6. Write "What a twin run tells you" and the closing sentence (feature 6).
7. Record the clip and its poster from today's Digital twin tab with the worked example, and place it on the first screen as direction d1, provisionally (feature 3).
8. Add the ways in: the header's More row, the foot's link, the home page's lead link, the FAQ's answer, the README, the HTTP API docs, `llms.txt` and `llms-full.txt` (feature 7).
9. Capture the built page in CI at 390 and 1440 px in both looks; a cold reviewer judges the captures beside `live/`; fix and capture again.
10. When a drawing seat answers: the picture round as "The pictures" lists it, then re-arrange the first screen to the picked direction.

## Where it is built

`src/server/site-pages.ts` (the page's words and frame), `src/server/site-analytics.ts` and `src/analytics/first-screen-events.ts` (the counted path and the two events' values), `assets/landing.css` (the figure's cells, the visible Copy), `assets/site-header.js` and `src/server/site-footer-links.ts` (the ways in), `src/dashboard/landing.html` (the lead's link and the FAQ's answer), `README.md`, `docs/HTTP_API.md`, `src/dashboard/public/llms.txt`, the demo video workflow (the clip), and `tests/cli` and `tests-e2e/specs` (the real-path test).

## Build notes

One line a change the build made to what this record says, with its reason.

- 2026-12-08, build step 1: the page ships with feature 1's three texts (the heading, the lead and the quiet line) beside its head, because a page of the small-page frame carries its one h1; step 3 adds the key row, the turn count read from the server and the two events. Until step 7 records the clip's poster, the structured data's `image` and the share card are the site's share card (`/brand/social/paracosm-social-1200x630.png`).
- 2026-12-08, build steps 3 and 4 (one change, since API request lands on "The call"): the run key's turn count is `TWIN_RUN_TURNS` (`src/server/digital-twin-example.ts`), the route's default. On the hosted demo it is capped by the demo's turn cap. A test holds the Digital twin tab's own `TWIN_TURNS` to the same figure. The three code panes are written from `src/server/digital-twin-example.ts`, which a test holds equal, character for character, to the README's and `docs/HTTP_API.md`'s blocks. `scripts/check-doc-examples.ts` type-checks the TypeScript example. The page's demo-open and copy events count under `/digital-twin`, as `research/analytics.md` asks, through `countedPageOf`'s `sentFrom`. Every other landing event still counts as the home page's. Two departures from FEATURES.md, each for the same reason:
  - Copy on the install line is shown at rest, as on the panes.
  - At the phone width Copy is 88 px wide from 360 px. Under 360 px the field takes the home page's 308 px and Copy its 54 px, because the command and an 88 px key do not fit 288 px.
- 2026-12-08, build step 2, blocked. The control arm runs only from TypeScript (`twin.simulate()`), which needs an OpenAI or Anthropic key in CI. No workflow of the repository holds one. `POST /api/quickstart/simulate-intervention` on the hosted demo runs only the arm with the intervention, so the live site cannot make the pair either. The step waits for a provider key as a CI secret. Until then the page draws the figure's empty state: the frame, the two arm names and "The recorded run is not in this build."
- 2026-12-08, finding 2, settled from the code rather than a recording. A twin run with no `scenarioId` runs in the world `getDigitalTwinWorld` compiles from `scenarios/t2d-glp1-protocol.json` (`src/server/routes/quickstart.ts`). That world's measures are HbA1c, fasting glucose, weight, BMI and the rest of a clinic's. None of the bundled scenarios (`atlas-lab`, `corporate-quarterly`, `dual-superintelligence-council`, `lunar`, `mars`, `submarine`) measures a person trying a product. The worked example's recording and clip therefore wait on a bundled scenario whose measures fit, as well as on the key. That scenario is named in the page, the README and the HTTP API docs together.
- 2026-12-08, build steps 5 and 6 (one change: the figure's text and the last block share the seed's sentence). `src/server/digital-twin-recording.ts` holds the recording's schema; a file that fails it is treated as absent. The figure is server-written. From 1,100 px it shows the start once, then With the change over Control. Under 1,100 px two native radios in a fieldset named "Arm" switch the arms, so the switch works with scripts off. A caption under a drawn figure names the subject, the change, the leader, the seed, the world and the day and version the runs were made with. The page's body text is set to at most 32em, because 72ch measures Inter's zero and lets a line run past 72 characters.
- 2026-12-08, build step 8 (the ways in), shipped ahead of step 7, whose clip waits on the same recording as step 2. Each link added:
  - More's Paracosm group holds "Digital twin API" above FAQ, and More carries the page's mark on `/digital-twin`.
  - The foot links the page after Docs.
  - The home page's lead links its words "digital twin API".
  - The FAQ's digital twin answer, the README's Digital twins section and the HTTP API docs' section for the route link the page.
  - `llms.txt` and `llms-full.txt` list it with its line.

  The foot now holds eleven links. Its one line from 900 px fits them with 16 px between links under 1,100 px, where the line is 852 px wide, and 20 px from 1,100 px. On the hosted demo, at 390 px, its two columns take a sixth row: 437 px, under the foot's 440 px limit.
- 2026-12-08, from the review of the build's pull request for steps 5 and 6, where the code shows a line of FEATURES.md does not hold. The last block's hosted-demo sentence ended "Your own OpenAI or Anthropic key, entered in Settings, lifts both." The Digital twin tab asks for 2 turns on any key (`TWIN_TURNS` in `InterventionDemoCard.tsx`), so a key lifts the daily limit and not the turns. The sentence now ends "With your own OpenAI or Anthropic key, entered in Settings, it does not."
- 2026-12-08, from the review of the build's pull request for step 8, where the code shows a line of FEATURES.md does not hold:
  - The links into the page from the README, the HTTP API docs and the FAQ said the page "shows a run". Until build step 2's recording is in the build, the page shows the request, the response and how the control arm runs. Those sentences say so, and they return to FEATURES.md's words when the recording ships.
  - FEATURES.md feature 7's QA step 9 asks that focus return to More after a press outside the menu. The shared header returns focus to More after Escape. After a pointer press outside, focus stays where the press put it, as on every page of the site, and this page does not change the shared header.
- 2026-12-10, finding 2 and the second half of finding 1, ahead of build step 2's recording, which still waits for a provider key in CI. The worked example's request now names `"scenarioId": "product-first-week"`, a bundled scenario of one person's first week with a tool (`scenarios/product-first-week.json`):
  - five product-team departments and two product leads;
  - four turns of two days;
  - the measures setup done, minutes to a first result, sessions a week, minutes a session, the return the next day, confidence, frustration, sessions cut short and the chance of quitting.

  The server lifts it from `scenarios/` with no model call, so the example never runs in the clinic world. The page, the README and the HTTP API docs name it together. The Digital twin tab gains the worked example as its first example, Person · product change, drawn from that scenario, so the tab can read it from its address. The page's Run a digital twin key and its closing link open `/sim?tab=quickstart&make=twin&twin=product-first-week` with the example chosen and its fields filled, and a run of it names the scenario. FEATURES.md's "Not taken" entry for the tab opening with the worked example filled in is therefore taken. Feature 2's QA step 1 still holds, since the tab drops the parameter from the address once it has read it. Like every file in `scenarios/`, the new one has its row on the home page, the home page's counts read eight, and the leaders test measures it. A bold and a safe leader end apart on a declared score on 61 of 61 seeds. Its row's Run key opens the Digital twin tab on the worked example, as T2D + GLP-1 Care's opens it on the patient, because a two-leader run raises a one-person scenario to one person a department. The tab's result panel labels the scenario's measures, shows only the person's measures, and draws setup done, the return the next day and confidence as its trajectory. The tab's run of the example sends its subject's `new-to-tool` marker and its intervention's risk, so it sends the request the docs show.

  Review found that every twin run, the clinic world's included, starts a roster of 100 people: the route passes no population, and the kernel falls back to 100. The tab's line says 1. That predates this change and is #555.
- 2026-12-11, build step 2, done: the recording is made outside CI. `scripts/record-twin-recording.ts` runs both arms on a provider key, in the first-week scenario (`product-first-week`), with the README's subject and intervention, the server's default twin leader (`DEFAULT_DIGITAL_TWIN_LEADER`), 2 turns and seed 11. It keeps each run's artifact so the file can be trimmed again with no model call, and writes `assets/digital-twin-recording.json`, which fails the script when it does not pass its schema. A decision is shown in the leader's words, without the option's id, and a turn with two decisions shows both. No CI secret is needed, so the workflows carry no provider key.
- 2026-12-11, build step 7, done: the clip is recorded outside CI by `scripts/remotion/record-twin-clip.mjs` against the live Digital twin tab with the worked example filled in. The hosted demo runs one simulation a visitor a day, so the recording runs on an OpenAI key of the recorder's own (`TWIN_OPENAI_KEY`), held in the tab as Settings holds a visitor's key, and the wait's caption leaves out the demo's keys. Captions are drawn by the browser as pictures and laid over the clip, so the edit needs no font support in ffmpeg. `--edit <file.webm> --cuts …` edits a kept recording again with no new run. The files are in `assets/demo/`: the clip in H.264 and VP9 (22.9 s, the wait at 8×), its poster (the run's result) and its captions track. The poster is the page's picture for search and shared links.
- 2026-12-11, build step 7, fix: the recorded clip is 534 KB (MP4) and 634 KB (WebM). Chromium's first ranged read under `preload="metadata"` covered the whole MP4, so the clip was fully fetched before any press. The player now preloads none: no request for the clip's files is made until Play the clip, and the press loads it. The Play key wears `.lp-star`, whose `grid-area: star` names the first screen's grid. In the clip's row it took an implicit column and pushed the fold's title off the key's row at 320 px. The row now sets `grid-area: auto` on it, as the key row above already does.
- 2026-12-11, build step 7, fix: at 320 px "What the clip shows" wraps to two lines beside the 120 px key, and the row aligned to the top, so the title's centre sat 14 px below the key's. The title row is now a 48 px flex row that centres its words, with a chevron drawn in CSS as on the site's other folds. Play the clip is 48 px tall to match, so one line or two, the key and the title share one line of sight.
- 2026-12-11, build step 7, review fixes: when the WebM source fails and the MP4 plays, frames playing now bring back the player's controls and the key's Pause state. A press after every source failed loads the sources again before the pause check, so one press retries. The key's label wraps inside its 120 px at 200 per cent text. The hosted demo lists only the encodes it holds, and with neither it shows the poster alone. A track that cannot be read leaves the poster, and the page still renders. The recorder takes its pass or fail from the run's own answer: the server's error as given, a stopped run, a provider error or a turn count other than 2 records nothing. It makes every file in a folder of its own and moves them into the output together, so a failed run or edit leaves the last clip whole and writes last-failure.json. It never removes the recording given to `--edit`, stops on an option with no value, refuses cuts that leave a part with no length, and takes an edit's poster from the result's frames.
- 2026-12-15, build step 9, the cold read of the page at 390 and 1440 px in both looks. One fix: at 1440 px the turn cells were held to 200 px, so with the recording's 2 turns the right half of the figure was empty and Control stood a screen below With the change. The turns now share the figure's width and a turn's measures stand in columns, which takes the figure from 1,836 to about 950 px tall, with a turn of one arm still over the same turn of the other. The filled key's label reads 5.8 to 1 in the dark look, inside its own floor of 4.5 to 1.
