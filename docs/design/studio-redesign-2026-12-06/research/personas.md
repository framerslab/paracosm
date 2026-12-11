# Personas: who Studio's scenario creator is for

Round: Studio's Author tab (`/sim?tab=studio`), 2026-12-06 round, researched 2026-12-08. Product: Paracosm, an agent swarm simulation engine. A scenario is the file a run plays: its world, its people and departments, its leaders and what it measures. This tab is where a visitor makes and edits that file.

How this file was made. Every quote is a real person's public words, found with search tools (Firecrawl search and Serper, reranked; Tavily answered that its plan's limit was reached on every query) on 2026-12-08 and then read at its source: Reddit threads whole through the public archives, Hacker News threads through their public record, review pages as scraped pages. Each quote carries its link and the day it was written, or says that the day was not read. Names of posters are left out; the link identifies the comment. A want with no quote is marked ASSUMED and decides nothing.

**Where the quotes come from, said plainly.** Paracosm's own visitors have written nothing public about making a scenario that this round could find, and almost nobody reaches this tab (`analytics.md`). So the quotes are from people doing the same job in tools next to this one: a config file that a tool runs, edited in a form or as text (Home Assistant's automations, VS Code's settings); a simulation's scenario made before a run (RimWorld's scenario editor, AnyLogic); a character or a prompt kept as a file (SillyTavern's cards, AI Dungeon's scenarios). Each quote says which tool it was said of. None was said of Paracosm.

The product's six personas are in the Chat round's file (`../../chat-redesign-2026-12-06/research/personas.md`): the run watcher, the first-time visitor, the agent builder, the skeptical researcher, the colony-sim player and the team lead who pays. Four are named for this screen: the agent builder, the skeptical researcher, the first-time visitor and the colony-sim player. The run watcher and the team lead who pays meet a scenario on Run and in Reports, and arrive here through "Edit this scenario".

## 1. The agent builder (named for this screen)

A developer who runs agents and wants their what-if as a file in a repository: something to diff, to hand to a script and to run again next month. They can write JSON and would rather not.

- **Job, in their words:** "load it from automated processes to deploy and backup on git" (quote 3).
- **Tool today:** their own editor and a JSON or YAML file in a repository; in the tools quoted, a form for the quick change and the file for the bulk one.
- **The first five things they look for:** the file itself, whole (quotes 3 and 4); the form and the file as two views of one thing, each following the other (quote 2); a check that says what is wrong before a run (quotes 6 and 7); where they are in a long file (quotes 8 and 9); the browser's own keys left alone (quote 10).
- **What makes them leave in five minutes:** a form that cannot do what the file can (quote 5); a long file with no structure beside it (quote 8); an editor that takes a learned key for itself (quote 10). That these make them leave is ASSUMED: the quotes name the fault, not a departure.
- **What they would pay for:** ASSUMED: runs on their own key of a scenario they keep in their own repository (no quote speaks of paying).
- **Their words:** file, sync, git, backup, copy and paste, validate, docs.

Quotes:
1. "Personally, I'm fairly comfortable with YAML due to work, but I can't be bothered writing it for what is supposed to be my hobby, so I just use the UI for almost everything." (of Home Assistant's automations, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/niqx19r/
2. "Ui and yaml should be synced. In other words if I create in yaml I can see in ui and vice-versa" (of Home Assistant, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/nir01dk/
3. "having it in yaml means I can load it from automated processes to deploy and backup on git." (of Home Assistant, r/homeassistant, 2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/monos2p/
4. "Its much faster to change all the text than clicking them one by one" (of Home Assistant, r/homeassistant, 2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/monr468/
5. "UI for basic just work type automations. YAML when I want things to do much more complex and unique things which I wouldn't necessarily expect the devs to add UI for." (of Home Assistant, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/niqvf72/
6. "The problem with relying on AI is that you don't know if it has done something stupid unless you're already knowledgeable in the area." (of a config an assistant wrote, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/niqx19r/
7. "I have never seen a JSON config file that doesn't require reading external documentations." (of JSON config files, Hacker News, 2019-04-13) https://news.ycombinator.com/item?id=19654048
8. "json sucks once you cross over 50 lines." (of JSON config files, Hacker News, 2019-04-13) https://news.ycombinator.com/item?id=19655053
9. "Maybe it's editor fault - I just don't know where I am, in which object, array or what." (of YAML in Home Assistant's editor, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/niqw0xz/
10. "Don't play with learned behavior." (of an editor that took the copy key for itself, r/homeassistant, 2025-09-09) https://www.reddit.com/r/homeassistant/comments/1nc67sf/the_new_automation_editor_feels_rushed/nd7su10/
11. "The version control is way better then just zip backups an UI editing." (of Home Assistant, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/niry448/

People:
- **Tomás Rey**, keeps scenario files in a repository beside his agent code and reviews every change as a diff. HEXACO: honestyHumility 0.70, emotionality 0.30, extraversion 0.30, agreeableness 0.50, conscientiousness 0.90, openness 0.50.
- **Nadia Haddad**, a weekend builder who found Paracosm through its README and wants Mars turned into her own world in ten minutes. HEXACO: 0.50, 0.35, 0.65, 0.55, 0.30, 0.90.
- **Wen Li**, has a demo tomorrow morning and a half-edited scenario open in a tab tonight. HEXACO: 0.60, 0.85, 0.40, 0.55, 0.70, 0.45.

## 2. The skeptical researcher (named for this screen)

Someone who studies or teaches with simulations and has to say exactly what a run assumed: what it started from, what it measured and under which seed. They read a file; many of them do not write one.

- **Job, in their words:** "simulation all sorts of business scenarios in my research and teaching" (quote 1).
- **Tool today:** a simulation tool's experiment screen (AnyLogic in the reviews read) or a table of parameters beside the model; a written description of the model for the paper.
- **The first five things they look for:** every starting value and its unit in one place (quote 5); the rule a value must keep, said in words (quotes 2 and 6); help reachable from the field in question (quotes 3 and 4); the whole description as something to attach to a paper (quote 5); an example to start from (quote 7).
- **What makes them leave in five minutes:** an error they cannot interpret (quote 2); documentation that is somewhere else and hard to search (quotes 3 and 4). That these make them leave is ASSUMED.
- **What they would pay for:** ASSUMED: nothing in the quotes speaks of paying for a scenario editor; one reviewer calls a tool's training "very expensive" for universities (quote 4).
- **Their words:** scenario, experiment, parameters, initialization, replication, documentation.

Quotes:
1. "It allows me to simulation all sorts of business scenarios in my research and teaching." (a review of AnyLogic, Software Advice, day not read) https://www.softwareadvice.com/simulation/anylogic-profile/reviews/
2. "The learning curve can be quite steep for beginners, especially if you don’t have prior experience with simulation or Java. Some documentation could be clearer, and error messages were sometimes hard to interpret." (a review of AnyLogic, Software Advice, May 2025) https://www.softwareadvice.com/simulation/anylogic-profile/reviews/
3. "The help functionality could be improved. It was difficult to find information online, although public forums were helpful. The help menu was not very clear or easy to use." (a review of AnyLogic, Software Advice, day not read) https://www.softwareadvice.com/simulation/anylogic-profile/reviews/
4. "Learning the software is very challenging, and the lack of resources and very expensive training offers is definitely intolerable for the academic sector." (a review of AnyLogic, Software Advice, day not read) https://www.softwareadvice.com/simulation/anylogic-profile/reviews/
5. "Incomplete descriptions violate the central requirement of science that materials and methods must be specified in sufficient detail to allow replication of results." (the ODD protocol's authors on describing agent-based models, 2020; a standard of the field, not a user's post) https://bio.uib.no/te/papers/Grimm_2020_The_ODD_protocol_for_describing_agent-based.pdf
6. "figuring out how I can change it often isn’t clear at all" (of a config file's settings, Hacker News, 2019-04-13) https://news.ycombinator.com/item?id=19654176
7. "I'm ok with writing YAML myself, but I need examples as I don't deal with it daily and easily forget stuff." (of Home Assistant, by a commenter who gives their trade as design, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/nirhh34/

People:
- **Dr. Ifeoma Chukwu**, a computational social scientist who must attach the scenario to a paper's supplement by the end of the month. HEXACO: 0.90, 0.45, 0.40, 0.60, 0.90, 0.60.
- **Lukas Brandt**, a policy analyst exploring a what-if for a briefing; reads JSON, does not write it. HEXACO: 0.60, 0.40, 0.60, 0.65, 0.40, 0.85.
- **Mirela Popescu**, a methods reviewer asked whether a simulated result can be believed at all. HEXACO: 0.75, 0.80, 0.30, 0.30, 0.75, 0.40.

## 3. The first-time visitor (named for this screen)

Someone who watched the Mars Genesis run from a link and wants one of their own. They have never seen the scenario file and do not know there is one.

- **Job, in their words:** "go through each field and write your character exactly like you want" (quote 3, said to a newcomer by someone helping them).
- **Tool today:** the Run tab's scenario picker and its brief box; in the tools quoted, a form.
- **The first five things they look for:** a form with every option in view (quotes 1 and 2); somewhere to start that is not empty (quotes 4 and 5); the result shown before anything is spent (quote 6); the form back when they land in the code by mistake (quote 7); a way to do it on a phone (quote 8).
- **What makes them leave in five minutes:** landing in a file with no way back to the form (quote 7); not knowing where to start (quote 4). That these make them leave is ASSUMED.
- **What they would pay for:** ASSUMED: a free first scenario decides whether they come back with a key (no quote speaks of paying).
- **Their words:** fields, options, UI, where to start, see what's happening.

Quotes:
1. "Now I build all of my automations in the UI (as it validates and you can see all of the options)." (of Home Assistant, r/homeassistant, 2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/momod0a/
2. "I use the UI. Life is too short to be doing everything in files." (of Home Assistant, r/homeassistant, 2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/momoq0l/
3. "go through each field and write your character exactly like you want" (of SillyTavern's character editor, r/SillyTavernAI, 2024-09-27) https://www.reddit.com/r/SillyTavernAI/comments/1fqx295/what_is_the_easiest_way_to_create_a_character_as/lp8r25u/
4. "We have no idea where to start or how to finish this thing" (of making a character as a JSON file, r/SillyTavernAI, 2024-09-28) https://www.reddit.com/r/SillyTavernAI/comments/1fqx295/what_is_the_easiest_way_to_create_a_character_as/lp9s6ms/
5. "User friendly UI all the way. But leave the option to write/edit YAML for power users." (of Home Assistant, r/homeassistant, 2025-10-10) https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/nirhh34/
6. "Create automation by pasting the code in the YAML, then switch to UI to see what's happening and in what order, and to edit." (of Home Assistant, r/homeassistant, 2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/mony5l8/
7. "instead of Settings UI to show up, it's showing a JSON file how can I bring back the old UI." (of VS Code's settings, r/vscode, 2020-03-14) https://www.reddit.com/r/vscode/comments/fillp5/how_can_i_bring_back_classic_settings_ui_not_json/
8. "It's an even worse experience on mobile via the companion app. That's what I primarily use in editing my automations." (of Home Assistant's 2025 editor, r/homeassistant, 2025-09-09) https://www.reddit.com/r/homeassistant/comments/1nc67sf/the_new_automation_editor_feels_rushed/nd6wrtm/

People:
- **Jonah Whitfield**, came from a forum link, watched the Mars run end and wants "my own" before lunch is over. HEXACO: 0.50, 0.35, 0.70, 0.55, 0.30, 0.80.
- **Aiko Mori**, a product manager who reads every label before pressing anything and has one free run today. HEXACO: 0.70, 0.50, 0.45, 0.60, 0.85, 0.40.
- **Carla Mendes**, on a phone on a train, afraid of breaking something or being charged. HEXACO: 0.65, 0.85, 0.40, 0.65, 0.55, 0.45.

## 4. The colony-sim player (named for this screen)

Someone who plays colony games and makes their own starting scenarios for them, usually by changing one that exists.

- **Job, in their words:** "I make a new custom scenario for each playthrough although occasionally it may be a minor tweak." (quote 1).
- **Tool today:** a game's scenario editor (RimWorld's in the threads read) and, when that fails them, the scenario's file opened in a text editor.
- **The first five things they look for:** an existing scenario to copy (quotes 2 and 3); the few things they tweak, easy to reach (quotes 1 and 4); their own scenarios listed apart from the rest (quote 7); a way to hand a scenario to someone (quote 8); no question about saving what is saved (quote 6).
- **What makes them leave in five minutes:** an editor that is more effort than the cheat it replaces (quotes 4 and 5). That they leave is in their words: one skips the editor and uses the game's developer mode instead (quote 5).
- **What they would pay for:** ASSUMED: no quote speaks of paying; a player-made replacement editor was welcomed (quote 4, said under its release).
- **Their words:** scenario, custom, tweak, start, copy, unique name, share.

Quotes:
1. "I make a new custom scenario for each playthrough although occasionally it may be a minor tweak." (of RimWorld, r/RimWorld, 2021-02-13) https://www.reddit.com/r/RimWorld/comments/limnpr/does_anyone_else_make_custom_scenarios_for_their/gn55ecm/
2. "Outside the game, take an existing scenario, copy it, then edit the internals. Make sure you give it a unique name." (of RimWorld, r/RimWorld, 2025-12-01) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrp1fqf/
3. "I do a lot of minor tweaks using them." (of RimWorld's scenarios, r/RimWorld, 2021-02-13) https://www.reddit.com/r/RimWorld/comments/limnpr/does_anyone_else_make_custom_scenarios_for_their/gn4jtq4/
4. "I often want to edit scenarios but it always feels like a lot of effort." (of RimWorld's scenario editor, under the release of a player-made one, r/RimWorld, 2026-06-27) https://www.reddit.com/r/RimWorld/comments/1uhcgnx/playwright_custom_scenario_editor/ou6v5tt/
5. "I usually just devmode stuff in when I start a game instead of wading through the edit scenario page." (of RimWorld, r/RimWorld, 2025-11-30) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrmhk3q/
6. "There's also the fact that it'll ask if you want to save the scenario even if you've already saved the scenario." (of RimWorld, r/RimWorld, 2025-12-01) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrn8rhs/
7. "Any scenarios generated with Playwright will show up under the custom scenarios list, so you'll still have to scroll down a bit to find your own if you have that many mods." (the maker of a RimWorld scenario editor, r/RimWorld, 2026-06-28) https://www.reddit.com/r/RimWorld/comments/1uhcgnx/playwright_custom_scenario_editor/ou83co5/
8. "I guess if you wanna share starting scenarios, it's there for that." (of RimWorld, r/RimWorld, 2025-11-30) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrkbqoh/
9. "I could never get custom scenarios to work exactly right." (of RimWorld, r/RimWorld, 2026-06-27) https://www.reddit.com/r/RimWorld/comments/1uhcgnx/playwright_custom_scenario_editor/ou7qtdi/
10. "I like that I can edit a scenario without it going live immediately." (of AI Dungeon's publishing, r/AIDungeon, 2026-03-17) https://www.reddit.com/r/AIDungeon/comments/1rwk4pj/thoughts_on_the_publishing_system/ob0kio7/

People:
- **Bram de Vries**, makes a new RimWorld start for every game and has just watched a Mars run end badly. HEXACO: 0.50, 0.40, 0.55, 0.60, 0.40, 0.90.
- **Sophie Tremblay**, edits mod files by hand and expects an error to name the thing and the line. HEXACO: 0.65, 0.45, 0.35, 0.45, 0.90, 0.50.
- **Mateus Oliveira**, streams colony games and wants a link his viewers can press to play the same start. HEXACO: 0.40, 0.30, 0.90, 0.25, 0.45, 0.70.

## What every persona shares

- **The form and the file are one thing with two faces.** The builder asks for them synced (persona 1, quote 2), the newcomer reads a pasted file through the form (persona 3, quote 6), and the player drops to the file when the editor fails (persona 4, quote 2). No quote asks for one without the other, and several ask for both (persona 1, quote 5; persona 3, quote 5).
- **Start from something that exists.** An existing scenario copied under its own name (persona 4, quotes 2 and 3), an example (persona 2, quote 7), anything but "no idea where to start" (persona 3, quote 4).
- **Say what is wrong, where.** Errors that are hard to interpret (persona 2, quote 2), a config whose faults show only to someone who already knows (persona 1, quote 6), settings nobody can find how to change (persona 2, quote 6).
- **Do not lose or question their work.** A save question asked of saved work (persona 4, quote 6); and, of another editor, hours lost with no autosave: "there's NO "auto save" for new post, and once again, I've lost HOURS of work after clicking away to edit something else!" (of Substack's editor, r/Substack, 2024-05-12) https://www.reddit.com/r/Substack/comments/1cpvfs8/no_auto_save_lost_post_again_after_hours_of/

## Wants with no quote behind them

Each is ASSUMED and decides nothing on its own; the feature list says where it relies on one.

- That anyone wants to write a scenario's JSON inside the dashboard, where their own editor is a window away. The quotes show people using a product's built-in file view for quick changes (persona 1, quote 1; and "it’s just way faster than opening up vscode on my pc for a lot of quick fixes and tweaks", of Home Assistant, r/homeassistant, 2025-04-24, https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/mopdbtk/), which is the nearest evidence; none was said of Paracosm.
- That a researcher wants a link as well as a file.
- That a player wants to compare two leaders' traits side by side before a run.
- That a visitor on a phone will edit a scenario at all, beyond one person who says the phone is where they edit automations (persona 3, quote 8).

## Limits

These are public posts by people who chose to write, and they over-represent the vocal and the technical. They were said of other tools. The researcher's quotes are four reviews of one tool and one standard of the field; no post by a researcher about writing a simulation's scenario file was found in the queries run (`citation-check.md` lists the queries and what each returned). No session with a real visitor was run. Where Paracosm's own visitors say otherwise, their words outrank this file.
