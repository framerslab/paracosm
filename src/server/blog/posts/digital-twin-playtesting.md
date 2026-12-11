---
title: "Digital twin playtesting: one player persona, two arms, one seed"
description: "Digital twin playtesting in Paracosm: turn a player persona into a twin, run your change and a control arm from one seed, and see what a twin cannot show."
date: 2026-12-08
author: Frame.dev
tags: [digital twin playtesting, digital twins, game testing, HEXACO, paracosm]
related: [llm-multi-agent-simulation-three-runs]
further:
  - "Playtesting a Game with AI Digital Twins in Paracosm (the full Drug Wars: 1984 report) | https://agentos.sh/blog/paracosm-playtesting-ai-digital-twins"
  - "AI Playtesting: how wilds.ai tests games with personas in real browsers | https://wilds.ai/blog/ai-playtesting"
  - "Paracosm launch post | https://agentos.sh/blog/paracosm-launch"
---

Digital twin playtesting means running a simulated player through a model of your game twice: once with the change you want to test and once without it, from the same seed. This post shows how Paracosm does that, with the calls from the package, and what one study with five player twins found and could not show.

A twin here is one simulated person. It has a temperament on the six HEXACO traits, goals, and reasons to leave. It plays a model of your game that you write as a scenario, and it writes down why it made each choice. It never sees your screens. Everything it knows about the game comes from what you tell it.

## What digital twin playtesting gives a game team

A twin rehearses a week of return visits in minutes and leaves a record of every choice and its reasons. A team can use that record to pick which questions to test first with real players or in a browser playtest. A twin cannot press a key, hit a broken screen, or meet a price rule you left out of the scenario. Treat its output as a list of questions, never as what real players will do.

Paracosm gives this method three things a single model call does not:

- **A typed world.** The game becomes a scenario with named metrics (intent to come back, fun, frustration, cash, debt), departments and effects. Every run reads the same compiled scenario.
- **A seed.** The seed fixes the kernel: the simulated population, the dice and the starting values. The model's words are not fixed by it, so two runs from one seed still differ in what the model writes.
- **A record of the run.** Each run returns one `RunArtifact`: the metrics turn by turn, every decision with its reasons, the cost, and the subject and the change it ran with.

## From a player persona to a twin

A persona that came from what real players write (reviews, forum threads, store pages) becomes two objects. The **actor** is the player who makes the choices each turn. The **subject** is the record of that same person, which the departments, the actor and the event director read in their prompts. In a playtest both describe one player.

| Persona field | Where it goes | Field in Paracosm |
|---|---|---|
| Name and one-line type of player | Actor | `name`, `archetype` |
| Temperament | Actor and subject | `hexaco` on the actor, `personality` on the subject, each trait from 0 to 1 |
| Goals and reasons to leave | Actor | `instructions` |
| Device, session length, history with the genre | Subject | `profile` |
| Habits and limits ("plays in short breaks") | Subject | `conditions` |
| The change you want to test | Intervention | `name`, `description`, `mechanism`, `targetBehaviors` |

The intervention is the change to the game: a shorter tour, a clearer debt line, a cheaper first upgrade. Leave it out and the same call runs the control arm.

## Two arms on one seed: the calls

The `paracosm/digital-twin` entry point exports `DigitalTwin`, which is the same class as `WorldModel` under a name that says what it is for. `intervene()` runs the arm with the change. `simulate()` with the same subject, actor and seed and no intervention runs the control arm.

```typescript
import { readFile } from 'node:fs/promises';
import { DigitalTwin } from 'paracosm/digital-twin';
import { SubjectConfigSchema, InterventionConfigSchema } from 'paracosm/schema';

const scenarioJson = JSON.parse(await readFile('./player-week.scenario.json', 'utf8'));
const twin = await DigitalTwin.fromJson(scenarioJson);

// The player who makes the choices.
const actor = {
  name: 'Dana Okafor',
  archetype: 'First-time guest with twenty minutes at lunch',
  unit: 'first-time-guest',
  hexaco: {
    honestyHumility: 0.60, emotionality: 0.35, extraversion: 0.40,
    agreeableness: 0.50, conscientiousness: 0.85, openness: 0.55,
  },
  instructions: 'You followed a link at lunch and have twenty minutes. Decide each visit whether to keep playing and whether to come back tomorrow.',
};

// The same person as a record the departments and the event director read.
const subject = SubjectConfigSchema.parse({
  id: 'persona-first-time-guest',
  name: 'Dana Okafor',
  profile: { device: 'laptop', sessionMinutes: 20, playedTheOriginal: true },
  personality: actor.hexaco,
  conditions: ['plays at lunch', 'leaves when the rules feel hidden'],
});

// The change to the game.
const intervention = InterventionConfigSchema.parse({
  id: 'debt-in-morning-report',
  name: 'Debt line in the morning report',
  description: 'The morning report states the loan balance and the interest added overnight.',
  category: 'game change',
  mechanism: 'A player who sees the interest can plan around it before it grows.',
  targetBehaviors: ['returns the next day', 'pays the debt early'],
});

const options = { actor, maxTurns: 6, seed: 42, provider: 'anthropic' as const, costPreset: 'economy' as const };
const treated = await twin.intervene({ subject, intervention, ...options });
// The control arm: the same subject, actor and seed, with no intervention.
const control = await twin.simulate({ subject, ...options });

for (const [metric, value] of Object.entries(treated.finalState?.metrics ?? {})) {
  console.log(metric, value, control.finalState?.metrics[metric]);
}
```

