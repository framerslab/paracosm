# Competitors: where a person makes and edits a file a tool runs

Round: Studio's Author tab (`/sim?tab=studio`), 2026-12-06 round, researched 2026-12-08. The job compared: turn a what-if into a file a simulation runs, in a form or as text, check it, see what it becomes, keep it, run it and hand it on.

Every claim carries the link of the page or thread read with the search tools and the day it was written or read. A claim that no page read in this run supports is marked UNVERIFIED and decides nothing. Lines marked "read 2026-12-03" were read with the same tools five days earlier for the Settings and Studio round and were not read again; `citation-check.md` says which. Nothing here is a claim about how any product is built inside.

## How the products were chosen

No ranking of "scenario editors" exists that this round could find. The top products are the ones the personas' own threads name, each the most used tool of its kind in those threads: a form beside a file (Home Assistant, VS Code), a checked file (VS Code, Swagger's editor, JSON Editor Online), a scenario made before a run (RimWorld, AnyLogic, AgentSociety). The weak ones are tools or patterns their own users fault in public for the same job: a file refused with no word on why, a config checked only when the server starts, a form generated from a schema, a desktop code editor on a phone, an editor players route around, a prompt with no file behind it. "Top" and "weak" are of the job on this screen, never of the product as a whole: RimWorld is the most played game of its kind and its scenario editor is called "nigh unusable" by its own players.

## Top products

### Home Assistant's automation editor (a form and its YAML, one automation)

