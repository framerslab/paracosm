# Reactions to the picked screens: the same twelve simulated people

Round: Chat (`/sim?tab=chat`), 2026-12-06. **Every line in this file is SIMULATED**: a model's guess at how a temperament meets a screen. None of it is what a user said, and none of it outranks a real quote in `personas.md`.

## How it was made

- **Who:** the same twelve people as `reactions.md`, three for each of the four personas named for this screen, each with the same circumstance and HEXACO profile.
- **What they saw:** the eight pictures of the picked direction in `../sets/gemini/r2/`: a first visit (`empty-*`) and a conversation (`full-*`), at 1,440 and 390 px, dark and light. They were told these are drawings of a design and that each of them had met the live screen before.
- **Engine A:** one cold reader a persona (Gemini `gemini-4-neon-high`), 2026-12-06, on one fixed form: the first five seconds, what I try, what stops me, whether I find what I came for, whether I take it as it stands (yes, partly or no), what I tell a colleague.
- **Engine B:** `paracosm: not run`, as in `reactions.md`. The counted panel of forty people was not run either: it draws on a paid key, and this round's seats ran on subscriptions alone.
- No session with a real visitor was run.

## The count

| Take it as it stands | People | Count |
|---|---|---|
| Yes | Dev Marsh (run watcher), Maya Brandt (first-time visitor) | 2 of 12 |
| Partly | Ines Okoro (run watcher), Colin Reyes (first-time visitor), Rin Castell (agent builder), Jonah Pike (skeptical researcher) | 4 of 12 |
| No | Petra Lindahl (run watcher), Aiko Tran (first-time visitor), Tomasz Wren and Noor Haddad (agent builder), Helen Moreau and Samira Qureshi (skeptical researcher) | 6 of 12 |

On today's live screen 8 of the same 12 left and none stayed for anything Chat showed. Here all twelve say the dead end is gone, and half would not take the screens as drawn. The reasons are below; each one is a thing the pictures do not show, and each is answered in `../FEATURES.md` and listed in `../DECISIONS.md` under "What the picked pictures do not show".

## What two or more personas share (SIMULATED, these lead)

| Reaction | Who | Count |
|---|---|---|
| The example run ends the dead end: somebody to pick, a question to press, an answer wired to turns 2 and 3 | all four personas | 12 of 12 |
| The map of squares and rings has no legend and no line that says what it shows | Ines, Dev; Maya, Colin, Aiko; Tomasz, Rin; Helen, Jonah | 9 of 12 |
| "Drew on 2 events" leads to two turn titles; the record itself is not on the screen | Ines, Petra, Dev; Tomasz, Rin, Noor; Helen, Jonah, Samira | 9 of 12 |
| The desktop pictures do not say that sending is free and needs no key; the phone pictures do | Petra; Colin, Aiko; Noor | 4 of 12 |
| "Start a run of your own" is plain words, with no way on from it | Ines; Colin; Tomasz; Jonah | 4 of 12 |
| The notice that these are simulated people is missing from the phone conversation and from the first screen | Petra; Helen, Samira | 3 of 12 |
| Which model answered, and what a call costs, is nowhere | Petra; Noor; Helen | 3 of 12 |
| The hollow ring beside a person who died is not explained where it stands | Dev; Colin, Aiko | 3 of 12 |
| On a phone the run's turns are out of sight before a person is chosen, so "at turn 2" has nothing to lean on | Maya; Rin | 2 of 12 |

One persona only: two different people asked the same question, side by side (run watcher: Ines, Dev, Petra); a replay or a step through a turn (agent builder: Tomasz, Rin); a copied answer that carries its caveat with it (skeptical researcher: Samira).

## Against the evidence

