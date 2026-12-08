# Personas: who the /digital-twin page is for

Round: the new `/digital-twin` page, 2026-12-08. The product's persona file is `docs/design/chat-redesign-2026-12-06/research/personas.md` (six personas, read at their sources on 2026-12-06, two days before this round). This file adds what this screen needs: four personas named for a public page that a person reaches from a search result, each built from what real people wrote, with the link and the date of every quote.

How the quotes were found: Google results through Serper for the page's queries and for forum threads (the queries are in `competitors.md`, "How the pages were found"), then each Reddit thread read whole from the public archive and each quote checked again with the thread reader, which returned the comment's own link and date; each Hacker News quote read on its own item. A want with no quote is marked ASSUMED and decides nothing.

## 1. The developer who tests a change in code (named for this screen)

A developer or a small team that already calls a model from code and wants to try a product change, a price or a policy on simulated people before shipping it.

- **Job, in their words:** "stress-test config changes before rollout" (quote 1); "simulate user behavior before building a feature" (the title of the thread quotes 2, 3 and 6 are under).
- **Tool today:** their own loop of model calls with a persona prompt (quote 4), or a small engine of their own (the thread's author built one in TypeScript).
- **The first five things they look for:** the request and the response, as code (ASSUMED from quote 2: they name what they want "first-class in the API"); a check that stands outside the simulated person's own judgment (quote 2: "terminal conditions"); a record of every decision and why (quote 2: "interaction traces"); what keeps the people apart and stable over a run (quotes 1 and 6); a way to run it now, without a sales call (ASSUMED here; the product file's first-time visitor has the quotes: "at least try the thing").
- **What makes them leave in five minutes:** a page that could be a prompt (quote 4); a claim with no comparison behind it (quote 5: "calibration ... instead of vibes"); no control over what the model is told (quote 7). That these make them leave is ASSUMED: the quotes name the fault, not a departure.
- **What they would pay for:** ASSUMED: nothing to the product; they pay their model provider for runs on their own key. No quote speaks of paying.
- **Their words:** stress-test, before rollout, edge cases, traces, terminal conditions, persona, drift, consensus, wrapper.

Quotes:
1. "been doing something similar to stress-test config changes before rollout. main pain point i ran into: agents with similar initialization priors form consensus way too fast and miss edge cases entirely" (r/LangChain, 2026-04-07) https://www.reddit.com/r/LangChain/comments/1seq66e/using_llm_agents_to_simulate_user_behavior_before/oerrogr/
2. "three things i'd want first-class: 1. **objectives, not scripts.** [...] 2. **terminal conditions.** a way to define what success and failure look like that's separate from the agent's own judgment. [...] 3. **interaction traces.** every action, every page state, every decision the agent made and why." (r/LLMDevs, 2026-04-09) https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/of3i3m7/
3. "the tricky part isn't generating the simulated behavior - it's making sure the simulated users actually exercise the edge cases real users hit." (r/LLMDevs, 2026-04-07) https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/oerz7n4/
4. "What exactly are these tools doing that I can't do by typing "You are a 35-year-old marketing manager who cares about ROI. I'm going to show you my new pricing page. React authentically." into ChatGPT?" (r/AI_Agents, 2026-04-12, the post) https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/
5. "It only becomes meaningfully different when it adds grounded source data, keeps longitudinal state across sessions, and shows calibration against real user responses instead of vibes. Otherwise you're buying nicer prompts and dashboards, not synthetic users." (r/AI_Agents, 2026-04-12) https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/ofq5oei/
6. "Does the coalition pattern hold when you swap the underlying model, or collapse when you go from Claude to a smaller local one? And how are you anchoring personalities so drift doesn't eat the scenario halfway through an 8-step run?" (r/LLMDevs, 2026-04-07) https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/oevcc0g/
7. "if you can't control everything (incl the sys prompt) then you basically control nothing for these LLMs" (r/AI_Agents, 2026-04-12) https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/ofqs0sg/