- **What it does well, in its users' words.** The form checks and shows every option: "Now I build all of my automations in the UI (as it validates and you can see all of the options)." (2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/momod0a/ . The form and the file are two views a person moves between: "I go back and forth as needed." (2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/moogf3f/ ; "You can edit yaml in the UI though, it just switches the block to a code block." (2025-04-24) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/mopdbtk/ . A pasted file becomes readable steps: "then switch to UI to see what's happening and in what order, and to edit" (2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/mony5l8/ .
- **What it does badly, in its users' words.** The form cannot do everything the file can: "there are lots of things you can’t do with the UI. Anything involving templates requires dropping into YAML." (the same comment as "back and forth", 2025-04-23) https://www.reddit.com/r/homeassistant/comments/1k62ucu/do_you_edit_your_automations_in_yaml_or_the_ui/moogf3f/ . Its 2025 redesign took the copy key for itself and moved actions a press away: "Hijacking the Copy shortcut must be the most idiotic thing I've ever seen from Home Assistant." (2025-09-09) https://www.reddit.com/r/homeassistant/comments/1nc67sf/the_new_automation_editor_feels_rushed/nd6yi0n/ ; "The new UI design adds soooo many clicks." (2025-09-09) https://www.reddit.com/r/homeassistant/comments/1nc67sf/the_new_automation_editor_feels_rushed/nd710gf/ ; the thread's own post, 355 points: "Clicking Save closes details." https://www.reddit.com/r/homeassistant/comments/1nc67sf/the_new_automation_editor_feels_rushed/ . On a phone it is worse: "It's an even worse experience on mobile via the companion app." (2025-09-09) https://www.reddit.com/r/homeassistant/comments/1nc67sf/the_new_automation_editor_feels_rushed/nd6wrtm/
- **Price for this job:** free and open source; UNVERIFIED in this run beyond its users' threads.
- **The one thing to learn:** two views of one thing, moved between without loss, the form first.
- **The one thing not to copy:** one view at a time. Its users ask for both in step ("Ui and yaml should be synced", 2025-10-10, https://www.reddit.com/r/homeassistant/comments/1o2w7vk/do_you_prefer_your_automations_on_yaml_or_ui_why/nir01dk/).

### VS Code (a settings form and its JSON; JSON checked against a schema)

- **What it does well.** It checks JSON against a schema as a person types: "We also perform structural and value verification based on an associated JSON schema giving you red squiggles." http://code.visualstudio.com/docs/languages/json (read 2026-12-03). A person can point it at a schema of their own: "VS Code also lets you map any filename glob to a JSON schema." (Hacker News, 2019-04-13) https://news.ycombinator.com/item?id=19654192
- **What it does badly, in its users' words.** The two settings editors are far enough apart to lose people: "instead of Settings UI to show up, it's showing a JSON file how can I bring back the old UI." (2020-03-14) https://www.reddit.com/r/vscode/comments/fillp5/how_can_i_bring_back_classic_settings_ui_not_json/ ; and the JSON shows only what was changed, so the form's many settings seem gone: "I see only a single JSON file, where previously in the settings UI there were tons of settings." (2021-06-03) https://www.reddit.com/r/vscode/comments/nrkh8s/changed_to_json_from_ui_for_settings_editor_where/
- **Price for this job:** free; UNVERIFIED in this run.
- **The one thing to learn:** name the schema in force, and let a person's own editor use it.
- **The one thing not to copy:** a switch between the two editors that is a setting or a small glyph; a person who lands in the wrong one cannot find the way back.

### Swagger's editor (an API file with a list of its problems)

- **What it does well.** Problems are a list under the editor, and a press goes to the line: "As you type, Swagger Studio automatically validates your API definition and shows any errors or warnings ... To see the error list, expand the validation bar at the bottom of the editor. Click an error message to jump to the line that triggered this error." https://app.swaggerhub.com/help/ui/editor (read 2026-12-03)
- **What it does badly:** UNVERIFIED: no complaint of its users was read in this run.
- **The one thing to learn:** the list, the line and the press that goes there.
- **The one thing not to copy:** a list shut at rest behind a bar. A problem that blocks Save should not need opening.

### JSON Editor Online (text and structure of one JSON document)

- **What it does well.** One page for the whole of the work on a JSON file: "Use it to view, edit, format, repair, compare, query, transform, validate, and share your JSON data." https://jsoneditoronline.org/ (found again 2026-12-08)
- **What it does badly:** UNVERIFIED: no complaint of its users was read in this run.
- **The one thing to learn:** Format, Copy and a share link stand beside the text, each one press.
- **The one thing not to copy:** a general tree for any JSON. This screen knows its file, so its second view is a form in a run's order, not a tree of keys.

### RimWorld's scenario editor (a scenario made before a game; the most named in the players' threads)

- **What it does well, in its players' words.** Scenarios are things players make often and hand on: "I make a new custom scenario for each playthrough although occasionally it may be a minor tweak." (2021-02-13) https://www.reddit.com/r/RimWorld/comments/limnpr/does_anyone_else_make_custom_scenarios_for_their/gn55ecm/ ; "I guess if you wanna share starting scenarios, it's there for that." (2025-11-30) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrkbqoh/
- **What it does badly, in its players' words.** "the scenario editor is frankly nigh unusable" (the post, 133 points, 2025-11-30) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/ ; players go round it, "I usually just devmode stuff in when I start a game instead of wading through the edit scenario page." (2025-11-30) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrmhk3q/ , or open the file, "Outside the game, take an existing scenario, copy it, then edit the internals. Make sure you give it a unique name." (2025-12-01) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrp1fqf/ ; it asks to save what is saved, "it'll ask if you want to save the scenario even if you've already saved the scenario" (2025-12-01) https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrn8rhs/ ; and a player-made replacement was welcomed at 234 points, "I often want to edit scenarios but it always feels like a lot of effort." (2026-06-27) https://www.reddit.com/r/RimWorld/comments/1uhcgnx/playwright_custom_scenario_editor/ou6v5tt/
- **The one thing to learn:** people start from a scenario that exists, copy it under a name of its own and change a few things.
- **The one thing not to copy:** an editor shaped by what its own built-in scenarios happen to use, so that a player's first new idea does not fit.

### AnyLogic and AgentSociety (a simulation's setup, for researchers)

- **AnyLogic, what its reviewers say.** It is used for the researcher's job: "It allows me to simulation all sorts of business scenarios in my research and teaching." ; and faulted for how hard it is to learn and to get help inside it: "Some documentation could be clearer, and error messages were sometimes hard to interpret." (May 2025) ; "The help menu was not very clear or easy to use." ; "the lack of resources and very expensive training offers is definitely intolerable for the academic sector." All four: https://www.softwareadvice.com/simulation/anylogic-profile/reviews/ (read 2026-12-08; days not read but for the second)
- **AgentSociety, what its own guide says.** A simulation of language-model agents whose setup has forms: "The AgentSociety visual interface provides visual configuration functions for all the configurations needed to run simulation experiments", listing the model service, the map, the agents and the workflow, and it is started from a config file (`agentsociety ui -c ./ui.yaml`). https://agentsociety.readthedocs.io/en/latest/01-get-started/04-webui.html (read 2026-12-08). Its hosted platform asks "payment for large model fees and machine time fees" (the same page).
- **What neither was seen to do:** UNVERIFIED: whether either shows a setup's file beside its form, or lists a setup's problems by field and line; neither page read says.
- **The one thing to learn:** help reached from the field in question, and errors a person can interpret.
- **The one thing not to copy:** setup spread over four sections of an interface before anything can be seen.

## Weak or generic forms

### n8n's workflow import

A file that is not in the right shape is refused, and the person is left to guess which part: "The error usually happens because the JSON file that ChatGPT generated isn't in the correct n8n workflow format." https://community.n8n.io/t/having-trouble-importing-a-json-file-in-n8n/193346?tl=en (read 2026-12-03). **The mistake it warns against:** a refusal that names no field. **What Paracosm's tab does today:** the same, one sentence for any file that is not a run (`../live/studio-1440-dark.png`).

### LibreChat's config file

The file is checked when the server starts, away from where it was written: "LibreChat exits with an error (exit code 1) if librechat.yaml contains validation errors." https://www.librechat.ai/docs/configuration/librechat_yaml/setup (read 2026-12-03, read again 2026-12-08). **The mistake:** a check that runs after the person has left the editor.

### A form generated from a schema

People who built one report what it became: "The idea sounded so great: "Just add another object to an array and the form field will magically appear with validation, persistence, etc". The reality is that business requirements turned it into a ton of special case "if" statements." (Hacker News, 2019-10-09) https://news.ycombinator.com/item?id=21203859 ; "most people want control over the presentation of the form and wouldn’t want to create fields from the schema" (Hacker News, 2019-10-09) https://news.ycombinator.com/item?id=21202070 . **The mistake:** letting the schema's order and key names be the form.

### A desktop code editor on a phone

"On my android, I cannot type - the keyboard does not open. So it's read-only on my mobile. I think that was the problem with Monaco on mobile: the keyboard never worked correctly." (Hacker News, 2024-01-08) https://news.ycombinator.com/item?id=38909504 ; a site that ships it says "monaco does not officially support mobile devices" https://github.com/freeCodeCamp/freeCodeCamp/issues/50792 (read 2026-12-08). **The mistake:** choosing the editor for the desktop and finding the phone cannot type in it.

### AI Dungeon's scenario editor

A player built a browser extension so that scenarios could be edited "all in one place without touching the AID UI", with a playtest from the same place (the extension's own post, 2026-02-21) https://www.reddit.com/r/AIDungeon/comments/1rafn5s/multiple_choice_assistant_scenario_editor/ . What one of its users does like is that an edit is not live at once: "I like that I can edit a scenario without it going live immediately." (2026-03-17) https://www.reddit.com/r/AIDungeon/comments/1rwk4pj/thoughts_on_the_publishing_system/ob0kio7/ . **The mistake:** an editor spread over places, with no way to try the scenario from where it is edited.

### A prompt with no file behind it

The complaint is in a thread's own title: "Why is there still no simple way to just save and reuse our own AI prompts?" (r/LLM, 2025-10-16) https://www.reddit.com/r/LLM/comments/1o896ez/why_is_there_still_no_simple_way_to_just_save_and/ . **The mistake:** a what-if that is typed again for every run. **What Paracosm already has:** a scenario is a file with an id, and a run records which one it played.

## Control and state table

What each product was read to ship for this job. "not read" means no page read in this run says either way.

| | Form | The file as text | Both in step | Checked as typed | A problem goes to its line | Shows what it becomes | Starts from one that exists | Link to hand on |
|---|---|---|---|---|---|---|---|---|
| Home Assistant's editor | yes | yes, a block at a time | one at a time | the form validates | not read | the form reads a pasted file as steps | not read | not read |
| VS Code | settings only | yes | one at a time | yes, against a schema | not read | no | not read | no |
| Swagger's editor | not read | yes | not read | yes | yes | not read | not read | not read |
| JSON Editor Online | a tree of keys | yes | not read | yes | not read | no | not read | yes |
| RimWorld's scenario editor | yes | outside the game | no | not read | not read | by starting a game | yes, by copy | by file |
| AgentSociety | yes, four sections | a config file | not read | not read | not read | not read | not read | not read |
| Paracosm today (Settings' editor) | no | yes | no | parses only | no | no | the scenario in play, a template | no |
| Paracosm, this list | yes | yes | yes, tied field to line | yes, against its schema | yes, and to its field | Run's own parts | built-ins as copies, a template, a file | yes, once prepared |

## What Paracosm does better today

Each line has both sides. The creator is not built, so nothing on this tab is better than these tools today; what the product already has that they lack is on Run.

- **A scenario is shown as what a run will be before anything is spent.** Run's first screen draws the chosen scenario's figures, what the free demo plays of it, and the colony at turn 0 (`../live/run-tab-1440-dark.png`), where RimWorld's players find the result of an edit by starting a game (https://www.reddit.com/r/RimWorld/comments/1pamgst/the_scenario_editor_needs_a_complete_overhaul/nrmhk3q/). The list puts those same parts beside the editor (feature 7).
- **A scenario is a file with an id that a run records.** Seven are in the repository as plain JSON (`scenarios/`), where a prompt is typed again each time (https://www.reddit.com/r/LLM/comments/1o896ez/why_is_there_still_no_simple_way_to_just_save_and/).

**Where Paracosm is worse today, with both sides.** Settings' editor calls any text that parses "Valid JSON" (`../live/settings-editor-1440-dark.png`), where VS Code and Swagger's editor check against a schema and list what is wrong; and the Author tab answers a scenario file with one sentence that names no field (`../live/studio-1440-dark.png`), the fault n8n's users describe.

## Lessons

1. **Take: the form first, the file beside it, both in step** (Home Assistant; its users ask for the step it lacks). Features 3, 5 and 11.
2. **Take: a problem is a row with its line, and a press goes there** (Swagger's editor). Feature 6.
3. **Take: check against a named schema as the person types, and let their own editor use it** (VS Code). Features 6 and 13.
4. **Take: start from a scenario that exists, as a copy under its own id** (RimWorld's players). Features 1 and 12.
5. **Avoid: an editor that takes the browser's own keys** (Home Assistant's 2025 editor). Feature 5.
6. **Avoid: a save that moves the person or asks about saved work** (Home Assistant; RimWorld). Feature 8.
7. **Avoid: a switch between form and file that a person cannot find from the wrong side** (VS Code's settings). Feature 11.
8. **Avoid: a form drawn from the schema** (the builders on Hacker News). Feature 3, and Not taken.
9. **Avoid: a code editor that cannot be typed in on a phone** (Monaco's reports). Feature 5's choice of editor.
10. **Beat: show what the file becomes beside the file** (RimWorld starts a game to find out; AI Dungeon's players built an extension to playtest from the editor). Features 7 and 9.

## Not taken from competitors

- A tree of the JSON's keys (JSON Editor Online): this screen knows its file, so the form is its structure.
- Repair of broken JSON by guessing (JSON Editor Online's "repair"): a guess written into a scenario that then runs is a silent change; the problem's row says what the parser expected.
- A canvas of nodes (the visual automation editors named in Home Assistant's threads): a scenario is a list of parts with no flow between them.
- Query and transform tools for the JSON: no persona's quote asks for them of a scenario.

## Limits

Home Assistant's, VS Code's, RimWorld's and AI Dungeon's own pages were not read; what is said of them is what their users wrote in the threads linked. Stoplight Studio, Grafana's JSON model, Postman, NetLogo's BehaviorSpace, Concordia and MiroFish were searched and gave nothing quotable for this job in this run; MiroFish's setup was read only in third parties' install guides, which say it starts from "a real-world seed document" (https://regolo.ai/run-mirofish-with-regolo-ai-a-complete-integration-guide/, read 2026-12-08). No competitor's screen was captured as a picture in this run, so the comparisons rest on words. Prices were not read.