| SIMULATED reaction | Real evidence in `personas.md` | What was done |
|---|---|---|
| The record behind an answer must be on the screen | Supports: "no way to tell what's hallucination, dubious interpretation or if you've given enough context or data for a quality response." (r/UXResearch, 2025-02-28, https://www.reddit.com/r/UXResearch/comments/1j0gvrr/ux_researcher_or_pm_just_talk_to_multiple_ai/mfbcc48/); "Traces from LangSmith or Langfuse show what happened, but they don't always explain *why* the agent chose a particular tool or why it looped." (r/LocalLLaMA, 2025-11-02, https://www.reddit.com/r/LocalLLaMA/comments/1ohjeyd/for_those_building_ai_agents_whats_your_biggest/nmmd5r3/) | Feature 7: the turns an answer drew on stand open for the answer in view, each with the colony's record, the person's own words and a link to Watch |
| The map needs words | no real evidence found | Feature 1: one line under the map says the turn, how many are alive and what a tile and a ring are |
| Say on every width that sending is free and needs no key | Supports: "Why do I need to supply an API key to try their demo? Seems absurd" (Hacker News, 2024-07-03, of a Google demo, https://news.ycombinator.com/item?id=40868312) | Features 2 and 10: the free messages' line stands under the field at every width and above the starting rows on a first visit; the desktop pictures left it out for want of room in a drawing |
| Say on the first screen that these are simulated people | Supports: "it's important to me that the output does not give a false sense of having spoken with real users." (r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/) | Feature 5: the notice also stands above the three people to start with, before the first question can be sent |
| Two different people, the same question | Supports: "LLM agents tend to "herd" together too much, and come to consensus much faster than humans ever do." (r/AWLIAS, 2026-04-08, https://www.reddit.com/r/AWLIAS/comments/1sf2gfa/a_20yr_old_student_built_an_ai_that_simulates/of0voj3/) | Feature 8: Ask the same… offers Of someone else beside Under the other leader |
| Which model, and what it cost | no real evidence found for the model's name; the builder's quote on logs names token counts (r/LocalLLaMA, 2026-02-28, https://www.reddit.com/r/LocalLLaMA/comments/1rgwyqi/agent_debugging_is_a_mess_am_i_the_only_one/o7uyr0u/) | Feature 7: one line under each answer's keys gives the seconds, the tokens, the model the server names and, on the visitor's own key, the cost |
| A copied answer must carry its caveat | no real evidence found | Features 7 and 9: copied text and the file begin with a line that says it is a simulated person's answer |
| A replay or a step through a turn | Supports: "replay is still basically unsolved. would love a proper step-through debugger for agent runs." (r/LocalLLaMA, 2026-02-28, the same comment) | Not this screen's: every turn named here opens that turn on Watch, where a run is played turn by turn |

## The walks, as the readers wrote them

### The run watcher

SIMULATED (hypotheses based on the persona profile and pictures, not real user feedback)

**Ines Okoro**
1. FIRST FIVE SECONDS: Finally not a dead-end blank page - this is a chat view over the preloaded `"Mars Genesis"` example run where I can inspect two rival colonies (`"Aria Chen"` vs `"Dietrich Voss"`) and question their people without running anything first.
2. I TRY: I read `"What happened in this run"` from T1 to T6, then click `"Erik Lindqvist"` on `"What happened to you at turn 2?"`; a three-sentence answer appears wired via `"Drew on 2 events"` to T2 and T3, with `"Ask the same under Dietrich Voss"` plus `"Copy"` and `"Download"`.
3. STOPS ME: The unlabeled grid of squares and concentric circles above `"Engineering 10"` has no legend, `"Perchlorate Recall Knob"` and the other turn titles show no actual event details, and `"Start a run of your own and its people answer here."` gives no clear step on this screen to load my own two staffing plans.
4. WHAT I CAME FOR: Partly - I can see who is in the run, trace an answer to two turns, and re-ask under a second leader, but I cannot read the underlying record behind `"Drew on 2 events"`, compare two different people's objections side by side to check for consensus, or bring in my own scenario and key here.
5. TAKE IT AS IT STANDS: partly, because it fixes the blank screen with honest framing and a turn trace, but hides the underlying records and lacks side-by-side comparison or a direct path to stress-test my own plans.
6. TO A COLLEAGUE: It finally lets you interrogate a preloaded run and trace answers to turns, though you still can't inspect the raw event records or compare two plans' objections side by side.

**Dev Marsh**
1. FIRST FIVE SECONDS: Much better than the old empty screen - it drops me straight into `"Mars Genesis"` with 108 people split across `"Aria Chen"` and `"Dietrich Voss"` so I can start poking at agents right away.
2. I TRY: I skip straight to `"Erik Lindqvist"` and `"What happened to you at turn 2?"`, see his answer linked to T2 and T3 under `"Drew on 2 events"`, and immediately eye `"Ask the same under Dietrich Voss"` and `"Ask Erik..."` (plus `"30 free messages an hour. No key needed."` on phone).
3. STOPS ME: That unlabeled block of squares and bullseye dots - clicking Erik highlights one dot so it looks like a habitat map, yet nothing explains what the squares are, and `"Carlos Fernandez"` says `"Died turn 5"` with a lone circle next to him without saying whether I can still ask him questions.
4. WHAT I CAME FOR: Mostly yes for testing what breaks - I can grill Erik freeform and flip to `"Dietrich Voss"` to see if the other leader changes his story, though I'm still missing a fast way to hit two or three different people with the same question at once to catch herding and peek at his raw memory record.
5. TAKE IT AS IT STANDS: yes, because it removes the empty-state wall and lets me poke at simulated people across two leaders for free right away, and I can forgive the rough edges.
6. TO A COLLEAGUE: Way better than the blank page - you can jump into the Mars demo, grill an engineer, and bounce the same question to the rival colony to see if the answer actually shifts.

**Petra Lindahl**
1. FIRST FIVE SECONDS: This is a chat screen over a demo run (`"Mars Genesis"`) letting me question simulated residents of two colonies - far less dismissive than the old blank page, though I immediately look for what backs up their claims.
2. I TRY: I read `"An AI model writes each answer from this person's record in the run."`, select `"Erik Lindqvist"`, and check what supports `"one of us died that year"`; lines connect `"Drew on 2 events"` to `"T2 · 2043 Perchlorate in the Water Loop"` and `"T3 · 2051 Perchlorate Fallout"`.
3. STOPS ME: `"Drew on 2 events"` points only to two headlines without showing Erik's actual record, traits, or which AI model wrote the reply; `"This is the example run"` disappears once a chat opens, the AI disclaimer disappears on phone, and desktop hides `"30 free messages an hour. No key needed."`
4. WHAT I CAME FOR: No - to defend a recommendation to a sceptical director tomorrow, I need inspectable proof of what each person lived through, visibility into whether different people give dissenting objections instead of herding to consensus, and clarity on which model and key run my own scenario.
5. TAKE IT AS IT STANDS: no, because tying a three-sentence AI answer to two bare turn titles without showing the underlying record, model disclosure, or dissenting views leaves me exposed to being misled.
6. TO A COLLEAGUE: The turn trace looks more serious than before, but there's still no inspectable proof underneath that I could put in front of our director tomorrow.

SHARED:
- Loading `"Mars Genesis"` upfront solves the old empty-page dead end and lets visitors test the screen immediately without starting a run first.
- The unlabeled grid of squares and concentric circles in the people panel is unexplained and confusing.
- `"Drew on 2 events"` only connects to bare turn titles instead of showing the underlying event log and the person's actual record/memories.
- There is no side-by-side way to ask two different people the same question to check whether they disagree or herd to consensus (only switching one person between leaders).
- Important disclosures are inconsistent between desktop and phone (the AI-model disclaimer is missing on phone, while `"30 free messages an hour. No key needed."` is missing on desktop).

REJECTS: 1

STILL MISSING: Inspectable proof of what an answer rests on - the actual underlying event records and person memories/factors behind `"Drew on 2 events"`, rather than just bare turn titles.

### The first-time visitor

Maya Brandt (phone)
1. FIRST FIVE SECONDS: Finally a working web version I can actually try between lectures instead of the old "No agents available yet." dead end  -  it looks like a Mars colony demo where I can tap a person and ask them something.
2. I TRY: I skim past the box of brown squares and tap Erik Lindqvist's "What happened to you at turn 2?"; it opens his chat with an answer about the water loop failing, lists the two events it drew on (T2 and T3), shows an active "Ask Erik..." box, and lets me flip between Aria Chen and Dietrich Voss.
3. STOPS ME: The big grid of squares and target circles right under "Find a person..." has no label at all, and "What happened to you at turn 2?" threw me for a second because the phone landing view hides the turn timeline until after I tap.
4. WHAT I CAME FOR: I got a working demo, a person to pick, a tap-to-ask question, a fast answer, and "30 free messages an hour. No key needed." at the bottom; the only thing missing is what it costs if I want to start a run of my own.
5. TAKE IT AS IT STANDS: Yes  -  I can try it in ten seconds on my phone for free with no key, and I don't mind a rough mystery map.
6. TO A COLLEAGUE: Try the Paracosm chat demo on your phone  -  you get 30 free messages an hour with no key, and you can grill simulated Mars colonists about how their colony went wrong.

Colin Reyes (desktop)
1. FIRST FIVE SECONDS: This is a pre-loaded example run ("Mars Genesis. 6 turns, 2035 to 2075.") paired with a turn timeline and a roster of colonists I can question, a clear upgrade from the old empty screen.
2. I TRY: I read "This is the example run, the one the home page plays." and the six-turn "What happened in this run" timeline first, then pick Erik Lindqvist's starter question; it returns a grounded answer with lines tying "Drew on 2 events" to T2 and T3, plus "Ask the same under Dietrich Voss", Copy/Download/Clear, and an active "Ask Erik..." field.
3. STOPS ME: The unlabeled grid of squares and concentric circles on the left (and the unexplained hollow circle beside "Carlos Fernandez / Died turn 5"), the non-clickable line "Start a run of your own and its people answer here.", and zero desktop mention of whether "Send" is free, rate-limited, or about to demand an API key.
4. WHAT I CAME FOR: I found a working example, a person, a starter prompt, and a verifiable answer backed by run events, but desktop completely omits free usage limits, key policy, and what it costs to keep going or start my own run.
5. TAKE IT AS IT STANDS: Partly  -  the example chat and event citations let me evaluate the tool, but desktop hides the key/cost terms, lacks a clear next step to start a run, and leaves the left-hand grid unexplained.
6. TO A COLLEAGUE: The Paracosm chat demo now loads a Mars run with event-linked answers you can compare across leaders, though the desktop UI still leaves out pricing, API key terms, and what its colony grid means.

Aiko Tran (desktop)
1. FIRST FIVE SECONDS: It looks like a sample Mars simulation I might be able to test right in the browser, though seeing "This is the example run, the one the home page plays." makes me wonder at first if it is interactive or just a playback.
2. I TRY: I read the intro and pick Erik Lindqvist's prompt; I am relieved to see the honest labels "Simulated person" and "An AI model writes each answer from this person's record in the run." alongside lines tying his answer to T2 and T3, with an "Ask Erik..." input below.
3. STOPS ME: Nowhere on desktop does it say trying the chat is free or requires no key  -  seeing "An AI model writes each answer" right above "Ask Erik..." and "Send" with no cost or key disclosure makes me afraid pressing Send will ask for my API key or hit a paywall, and the unlabeled square-and-dot grid and hollow circles give no hint what they mean.
4. WHAT I CAME FOR: I got an honest, grounded example answer without pasting a key first, but I cannot tell whether sending my own question is free and key-free on desktop, nor what it costs to go on and run my own simulation.
5. TAKE IT AS IT STANDS: No  -  on desktop nothing reassures me that pressing "Send" is free and needs no key or tells me what continuing costs, so I stop before typing my own question.
6. TO A COLLEAGUE: Paracosm's new chat demo is clearly labeled as AI grounded in simulation events, but on desktop it never tells you whether typing a question is free or needs an API key.


SHARED:
- The example run finally replaces the old dead end with something that works: a person to pick, a starter question, and an answer visibly tied to T2 and T3.
- The grid of squares and concentric circles under "Find a person..." has no title or legend explaining what it represents.
- None of the screens explain what it costs (or whether a key is needed) to go on and start a run of your own.
- On desktop, the "30 free messages an hour. No key needed." notice is completely absent, leaving visitors unsure whether chatting is free or key-gated.

REJECTS: 1

STILL MISSING: What it costs to go on  -  specifically whether starting your own run or continuing past the demo requires payment or your own API key (plus putting the "free / no key needed" notice on desktop and before the first click).

### The agent builder

**Tomasz Wren**
1. FIRST FIVE SECONDS: Unlike the dead "No agents available yet" screen before, this is a live chat over the "Mars Genesis" example run where I can pick a leader's colony, browse its agents, and ask about a 6-turn timeline.
2. I TRY: I read the intro, scan "What happened in this run", and select Erik Lindqvist's "What happened to you at turn 2?"  -  his reply appears with connector lines tying "Drew on 2 events" to T2 and T3, plus "Ask the same under Dietrich Voss" and an "Ask Erik..." box.
3. STOPS ME: The unlabeled grid of squares and circles under "Find a person..." has no legend, "Start a run of your own and its people answer here." has no button or link, and "Drew on 2 events" only connects to turn titles instead of the actual record.
4. WHAT I CAME FOR: I get which agent, a clean timeline, and an answer tied to T2 and T3 in his own words, but I still cannot see what Erik was given at turn 2, why "We ran the full cycle anyway", a decision log, call cost, or any step-through replay.
5. TAKE IT AS IT STANDS: no  -  wiring an answer to two turn titles is not a trace if I still cannot inspect what the agent was given or why it made that call.
6. TO A COLLEAGUE: It finally loads an example run and ties an agent's reply to timeline turns, but it stops at a summary instead of exposing the underlying context or letting you replay a turn.

**Rin Castell**
1. FIRST FIVE SECONDS: Huge step up from the blank screen last time  -  it drops me straight into the "Mars Genesis" demo so I can pick an agent under either leader and ask them about the run.
2. I TRY: I skim past the header and tap Erik Lindqvist's starter question; his answer shows up wired to T2 and T3 on the timeline, and I immediately notice "Ask the same under Dietrich Voss" on desktop and the "Lived under" toggle on mobile to compare branches.
3. STOPS ME: The grid of squares and rings under "Find a person..." has no explanation  -  picking Erik just tags one circle "Erik Lindqvist"  -  and on mobile the full 6-turn timeline is missing before I select someone.
4. WHAT I CAME FOR: I can grab which agent, scan the timeline, and get an answer in its own words with zero setup, though I still cannot open the record behind "Drew on 2 events", view a trace, or replay from turn 2.
5. TAKE IT AS IT STANDS: partly  -  I would play with this today for the instant demo and leader comparison, but I need drill-down into what the agent knew and a replay control before using it on my own runs.
6. TO A COLLEAGUE: You can finally interrogate the demo swarm on load and diff the same agent across two leaders, even though you still cannot pop the hood on the trace or replay a turn.

**Noor Haddad**
1. FIRST FIVE SECONDS: This is a chat screen over the "Mars Genesis" example run where I can browse 53 or 55 simulated people under two leaders and ask them about a 6-turn timeline without starting my own run first.
2. I TRY: I pick Erik Lindqvist's question, read the disclaimer "An AI model writes each answer from this person's record in the run.", follow the T2 and T3 lines from "Drew on 2 events", and scan around "Send" for model and cost info.
3. STOPS ME: Desktop shows no cost, token count, or model name anywhere before hitting "Send", while mobile alone shows "30 free messages an hour. No key needed."  -  and "this person's record in the run" is never shown so I cannot verify whether the model is faithful or embellishing.
4. WHAT I CAME FOR: I find which agent, the timeline, and an answer linked to T2 and T3, but I do not find what each call costs, which model answered, or what exact record the agent was given at that turn.
5. TAKE IT AS IT STANDS: no  -  without per-call cost and model visibility on desktop or a way to inspect the record behind "Drew on 2 events", I cannot trust the answers or budget for my own runs.
6. TO A COLLEAGUE: It ties an agent's reply to specific turns now, but it hides both the raw record the model read and what the calls actually cost.

SHARED:
- The preloaded "Mars Genesis" example run fixes the previous empty dead-end and lets them pick an agent and see an answer wired to T2 and T3 immediately.
- "Drew on 2 events" only links to two turn titles and never shows the actual record, prompt context, or inputs the agent was given.
- The grid of squares and circles below "Find a person..." has no legend or explanation.
- Per-call cost, token usage, and model identity are missing on desktop (with even "30 free messages an hour. No key needed." appearing only on mobile).
- There is no replay or step-through control to inspect or re-run a turn.

REJECTS: 2

STILL MISSING: Visibility into what the agent was actually given at that turn  -  the underlying record, context, and decision trail behind "Drew on 2 events" rather than just two turn titles.

### The skeptical researcher

**Helen Moreau**
1. FIRST FIVE SECONDS: Finally past the dead "No agents available yet." screen - this is a working Q&A over an example Mars run ("Mars Genesis"), though the opening view calls them "people" and never mentions simulation or AI.
2. I TRY: I read the full left panel and timeline first, then click Erik Lindqvist's prompt ("What happened to you at turn 2?"); desktop opens a "Simulated person" header, an AI disclosure line, "Copy" and "Download" actions, a first-person reply, and lines connecting "Drew on 2 events" back to T2 and T3.
3. STOPS ME: "An AI model writes each answer from this person's record in the run." paired with "Drew on 2 events" that only points to two event titles ("Perchlorate in the Water Loop", "Perchlorate Fallout") - no actual record text, no model name, no assumptions - plus the unlabeled grid of squares and circles on the left.
4. WHAT I CAME FOR: I find honest AI disclosure once inside desktop chat, export controls, and "Ask the same under Dietrich Voss" to compare conditions, but I still cannot inspect Erik's underlying record, verify the reason why against hallucination, or see whether it says "I don't know" when its record has nothing.
5. TAKE IT AS IT STANDS: No - linking an answer to two event titles without showing the actual record, model, or assumptions still gives me no way to verify what is grounded versus invented.
6. TO A COLLEAGUE: It is far more honest than a black-box synthetic-user tool and lets you compare across leaders, but I cannot sign off until we can inspect the record behind "Drew on 2 events" and test whether it admits when it has nothing.

**Jonah Pike**
1. FIRST FIVE SECONDS: Much better than the blocked screen I hit before - I can jump straight into a live example run and ask a character a question without setting anything up.
2. I TRY: I skim past the timeline and click Erik Lindqvist's "What happened to you at turn 2?", and on the phone I spot "30 free messages an hour. No key needed."; I get a crisp reply, "Ask the same under Dietrich Voss" (or "Lived under" on mobile) to stress-test another angle, and an active "Ask Erik..." box.
3. STOPS ME: "Start a run of your own and its people answer here." with no button right there to start one for my own product, the unexplained block-and-circle map taking up half the screen, and "Drew on 2 events" showing only two headlines instead of what actually happened.
4. WHAT I CAME FOR: I get a fast, free sparring partner I can poke before a sprint - especially comparing how the same person answers under two leaders - but I am missing a direct path out of the Mars example into my own assumptions and a quick peek into the two events so I can spot hallucinations.
5. TAKE IT AS IT STANDS: Partly - I would use it right now as a free rough sparring partner before a sprint, but I need the actual reason why behind "Drew on 2 events" and a quick way to load my own scenario instead of Mars.
6. TO A COLLEAGUE: Worth ten free minutes as a sparring partner to stress-test sprint assumptions, just don't quote it as evidence until we can open those two cited events and run our own context.

**Samira Qureshi**
1. FIRST FIVE SECONDS: Right away, "Talk with the people of this run" and "53 people" make me uneasy - the opening screen reads like a panel of real respondents with zero mention that they are simulated or AI-generated.
2. I TRY: I open Erik Lindqvist's "What happened to you at turn 2?" on desktop and on mobile; desktop adds "You are talking with simulated people. An AI model writes each answer from this person's record in the run.", whereas mobile drops that explanation completely and leaves only small "Simulated person" text above a lifelike quote and "Copy answer".
3. STOPS ME: "Talk with the people of this run" on entry, the missing AI disclaimer sentence on mobile, "Copy answer" sitting right under an unverified human-sounding quote ("It failed, and one of us died that year."), and "Drew on 2 events" looking like a citation when I cannot inspect the events themselves.
4. WHAT I CAME FOR: I came to check whether this prevents a false sense of having interviewed real users and lets me verify claims before leadership sees them; desktop's disclosure and "Download" are a start, but upfront framing, inspectable source records and assumptions, an "I don't know" guardrail, and caveat-carrying exports are all missing.
5. TAKE IT AS IT STANDS: No - calling them "people" on arrival, dropping the full AI warning on mobile, and offering one-click "Copy answer" over unverifiable event titles is too risky to bring near leadership.
6. TO A COLLEAGUE: The lines pointing to two turns look like real citations, but without the underlying record or a simulated warning locked onto every screen and copied quote, someone will drop this onto a slide as user evidence.

SHARED:
- All three said "Drew on 2 events" only points to two event titles without showing the actual underlying record or reason why to verify against hallucination.
- Two of the three (Helen, Samira) flagged that the opening screen ("Talk with the people of this run") never states these are simulated AI people, and that nothing shows whether it says "I don't know" when its record has nothing.
- Two of the three (Helen, Jonah) valued being past the old empty screen and having cross-leader comparison ("Ask the same under Dietrich Voss") to stress-test answers as a sparring partner.
- Two of the three (Helen, Jonah) were confused by the unlabeled grid of squares and circles in the sidebar.

REJECTS: 2

STILL MISSING: Inspectable evidence behind each answer - the actual text of "this person's record" and the cited events (along with the assumptions and AI model used) so a researcher can verify the reason why instead of trusting two event titles.

## Limits

Twelve simulated people on eight drawings, one reader a persona. The readers saw drawings, so a state the pictures did not draw (the opened record, a first screen with the notice) could only be reported as missing. Half the people answered no; that is a question for a real session and for the next drawings, not a count of users.
