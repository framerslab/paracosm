# Reactions: twelve simulated people on today's Chat screen

Round: Chat (`/sim?tab=chat`), 2026-12-06. **Every line in this file is SIMULATED**: a model's guess at how a temperament meets a screen, written to order the round's questions. None of it is what a user said, and none of it outranks a real quote in `personas.md`.

## How it was made

- **Who:** the four personas named for this screen in `personas.md`, three people each, twelve in all. Each person has a circumstance and a HEXACO profile (honestyHumility, emotionality, extraversion, agreeableness, conscientiousness, openness, each 0 to 1).
- **What they saw:** the four captures of the live screen in `../live/` (`chat-1440-light.png`, `chat-1440-dark.png`, `chat-390-light.png`, `chat-390-dark.png`, version 0.9.1263, taken 2026-12-06), opened as pictures. Never the code, the page's HTML or a description. Each person arrives without a run of their own.
- **Engine A, the people as agents:** one cold reader a persona (Gemini `gemini-4-neon-high`, which opens the pictures), 2026-12-06. Each wrote its three people in the first person on one fixed form: the first five seconds, what I try, what stops me (the screen's words quoted), what I wanted, stay or leave, what I tell a colleague.
- **Engine B:** `paracosm: not run (this round asks how people meet one screen, which pictures answer; a first-week journey is a question for a round that changes the run flow)`.
- **No session with a real visitor was run for this round.** Which reactions have real evidence beside them is set out in the last section.

## The run watcher

People:
- **Ines Okoro**, operations planner comparing two staffing plans before a board paper due Friday. HEXACO 0.70, 0.40, 0.45, 0.55, 0.90, 0.50.
- **Dev Marsh**, hobbyist who ran three scenarios last night to see what breaks. HEXACO 0.50, 0.30, 0.65, 0.50, 0.25, 0.90.
- **Petra Lindahl**, analyst who must defend a recommendation to a sceptical director tomorrow. HEXACO 0.65, 0.85, 0.35, 0.60, 0.70, 0.45.

SIMULATED walks, as the reader wrote them:

SIMULATED  -  hypotheses from the persona and HEXACO profiles, not real user quotes.

Ines Okoro
1. FIRST FIVE SECONDS: This is a locked chat screen for questioning agents after a run, and there is nothing actionable I can do on it yet.
2. I TRY: I read both text blocks carefully and scan the desktop header for the Settings tab they mention, finding `RUN`, `WATCH`, `REPORTS`, `STUDIO`, `VISUALIZATION`, `CHAT`, `LIBRARY`, `DOCS`, `FAQ`, `ABOUT`, and `MORE` - no Settings tab, no action button, and a disabled `Send` box.
3. STOPS ME: `"Run a simulation from the Settings tab."` when no Settings tab exists in the bar, `"Select a colonist first"` when the rest of the page says `"agents"`, and `"generate authentic in-character responses"` with no proof of how.
4. I WANTED: A way to open a completed run here, see who is in it and what each person lived through, and stress-test my two staffing plans for objections and edge cases without starting over.
5. LEAVE  -  a screen with broken directions and a dead input that makes me run something first wastes time I do not have before Friday's board paper.
6. TO A COLLEAGUE: Paracosm's chat screen is a dead end that sends you to a "Settings tab" that isn't in the menu and shows no evidence the agents won't just repeat the same consensus.

Dev Marsh
1. FIRST FIVE SECONDS: A chat page for grilling individual agents from a run, except nobody is loaded so it's just an empty wall.
2. I TRY: I skim past the copy and click straight into the bottom input and `Send`, which stay locked on `"Select a colonist first"`, then scan desktop and phone - where `CHAT` isn't even named, just an underlined menu icon - and find no run picker anywhere on the page.
3. STOPS ME: `"No agents available yet."`, `"Chat becomes available after the first turn completes."`, and `"Select a colonist first"` when there is no list to pick from.
4. I WANTED: A switcher to pull up a saved scenario - or a sample run - so I could ask two agents the same question and see whether they actually break apart or just herd into consensus.
5. STAY  -  I'll click `LIBRARY` or `RUN` to see if I can load a scenario, though if it forces me to sit through a fresh turn before seeing one reply, I'm closing the tab.
6. TO A COLLEAGUE: The chat tab drops you into an empty room with a dead input box and no way to load a previous run or test whether two agents even answer differently.

Petra Lindahl
1. FIRST FIVE SECONDS: A gated chat screen promising character replies from a crisis simulation, with nothing visible to verify how answers are produced or what they rest on.
2. I TRY: I read the sidebar and center text word-for-word looking for a sample exchange or source trail I could defend tomorrow, and the screen only repeats the same wait message above a disabled `"Select a colonist first"` box with no link to start or load anything.
3. STOPS ME: `"generate authentic in-character responses"`, `"reacted to the first crisis"`, `"Select a colonist first"`, and `"Run a simulation from the Settings tab."` when no Settings tab appears in the header.
4. I WANTED: Proof that an agent's answer traces back to specific memories and events in a run, plus evidence that agents voice real objections rather than one consensus - before I stake a recommendation on it.
5. LEAVE  -  I cannot risk defending a recommendation to a sceptical director using an unexplained `"colonist"` chat that asks me to run something first and shows zero proof.
6. TO A COLLEAGUE: It promises "authentic in-character responses" from "colonists," points to a Settings tab that isn't there, and gives me nothing verifiable I could put in front of a sceptical director.


**Shared (SIMULATED)**
- All three hit a dead-end empty state with a locked `"Select a colonist first"` / `"Send"` bar and no way to load a saved or sample run without running something first.
- All three stalled on `"Select a colonist first"`, which conflicts with `"Agent Chat"` / `"agents"` and makes the tool feel like a colony game rather than a plan stress-test.
- Two of the three (Ines, Petra) were stopped by `"Run a simulation from the Settings tab."` because no Settings tab exists in the navigation bar.
- Two of the three (Ines, Petra) distrusted the unbacked claim `"generate authentic in-character responses"` with no visible proof of how answers trace back to run events or avoid herding.

**Fix first (SIMULATED)**
Let visitors open a saved or pre-loaded sample run directly inside the Chat screen - listing the agents, what each lived through, and event-traced replies showing two agents answering differently - instead of gating the page behind an empty room that points to a nonexistent `"Settings tab"`.

## The first-time visitor

People:
- **Maya Brandt**, student who followed a forum link on her phone between lectures. HEXACO 0.55, 0.50, 0.70, 0.60, 0.30, 0.85.
- **Colin Reyes**, staff engineer who reads the docs before he presses anything. HEXACO 0.65, 0.35, 0.30, 0.45, 0.90, 0.55.
- **Aiko Tran**, designer wary of pasting a key into a site she has not used. HEXACO 0.75, 0.85, 0.40, 0.65, 0.60, 0.50.

SIMULATED walks, as the reader wrote them:

*SIMULATED: Every line below is a hypothesis based on the persona profiles and the four screenshots, not feedback from real users.*

**Maya Brandt** *(phone, 390 px)*
1. FIRST FIVE SECONDS: I think this is a web demo where I can message AI characters from a colony sim, but the whole middle of my phone screen is blank and nothing looks playable yet.
2. I TRY: I skim past the two stacked paragraphs and tap the bottom chat bar and `Send` button, and nothing happens because the input is disabled with `Select a colonist first` and there is no list to pick from.
3. STOPS ME: `"No agents available yet."`, `"Run a simulation from the Settings tab."` (my phone header only shows `Run`, `Watch`, `Reports`, and a menu icon - no Settings tab), and `"Start a simulation and come back once agents have reacted to the first crisis."`
4. I WANTED: A working demo person I could tap right now, a question to try, and an answer in a few seconds before my next lecture.
5. LEAVE: I only have a few minutes between classes and I am not going to hunt through menus to run a simulation just to test a chat box.
6. TO A COLLEAGUE: "I opened that Paracosm chat demo on my phone and just got an empty page telling me to run a simulation from a Settings tab I couldn't even find."

**Colin Reyes** *(desktop, 1440 px)*
1. FIRST FIVE SECONDS: This is an empty chat shell for talking to simulated colony agents, and right now it lets me do nothing except read two redundant notices.
2. I TRY: I read both the `Agent Chat` sidebar and the center notice, then scan the header for `Settings` to see the setup order, and find only `RUN`, `WATCH`, `REPORTS`, `STUDIO`, `VISUALIZATION`, `CHAT`, `LIBRARY`, `DOCS`, `FAQ`, `ABOUT`, and `MORE` - no `Settings` tab and no link to start.
3. STOPS ME: `"Run a simulation from the Settings tab."` when no Settings tab exists in the nav bar, plus `"No agents available yet."` alongside `"Select a colonist first"` - pick one term, and state what starting a run actually requires.
4. I WANTED: A pre-run demo agent I can query or a clear, accurate next step that states up front whether running a simulation is free or bring-your-own-key.
5. STAY: I will give `DOCS` one click to see if a run is free or needs an API key before I touch `RUN`, though this Chat page itself is a dead end.
6. TO A COLLEAGUE: "Paracosm's Chat screen is an empty placeholder that points you to a Settings tab that isn't even in the navigation bar."

**Aiko Tran** *(desktop, 1440 px)*
1. FIRST FIVE SECONDS: It looks like a tidy chat workspace for talking to simulated characters, but the screen is completely empty and shows no proof of how it actually works.
2. I TRY: I read the center text and check the sidebar and bottom bar for a sample character, preview, or note on whether it is free, and find only a disabled `Select a colonist first` field and a muted `Send` button.
3. STOPS ME: `"Run a simulation from the Settings tab."` makes me worry I am about to be asked for an API key or payment before trying anything, and `"generate authentic in-character responses."` feels like a big claim on a blank page.
4. I WANTED: One pre-loaded character I could try for free right here - with a starter question to click and plain word on what it costs to go on - before I touch any settings.
5. LEAVE: I am not clicking into a missing Settings tab to start a simulation when the page won't show me a working demo or tell me whether it costs money or needs my key.
6. TO A COLLEAGUE: "Paracosm looks clean, but the Chat page is completely empty and asks you to run a simulation first without showing a sample or saying whether it's free."

**Shared (SIMULATED)**
- The page is an empty dead end with no pre-loaded character, sample prompt, or working chat to try on arrival (Maya, Colin, Aiko).
- `"Run a simulation from the Settings tab."` points to a tab that does not exist in the visible navigation on desktop or mobile, with no clickable link to start (Maya, Colin, Aiko).
- The bottom `Select a colonist first` input and `Send` button sit disabled with nothing to pick, and `"agents"` vs. `"colonist"` splits the terminology (Maya, Colin, Aiko).
- Nothing on the screen says whether starting a simulation is free, costs money, or requires an API key (Colin, Aiko).

**Fix first (SIMULATED)**
Load one ready-to-chat sample colonist right on the Chat screen - with clickable starter questions and a one-line note stating whether chatting and running your own simulation are free or need a key - so a first-time visitor can get an answer in seconds instead of hitting an empty page pointing to a nonexistent `"Settings tab"`.

## The agent builder

People:
- **Tomasz Wren**, backend engineer whose agent pipeline failed at step four in production today. HEXACO 0.60, 0.40, 0.35, 0.40, 0.90, 0.60.
- **Rin Castell**, tinkerer who tries every new agent framework the week it ships. HEXACO 0.50, 0.30, 0.60, 0.55, 0.25, 0.95.
- **Noor Haddad**, sole maintainer worried about what each model call costs her. HEXACO 0.70, 0.80, 0.40, 0.55, 0.70, 0.50.

SIMULATED walks, as the reader wrote them:

SIMULATED reactions (hypotheses, not real user quotes) to chat-1440-light.png, chat-1440-dark.png, chat-390-light.png, and chat-390-dark.png:

Tomasz Wren (SIMULATED)
1. **FIRST FIVE SECONDS:** This looks like an empty chat console for talking to simulated agents, except right now I can't inspect or do anything because no run exists.
2. **I TRY:** I read the sidebar and center copy carefully for the exact setup step, then scan the top bar (`RUN`, `WATCH`, `REPORTS`, `STUDIO`, `VISUALIZATION`, `CHAT`, `LIBRARY`, `DOCS`, `FAQ`, `ABOUT`, `MORE`) for the `Settings` tab it tells me to use - it isn't there.
3. **STOPS ME:** `"Run a simulation from the Settings tab."` (there is no Settings tab), `"generate authentic in-character responses"` (sounds like roleplay, not a decision log), and `"Select a colonist first"` (the rest of the page calls them `"agents"`).
4. **I WANTED:** Which agent acted, a timeline or trace of a run, and the exact memory and event context it was given at a turn so I can ask why it made a decision.
5. **LEAVE:** Broken navigation instructions and a roleplay-framed empty box give me zero confidence this can explain why an agent failed at a specific step.
6. **TO A COLLEAGUE:** Paracosm's Chat tab tells you to start a simulation from a Settings tab that doesn't exist and pitches in-character chat instead of a step-by-step agent trace.

Rin Castell (SIMULATED)
1. **FIRST FIVE SECONDS:** A minimal chat screen where I'm supposed to pick an agent from the sidebar and grill it about a run - except the whole thing is blank.
2. **I TRY:** I jump straight to the bottom input (`"Select a colonist first"`) and `Send` button - both dead - glance at `"No agents available yet."`, and look up at `RUN` and the GitHub icon to see if I can spin something up fast.
3. **STOPS ME:** `"No agents available yet."`, `"Run a simulation from the Settings tab."` (on mobile I only see `Run`, `Watch`, `Reports`, and a menu icon - no Settings anywhere), and `"Select a colonist first"` with no sample agent to click.
4. **I WANTED:** A preloaded sample run or replay I could poke at right away to see which agent reacted to a crisis, check its memory trace, and ask why.
5. **STAY:** I'll forgive the rough empty state and click `RUN` for five minutes to see if memory-backed agent chat is interesting, though I'm out if there's no step timeline behind it.
6. **TO A COLLEAGUE:** Neat idea - chatting with agents that keep persistent memory and event history - but the Chat tab is a dead end with no sample run and sends you to a nonexistent Settings tab.

Noor Haddad (SIMULATED)
1. **FIRST FIVE SECONDS:** An empty chat page that expects me to run a full multi-agent simulation first before I can even see what agent chat looks like.
2. **I TRY:** I read both blurbs carefully to see what running a turn or sending a message passes to a model and what it costs, then check the desktop bar and mobile menu for the `"Settings"` tab - there's nothing there and no cost info anywhere.
3. **STOPS ME:** `"Run a simulation from the Settings tab."` (if Settings isn't there, what am I triggering if I click `RUN`?), `"generate authentic in-character responses"` (reads like overclaimed fiction rather than showing the actual prompt context), and `"Select a colonist first"`.
4. **I WANTED:** Clear model and per-call cost visibility, a read-only look at the memory and event history fed to an agent at a given turn, and a timeline tying any answer to that step.
5. **LEAVE:** I won't start an unknown simulation or chat loop blind when the screen hides what each call costs, what context gets sent, and even which tab actually starts a run.
6. **TO A COLLEAGUE:** Skip Paracosm's Chat screen for now - it points to a Settings tab that isn't in the nav and gives no clue what context gets sent or what a run or chat call will cost.

**Shared (SIMULATED)**
- All three hit a dead end at `"Run a simulation from the Settings tab."` because there is no `Settings` tab in either the desktop or mobile navigation and no working button or link to start a run.
- All three wanted a timeline or trace showing the exact memory and event context an agent received at a specific turn so they can verify *why* it acted.
- Tomasz and Noor both distrusted `"generate authentic in-character responses"` as roleplay/overclaiming rather than a grounded decision trail.
- All three were stopped by the blank empty state and disabled `"Select a colonist first"` bar (with no sample run to inspect, and `"colonist"` clashing with `"agents"`).

**Fix first (SIMULATED)**
Replace the broken `"Run a simulation from the Settings tab."` empty state with a preloaded, read-only sample turn (plus a working button to `RUN`) right on the Chat screen - showing one selectable agent alongside its turn timeline, exact memory/event context, and call cost - so Rin can try it immediately, Tomasz sees a step-tied trace instead of roleplay, and Noor can check context and cost before running anything.

## The skeptical researcher

People:
- **Helen Moreau**, senior researcher asked by her director to assess simulated respondents this quarter. HEXACO 0.85, 0.45, 0.40, 0.45, 0.90, 0.50.
- **Jonah Pike**, product manager with no research budget who wants a quick read before a sprint. HEXACO 0.50, 0.35, 0.75, 0.60, 0.30, 0.85.
- **Samira Qureshi**, research lead who fears a slide that says "the AI said" in front of her leadership. HEXACO 0.80, 0.85, 0.35, 0.50, 0.75, 0.40.

SIMULATED walks, as the reader wrote them:

*All reactions below are SIMULATED hypotheses based on the persona profile and the four screenshots (chat-1440-light.png, chat-1440-dark.png, chat-390-light.png, chat-390-dark.png).*

**Helen Moreau** *(SIMULATED)*
1. FIRST FIVE SECONDS: This looks like an empty chat window for simulated agents from a crisis simulation, and I cannot actually do anything on this page yet.
2. I TRY: I read both text blocks and scan the navigation bar for the "Settings tab" it instructs me to use, and there is no Settings tab - only `RUN`, `WATCH`, `REPORTS`, `STUDIO`, `VISUALIZATION`, `CHAT`, `LIBRARY`, `DOCS`, `FAQ`, `ABOUT`, and `MORE` (and `Run`, `Watch`, `Reports`, and a menu icon on phone).
3. STOPS ME: `"Run a simulation from the Settings tab."`, `"generate authentic in-character responses."`, and `"Select a colonist first"` - a broken pointer, overclaimed authenticity, and mixed terminology.
4. I WANTED: A sample answer showing the reason why an agent responded, which memories or assumptions it drew from, whether it admits when it has nothing, and a way to export and verify it.
5. STAY or LEAVE: LEAVE  -  if the onboarding points to a tab that is not there and promises "authentic" roleplay with no visible way to verify anything, it fails my evaluation immediately.
6. TO A COLLEAGUE: It looks like a colony-crisis roleplay tool with broken directions and no visible audit trail, not something we can evaluate as a research sparring partner.

**Jonah Pike** *(SIMULATED)*
1. FIRST FIVE SECONDS: This looks like a chat screen where I could bounce sprint questions off simulated agents, except it is locked until I run a simulation first.
2. I TRY: I skim the middle notice and try the bottom input (`Select a colonist first`) and `Send`, which are both muted and unusable with no button on the screen to start a run.
3. STOPS ME: `"No agents available yet."`, `"Run a simulation from the Settings tab."`, and `"once agents have reacted to the first crisis."` - there is no Settings tab, and I want a quick product read, not a crisis turn.
4. I WANTED: One pre-loaded sample agent I could test right away to see if it gives a sensible reason why before I invest time setting up a simulation.
5. STAY or LEAVE: STAY  -  I will click `RUN` in the top bar for two minutes to see how fast it is, though this dead-end screen almost lost me.
6. TO A COLLEAGUE: Chat is locked behind an empty screen telling you to use a Settings tab that does not exist, so I am clicking Run to see if this even works for quick product questions.

**Samira Qureshi** *(SIMULATED)*
1. FIRST FIVE SECONDS: This looks like a dead-end chat interface for simulated characters, with nothing inspectable on screen and no sign of how to defend its outputs.
2. I TRY: I read the `Agent Chat` panel and center text closely, then look across the screen and bottom bar for a methodology note, source citation preview, or export control - none appear.
3. STOPS ME: `"generate authentic in-character responses."`, `"Run a simulation from the Settings tab."`, and `"Select a colonist first"` - calling simulated replies "authentic" invites the exact false sense of real-user evidence I dread.
4. I WANTED: A plain statement that these are simulated assumptions rather than real users, proof that answers cite what they drew from and flag uncertainty instead of hallucinating, and an exportable log I can check.
5. STAY or LEAVE: LEAVE  -  I will not risk putting "authentic in-character" AI quotes in front of leadership when the page cannot even name the right tab or show how an answer can be verified.
6. TO A COLLEAGUE: Pass on this for now - it promises "authentic in-character responses" with no verification or export in sight, which is a fast way to get burned in a leadership review.

**Shared (SIMULATED)**
- All three hit a dead end at `"Run a simulation from the Settings tab."` because there is no `Settings` tab in the navigation bar and no button on the screen to start a run.
- All three wanted to see a sample response on this empty screen - specifically the reason why an agent answered and what it drew from - before spending time running a simulation.
- Helen and Samira both distrusted `"generate authentic in-character responses."` as overclaiming that risks a false sense of real-user evidence without verification or export.
- Helen and Samira both flagged the terminology and framing mismatch (`"agents"`, `"Select a colonist first"`, and `"reacted to the first crisis"`).

**Fix first (SIMULATED)**
- Replace the empty-state dead end (`"No agents available yet."` and the nonexistent `"Settings tab"` instruction) with an inspectable, clearly labeled simulated sample exchange that shows the exact memory and event history behind an answer's reason why (dropping `"authentic"`), paired with a direct link to `RUN`.

## What two or more personas share (SIMULATED, these lead)

Counted by hand from the walks above. A count is of simulated people, never of users.

| Reaction | Who | Count |
|---|---|---|
| Stopped by "Run a simulation from the Settings tab.": no Settings tab is in the header on a desktop or a phone, and nothing on the screen starts a run | everyone but Dev Marsh, across all four personas | 11 of 12 |
| Nobody to talk to on arrival: wanted a sample person, a sample run or a saved run opened here, before running anything | Ines, Dev (run watcher); Maya, Colin, Aiko (first-time visitor); Rin, Tomasz (builder); Helen, Jonah, Samira (researcher) | 10 of 12 |
| Wanted to see what an answer rests on: the events, the memory, the reason, before trusting one | Ines, Petra (run watcher); Tomasz, Rin, Noor (builder); Helen, Jonah, Samira (researcher) | 8 of 12 |
| Distrusted "generate authentic in-character responses" as a claim with no proof beside it | Ines, Petra (run watcher); Aiko (first-time visitor); Tomasz, Noor (builder); Helen, Samira (researcher) | 7 of 12 |
| Tripped on two names for the same thing: "agents" in the text and "Select a colonist first" in the field | people of all four personas | 9 of 12 |
| Pressed the message field or Send first and found both inactive, with no list to pick from | Dev (run watcher); Maya, Aiko (first-time visitor); Rin (builder); Jonah (researcher) | 5 of 12 |
| Could not tell whether talking, or starting a run, is free or needs a key | Colin, Aiko (first-time visitor); Noor (builder) | 3 of 12 |

Stay or leave: 8 of 12 leave on this screen. The 4 who stay (Dev, Colin, Rin, Jonah) all go to another tab to look for a run; none of them stays for anything Chat shows.

One persona only: asking two people the same question to see whether they differ (run watcher: Dev, Petra); a step-by-step timeline of what a person was given at a turn, with what the call used (builder: all three); an export to check outside the page (researcher: Helen, Samira).

## The three moments most people left (SIMULATED)

1. Reading "Run a simulation from the Settings tab." and then finding no Settings tab in the header.
2. Pressing the message field and Send and finding both inactive behind "Select a colonist first", with no list on the screen.
3. Reading "generate authentic in-character responses" on a page that shows no answer and nothing an answer rests on.

## What nobody reacted to that the round expected

- Nobody asked for a person's personality scores. The earlier drawing of this screen put six trait bars beside the conversation; none of the twelve named them as something they came for. They asked for events, memory and the reason.
- Nobody asked to talk with a leader. Every want named a person of the run, a sample person, or "an agent".
- Nobody asked for portraits, voices or a tone setting.
- Only one person (Dev) noticed that the phone header does not name Chat: it sits behind the menu key.

## Against the evidence

Each shared reaction beside the real quotes in `personas.md`, or the words "no real evidence found".

| SIMULATED reaction | Real evidence |
|---|---|
| Nobody to talk to on arrival; a sample wanted first | Supports: "It seems like Google, of all companies, can afford to let prospective developers at least try the thing they want you to pay for." (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868985); "Is there a web version? Please, someone, release one, there is only the demo" (r/AI_NPC, 2026-02-03, https://www.reddit.com/r/AI_NPC/comments/15ufpb8/the_famed_stanford_smallville_is_officially/o3c6sky/) |
| What an answer rests on | Supports: "the "can't give you a reason why" part is really the dealbreaker imo" (r/UXResearch, 2026-10-14, https://www.reddit.com/r/UXResearch/comments/1x5nvp5/synthetic_users_genuinely_useful_or_a_shortcut/pgp0bhy/); "Traces from LangSmith or Langfuse show what happened, but they don't always explain *why* the agent chose a particular tool or why it looped." (r/LocalLLaMA, 2025-11-02, https://www.reddit.com/r/LocalLLaMA/comments/1ohjeyd/for_those_building_ai_agents_whats_your_biggest/nmmd5r3/). A caution from the same evidence: "Most people dont actually click through, so the citations end up being more of a trust signal than an accuracy signal." (r/aeo, 2026-10-06, of AI search answers, https://www.reddit.com/r/aeo/comments/1wyx3tb/do_you_trust_ai_answers_more_when_they_include/pe6yny5/) |
| "authentic in-character responses" distrusted | Supports: "it's important to me that the output does not give a false sense of having spoken with real users." (r/UXResearch, 2026-08-12, https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/); "This repo is heavy on concept and light on proof." (r/BestGitHubRepos, 2026-10-10, https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf1gb8y/) |
| Two people asked the same question should differ | Supports: "Give them thousands of personas and you mostly get one opinion in a thousand costumes." (r/BestGitHubRepos, 2026-10-11, https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf7rf07/); "LLM agents tend to "herd" together too much, and come to consensus much faster than humans ever do." (r/AWLIAS, 2026-04-08, https://www.reddit.com/r/AWLIAS/comments/1sf2gfa/a_20yr_old_student_built_an_ai_that_simulates/of0voj3/) |
| Free, or a key? | Supports: "Why do I need to supply an API key to try their demo? Seems absurd" (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40868312). The other side: "I appreciate the simplicity of a system that allows you to provide your own API key." (Hacker News, 2024-07-03, https://news.ycombinator.com/item?id=40869680) |
| The Settings pointer that leads nowhere | no real evidence found in the forums; the pointer is a measured fact of the live screen (`../live/chat-1440-light.png`), not an opinion |
| "agents" against "colonist" | no real evidence found |
| An export to check outside the page | no real evidence found in `personas.md` (the want is ASSUMED there); one product read ships it (`competitors.md`, EchoColony) |

## Limits

Twelve simulated people on engine A, one reader a persona, on four captures of one state of the screen (no run). A reader of this kind agrees with its brief more than a person would: the personas' own lists were in its prompt, so "what I wanted" repeats them and proves nothing by itself. What the walks add is which words on the live screen stop a reader, and in what order. No real session was run. Where Paracosm's own visitors say otherwise, their words outrank this file and the forums.
