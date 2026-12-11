# Reactions: the personas' people on today's screens

Round: Studio's Author tab (`/sim?tab=studio`), 2026-12-06 round, 2026-12-08. **Every line below is SIMULATED.** These are hypotheses about how the people of `personas.md` would react. They order this round's questions and never outrank a real person's words.

## How they were made

- **Engine A: one reading of the pictures a persona.** Each of the twelve people (three a persona, with the HEXACO profile `personas.md` gives) reacts in the first person to the live captures of 8 December, never to the code or the feature list:
  - the Author tab at 1,440 px in the dark look (`../live/studio-1440-dark.png`) and at 390 px in the light look (`../live/studio-390-light.png`);
  - Settings' scenario editor, where a scenario is edited today (`../live/settings-editor-1440-dark.png`);
  - Run's "Make or choose a scenario" (`../live/run-tab-1440-dark.png`).
- **Who wrote them.** The round's designer wrote them, not a cold seat. The Mac this round ran on was under memory and disk pressure, and every session on it was told to start no new agent. A cold reader, or the persona panel, runs them again before the picks are final.
- **Not run:**
  - Engine B, a Paracosm run of the people through their first week: no new process could start under that pressure.
  - The persona panel (`panel.mjs`): it calls a paid model with image input, and paid models were held that day for a spend audit.
- **The finals.** The finals' reactions (`reactions-finals.md`) wait for the pictures, which no engine could draw on 8 December (`../DECISIONS.md`, "The picture round").

## The agent builder

**Tomás Rey** (H 0.70, E 0.30, X 0.30, A 0.50, C 0.90, O 0.50), keeps scenario files in a repository. SIMULATED:
> The tab is called Author and there is nothing to author. I drop `mars.json` because that is the obvious move, and it tells me "This JSON is not a run or a bundle of runs." Fine, but what is it then? I find the editor two tabs away, under Settings, below an admin token field. It says "Valid JSON" for anything that parses. That is a promise it cannot keep: I could delete every department and it would still say valid. No schema link. I would go back to my own editor and use `paracosm compile`.

**Nadia Haddad** (H 0.50, E 0.35, X 0.65, A 0.55, C 0.30, O 0.90), wants Mars turned into her own world in ten minutes. SIMULATED:
> Run has "Write your own" and a brief box, so I type a paragraph and that is probably enough for me. But I wanted to change the leaders and the measures, and the brief does not show me either. Studio sounded like the place. It is a dashed box. I left for Settings, found a wall of JSON with `populationNoun` in it, scrolled, gave up and pressed Start on Mars as it was.

**Wen Li** (H 0.60, E 0.85, X 0.40, A 0.55, C 0.70, O 0.45), has a half-edited scenario open the night before a demo. SIMULATED:
> In Settings I edited for twenty minutes, pressed Compile Scenario, and the page reloaded. Did it keep my edit? "5 in memory": whose memory, mine? I cannot tell which of my changes made it in or where the file lives. I copy the whole textarea into a note on my laptop, just in case. Tomorrow I will not trust this in front of people.

## The skeptical researcher

**Dr. Ifeoma Chukwu** (H 0.90, E 0.45, X 0.40, A 0.60, C 0.90, O 0.60), must attach the scenario to a paper. SIMULATED:
> What I need is every starting value with its unit, in one place I can cite. Run gives me "100 people · 5 departments · 6 turns". That is a summary, not the parameters. Settings gives me 271 lines of raw JSON with no table. Studio gives me nothing. To describe this scenario in a methods section I would have to read the JSON myself and type a table by hand, and I would get something wrong.

**Lukas Brandt** (H 0.60, E 0.40, X 0.60, A 0.65, C 0.40, O 0.85), reads JSON, does not write it. SIMULATED:
> I want to try "what if the colony had 300 people and only three departments". I can read the file in Settings, but I do not know which field changes the department count or what happens if I break it. There is no form, no ranges and no "this field is wrong". I would ask a colleague to do it, or not do it.

**Mirela Popescu** (H 0.75, E 0.80, X 0.30, A 0.30, C 0.75, O 0.40), a methods reviewer. SIMULATED:
> "Valid JSON" next to a simulation's setup is exactly the kind of reassurance I distrust. Valid against what? Show me the schema and the version, and show me what the run will actually use: the demo note on Run says it plays 30 of 100 colonists. Then I want that on the file, not discovered after the run.

## The first-time visitor

**Jonah Whitfield** (H 0.50, E 0.35, X 0.70, A 0.55, C 0.30, O 0.80), came from a forum link and wants his own run. SIMULATED:
> Studio, nice, that is where I make stuff. Oh, it wants a file. I do not have a file. Branches is empty too. Back to Run, press "Write your own", type something, Start. That works, so why does Studio exist?

**Aiko Mori** (H 0.70, E 0.50, X 0.45, A 0.60, C 0.85, O 0.40), reads every label and has one free run today. SIMULATED:
> The Author tab says "Saved run: Opens on Watch; Bundle of runs: Opens in Studio". Neither is me. Nothing says I can make a scenario here, or that I cannot. On Run, "Compiling does not use your free run" helps. I would want that same sentence wherever I make a scenario, before I press anything.

