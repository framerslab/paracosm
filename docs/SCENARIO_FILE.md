# Scenario file reference

[Make or edit a scenario in Studio](https://paracosm.agentos.sh/sim?tab=studio)

A scenario is the JSON file a run plays. This page names each of its parts: the name the form in Studio gives it, its path in the file, its rule and Mars Genesis's own value (`scenarios/mars.json`). The rules are the scenario source schema's (`ScenarioSourceSchema`, `src/engine/schema/scenario-source.ts`), which Studio's check, `POST /scenario/store` and `POST /compile` all read, and a test holds this page to that schema: it fails when the page names a part the schema lacks, or leaves out one it has.

A path writes a list's entries as `[]` and a table's entries, named by their id, as `<id>`. A part with no name in the form is edited in the JSON.

The schema as a JSON Schema file, for your own editor: [`/schema/scenario-source.json`](https://paracosm.agentos.sh/schema/scenario-source.json).

## Contents

- [Basics](#basics)
- [Setting](#setting)
- [People](#people)
- [Leaders](#leaders)
- [Key people](#key-people)
- [Measures](#measures)
- [Events and turns](#events-and-turns)
- [World](#world)
- [Display](#display)
- [Policies](#policies)
- [Knowledge](#knowledge)
- [Run-time rules](#run-time-rules)
- [Other parts](#other-parts)

## Basics

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=basics)

The scenario's id and the words Run shows of it.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| Id | `id` | lowercase letters, digits and hyphens, 3 to 64; a scenario needs one | `"mars-genesis"` |
| Title | `labels.name` | text, 2 to 80 characters; a scenario needs one | `"Mars Genesis"` |
| One-line summary | `labels.summary` | text, 400 characters at most | `"Two leaders decide how a Mars colony uses its people and supplies."` |
| Brief | `labels.tagline` | text, 2,000 characters at most; Run shows it under the title | `"First permanent Mars colony, 100 colonists in hostile terrain. The…"` |
| — | `labels.shortName` | text, 1 to 24 characters | `"mars"` |
| — | `labels.fictionNote` | text; shown under a verdict of a run in the scenario | not in Mars Genesis |
| — | `labels` | a JSON object of names; a scenario needs one | a table of 13 |

## Setting

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=setting)

What the people, the place, the leaders and time are called, and when the run starts.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| People are called | `labels.populationNoun` | text, 2 to 32 characters | `"colonists"` |
| The place is called | `labels.settlementNoun` | text, 2 to 32 characters | `"colony"` |
| A leader is called | `labels.actorNoun` | text, 2 to 32 characters | `"commander"` |
| — | `labels.actorNounPlural` | text, 2 to 32 characters | `"commanders"` |
| Time is counted in | `labels.timeUnitNoun` | text, 2 to 24 characters | `"year"` |
| — | `labels.timeUnitNounPlural` | text, 2 to 24 characters | `"years"` |
| — | `labels.currency` | text, 1 to 16 characters | `"credits"` |
| — | `labels.eventNoun` | text, 2 to 32 characters | `"crises"` |
| — | `labels.eventNounSingular` | text, 2 to 32 characters | `"crisis"` |
| Starts at | `setup.defaultStartTime` | a number; a scenario needs one | `2035` |
| Each turn covers | `setup.defaultTimePerTurn` | a number more than 0 | `8` |
| — | `setup.yearsPerTimeUnit` | a number more than 0 | not in Mars Genesis |
| — | `setup` | a JSON object of settings; a scenario needs one | a table of 8 |

## People

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=people)

How many people the colony starts with, and its departments.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| People at the start | `setup.defaultPopulation` | a whole number from 1 to 2,000; a scenario needs one | `100` |
| — | `setup.mortalityDice` | year or life | `"life"` |
| Departments | `departments` | 2 to 8 departments; two with one id are a problem | a list of 5 |
| — | `departments[].id` | lowercase letters, digits, hyphens and underscores, 2 to 48 | `"medical"` |
| Name | `departments[].label` | text, 2 to 48 characters | `"Medical"` |
| Led by | `departments[].role` | text, 2 to 80 characters | `"Chief Medical Officer"` |
| Advises on | `departments[].instructions` | text, 1 to 4,000 characters | `"You are the Chief Medical Officer of a Mars colony. You analyze he…"` |
| — | `departments[].icon` | text | `"🏥"` |
| — | `departments[].defaultModel` | text | `"gpt-5.4-mini"` |

## Leaders

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=leaders)

The leaders a run starts with: those of the preset whose id is `default`, else of the first preset. A file that names none is no problem, and Run writes them at the start; a file that names one is the problem "a run needs 2 leaders". At most 300.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `presets` | a list of presets | a list of 1 |
| — | `presets[].id` | text; `default` names the preset a run starts with | `"default"` |
| — | `presets[].label` | text | `"Default Mars Genesis"` |
| Leaders | `presets[].leaders` | a list of leaders: none, or 2 to 300; two with one name are a problem | a list of 2 |
| — | `presets[].actors` | a list of leaders, read where a preset names no `leaders` | not in Mars Genesis |
| Name | `presets[].leaders[].name` | text, 1 to 80 characters | `"Aria Chen"` |
| Archetype | `presets[].leaders[].archetype` | text, 1 to 80 characters | `"The Visionary"` |
| — | `presets[].leaders[].hexaco` | a table of the six traits | a table of 6 |
| Openness | `presets[].leaders[].hexaco.openness` | a number from 0 to 1 | `0.95` |
| Conscientiousness | `presets[].leaders[].hexaco.conscientiousness` | a number from 0 to 1 | `0.35` |
| Extraversion | `presets[].leaders[].hexaco.extraversion` | a number from 0 to 1 | `0.85` |
| Agreeableness | `presets[].leaders[].hexaco.agreeableness` | a number from 0 to 1 | `0.55` |
| Emotionality | `presets[].leaders[].hexaco.emotionality` | a number from 0 to 1 | `0.3` |
| Honesty-humility | `presets[].leaders[].hexaco.honestyHumility` | a number from 0 to 1 | `0.65` |
| Orders | `presets[].leaders[].instructions` | text: what this leader is told before the first turn | `"You are Aria Chen, \"The Visionary.\" You lead by inspiration. You…"` |
| — | `presets[].actors[].name` | as a leader's name | not in Mars Genesis |
| — | `presets[].actors[].archetype` | as a leader's archetype | not in Mars Genesis |
| — | `presets[].actors[].hexaco` | as a leader's traits | not in Mars Genesis |
| — | `presets[].actors[].instructions` | as a leader's orders | not in Mars Genesis |

## Key people

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=key-people)

The people every run of the scenario starts with, at turn 0 on the colony's grid.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `presets[].personnel` | a list of people | a list of 5 |
| — | `presets[].personnel[].name` | text, 1 to 80 characters | `"Dr. Yuki Tanaka"` |
| — | `presets[].personnel[].department` | text, 1 to 48 characters: a department's id | `"medical"` |
| — | `presets[].personnel[].role` | text, 1 to 80 characters | `"Senior Physician, Radiation Medicine"` |
| — | `presets[].personnel[].specialization` | text | `"Radiation Medicine"` |
| — | `presets[].personnel[].age` | a number of years from 0 to 150 | `38` |
| — | `presets[].personnel[].featured` | true or false | `true` |

## Measures

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=measures)

What a run tracks turn by turn, by id: 2 to 12 measures. The scores list says which way each is better, and the header which show at the top of a run.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| Measures | `world.metrics` | a table of measures by id; 2 to 12 | a table of 8 |
| Name | `world.metrics.<id>.label` | text, 1 to 80 characters; each measure needs one | `"Population"` |
| Unit | `world.metrics.<id>.unit` | text, 16 characters at most | `""` |
| — | `world.metrics.<id>.id` | text; the table names the field by its key | `"population"` |
| — | `world.metrics.<id>.type` | number, string or boolean | `"number"` |
| Starts at | `world.metrics.<id>.initial` | the starting value: a number for a measure or a capacity, text or true or false for a status, any of the three for politics and environment | `100` |
| Lowest | `world.metrics.<id>.min` | a number | `0` |
| Highest | `world.metrics.<id>.max` | a number | not in Mars Genesis |
| — | `world.metrics.<id>.category` | metric, capacity, status, politic or environment | `"metric"` |
| People need it to live | `world.metrics.<id>.sustains` | true or false | not in Mars Genesis |
| — | `metrics` | a list of scores: the measures the run shows and the verdict weighs | a list of 6 |
| — | `metrics[].id` | text, 1 to 64 characters: a measure's id | `"population"` |
| — | `metrics[].label` | text | `"Population"` |
| — | `metrics[].source` | text: where the run reads it | `"metrics.population"` |
| — | `metrics[].format` | number, percent, currency or duration | `"number"` |
| Better when | `metrics[].better` | higher or lower | not in Mars Genesis |
| — | `ui` | a JSON object of what a run shows | a table of 5 |
| Shown at the top of a run | `ui.headerMetrics` | a list of measures shown at the top of a run | a list of 6 |
| — | `ui.headerMetrics[].id` | a measure, a capacity, the head count or morale | `"population"` |
| — | `ui.headerMetrics[].format` | number, percent, currency or duration | `"number"` |

## Events and turns

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=events-and-turns)

How long a run is and the kinds of event it meets.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| Turns | `setup.defaultTurns` | a whole number from 1 to 100; a scenario needs one | `6` |
| Events a turn, at most | `setup.maxEventsPerTurn` | a whole number, at least 1; 2 when the file names none | `2` |
| Seed | `setup.defaultSeed` | a whole number; Run gives a run one when the file names none | `950` |
| — | `setup.configurableSections` | a list of words | a list of 7 |
| Kinds of event | `events` | a list of kinds of event | a list of 8 |
| — | `events[].id` | text, 1 to 64 characters | `"crisis"` |
| Name | `events[].label` | text, 1 to 80 characters | `"Crisis"` |
| — | `events[].icon` | text | `"⚠️"` |
| — | `events[].color` | text | `"#ef4444"` |
| — | `effects` | a table of kinds of event to measures to changes, or the one-entry list a prepared scenario holds | a table of 8 |
| — | `effects[].id` | text | not in Mars Genesis |
| — | `effects[].type` | text | not in Mars Genesis |
| — | `effects[].label` | text | not in Mars Genesis |
| — | `effects[].categoryDefaults` | the table of kinds of event to measures to changes | not in Mars Genesis |

## World

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=world)

The tables a run keeps beside its measures: capacities and statuses, politics and environment, each a table of fields by id with the parts a measure has.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `world` | a JSON object of tables; a scenario needs one | a table of 5 |
| — | `world.capacities` | a table of fields by id; each starts at a number | a table of 1 |
| — | `world.statuses` | a table of fields by id; each starts at text or true or false | a table of 1 |
| — | `world.politics` | a table of fields by id | a table of 2 |
| — | `world.environment` | a table of fields by id | a table of 1 |
| Name | `world.capacities.<id>.label` | text, 1 to 80 characters; each measure needs one | `"Life Support Cap"` |
| Unit | `world.capacities.<id>.unit` | text, 16 characters at most | `""` |
| — | `world.capacities.<id>.id` | text; the table names the field by its key | `"lifeSupportCapacity"` |
| — | `world.capacities.<id>.type` | number, string or boolean | `"number"` |
| Starts at | `world.capacities.<id>.initial` | the starting value: a number for a measure or a capacity, text or true or false for a status, any of the three for politics and environment | `120` |
| Lowest | `world.capacities.<id>.min` | a number | `0` |
| Highest | `world.capacities.<id>.max` | a number | not in Mars Genesis |
| — | `world.capacities.<id>.category` | metric, capacity, status, politic or environment | `"capacity"` |
| People need it to live | `world.capacities.<id>.sustains` | true or false | `true` |
| Name | `world.statuses.<id>.label` | text, 1 to 80 characters; each measure needs one | `"Governance"` |
| Unit | `world.statuses.<id>.unit` | text, 16 characters at most | `""` |
| — | `world.statuses.<id>.id` | text; the table names the field by its key | `"governanceStatus"` |
| — | `world.statuses.<id>.type` | number, string or boolean | `"string"` |
| Starts at | `world.statuses.<id>.initial` | the starting value: a number for a measure or a capacity, text or true or false for a status, any of the three for politics and environment | `"earth-governed"` |
| Lowest | `world.statuses.<id>.min` | a number | not in Mars Genesis |
| Highest | `world.statuses.<id>.max` | a number | not in Mars Genesis |
| — | `world.statuses.<id>.category` | metric, capacity, status, politic or environment | `"status"` |
| People need it to live | `world.statuses.<id>.sustains` | true or false | not in Mars Genesis |
| Name | `world.politics.<id>.label` | text, 1 to 80 characters; each measure needs one | `"Earth Dependency"` |
| Unit | `world.politics.<id>.unit` | text, 16 characters at most | `"%"` |
| — | `world.politics.<id>.id` | text; the table names the field by its key | `"earthDependencyPct"` |
| — | `world.politics.<id>.type` | number, string or boolean | `"number"` |
| Starts at | `world.politics.<id>.initial` | the starting value: a number for a measure or a capacity, text or true or false for a status, any of the three for politics and environment | `95` |
| Lowest | `world.politics.<id>.min` | a number | `0` |
| Highest | `world.politics.<id>.max` | a number | `100` |
| — | `world.politics.<id>.category` | metric, capacity, status, politic or environment | `"politic"` |
| People need it to live | `world.politics.<id>.sustains` | true or false | not in Mars Genesis |
| Name | `world.environment.<id>.label` | text, 1 to 80 characters; each measure needs one | `"Surface Radiation"` |
| Unit | `world.environment.<id>.unit` | text, 16 characters at most | `"mSv/day"` |
| — | `world.environment.<id>.id` | text; the table names the field by its key | `"surfaceRadiationMsvDay"` |
| — | `world.environment.<id>.type` | number, string or boolean | `"number"` |
| Starts at | `world.environment.<id>.initial` | the starting value: a number for a measure or a capacity, text or true or false for a status, any of the three for politics and environment | `0.67` |
| Lowest | `world.environment.<id>.min` | a number | `0` |
| Highest | `world.environment.<id>.max` | a number | not in Mars Genesis |
| — | `world.environment.<id>.category` | metric, capacity, status, politic or environment | `"environment"` |
| People need it to live | `world.environment.<id>.sustains` | true or false | not in Mars Genesis |

## Display

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=display)

What a run's pages show beside the measures.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `ui.tooltipFields` | a list of words | `["boneDensityPct", "cumulativeRadiationMsv", "psychScore", "marsborn"]` |
| — | `ui.reportSections` | a list of crisis, departments, decision, outcome, quotes or causality | `["crisis", "departments", "decision", "outcome", "quotes"]` |
| — | `ui.departmentIcons` | a table of icons by department | a table of 5 |
| — | `ui.eventRenderers` | a table by kind of event | not in Mars Genesis |
| — | `ui.setupSections` | a list of words | a list of 7 |
| — | `theme` | a JSON object of colours, or a line of text for a scenario written on Run | a table of 3 |
| — | `theme.primaryColor` | a colour, not empty | `"#dc2626"` |
| — | `theme.accentColor` | a colour, not empty | `"#f97316"` |
| — | `theme.cssVariables` | a table of CSS values | a table of 4 |

## Policies

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=policies)

Run's own policies; each part is optional, and an absent one takes its default.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `policies` | a JSON object of policies | a table of 5 |
| — | `policies.toolForging` | a JSON object with enabled | `{"enabled": true, "requiredPerDepartment": true}` |
| — | `policies.toolForging.enabled` | true or false | `true` |
| — | `policies.liveSearch` | a JSON object with enabled and mode | `{"enabled": false, "mode": "off"}` |
| — | `policies.liveSearch.enabled` | true or false | `false` |
| — | `policies.liveSearch.mode` | text | `"off"` |
| — | `policies.bulletin` | a JSON object with enabled | `{"enabled": true}` |
| — | `policies.bulletin.enabled` | true or false | `true` |
| — | `policies.characterChat` | a JSON object with enabled | `{"enabled": true}` |
| — | `policies.characterChat.enabled` | true or false | `true` |
| — | `policies.sandbox` | a JSON object with timeoutMs and memoryMB | `{"timeoutMs": 10000, "memoryMB": 128}` |
| — | `policies.sandbox.timeoutMs` | a number more than 0 | `10000` |
| — | `policies.sandbox.memoryMB` | a number more than 0 | `128` |

## Knowledge

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=knowledge)

What the departments read before they advise: research topics and which kinds of event call on them, written in the file or named by reference.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `knowledge` | a JSON object of topics | not in Mars Genesis |
| — | `knowledge.topics` | a table of topics by id | not in Mars Genesis |
| — | `knowledge.topics.<id>.canonicalFacts` | a list of facts, each a JSON object with a claim | not in Mars Genesis |
| — | `knowledge.topics.<id>.counterpoints` | a list of counterpoints, each a JSON object with a claim | not in Mars Genesis |
| — | `knowledge.topics.<id>.departmentNotes` | a table of notes by department | not in Mars Genesis |
| — | `knowledge.categoryMapping` | a table of kinds of event to topics | not in Mars Genesis |
| — | `knowledgeRef` | mars-knowledge.json or lunar-knowledge.json: a bundle this server holds, in place of `knowledge` | `"mars-knowledge.json"` |

## Run-time rules

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=run-time-rules)

The block a server builds a scenario's hooks from when it loads the file from its scenarios folder. What each rule tests is the builder's own to read.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `dataDrivenHooks` | a JSON object | a table of 8 |
| — | `dataDrivenHooks.directorInstructions` | text; the block needs it | `"You are the Crisis Director for a Mars colony simulation. You obse…"` |
| — | `dataDrivenHooks.departments` | a table by department; the block needs it | a table of 5 |
| — | `dataDrivenHooks.postureRules` | a list of rules; the block needs it | `[]` |
| — | `dataDrivenHooks.postureRules[].posture` | text | not in Mars Genesis |
| — | `dataDrivenHooks.postureRules[].when` | a JSON object | not in Mars Genesis |
| — | `dataDrivenHooks.fingerprintAxes` | a list of axes; the block needs it | a list of 6 |
| — | `dataDrivenHooks.fingerprintAxes[].name` | text | `"resilience"` |
| — | `dataDrivenHooks.fingerprintAxes[].bands` | a list of bands, each with a label | a list of 3 |
| — | `dataDrivenHooks.politics` | a table by kind of event; the block needs it | a table of 2 |
| — | `dataDrivenHooks.reactionTemplate` | text or a JSON object; the block needs it | a table of 2 |
| — | `dataDrivenHooks.progressionPhysics` | text | `"mars-radiation-bone"` |
| — | `dataDrivenHooks.milestones` | a list of milestones | a list of 2 |
| — | `hooks` | a prepared scenario's hooks; a file written by hand leaves them out | not in Mars Genesis |

## Other parts

[Edit this part in Studio](https://paracosm.agentos.sh/sim?tab=studio&section=other-parts)

Parts a file may carry that no section of the form holds.

| In the form | In the file | Rule | Mars Genesis |
|---|---|---|---|
| — | `version` | text, not empty | `"3.0.0"` |
| — | `engineArchetype` | closed_turn_based_settlement, the one kind a run plays | `"closed_turn_based_settlement"` |
| — | `sourceUrl` | text: a link to the file | `"https://github.com/framerslab/paracosm/blob/master/scenarios/mars.…"` |
| — | `names` | a JSON object of name lists | a table of 3 |
