# Decisions: Chat, talking with the people of a run (round of 2026-12-06)

Decided by the product designer of this round on 2026-12-06. The spec this round answers is issue #449's change of 6 December 2026; the feature list is `FEATURES.md` beside this file, and the research is in `research/`. Any line here can be overturned; nothing in it waits for a pick.

## What is built today

Read at master 0e98512 and on the live site (version 0.9.1263, captures in `live/`).

- **The screen.** `src/dashboard/src/components/chat/ChatPanel.tsx` (682 lines) and `ChatPanel.module.scss` (447 lines), mounted in `src/dashboard/src/App.tsx` (lines 1697 to 1725).
- **With no run** (`live/chat-1440-light.png`, `live/chat-390-dark.png`): a narrow column that reads "Agent Chat" over a 34-word lead, a wide empty area that reads "No agents available yet." and "Run a simulation from the Settings tab." (runs start on Run; the header holds no Settings tab), and a row with an inactive field, "Select a colonist first", beside an inactive Send. Nothing on the screen can be pressed to any effect.
- **On a saved run**, the one the home page opens: one sentence in place of the whole tab, "Start your own run to chat with its characters." (App.tsx line 1724).
- **On a live run after turn 1** (read from the code; no route draws it without starting a run): a list built from the people who have reacted so far, keyed by name; a Lead actor select and a Department select; a button a person; one line above the messages, "Replies are written by an AI model."; a memory bar and a strip of six trait letters with block-character bars; the person's events inside the message log; a greeting that names three questions in one paragraph, with "the commander" in every scenario; bubbles; "typing" with three dots; the server's own text shown as an answer when something fails.
- **The server.** `POST /chat` (`src/server/server-app.ts` lines 3938 to 4234) answers the visitor's own live run alone. It matches a person by id or by a part of their name (line 4104), returns the whole answer at once with no word on what it drew on (lines 4212 to 4228), and limits the host's key to 30 messages an hour an address, 500 an hour across the demo and 4 answers at once (lines 1094, 1100, 1165); a request that carries the visitor's own key skips the hourly limit (line 4054). A person's session is keyed by person, provider, key, run, leader and run state, with no visitor in it (`chatAgentPoolKey`, `src/runtime/agents/chat-agents.ts` lines 180 to 192). The history a request carries is checked for size and not read (lines 3965 to 3980). A person's profile is read from their first reaction (lines 4129 to 4146), and the route learns nothing of which records the model was given (lines 4200 to 4228).
- **Links in.** Visualization's person card opens Chat through `#chat=Name` (`src/dashboard/src/components/viz/grid/ClickPopover.tsx` lines 259 to 266): a name, with no run and no colony in it.

**What the live look does well.** The frame is calm and the product's own: warm parchment and warm near-black grounds, Inter under JetBrains Mono marks, one amber underline for where you are, one filled rust key, and the message field and Send already share one row. This round keeps all of it and fills the screen it frames.

## The earlier drawing of this screen

An earlier drawing of Chat, made with the other small pages and not kept in this repository, put three columns on the screen: the people, the messages and a profile led by six trait bars. Its cold reader sent it back: the trait bars drew the eye first and the layout read as contacts, messages and a profile, the layout of any messenger. The change it named is where this round starts: the run's events are the link between the columns, and the answer is what the eye lands on.

## What visitors do today

`research/analytics.md` holds the read. The one event that sees this tab is the tab change, and in the 30 days read it fired too few times to rank anything; nothing inside the tab is measured. So no figure decides a feature in this round: it decides from the code, the live captures, the personas and the competitors. The build adds four named events, and two figures are set to be read 14 days after it is live: the share of visits to Chat that send a first message, and the share of answered messages whose events are opened.

## Comparisons the live screens make, and what this round does with each