**Carla Mendes** (H 0.65, E 0.85, X 0.40, A 0.65, C 0.55, O 0.45), on a phone on a train. SIMULATED:
> On the phone the Author tab is one box saying drop a file, and I cannot drop on a phone. "Choose a file" opens my downloads, which hold nothing of this. I would not go near the Settings editor on this screen: a textarea of code that I would surely break. I close it.

## The colony-sim player

**Bram de Vries** (H 0.50, E 0.40, X 0.55, A 0.60, C 0.40, O 0.90), makes a new start for every game. SIMULATED:
> I want "copy Mars, call it mine, tweak five numbers". Settings' Load Active gives me the copy, but as raw JSON, and Save to Disk sounds like it writes on someone's server. Is that allowed? Where is my list of my own scenarios? "5 in memory" is not a list.

**Sophie Tremblay** (H 0.65, E 0.45, X 0.35, A 0.45, C 0.90, O 0.50), expects an error to name the thing and the line. SIMULATED:
> I broke a bracket on purpose and got the parser's own sentence, which is fair. Then I set turns to 500, a number in a well-formed file, and it said "Valid JSON". I only learn that 500 is too many when the server refuses it, in a sentence that names no field. RimWorld's red text is bad, but at least it names the def.

**Mateus Oliveira** (H 0.40, E 0.30, X 0.90, A 0.25, C 0.45, O 0.70), wants a link his viewers can press. SIMULATED:
> No link anywhere. If I make a scenario I cannot hand it to chat except as a 33 KB file. That is a dead end for a stream.

## Shared by two or more personas

| Reaction | People | Against the real evidence |
|---|---|---|
| The Author tab offers nothing to make; its name promises authoring | Tomás, Nadia, Jonah, Aiko, Carla | The live capture holds one drop zone and one key (`../live/studio-1440-dark.png`). A scenario file dropped there is refused (`StudioTab.tsx` line 91). |
| "Valid JSON" for anything that parses is distrusted or misleads | Tomás, Mirela, Sophie | Settings' editor checks only that the text parses (`ScenarioEditor.tsx` lines 112 to 116). Real users ask for a check that names what is wrong: "error messages were sometimes hard to interpret" (AnyLogic review, `personas.md` persona 2 quote 2). |
| No form: raw JSON is too much for anyone who does not write it | Nadia, Lukas, Carla, Bram | "Now I build all of my automations in the UI (as it validates and you can see all of the options)." (`personas.md` persona 3 quote 1) |
| Unsure whether an edit was kept, and where | Wen, Bram | A compile reloads the page (`ScenarioEditor.tsx` lines 300 to 314). Real users lose work with no autosave (`personas.md`, "What every persona shares"). |
| The parameters wanted as a readable table with units | Ifeoma, Lukas | The ODD protocol asks that "materials and methods must be specified in sufficient detail to allow replication" (`personas.md` persona 2 quote 5). |
| A link to hand a scenario on | Mateus, Bram | "I guess if you wanna share starting scenarios, it's there for that." (`personas.md` persona 4 quote 8) |
| A problem named with its field and line | Sophie, Lukas, Tomás | "I just don't know where I am, in which object, array or what." (`personas.md` persona 1 quote 9) |
| The phone shows a drop target a phone cannot use | Carla, Jonah | The 390 px capture (`../live/studio-390-light.png`). Real users edit on the phone app (`personas.md` persona 3 quote 8). |

## Where they left

- **On arrival at the Author tab**, with nothing to do: Jonah, Carla, and Nadia, who went to Settings instead.
- **At Settings' wall of JSON**: Nadia, Lukas and Carla.
- **At the compile and reload**: Wen did not leave but stopped trusting the screen.
- **At the missing link**: Mateus.

No one left because of the type, the colours or the frame. The reactions are about what the tab does and does not hold. This matches the round's analytics read: the tab offers a visitor with no saved run nothing to do (`analytics.md`).

## What the reactions changed in the list

Each change is a question these reactions raised. Each was decided on the evidence named, never on a SIMULATED line alone.

- The start list is the arrival state, with Mars and the other built-ins as copies at the top: feature 1. Raised by Jonah, Bram and Nadia; decided on RimWorld's players (`competitors.md`).
- The form leads below 1,100 px, and every field carries its unit and range: features 3 and 11. Raised by Lukas, Carla and Ifeoma; decided on Home Assistant's users.
- The check names the schema and lists each problem with its field and line: feature 6. Raised by Sophie, Mirela and Tomás; decided on Swagger's editor and VS Code.
- Preview shows what the free run plays, in Run's own words: feature 7. Raised by Mirela and Aiko; decided on Run's own demo line.
- Save says where the scenario is kept and for how long, and Your scenarios is a list by name: feature 8. Raised by Wen and Bram; decided on RimWorld's save question and the no-autosave threads.
- Copy link: feature 10. Raised by Mateus; decided on RimWorld's players sharing starts.
- On a phone the tab leads with the start list, never a drop target: features 1 and 11. Raised by Carla.
