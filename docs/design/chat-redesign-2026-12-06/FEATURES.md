# FEATURES: Chat, talking with the people of a run (round of 2026-12-06)

Route: /sim?tab=chat
Repository: framerslab/paracosm
Decided by: the product designer of this round, 2026-12-06, from the code at master 0e98512, the live captures in `live/` and the research in `research/`
Owner's words: none in this file; the spec this list answers is issue #449's change of 6 December 2026
Pays for: Paracosm sells no plan. The hosted demo answers a set number of chat messages an hour from one address on the host's key (30 at master, a figure the page reads from the server and never types into a sentence), and a visitor who brings their own OpenAI or Anthropic key in Settings has no hourly limit. The person who pays is the one who brings a key to run their own scenario and then needs to know why it went the way it did. This list is built so that job is done end to end on this screen without leaving the product: they see who is in the run, pick a person, ask in their own words or press a question built from that person's turns, read an answer in that person's voice, open the events the answer drew on, check them on Watch, ask the same person under the other leader, and take the conversation away as a file. Every control a strong tool of the category has for the job is a feature here or stands under Not taken with its reason, no state is a dead end, and the first conversation is free on the example run with the key beside it in Settings, never in front of it.
Short today: 2, 1, 3, 7, 5, 6, 10, 11, 4, 9, 8
Personas: run watcher (MiroFish self-hosted, or one large model asked directly), first-time visitor (demos linked from forums and READMEs), agent builder (trace viewers and their own logs), skeptical researcher (interviews with real people) | research/personas.md
Reactions: 12 people on the pictures of today's screen, engine A, 2026-12-06 | research/reactions.md
Competitors read: top MiroFish, Synthetic Users, Artificial Societies, AgentSociety, EchoColony; weak the Generative Agents code, OASIS interviews, Character.AI, AI Dungeon | research/competitors.md
Counts: colonies a run: minimum 2, typical 2, maximum 300 (MIN_SIMULATION_ACTORS and MAX_SIMULATION_ACTORS, src/cli/sim-config.ts lines 879 and 882; 2 on the host's key, DEMO_EXECUTION.maxActors, line 441); people a colony: minimum 1, typical 30 at the start and 53 to 55 listed after the example run's 6 turns (37 and 43 of them alive), maximum 2,000 (MAX_SIMULATION_POPULATION, line 899); departments a colony: 6 in the example run's stored record (/landing-replay.json: medical, engineering, agriculture, psychology, science, administration), 3 active a turn on the host's key (the demo cut noted at src/cli/sim-config.ts line 385), and as many as the scenario names; turns a person can have lived: minimum 1, typical 6 on the host's key (resolveDemoMaxTurns, line 400), maximum 100 (MAX_SIMULATION_TURNS, line 890); a conversation: at most 32 turns and 32,768 bytes of history, 4,096 bytes a message (src/server/server-app.ts lines 3956 to 3958); free messages: 30 an hour an address, 500 an hour across the demo, 4 answers at once (lines 1094, 1100 and 1165)

This list states the screen as it is to be built. Each feature's "Exists on master" line says what stands there today, and "Short today" is the build order.

The example run every picture and test uses is the stored run the home page plays (`/landing-replay.json`, session 694fff92): Mars Genesis, seed 950, 6 turns from 2035 to 2075, Aria Chen (The Visionary) and Dietrich Voss (The Engineer). Both colonies start from the same 30 people. At turn 6 Aria Chen's colony lists 53 people, 37 alive and 16 died, in Medical 7, Engineering 10, Agriculture 17, Psychology 2, Science 16 and Administration 1; Dietrich Voss's lists 55, 43 alive and 12 died. People joined at turn 1 (30), turn 2 (9), turn 3 (4), turn 5 (4) and turn 6 (6 and 8). Erik Lindqvist, Engineering, joined at turn 1 and is alive in both colonies. Carlos Fernandez joined at turn 1 and died at turn 5 in both. Amara Osei died at turn 6 under Aria Chen and is alive under Dietrich Voss. Two people of Aria Chen's colony are both named Sol Tanaka, one born at turn 2 in Agriculture and one born at turn 5 in Science; Dietrich Voss's colony has two people named Iris Osei. Orion Yamamoto was born at turn 6. The turns of Aria Chen's colony: 1, Landfall; 2, Perchlorate in the Water Loop: Quiet Poison, Slow Fallout; 3, Perchlorate Fallout: The Water Loop's Hidden Dose; 4, Dust-Sealed Habitat, Thin Air Risk: Perchlorate Aftertaste Turns Political; 5, Perchlorate Recall Knob: The Bone-Density Debt Catch-Up; 6, Legacy Assessment. The repository pins a cut of that session for the home page (`src/dashboard/src/landing/pinned-run.json`, 95 of its 226 events), which names departments and no roles and holds no person's words, so the roles in this list's example words (Engineer, Physician) stand in for the role the run's own roster prints. The session's full record, as the hosted demo served it on 2026-12-07 (`GET /sessions/:id/replay`, 4.96 MB, of which two result events are 3.85 MB), holds the rest: each person's role and age in every snapshot (Erik Lindqvist is "Senior Structural Engineer", Dr. Yuki Tanaka "Senior Physician, Radiation Medicine") and the words of 8 people a turn in each colony. Across the 6 turns 24 of Aria Chen's 53 people and 22 of Dietrich Voss's 55 have words of their own at some turn. Erik Lindqvist has his at turns 5 and 6 under Aria Chen and none under Dietrich Voss; Carlos Fernandez has none under Aria Chen and has his at turns 2, 3 and 4 under Dietrich Voss. Everyone else answers from the colony's record of the turns they lived, their department's reports and their own line in the roster, which is why an opened turn says either "Erik's words that turn" or "From the colony's record of this turn" (features 4 and 7).

## Readability
- ink: light #1a1208 on #f0e6d2 14.95:1 (--text-1 on --bg-deep), on the people column #1a1208 on #f3eada 15.51:1 (--text-1 on --bg-panel), on a boxed question #1a1208 on #f8f0e0 16.34:1 (--text-1 on --bg-card) and in a field #1a1208 on #ffffff 18.52:1 (--text-1 on --bg-input); dark #f5f0e4 on #0a0806 17.58:1 (--text-1 on --bg-deep), on the people column #f5f0e4 on #14110e 16.54:1 (--text-1 on --bg-panel), on a boxed question #f5f0e4 on #1c1915 15.40:1 (--text-1 on --bg-card) and in a field #f5f0e4 on #0e0c0a 17.17:1 (--text-1 on --bg-input)
- quiet tone: light #4a3e2c on #f0e6d2 8.41:1 (--text-3 on --bg-deep), on the people column #4a3e2c on #f3eada 8.72:1 and in a field #4a3e2c on #ffffff 10.41:1; dark #d8ccb0 on #0a0806 12.55:1 (--text-2 on --bg-deep), on the people column #d8ccb0 on #14110e 11.81:1 and in a field #d8ccb0 on #0e0c0a 12.26:1
- glyphs and edges: light key, field, row and column edge #6a5c44 on #f0e6d2 5.25:1 (--edge-control on --bg-deep), the same edge on the people column #6a5c44 on #f3eada 5.45:1, focus ring #6b4700 on #f0e6d2 6.71:1 (--amber on --bg-deep), primary key edge #8e2c0c on #f0e6d2 6.74:1 (--rust on --bg-deep), primary key label #faf6ee on #8e2c0c 7.74:1 (--text-contrast on --rust), the second colony's cells inside the grid #186060 on #f0e6d2 5.89:1 (--teal on --bg-deep); dark key, field, row and column edge #a89878 on #0a0806 7.07:1 (--edge-control on --bg-deep), the same edge on the people column #a89878 on #14110e 6.65:1, focus ring #e8b44a on #0a0806 10.53:1 (--amber on --bg-deep), primary key edge #e06530 on #0a0806 5.78:1 (--rust on --bg-deep), primary key label #0a0806 on #e06530 5.78:1 (--text-contrast on --rust), the second colony's cells inside the grid #4ca8a8 on #0a0806 7.12:1 (--teal on --bg-deep)
- accent: light #6b4700 on #f0e6d2 6.71:1 (--amber on --bg-deep) and on the people column #6b4700 on #f3eada 6.96:1; dark #e8b44a on #0a0806 10.53:1 (--amber on --bg-deep) and on the people column #e8b44a on #14110e 9.91:1; uses: the chosen colony tab's 3 px underline, the 4 px rule down the chosen person's row, the focus ring, the lit mark of a turn an answer drew on, the first colony's tiles as the grid draws them, the wordmark's second half; never running text
- problem colour: none: a problem is written in the ink beside a warning glyph drawn in the accent, so it never rests on colour
- body size: 18 px (--font-read-body)
- other words: 15 px (--font-read)
- smallest: 15 px (--font-read)
- line height: body 1.55, other words 1.4
- line length: body 45 to 72 characters on tablet, desktop and wide (a phone column 288 to 358 px wide holds 30 to 40 characters of 18 px text, the width's own limit)
- faces: Inter, JetBrains Mono (code and the frame's short marks: the turn and year tag of an event such as T2 · 2043, the wordmark and the frame's tab names)
- weights: 400, 600
- capitals: "PARACOSM", "RUN", "WATCH", "REPORTS", "STUDIO", "VISUALIZATION", "CHAT", "LIBRARY", "DOCS", "FAQ", "ABOUT", "MORE", "REPLAYING", "EXIT REPLAY"
- first screen: controls 18, text styles 6, rules and boxes 14, colours 10; replaced screen: controls 32, text styles 21, rules and boxes 33, colours 20
- primary action: Send, the one filled key, once a person is chosen; before that the first of the three starting questions, drawn as a row and never filled
- views: none: the people column is how a person is chosen and is no layer on the conversation; the conversation carries two layers beyond its messages, the person's turns and an answer's events, and both live on one turn spine beside the messages from 1,100 px, behind a disclosure below it
- pictures shown: the colony drawn as its living grid at the head of the people column, one ring a living person on the colony's tiles, from the run's own latest snapshot; the run's turns, and then the chosen person's turns, as a drawn turn spine with one mark a turn, and hairlines from the answer in view to the turns it drew on; drawn states: empty the turn spine of the run with its six marks and three people to start with, each beside their ring, and for a find with no match the grid with no ring lit over one outlined row, loading rows and turn marks drawn as outlines at their final size and an outlined answer that fills as the words arrive, error the warning glyph beside every sentence that says what failed

Named exceptions, the only three. First, the label on the one filled key, light #faf6ee on #8e2c0c 7.74:1 and dark #0a0806 on #e06530 5.78:1: the product's tokens fix the key's fill and its label pair for every screen (--rust and --text-contrast in src/dashboard/src/theme/tokens.css), so the label is held at that measured figure, never under 4.5:1; a higher figure is reached by tuning --rust once in the tokens for every screen, never on this screen alone. Second, COSM, the wordmark's second half in the accent, a logotype outside the word figure. Third, JetBrains Mono beyond code: the frame's short capital marks and an event's turn and year tag, each at 15 px or more in the ink or the quiet tone; no sentence, heading, label or key of this screen is set in it.

Both looks are reached by the frame's look switch at the right of the header on every /sim tab; this screen adds no switch of its own, keeps the chosen person and conversation when the look changes, and every QA step names its look. The dark look's grounds are the product's warm near-black tones, never flat grey.

Fields and figures: every field's placeholder ends with an ellipsis after the words each feature quotes ("Find a person…", "Find a colony…", "Ask Erik…"), and the field's accessible name carries the same words; counts that stand in a column (the tabs' counts, a group's count, "2 messages") are set in tabular numerals; times are written by Intl.DateTimeFormat in the visitor's own zone; people's names, the product's name and an event's title carry translate="no"; headings are set with text-wrap: balance.

The first screen counted, at 1,440 by 900 px, the frame left out on both sides (the frame is decided elsewhere and the same on every /sim tab). A list or a grid whose items are reached by arrow keys is one control, as it is one tab stop; a working feature counts as one control and one box. Like is compared with like: the working screen, a person chosen with one answer shown. Controls 18: the two colony tabs, Find, the grid, the list and Start a run in the people column; Copy, Download and Clear in the conversation's head; Drew on 2 events, Copy answer and Ask the same… under the answer; the two questions left; the field and Send; the turn spine (one tab stop) and About Erik. Text styles 6: the heading and the person's name (Inter 24 px 600), running text (Inter 18 px 400), names (Inter 18 px 600), the quiet line (Inter 15 px 400), key words (Inter 15 px 600) and the turn tag (JetBrains Mono 15 px 400). Rules and boxes 14: the people column's edge, the chosen tab's underline, Find's box, the grid's area with no frame round it, the chosen row's rule, the head's rule, the question's box, the hairlines from the answer to its turns, two question keys, the field's box, Send, the spine's line of marks and the rule between it and the messages. Colours 10: the ink, the quiet tone, the edge, the accent, the filled key and its label, and the four grounds. The replaced screen is today's Chat with a person chosen at a pair after six turns, counted from ChatPanel.tsx and ChatPanel.module.scss at 0e98512: 32 controls (two selects, a button a person who has reacted, the field and Send), 21 type styles declared, 33 or more rules and boxes and 20 colour values. A first visit with nobody chosen holds fewer of each: 10 controls (the two tabs, Find, the grid, the list, Start a run, the three starting questions and the run's turn spine), 6 text styles, 9 rules and boxes and 8 colours, against today's first screen of two inactive controls and no person.

Every string was set at its real size in its narrowest container by arithmetic before the screens were drawn (Inter at about 0.52 of its size a character at weight 400 and 0.55 at 600). The people column leaves 268 px at its narrowest (a 300 px tablet column) and 288 px on a 320 px phone. Two tabs that read "Aria Chen's colony 53" and "Dietrich Voss's colony 55" need about 430 px and fit nowhere, so each tab is two lines, the leader's name over the count ("Aria Chen" over "53 people", "Dietrich Voss" over "55 people"), about 130 px a tab, and both stand in one row at every width. A row's second line holds the role and the turn joined ("Engineer · Joined turn 1", 187 px); the turn a person died takes a third line of its own, because "Engineer · Joined turn 1, died turn 5" needs 273 px. A starting question's line holds 43 characters of Inter 15 px 600 in 358 px, so "What happened to you at turn 2?" (31) fits one line and its event wraps under it. The head's three keys need 228 px beside the name and fold into More where the conversation is under 560 px wide. The field holds "Ask Erik…" beside a 72 px Send at 320 px.

## Cuts
What today's screen holds at master 0e98512 and what this round does with each. The swap test (would it fit a competitor's page unchanged) and "does the screen above already prove it" decide.

| Block or control | Decision | Reason |
|---|---|---|
| The heading "Agent Chat" or "{N} Agents" and its 34-word lead on "persistent memory, personality, and relationships" (ChatPanel.tsx lines 437 to 445) | rebuilt | "Talk with the people of this run" and the run's own line; the lead fits any character app unchanged |
| "No agents available yet." and "Run a simulation from the Settings tab." (lines 615 to 620) | cut | runs start on Run, and with the example run there is always someone to talk with (feature 2) |
| "generate authentic in-character responses" (line 620) | cut | a claim with nothing beside it; the screen shows an answer and the events it drew on instead (features 5 and 7) |
| The inactive field "Select a colonist first" and the inactive Send (lines 666 to 668) | cut | no control is drawn on arrival that cannot act; the field and Send arrive with the chosen person (feature 3) |
| The Lead actor select, whose "All leaders (N)" counts people (lines 466 to 471) | rebuilt | two colony tabs at a pair and a colony picker from 3, each with the leader's name and the count of people (feature 1) |
| The Department select (lines 504 to 506) | merged | departments are the list's groups, each with its count; Find narrows by department (feature 1) |
| A button a person who has reacted, with the mood in coloured capitals | rebuilt | a row a person of the colony, with role, the turn they joined and whether they died, in words (feature 1) |
| The greeting message with three questions in one paragraph, naming "the commander" in every scenario (lines 352 to 362) | rebuilt | three questions built from the person's own turns, each a key (feature 6) |
| "Replies are written by an AI model." (line 538) | rebuilt | one notice at the start that also says these are simulated people (feature 5) |
| The memory bar, the six-letter HEXACO strip with block-character bars and the health figures above the messages (lines 542 to 598) | moved | under About, folded, at the foot of the person's turns (feature 4) |
| The person's events, three memories and relationship chips inside the message log (lines 63 to 147) | moved | the person's turn spine beside the messages, and who they trust under About (feature 4) |
| "typing" with three dots (lines 644 to 652) | rebuilt | the answer's own words arriving, or "Erik is answering…" under reduced motion (feature 3) |
| The server's raw text as an answer ("Chat failed: {error}", "No response", the rate limit's sentence; lines 429 and 432) | rebuilt | each failure in the screen's words with its way forward (features 3 and 10) |
| "Start your own run to chat with its characters." on a saved run (App.tsx line 1724) | cut | a saved run's people answer (feature 2) |

## 1. The people of the run
- Exists on master: partial (src/dashboard/src/components/chat/ChatPanel.tsx lines 185 to 330 build the list from agent_reactions events, keyed by name, so two people who share a name are one entry and a person who has not reacted is absent; lines 437 to 530 draw a heading, a Lead actor select, a Department select and a button a person; no groups, no turn joined, no word on who died, no find, no grid, and nobody listed without a run)
- Does: The left column lists everyone in the run on screen. At a pair two tabs name the leaders, each with its colony's count of people; from 3 colonies a picker with its own search holds every colony, 2 to 300. Under Find the colony is drawn once as its living grid, one ring a living person, and under the grid the people stand in their departments, each row with the name, the role, the turn the person joined or was born and, for the dead, the turn they died. A press on a row, or on a ring from 600 px up, chooses the person and opens the conversation (feature 3). People are told apart by their id, never by their name.
- Wanted by:
  - run watcher: "What's this for? Concrete applied real world use cases with multiple examples where it is successfully reliably used according to its intended role." https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf1b9lu/
  - agent builder: "Half the battle is just figuring out which agent messed up first." https://www.reddit.com/r/AI_Agents/comments/1olkp6f/whats_actually_worked_for_you_debugging/nn6x6wz/
  - SIMULATED: run watcher Ines Okoro ("A way to open a completed run here, see who is in it and what each person lived through"), first-time visitor Maya Brandt ("there is no list to pick from"), research/reactions.md
- Controls:
  - the colony tabs (a pair): two tabs in one row, each two lines, "Aria Chen" over "53 people" and "Dietrich Voss" over "55 people"; choosing the other tab keeps the same person chosen where they live in that colony too (feature 8); states rest, hover, focus, chosen (the 3 px accent underline), inactive with its reason in words while that colony has nobody ("Nobody until turn 1 ends").
  - the colony picker (3 to 300 colonies): a key showing the chosen colony ("Aria Chen's colony, 1 of 24") that opens a popover the width of the column with a search field and a list that scrolls up and down only, each row the place figure, the leader, the archetype and the count of people; states rest, hover, focus, open, searching, no match ("No colony matches" with Clear the search); it closes by Escape, a press outside and its close key.
  - Find: a field with the placeholder "Find a person…" over name, role and department (the / key focuses it); states empty, typing, matches ("3 people match"), no match.
  - Clear the search: a key in the no-match line of Find and of the picker; states rest, hover, focus, pressed.
  - the grid: the chosen colony at the latest turn, with one line under it that says what it shows ("Turn 6: 37 alive. A tile is a department, a ring a person."); from 200 living people it draws the departments' tiles and the rings of the chosen person and of Find's matches alone, and the line reads "Rings show who you chose or found."; from 600 px one tab stop, where arrow keys move from ring to ring and Enter chooses; under 600 px a picture alone that takes no press, the rows doing the choosing; states rest, a ring hovered or focused (the person's name beside it), a ring chosen (drawn in the ink at twice the size inside a halo of the ground's colour, with the name beside it, so it is never told by colour alone).
  - the list: one tab stop; arrow keys move between rows, Home and End jump, Enter chooses; a row's states rest, hover, focus, pressed, chosen (the 4 px accent rule down its left edge), asked ("2 messages" at its right), died (a third line, "Died turn 5", with a hollow ring glyph at its left, the name in the ink like every other).
  - a department's row: the department's name and count as a disclosure over its people, open up to 200 people a colony and folded above that; states closed, open, hover, focus.
  - Living and Died: a two-key switch above the list from 200 people a colony, each with its count; states rest, hover, focus, chosen.
  - Try again: under the load failure; states rest, hover, focus, pressed.
- States:
  - empty: a find with no match: the grid with no ring lit, one outlined row and "Nobody matches "zzz". Try a name, a role or a department." with Clear the search; a colony with nobody (a live run before turn 1 ends): feature 2's line and the way to the example run; a colony of one person: one ring on the grid and one row.
  - loading: the rows drawn as outlines at their final height, the grid's tiles without rings, while the run's people arrive.
  - error: "This run's people could not be loaded." beside the warning glyph, with Try again; the list keeps whoever had arrived.
  - offline: the list keeps whoever has arrived, with "You are offline. The list shows what has arrived." under Find.
  - at a limit: 300 colonies: the picker draws the 40 rows in view; 2,000 people a colony: the departments fold to one row each with its count, Living and Died switch the list, the list draws 40 rows at a time inside its own scroller, and the grid draws the tiles and the rings of the chosen person and of Find's matches alone; the hour's free messages spent: the list and every kept conversation stay readable (feature 10).
  - signed out: the same for every visitor; Paracosm has no accounts.
- Integration: the run's people through the run's own systems_snapshot and agent_reactions events as useGameState holds them (src/dashboard/src/hooks/useGameState.ts), the same roster the server builds for chat with extractColonistRoster (src/runtime/agents/chat-agents.ts line 669), whose people are agent() sessions of @framers/agentos at ^0.21.6 (0.23.2 is current on npm, read 2026-12-06): the list shows agentId, name, department, role, alive and the first turn a snapshot holds the person; the grid through the product's own LivingSwarmGrid component (src/dashboard/src/components/viz/grid/LivingSwarmGrid.tsx), drawn small, never a picture of it
- Words: "Talk with the people of this run" / "Mars Genesis. 6 turns, 2035 to 2075." / "Mars Genesis, the example run. 6 turns, 2035 to 2075." / "Turn 6: 37 alive. A tile is a department, a ring a person." / "Rings show who you chose or found." / "Living 1,640" / "Died 360" / "Aria Chen" / "53 people" / "Dietrich Voss" / "55 people" / "Aria Chen's colony, 1 of 24" / "Find a colony…" / "No colony matches" / "Find a person…" / "3 people match" / "Nobody matches "zzz". Try a name, a role or a department." / "Clear the search" / "Engineering" / "10" / "Engineer · Joined turn 1" / "Born turn 2" / "Died turn 5" / "2 messages" / "Nobody until turn 1 ends" / "This run's people could not be loaded." / "Try again" / "You are offline. The list shows what has arrived."
- Layouts:
  - phone: under 600 px the people are the first screen and the page's one scroller: the heading, the run's line, the colony tabs, Find, the grid 72 px tall as a picture, feature 2's three people to start with while nobody is chosen, then the list by department; a press on a row opens the conversation as the whole screen with People at its top left.
  - tablet: from 600 px a 300 px column at the left that scrolls inside itself, the grid pressable, the conversation beside it.
  - desktop: from 1,100 px a 320 px column, the grid 96 px tall; the column starts at the top of the space the frame leaves and the page itself does not scroll.
  - wide: from 1,440 px a 340 px column beside a conversation 1,100 px wide, in which the turn spine takes 300 px and the messages up to 760 px.
- Accessibility:
  - contrast: light names #1a1208 on #f3eada 15.51:1, role, turn and counts #4a3e2c on #f3eada 8.72:1, the find field's words #1a1208 on #ffffff 18.52:1, its placeholder #4a3e2c on #ffffff 10.41:1, field edge #6a5c44 on #ffffff 6.51:1, row edge #6a5c44 on #f3eada 5.45:1, the chosen row's glyph rule #6b4700 on #f3eada 6.96:1, focus ring #6b4700 on #f3eada 6.96:1, the died ring glyph #6a5c44 on #f3eada 5.45:1, the chosen ring glyph #1a1208 on #f3eada 15.51:1; dark names #f5f0e4 on #14110e 16.54:1, role, turn and counts #d8ccb0 on #14110e 11.81:1, the field's words #f5f0e4 on #0e0c0a 17.17:1, its placeholder #d8ccb0 on #0e0c0a 12.26:1, field edge #a89878 on #0e0c0a 6.91:1, row edge #a89878 on #14110e 6.65:1, the chosen row's glyph rule #e8b44a on #14110e 9.91:1, focus ring #e8b44a on #14110e 9.91:1, the died ring glyph #a89878 on #14110e 6.65:1, the chosen ring glyph #f5f0e4 on #14110e 16.54:1
  - focus: the skip link, the colony tabs or picker, Find, the grid (from 600 px), the list, then the conversation; inside the grid and the list arrow keys move and Enter chooses; the 2 px ring in the accent is never under the frame's bar.
  - target size: each row 56 px high at 320 px, and 78 px with its third line; the tabs 56 px high, the picker and Find 44 px; under 600 px the grid takes no press, so no phone target is under 44 px; from 600 px a ring's press area is 24 px or more, every person being also a 56 px row.
  - reflow: at 320 px one column with no sideways scroll; the two colony tabs stay one row at 130 px each; the picker's popover fills the width and scrolls up and down only.
  - text spacing: at 200 per cent text and with the text spacing overrides a row grows and its lines wrap; nothing is cut.
  - motion: none: the list and the grid never move by themselves here; the grid is drawn at rest at the latest turn.
  - names and roles: the list a listbox named "People of Aria Chen's colony", each row an option named in full ("Erik Lindqvist, Engineer, Engineering, joined turn 1", or "Carlos Fernandez, Engineer, Engineering, joined turn 1, died turn 5"); the tabs a tablist whose tabs are named "Aria Chen's colony, 53 people" and "Dietrich Voss's colony, 55 people"; the picker a combobox with its list; from 600 px the grid a listbox named "Aria Chen's colony at turn 6, 37 people alive", and under 600 px hidden from a screen reader; the match count in a polite status region.
  - media: the grid is a picture of the list beside it: every ring is also a row, so nothing is told by the picture alone.
  - errors: the load failure written under Find beside the warning glyph and its cause, with Try again.
- QA:
  1. Open /sim?tab=chat with no run -> "Talk with the people of this run", "Mars Genesis, the example run. 6 turns, 2035 to 2075.", the tabs "Aria Chen" over "53 people" and "Dietrich Voss" over "55 people", the grid with "Turn 6: 37 alive. A tile is a department, a ring a person." under it, and the departments with their counts (Engineering 10, Medical 7), 390 px and 1,440 px, light and dark, any visitor
  2. Press the Dietrich Voss tab -> his colony's grid and people, 55 rows, 1,440 px, light and dark, any visitor
  3. Read Erik Lindqvist's row -> the role and "Joined turn 1"; read the Agriculture Sol Tanaka's row -> "Born turn 2"; read Carlos Fernandez's row in Aria Chen's colony -> the hollow ring and a third line, "Died turn 5", 390 px and 1,440 px, light and dark, any visitor
  4. Find "Sol Tanaka" in Aria Chen's colony -> "2 people match" and two rows, one in Agriculture and one in Science; choose each -> two different conversations and two different agent values in the address, 1,440 px, light and dark, any visitor
  5. Type "engineer" in Find -> the match count and those rows only, the grid lighting the same people, 1,280 px, light and dark, any visitor
  6. Type "zzz" -> the grid with no ring lit, one outlined row and "Nobody matches "zzz". Try a name, a role or a department." with Clear the search; press it -> the whole list, 390 px, light and dark, any visitor
  7. Press a ring on the grid -> that person chosen, their row scrolled into view and marked, their ring drawn in the ink at twice the size with the name beside it, 768 px and 1,440 px, light and dark, any visitor
  8. Tab to the list and press the arrow keys, then Enter -> the focus moves row by row with the ring in view and Enter opens the conversation, 1,440 px, light and dark, any visitor
  9. Load a stub run of 24 colonies -> the picker reads "Aria Chen's colony, 1 of 24"; open it, type "Voss" -> the matching colony; type "zzz" -> "No colony matches" with Clear the search; press Escape, press outside, press its close key -> it closes each way with focus back on the key, 390 px and 1,440 px, light and dark, own key
  10. Load a stub run of 300 colonies and a stub colony of 2,000 people -> the picker opens with its search and draws no more than 40 rows at a time; the departments stand folded, each with its count; Living and Died switch the list; the list draws no more than 40 rows at a time inside its own panel; the grid shows the tiles, the chosen person's ring and "Rings show who you chose or found."; the page does not scroll, 390 px and 1,440 px, light and dark, own key
  11. Load a stub colony of one person -> one ring on the grid and one row; choose it -> the conversation, 390 px and 1,280 px, light and dark, own key
  12. Load at 320, 360, 390, 430, 480 and 768 px -> the two colony tabs on one row, each with its name and count, no sideways scroll, light and dark, any visitor
  13. Measure the column -> each pair at its ratio under contrast, names at 18 px, other words at 15 px, rows 56 px high, the heading's top within 24 px of the frame's content top, 390 px and 1,440 px, light and dark, any visitor
  14. Read with a screen reader -> "People of Aria Chen's colony, list box", each row with name, role, department, the turn joined and the turn died, 1,440 px, light and dark, any visitor
  15. Make the run's people fail to load on a stub -> "This run's people could not be loaded." beside the warning glyph with Try again, 1,440 px, light and dark, any visitor
  16. Throttle the run's events on a stub -> the rows as outlines at their final height and the grid's tiles without rings, 1,280 px, light and dark, any visitor
  17. Go offline after the people arrived -> the list kept and "You are offline. The list shows what has arrived." under Find, 768 px, light and dark, any visitor
  18. At 390 px press the grid -> nothing is chosen; press a row -> that person's conversation, light and dark, any visitor
  19. Press the frame's look switch -> the same screen in the other look, the chosen person and the conversation kept, 390 px and 1,440 px, light and dark, any visitor
  20. Set text to 200 per cent -> rows grow and wrap, nothing cut, 390 px, light and dark, any visitor
- Competitors:
  - EchoColony (top): a person is opened from where they are seen, "This mod adds a new button when selecting a colonist that lets you start a conversation with them", and its page lists the fix "colonists with similar names no longer talk to themselves" https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750
  - Synthetic Users (top): every respondent a named person with a role, "Meet Maya Chen, B2B Procurement Officer" https://www.syntheticusers.com/
  - OASIS interviews (weak): the people are reached in code alone, `ManualAction(action_type=ActionType.INTERVIEW, ...)` https://docs.oasis.camel-ai.org/cookbooks/twitter_interview

## 2. Someone to talk with on every visit
- Exists on master: no (with no run the screen reads "No agents available yet." and "Run a simulation from the Settings tab.", ChatPanel.tsx lines 615 to 620; on a saved run App.tsx line 1724 shows "Start your own run to chat with its characters." in place of Chat; POST /chat answers a visitor's live run alone, liveRuns.watched, src/server/server-app.ts line 3993, and otherwise "Server has no simulation in memory right now. Run a new simulation from the Settings tab, ...", line 4086)
- Does: Chat always has people. With a run on screen, live or saved, its people are listed and answer. With no run, the people of the stored example run are listed, the run the home page plays, with one line that says so and how to talk with the people of a run of the visitor's own. Before a person is chosen the conversation's place offers three people of the run to start with, each with one question from their own turns, so one press leads from arrival to a first answer; beside them stands the run in its turns. While a live run's first turn is running, the example run is one press away.
- Wanted by:
  - first-time visitor: "It seems like Google, of all companies, can afford to let prospective developers at least try the thing they want you to pay for." https://news.ycombinator.com/item?id=40868985
  - first-time visitor: "Is there a web version? Please, someone, release one, there is only the demo" https://www.reddit.com/r/AI_NPC/comments/15ufpb8/the_famed_stanford_smallville_is_officially/o3c6sky/
  - SIMULATED: 10 of 12 people wanted a sample person, a sample run or a saved run opened here before running anything (Dev Marsh: "A switcher to pull up a saved scenario, or a sample run"; Aiko Tran: "One pre-loaded character I could try for free right here"), research/reactions.md
- Controls:
  - Start a run: a link in the example run's line that opens the Run tab; states rest, hover, focus, pressed.
  - a person to start with: three rows in the conversation's place, each the person's name, role and one question from their turns with its event under it, and a chevron at its right; no ring or circle stands beside a row, since one reads as a radio control; a press chooses the person and sends the question; states rest, hover, focus, pressed, inactive with its reason while the hour's free messages are spent or the visitor is offline.
  - Talk with the example run's people meanwhile: a link shown while a live run's turn 1 is running, and where a saved run cannot answer; states rest, hover, focus, pressed.
  - the run's turn spine: one tab stop; arrow keys move from turn to turn and Enter opens that turn on Watch; a turn's states rest, hover, focus, pressed.
  - Try again: beside the sentence when the example run did not load; states rest, hover, focus, pressed.
  - Open the Library: beside the sentence when a saved run is gone; states rest, hover, focus, pressed.
- States:
  - empty: no run: the example run's people, "This is the example run, the one the home page plays. Start a run of your own and its people answer here." and, under "Who do you want to ask?", the notice (feature 5), the free messages' line (feature 10) and the three people to start with; a live run before turn 1 ends: "Turn 1 is running. This run's people answer here when it ends." with Talk with the example run's people meanwhile.
  - loading: "Reading this run's people…" over outlined rows while a saved run's events are read; the three starting rows as outlines.
  - error: the example run did not load: "The example run could not be loaded." beside the warning glyph with Try again and Start a run; a saved run the server has dropped: "This saved run is gone from the server, so its people cannot answer here." beside the warning glyph with Open the Library and Talk with the example run's people meanwhile; a link to a run that was live in another browser: "That run was live in another browser and was not saved. This is the example run." beside the warning glyph, over the example run's people.
  - offline: the people who had arrived stay listed; the three starting rows are inactive with "You are offline." beside them.
  - at a limit: the hour's free messages spent: the people stay listed, the starting rows are inactive and feature 10's sentence says when sending opens again and how to go on with a key.
  - signed out: the same for every visitor; the example run needs no key and no account.
- Integration: the example run through a record of its own that ships with the build and needs no session store: a build task. Today the repository pins a cut of the saved pair run for the home page (src/dashboard/src/landing/pinned-run.json, 95 of the session's 226 events, with no agent_reactions and no specialist_done event and each snapshot cut to seven fields a person), the digest the server serves at /landing-replay.json names people by name and department with no id (ReplayPerson, src/dashboard/src/landing/replayDigest.ts lines 38 to 39), and the session it names is in the session store only where that store still holds it (landingRunHref, src/server/server-app.ts lines 495 to 509). The record keeps, for both leaders, every event of the six kinds the chat route reads (agent_reactions, turn_start, specialist_done, decision_made, outcome and systems_snapshot with each person's id, role and age, src/runtime/agents/chat-agents.ts lines 583 to 676): 796 KB as the session serves them and 141 KB with gzip, exported once from GET /sessions/:id/replay. The dashboard's build writes it beside the digest as a file of its own, fetched only when Chat opens with no run, so the home page's weight does not change; the server loads the same file at start as a read-only run named example that no idle time and no Clear lets go. A person with no reaction of their own gets their name, role, department and age from their line in the latest systems_snapshot, since the route reads a profile from the person's first reaction alone today (src/server/server-app.ts lines 4129 to 4146) and would name such a person by their id. A saved run's events through GET /sessions/:id as the replay reads them; the answers through POST /chat given the run it names (the example, a saved run's id or the visitor's live run), which builds the person from that run's events through the same agent() factory of @framers/agentos at ^0.21.6 (src/runtime/agents/chat-agents.ts line 214): a server task, since the route reads a live run alone today. Each visitor's conversation with a person is that visitor's own on the server (feature 9)
- Words: "This is the example run, the one the home page plays. Start a run of your own and its people answer here." / "Start a run" / "Who do you want to ask?" / "Erik Lindqvist" / "Engineer since turn 1" / "What happened to you at turn 2?" / "Perchlorate in the Water Loop" / "Turn 1 is running. This run's people answer here when it ends." / "Talk with the example run's people meanwhile" / "Reading this run's people…" / "The example run could not be loaded." / "Try again" / "This saved run is gone from the server, so its people cannot answer here." / "Open the Library" / "That run was live in another browser and was not saved. This is the example run." / "You are offline." / "What happened in this run" / "T2 · 2043" / "Open turn 2 on Watch"
- Layouts:
  - phone: the example run's line under the run's line; under the grid, "Who do you want to ask?" with the three people to start with, each a row the width of the screen; then the list by department; the run's turns folded under "What happened in this run".
  - tablet: the list at the left; in the conversation's place the three starting rows and, under them, the run's turns across the same width.
  - desktop: from 1,100 px the run's turn spine stands at the left of the conversation's place, 240 px wide, and the three starting rows at its right.
  - wide: from 1,440 px the people at 340 px; beside them the run's turn spine at 300 px and the three starting rows held to 760 px at its right.
- Accessibility:
  - contrast: light the example run's line #1a1208 on #f3eada 15.51:1, a starting row's name #1a1208 on #f0e6d2 14.95:1, its role and question's event #4a3e2c on #f0e6d2 8.41:1, link underline edge #6a5c44 on #f0e6d2 5.25:1, warning glyph #6b4700 on #f0e6d2 6.71:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark the example run's line #f5f0e4 on #14110e 16.54:1, a starting row's name #f5f0e4 on #0a0806 17.58:1, its role and question's event #d8ccb0 on #0a0806 12.55:1, link underline edge #a89878 on #0a0806 7.07:1, warning glyph #e8b44a on #0a0806 10.53:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: after the list, Start a run, then the three starting rows in order, then the turn spine; a press on a starting row moves focus to the conversation's log.
  - target size: each starting row 64 px high at 320 px; Start a run and the other links 44 px tall.
  - reflow: at 320 px the starting rows stack in one column, the question under the name; no sideways scroll.
  - text spacing: at 200 per cent text the rows grow and wrap; nothing is cut.
  - motion: none: nothing here moves by itself.
  - names and roles: each starting row a button named "Ask Erik Lindqvist, engineer since turn 1: What happened to you at turn 2?"; the example run's line and the before-turn-1 line in a polite status region.
  - media: none: a starting row is words and a chevron; the chevron is hidden from a screen reader.
  - errors: each failure written where the people would stand, beside the warning glyph and its cause, with its way forward.
- QA:
  1. Open /sim?tab=chat in a fresh browser with no run -> the example run's people, "This is the example run, the one the home page plays. Start a run of your own and its people answer here.", "Who do you want to ask?", the notice, "30 free messages an hour. No key needed." and three people each with a question and its event; no control on the screen is inactive and no circle stands beside a row, 390 px and 1,440 px, light and dark, a fresh visitor
  2. Search the page's text -> no "Settings tab", no "No agents available", no "authentic", 390 px and 1,440 px, light and dark, a fresh visitor
  3. Press the first starting row -> that person chosen, the question sent, the answer arriving, the address holding run=example and that person's agent value, 390 px and 1,440 px, light and dark, a fresh visitor
  4. Press Start a run -> the Run tab, 1,440 px, light and dark, a fresh visitor
  5. Open the home page's saved run and then Chat -> "Reading this run's people…" over outlined rows, then that run's people, and a sent question answered from the saved run, 768 px and 1,440 px, light and dark, any visitor
  6. Start a run and open Chat before turn 1 ends -> "Turn 1 is running. This run's people answer here when it ends." with Talk with the example run's people meanwhile; press it -> the example run's people; when turn 1 ends -> the run's own people, 1,440 px, light and dark, a free run left
  7. Make the stub drop a saved run -> "This saved run is gone from the server, so its people cannot answer here." beside the warning glyph with Open the Library; press it -> the Library, 1,280 px, light and dark, any visitor
  8. Open a link that names another browser's live run -> "That run was live in another browser and was not saved. This is the example run." over the example run's people, 1,440 px, light and dark, a fresh visitor
  9. Make the example run fail to load on a stub -> "The example run could not be loaded." with Try again and Start a run, 390 px, light and dark, a fresh visitor
  10. Go offline on the first screen -> the people stay listed, the starting rows inactive with "You are offline.", 390 px, light and dark, a fresh visitor
  11. Spend the hour's free messages on a stub and open the first screen -> the people listed, the starting rows inactive, feature 10's sentence with its time, 390 px and 1,280 px, light and dark, any visitor
  12. Press a turn of "What happened in this run" -> Watch at that turn of the example run, 1,440 px, light and dark, a fresh visitor
  13. Measure the first screen at 1,100 px and 1,440 px -> its first content within 24 px of the frame's content top, the page not scrolling, each column scrolling to its last item, light and dark, a fresh visitor
  14. Start the server on an empty session store and open /sim?tab=chat -> the example run's people and three people to start with; press the first starting row -> an answer arrives, 390 px and 1,440 px, light and dark, a fresh visitor
  15. Choose Carlos Fernandez in Aria Chen's colony of the example run, who has no reaction of his own there, and ask a question -> the head shows his name and the role the roster prints, never an id, and the answer arrives, 1,440 px, light and dark, a fresh visitor
- Competitors:
  - Artificial Societies (top): "Free to try at app.societies.io" https://news.ycombinator.com/item?id=44759558
  - MiroFish (top): the first conversation follows an install and a key, "Edit the .env file and fill in the required API keys" https://github.com/666ghj/MiroFish
  - the Generative Agents code (weak): an OpenAI key and two local servers before a replay, and under its release "Is there a web version? Please, someone, release one, there is only the demo" https://www.reddit.com/r/AI_NPC/comments/15ufpb8/the_famed_stanford_smallville_is_officially/o3c6sky/

## 3. The conversation
- Exists on master: partial (ChatPanel.tsx lines 534 to 680: bubbles with names, "typing" with three dots, the field and Send on one row; the answer arrives whole, never as it is written; a failure is shown as the server's own text, "No response" or "Chat failed: {error}", lines 429 and 432; the header says nothing of what the person lived through; the field is drawn inactive with "Select a colonist first" before a person is chosen)
- Does: Choosing a person opens the conversation beside the list. Its head says who answers: the name, with Copy, Download and Clear at the right of the same row (feature 9); under it the role and department, the colony and the words "Simulated person"; and one line on what they lived through, built by rule from the run's data and never written by a model. Under the head stand the notice (feature 5), the questions (feature 6), then the messages: the visitor's question in a quiet box and the answer under it in the ink at 18 px with no box, the answer being what the screen is for. The answer appears as it is written and can be stopped. The message field and Send share one row at every width. A person who died answers from the turns they lived, and the head says so.
- Wanted by:
  - agent builder: "Every time it messes up, you ask it; *"Why did you do xyz, I wanted you to do zxy. I'm the developer, don't fix your mistake, just tell me WHY you did what you do" https://www.reddit.com/r/AI_Agents/comments/1olkp6f/whats_actually_worked_for_you_debugging/nmobkx6/
  - skeptical researcher: "I'd use synthetic users as a sparring partner, not as evidence." https://www.reddit.com/r/UXDesign/comments/1rgwug3/would_you_bring_synthetic_users_to/o7uodpw/
  - SIMULATED: 5 of 12 people pressed the field or Send first and found both inactive (Rin Castell: "I jump straight to the bottom input and Send, both dead"), research/reactions.md
- Controls:
  - the message field: up to 4,096 bytes, with the placeholder "Ask Erik…"; Enter sends and Shift with Enter starts a new line; states empty (Send inactive, its reason in its name), typing, near its limit ("120 bytes left" from under 200 bytes, counted in UTF-8 bytes as the route counts them, so a character of two to four bytes takes two to four), at its limit ("This message is at its longest. Send it, or cut it."), locked while an answer is being written.
  - Send: the screen's one filled key, in the field's row; states rest, hover, focus, pressed, inactive (an empty field, the hour's free messages spent); while an answer is being written it is Stop.
  - Stop: ends the answer where it is; states rest, hover, focus, pressed.
  - Try again: at the end of a failed answer's own line; states rest, hover, focus, pressed.
  - People (a phone): at the top left of the head's row, back to the list; states rest, focus, pressed.
- States:
  - empty: a person chosen and nothing asked: the head, the notice, the three questions and the field focused; nobody chosen: feature 2's three people to start with, and no field.
  - loading: the answer's words arriving in place under the name; before the first word, and for the whole answer under reduced motion, "Erik is answering…" in an outlined block at the answer's width; the first answer from a person can take a few seconds while the server builds them.
  - error: "Erik could not answer. Your question is kept." beside the warning glyph, with Try again and the question back in the field; a stopped answer: "Stopped. The part that arrived is kept."; a run the server let go: "The server has let this run go, so its people cannot answer. Start a new run, or talk with the example run's people." beside the warning glyph, with Start a run.
  - offline: "You are offline. Your question is kept and sends when you are back."
  - at a limit: a message at 4,096 bytes takes no more; a conversation at 32 earlier messages or at 32,768 bytes of them, whichever comes first, since the route refuses either with 413 (MAX_HISTORY_TURNS and MAX_HISTORY_BYTES, src/server/server-app.ts lines 3956 to 3979; nine questions of 4,096 bytes pass 32,768 at the ninth, and answers fill it sooner): "This conversation is full. Clear it to go on with Erik." with Clear (feature 9); the panel counts both before it sends, so a full conversation is never sent to be refused; the hour's free messages: feature 10.
  - signed out: the same for every visitor.
- Integration: the answer through POST /chat (src/server/server-app.ts lines 3938 to 4234), whose people are agent() sessions with AgentMemory of @framers/agentos at ^0.21.6 (src/runtime/agents/chat-agents.ts), given agentId, the colony's leader, the message and the history: the route answers whole today, so writing the answer as it arrives is a server task (the same route answering as a stream of events) and the dashboard reads it; the head's line through the run's own events in the page, by rule
- Words: "Erik Lindqvist" / "Engineer, Engineering · Aria Chen's colony · Simulated person" / "Joined at turn 1. Lived through all 6 turns, from Landfall in 2035 to the Legacy Assessment in 2075." / "Carlos Fernandez died at turn 5 and answers from turns 1 to 5." / "Ask Erik…" / "Send" / "Stop" / "Erik is answering…" / "Erik could not answer. Your question is kept." / "Try again" / "Stopped. The part that arrived is kept." / "120 bytes left" / "This message is at its longest. Send it, or cut it." / "This conversation is full. Clear it to go on with Erik." / "The server has let this run go, so its people cannot answer. Start a new run, or talk with the example run's people." / "Start a run" / "You are offline. Your question is kept and sends when you are back." / "People"
- Layouts:
  - phone: the conversation is the whole screen: one head row with People, the name and More; under it the head's lines and feature 8's switch; the messages the one scroller; the field and Send one row at the bottom above the keyboard.
  - tablet: beside the 300 px list in a panel of its own: the head with More at its right, the messages scrolling inside the panel, the field and Send at the panel's foot.
  - desktop: from 1,100 px the messages stand at the right of the person's turn spine (feature 4), which takes 240 to 260 px of the conversation; the head's three keys at the right of the name; answers held to 72 characters a line.
  - wide: from 1,440 px the conversation is 1,100 px wide: the spine 300 px at its left and the messages at most 760 px beside it, so an answer's line never passes 72 characters.
- Accessibility:
  - contrast: light the name and an answer #1a1208 on #f0e6d2 14.95:1, a boxed question #1a1208 on #f8f0e0 16.34:1, the head's quiet line #4a3e2c on #f0e6d2 8.41:1, the field's words #1a1208 on #ffffff 18.52:1, its placeholder #4a3e2c on #ffffff 10.41:1, field edge #6a5c44 on #ffffff 6.51:1, question box edge #6a5c44 on #f0e6d2 5.25:1, primary key label #faf6ee on #8e2c0c 7.74:1, primary key edge #8e2c0c on #f0e6d2 6.74:1, warning glyph #6b4700 on #f0e6d2 6.71:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark the name and an answer #f5f0e4 on #0a0806 17.58:1, a boxed question #f5f0e4 on #1c1915 15.40:1, the head's quiet line #d8ccb0 on #0a0806 12.55:1, the field's words #f5f0e4 on #0e0c0a 17.17:1, its placeholder #d8ccb0 on #0e0c0a 12.26:1, field edge #a89878 on #0e0c0a 6.91:1, question box edge #a89878 on #0a0806 7.07:1, primary key label #0a0806 on #e06530 5.78:1, primary key edge #e06530 on #0a0806 5.78:1, warning glyph #e8b44a on #0a0806 10.53:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: choosing a person moves focus to the field; Tab runs the head's keys, the questions, the messages' own keys, the field and Send; on a phone People returns focus to the person's row.
  - target size: Send, Stop, Try again and People 44 px high at 320 px; the field 48 px high.
  - reflow: at 320 px the messages wrap in one column and the field and Send stay on one row; no sideways scroll.
  - text spacing: at 200 per cent text the messages, the head and the field grow and wrap; nothing is cut.
  - motion: an answer's words appear as they arrive; under reduced motion "Erik is answering…" holds until the whole answer stands, with no moving dots.
  - names and roles: the messages a log named "Conversation with Erik Lindqvist in Aria Chen's colony" that announces each finished answer once, never each word; the field labelled "Message to Erik" and described by the notice; Send's name says why when it is inactive; the length line in a polite status region.
  - media: none: words alone; no sound.
  - errors: each failure written in the conversation beside the warning glyph and its cause, with its way forward; a typed question is never lost.
- QA:
  1. Choose Erik Lindqvist in Aria Chen's colony -> "Erik Lindqvist", "Engineer, Engineering · Aria Chen's colony · Simulated person" with the role the roster prints, "Joined at turn 1. Lived through all 6 turns, from Landfall in 2035 to the Legacy Assessment in 2075.", the field focused with "Ask Erik…", 390 px and 1,440 px, light and dark, any visitor
  2. Type a question and press Enter -> the question in its box, Send become Stop, the answer's words arriving under "Erik Lindqvist", then Send again, 1,440 px, light and dark, any visitor
  3. Press Stop while an answer is being written -> "Stopped. The part that arrived is kept." and the part kept, 1,440 px, light and dark, any visitor
  4. Turn on reduced motion and ask -> "Erik is answering…" until the whole answer stands, no moving dots, 390 px, light and dark, any visitor
  5. Make the stub fail an answer -> "Erik could not answer. Your question is kept." beside the warning glyph with Try again and the question in the field, 1,440 px, light and dark, any visitor
  6. Choose Carlos Fernandez in Aria Chen's colony -> "Carlos Fernandez died at turn 5 and answers from turns 1 to 5." in the head, and an answer about turn 6 says he did not live it, 1,440 px, light and dark, any visitor
  7. Type 3,900 bytes -> "196 bytes left"; type one character of four bytes -> "192 bytes left"; reach 4,096 -> the field takes no more and "This message is at its longest. Send it, or cut it.", 390 px, light and dark, any visitor
  8. Reach 32 earlier messages on a stub, and in a second conversation send nine questions of 4,096 bytes -> in each, before any request is refused, "This conversation is full. Clear it to go on with Erik." with Clear, 1,440 px, light and dark, any visitor
  9. Make the stub answer that the run was cleared -> "The server has let this run go, so its people cannot answer. Start a new run, or talk with the example run's people." with Start a run, 1,440 px, light and dark, any visitor
  10. Go offline and send -> "You are offline. Your question is kept and sends when you are back."; back online -> it sends, 390 px, light and dark, any visitor
  11. Load at 320, 360, 390, 430, 480 and 768 px with a person chosen -> the field and Send on one row, the head's row holding more than one control on one row, no sideways scroll, light and dark, any visitor
  12. At 390 px choose Erik, then press People -> the list with focus on Erik's row, light and dark, any visitor
  13. Measure a question and its answer -> the answer in the ink at 18 px with no box round it, the question no larger and no brighter, lines of 45 to 72 characters at 1,280 px and 1,440 px, light and dark, any visitor
  14. Read with a screen reader while an answer is written -> the finished answer announced once, 1,440 px, light and dark, any visitor
  15. Open the screen before choosing anyone -> no field and no Send drawn, 390 px and 1,440 px, light and dark, any visitor
  16. Load at 768 px with a person chosen -> the conversation in its own panel beside the 300 px list, the messages scrolling inside the panel and the page not scrolling, light and dark, any visitor
- Competitors:
  - EchoColony (top): "Their responses aren't random - they reflect what they've lived, how they feel, and what they remember." https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750
  - AgentSociety (top): its paper names "direct conversations or surveys with the agents" in a program of its own https://arxiv.org/html/2502.08691v1
  - Character.AI (weak): "The fact that the bot doesn't remember what it said in the previous message is not a minor detail." https://www.reddit.com/r/CharacterAI/comments/1vj6wxe/is_characterais_memory_and_context_really_this/p2nfxhe/

## 4. What the person lived through
- Exists on master: partial (ChatPanel.tsx lines 63 to 147 draw the person's events, three recent memories and relationship chips inside the message log, where they scroll away with the first answer; lines 542 to 598 draw a memory bar and a strip of six HEXACO letters with block-character bars above the messages; none of it links to Watch)
- Does: The chosen person's turns stand as a turn spine at the left of the messages: one mark a turn they lived, with the turn and year and the event's title. A turn opens in place to what the colony decided and how it ended and to the person's own words at that turn where the run holds them, with a link to that turn on Watch. The turns an answer drew on are lit, and hairlines run from the answer in view to them (feature 7), so the eye goes from the answer to the turn and back. Before a person is chosen the same spine holds the run's turns. At its foot, folded, About holds what else the run knows of the person: age, where they were born, partner and children, who they trust and distrust, and the six trait scores named in words with their figures.
- Wanted by:
  - agent builder: "now when step 4 dies I get a clean timeline instead of grepping 3000 lines of JSON." https://www.reddit.com/r/LocalLLaMA/comments/1rgwyqi/agent_debugging_is_a_mess_am_i_the_only_one/o7uyr0u/
  - agent builder: "Detailed event logs + visualizing agent interactions helped me spot where coordination broke down." https://www.reddit.com/r/AI_Agents/comments/1olkp6f/whats_actually_worked_for_you_debugging/nmpo5mp/
  - SIMULATED: all three agent builders wanted "a timeline or trace showing the exact memory and event context an agent received at a specific turn"; none of the 12 people asked for personality scores, so the scores fold under About, research/reactions.md
- Controls:
  - the turn spine: one tab stop; arrow keys move from turn to turn, Enter opens a turn in place and closes it, and its link opens that turn on Watch ("Open turn 2 on Watch"); a turn's states rest, hover, focus, open, lit (the accent mark and "In the answer in view" in words).
  - What Erik lived through (below 1,100 px): a disclosure under the conversation's head, in the row that also holds About Erik; it opens the spine in place above the messages; states closed, open, hover, focus.
  - a gap row and All 100 turns: a person who lived more than 10 turns shows the first turn, the latest three and every lit turn, and each run of turns between them is one row, "14 turns", that opens them in place; All 100 turns stands at the spine's foot in the row that holds About Erik; states rest, hover, focus, pressed.
  - About Erik: a disclosure at the spine's foot, beside All 100 turns where there is one, and beside What Erik lived through below 1,100 px; states closed, open, hover, focus.
  - a name under Trusts or Distrusts: a link that chooses that person in the list; states rest, hover, focus, pressed.
  - Try again: at the end of the failure's own line; states rest, hover, focus, pressed.
- States:
  - empty: a person who joined at the latest turn: the one turn they lived and "Orion joined at turn 6. One turn to ask about."; a turn with no words of their own: the colony's record of the turn alone, with "No words of Erik's from this turn."
  - loading: the turn marks drawn as outlines at their final size, filled as the record arrives.
  - error: "Erik's turns could not be read." beside the warning glyph, with Try again; the conversation goes on.
  - offline: the turn spine keeps what has arrived.
  - at a limit: a person who lived 100 turns: the first turn, the latest three and every lit turn, with gap rows between them, so a hairline always reaches a turn that is drawn; All 100 turns draws the whole spine inside its own scroller, 40 entries at a time; a long conversation: the hairlines follow the answer in view, one answer at a time; the hour's free messages spent: the spine stays readable.
  - signed out: the same for every visitor.
- Integration: the person's turns through the same records the server gives the model, extractColonistMemories and extractRunTurns (src/runtime/agents/chat-agents.ts lines 558 and 646: reaction, crisis, department, decision and outcome, each with its turn and time), read in the page from the run's own events through useGameState; About through the roster and the person's latest reaction (age, partner, children, relationships, hexaco); the people themselves are agent() sessions of @framers/agentos at ^0.21.6
- Words: "What Erik lived through" / "What happened in this run" / "T2 · 2043" / "Perchlorate in the Water Loop: Quiet Poison, Slow Fallout" / "The colony ran the full cycle and re-calibrated on the fly. It failed: 1 died, 9 were born." / "Erik's words that turn" / "No words of Erik's from this turn." / "Open turn 2 on Watch" / "In the answer in view" / "14 turns" / "All 100 turns" / "Orion joined at turn 6. One turn to ask about." / "Erik's turns could not be read." / "Try again" / "About Erik" / "Age 41" / "Born on Earth" / "Partner: Luna Rivera" / "Children: 2" / "Trusts: Luna Rivera, Bruno Ito" / "Distrusts: Viktor Sato" / "Honesty-humility 0.62" / "Emotionality 0.44" / "Extraversion 0.35" / "Agreeableness 0.58" / "Conscientiousness 0.81" / "Openness 0.72"
- Layouts:
  - phone: folded under the conversation's head in one row of two disclosures, What Erik lived through and About Erik; opened, the spine stands above the messages and scrolls with them, the one scroller.
  - tablet: the same row of two disclosures under the head; opened, the spine takes the conversation panel's width above the messages, inside the panel's own scroller.
  - desktop: from 1,100 px the spine stands at the left of the messages, 240 to 260 px wide, scrolling inside itself and holding its place while the messages scroll, About at its foot; below 1,100 px the row of two disclosures.
  - wide: from 1,440 px the spine is 300 px wide, each turn's title on one or two lines, the messages at its right.
- Accessibility:
  - contrast: light a turn's title #1a1208 on #f0e6d2 14.95:1, the turn tag and the record's line #4a3e2c on #f0e6d2 8.41:1, the person's quoted words #1a1208 on #f0e6d2 14.95:1, turn mark glyph #6a5c44 on #f0e6d2 5.25:1, lit mark glyph #6b4700 on #f0e6d2 6.71:1, column edge #6a5c44 on #f0e6d2 5.25:1, warning glyph #6b4700 on #f0e6d2 6.71:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark a turn's title #f5f0e4 on #0a0806 17.58:1, the turn tag and the record's line #d8ccb0 on #0a0806 12.55:1, the person's quoted words #f5f0e4 on #0a0806 17.58:1, turn mark glyph #a89878 on #0a0806 7.07:1, lit mark glyph #e8b44a on #0a0806 10.53:1, column edge #a89878 on #0a0806 7.07:1, warning glyph #e8b44a on #0a0806 10.53:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: after the conversation's keys, the turn spine (one tab stop, its turns by arrow keys), then About; the ring in the accent.
  - target size: each turn's press area 44 px tall at 320 px; the disclosures and the switch's keys 44 px high.
  - reflow: at 320 px the turn spine is one column inside the disclosure, and the two disclosures share one row; no sideways scroll.
  - text spacing: at 200 per cent text an entry's title and record wrap; nothing is cut.
  - motion: a turn lights without movement; the disclosure opens in place, at once under reduced motion.
  - names and roles: the turn spine a list named "Turns Erik Lindqvist lived through", each entry read as "Turn 2, 2043, Perchlorate in the Water Loop: Quiet Poison, Slow Fallout", a lit entry adding "in the last answer"; the disclosures buttons that say collapsed or expanded; the switch a tablist; each trait score read as its name and figure ("Openness 0.72").
  - media: the marks of the turn spine carry no meaning that the words beside them lack.
  - errors: the one failure written in the column beside the warning glyph, with Try again.
- QA:
  1. Choose Erik Lindqvist at 1,440 px -> "What Erik lived through" at the left of the messages: a spine of six marks, each "T1 · 2035" to "T6 · 2075" with its event's title; open turn 2 -> the colony's record, Erik's words where the run holds them and "Open turn 2 on Watch", light and dark, any visitor
  2. Open a turn and press its link, or focus the spine, move to turn 2 with the arrow keys, press Enter and then the link -> Watch at turn 2 of the same run and colony, 1,440 px, light and dark, any visitor
  3. Choose a person born at turn 5 -> two entries, turn 5 and turn 6; choose Orion Yamamoto, born at turn 6 -> one entry and "Orion joined at turn 6. One turn to ask about.", 1,440 px, light and dark, any visitor
  4. Open the screen with nobody chosen -> the same column reads "What happened in this run" with the run's six turns, 1,440 px, light and dark, any visitor
  5. At 390 px choose Erik and press What Erik lived through -> the turn spine opens in place under the head; About Erik sits in the same row, light and dark, any visitor
  6. Load at 1,099 px, then at 1,100 px -> the row of two disclosures at 1,099 px, the spine beside the messages at 1,100 px, light and dark, any visitor
  7. Open About Erik -> the age, the birthplace, partner, children, Trusts and Distrusts as names that choose that person, and six trait scores named in words with figures; closed by default, 1,440 px, light and dark, any visitor
  8. Choose a stub person who lived 24 turns -> the first turn, the latest three and a gap row such as "20 turns"; press the gap row -> its turns in place; choose a stub person who lived 100 turns and press All 100 turns -> the whole spine inside its own scroller, no more than 40 entries drawn at a time, the page not scrolling, 1,440 px, light and dark, own key
  9. Make the record fail on a stub -> "Erik's turns could not be read." beside the warning glyph with Try again, and the conversation works, 1,440 px, light and dark, any visitor
  10. Throttle the record on a stub -> the turn marks as outlines at their final size, filled as the record arrives, 1,280 px, light and dark, any visitor
  11. Go offline with the turn spine open -> it keeps what has arrived, 768 px, light and dark, any visitor
  12. Load at 768 px, choose Erik and press What Erik lived through -> the turn spine across the conversation panel above the messages, inside the panel's own scroller, light and dark, any visitor
  13. Measure the column -> titles at 18 px, tags and records at 15 px, each pair at its ratio under contrast, the tag in JetBrains Mono, 1,440 px, light and dark, any visitor
  14. Read with a screen reader -> "Turns Erik Lindqvist lived through, list", each entry with its turn, year and title, 1,440 px, light and dark, any visitor
- Competitors:
  - RimTalk Expand Memory (top, an add-on listed on RimTalk's page): "Adds a structured, tag-based memory system and timeline UI to track past events and relationships" https://steamcommunity.com/sharedfiles/filedetails/?id=3551203752
  - AI Dungeon (weak): a reviewer's scorecard, "Memory | 6/10 | Forgets details in long sessions. I need reminders." https://aitestguide.com/ai-dungeon-review
  - UNVERIFIED: what MiroFish's chat step shows of an agent's past; its README shows no screen of that step

## 5. One notice at the start
- Exists on master: partial (ChatPanel.tsx line 538 shows "Replies are written by an AI model." above the messages once a person is chosen; it does not say these are simulated people, and the empty state promises "authentic in-character responses", line 620)
- Does: Each conversation opens with one notice, above the first message: these are simulated people, and an AI model writes each answer from the person's record in the run. It is shown once a conversation and again once if the conversation stays open past three hours. On a first visit the same notice stands above the three people to start with, because a press there sends the first question. No answer carries a visible label, badge or caption; each answer's element carries a mark for machines and the model's name the server reports. The head's line keeps the two words "Simulated person" in view.
- Wanted by:
  - skeptical researcher: "it's important to me that the output does not give a false sense of having spoken with real users." https://www.reddit.com/r/UXResearch/comments/1vmpjlg/opinions_on_synthetic_users_for_research/p3bj144/
  - run watcher: "This repo is heavy on concept and light on proof." https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf1gb8y/
  - SIMULATED: 7 of 12 people distrusted "generate authentic in-character responses" (Samira Qureshi: calling simulated replies "authentic" invites "the exact false sense of real-user evidence I dread"), research/reactions.md
- Controls:
  - the notice: plain words with no key; states shown at a conversation's start, shown above the starting rows on a first visit, shown again once after three hours.
- States:
  - empty: a conversation with nothing asked shows the notice above the questions.
  - loading: the notice stands before the first answer arrives; it never waits for the model.
  - error: none of its own: the notice is the page's own words and needs no request.
  - offline: the notice stands as written.
  - at a limit: the notice stays when the hour's free messages are spent or the conversation is full.
  - signed out: the same for every visitor.
- Integration: the machine-readable mark through the aiAuthorship field POST /chat returns with each answer ({ model, fields: ['reply'] }, src/server/server-app.ts line 4213), written by the route that builds the person with agent() of @framers/agentos at ^0.21.6: the page sets data-ai-generated and the model's name on the answer's element and shows no label
- Words: "You are talking with simulated people. An AI model writes each answer from this person's record in the run." / "Simulated person"
- Layouts:
  - phone: one block of three lines above the first message, in the quiet tone at 15 px, the screen's width.
  - tablet: one block of two lines at the conversation panel's width.
  - desktop: one line above the first message, at the conversation's left edge.
  - wide: one line inside the 760 px conversation, in line with the answers' left edge.
- Accessibility:
  - contrast: light the notice #4a3e2c on #f0e6d2 8.41:1, "Simulated person" in the head #4a3e2c on #f0e6d2 8.41:1; dark the notice #d8ccb0 on #0a0806 12.55:1, "Simulated person" in the head #d8ccb0 on #0a0806 12.55:1
  - focus: the notice takes no focus; the field is described by it.
  - target size: no control; the block is 44 px tall or more at 320 px so nothing near it is crowded.
  - reflow: at 320 px the notice wraps to three or four lines; no sideways scroll.
  - text spacing: at 200 per cent text the notice wraps; nothing is cut.
  - motion: none: the notice does not move or fade.
  - names and roles: the notice a note the message field is described by (aria-describedby), read once when the field takes focus; each answer carries data-ai-generated with no spoken label.
  - media: none: words alone.
  - errors: none: nothing here can fail.
- QA:
  1. Open a first visit -> the notice above the three starting rows, before any question can be sent; choose a person -> "You are talking with simulated people. An AI model writes each answer from this person's record in the run." once, above the first message, 390 px, 768 px and 1,440 px, light and dark, any visitor
  2. Ask five questions and count the notices and labels -> one notice; no answer carries a visible label, badge or caption; each answer's element carries data-ai-generated and the model's name, 1,440 px, light and dark, any visitor
  3. Read the conversation's head -> "Simulated person" in its line, 390 px and 1,440 px, light and dark, any visitor
  4. Switch to another person and back -> each conversation holds its one notice, 1,280 px, light and dark, any visitor
  5. Move the stub's clock three hours on and ask -> the notice once more above that answer, and not again, 1,440 px, light and dark, any visitor
  6. Search the screen's words in every state -> no "authentic", 390 px and 1,440 px, light and dark, any visitor
  7. Focus the field with a screen reader -> the notice read once as its description, 1,440 px, light and dark, any visitor
  8. Go offline, then spend the hour's free messages on a stub -> the notice stands in both, 390 px, light and dark, any visitor
  9. Measure the notice -> 15 px in the quiet tone at its ratio under contrast, 390 px and 1,440 px, light and dark, any visitor
- Competitors:
  - Synthetic Users (top): its home page says what the tool is and is not, "A research workflow. Not a chat interface." and "designed as a discovery co-pilot, not a replacement for real research" https://www.syntheticusers.com/
  - UNVERIFIED: where Synthetic Users places such a line inside its product; the product sits behind a demo call
  - UNVERIFIED: how Character.AI words its notice inside a chat; it was not read in this round

## 6. Questions from the person's own turns
- Exists on master: partial (ChatPanel.tsx lines 352 to 362: a greeting message whose one paragraph names three questions in quotes, the same three for every person, with "the commander" in every scenario; they cannot be pressed)
- Does: A conversation with nothing asked offers three questions, each built by rule from that person's own turns: the turn of their colony that went worst while they lived, the leader's decision at that turn, and the run's last year. A question is a key: the question in the ink and, under it in the quiet tone, the event it is about. A press sends it, with the event's short title added so the answer knows what is meant. No model writes them, so they cost nothing and name only events of the run.
- Wanted by:
  - first-time visitor: "As a total novice, the ability to run a bunch of experiments quickly and cheaply, even if there isn't a 1:1 mapping to the real world, seems like a huge win." https://news.ycombinator.com/item?id=44767346
  - agent builder: "Traces from LangSmith or Langfuse show what happened, but they don't always explain *why* the agent chose a particular tool or why it looped." https://www.reddit.com/r/LocalLLaMA/comments/1ohjeyd/for_those_building_ai_agents_whats_your_biggest/nmmd5r3/
  - SIMULATED: first-time visitors Maya Brandt ("a question to try, and an answer in a few seconds") and Aiko Tran ("a starter question to click"), research/reactions.md
- Controls:
  - a question: three keys stacked as rows above the field; states rest, hover, focus, pressed, inactive with its reason while the hour's free messages are spent; a pressed question is sent and leaves the three; they return, less the ones asked, when the field is empty after an answer.
- States:
  - empty: a person who lived one turn gets the questions that turn allows, at least one ("What was turn 6 like for you?"); a person with no turn of their own colony on record gets "What do you remember of this run?"
  - loading: three outlined rows at their final height while the person's turns arrive.
  - error: the turns did not load: no questions, and the field works; feature 4 says what failed and offers Try again.
  - offline: the questions stay; a press keeps the question and sends it when the visitor is back (feature 3).
  - at a limit: the hour's free messages spent: the questions are inactive, with feature 10's sentence beside the field.
  - signed out: the same for every visitor.
- Integration: the questions through the same turn records as feature 4 (the run's events in the page), by rule; a sent question goes through POST /chat like a typed one, to an agent() session of @framers/agentos at ^0.21.6
- Words: "What happened to you at turn 2?" / "Perchlorate in the Water Loop" / "Was Aria Chen right at turn 2?" / "Run the full cycle and re-calibrate on the fly." / "Looking back from 2075, what would you change?" / "What was turn 6 like for you?" / "What do you remember of this run?" / "What happened to you at turn 2, “Perchlorate in the Water Loop”?"
- Layouts:
  - phone: three rows the width of the screen above the field, the event under each question.
  - tablet: three rows the width of the conversation panel, the event under each question.
  - desktop: three rows held to the conversation's 72 characters, the event on the question's own line at its right.
  - wide: three rows inside the 760 px conversation, the question at the left and its event at the right of one line.
- Accessibility:
  - contrast: light a question #1a1208 on #f0e6d2 14.95:1, its event #4a3e2c on #f0e6d2 8.41:1, question key edge #6a5c44 on #f0e6d2 5.25:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark a question #f5f0e4 on #0a0806 17.58:1, its event #d8ccb0 on #0a0806 12.55:1, question key edge #a89878 on #0a0806 7.07:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: the three questions come before the field in the tab order; after a press focus moves to the conversation's log.
  - target size: each question 48 px high or more at 320 px.
  - reflow: at 320 px each question wraps onto two lines and its event onto a third; no sideways scroll.
  - text spacing: at 200 per cent text each key grows; nothing is cut.
  - motion: none: a pressed question leaves at once.
  - names and roles: each question a button named with the question and its event ("What happened to you at turn 2? Perchlorate in the Water Loop"); the three in a group named "Questions from Erik's turns".
  - media: none: words alone.
  - errors: none of its own; a failed send is feature 3's.
- QA:
  1. Choose Erik Lindqvist in Aria Chen's colony -> three questions: "What happened to you at turn 2?" with "Perchlorate in the Water Loop", "Was Aria Chen right at turn 2?" with "Run the full cycle and re-calibrate on the fly." and "Looking back from 2075, what would you change?", 390 px and 1,440 px, light and dark, any visitor
  2. Choose the same person in Dietrich Voss's colony -> questions that name Dietrich Voss and his colony's own events, 1,440 px, light and dark, any visitor
  3. Press the first question -> it is sent as "What happened to you at turn 2, “Perchlorate in the Water Loop”?", the answer arrives and two questions remain when the field is empty again, 1,440 px, light and dark, any visitor
  4. Choose Orion Yamamoto, born at turn 6 -> "What was turn 6 like for you?", 1,440 px, light and dark, any visitor
  5. Load a scenario that is not Mars Genesis -> no question names "the commander"; each names that run's own leader and events, 1,440 px, light and dark, own key
  6. Tab from the head -> the three questions, then the field, then Send, 1,440 px, light and dark, any visitor
  7. Spend the hour's free messages on a stub -> the questions inactive, each saying why to a screen reader, 390 px, light and dark, any visitor
  8. Throttle the person's turns on a stub -> three outlined rows at their final height, then the questions, 768 px, light and dark, any visitor
  9. Go offline and press a question -> it is kept and sends when the visitor is back, 390 px, light and dark, any visitor
  10. Measure a question -> 15 px at weight 600 in the ink, its event 15 px in the quiet tone, the key 48 px high or more, 390 px and 1,280 px, light and dark, any visitor
- Competitors:
  - Synthetic Users (top): "Iterative follow-up questions" in its plans https://www.syntheticusers.com/pricing
  - UNVERIFIED: whether any product read offers questions drawn from one agent's own events; none of the pages read shows it
  - Character.AI (weak): a character with no events of its own to ask about, "Mine literally forget something they said like 2 messages ago" https://www.reddit.com/r/CharacterAI/comments/1jouykp/is_it_just_me_or_did_character_ais_memory_get/mkv4lil/

## 7. The events an answer drew on
- Exists on master: no (POST /chat returns reply, aiAuthorship, colonist, memorySeeded, firstMessage and usage, src/server/server-app.ts lines 4212 to 4228; nothing says which of the person's records an answer used, and ChatPanel.tsx shows none)
- Does: Under each finished answer stands one row of keys, and the first is "Drew on 2 events". The events are the records the model named among the ones the server gave it for that question; a record the server did not give it is never shown. From 1,100 px the turns it names are lit on the spine, hairlines run from the row to them, and for the answer in view they stand open: each with what the colony decided and how it ended, the person's own words that turn where the run holds them, and a link to that turn on Watch. Below 1,100 px the same turns stand open under the answer as a short spine of their own. The key folds them and opens them again. An answer that named no record says so in words. The opened turns end on one line that says how many of the person's records the model was given, how many it named and how to check them; the records it was given and did not name open under that line, unlit. Under the row one quiet line says how long the answer took and how many tokens it used, with the model the server names and, on the visitor's own key, what it cost. Copy answer, in the same row, copies the answer with its events under a first line that says it is a simulated person's answer.
- Wanted by:
  - skeptical researcher: "the "can't give you a reason why" part is really the dealbreaker imo" https://www.reddit.com/r/UXResearch/comments/1x5nvp5/synthetic_users_genuinely_useful_or_a_shortcut/pgp0bhy/
  - skeptical researcher: "no way to tell what's hallucination, dubious interpretation or if you've given enough context or data for a quality response." https://www.reddit.com/r/UXResearch/comments/1j0gvrr/ux_researcher_or_pm_just_talk_to_multiple_ai/mfbcc48/
  - run watcher: "the secret sauce shouldn't be secret. How is that determined what are the factors." https://news.ycombinator.com/item?id=44758436
  - SIMULATED: 8 of 12 people wanted to see what an answer rests on before trusting one (Petra Lindahl: "Proof that an agent's answer traces back to specific memories and events in a run"), research/reactions.md
- Controls:
  - Drew on 2 events: a disclosure, the first key of the row under the answer; states open (the default for the answer in view), closed, hover, focus; with one event "Drew on 1 event"; with none named it is plain words in the same row, "Drew on no event of this run", followed by the key "5 records it was given" where the model was given any.
  - Copy answer: the second key of the same row; states rest, hover, focus, pressed, done ("Copied" for 2 seconds, announced).
  - an event's link: "Open turn 2 on Watch"; states rest, hover, focus, pressed, and offline it says so in place.
  - 3 more it was given: a disclosure at the end of the opened turns, shown when the model was given records it did not name; it opens them as rows in the quiet tone, each with its turn, its title and its link to Watch, none lit on the spine; with one record "1 more it was given"; states closed (the default), open, hover, focus.
  - Try again: at the end of the failure's own line when an answer's events did not arrive; states rest, hover, focus, pressed.
- States:
  - empty: an answer that named no record: "Drew on no event of this run" in the row, beside Copy answer; where the model was given records, "5 records it was given" opens them; where it was given none, no key.
  - loading: while the answer is being written the row is absent; it appears with the finished answer.
  - error: the answer arrived and its events did not: "This answer's events could not be read." beside the warning glyph, with Try again; the answer stands.
  - offline: an open list stays; a press on a link to Watch says "You are offline. Open the turn when you are back."
  - at a limit: an answer that drew on 14 events: all 14 lit on the spine, with gap rows between them where the person lived many turns; under an answer below 1,100 px 6 in view, the short spine scrolling inside itself; the hour's free messages spent: every answer's events stay readable.
  - signed out: the same for every visitor.
- Integration: the events through POST /chat, a server task in three parts. Each of the person's records gets an id when the person is built (the turn, the kind and its place among that turn's records of that kind, as in t2-crisis-1), since the records carry none today (ColonistMemoryEntry and extractColonistMemories, src/runtime/agents/chat-agents.ts lines 47 to 53 and 558). The server knows which records reached the model for each answer: the route retrieves the records for the question itself and hands them to the model with it, or the session reports the records its own retrieval placed in the prompt; the route gets neither today (it reads the answer's text and its usage alone, src/server/server-app.ts lines 4200 to 4228), and where the session of @framers/agentos at ^0.21.6 reports no such trace, that is work in AgentOS, released before this step. The model returns, beside its answer and in a response the route validates, the ids it used; the route keeps only ids among the records it gave for that answer and returns sources: [{ id, turn, year, kind, title, words, named }], every record it gave, with named true for the ones the model named, and the elapsed time beside the usage it already returns. A record the server cannot show reached the model is never listed; the people are agent() sessions of @framers/agentos at ^0.21.6
- Words: "Drew on 2 events" / "Drew on 1 event" / "Drew on no event of this run" / "Copy answer" / "Copied" / "T2 · 2043" / "Perchlorate in the Water Loop: Quiet Poison, Slow Fallout" / "Erik's words that turn" / "From the colony's record of this turn" / "Open turn 2 on Watch" / "The model was given 5 of Erik's records for this question and named 2 of them. Open a turn on Watch to check the answer against it." / "The model was given 5 of Erik's records for this question and named none of them." / "3 more it was given" / "1 more it was given" / "5 records it was given" / "Answered by {model} in 2.1 s, 1,204 tokens." / "Answered by {model} in 2.1 s, 1,204 tokens, $0.003 on your key." / "A simulated person's answer, from Paracosm: Erik Lindqvist under Aria Chen, Mars Genesis." / "This answer's events could not be read." / "Try again" / "You are offline. Open the turn when you are back."
- Layouts:
  - phone: the row of keys under the answer; the cited turns open under it as a short spine at the screen's width, one mark a turn, its record and its link under its title.
  - tablet: the cited turns open under the answer as a short spine at the conversation panel's width, each turn's tag at the left of its title.
  - desktop: from 1,100 px the answer in view is tied by hairlines to its lit turns on the spine, and a press opens those turns there.
  - wide: the same at 1,440 px with the spine 300 px wide, so the answer, its turns and their records are in view together.
- Accessibility:
  - contrast: light the key's and the fold's words #4a3e2c on #f0e6d2 8.41:1, an event's title #1a1208 on #f0e6d2 14.95:1, its tag and record #4a3e2c on #f0e6d2 8.41:1, the foot's lines #4a3e2c on #f0e6d2 8.41:1, the list's left rule edge #6a5c44 on #f0e6d2 5.25:1, chevron glyph #6a5c44 on #f0e6d2 5.25:1, warning glyph #6b4700 on #f0e6d2 6.71:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark the key's and the fold's words #d8ccb0 on #0a0806 12.55:1, an event's title #f5f0e4 on #0a0806 17.58:1, its tag and record #d8ccb0 on #0a0806 12.55:1, the foot's lines #d8ccb0 on #0a0806 12.55:1, the list's left rule edge #a89878 on #0a0806 7.07:1, chevron glyph #a89878 on #0a0806 7.07:1, warning glyph #e8b44a on #0a0806 10.53:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: the row's keys follow their answer in the tab order; opened, the list's links follow the disclosure; closing keeps focus on it.
  - target size: each key of the row, the fold and each link 44 px tall at 320 px.
  - reflow: at 320 px the row's keys stay one row and each event is one block, its title wrapping; no sideways scroll.
  - text spacing: at 200 per cent text the list grows and wraps; nothing is cut.
  - motion: the hairlines are drawn for the answer in view and move only as the messages scroll; under reduced motion they are drawn at rest for the answer that has focus; turns open in place at once.
  - names and roles: the disclosure a button named "Drew on 2 events, collapsed" or "expanded" that controls the list; the list named "Events this answer drew on"; the fold a button named "3 more records the model was given, collapsed" or "expanded"; "Drew on no event of this run" read with its answer; "Copied" announced from a polite status region.
  - media: none: words alone.
  - errors: the one failure written under the answer beside the warning glyph and its cause, with Try again; the answer is never hidden by it.
- QA:
  1. Ask Erik Lindqvist "What happened to you at turn 2?" -> under the finished answer one row holding "Drew on 2 events" (or the count the stub returns), Copy answer and Ask the same…, its turns open with their records, and under the row the line with the seconds and the tokens, 390 px and 1,440 px, light and dark, any visitor
  2. Read the open turns, then press "Drew on 2 events" twice -> each event with "T2 · 2043", its title, "Erik's words that turn" or "From the colony's record of this turn", and "Open turn 2 on Watch"; the line that says how to check them; the press folds them and opens them again, 390 px, 768 px and 1,440 px, light and dark, any visitor
  3. With an answer in view at 1,100 px and 1,440 px -> its turns lit on the spine, each with "In the answer in view", and hairlines from the row of keys to them; scroll to another answer -> the hairlines follow it; press "Drew on 2 events" -> those turns open on the spine, light and dark, any visitor
  4. Press "Open turn 2 on Watch" -> Watch at turn 2 of the same run and colony, 1,440 px, light and dark, any visitor
  5. Make the stub name an id that is not in Erik's records, and one that is in his records and was not among those given for this answer -> the route drops both and the screen never shows them, 1,440 px, light and dark, any visitor
  6. Make the stub name no id with 5 records given -> "Drew on no event of this run" in words beside Copy answer, the key "5 records it was given", and no turn lit, 1,440 px, light and dark, any visitor
  7. Make the stub return 14 events -> 6 in view and the list scrolling inside itself to the 14th, 390 px, light and dark, any visitor
  8. Read the foot with 5 records given and 2 named -> "The model was given 5 of Erik's records for this question and named 2 of them. Open a turn on Watch to check the answer against it." and the model, the seconds and the tokens the server reported, 1,440 px, light and dark, any visitor
  9. Press Copy answer and paste -> a first line that says it is a simulated person's answer with the person, the leader and the run, then the question, the answer and its events with their turns; "Copied" announced, 1,440 px, light and dark, any visitor
  10. While an answer is being written -> no row under it; when it finishes -> the row, 1,280 px, light and dark, any visitor
  11. Make the stub drop the events of one answer -> "This answer's events could not be read." beside the warning glyph with Try again, the answer standing, 768 px, light and dark, any visitor
  12. Go offline with a list open and press a link to Watch -> "You are offline. Open the turn when you are back.", 390 px, light and dark, any visitor
  13. Open and close the list with the keyboard -> Enter and Space open and close it, focus stays on the disclosure, 1,440 px, light and dark, any visitor
  14. Read with a screen reader -> "Drew on 2 events, collapsed, button", then "expanded" and the list by name, 1,440 px, light and dark, any visitor
  15. Press an event's link to Watch with the count allowed -> one chat_source_follow event with where: spine and no name, id or typed word; fold the events and open them again -> no event, 1,440 px, light and dark, a visitor who allowed the count
  16. Press "3 more it was given" -> three rows in the quiet tone, each with its turn, its title and its link to Watch, none lit on the spine; press it again -> folded, 390 px and 1,440 px, light and dark, any visitor
  17. Ask twice on a stub whose retrieval gives different records each time -> each answer's events hold only records given for that answer, 1,440 px, light and dark, any visitor
- Competitors:
  - Artificial Societies (weak on this point): "I read the accuracy report and I'm yet to find on what basis is your accuracy score being built on." https://news.ycombinator.com/item?id=44764080
  - EchoColony (top): says what an answer comes from, "what they've lived, how they feel, and what they remember", and the page read shows no list of events beside an answer https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750
  - UNVERIFIED: that no product of the category shows the events behind an answer; none of the pages read does, and no product was run

## 8. The same question again: under the other leader, or of someone else
- Exists on master: partial (ChatPanel.tsx lines 466 to 471: the Lead actor select lists each leader's people, and POST /chat takes leader to answer as the person lived under that leader, src/server/server-app.ts lines 3942 and 4106 to 4116; two answers never stand side by side)
- Does: Every colony of a run starts from the same people. Choosing the other colony's tab keeps the same person chosen where they live there too, and each colony keeps its own conversation with that person. On a phone, where the people column is off screen, the conversation's head carries the same two leaders as a switch. Under an answer, Ask the same… offers two ways. Under Dietrich Voss sends the same question to the same person in the other colony; Of someone else hands focus to the people column to choose a second person of the same colony; on a phone, where that column is off screen, it opens the people screen with the question over the list and a way back. Either way the two answers stand side by side under the question, each under its own name with its own events, so a reader sees at once whether two lives, or two people, answer differently.
- Wanted by:
  - run watcher: "Give them thousands of personas and you mostly get one opinion in a thousand costumes." https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf7rf07/
  - run watcher: "LLM agents tend to "herd" together too much, and come to consensus much faster than humans ever do." https://www.reddit.com/r/AWLIAS/comments/1sf2gfa/a_20yr_old_student_built_an_ai_that_simulates/of0voj3/
  - SIMULATED: run watchers Dev Marsh ("ask two agents the same question and see whether they actually break apart or just herd into consensus") and Petra Lindahl, research/reactions.md
- Controls:
  - the head's switch (under 600 px, a pair): the words "Lived under" and two keys in one row, "Aria Chen" and "Dietrich Voss"; states rest, hover, focus, chosen (the accent underline); absent for a person who lives in one colony alone.
  - the head's picker (under 600 px, 3 to 300 colonies): feature 1's picker, reading "Under Aria Chen, 1 of 24".
  - Ask the same…: the third key of the row under an answer; it opens a short menu of two rows, "Under Dietrich Voss" (for a person who lives in both colonies; from 3 colonies "Under another leader", which opens the picker with its search) and "Of someone else"; the menu is as wide as the row, scrolls up and down only and closes by Escape, a press outside and its close key; states rest, hover, focus, open, inactive with its reason while the hour's free messages are spent.
  - Choose who else to ask: after Of someone else the people column takes focus under these words; a press on a row asks that person; Escape gives it up; on a phone the people screen opens with these words over the list and "Back to Erik" at its top left, which returns to the conversation with focus on Ask the same…, and a press on a row returns to the conversation with that person's answer; states shown, a row focused, given up.
  - Back to one answer: closes the side-by-side view of that question, in the row under the two answers beside Copy answer; states rest, hover, focus, pressed.
  - Try again: at the end of a failed half's own line; states rest, hover, focus, pressed.
- States:
  - empty: a person who lives in one colony alone: no switch, and Ask the same… offers Of someone else alone; the head says "Born in Aria Chen's colony at turn 2"; choosing the other colony's tab then says "Sol Tanaka was born in Aria Chen's colony alone." above that colony's list and chooses nobody.
  - loading: the second answer arrives in its own half while the first stands; "Erik is answering…" in an outlined block in the half that waits.
  - error: one colony's answer failed: that half says "Erik could not answer under Dietrich Voss." beside the warning glyph, with Try again, and the other half stands.
  - offline: both halves keep what arrived; the question is kept for the half that did not send.
  - at a limit: asking the same question a second time uses one more of the hour's free messages, said beside the key from 5 left ("Uses 1 of your 5 free messages left"); at 300 colonies the picker draws 40 rows at a time, two answers stand side by side on a desktop and three on a wide screen, and the others are one press away in the picker.
  - signed out: the same for every visitor.
- Integration: the second answer through POST /chat with the other leader's name in leader (src/server/server-app.ts lines 3942 and 4106 to 4116), to an agent() session of @framers/agentos at ^0.21.6 keyed by person and leader today (chatAgentPoolKey, src/runtime/agents/chat-agents.ts line 180) and, as a server task, by the visitor and the conversation too, so that two visitors who ask the same person on the host's key never share a conversation (feature 9)
- Words: "Lived under" / "Aria Chen" / "Dietrich Voss" / "Under Aria Chen, 1 of 24" / "Born in Aria Chen's colony at turn 2" / "Sol Tanaka was born in Aria Chen's colony alone." / "Ask the same…" / "Under Dietrich Voss" / "Under another leader" / "Of someone else" / "Choose who else to ask" / "Back to Erik" / "Under Aria Chen" / "Erik Lindqvist" / "Dr. Yuki Tanaka" / "Back to one answer" / "Erik could not answer under Dietrich Voss." / "Try again" / "Uses 1 of your 5 free messages left"
- Layouts:
  - phone: one colony at a time: the head's switch moves between the two answers, and under each answer stands the first line of the other colony's answer with its leader's name. For Of someone else the people screen opens over the conversation, and the two people's answers then stand one at a time under a switch of their two names, each with the first line of the other answer under it.
  - tablet: one colony at a time, moved by the colony tabs of the people column; under each answer the first line of the other colony's answer with its leader's name.
  - desktop: where the conversation is 720 px wide or more the two answers stand side by side under the question, each half 45 characters or more a line; from 1,100 px the spine shows the turns of the half that has focus.
  - wide: side by side inside the 760 px conversation, and from 3 colonies a third answer beside them when the people column is folded to its tabs.
- Accessibility:
  - contrast: light the switch's chosen key #1a1208 on #f0e6d2 14.95:1, its other key #4a3e2c on #f0e6d2 8.41:1, the chosen key's underline glyph #6b4700 on #f0e6d2 6.71:1, each half's leader name #1a1208 on #f0e6d2 14.95:1, the rule between halves edge #6a5c44 on #f0e6d2 5.25:1, warning glyph #6b4700 on #f0e6d2 6.71:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark the switch's chosen key #f5f0e4 on #0a0806 17.58:1, its other key #d8ccb0 on #0a0806 12.55:1, the chosen key's underline glyph #e8b44a on #0a0806 10.53:1, each half's leader name #f5f0e4 on #0a0806 17.58:1, the rule between halves edge #a89878 on #0a0806 7.07:1, warning glyph #e8b44a on #0a0806 10.53:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: on a phone the switch follows the head's lines in the tab order; side by side, Tab reads the first half and its keys, then the second.
  - target size: the switch's keys and each key under an answer 44 px high at 320 px.
  - reflow: at 320 px one colony at a time with the switch's two keys on one row under the words "Lived under"; no sideways scroll.
  - text spacing: at 200 per cent text the halves stack one under the other on a desktop; nothing is cut.
  - motion: none: the second half appears in place.
  - names and roles: the switch a tablist named "Lived under" whose tabs are named "Erik under Aria Chen" and "Erik under Dietrich Voss"; each half a region named the same way; the leader is named in words in every half, never by colour alone.
  - media: none: words alone.
  - errors: a failed half written in that half beside the warning glyph, with Try again.
- QA:
  1. Choose Erik Lindqvist, a founding person, in Aria Chen's colony, then press the Dietrich Voss tab -> Erik chosen in Dietrich Voss's colony, a conversation of its own, the head's line and the turn spine now that colony's, and colony=2 in the address, 1,440 px, light and dark, any visitor
  2. At 390 px choose Erik -> under the head "Lived under" with "Aria Chen" chosen and "Dietrich Voss" beside it; press it -> the same person in the other colony, light and dark, any visitor
  3. Ask a question, then press "Ask the same…" and "Under Dietrich Voss" -> the same question answered in both, the two answers side by side under it, each under "Under Aria Chen" and "Under Dietrich Voss" with its own row of keys, 1,440 px, light and dark, any visitor
  4. Do the same at 390 px and 768 px -> one answer at a time, and under it the first line of the other colony's answer with its leader's name, light and dark, any visitor
  5. Choose the Agriculture Sol Tanaka, born at turn 2 in Aria Chen's colony -> no switch, Ask the same… offering Of someone else alone, and "Born in Aria Chen's colony at turn 2"; a person born in one colony alone, when the other tab is pressed -> "Sol Tanaka was born in Aria Chen's colony alone." and nobody chosen, 390 px and 1,440 px, light and dark, any visitor
  6. On a stub run of 24 colonies press "Ask the same…" and "Under another leader" -> the picker with its search; choose one -> the two answers side by side, 1,440 px, light and dark, own key
  7. On a stub run of 300 colonies open the picker from "Under another leader" -> no more than 40 rows drawn at a time, a search that finds a leader by name; at 1,680 px add a third leader -> three answers side by side, light and dark, own key
  8. Make the stub fail the second colony's answer -> "Erik could not answer under Dietrich Voss." beside the warning glyph with Try again in that half, the first half standing, 1,440 px, light and dark, any visitor
  9. With 5 free messages left on a stub -> "Uses 1 of your 5 free messages left" beside the key, 1,440 px, light and dark, any visitor
  10. Press "Ask the same…" and "Of someone else" -> "Choose who else to ask" over the people column with focus in it; press Dr. Yuki Tanaka's row -> her answer beside Erik's, each under its name; press Back to one answer -> the one answer, its row of keys as before, 1,440 px, light and dark, any visitor
  11. Read the side-by-side view with a screen reader -> two regions named by person and leader, 1,440 px, light and dark, any visitor
  12. At 390 px ask Erik a question, press "Ask the same…" and "Of someone else" -> the people screen with "Choose who else to ask" over the list and "Back to Erik" at its top left; press Dr. Yuki Tanaka's row -> the conversation, her answer under the question and a switch of "Erik Lindqvist" and "Dr. Yuki Tanaka" above the answers; do it again and press "Back to Erik" -> the conversation with focus on "Ask the same…", light and dark, any visitor
- Competitors:
  - AgentSociety (top): the same question to many people, "we collect citizen agents' feelings about the hurricane through questionnaire surveys" https://agentsociety.readthedocs.io/en/latest/02-development-guide/01-experiment.html
  - MiroFish (top, on its critics' point): "Give them thousands of personas and you mostly get one opinion in a thousand costumes." https://www.reddit.com/r/BestGitHubRepos/comments/1x2cbk0/mirofish_a_simple_and_universal_swarm/pf7rf07/
  - UNVERIFIED: that no product read holds one population under two leaders; no page read shows it, and no product was run

## 9. Keep, clear and take away a conversation
- Exists on master: partial (ChatPanel.tsx lines 159 to 163 keep one thread a person in memory while the page stays open, and App.tsx lines 1697 to 1725 keep the panel mounted across tabs; a reload loses every conversation, and there is no clear, no copy and no download)
- Does: Switching person keeps each conversation, and a reload keeps them too, in this browser. A conversation is one visitor's: two visitors who ask the same person never see or shape each other's answers. A person's row says how many messages their conversation holds. Clear empties one conversation after asking once, in place. Copy puts the conversation on the clipboard as text and Download saves it as a Markdown file: the run, the person and colony, the notice, each question and answer, and the events each answer drew on with their turns. The copied text and the file begin with a line that says these are a simulated person's answers, so a quote cannot leave the page without it.
- Wanted by:
  - skeptical researcher: "Think of it like a fancy simulation. I come from computational statistics, so this is pretty common for us. Sure, it's informative under a massive set of assumptions. Are you comfortable with those? Have you validated them? Do you know them all?" https://www.reddit.com/r/UXResearch/comments/1j0gvrr/ux_researcher_or_pm_just_talk_to_multiple_ai/mfbn10g/
  - SIMULATED: skeptical researchers Helen Moreau ("a way to export and verify it") and Samira Qureshi ("an exportable log I can check"), research/reactions.md
  - none: keeping a conversation through a reload is built because the address reopens the same person (feature 11), and an empty conversation at a kept address would read as a loss
- Controls:
  - Copy: a key at the right of the head's first row, beside the name, where the conversation is 560 px wide or more; states rest, hover, focus, pressed, done ("Copied" for 2 seconds, announced), inactive with its reason while the conversation is empty.
  - Download: the second key of the same three; states rest, hover, focus, pressed, inactive with its reason while the conversation is empty.
  - Clear: the third; a press turns the three keys into "Clear this conversation with Erik?" with Clear it and Keep it; Escape and Keep it put the three back; states rest, hover, focus, pressed, asking, done ("Cleared.", announced), inactive with its reason while the conversation is empty.
  - Clear it and Keep it: the two keys of the question; states rest, hover, focus, pressed.
  - More (where the conversation is under 560 px wide): one key at the right of the head's row that opens a sheet with Copy, Download and Clear; states rest, hover, focus, pressed, open; the sheet fills the width, scrolls up and down only and closes by Escape, a press outside and its close key.
- States:
  - empty: a conversation with nothing asked: Copy, Download and Clear inactive, each saying "Nothing to copy", "Nothing to download" or "Nothing to clear" in its name.
  - loading: a kept conversation is drawn at once from this browser; nothing is fetched for it.
  - error: the clipboard refused: "Could not copy. Select the text, or download it." beside the warning glyph; this browser's storage is full or off: "This browser is not keeping conversations, so a reload starts them empty. Download one to keep it." beside the warning glyph, once, under the head.
  - offline: Copy, Download and Clear all work offline; a Clear made offline holds on the server too, since the next question carries the conversation's new id.
  - at a limit: a conversation holds at most 32 earlier messages or 32,768 bytes of them (feature 3); this browser keeps the latest 50 conversations of a run and lets the oldest go first.
  - signed out: the same for every visitor; a conversation is kept in this browser, and on the server only as that visitor's own session with the person, which no other visitor's question or answer can reach.
- Integration: the conversations through sessionStorage by run, colony and person, and the file written in the page. On the server each conversation is one visitor's, a server task: the pool keys a person's agent() session of @framers/agentos at ^0.21.6 by person, provider, key, run, leader and run state and by no visitor (chatAgentPoolKey, src/runtime/agents/chat-agents.ts lines 180 to 192), which holds while a run is one visitor's own and does not once the example run and saved runs answer for everyone on the host's key. The visitor's id the route already reads (readVisitorId, src/server/server-app.ts line 3987) joins what a session is keyed by, or one agent a person holds one session a visitor; either way nothing a visitor asks or is answered is written where another visitor's session, or the memory an agent shares, can read it, and where the library's session cannot keep that, it is work in AgentOS, released first. The pool holds 50 agents by default and lets the least recently used go (MAX_POOL_SIZE, line 168), so a conversation the server has let go, by an eviction, an idle time or a restart, is rebuilt from the history the request carries, which the route checks for size today and does not read (src/server/server-app.ts lines 3965 to 3980). Each conversation carries an id this browser makes, and the visitor's id and that id key the session. Clear gives the conversation a new id at once, offline too, so no later question reaches the cleared session, and when online it also asks the server to let that one session go; the server lets a session nobody reaches go at its idle time. clearPool drops every agent of a run today (src/runtime/agents/chat-agents.ts line 732)
- Words: "Copy" / "Copied" / "Download" / "Clear" / "Clear this conversation with Erik?" / "Clear it" / "Keep it" / "Cleared." / "More" / "2 messages" / "Nothing to copy" / "Nothing to download" / "Nothing to clear" / "Could not copy. Select the text, or download it." / "This browser is not keeping conversations, so a reload starts them empty. Download one to keep it."
- Layouts:
  - phone: the head's one row holds People, the name and More; More opens a sheet from the bottom edge that fills the width.
  - tablet: the conversation panel beside the 300 px list is under 560 px until the screen is 860 px wide, so the head's row holds the name and More; from 860 px the three keys.
  - desktop: Copy, Download and Clear as three keys at the right of the name, in the head's first row.
  - wide: the three keys at the right edge of the 760 px conversation, in line with the answers' right edge.
- Accessibility:
  - contrast: light the keys' words #1a1208 on #f0e6d2 14.95:1, key edge #6a5c44 on #f0e6d2 5.25:1, an inactive key's words #4a3e2c on #f0e6d2 8.41:1, the asking line #1a1208 on #f0e6d2 14.95:1, warning glyph #6b4700 on #f0e6d2 6.71:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark the keys' words #f5f0e4 on #0a0806 17.58:1, key edge #a89878 on #0a0806 7.07:1, an inactive key's words #d8ccb0 on #0a0806 12.55:1, the asking line #f5f0e4 on #0a0806 17.58:1, warning glyph #e8b44a on #0a0806 10.53:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: Clear's question takes focus on Keep it; Escape returns focus to Clear; after Clear it focus goes to the field.
  - target size: each key 44 px high at 320 px; in the sheet each row 48 px high.
  - reflow: at 320 px the head is one row of People, the name cut with an ellipsis and More; no sideways scroll.
  - text spacing: at 200 per cent text the three keys fold into More wherever they would leave the name under 120 px; nothing is cut.
  - motion: none: the row changes in place; the sheet appears at once under reduced motion.
  - names and roles: "Copied" and "Cleared." announced from a polite status region; an inactive key's name says why; More a button that says collapsed or expanded.
  - media: none: words alone.
  - errors: each failure written under the head beside the warning glyph and its cause, with its way forward.
- QA:
  1. Ask Erik two questions, choose Amara Osei, then Erik again -> Erik's conversation as it was, and "4 messages" on his row while another is chosen, 1,440 px, light and dark, any visitor
  2. Reload in the middle of a conversation -> the same person and the same conversation, 390 px and 1,440 px, light and dark, any visitor
  3. Press Clear -> "Clear this conversation with Erik?" with Clear it and Keep it, focus on Keep it; press Escape -> the three keys as before; press Clear, then Clear it -> an empty conversation with the notice and the three questions, and "Cleared." announced, 1,440 px, light and dark, any visitor
  4. Press Copy and paste into a text field -> the run, the person and colony, the notice, each question and answer, and each answer's events with their turns, 1,440 px, light and dark, any visitor
  5. Press Download -> a Markdown file named for the person and the run, holding the same, 1,280 px, light and dark, any visitor
  6. At 390 px and 768 px press More -> a sheet with Copy, Download and Clear that closes by Escape, a press outside and its close key, with focus back on More, light and dark, any visitor
  7. Open a conversation with nothing asked -> Copy, Download and Clear inactive, each name saying why, 1,440 px, light and dark, any visitor
  8. Refuse the clipboard on a stub -> "Could not copy. Select the text, or download it." beside the warning glyph, 1,440 px, light and dark, any visitor
  9. Load at 320, 360, 390, 430, 480 and 768 px -> the head's row is one row holding more than one control, light and dark, any visitor
  10. Turn storage off -> "This browser is not keeping conversations, so a reload starts them empty. Download one to keep it." once, and the conversation works, 1,440 px, light and dark, any visitor
  11. Go offline and press Copy, Download and Clear -> each works, 390 px, light and dark, any visitor
  12. In two browsers ask Erik Lindqvist of the example run on the host's key, the first telling him a word to remember -> the second browser's answer, and the session the stub received for it, hold none of the first browser's messages, 1,440 px, light and dark, two fresh visitors
  13. With the two browsers of step 12 press Clear and Clear it in the first -> the second browser's conversation stands, and its next answer follows its own earlier question, 1,440 px, light and dark, two fresh visitors
  14. Ask Erik a question, make the stub let his session go, then ask a follow-up -> the stub receives the earlier question and answer as history with the follow-up, and the conversation on screen is unchanged, 1,440 px, light and dark, any visitor
  15. Ask Erik a question, go offline, press Clear and Clear it, come back and ask another -> the stub receives the conversation's new id and no earlier message, and the answer holds nothing of the cleared conversation, 1,440 px, light and dark, any visitor
- Competitors:
  - EchoColony (top): "You can customize the tone of the conversation, delete messages, and export the full chat history." https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750
  - OASIS interviews (weak): "All interview data is stored in the trace table for later analysis" https://docs.oasis.camel-ai.org/cookbooks/twitter_interview
  - UNVERIFIED: whether the other products read keep a conversation through a reload; none was run

## 10. The free messages and the visitor's own key
- Exists on master: partial (src/server/server-app.ts lines 1094, 1100 and 1165 set 30 messages an hour an address, 500 an hour across the demo and 4 answers at once, and line 4054 skips the hourly limit for a request that carries the visitor's own key; the dashboard shows the server's own sentence as if the person had said it, "Chat rate limit exceeded. Maximum 30 messages per hour. Try again later.", ChatPanel.tsx line 429, with no time and no way forward, and nothing is said before the limit)
- Does: The screen says what talking costs before it matters. Under the field of a new conversation one quiet line says the hour's free messages and that no key is needed. From 5 left the line counts down. At the limit Send is inactive and one sentence says when sending opens again in the visitor's own time, that the limit is shared across their network, and that their own key in Settings lifts it now. With the visitor's own key in use the line says so. The demo-wide limit and the limit on answers at once each have their own sentence and way forward. Every figure is read from the server's answer, never typed into a sentence.
- Wanted by:
  - first-time visitor: "Why do I need to supply an API key to try their demo? Seems absurd" https://news.ycombinator.com/item?id=40868312
  - first-time visitor: "I appreciate the simplicity of a system that allows you to provide your own API key." https://news.ycombinator.com/item?id=40869680
  - SIMULATED: first-time visitors Colin Reyes and Aiko Tran and agent builder Noor Haddad could not tell whether talking is free or needs a key ("Nothing on the screen says whether starting a simulation is free, costs money, or requires an API key"), research/reactions.md
- Controls:
  - Add a key in Settings: a link in the limit's sentence; states rest, hover, focus, pressed.
  - Try again: a link at the end of the at-once sentence; states rest, hover, focus, pressed.
- States:
  - empty: a new conversation: "30 free messages an hour. No key needed." under the field, the figure the server's.
  - loading: the line is absent until the server's figures arrive, read when Chat opens and before any question, from a read that spends no message; it never shows a guessed number.
  - error: the figures did not arrive: the line is absent; the limit's own sentence comes with the server's refusal all the same.
  - offline: the last line read stays, with feature 3's offline sentence above it.
  - at a limit: from 5 left "5 free messages left this hour."; at the limit "You have used this hour's 30 free messages, which everyone on your network shares. You can send again at 4:05 PM PST, or add your own key in Settings and go on now." beside the warning glyph, with Send inactive and the field keeping what was typed; across the demo "Chat is busy across the demo this hour. Try again at 4:00 PM PST, or add your own key in Settings."; at once "Chat is answering as many people as it can. Try again in a moment." with Try again; the host's key refused: "Chat on the host's key is closed right now. Add your own key in Settings to talk."
  - signed out: the same for every visitor; the count belongs to the visitor's address, and with a key of their own the line reads "On your own key. No hourly limit."
- Integration: the limits through the rate limiter the route already runs (rateLimiter.consumeChat, src/server/server-app.ts line 4056: allowed, remaining, resetAt, limit) and the 429 answers it already sends: returning limit, remaining and resetAt with every answer, and before the first one from GET /rate-limit, which answers the run's and the compile's figures and not the chat's today (src/server/server-app.ts line 4260) and gains a chat entry read without spending a message, is a server task; the route's people are agent() sessions of @framers/agentos at ^0.21.6; the key itself is Settings' own field, never shown here
- Words: "30 free messages an hour. No key needed." / "5 free messages left this hour." / "You have used this hour's 30 free messages, which everyone on your network shares. You can send again at 4:05 PM PST, or add your own key in Settings and go on now." / "Add a key in Settings" / "Chat is busy across the demo this hour. Try again at 4:00 PM PST, or add your own key in Settings." / "Chat is answering as many people as it can. Try again in a moment." / "Try again" / "Chat on the host's key is closed right now. Add your own key in Settings to talk." / "On your own key. No hourly limit."
- Layouts:
  - phone: the line under the field's row, wrapping; at the limit the sentence stands above the field's row, the field keeping its words and Send inactive beside it.
  - tablet: one line under the field inside the conversation panel; the limit's sentence above the field's row, two or three lines.
  - desktop: one line under the field, at the conversation's left edge; the limit's sentence above the field's row.
  - wide: one line under the field inside the 760 px conversation; the limit's sentence above the field's row on one or two lines.
- Accessibility:
  - contrast: light the line #4a3e2c on #f0e6d2 8.41:1, the limit's sentence #1a1208 on #f0e6d2 14.95:1, warning glyph #6b4700 on #f0e6d2 6.71:1, link underline edge #6a5c44 on #f0e6d2 5.25:1, an inactive Send's words #4a3e2c on #f8f0e0 9.19:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark the line #d8ccb0 on #0a0806 12.55:1, the limit's sentence #f5f0e4 on #0a0806 17.58:1, warning glyph #e8b44a on #0a0806 10.53:1, link underline edge #a89878 on #0a0806 7.07:1, an inactive Send's words #d8ccb0 on #1c1915 10.99:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: at the limit focus stays in the field, which keeps its words; Add a key in Settings follows it in the tab order.
  - target size: Add a key in Settings and Try again 44 px tall at 320 px.
  - reflow: at 320 px the sentence wraps in one column above the field's row; no sideways scroll.
  - text spacing: at 200 per cent text the sentence wraps; nothing is cut.
  - motion: none: the count changes in place.
  - names and roles: the line and the limit's sentence in one polite status region, announced when they change; an inactive Send named "Send, off until 4:05 PM PST".
  - media: none: words alone.
  - errors: each limit written beside the field with its time and its way forward; the time is written by Intl.DateTimeFormat in the visitor's own zone, with the zone's short name.
- QA:
  1. Open a new conversation -> "30 free messages an hour. No key needed." under the field, the 30 read from GET /rate-limit before any question is sent, 390 px and 1,440 px, light and dark, a fresh visitor
  2. Send the 25th message of an hour on a stub -> "5 free messages left this hour."; the 26th -> 4, 1,280 px, light and dark, any visitor
  3. Send the 31st -> "You have used this hour's 30 free messages, which everyone on your network shares. You can send again at ..." in the visitor's own zone with the zone's short name, above the field's row, Send inactive, the typed words kept in the field, 390 px, 768 px and 1,440 px, light and dark, any visitor
  4. Press "Add a key in Settings" -> Settings; add a key and come back -> "On your own key. No hourly limit." and Send active, 1,440 px, light and dark, own key
  5. Make the stub answer the demo-wide limit -> "Chat is busy across the demo this hour. Try again at ..., or add your own key in Settings.", 1,440 px, light and dark, any visitor
  6. Make the stub answer that it is at its most answers at once -> "Chat is answering as many people as it can. Try again in a moment." with Try again, 1,440 px, light and dark, any visitor
  7. Make the stub refuse the host's key -> "Chat on the host's key is closed right now. Add your own key in Settings to talk.", 1,440 px, light and dark, any visitor
  8. Change the server's hourly limit to 10 on a stub -> every sentence says 10; no sentence holds a typed 30, 1,440 px, light and dark, any visitor
  9. Reach the limit with a screen reader on -> the sentence announced once, Send named "Send, off until ...", 1,440 px, light and dark, any visitor
  10. Search the conversation for the server's own sentences -> no "Chat rate limit exceeded", no "Too many concurrent chat requests", 1,440 px, light and dark, any visitor
  11. Go offline with the line shown -> the last line read stays under the field, 390 px, light and dark, any visitor
- Competitors:
  - Synthetic Users (top): "Plans start at $12,500/year" and "$40 to $63" a typical interview, read 2026-12-06 https://www.syntheticusers.com/pricing
  - MiroFish (top): free on the person's own key, `LLM_API_KEY=your_api_key` https://github.com/666ghj/MiroFish
  - EchoColony (top): its page recommends "a free desktop app that provides both AI text and voice without needing API keys or technical setup" https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750

## 11. The address, and a person's name as a link
- Exists on master: partial (Visualization's person card writes #chat=Name and opens Chat, src/dashboard/src/components/viz/grid/ClickPopover.tsx lines 259 to 266 and App.tsx lines 888 to 893, read in ChatPanel.tsx line 330: the link holds a name, so two people who share one cannot be told apart, and neither the colony nor the run is in it; a person's name on Watch and in Reports is plain words; no named event is sent from inside Chat, src/analytics/first-screen-events.ts line 34 counting the tab change alone)
- Does: The run, the colony and the person live in the address (run, colony and agent), so a reload, the back key and a shared link reopen the same person. Wherever the product names a person of the run, on Watch's event cards, in Reports and on Visualization's person card, the name is a link that opens Chat with that person chosen in that colony. Choosing a person, sending a message and opening an answer's events each send a named event with fixed values and no typed word. The guides that describe Chat (docs/COOKBOOK.md's dashboard section, docs/HTTP_API.md and the /chat row of docs/ARCHITECTURE.md) change in the same pull request as the build.
- Wanted by:
  - agent builder: "replay is still basically unsolved. would love a proper step-through debugger for agent runs." https://www.reddit.com/r/LocalLLaMA/comments/1rgwyqi/agent_debugging_is_a_mess_am_i_the_only_one/o7uyr0u/
  - SIMULATED: skeptical researcher Jonah Pike, who left Chat for Run to find a way in, and run watcher Dev Marsh, who went to Library and Run for the same reason, research/reactions.md
  - none: the address is built because the spec asks that a reload and a shared link reopen the same conversation
- Controls:
  - Talk with Erik: a person's name as a link on Watch's event cards, in Reports and on Visualization's person card; states rest, hover, focus, pressed.
  - the address: /sim?tab=chat&run=example&colony=1&agent=the person's id; the back key returns to the person chosen before.
- States:
  - empty: an address with a run and no person: the list with nobody chosen (feature 2's first screen).
  - loading: the person named in the address is chosen as soon as the run's people arrive; until then their conversation's place shows outlined rows.
  - error: an agent value that is not in the run: "That person is not in this run." beside the warning glyph above the list, with nobody chosen and the list to choose from; a run value the server does not hold: feature 2's sentences.
  - offline: an address opened offline shows what this browser kept of that conversation, with feature 3's offline sentence.
  - at a limit: none of its own: the address is never longer than the run, colony and agent values.
  - signed out: the same for every visitor; a shared link opens the same person for anyone, and each visitor's conversation is their own.
- Integration: the address through the dashboard's own tab and query handling (src/dashboard/src/App.tsx); the named events through sendEvent and the fixed list of events in src/analytics/first-screen-events.ts, each declared as rule(false, fields) like tab_change (line 34), so it goes to the site's own count under the count purpose and to Google Analytics 4 and PostHog under the measure purpose (deliverEvent, src/dashboard/src/analytics/send.ts lines 39 to 71) and its name never goes to a recording: chat_open (from: tab, address, link; once a page load, the first time Chat shows), chat_person_choose (from: list, grid, find, start, colony, link, watch, reports, viz), chat_message_send (how: typed, question; turn: first, later), chat_answer (result: answered, stopped, failed, limit_visitor, limit_demo, busy), chat_source_follow (where: spine, under, more); the page keeps the mask the server puts on its body for recordings (data-clarity-mask, src/server/site-analytics.ts line 149), so no typed question and no answer is recorded as text; none through an AgentOS module
- Words: "Talk with Erik" / "That person is not in this run."
- Layouts:
  - phone: a link from Watch or Reports opens the conversation as the whole screen, with People leading back to the list.
  - tablet: the link opens the 300 px list with the person's row scrolled into view and marked, the conversation in its panel beside it.
  - desktop: the list with the person's row in view and the conversation with that person's turn spine beside the messages.
  - wide: at 1,440 px the person's row marked at the left and, in the conversation, their spine and messages side by side.
- Accessibility:
  - contrast: light a name as a link #1a1208 on #f0e6d2 14.95:1, link underline edge #6a5c44 on #f0e6d2 5.25:1, the not-in-this-run sentence #1a1208 on #f3eada 15.51:1, warning glyph #6b4700 on #f3eada 6.96:1, focus ring #6b4700 on #f0e6d2 6.71:1; dark a name as a link #f5f0e4 on #0a0806 17.58:1, link underline edge #a89878 on #0a0806 7.07:1, the not-in-this-run sentence #f5f0e4 on #14110e 16.54:1, warning glyph #e8b44a on #14110e 9.91:1, focus ring #e8b44a on #0a0806 10.53:1
  - focus: arriving by a link puts focus on the message field, with the person's row marked in the list.
  - target size: under 600 px a linked name's press area is 44 px tall, reaching above and below its line, and where two linked names would fall within 44 px of each other they stand as a row of links under the text; from 600 px a name inside running text is 24 px tall or more.
  - reflow: at 320 px the link opens the conversation as the whole screen; no sideways scroll.
  - text spacing: at 200 per cent text a linked name wraps with its text; nothing is cut.
  - motion: none: the tab changes at once.
  - names and roles: each link named "Talk with Erik Lindqvist in Aria Chen's colony"; the page's title names the person ("Erik Lindqvist, Chat, Paracosm").
  - media: none: words alone.
  - errors: an address that names nobody says so above the list, beside the warning glyph, and offers the list.
- QA:
  1. Choose Erik Lindqvist in Aria Chen's colony of the example run -> the address holds tab=chat, run=example, colony=1 and his agent value; reload -> the same person and conversation, 390 px and 1,440 px, light and dark, any visitor
  2. Open that address in another browser -> the same person chosen, an empty conversation of that visitor's own, 1,440 px, light and dark, a fresh visitor
  3. Choose a second person, then press the back key -> the first person, 1,280 px, light and dark, any visitor
  4. On Watch press a person's name on an event card -> Chat with that person chosen in that colony, focus on the field, 390 px, 768 px and 1,440 px, light and dark, any visitor
  5. In Reports press a person's name -> Chat with that person chosen, 1,440 px, light and dark, any visitor
  6. On Visualization open a person's card and press Talk with Erik -> Chat with that person chosen by id; open an old #chat=Erik%20Lindqvist link -> the same person, 1,440 px, light and dark, any visitor
  7. Open an address whose agent value is not in the run -> "That person is not in this run." beside the warning glyph above the list, nobody chosen, 1,440 px, light and dark, any visitor
  8. Open an address with run=example and no agent -> the first screen with nobody chosen and three people to start with, 390 px and 1,280 px, light and dark, a fresh visitor
  9. Open a person's address while the run's people are throttled on a stub -> outlined rows in the conversation's place, then that person chosen, 768 px, light and dark, any visitor
  10. Open a kept conversation's address offline -> the kept conversation with "You are offline. Your question is kept and sends when you are back." on a send, 390 px, light and dark, any visitor
  11. Open /sim?tab=chat, choose a person, send a typed message, press a question and press an event's link to Watch with the count allowed -> chat_open with from address once, chat_person_choose, chat_message_send twice with how typed and question, chat_answer and chat_source_follow, each with fixed values and no name, id or typed word, 1,440 px, light and dark, a visitor who allowed the count
  12. Do the same having refused the count -> no event is sent, 1,440 px, light and dark, a visitor who refused the count
  13. At 390 px measure a linked name on a Watch event card -> a press area 44 px tall, light and dark, any visitor
  14. On the consent test server, having allowed measurement and recordings, choose a person, send a question and open an answer's events -> Google Analytics and PostHog receive the named events with their fixed values and /sim as the page, the recording tool receives no event name from Chat, the body carries data-clarity-mask, and no request to a vendor holds the question, the answer, a name or an id, 1,440 px, light and dark, a visitor who allowed measurement and recordings
- Competitors:
  - EchoColony (top): the person is opened from where they are seen, "a new button when selecting a colonist" https://steamcommunity.com/sharedfiles/filedetails/?id=3463505750
  - UNVERIFIED: whether any product read gives a conversation with one simulated person an address that can be shared; none of the pages read shows one

## Not taken
- Talking with a leader: this round's spec lists the run's people; a leader's orders and decisions are read on Watch and in Reports, and none of the 12 simulated people asked for it. Reopen when a leader's record can be given to the model as a person's turns are.
- A reporter that answers for the whole run (MiroFish's ReportAgent, https://github.com/666ghj/MiroFish): Reports holds the run's verdict; this screen keeps to the people.
- The same question to many people at once (AgentSociety's surveys, Synthetic Users' interviews at scale): outside this screen's job, a tool of its own with its own cost; feature 8 asks one person under two leaders.
- Follow-up questions written by a model after each answer (Synthetic Users' "Iterative follow-up questions"): each would cost a model call and could name an event that did not happen; the rule-built questions return after each answer (feature 6).
- A tone setting for the conversation (EchoColony): the person's voice comes from their own record, and a setting would let the visitor write it.
- A tag filter over a person's memories (RimTalk Expand Memory's "tag-based memory system"): the turn spine is ordered by turn and holds at most 100 entries, and an answer's own events are one press away; a filter would add a control no reader of 6 turns needs.
- The six trait scores as a standing panel beside the conversation: nobody of the 12 simulated people asked for them and the earlier drawing that led with them read as a contacts, messages and profile layout; they fold under About (feature 4).
- Editing or deleting a single message (EchoColony's "delete messages"): Clear empties a conversation, and an edited question would stop matching its answer.
- Portraits, voices and a mood shown in colour: the screen is a tool for reading a run; the mood stays in the person's own words at each turn.