The change in this listing is an example of a next study. We have not run this pair.

### What each arm reads

Paracosm puts the subject and the intervention in three places: the departments' system text, each decision request the actor gets, and each prompt sent to the event director. The run's start reads neither: the actor's system text, its opening message and the first promotions are the same in both arms, so both arms open alike. The artifact records `subject` and `intervention` as passed, and `scenarioExtensions.paracosmInternal.twinContext` holds the exact block the models were sent, so you can check what each arm saw.

### What the seed fixes and what it does not

The seed fixes the kernel's population, its dice and its starting values in both arms. The model still writes each arm's events, reports and choices fresh. A gap between the two arms is therefore part change and part model variation. Run each pair on several seeds and read a gap that holds across them, never a gap from one pair.

### Over HTTP

A `paracosm dashboard` server answers `POST /api/quickstart/simulate-intervention` with the arm that has the change and returns its `RunArtifact`. Its body is narrower than the TypeScript call. It takes the player as `leader`, and it drops a subject's `personality` and `conditions` and an intervention's `category`, `mechanism` and `targetBehaviors`. To run the shapes in the listing above whole, and to run the control arm, use TypeScript. The [HTTP API reference](https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md#post-apiquickstartsimulate-intervention) gives the route's body.

## What the Drug Wars: 1984 study found

On 17 November 2026 we ran five player twins through a simulated first week of [Drug Wars: 1984](https://wilds.ai/@wildsai/drug-wars-1984), a turn-based trading and crime game on wilds.ai. The [full report on agentos.sh](https://agentos.sh/blog/paracosm-playtesting-ai-digital-twins) has the scenario, every persona, two weeks visit by visit and the comparison with browser plays. Here is what matters for using the method.

That study ran one arm for each player: `WorldModel.simulate` with the player as the actor, and no control arm. The paired calls above are what it lacked.

| The run, 17 November 2026 | |
|---|---|
| Engine | Paracosm 0.9.1132, `WorldModel.simulate` |
| Twins | 5, one for each kind of player |
| Length | 6 visits each, seed 42, 100 simulated city residents |
| Decisions | 30, of which 28 took the safe option |
| API calls | 552, with zero API errors |
| Run time | 40 minutes, one twin after another |
| Spend | $7.57 for the five twins |

Intent to come back starts at 60 on a scale of 0 to 100.

| Kind of player | Intent at end | Fun at end | Frustration at end | Engine's label |
|---|---|---|---|---|
| First-time guest | 55.3 | 61.8 | 21.6 | lukewarm |
| Dope Wars veteran | 52.4 | 35.1 | 20.5 | lukewarm |
| Sim and tycoon optimizer | 63.9 | 44.2 | 17.0 | hooked |
| Run-game player | 51.9 | 42.7 | 18.3 | lukewarm |
| Casual phone sim player | 52.6 | 45.6 | 14.5 | lukewarm |

Four of the five twins ended the week less willing to come back than they started. The optimizer ended it more willing. The guest and casual twins took their sharpest falls on the visit when the debt jumped, and the debt is also where two simulated browser players said they would leave.

## What the twins could not show

These are the method's known biases, as that study measured them. Each one is a thing to correct before you read a twin's result.

- **Twins never quit.** Every simulated browser player in the comparison reached a point where they would have left. No twin quit. A twin's intent to come back falls, but it keeps playing to the last turn.
- **Twin debts did not follow the game's interest.** At 12% a day, six game days would take $50,000 to about $98,700. The twins' debts ended between $54,453 and $63,118, because the game day reached only 1.00 to 1.36. The game day is a metric the scenario moves, and every effect size comes from a table you write, which the engine scales.
- **The five twins were alike.** All scored 0.85 or 0.90 on conscientiousness, and 28 of 30 decisions took the safe option. The impatient and anxious players from the browser groups had no twin.
- **The event director invents.** It offered part payments on a debt the game takes only in full, and it named people the game facts never named.
- **One seed, one run.** Each profile ran once, so the study cannot say how much a score moves between runs.
- **Twins only know what you tell them.** A browser guest cleared the debt on day 2 after an achievement paid $50,000. The seed never mentioned that payout, so no twin could find it.

## Run your own digital twin playtest

1. Install the package with `npm install paracosm`. It needs Node.js 22 or newer and an OpenAI or Anthropic API key.
2. Write the game as a scenario: the player as the actor, each turn as one visit, and the metrics you care about, such as intent to come back, fun and frustration. Keep the departments as the player's own inner voices, such as money, risk and patience, so nobody in the simulation can change the game.
3. Write a seed document with the game's facts, including its prices, its interest and its known broken screens. A twin cannot find what this document leaves out.
4. Build personas from what real players write, and spread their traits. Give at least one twin low conscientiousness and one high emotionality.
5. Run both arms for each persona on three or more seeds, and compare each metric between the arms seed by seed.
6. Take the largest gap that holds across seeds to a browser playtest or to real players. That is the test that answers it.

The [Paracosm source is on GitHub](https://github.com/framerslab/paracosm), the [digital twin API page](/digital-twin) describes the API, and the [demo](/sim?tab=quickstart&make=twin) runs a twin in the browser. For the browser half of testing, read [how wilds.ai runs AI playtests with personas in real browsers](https://wilds.ai/blog/ai-playtesting).