The people:
- **Tomás Rey**, backend engineer who must say by Thursday whether a shorter sign-up can ship. HEXACO: honestyHumility 0.60, emotionality 0.40, extraversion 0.35, agreeableness 0.45, conscientiousness 0.90, openness 0.55.
- **Wren Achebe**, solo builder who installs every new agent library the week it ships. HEXACO: 0.50, 0.30, 0.65, 0.55, 0.25, 0.95.
- **Noor Haddad**, sole maintainer who watches what each model call costs her. HEXACO: 0.70, 0.85, 0.40, 0.55, 0.70, 0.50. (The product file's person for its agent builder, kept, with her emotionality as this round plays it.)

## 2. The product person weighing a change (named for this screen)

A product manager, a marketer or a research lead who has heard of synthetic users, is asked about them at work and doubts them. On this page they decide whether the thing is honest about what it is. This persona joins the product file's skeptical researcher (4) and team lead who pays (6); their quotes there stand, and the ones below are new.

- **Job, in their words:** "pre-research" (quote 4); "a sparring partner, not as evidence" (the product file's persona 4, quote 4).
- **Tool today:** interviews and A/B tests with real people; a vendor of synthetic respondents pushed at them (Synthetic Users, annual plans from $12,500, read 2026-12-06 in the product file; its home page on 2026-12-08 gives "$40 to $63 per typical interview", https://www.syntheticusers.com/).
- **The first five things they look for:** a plain statement that these are simulated people (the product file's persona 4, quote 3); what the result is compared with (quote 5; quote 8); where it fails (quote 2); a reason behind an answer (the product file's persona 4, quote 1); an example close to their own work (ASSUMED).
- **What makes them leave in five minutes:** a claim that it replaces asking people (quotes 4, 6 and 7); an accuracy figure with no basis (the product file's persona 6, quote 4); answers that are "too good" (quote 1). That these make them leave is ASSUMED.
- **What they would pay for:** a narrow, early use (quote 6; the product file's persona 6, quote 1: "worth it for very specific things").
- **Their words:** pre-research, gut-check, real humans, niche, confident, carbon copies, replace.

Quotes:
1. "I tried this a few months ago, it failed dismally. [...] The answers were too good and didn't give me any insight into how much a person cared about particular things." (r/ProductManagement, 2025-08-26) https://www.reddit.com/r/ProductManagement/comments/1mzqewz/synthetic_testing_is_it_working_for_you/naq7hny/
2. "I regularly conduct tests with quant data, half human and half synthetic - the synthetic falls apart when the audience is anything too far removed from gen pop." (r/Marketresearch, 2025-08-30) https://www.reddit.com/r/Marketresearch/comments/1n3sp9t/reconciling_academic_data_on_synthetic_users_with/nbg3qh0/
3. "LLMs always sound confident about their answers, whether right or wrong." (r/Marketresearch, 2025-08-30) https://www.reddit.com/r/Marketresearch/comments/1n3sp9t/reconciling_academic_data_on_synthetic_users_with/nbgyli1/
4. "Cool idea as long as it's framed as "pre-research" rather than a straight replacement for real humans." (r/UXResearch, 2025-11-21) https://www.reddit.com/r/UXResearch/comments/1i0xi5e/ab_testing_and_uxr_is_too_slow_what_if_ai_agents/nq2thzg/
5. "A/B testing is done to account for the unpredictable randomness of human decision making. Because we can't know if button above picture or button below picture works better. How can you possibly simulate that?" (r/digital_marketing, 2025-04-13) https://www.reddit.com/r/digital_marketing/comments/1jyb4hp/i_built_1000_ai_agents_that_predict_ab_tests/mmx96sr/
6. "At this point, I don't use synthetic research alone, unless there is an extreme time or money constraint and I'm willing to take a risk." (r/ArtificialInteligence, 2025-09-17) https://www.reddit.com/r/ArtificialInteligence/comments/1nj8hhy/could_ai_digital_twins_replace_customer_surveys/neofrtp/
7. "Users are human individuals who share a common goal. AI "users" are all carbon copies of each other." (r/UXResearch, 2025-01-14) https://www.reddit.com/r/UXResearch/comments/1i0xi5e/ab_testing_and_uxr_is_too_slow_what_if_ai_agents/m71nhk3/
8. "Either it's confirmatory and wasn't a question worth asking in the first place or it's surprising and people need real data to evaluate the response." (Hacker News, 2023-07-26, under the launch of a product that simulated surveys) https://news.ycombinator.com/item?id=36872093

The people:
- **Helen Moreau**, senior researcher asked by her director to assess simulated respondents this quarter. HEXACO: 0.85, 0.45, 0.40, 0.45, 0.90, 0.50.
- **Jonah Pike**, product manager with no research budget who wants a quick read before a sprint. HEXACO: 0.50, 0.35, 0.75, 0.60, 0.30, 0.85.
- **Samira Qureshi**, research lead who fears a slide that says "the AI said" in front of her leadership. HEXACO: 0.80, 0.85, 0.35, 0.50, 0.75, 0.40.

(The three are the product file's people for its persona 4, kept so their reactions can be read across rounds.)

## 3. The researcher comparing simulation tools (named for this screen)

A person who has built agent-based models and is reading what language-model agents add: a graduate student, a social scientist, a data scientist with a statistics habit.

- **Job, in their words:** "I'm a stats nerd, so I'm just here for the data." (quote 4).
- **Tool today:** NetLogo, Mesa or plain Python (quote 1); a paper's reference code.
- **The first five things they look for:** what is fixed and what a model writes (ASSUMED from quotes 2 and 5); whether a run can be repeated with the same seed (ASSUMED from quote 2); a comparison arm (quote 4); how people are kept distinct and stable (quotes 2 and 3); the method and the source, to read (ASSUMED; quote 6 shows they read the method closely).
- **What makes them leave in five minutes:** a prediction claim with no outcome to check it against (quote 4); one model asked to play everyone (quote 5); no way to verify (quote 7). That these make them leave is ASSUMED.
- **What they would pay for:** ASSUMED: nothing; they want open source they can read and cite. No quote speaks of paying.
- **Their words:** agent-based model, seed, replicate, validate, control, drift, consensus, trap question.

Quotes:
1. "A lot of people that I know use NetLogo; this seems to be one of the standards. Personally, I tend to just write my models in plain python" (r/Simulate, 2020-12-06) https://www.reddit.com/r/Simulate/comments/k7ghmn/what_do_you_use_for_agentbased_models/getadvi/
2. "Does the coalition pattern hold when you swap the underlying model [...]? And how are you anchoring personalities so drift doesn't eat the scenario halfway through an 8-step run?" (r/LLMDevs, 2026-04-07; persona 1's quote 6, asked as a researcher would) https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/oevcc0g/
3. "agents with similar initialization priors form consensus way too fast and miss edge cases entirely" (r/LangChain, 2026-04-07; persona 1's quote 1) https://www.reddit.com/r/LangChain/comments/1seq66e/using_llm_agents_to_simulate_user_behavior_before/oerrogr/
4. "Is there any way to know if you ran a simulation of your message on Hacker News, and whether the actual outcome matched what your simulation predicted? I'm a stats nerd, so I'm just here for the data." (Hacker News, 2025-08-02) https://news.ycombinator.com/item?id=44766808
5. "Chatbots are the wrong approach. You should construct personalities and use the various traits and components of the marketing message as considerations for a utility AI that determines what action it will take when presented with the content." (Hacker News, 2025-08-01) https://news.ycombinator.com/item?id=44761724
6. "the park et al paper isn't just a persona approach, they compare the demographic vs. persona vs. their interview-context pipeline approach and find that their pipeline outperforms on the GSS task but not really on the behavioral ones." (r/AI_Agents, 2026-04-16) https://www.reddit.com/r/AI_Agents/comments/1sj4ogh/most_synthetic_user_ai_tools_are_just_chatgpt/ogivn2b/
7. "You don't trust, you verify. Same methods you use to filter bad human respondents from a panel apply here. You can ask trap questions." (r/Marketresearch, 2025-09-03) https://www.reddit.com/r/Marketresearch/comments/1n3sp9t/reconciling_academic_data_on_synthetic_users_with/nc6rl1m/

The people:
- **Ingrid Solheim**, doctoral student choosing a tool for a thesis chapter due in March. HEXACO: 0.80, 0.50, 0.30, 0.50, 0.90, 0.60.
- **Kofi Mensah**, data scientist who forks a repository before he reads its page. HEXACO: 0.55, 0.30, 0.55, 0.50, 0.30, 0.95.
- **Marta Weiss**, postdoc whose last paper drew a reviewer's question about replication. HEXACO: 0.75, 0.85, 0.35, 0.55, 0.80, 0.45.

## 4. The searcher who means machines (named for this screen; the first-timer)

A person who typed "digital twin API" and means the older sense of the words: a model of a machine, a building or a plant, fed by sensors. The results for that query are that sense (`competitors.md`: Azure Digital Twins, Autodesk Tandem, IBM). They have never heard of this product, and the page is not for their job; it owes them one sentence that says so before they scroll.

- **Job, in their words:** "My boss recently told me to get an understanding of digital twin" (the post of a thread found in the same search, r/PLC, https://www.reddit.com/r/PLC/comments/1p2yxy2/digital_twin_anyone/, read in the search result only: UNVERIFIED as a quote, so it decides nothing).
- **Tool today:** Azure Digital Twins, Eclipse Ditto, a plant's own models (quote 6).
- **The first five things they look for:** which kind of digital twin this is (quotes 2, 4 and 5); something to point at (quote 3); a device or sensor interface (quote 6); a picture of the thing (quote 3); where to go if this is the wrong kind (ASSUMED).
- **What makes them leave in five minutes:** nothing wrong with leaving: this is the wrong product for a plant. What wastes their time is a page that does not say which kind it is until they have scrolled (ASSUMED from quotes 2 and 4).
- **What they would pay for:** nothing here.
- **Their words:** model, sensor, live data, asset, as-built, buzzword.

Quotes:
1. "Isn't a digital twin bassically just a very good model?" (r/engineering, 2021-11-03, 147 points) https://www.reddit.com/r/engineering/comments/qlx6bd/this_weeks_annoying_buzzword_digital_twin/hj60kff/
2. "It's a buzzword, so it will be abused to fit any preconceived idea the implementer has." (r/engineering, 2021-11-03) https://www.reddit.com/r/engineering/comments/qlx6bd/this_weeks_annoying_buzzword_digital_twin/hj618xd/
3. "I guess I'm waiting for someone to point at something and say this is my digital twin." (r/digitaltwin, 2021-12-15) https://www.reddit.com/r/digitaltwin/comments/rgnpyo/i_get_what_a_digital_twin_is_but_i_dont_know_what/honuuzi/
4. "Personally, I feel the term is almost completely useless at this point." (r/ControlTheory, 2026-10-20) https://www.reddit.com/r/ControlTheory/comments/1xb37if/what_do_you_think_about_digital_twins/phxz58a/
5. "Some people use "digital twin" to mean any simulation or digital model." (r/ControlTheory, 2026-10-20) https://www.reddit.com/r/ControlTheory/comments/1xb37if/what_do_you_think_about_digital_twins/phxx4c4/
6. "A Digital Twin framework like Eclipse Ditto might be starting point as one option to create a digital twin. Utilizing Ditto, you are able to create digital twins being virtual representations and providing APIs to interact with real world devices." (r/digitaltwin, 2021-12-17) https://www.reddit.com/r/digitaltwin/comments/rgnpyo/i_get_what_a_digital_twin_is_but_i_dont_know_what/howhl18/

The people:
- **Pavel Dvorak**, controls engineer at a small integrator whose manager asked for "a digital twin" by the end of the month. HEXACO: 0.65, 0.45, 0.35, 0.50, 0.85, 0.40.
- **Dana Whitfield**, facilities analyst who opens ten search results in tabs and closes nine in a minute. HEXACO: 0.50, 0.35, 0.60, 0.45, 0.30, 0.80.
- **Yusuf Karim**, junior engineer afraid of recommending the wrong tool to his team lead. HEXACO: 0.70, 0.85, 0.40, 0.60, 0.65, 0.50.

## The product's other personas

From the product file, read with this round and not named for this screen: the run watcher (1), the first-time visitor (2), the agent builder (3) and the colony-sim player (5). Two of the first-time visitor's quotes bear on this page's key and are used in `../FEATURES.md`: "Why do I need to supply an API key to try their demo? Seems absurd" (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868312) and "It seems like Google, of all companies, can afford to let prospective developers at least try the thing they want you to pay for." (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868985). Both were read at their sources for the product file on 2026-12-06 and not read again for this round.

## The buyer's words

How people name the job and the pain, quoted, for the page's heading and keys:

| Their words | Who | Source |
|---|---|---|
| "simulate user behavior before building a feature" | a developer, a thread's title | r/LangChain and r/LLMDevs, 2026-04-07, https://www.reddit.com/r/LLMDevs/comments/1seq3ky/using_llm_agents_to_simulate_user_behavior_before/ |
| "stress-test config changes before rollout" | a developer | persona 1, quote 1 |
| "what if you could simulate your customers before running anything live?" | a marketer, a post | r/ArtificialInteligence, 2025-09-17, https://www.reddit.com/r/ArtificialInteligence/comments/1nj8hhy/could_ai_digital_twins_replace_customer_surveys/ |
| "synthetic users", "AI personas", "customer twins", "digital twins" | product people and marketers | the titles and posts of the threads above |
| "pre-research" | a researcher | persona 2, quote 4 |
| "just a very good model" | an engineer, of the older sense | persona 4, quote 1 |

What people type into a search, read from Google's results page for each query on 2026-12-08 (through Serper; the list of results is in `competitors.md`):

| Query | "People also ask" | Related searches |
|---|---|---|
| digital twin API | What is a digital twin example? Is digital twin the same as AI? What software is used for digital twins? Is digital twin still relevant? | Azure Digital Twins; Azure Digital twin tutorial |
| LLM digital twin | What is a digital twin in AI? What are the four types of digital twins? What is the difference between a model and a digital twin? | Llm digital twin github; Llm digital twin review; Cognitive digital Twin |
| LLM digital twin of a person API | Can a digital twin be a person? Can I create a digital twin of myself? | Human digital twin AI; Human digital twin examples; Generative AI digital twin |
| synthetic users API | What is a synthetic user? What are synthetic AI personas? | Synthetic users pricing; Synthetic personas market research; Synthetic consumers |

The site's own search data (Search Console's non-branded queries, Bing's AI Performance report) was not read: this unit holds no access to either. `analytics.md` says so and names the read as the first thing the next round does.

## What every persona shares

- They want to know what a result is compared with. The developer asks for a check outside the agent's own judgment, the product person for a basis, the researcher for a control and an outcome. The product's answer is its own: the control arm, the same subject, leader and seed with no intervention.
- They distrust a claim of accuracy. No persona's quote asks for a percentage; several mock one.
- They read "digital twin" in two senses, and only one of them is this product's.

## Limits

- The quotes are what people wrote in public threads about tools of this kind, not about this product. No user of this product was interviewed, and the product's own support mail and recordings were not read.
- Persona 4's job line is UNVERIFIED and marked so; its six quotes are checked.
- Each "what makes them leave" and "what they would pay for" line is ASSUMED unless a quote says it, and is marked.
- The research was gathered and written by the round's one session with the search tools, and each quote was checked again by the thread reader, a tool, and not by a second reader: `citation-check.md` says what that check covers and what it does not.