| View today | What it compares | This round |
|---|---|---|
| Chat's Lead actor select | One colony's people at a time; "All leaders (N)" merges both colonies' people into one list, keyed by name | Kept and made plain: one tab a colony with its count; choosing the other tab keeps the same person chosen (feature 1) |
| Chat, two answers | None: an answer under one leader never stands beside the same person's answer under the other | Added: Ask the same under the other leader stands the two answers side by side on a desktop, one at a time with the leader named on a phone (feature 8) |
| Watch and Visualization (the pair's turns and grids side by side) | Two colonies turn by turn | Untouched; every turn named in Chat opens that turn there (features 4 and 7) |

Nothing the live screens compare is lost.

## The rut, and the structures considered

The page this category ships by default is a messenger: contacts at the left, bubbles in the middle, a profile at the right. Its predictable opposite is a terminal log in one monospace face. The literal reading of "talking with people" is portraits, avatars and speech bubbles with tails. None of the three is this product's: Paracosm is a tool for reading a run, and what is true of it and of nobody else on this screen is that every person has a dated record of turns, the same person lives two lives under two leaders, and the colony is already drawn as a grid of tiles and rings.

The visual system is fixed (the product's tokens, Inter and JetBrains Mono, its mark and header), so the directions differ in structure and in what carries the screen. Seven structures were written down; five were drawn, each as one screen at 1,440 px in the dark look with a person chosen and one answer shown:

1. **The live look refined** (`d1-live-refined`): today's two columns kept and finished.
2. **The event rail** (`d2-event-rail`): three columns, the third the person's turn line, lit where an answer drew on it.
3. **The turn spine** (`d3-turn-spine`): the conversation hung on the person's turn line, each answer beside the turn it is about.
4. **The grid as the roster** (`d4-grid-roster`): the colony's living grid large at the left, the list under it.
5. **The run log** (`d5-run-log`): the conversation set as a log, each entry under a mono tag line.

Not drawn: a transcript with margin notes (a print metaphor; its one idea, the note beside the line, is in the turn spine), and a comparison-first screen with two colonies' answers as the default (the comparison is a state of the screen, feature 8, and is drawn as one).

## Decided

| # | Decision | Reason and source |
|---|---|---|
| 1 | The screen says "people" and "person" in its own words, never "agents" beside "colonist" | Today's screen uses both for one thing; 9 of 12 simulated readers tripped on it (`research/reactions.md`, SIMULATED), and the spec's own words are "the people of a run" |
| 2 | The column lists everyone in the colony's latest snapshot, told apart by id | Today's list holds only people who have reacted and merges people who share a name (ChatPanel.tsx lines 185 to 330); the example run has two people named Sol Tanaka in one colony; a competitor's page lists the same fault among its fixes (`research/competitors.md`, EchoColony) |
| 3 | With no run of the visitor's own, the example run's people are listed and answer; three people with a question each stand ready, and no control is drawn on arrival that cannot act | "at least try the thing" (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868985); 10 of 12 simulated readers wanted a sample before running anything, and 5 pressed the inactive field first (SIMULATED) |
| 4 | The line on what a person lived through and the suggested questions are built by rule from the run's data; no model writes them | They cost nothing, cannot name an event that did not happen, and read the same on every visit; a question a model wrote would itself need the notice |
| 5 | The answer is plain text in the ink at 18 px with no box; the visitor's question sits in a quiet box above it; no bubbles with tails | The answer is what the screen is for; the earlier drawing was faulted for leading the eye elsewhere |
| 6 | Each finished answer shows the events it drew on, and only what the server can stand behind: the server knows which of the person's records it gave the model for that question, the model names the ones it used, the server keeps only names among the records it gave, and an answer that named none says so in words | "the "can't give you a reason why" part is really the dealbreaker imo" (r/UXResearch, 2026-10-14, https://www.reddit.com/r/UXResearch/comments/1x5nvp5/synthetic_users_genuinely_useful_or_a_shortcut/pgp0bhy/); "I would trust it more if it was programmed to say "I don't know, I can't find that information."" (r/OpenAI, 2026-05-12, of AI answers in general, https://www.reddit.com/r/OpenAI/comments/1tbhahh/would_you_trust_ai_more_if_it_showed_live/olgs4jk/) |
| 7 | The list's foot says how many records the model was given, how many it named and how to check them, the rest it was given are one press away, and the key reads "Drew on", never "Sources" or "Proof" | "Sources make it easier to check. Doesn't mean the model actually read them" (r/aeo, 2026-10-06, of AI search answers, https://www.reddit.com/r/aeo/comments/1wyx3tb/do_you_trust_ai_answers_more_when_they_include/pe92spm/) |
| 8 | One notice at the start of a conversation says these are simulated people and that an AI model writes each answer; "Simulated person" stays in the head's line; no answer carries a visible label; the claim "authentic" is gone | "it's important to me that the output does not give a false sense of having spoken with real users." (r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/); the notice is shown at the first interaction and again once after three hours, the cautious reading of the rules on AI notices |
| 9 | The six trait scores fold under About at the foot of the person's turns | None of the 12 simulated readers asked for them; they asked for events, memory and the reason (SIMULATED); the earlier drawing that led with them was sent back |
| 10 | The person's turns stand at the left of the messages as a turn spine, and the turns an answer drew on are lit on it; before a person is chosen the same place holds the run's turns | "now when step 4 dies I get a clean timeline instead of grepping 3000 lines of JSON." (r/LocalLLaMA, 2026-02-28, https://www.reddit.com/r/LocalLLaMA/comments/1rgwyqi/agent_debugging_is_a_mess_am_i_the_only_one/o7uyr0u/); a first-time visitor has not watched the run and needs its turns to ask anything |
| 11 | The colony is drawn once, as the product's own living grid at the head of the list, one ring a living person; on a phone it is a picture and the rows do the choosing | The grid is the product's signature and the roster is its data; one copy, since the list shows one colony at a time |
| 12 | The same person can be asked under the other leader, and the two answers stand side by side | "Give them thousands of personas and you mostly get one opinion in a thousand costumes." (r/BestGitHubRepos, 2026-10-11, of agent swarms in general, https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf7rf07/): the screen lets a reader test that on one person with two lives |
| 13 | Conversations are kept in this browser through a reload, cleared in place after one question, and taken away as text or a Markdown file with each answer's events | The address reopens the same person, so an empty conversation there would read as a loss; the export is an ASSUMED want of the researcher, shipped by one product read (EchoColony), and cheap to build |
| 14 | The hour's free messages are said under the field before they matter, counted down from 5, and at the limit one sentence gives the time in the visitor's zone and the way on with their own key; every figure is the server's | Today the limit arrives as the server's raw sentence in the person's voice; 3 of 12 simulated readers could not tell whether talking is free; "Why do I need to supply an API key to try their demo? Seems absurd" (Hacker News, 2024-07-03, of a Google demo, https://news.ycombinator.com/item?id=40868312) beside "I appreciate the simplicity of a system that allows you to provide your own API key." (https://news.ycombinator.com/item?id=40869680): free first, the key beside it |
| 15 | The limit's sentence says the 30 messages are shared by everyone on the visitor's network | The limit is counted by address (src/server/server-app.ts line 1094); a classroom or an office shares it, and saying so is cheaper than a support message. Provisional: the limit itself is unchanged |
| 16 | The address holds run, colony and agent; the old `#chat=Name` link keeps working | The spec asks that a reload and a shared link reopen the same conversation; a name alone cannot tell two people apart |
| 17 | A person's name on Watch, in Reports and on Visualization's card opens Chat with that person chosen | "open a person from where they are seen" (`research/competitors.md`, lesson 1); beyond the ask in the spec |
| 18 | The answer is written to the screen as it arrives and can be stopped; under reduced motion it appears whole | The spec lists a streaming answer among the states; the route answers whole today, so this is a server task |
| 19 | The colony tabs are two lines each, a dead person's row has a third line, and the head's keys fold into More under 560 px | Each string was set at its real size in its narrowest container by arithmetic; the one-line forms do not fit (FEATURES.md, Readability) |
| 20 | No leader, no whole-run reporter, no survey of many people, no model-written follow-ups, no tone setting on this screen | Each with its reason under Not taken in FEATURES.md |
| 21 | Roles in the example words (Engineer, Physician) stand in for the role the run's roster prints | The stored record of the example run names departments and not roles |
| 22 | The direction is the turn spine: the conversation hangs on the person's line of turns, and the answer in view is tied by hairlines to the turns it drew on | The cold art director ranked it first of five (4, 4, 4) and the cold refuter passed it beside the live screen; the designer's own first choice, the event rail, was ranked last as the layout that had been sent back before, and the cold read stands |
| 23 | The turns an answer drew on stand open for the answer in view, with their records | 9 of 12 simulated readers of the picked screens found only turn titles behind "Drew on 2 events" (SIMULATED); the researcher's and the builder's quotes ask for the reason and the record |
| 24 | The map carries one line of words, and from 200 living people it draws the tiles and the rings of the chosen and the found alone | 9 of 12 simulated readers could not say what the map shows; both cold reads say rings in the gutters do not hold at 2,000 people |
| 25 | From 200 people a colony the departments fold and a Living and Died switch stands above the list | The cold reads' answer on scale; it reverses the first list's "no filter" |
| 26 | The notice and the free messages' line also stand on the first screen, above the three people to start with | A press there sends the first question, so the notice comes before it; 4 simulated readers could not tell on a desktop that sending is free |
| 27 | Ask the same… offers Of someone else beside Under the other leader | The run watcher's simulated readers asked for two different people side by side, and the real quotes on swarms that agree with themselves ask the same |
| 28 | A copied answer and a downloaded conversation begin with a line that says they are a simulated person's answers | So a quote cannot leave the page without it; "it's important to me that the output does not give a false sense of having spoken with real users." (r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/) |
| 29 | A conversation on the server is one visitor's: the visitor and the conversation's id join what a person's session is keyed by, Clear gives the conversation a new id at once, offline too, so no later question reaches the cleared session, and a conversation the server let go is rebuilt from the history the browser sends | The pool keys a session by person, provider, key, run, leader and run state and by no visitor (`chatAgentPoolKey`, `src/runtime/agents/chat-agents.ts` lines 180 to 192). That holds while a run is one visitor's own; once the example run and saved runs answer for everyone on the host's key, two visitors who ask the same person would share one history. The pool holds 50 agents and a deploy restarts the server, so a kept conversation must outlive its session. Raised in the review of this round's pull request and checked against the code |
| 30 | The example run ships a record of its own with the build and needs no session store | The home page's digest names people without ids, the pinned cut holds no person's words (95 of the session's 226 events), and the session is in the store only where the store still holds it. The six kinds of event Chat reads weigh 796 KB, 141 KB with gzip, in the saved session. Raised in the review and checked against the code and the session the hosted demo serves |
| 31 | Everyone in the latest snapshot can be chosen; a person with no reaction of their own answers from the colony's record of their turns, their department's reports and the roster's line | In the example run 29 of Aria Chen's 53 people and 33 of Dietrich Voss's 55 have no reaction of their own. The route reads a profile from the first reaction alone today, so such a person would be named by their id (`src/server/server-app.ts` lines 4129 to 4146) |

## What the personas changed

- **The first screen.** The first-time visitor's quotes (try before a key) and 10 of 12 simulated readers moved the example run and the three people to start with to the top of the build order (features 2 and 1).
- **The words.** "people", "Simulated person", the notice's first sentence and the removal of "authentic" come from the researcher's quotes and the simulated readers' distrust (features 3 and 5).
- **What an answer rests on.** The researcher's and the builder's quotes made the events an answer drew on a feature of every answer (feature 7), and put the seconds, the tokens and the model under each answer for the builder. After the picked screens were shown to the same twelve people, the turns moved from behind a press to open by default for the answer in view.
- **The scores.** Nobody asked for them; they moved from the head of the screen to a fold at the foot of the turn line (feature 4).
- **Two lives.** The run watcher's quotes on swarms that agree with themselves made the side-by-side answer a feature (feature 8).
- **What it costs.** The first-time visitor's two-sided quotes on keys set the free line under the field and the key in Settings beside it (feature 10).

## What the competitors changed

- **Take.** Open a person from where they are seen (EchoColony): features 1 and 11. Say what this is and is not in one line (Synthetic Users' home page): feature 5. Clear and export a conversation (EchoColony): feature 9. A person's events as a timeline (the add-on listed on RimTalk's page): feature 4. A first conversation with no key of the visitor's own (Artificial Societies): feature 2.
- **Avoid.** A key or a setup before the first question (MiroFish, the Generative Agents code): feature 2. People who share a name treated as one (a fix listed on EchoColony's page): feature 1. A person who cannot say what they lived through (Character.AI's users, AI Dungeon's reviewer): features 4 and 7.
- **Beat, as far as the pages read show.** None of the pages read shows the events behind an answer beside it, and none shows one population under two leaders; no product was run, so neither is a claim about what they cannot do. Features 7 and 8.

## What the evidence changed

Each decision that rests on outside evidence, with the real words for it and against it. Where a simulated reaction and a real quote disagree, the quote wins; a decision that rests on an ASSUMED want says so, and is the first thing a later round should test.

| Decision | For | Against, or the caution |
|---|---|---|
| Show the events an answer drew on (6, 7) | "the "can't give you a reason why" part is really the dealbreaker imo" (r/UXResearch, 2026-10-14, https://www.reddit.com/r/UXResearch/comments/1x5nvp5/synthetic_users_genuinely_useful_or_a_shortcut/pgp0bhy/); "no way to tell what's hallucination, dubious interpretation or if you've given enough context or data for a quality response." (r/UXResearch, 2025-02-28, https://www.reddit.com/r/UXResearch/comments/1j0gvrr/ux_researcher_or_pm_just_talk_to_multiple_ai/mfbcc48/) | "Most people dont actually click through, so the citations end up being more of a trust signal than an accuracy signal." (r/aeo, 2026-10-06, of AI search answers, https://www.reddit.com/r/aeo/comments/1wyx3tb/do_you_trust_ai_answers_more_when_they_include/pe6yny5/). What changed: the key says "Drew on", the foot says how to check, the turn it names opens on Watch in one press, and the build measures how often the list is opened |
| The example run with no key (3) | "It seems like Google, of all companies, can afford to let prospective developers at least try the thing they want you to pay for." (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868985); "Is there a web version? Please, someone, release one, there is only the demo" (r/AI_NPC, 2026-02-03, https://www.reddit.com/r/AI_NPC/comments/15ufpb8/the_famed_stanford_smallville_is_officially/o3c6sky/) | "I appreciate the simplicity of a system that allows you to provide your own API key." (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40869680). What changed: both stand, the free messages first and the key beside them in Settings, named in the limit's sentence |
| Say plainly that these are simulated people (8) | "it's important to me that the output does not give a false sense of having spoken with real users." (r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/); "I'd use synthetic users as a sparring partner, not as evidence." (r/UXDesign, 2026-02-28, https://www.reddit.com/r/UXDesign/comments/1rgwug3/would_you_bring_synthetic_users_to/o7uodpw/) | No quote read asks for it to be hidden. A colony-sim player wants the person to stay in voice ("When I click on my violent terrorist and he says "I can't speak on events involving violent loss of blood because it goes against my moral programming"", r/RimWorld, 2025-04-13, https://www.reddit.com/r/RimWorld/comments/1jyjov5/i_made_a_mod_to_talk_with_your_colonists/mmz8ro3/). What changed: the notice stands once at the start and no answer carries a label, so the voice is not broken on every line |
| The person's turns as a timeline (10) | "now when step 4 dies I get a clean timeline instead of grepping 3000 lines of JSON." (r/LocalLLaMA, 2026-02-28, https://www.reddit.com/r/LocalLLaMA/comments/1rgwyqi/agent_debugging_is_a_mess_am_i_the_only_one/o7uyr0u/); "Detailed event logs + visualizing agent interactions helped me spot where coordination broke down." (r/AI_Agents, 2025-11-02, https://www.reddit.com/r/AI_Agents/comments/1olkp6f/whats_actually_worked_for_you_debugging/nmpo5mp/) | Said of debugging one's own agents, not of reading a simulated colony. What changed: nothing; the want is the same shape, and the turn line is the cheapest true thing the run can show |
| Ask the same person under the other leader (12) | "LLM agents tend to "herd" together too much, and come to consensus much faster than humans ever do." (r/AWLIAS, 2026-04-08, https://www.reddit.com/r/AWLIAS/comments/1sf2gfa/a_20yr_old_student_built_an_ai_that_simulates/of0voj3/) | The same quotes are a warning: the two answers may read alike, and the screen will show it. That is the honest outcome, and the events under each answer say why they differ or do not |
| Keep the trait scores out of the first view (9) | SIMULATED only: none of 12 readers asked for them | No real quote for or against. A decision resting on simulation and on the earlier drawing's fault alone: the scores stay one press away under About, and a later round should ask real visitors |
| Export a conversation (13) | One product read ships it ("export the full chat history", EchoColony, https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750) | The want is ASSUMED in `research/personas.md`: no real quote asks for it. Built because it is cheap and the address already keeps the conversation; the first thing to drop if the build runs long |
| A person can be asked after they died (feature 3) | The spec lists a person who died among the states | No quote read. The head says they died and from which turns they answer, so nobody takes the answer for the living |

## Events

The five events, their fields and the two figures to read after the build are in `research/analytics.md`: `chat_open`, `chat_person_choose`, `chat_message_send`, `chat_answer` and `chat_source_follow`, each sent to the site's count under the count purpose and to Google Analytics 4 and PostHog under the measure purpose, never to a recording, with fixed values and no name, id or typed word. Recordings of this screen stay masked.

## The pictures

Sixteen pictures were drawn on 2026-12-06, every one by an image model from a prompt in `prompts/` (`PROVENANCE.md` has each picture's prompt, references and checksum). None is a capture of the built product. Each picture's floor line is the readability measure taken from its pixels (`critique/measures-r1.txt`, `critique/measures-r2.txt`): pass or fail against the figures in FEATURES.md, and it ranks nothing. Every picture fails it, mostly on placeholders and quiet lines the image model drew dimmer than the tokens it was given; the words under a figure are named here and are the build's tokens to hold, and no picture was drawn again for them.

### Round 1: five structures of one screen

One screen in each: the example run, Erik Lindqvist chosen in Aria Chen's colony, one question answered, 1,440 px, dark. Sheet: `sets/gemini/r1/r1-contact-sheet.jpg`.

| Picture | Direction | Art director: appeal, currency, distinctness | Beats live | First glance | Floor line (measured) |
|---|---|---|---|---|---|
| `sets/gemini/r1/d1-live-refined.jpg` | the live look refined | 3 / 2 / 2 | no | fails: the cited events come fourth | fail: erik-lindqvist 10.48:1 against 12:1; joined-turn-1 5.93:1 against 7:1; find-a-person 4.03:1 against 7:1; ask-erik 4.07:1 against 7:1 (13 boxes measured) |
| `sets/gemini/r1/d2-event-rail.png` | the event rail | 2 / 2 / 2 | no | fails: the cited events do not register | fail: find-a-person 4.12:1 against 7:1; ask-erik 4.66:1 against 7:1 (14 boxes measured) |
| `sets/gemini/r1/d3-turn-spine.jpg` | the turn spine | 4 / 4 / 4 | yes | passes | fail: erik-lindqvist 9.55:1 against 12:1; died-turn-5 6.34:1 against 7:1; find-a-person 3.66:1 against 7:1; ask-erik 3.57:1 against 7:1 (14 boxes measured) |
| `sets/gemini/r1/d4-grid-roster.png` | the grid as the roster | 4 / 3 / 4 | yes | passes | fail: joined-turn-1 6.02:1 against 7:1; died-turn-5 5.94:1 against 7:1; you-are-talking-with-simulat 5.95:1 against 7:1; engineer-engineering 5.52:1 against 7:1; drew-on-2-events 5.35:1 against 7:1; ask-erik 3.38:1 against 7:1; engineering-10 6.03:1 against 7:1 (13 boxes measured) |
| `sets/gemini/r1/d5-run-log.jpg` | the run log | 3 / 3 / 3 | yes | passes | fail: find-a-person 3.74:1 against 7:1; ask-erik 3.39:1 against 7:1 (13 boxes measured) |

### Round 2: the picked direction as screens

The turn spine at 1,440 and 390 px, dark and light, on a first visit (`empty-*`) and in a conversation (`full-*`), and one larger run. Sheets: `sets/gemini/r2/r2-contact-sheet.jpg` and `sets/gemini/r2/r2-contact-sheet-phone.jpg`. The conversation in the dark look is an edit of round 1's picture; each light picture is a recolouring of its dark one, so the two looks are one design.

| Picture | Screen and state | Art director's read | Floor line (measured) |
|---|---|---|---|
| `sets/gemini/r2/empty-1440-dark.png` | first visit, desktop, dark | passes; not boring, dated or generic | fail: talk-with-the-people-of-this 11.80:1 against 12:1; this-is-the-example-run 11.84:1 against 12:1; mars-genesis 3.82:1 against 7:1; engineer-since-turn-1 4.11:1 against 7:1; born-at-turn-2 4.32:1 against 7:1; find-a-person 2.72:1 against 7:1; 55-people 2.78:1 against 7:1; joined-turn-1 4.51:1 against 7:1; died-turn-5 4.79:1 against 7:1 (16 boxes measured) |
| `sets/gemini/r2/empty-1440-light.jpg` | first visit, desktop, light | passes; not boring, dated or generic | fail: engineer-since-turn-1 5.74:1 against 7:1; find-a-person 3.48:1 against 7:1; 55-people 4.98:1 against 7:1; joined-turn-1 6.43:1 against 7:1 (16 boxes measured) |
| `sets/gemini/r2/empty-390-dark.png` | first visit, phone, dark | passes; the map's box reads as a wireframe | fail: this-is-the-example-run about 15.9 px against 18 px; find-a-person 4.74:1 against 7:1 (11 boxes measured) |
| `sets/gemini/r2/empty-390-light.png` | first visit, phone, light | passes; the map's box and the white search field lean dated | fail: this-is-the-example-run about 16.0 px against 18 px; mars-genesis 6.60:1 against 7:1; 53-people 6.96:1 against 7:1; engineer-since-turn-1 6.88:1 against 7:1; physician-since-turn-1 6.88:1 against 7:1 (11 boxes measured) |
| `sets/gemini/r2/full-1440-dark.png` | conversation, desktop, dark | passes decisively; "the hero screen of the set" | fail: what-happened-to-you-at-turn 11.88:1 against 12:1; erik-lindqvist 10.09:1 against 12:1; the name on the map's ring label about 14.1 px (a label, 15 px); joined-turn-1 5.28:1 against 7:1; died-turn-5 5.88:1 against 7:1; you-are-talking-with-simulat 4.13:1 against 7:1; ask-the-same-under-dietrich- 6.87:1 against 7:1; find-a-person 3.51:1 against 7:1; ask-erik 2.93:1 against 7:1; 55-people 3.21:1 against 7:1; download 6.53:1 against 7:1 (20 boxes measured) |
| `sets/gemini/r2/full-1440-light.png` | conversation, desktop, light | passes; stiff outlined inputs | fail: joined-turn-1 6.41:1 against 7:1; drew-on-2-events 5.84:1 against 7:1; copy-answer 5.86:1 against 7:1; ask-the-same-under-dietrich- 5.97:1 against 7:1; 55-people 6.72:1 against 7:1; download 4.24:1 against 7:1 (20 boxes measured) |
| `sets/gemini/r2/full-390-dark.png` | conversation, phone, dark | passes cleanly | fail: people about 13.8 px against 15 px; engineer-engineering about 13.3 px against 15 px; lived-under about 13.1 px against 15 px; drew-on-2-events about 14.5 px against 15 px; copy-answer about 14.3 px against 15 px; ask-erik 4.05:1 against 7:1; 30-free-messages-an-hour about 14.9 px against 15 px (12 boxes measured) |
| `sets/gemini/r2/full-390-light.png` | conversation, phone, light | passes; dated for two white outlined boxes | fail: engineer-engineering about 14.1 px against 15 px (12 boxes measured) |
| `sets/gemini/r2/scale-1440-dark.jpg` | a larger run (24 colonies, 40 turns), desktop, dark | passes visually; the question's turn and the lit turns disagree (a stub) | fail: erik-lindqvist 9.39:1 against 12:1; 9-turns 2.82:1 against 7:1; all-40-turns 6.26:1 against 7:1; drew-on-2-events 6.74:1 against 7:1; joined-turn-1 4.59:1 against 7:1; find-a-person 2.63:1 against 7:1; ask-erik 2.74:1 against 7:1 (11 boxes measured) |

Two first drawings are kept and not picked: `sets/gemini/r2/first-empty-1440-dark.png` and its recolouring `first-empty-1440-light.jpg`. Drawn from a prompt of their own, they came back in another hand (turn tags in filled pills, a table of rounded squares for the map, a different mark in the header), so the first visit was drawn again as an edit of the conversation's picture.

### Round 3: written, not drawn

The cold reads of round 2 asked for a finish pass, and six prompts answer it (`prompts/r3-*.txt`): the conversation with its turns opened to their records, in both looks; the first visit with the notice, the free messages' line, the map's legend and rows without circles; a run of 300 colonies with the picker open, folded departments and the Living and Died switch; a conversation of two answers with the hairlines on the answer in view; and the opened conversation on a phone. None was drawn: the image engine's quota ran out a second time at 22:52 UTC. They are the next drawings of this look.

## The judging

Three kinds of reader, none of which drew the pictures.

**The designer's own reading**, which ranks nothing because the designer wrote the briefs. It put the event rail (d2) first, for keeping a long conversation in the order it was asked, and the turn spine (d3) second, as the most distinct picture and the one most likely to break when a conversation grows.

**A cold art director** (`critique/art-director-r1.md`, `critique/art-director-r2.md`), given the pictures and the live captures and nothing else. On round 1 it ranked the turn spine first (4, 4, 4: "the screen where the answer wires back to the exact turns on the timeline"), the grid as the roster second, the run log third, and put the live look refined and the event rail last, the event rail as "literally the contacts, messages and profile layout already sent back". On round 2 it scored the look 4, 4, 4, said it beats the live screen, that every proposed picture passes its job at first glance, that dark and light are mostly one design, and that the phone is the same family with a different arrangement. Its verdict line: not ready to be built before one structural finish pass, for scale (300 colonies, 2,000 people, many answers), the light look's white outlined fields, and parity between phone and desktop.

**A cold refuter** (`critique/refuter-r1.md`, `critique/refuter-r2.md`), given the leading look beside the live screen and asked one thing: is it boring, dated or generic. On round 1's turn spine: no, no, no, beats live, PASS, with scale as its one doubt. On round 2's screens: no, no, no, beats live, reads as what the product is, does not hold at scale; its last line is SEND BACK.

**The same twelve simulated people** (`research/reactions-finals.md`): 2 take the screens as they stand, 4 partly, 6 do not. All twelve say the dead end is gone. Nine found no record behind "Drew on 2 events", nine could not say what the map shows.

Where the readers disagree. The designer and the art director disagreed on the leader; the art director's ranking stands, and the designer's worry is answered in the list (the hairlines follow the answer in view, one answer at a time; a spine longer than 10 turns is compacted). The refuter's two verdicts differ only in the weight given to scale; its answers on the look are the same both times. Nobody disagreed on what a visitor sees first, so no counted panel was needed to settle it, and none was run.

## The pick, and what is and is not decided

**Decided: the direction.** The turn spine. Two columns: the people of the colony at the left, under a small map of the colony; at the right the conversation, hung on the chosen person's line of turns, with the answer in view tied by hairlines to the turns it drew on. On a first visit the same place holds the run's turns and three people to start with. On a phone the people come first, the conversation is the whole screen, and an answer's turns stand under it as a short spine of their own. The picked pictures are the eight of round 2: `empty-1440-dark`, `empty-1440-light`, `full-1440-dark`, `full-1440-light`, `empty-390-dark`, `empty-390-light`, `full-390-dark`, `full-390-light`.

**Taken from the other directions.** From the grid as the roster: the chosen person's ring named on the map. From the live look refined: the question in a quiet box at the left, never a bubble at the right. From the run log: entries without bubbles, and none of its capital stamps. From the event rail: nothing.

**Not decided: the look at the product's largest sizes, the light look's surfaces and the phone's parity.** A look sent back is not written down as decided. The list answers each point in words (features 1, 4, 7 and 8, and the build rules below), and round 3's pictures, the two cold reads and the same twelve people are owed on them before this part is closed. The build does not wait for it: the steps it can start on are the ones this question does not touch.

## What the picked pictures do not show

Each line is something a reader of the pictures asked for. Each is in the feature list; none is in a picture of round 2.

| Asked for | Who asked | Where the list answers it |
|---|---|---|
| The record behind an answer: what the colony decided, the person's own words, the link to Watch | 9 of 12 simulated readers | Feature 7: the turns stand open for the answer in view |
| A line that says what the map shows | 9 of 12 simulated readers; the refuter ("cryptic") | Feature 1: "Turn 6: 37 alive. A tile is a department, a ring a person." |
| The free messages' line on a desktop, and before the first press | 4 simulated readers | Features 2 and 10: under the field at every width and above the starting rows |
| The notice on the first screen and on a phone | 3 simulated readers; the art director (parity) | Feature 5: above the starting rows and at the start of every conversation, at every width |
| "Start a run" as a link | 4 simulated readers | Feature 2: a link in the example run's sentence |
| Two different people, the same question | 3 simulated readers | Feature 8: Ask the same…, Of someone else |
| The model, the time and the cost of an answer | 3 simulated readers | Feature 7: one line under the answer's keys |
| The hollow ring explained | 3 simulated readers; the art director ("stray circle") | Feature 1: the glyph stands at the left of "Died turn 5" |
| A picker with a search at 300 colonies, here and under Ask the same… | the art director; the refuter | Features 1 and 8 |
| The list and the map at 2,000 people | the art director; the refuter | Feature 1: folded departments, Living and Died, tiles with the rings of the chosen and the found alone |
| Hairlines when a conversation holds many answers | the art director; the refuter | Features 4 and 7: they follow the answer in view |
| A copied answer that carries its caveat | 1 simulated reader | Features 7 and 9 |
| How many records the model was given, and the ones it did not name | the review of this round's pull request | Feature 7: the foot's line and "3 more it was given" |
| The role the run's roster prints ("Senior Structural Engineer") in place of the drawn "Engineer", and a turn where a person has no words of their own | the saved run's full record | The feature list's paragraph on the example run; features 4 and 7 |

## Build rules for the look

The pictures picked a direction and are done with; the keys, fields, edges and type are the product's own CSS on its own page, captured by CI at 390 and 1,440 px in both looks and judged cold from those captures. What the pictures get wrong, and the build gets right:

1. **The accent sets no word.** The pictures draw the chosen tab's name, the head's keys and the keys under an answer in amber. In the build they are the ink, or the quiet tone when inactive; the accent is the chosen tab's underline, the chosen row's rule, the lit turn marks and their hairlines, the focus ring and the map's tiles.
2. **Quiet words hold 7:1.** The pictures draw the notice, the second lines of rows, the inactive tab and both placeholders between 2.6:1 and 6.9:1. The tokens hold them: `--text-3` on the light grounds and `--text-2` on the dark, 8.41:1 and up.
3. **Surfaces by tone, no outline.** The question's box is `--bg-card` with no edge. In the light look no field is pure white on parchment and none carries a hard outline beyond the one edge that marks a field; the map has no frame round it at any width.
4. **Marks are flat.** A lit turn is a flat mark in the accent with no halo; a hairline is 1 px.
5. **Text keys are text.** All 40 turns, About, Copy, Download, Clear and the keys under an answer are words with an underline on hover and focus, 44 px tall on a phone, never small outlined boxes.
6. **No circle that reads as a radio.** A starting row is words and a chevron. A person who died has the hollow ring at the left of "Died turn 5", never alone at the row's edge.
7. **The people column is 340 px at 1,440**, not the third of the screen the pictures give it, and the map is 72 px tall on a phone and 96 px on a desktop, so the list's first department starts within the first third of the column. On a desktop the example run's sentence may stand in the conversation's place if the column runs long; the list never starts below the middle.
8. **The map is the product's own grid component**, drawn small from the run's snapshot. The positions of the tiles in the pictures mean nothing.
9. **One design at every width.** The notice, the free messages' line and the keys under an answer are the same words on a phone and on a desktop; the header is the frame's own, whatever master holds when the build starts, with its mark for the open tab at every width.
10. **The spine holds its place** while the messages scroll, and the hairlines are drawn for one answer at a time.

## Seats and engines

- **Drawing.** Gemini's image generator through the Antigravity CLI, on a subscription and never a paid key. `seat missing: codex (weekly limit, resets 2026-12-10 07:27 UTC)`, so the round has one drawing engine where two are the rule, and no second set to graft from. `seat missing: gemini (image quota)` twice on the day: before round 1 (back at 22:19 UTC) and after round 2 (resets about 2026-12-07 03:19 UTC), which is why round 3 is written and not drawn.
- **Judging.** The cold art director and the cold refuter ran on a language model (Gemini `gemini-4-neon-high`), each in a fresh session with pictures alone. Codex's critique, the second engine of a round's judging, was missing with its drawing seat. The judge and the drawer therefore share a vendor; the designer, who wrote the briefs, scored nothing into a ranking.
- **Reactions.** Twelve simulated people, engine A, twice. The counted panel of forty and the first-week journey run were not run: the first draws on a paid key, and the second answers a question this round did not ask.
- **Citations and rules.** A script re-read every quote at its source, and cold readers checked the research files and the feature list (`research/citation-check.md`, `research/rules-read.md`).

## Skills run

| Skill | Step | What it changed |
|---|---|---|
| product-designer | the whole run | this record, the feature list and the order of the round |
| customer research with the search tools and the thread reader | personas and competitors | every quote in `research/personas.md` and `research/competitors.md`, each with its link and date |
| a cold citation check | after the research | 40 findings folded: wants with no quote marked ASSUMED, two products told apart, superlatives removed |
| copywriting | the words | one line: the foot of an answer's events says how to check them and no longer ends on a negation |
| a cold rules read | after the first list | 45 findings: two-line tabs, a third line for the dead, no lone key on a row, the phone's targets, like compared with like in the first-screen count |
| generating-image-mockups | the pictures | prompts under 2,500 characters with every word quoted, three references a picture, the product's own captures as the references of finish, light pictures as recolourings of dark ones |
| a design reference for screens people operate | the directions | the visual system held fixed; the five directions differ in structure and in where the product's own marks sit |
| web-design-guidelines | none | not run in this session; its standing points for this product (placeholders that end in an ellipsis, tabular numerals, times in the visitor's zone, names not translated, balanced headings) are written into the list's Readability section for the build to hold |
| seo, site-architecture, landing-page audits | none | not run: a tab of the app, not a public page |
| a decision board | none | not seated: no pick was contested between seats that could not be settled by the art director's rule |

## Build order

One line a step; each step is a pull request that says Part of #449 and lands whole, and changes in the same pull request the guides its change touches: `docs/HTTP_API.md` and the `/chat` row of `docs/ARCHITECTURE.md` for a server step, `docs/COOKBOOK.md`'s Chat section for a screen step.

1. Server: `POST /chat` answers a named run (the example run from the record the build ships, a saved run's id, the visitor's live run), takes a person's id, keeps each visitor's conversation its own, keyed by the visitor and the conversation's id, rebuilds one it let go from the request's history, returns `limit`, `remaining` and `resetAt` with every answer, and gives the same three in `GET /rate-limit` without spending a message, so the first screen shows them before any question. Today's panel sends the events it can (`chat_open`, `chat_person_choose`, `chat_message_send`, `chat_answer`), so the first figure has a before. A request shaped as today's panel sends it, a name in `agentId` and no run, is answered as today, so this step lands alone. Its test is at the route: the example run answers on an empty session store, two visitors' conversations stay apart, and today's request still answers.
2. The first visit (features 2 and 1), with the end-to-end test written first: a fresh browser opens Chat, chooses a person, sends a question and reads an answer. The example run's people by colony and department with the turn joined and the turn died, Find, the two-line tabs, the map with its line of words, the notice, the free messages' line and three people to start with. The panel sends the person's id, and in the same pull request the route stops matching a person by a part of their name. The Settings sentence and the inactive field are gone.
3. The conversation (features 3 and 5): the head with its line built by rule, the question's box and the plain answer, the field and Send on one row, every failure in the screen's words.
4. Server: each record carries an id, the route knows which records it gave the model for an answer and returns them as `sources`, each marked named or not, with the seconds it took; the answer is sent as it is written.
5. The events an answer drew on (feature 7): the row of keys, the turns open for the answer in view, the foot's line with the count given and the count named, the rest it was given under a fold, the line with the seconds, the tokens and the model.
6. The turn spine (feature 4): the person's turns at the left of the messages from 1,100 px, the hairlines to the answer in view, the compacted spine above 10 turns, About.
7. Questions from the person's own turns (feature 6).
8. The free messages and the visitor's own key (feature 10): the count from 5, the limit's sentence with its time, the way on with a key.
9. The address and the links in (feature 11): run, colony and agent in the address, a person's name on Watch, in Reports and on Visualization, the five named events, sent to the count and to measurement and never to a recording.
10. Keep, clear and take away (feature 9): conversations through a reload, Clear in place, a new conversation id that leaves the cleared session out of reach, offline too, Copy and Download with the first line that says what they are.
11. The same question again (feature 8): the same person under the other leader, or someone else, side by side.
12. The large run (features 1, 4 and 8 at their limits): the colony picker with its search, folded departments, Living and Died, 40 rows at a time.
13. The guides read whole against the finished screen: `docs/COOKBOOK.md`, `docs/HTTP_API.md` and the `/chat` row of `docs/ARCHITECTURE.md`, each of which the steps above changed with their own pull requests.
14. The look's components on the built page: CI captures at 390 and 1,440 px in both looks, read cold beside the live screen, fixed and captured again until the read passes; round 3's pictures and their reads close the open part of the pick beside it.

## Where it is built

`src/dashboard/src/components/chat/` (the panel and its styles), `src/dashboard/src/App.tsx` (the tab, the address), `src/server/server-app.ts` (the `/chat` route), `src/runtime/agents/chat-agents.ts` (the person's records and roster), `src/dashboard/src/landing/` and `src/dashboard/vite.config.ts` (the example run's record, written beside the digest), `src/analytics/first-screen-events.ts` (the named events), `src/dashboard/src/components/viz/grid/` (the grid the map reuses), `tests-e2e/specs/chat-per-run.spec.ts` (the end-to-end test the build starts from), and the three guides under `docs/`.

## What the build found

Each line is a place where the code or the run's own data showed the list or a picture wrong, and what the build does instead. Added by the build's pull requests, newest last.

Steps 1 and 2 (the server for named runs and the first visit), built as one pull request so that the first change a visitor sees is the first screen working end to end:

- **The example run's record weighs 179 KB, 20 KB with gzip**, not the 796 KB and 141 KB decision 30 counts. Each event is cut to the fields Chat reads: no cost figure, citation list, forged tool or prompt, and each snapshot's people without their mood and short-term memory. `scripts/cut-chat-example-run.mjs` writes it from a saved run's replay.
- **The map draws the living grid's own layout as SVG and does not mount `LivingSwarmGrid`.** That component is a canvas that plays: its cells, flares and sound cues move with the run, it carries its own toolbar and popovers, and it has no state at rest and no roles a keyboard or a screen reader can walk. The map reads each person's place and each department's centre from the same two functions the grid draws from (`computeGridPositions` and `computeDeptCenters`), so a person stands in the same cluster on both, and it is a list of options from 600 px and a picture below. Build rule 8 stands in what it asks for (the product's own grid, never a picture of it); the component it names is the wrong part to reuse.
- **The three people to start with are chosen by rule**, since the list names an example and no rule: two living people who were there from the first turn, from two departments, and one living person born during the run, each the one of their kind with the most words of their own in the run. In the example run under Aria Chen they are Dr. Yuki Tanaka, Mei Okafor and Zan Ito, not the Erik Lindqvist, Dr. Yuki Tanaka and Sol Tanaka of the pictures. People with words of their own answer from more than the colony's record, so they are the better first answer.
- **The line on what a person lived through quotes titles as the run wrote them**: "from Landfall in 2035 to Legacy Assessment in 2075". The list's example adds an article ("the Legacy Assessment") that no rule can add to a title a run wrote.
- **A row keeps the role beside the turn a person was born**: "Junior Research Specialist · Born turn 2", where the list's words give "Born turn 2" alone. The two people named Sol Tanaka are then told apart by role as well as by department.
- **Two colonies can give one id to two different people.** A child born in the same year under each leader can take the same id: in the example run `col-born-2066-8807` is Sol Tanaka under Aria Chen and Sol Yamamoto under Dietrich Voss. Inside a colony an id is one person, as decision 2 says; across colonies the same person is the same id under the same name, which is what the other colony's tab checks before it keeps someone chosen.
- **A run whose snapshots begin after its first turn says nothing of when the people of its earliest snapshot joined or died.** A buffer that dropped its oldest frames, or a run that captured the last snapshot alone, would otherwise say everyone joined at that turn. Such a person's row holds their role alone, and the server gives them the whole run's records.
- **A run that holds no snapshot lists the people who reacted**, the list today's screen shows, since there is no roster to read.
- **From 3 colonies a plain select chooses the colony** until step 12 builds the picker with its search (built).
- **The saved example run was made before runs marked which words a model wrote**, so its titles and decisions carry no mark for machines; a run made since carries the mark on a model-written title and decision in the first screen's rows and turns. Every answer carries it.
- **A person not in a named run answers 404 and spends no message.** A live run's request that names a person by id is answered as before. A caller that sent a name, or a part of one, in `agentId` sends the person's id instead: the route matches ids alone, for a live run as for a named one.
- **A person who died at turn 5 lived turns 1 to 4.** The kernel takes a turn's births and deaths as the turn begins (`kernel.advanceTurn`, before the turn's event is written, `src/runtime/orchestrator/index.ts`), so the snapshot that first lists someone as dead is of a turn whose event they did not live. The head's line reads "Carlos Fernandez died at turn 5 and answers from turns 1 to 4.", where the list's words give "turns 1 to 5"; the person is given the records of turns 1 to 4 and told they did not live turn 5. A row still says "Died turn 5", the turn the run records the death at.
- **A run on screen that the server holds under no name is asked nothing.** A run loaded from a file, or restored from this browser's history, has no key and no saved session. Its people are listed; a question to them is kept in the field and answered with the sentence for a run the server has let go, and is never sent, since the server would answer it from whatever live run it holds for the visitor. A live run is asked by its key for the same reason.
- **A conversation longer than the route's history limits goes on.** The route takes 32 earlier messages and 32,768 bytes of history; the panel sends the latest messages that fit, so a long conversation is never refused. The sentence "This conversation is full. Clear it to go on" waits for Clear (step 10), since without Clear it would be a dead end.

Step 6 (the chosen person's line of turns):

- **A turn's record is the leader's decision as the run wrote it, then how the turn ended**: "Aria Chen decided: Run the full cycle and re-calibrate on the fly. It failed: 1 died, 9 were born." The list's example retells the decision in the past tense ("The colony ran the full cycle and re-calibrated on the fly"), which no rule can do to a sentence a model wrote; the run's own words are quoted.
- **About says where a person was born in the run's own terms**: "Born in the colony" or "Came to the colony from outside", from the one fact the run keeps (native-born or not). The list's "Born on Earth" names a place the run's data does not hold, and reads wrong in a scenario that is not set off Earth.
- **The example run's turns link to Watch only where the server holds the run's saved session.** The record names the session it was cut from; the page asks the server once whether it holds it, and draws "Open turn 2 on Watch" only then. A run on screen always links, and the link opens Watch inside the page at that turn and colony.
- **A long line of turns is compacted now; the 40-at-a-time window was left for step 12, which draws the whole line (see step 12).** Past 10 turns the line shows the first turn, the latest three and every opened turn, with each run of turns between them as one row that opens in place, and All N turns shows the whole line. A run has at most 100 turns.

Steps 4 and 5 (the records an answer drew on, from the route and on the screen):

- **The route picks the records and hands them to the model; it does not ask the session what its own retrieval used.** The session of AgentOS at the pinned version returns an answer's text and usage and no trace of what its memory placed in the prompt. Of the two ways feature 7 allows, the route's own retrieval needs no release of AgentOS: at most 5 records a question, chosen by rule (a turn or a year the question names, shared words, and of a turn's records its event first, then the decision and the person's own words). The person's agent still holds all their records in its memory, so an answer can rest on more than the list shows; the list never holds a record the route did not give.
- **The model names the records on a last line of its reply**, "Drew on: [t2-crisis-1], [t2-decision-1]", which the route reads, takes off the answer and checks against the ids it gave. The pinned session's `send` returns text, so the line is the response the route validates; an id that was not given is dropped, and a reply with no such line names none, which the screen says in words.
- **"Drew on 2 events" counts turns; the closing line counts records.** Two named records of one turn are one event with two records under it.
- **The closing line and the fold stand under the answer at every width.** From 1,100 px the named turns open on the person's line beside the messages, where the hairlines end; the line that counts what the model was given, and "3 more it was given", stay with the answer they are about.
- **The latest answer's events stand open, and any answer's open and fold by its own key.** The hairlines and the lit turns follow the answer in view: the lowest one whose row of keys stands in the messages' window.
- **The answer is not yet sent as it is written.** Step 4 names it; it comes with Stop in the conversation step, which reads the same reply and its last line from a stream.
- **The line under an answer gives the cost only where the request carried the visitor's own key**, and writes a cost under a tenth of a cent as "under $0.001", since the figure the server reports for one short answer is often smaller than three decimals show.
- **"This answer's events could not be read." stands without Try again for now.** The records arrive in the same response as the answer, so there is nothing to ask for again without asking the question again, which would spend a message and write a different answer. Try again comes with the answer sent as it is written, where the records are the stream's last event and can be asked for apart from the words.
- **The line that names records is told from the answer by what it holds.** It begins "Drew on:" and goes on with an id, with "none" or with nothing; a sentence of the answer that begins with the same two words stays in the answer. A list of ids can run on to the next lines, and what the model writes after it is still the answer: it stays, and no id is read from it. A reply that holds nothing but the line is no answer, and the request fails so the page offers it again.
- **A record bears on a question by its turn or by one word in common, whatever its kind**, so one department's report that shares one word with the question is given rather than passed over for the latest turns.
- **An event is a turn, and a department's report the answer named stands under it in its own words.** The feature list opens each named turn to what the colony decided, how the turn ended and the person's own words. The turn's line does not hold a department's report, so a report among the named records is shown under "A department's report that turn", on the person's line of turns and under the answer.
- **A press on an open turn closes it, also a turn the answer in view opened.** It stays closed until another answer comes into view.
- **A copied answer whose events did not arrive says so**, never that it drew on none.

Step 3 (the conversation: the answer as it is written, Stop, the bytes left, no connection, the notice again):

- **The answer is sent as it is written only to a request that asks for it.** `POST /chat` with `stream: true` answers as server-sent events on the request's own response: `words` events, then one `answer` event with everything a whole answer carries. A request without it is answered whole in JSON as before, so the route's other callers see no change. A refusal before the model is asked (a limit, a run the server does not hold) is JSON with its status either way, so the screen's sentences for them read the same fields.
- **The line that names an answer's records never reaches the screen.** The model ends its reply on "Drew on: ..."; the route holds back the last line of the reply in flight while it is, or could yet become, that line, from its first letter, and the last event carries the answer without it.
- **Stop closes the request.** The server ends the model's stream when the caller goes away, and the page keeps the words that arrived as the answer, under "Stopped. The part that arrived is kept.", with no row of keys: a stopped answer named no records. An answer stopped before any word arrived says "Stopped before any of the answer arrived. Your question is kept." and puts the question back in the field, a sentence the list does not have.
- **Send's name says why it is inactive**: "Send, nothing typed yet". While an answer is being written the same key reads Stop, so focus stays where the press left it.
- **The field cuts what passes 4,096 bytes at a whole character**: a paste that would pass the limit loses its tail, never half of a character of two to four bytes.
- **A question sent with no connection waits in its field**, not in the conversation: when the connection is back the page sends what the field then holds, so an edit made while offline is what is sent. The browser's own report of the connection is what the page reads; a request that fails while the browser reports a connection is a failed answer, with Try again.
- **Words that arrived without the event that ends the answer stand as the answer**, under "This answer's events could not be read.": the connection dropped after the last word and before the records.
- **"This conversation is full" still waits for Clear** (step 10), as the first step recorded: the page sends the latest messages that fit the route's limits, so a long conversation is never refused.
- **Words that arrived before the connection dropped stand as the answer too**, under "This answer's events could not be read.", whether the stream ended early or broke.
- **A question that waits for the connection is sent to the run it was typed in.** One typed to a person of the example run is never sent to the run that came on screen since; and where nothing is left to send, the sentence that says a question waits goes.
- **Send is inactive by its state, not by the browser's own switch**, so the key that was Stop keeps focus when the answer ends with nothing typed; it takes no press meanwhile.
- **An answer still being written when its run leaves the screen is stopped**, and a caller who left before the stream opened is not answered: the model is not asked.

Step 7 (questions from the person's own turns):

- **The questions stand at the end of the messages, above the field, and scroll with them.** Three rows fixed over the field would take 150 px or more from the messages on a phone each time the field is empty; at the end of the messages they are the last thing in view after an answer and leave the messages their room. They stand outside the log, so a question standing again is not read out as a new message.
- **A question counts as asked when the conversation holds it as it was sent.** A question whose answer failed is back in the field and stands among the three again once the field is empty.
- **A question's key is a row with a rule under it**, as a starting row of the first screen is, with no chevron: the question in the ink at 15 px and weight 600, its event in the quiet tone under it and, from 1,100 px, at its right on the same line.
- **A question names only a turn the run shows to be the person's.** Where the run does not say when someone joined, their turns begin at the first snapshot that holds them; someone already dead there, at a turn the run does not date, is asked what they remember of the run. The line of turns follows the same rule.
- **A long decision is cut at a word, at about 300 characters, for the question that names it**, in its row and in what is sent, and no message passes the 4,096 bytes the route takes, whoever wrote it.

Step 8 (the free messages and the visitor's own key):

- **The limit's sentence is said once, over the field, and holds in every conversation.** The hour belongs to the visitor's address, not to one conversation: the sentence, the inactive Send, the waiting questions and, on the first screen, the waiting people to start with all read one figure, the server's. A sentence written into one conversation's messages would be missing from the next person's.
- **Send goes inactive when the server says none is left, before a refusal.** The answer to the last free message carries `remaining: 0`, so the sentence stands as soon as that answer does. A message refused because someone else on the network spent the hour stays in the field under the same sentence.
- **"Add a key in Settings" is a link under the sentence**, 44 px tall on a phone, that opens Settings on the key field; the sentence's own words name the key and are not themselves the link.
- **The host-key refusal carries a code.** `POST /chat` answered 503 with the server's sentence alone where the hosted demo's host holds no key; it now adds `code: host_closed`, so the screen says it in its own words beside the link to Settings.
- **The demo-wide limit never shows its own figure.** Its refusal carries the demo's 500 as `limit`; the screen says when to try again and counts nothing as the visitor's.
- **The people of the visitor's own live run are asked until the server refuses.** A run started on the visitor's keys is answered on those keys, which another tab of the same browser may not hold, and the server alone knows; a refusal holds for its hour.
- **The answer that takes the hour's last message across every address says so** (`scope: "demo"`), so the page waits with everyone without a refused question first.
- **A refusal that arrives late, for an hour already past, changes nothing**, and a read made at an hour's end that still shows that hour is made again shortly: a browser's clock can run ahead of the server's.
- **While the hour is spent, Try again leaves a failed answer's line**: nothing can be sent, and the sentence over the field says when sending opens again. The tab's own key is read when a question is sent, so one that waited for a connection goes out on it also while Chat is behind another tab.

Step 9, first part (the address):

- **`run` is `example` or `live`; a saved run is named by `replay`.** The dashboard opens a saved run from `replay=<id>`, and that value loads the run in any browser, so the address of a saved run's person is that address with `colony` and `agent` added. A second name for the same run would be a second thing to keep true.
- **A link that names the example run shows the example run, whatever run is on screen.** A returning visitor's browser restores their last run, so a shared example link would otherwise open a person of another run under the same id, or nobody. The example run's people are listed with one key, "Talk with the people of the run on screen", that leads back; the list has no word for this.
- **A link to another browser's live run chooses nobody.** A person of that run can share an id with one of the example run; the sentence stands over the example run's people and the address is rewritten to name the example run.
- **The first screen's address names the run and the colony.** It is written in place when the people arrive, so the back key from the first person chosen returns to the first screen. Choosing a person adds an entry; the colony tabs change the address in place.
- **Leaving Chat takes the three values out of the address**, so no other tab carries a person it does not show; coming back writes the person on screen again.
- **A new run chooses nobody.** A run that starts while Chat is open finds the address as the run before it wrote it, naming that run's person, and the new run can hold someone of the same id. The address a panel of another run wrote is not read: the new run starts on its first screen and writes its own place. An address no panel of the page wrote (a reload, a link, the back key) is read as before.
- **The address follows the people on screen.** Where the example run stood in until the run's own people arrived, the address the panel wrote for the stand-in is rewritten for the run, so a reload opens the run. A link to a live run is not judged another browser's until the page has read its feed: the visitor's own run may be on its way, and its people read the address.
- **A person is looked for where the address says, and nowhere else.** A run that is not the one shown, or a colony this run does not hold, says "That person is not in this run."; someone of the same id elsewhere is never opened in their place. The back key that brings another tab's address leaves that address as it is.

Step 10 (keep, clear and take away):

- **Conversations are kept by run in session storage**, the latest 50 of a run, each with the id the server keys the visitor's session by, so a reload goes on in the same conversation on the server where its agent is still held, and is rebuilt from the history where it is not. A question still waiting for its answer is not kept. A run this browser alone holds (loaded from a file) has no name to keep conversations under.
- **Clear asks the server to let one conversation go through a route of its own, `POST /chat/forget`.** The pool had no way to close one conversation: it closed a run's agents or a visitor's. The route closes the agents under that conversation's id that are the caller's, by their cookie on a named run and by their own live run otherwise. The new id is given in the page first, so Clear holds without a connection.
- **The head's keys fold into More by the conversation's own width**, measured by the page's styles, so the same rule holds beside the 300 px list on a tablet and on a phone. Clear's question stands where the three keys stood from 560 px, and on a row of its own under the name below that.
- **"This conversation is full" counts as the route counts**: 32 messages kept, or 32,768 bytes of them with the next one. Now that Clear exists the page stops there and offers Clear, where the first step sent the latest messages that fit. The sentence's Clear is a second way to the same question.
- **A stopped answer is kept and taken away with its sentence**, "Stopped. The part that arrived is kept.", in place of the events a finished answer lists.
- **Storage that refuses a run's conversations keeps no older copy of them**, so a conversation cleared since cannot come back with a reload; the page says a reload starts them empty. Every run a panel has shown is kept, the example run's and the run on screen's, so an answer that arrives for one while the other is on screen is not lost.
- **What a request brings back belongs to the conversation that asked.** Clear gives the conversation a new id, and an answer, a stopped part or a failure of the old one is dropped. On the server, a request still building the conversation's agent when the clear arrives closes it (409 `conversation_cleared`); the clear reaches the visitor's own run alone, and on the hosted demo a request from another site is refused.
- **A full conversation takes no question from anywhere**: the field, a starting row, a question built from the person's turns or one that waited for a connection. Tab stays among the keys of the sheet More opens.

Step 9, second part (a person's name as a link):

- **A name is a link where the run records the person's id beside it**: beside a person's own words on Watch's event cards and in Reports, and on Visualization's person card. A name the run prints without an id (a promoted department head in a line of text) stays plain words, since a link by name could open the wrong one of two people who share it.
- **The link's address is Chat's own** (`tab=chat`, `colony`, `agent`), so a press with a modifier key opens the same person in a new tab. In the page it changes the tab in place and Chat reads the address as it opens.
- **Visualization's card says "Talk with Erik" and passes the person's id and the colony its grid draws.** The link by name (`#chat=Name`) stays for a card that knows no id.
- **On a phone a linked name's press area is 44 px tall around its line**, drawn by the link itself, so the rows keep their height.
- **A link pressed for the person already chosen opens their conversation again**: the address is the same and the press is new, so on a phone it leaves the list for the conversation. A link that finds nobody is spent, and a later choice is not counted as its own.
- **A name's own words stand above every link's press area.** On a phone the areas of two names in rows closer than 44 px meet; a press on a name is always that name's.
- **Visualization's two grids name the colony they draw**: with a pair picked out of more colonies, the picked leader's own place among the run's.
- **A link names the person and the colony, and the run only as the address can**: `example`, `live`, or the saved run's own `replay` value. A live run has no name another browser could use, and its key is not put in an address: the route answers a run's key to its own visitor alone.

Step 9, third part (the five named events):

- **`chat_open` says `address` only for a page loaded on Chat.** A panel is mounted with the page and again for each run it shows; the first to show while it mounts was opened by the address, a name pressed on another tab says `link`, and anything else is a change of tab.
- **The back and forward keys send no `chat_person_choose`.** They return to a person already chosen; the list's `link` is for an address opened or a name pressed.
- **`chat_answer` says `failed` for every answer that did not arrive and is no limit, no stop and no busy server**: a run the server let go, a saved run that is gone, a closed host key, and a request that failed.
- **`chat_source_follow` is sent as the link is pressed**, wherever it leads: Watch inside the page for a run on screen, a new address for the example run.
- **The Privacy page names the Chat events** in its own paragraph, with what they carry and that a recording is never sent their names, and the guide's table of events (`docs/HTTP_API.md`, `POST /api/event`) lists the five with their fixed values.
- **An answer whose end never arrived is counted as failed**, though its words stand on the screen; a question that waited for a connection keeps how it was asked unless it was edited meanwhile; a message is the first by the conversation itself, not by what of it still fits the route; and a turn's link opened with the middle key is counted as a press is.

Step 11 (the same question again):

- **Side by side is decided by the width of the messages, not of the conversation.** The list asks for two answers side by side where the conversation is 720 px wide; beside a 260 px line of turns that would leave each half 230 px. The two stand side by side where the messages themselves are 720 px wide or more (from about 1,440 px), and one at a time below that, under a switch, each with the first line of the other.
- **The second answer is a message of its own conversation.** Asking the same under Dietrich Voss puts the question and its answer into the conversation with that person in that colony, as the server holds it, and the first answer points to it; the other colony's tab shows it, and Back to one answer removes only the pairing.
- **The second answer's turns stand under it at every width.** The line of turns beside the messages is the chosen person's in the colony on screen; the turns the other answer drew on are another life's, or another person's, and are not lit on it.
- **From 3 colonies the menu lists each other leader the person lives under**, in a list that scrolls, until the picker with its search is built with the large run (step 12: built).
- **The menu stands under the row of keys, in the page's flow**, at the row's width, so it is never cut by the messages' own scroller on a phone.
- **A person who lives in one colony alone is said to be born there in the line on what they lived through**: "Born in Aria Chen's colony at turn 2. Lived through 5 turns, ...".
- **The second answer is the answer to the asking that made the pairing.** The pairing names the place its question took in the other conversation, so an earlier or a later answer to the same words never stands in for it. A pairing whose second answer that conversation no longer holds (it was cleared, or left storage) is over, and the first answer stands alone.
- **The second half says what the other conversation says**: the answer being written, with its words and a Stop of its own; a stopped answer as the part that arrived; a refusal in its own sentence, with Try again where asking again can work.
- **A question asked again never sends another conversation's draft.** With no connection it waits as itself; words already in that conversation's field stay there, unsent. Where that conversation is still answering, or is full, the row says so and nothing is asked.

Step 12 (the large run):

- **The picker's key reads the colony and its place, and the place takes a line of its own where the key is narrow.** "Aria Chen's colony, 1 of 24" is 267 px at 18 px and the key's words have 224 px in a 300 px column, so the place ("1 of 24", at 15 px) wraps under the name there and stands beside it from a 340 px column.
- **A row of the picker is the place figure, the leader over the archetype and the count of people**, 56 px high, six in view. A colony that lists nobody yet says "Nobody until turn 1 ends" and is not chosen.
- **The search is over the leader and the archetype**, the two things a row shows that tell colonies apart. Enter chooses the row the arrow keys are on.
- **After a press outside, focus returns to the key unless the press landed on another control**, which keeps the focus it was given.
- **Folded means more than 40 rows.** A colony of 200 people or more shows Living and Died; its departments are keys, one open at a time, and the open one's people scroll inside 336 px, 40 rows drawn. A find that leaves 40 rows or fewer on the side shown stands open under its departments, as in a small colony, so one match is never behind a folded row.
- **Living and Died count what Find matches**, and the side with no match gives way to the side that has one. A side with nobody is an inactive key.
- **A row of a window of rows has one height**: 56 px for the living (two lines) and 76 px for the dead (the third line says the turn they died); each line is cut to the row's width.
- **The chosen person's side and department open, scrolled to their row**, when they are chosen from Find, a ring, a link or the address.
- **Under another leader opens the picker from two other colonies.** A person who lives in one other colony keeps the row that names its leader, one press fewer.
- **The picker under an answer stands in the page's flow**, as the menu does; over the people and in a phone's head it stands over what follows its key.
- **Two answers at a time, at every width**: side by side from 720 px of messages, one at a time below that (step 11). Three side by side on a wide screen is not built: a third asking takes the second's place beside the first, and every other colony's answer is in that colony's own conversation, one press away in the picker.
- **All N turns draws the whole line of turns.** A run has at most 100 turns, a turn's row opens to its record at a height of its own, and a window of rows needs one height; 100 rows cost nothing to draw. The line scrolls inside the conversation's own column.

Step 13 (the guides read whole against the finished screen):

- **`docs/COOKBOOK.md` and `docs/HTTP_API.md` held what the screen and the route do**: every quoted sentence, figure and refusal code was read against `chatWords.ts`, `answerEvents.ts`, `TalkWithLink.tsx` and the route. The Cookbook gains the state a live run's first turn shows ("Turn 1 is running. This run's people answer here when it ends.").
- **`docs/ARCHITECTURE.md` said the Chat tab opens once a run's first turn is done.** Chat always has people now: until that turn ends it offers the example run's. The section also gains where the rest of the conversation lives: the stream, the kept conversations and Clear, the address, the large run's picker and windows, and the named events.

The review of steps 8 to 11, read against the code:

- **A run of three colonies or more opens a turn on Watch by a key, never by a link.** Watch's address names a pair's place (`watchPlace`, 1 or 2) and a pair's turn (`watchTurn`, read by the playhead such a run does not have), so a link opened in a new tab would land on another colony and no turn. The key opens Watch in the page at that turn's row, and a run of more than 50 colonies opens there side by side, the layout that has turn rows.
- **A person's name on Watch, in Reports and on Visualization is a key, not a link, for a run that has no address of its own.** A run loaded from a file or restored from this browser's history keeps the page's address, which can still name the saved run it replaced; a link opened elsewhere would choose whoever answers to the same id in that run.
- **Two answers side by side are bound to the asking itself, by its own id.** A refusal takes the question back and a Clear takes the conversation away; the same words asked there again are another asking, with another id, and never stand in for the answer that was compared. A Try again is a new asking, and the pairing follows it.

Step 14 (the look's components on the built page):

- **The light look's fields were pure white on the parchment** (`--bg-input` is `#ffffff` there), against rule 3. Find, the message field and the colony picker's key and search now take the card's tone (`--bg-card`, `#f8f0e0`) in the light look, with the one edge that marks a field; the dark look keeps the input tone. This settles the light look's surfaces, which the pick left open: every surface is a tone of the parchment, none white. The placeholders on the new ground hold 9.2:1. The colony picker's key, the one key drawn as a field, rested and hovered on the same card tone in the light look, so the pointer changed nothing; under the pointer it now takes the page's floor (`--bg-deep`, `#f0e6d2`) there, a tone apart from its rest and from the people column, while the dark look keeps the card's tone.
- **The other rules held in the captures at 390 and 1,440 px in both looks**: the accent on the chosen tab's underline, the chosen row's rule, the lit turns, their hairlines and the focus ring alone; the keys under an answer and in the head as words; the hollow ring beside "Died turn 5"; the people column at 340 px; the map at 96 and 72 px. `tests-e2e/specs/chat-look.spec.ts` now holds the rules a computed style can prove (1, 2, 3, 5 and 7), so a later change that breaks one fails CI.

After step 14:

- **The example run stands in only until the visitor's own live run arrives.** Chat can open before the page knows of that run: its feed has not answered, or the run starts from another tab. The address then names the example run, and the panel mounted for the arriving run read that name as a request and stayed on the example's people. An address the page itself wrote for the stand-in is no request now, so the run's own people take the list and the address names their run. A choice in the example run asks for it, whenever it is made: someone chosen while the example run stands in, or meanwhile while turn 1 runs, stays chosen when the run's own people arrive, with the key "Talk with the people of the run on screen" over the list, so the conversation in view is not taken away. Before, that held only where the page mounted a new panel between the choice and the people's arrival, and otherwise the choice was dropped. With nobody chosen, the run's people take the list, as "This run's people answer here when it ends." says. A link or a reload that names the example run still opens it.
