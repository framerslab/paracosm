# Competitors: asking simulated people why

Round: Chat (`/sim?tab=chat`), 2026-12-06. The job: after a simulation, a person asks the people in it what happened and why.

How this file was made. Products were found with search tools (Firecrawl search, Serper and Tavily, reranked) on 2026-12-06. Every claim below was read on the page named beside it on that day. What users say is quoted with its link and date. A claim with no page behind it is marked UNVERIFIED. Nothing here is a claim about a product's internals, and no product was installed or run, so "not found" always means not found on the pages read. A separate cold check of every line is in `citation-check.md`; its findings are folded in below.

## How the products were chosen

- **Top:** the products a person meets first for this job. MiroFish is a widely starred project of the category: a Reddit post of 2026-10-10 carries "(77.6k stars)" in its title (https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/). Synthetic Users is the product researchers name when they discuss simulated respondents ("dedicated platforms like Synthetic Users", r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3b9oxh/). Artificial Societies launched on Hacker News with 114 points (2025-08-01, https://news.ycombinator.com/item?id=44755654). AgentSociety is the research platform whose paper names interviews and surveys as built-in tools (https://arxiv.org/html/2502.08691v1). RimTalk and EchoColony are the two RimWorld mods of the kind read here: 1,693 and 496 ratings on the Steam Workshop (https://steamcommunity.com/sharedfiles/filedetails/?id=3551203752 and https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750); neither is claimed to be the most rated.
- **Weak or generic:** the forms of the same feature that leave a visitor with nothing to do, or that people name as the thing that failed them. The sign for each is given, or said to be missing.

## Top products

### MiroFish

Read: https://github.com/666ghj/MiroFish (README), 2026-12-06.

- **What it ships for this job:** the fifth step of its workflow is "Deep Interaction: Chat with any agent in the simulated world & Interact with ReportAgent". The step before it is "Report Generation: ReportAgent with rich toolset for deep interaction with post-simulation environment". So there are two ways to ask: one person, or a reporter that speaks for the whole world.
- **How a person gets there:** by installing it. The quick start has the person "Edit the .env file and fill in the required API keys" (`LLM_API_KEY=your_api_key`) and start a backend and a frontend, or run Docker.
- **Price:** free, AGPL-3.0, on the person's own model key and machine.
- **Screen states (empty, loading, error, limit):** UNVERIFIED. The README shows no screen of the chat step and this round did not install it.
- **Does well:** asking is a named step of the product, not an extra.
- **Does badly, in users' words:** "This repo is heavy on concept and light on proof." (2026-10-10, https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf1gb8y/); "Give them thousands of personas and you mostly get one opinion in a thousand costumes." (2026-10-11, said of agent swarms in general by a commenter in the MiroFish thread, https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf7rf07/); "What's this for?" (2026-10-10, https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf1b9lu/).
- **Learn:** make asking a first-class step with its own place.
- **Do not copy:** a key and a setup before the first conversation.

### Synthetic Users

Read: https://www.syntheticusers.com/ and https://www.syntheticusers.com/pricing, 2026-12-06.

- **What it ships for this job:** "Interview them, test products and concepts on them, and get answers in minutes". Its page says it shows "what they would do, and why". The pricing table lists "Iterative follow-up questions". Each respondent is a named person with a role ("Meet Maya Chen, B2B Procurement Officer").
- **Words it uses about itself:** "A research workflow. Not a chat interface." and "designed as a discovery co-pilot, not a replacement for real research".
- **How a person gets there:** the page's key is "Book demo".
- **Price:** "Plans start at $12,500/year"; "$40 to $63" a typical interview.
- **Screen states:** UNVERIFIED. The product sits behind a demo call.
- **Does well:** every respondent is a person with a name and a role, and the page says plainly what the tool is not.
- **Does badly, in researchers' words:** "the "can't give you a reason why" part is really the dealbreaker imo" (r/UXResearch, 2026-10-14, https://www.reddit.com/r/UXResearch/comments/1x5nvp5/synthetic_users_genuinely_useful_or_a_shortcut/pgp0bhy/); "it's important to me that the output does not give a false sense of having spoken with real users." (r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/). These are said of simulated respondents as a kind; neither thread is about this product alone.
- **Learn:** say what the tool is and is not in one line, where the person meets it.
- **Do not copy:** a sales call before the first question.

### Artificial Societies (Societies.io)

Read: https://news.ycombinator.com/item?id=44755654 (launch thread, 2025-08-01), 2026-12-06.

- **What it ships for this job:** "AI simulations of your target audience": a message is tested on a simulated audience and scored. Its founder in the thread: "Free to try at app.societies.io" (https://news.ycombinator.com/item?id=44759558).
- **Screen states:** UNVERIFIED. This round read the thread, not the app.
- **Does well, in users' words:** "Nice work, clean demo." (https://news.ycombinator.com/item?id=44762604); "I like the user interface and user experience." (https://news.ycombinator.com/item?id=44767925).
- **Does badly, in users' words:** "I read the accuracy report and I'm yet to find on what basis is your accuracy score being built on." (https://news.ycombinator.com/item?id=44764080); "the secret sauce shouldn't be secret. How is that determined what are the factors." (https://news.ycombinator.com/item?id=44758436); a director of market research tested a headline "for a service I'm pretty sure does not work based on engagement I've done with the target audience" and "got a score of 81 - "Very high"" (https://news.ycombinator.com/item?id=44767925).
- **Learn:** free to try on the first visit.
- **Do not copy:** a result with no visible basis.

### AgentSociety

Read: https://arxiv.org/html/2502.08691v1 and https://agentsociety.readthedocs.io/en/latest/02-development-guide/01-experiment.html, 2026-12-06.

- **What it ships for this job:** the paper: "To help people directly observe the behavior of social agents in environments and allow users to engage in direct conversations or surveys with the agents, we develop a GUI program." The guide: "After the simulation ends, we collect citizen agents' feelings about the hurricane through questionnaire surveys". A message can also be sent to one agent as an intervention ("Send message (`message`): Send a text to a specified agent").
- **Price:** free, open source.
- **Screen states:** UNVERIFIED. This round read the paper and the guide, not the program.
- **Does well:** two ways of asking, one person in conversation or many people with the same survey.
- **Does badly:** no user complaint was found in this round.
- **Learn:** the same question put to more than one person is a tool of its own.
- **Do not copy:** nothing found to avoid on the pages read; the paper says its program lets users converse with and survey agents directly.

### RimTalk and EchoColony (RimWorld mods)

Read: https://steamcommunity.com/sharedfiles/filedetails/?id=3551203752 (RimTalk, 1,693 ratings) and https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750 (EchoColony, 496 ratings), 2026-12-06.

- **What they ship for this job:** EchoColony: "With EchoColony, you can talk to them directly." and "Their responses aren't random - they reflect what they've lived, how they feel, and what they remember." Its chat lets the player "customize the tone of the conversation, delete messages, and export the full chat history". RimTalk's page lists a community add-on, RimTalk Expand Memory, that "Adds a structured, tag-based memory system and timeline UI to track past events and relationships". What RimTalk itself ships for this job was not read in this round: UNVERIFIED.
- **How a person gets there (EchoColony):** a button on a selected colonist ("This mod adds a new button when selecting a colonist that lets you start a conversation with them").
- **Price:** free. EchoColony's page recommends "a free desktop app that provides both AI text and voice without needing API keys or technical setup. Just install it, log in, and EchoColony will detect it automatically." So its first conversation needs no key of the player's own, and does need the game, the mod and that app installed and logged in to.
- **Does well:** the post that announced EchoColony on r/RimWorld ("I made a mod to talk with your colonists!", 2025-04-13) drew 887 points (https://www.reddit.com/r/RimWorld/comments/1jyjov5/i_made_a_mod_to_talk_with_your_colonists/); a joke under it shows what players want to ask: "Waiting for the moment when someone asks "who do you think i am to you colonist?"" (https://www.reddit.com/r/RimWorld/comments/1jyjov5/i_made_a_mod_to_talk_with_your_colonists/mmz17ok/).
- **Does badly, in players' words (the same thread, under EchoColony's announcement):** "Looks like it's just a wrapper for Gemini to simulate talking to colonists while ingame." (https://www.reddit.com/r/RimWorld/comments/1jyjov5/i_made_a_mod_to_talk_with_your_colonists/mmz784s/); a colonist that answers "I can't speak on events involving violent loss of blood because it goes against my moral programming" (https://www.reddit.com/r/RimWorld/comments/1jyjov5/i_made_a_mod_to_talk_with_your_colonists/mmz8ro3/). EchoColony's own page lists, among its fixes, a defect this screen must not repeat: "colonists with similar names no longer talk to themselves" (https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750).
- **Learn:** the person is opened from where they are seen, and the answer comes from what that person lived.
- **Do not copy:** a chat with no visible tie to the events, which players read as a wrapper.

## Weak or generic forms

### The Stanford Generative Agents code

Read: https://github.com/joonspk-research/generative_agents (README), 2026-12-06.

- **What it got wrong for a visitor:** there is nothing to try. The person sets up an OpenAI key ("Replace `<Your OpenAI API>` with your OpenAI API key"), runs two servers and watches a replay at a local address.
- **The sign:** two and a half years after the release, under the announcement of the code: "Is there a web version? Please, someone, release one, there is only the demo" (r/AI_NPC, 2026-02-03, https://www.reddit.com/r/AI_NPC/comments/15ufpb8/the_famed_stanford_smallville_is_officially/o3c6sky/).
- **Warns against:** a recording in place of a conversation.

### OASIS interviews

Read: https://docs.oasis.camel-ai.org/cookbooks/twitter_interview, 2026-12-06.

- **What it got wrong for a visitor:** the interview exists only as code. A researcher writes `ManualAction(action_type=ActionType.INTERVIEW, action_args={"prompt": ...})` and "All interview data is stored in the trace table for later analysis".
- **The sign:** none read in this round; the project is active. It is listed as the generic form of the feature: a capability with no screen.
- **Warns against:** answers that land in a table nobody opens.

### Character chat with no record behind it (Character.AI)

Read: the threads below, 2026-12-06.

- **What it got wrong:** the character forgets. "The fact that the bot doesn't remember what it said in the previous message is not a minor detail." (r/CharacterAI, 2026-08-09, https://www.reddit.com/r/CharacterAI/comments/1vj6wxe/is_characterais_memory_and_context_really_this/p2nfxhe/). "Mine literally forget something they said like 2 messages ago" (r/CharacterAI, 2025-04-01, https://www.reddit.com/r/CharacterAI/comments/1jouykp/is_it_just_me_or_did_character_ais_memory_get/mkv4lil/).
- **The sign:** a thread titled "When the bot just forgets the plot that you've built for so long in the rp." with 1,611 points (2023-08-08, https://www.reddit.com/r/CharacterAI/comments/15lhinc/when_the_bot_just_forgets_the_plot_that_youve/) and one titled "Is it just me or did character AI's memory get even worse?" with 591 points (2025-04-01, https://www.reddit.com/r/CharacterAI/comments/1jouykp/is_it_just_me_or_did_character_ais_memory_get/).
- **Warns against:** a person with a name and no events to answer from.

### AI Dungeon's memory

Read: https://aitestguide.com/ai-dungeon-review (a reviewer's page), 2026-12-06.

- **What it got wrong:** the reviewer's scorecard gives "Memory | 6/10 | Forgets details in long sessions. I need reminders." and reports: "We created a fantasy world with 5 characters. After 25 minutes, the AI forgot one character's role."
- **The sign:** the review's own verdict, that it "is not the best choice if you need strict rules, deep memory consistency, or highly structured roleplay". No usage figure was read: UNVERIFIED as a sign of loss.
- **Warns against:** leaving the person to carry the story's facts.

## Control and state table

| Control or state | Ship it | Do not, or not found | Read at |
|---|---|---|---|
| Talk with one named person of the simulation | MiroFish, AgentSociety, EchoColony, Synthetic Users (RimTalk: UNVERIFIED) | Generative Agents code (replay only in the browser), OASIS (code only) | pages above |
| A reporter that answers for the whole run | MiroFish (ReportAgent) | the others: not found | MiroFish README |
| The same question to many people | AgentSociety (surveys), Synthetic Users (interviews at scale), OASIS (in code) | the mods | pages above |
| Answer tied to what the person lived | EchoColony ("what they've lived, how they feel, and what they remember") | Character.AI, per its users | pages above |
| A timeline of the person's past events | RimTalk Expand Memory ("timeline UI") | the others: not found | RimTalk page |
| Delete messages, export the chat | EchoColony | the others: not found | EchoColony page |
| First conversation with no key of the visitor's own | Artificial Societies ("Free to try"); EchoColony through a free desktop app that is installed and logged in to | MiroFish, Generative Agents code (own key and setup); OASIS (code only); Synthetic Users (demo call) | pages above |
| The events an answer drew on, shown beside it | none found on the pages read | not claimed: no product was run | pages above |
| Empty, loading, error, offline and limit states | UNVERIFIED for every product: none was run in this round | | |

## What the products read have that today's Chat screen lacks

Each line names the products it was read on; none is claimed for all of them.

1. Somebody to talk to on arrival: EchoColony (a button on a selected colonist) and Artificial Societies ("Free to try"). MiroFish, the Generative Agents code and OASIS need setup first, and Synthetic Users a demo call.
2. A named person with a role in view before the first question: Synthetic Users' page ("Meet Maya Chen, B2B Procurement Officer") and EchoColony (the selected colonist).
3. A first conversation without a key of the visitor's own: Artificial Societies; EchoColony through a free desktop app.
4. A statement of what the person's answer comes from: EchoColony ("what they've lived, how they feel, and what they remember"); Synthetic Users' page says what the tool is and is not.
5. A way to keep or take away the conversation: EchoColony ("delete messages, and export the full chat history").

## What Paracosm does better

Only lines with a picture or a route of ours beside theirs.

- **A stored run opens with no key.** Theirs: the Generative Agents code needs an OpenAI key and two local servers before a replay (https://github.com/joonspk-research/generative_agents). Ours: the home page plays a stored pair run in the browser (`docs/pictures/landing-first-screen/after/1440-light.png`; route `/`). Chat is where this advantage is missing today (`live/chat-1440-light.png`), and this round carries it over.
- **The same people under two leaders.** Theirs: no page read shows one population lived under two leaders side by side; this is not claimed beyond the pages read. Ours: a pair run starts both colonies from the same people, drawn side by side on the home page (`docs/pictures/landing-first-screen/after/1440-light.png`). Chat can ask one person about two lives.

## Lessons

Feature numbers refer to `../FEATURES.md`.

1. **Take** (EchoColony): open a person from where they are seen. Features 1 and 11.
2. **Take** (Artificial Societies; EchoColony's recommended free app): the first conversation needs no key of the visitor's own. Features 2 and 10.
3. **Take** (Synthetic Users' home page): say in one line what this is and is not. This round places that line where the conversation starts; where Synthetic Users places it inside its product was not seen. Feature 5.
4. **Take** (RimTalk Expand Memory): the person's events as a timeline the visitor can read. Feature 4.
5. **Take** (EchoColony): clear and export a conversation. Feature 9.
6. **Beat** (the pages read): show the events an answer drew on, beside the answer. None of the pages read shows this; no product was run, so this is not a claim about what they cannot do. Feature 7.
7. **Beat** (MiroFish's critics): let the visitor see that people differ, by asking the same person under the other leader. Feature 8.
8. **Avoid** (MiroFish, Generative Agents code): a key or a setup in front of the first question. Feature 2.
9. **Avoid** (Character.AI, AI Dungeon): a person who cannot say what they lived through. Features 4 and 7.
10. **Avoid** (EchoColony's fixed defect): people with the same name treated as one person. Feature 1.

## Not taken from competitors

- A reporter that speaks for the whole run (MiroFish's ReportAgent). The Reports tab holds the run's verdict; this round keeps Chat to the people.
- A survey to many people at once (AgentSociety, Synthetic Users). It is a tool of its own and belongs to a later round.
- A tone setting for the conversation (EchoColony). The person's voice comes from their own profile.

## Limits

No product was installed or run in this round, so nothing is claimed about how their screens behave when empty, loading, failing or at a limit. Prices are as printed on 2026-12-06.
