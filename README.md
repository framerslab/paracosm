<p align="center">
  <a href="https://paracosm.agentos.sh"><img src="assets/favicons/icon.svg" alt="Paracosm" height="64" /></a>
</p>

<h1 align="center">PARACOSM</h1>

<p align="center">
  <em>Digital twin API in TypeScript. Run what-ifs for people, teams and worlds with AI agents, then fork and compare the futures.</em>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/paracosm"><img src="https://img.shields.io/npm/v/paracosm?style=flat-square&color=e8b44a&labelColor=14110e" alt="npm" /></a>
  <a href="https://github.com/framerslab/paracosm/blob/master/LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-e06530?style=flat-square&labelColor=14110e" alt="License" /></a>
  <a href="https://paracosm.agentos.sh/docs"><img src="https://img.shields.io/badge/docs-API%20Reference-4ca8a8?style=flat-square&labelColor=14110e" alt="Docs" /></a>
  <a href="https://agentos.sh/en"><img src="https://img.shields.io/badge/built%20on-AgentOS-e06530?style=flat-square&labelColor=14110e" alt="AgentOS" /></a>
  <a href="https://www.nvidia.com/en-us/startups/"><img src="https://img.shields.io/badge/NVIDIA_Inception-Member-76B900?style=flat-square&logo=nvidia&logoColor=white&labelColor=14110e" alt="NVIDIA Inception Member" /></a>
</p>

<p align="center">
  <a href="https://paracosm.agentos.sh"><strong>paracosm.agentos.sh</strong></a> ·
  <a href="https://paracosm.agentos.sh/sim">Live Demo</a> ·
  <a href="https://paracosm.agentos.sh/docs">API Docs</a> ·
  <a href="https://www.npmjs.com/package/paracosm">npm</a> ·
  <a href="https://wilds.ai/discord">Discord</a>
</p>

<p align="center">
  <img src="https://paracosm.agentos.sh/demo/press-2026-12-16-hero.gif" alt="Paracosm shows two colonies turn by turn and compares their leaders in the final report" width="720" />
</p>

<p align="center">
  <em>Type a what-if. Compile a typed world. Run it as timelines side by side and change one thing between them: who leads or an event at any turn. Watch the trajectories diverge.</em>
</p>

<p align="center">
  <a href="https://paracosm.agentos.sh/demo/press-2026-12-16.mp4">▶ 59-second demo</a>
  &nbsp;·&nbsp;
  <a href="https://paracosm.agentos.sh/demo/press-2026-12-16-hero.mp4">▶ 22-second hero loop</a>
  &nbsp;·&nbsp;
  <a href="https://paracosm.agentos.sh/demo/digital-twin-first-week.mp4">▶ Digital twin</a>
</p>

---

Paracosm compiles a JSON scenario draft (or a prompt, or an extracted document) into a runnable multi-agent world. The kernel reproduces byte-for-byte. The LLM Event Director writes each timeline’s unscripted crises from what happens in it. Snapshot any turn, fork with a different actor, seed, or custom event, and the branch streams alongside the trunk: the contrast is visible in the artifact, not promised in copy.

<p align="center">
  <img src="assets/diagrams/paracosm-flow.svg" alt="Paracosm system flow: world source through Scenario Compiler, ScenarioPackage, Deterministic Kernel, Runtime Orchestrator turn loop (Director → Departments → Commander → Reactions, with Tool Forge + LLM Judge + HEXACO Drift + AgentMemory side modules), Agent Swarm of personality-typed cells, and a Zod-validated RunArtifact that can be replayed byte-for-byte or forked at any past turn into divergent branches." width="100%" />
</p>

---

## Digital twins: subjects and interventions

For simulations that revolve around a single subject under an intervention, paracosm exposes a `DigitalTwin` subpath plus `SubjectConfig` and `InterventionConfig` as first-class input primitives. The subject can be a persona: a person with a HEXACO personality, a profile and conditions, with a product change as the intervention.

For game playtests with player personas, the method, its known biases and one study's results are in [Digital twin playtesting](https://agentos.sh/blog/digital-twin-playtesting/) on the AgentOS blog.

```typescript
import { DigitalTwin } from 'paracosm/digital-twin';
import { SubjectConfigSchema, InterventionConfigSchema } from 'paracosm/schema';

const twin = await DigitalTwin.fromJson(scenarioJson);

const subject = SubjectConfigSchema.parse({
  id: 'persona-dana',
  name: 'Dana Okafor',
  profile: { age: 31, job: 'shift nurse', device: 'phone', sessionMinutes: 10 },
  personality: {
    openness: 0.72, conscientiousness: 0.4, extraversion: 0.3,
    agreeableness: 0.66, emotionality: 0.58, honestyHumility: 0.61,
  },
  conditions: ['uses the product in short breaks', 'new to tools of this kind'],
});

const intervention = InterventionConfigSchema.parse({
  id: 'three-step-setup',
  name: 'Three-step setup',
  description: 'First use asks three questions in place of twelve and offers a worked example.',
  category: 'product change',
  mechanism: 'A shorter first session lets a new person reach a first result before a break ends.',
  targetBehaviors: ['finishes setup', 'returns the next day'],
  duration: { value: 7, unit: 'days' },
  adherenceProfile: { expected: 0.9, risks: ['skips the worked example'] },
});

const treated = await twin.intervene({ subject, intervention, actor, maxTurns: 4, seed: 11 });
// The control arm: the same subject, actor and seed, with no intervention.
const baseline = await twin.simulate({ subject, actor, maxTurns: 4, seed: 11 });
```

`DigitalTwin` is an alias of `WorldModel`. The subpath names the use case in the import path. The run's departments read the subject and the intervention in their system text, the actor in each decision request (its session keeps the block once, and a later decision prompt names them in one line) and the Event Director in each prompt it is sent; the run's start (the actor's system text, its opening message and the promotions) reads neither, so both arms start alike. `RunArtifact.subject` and `RunArtifact.intervention` record them, and `scenarioExtensions.paracosmInternal.twinContext` holds the block the models were sent. A fork applies only the subject and intervention its own call passes.

`intervene()` and `simulate()` hold the population the scenario declares (`setup.defaultPopulation`: 1 for both bundled twin scenarios, `product-first-week` and `t2d-glp1-protocol`), or 100 for a scenario that declares none, and `finalState.metrics.population` counts that roster. Pass `initialPopulation` to set another number, as `twin.intervene({ subject, intervention, actor, initialPopulation: 12 })`; give both arms the same number and seed so they start from the same roster. Every department the scenario declares reports each time an event calls on it: a roster smaller than the department list heads as many departments as it has people, and each of the others reports without a head.

Over HTTP, `POST /api/quickstart/simulate-intervention` on a `paracosm dashboard` server runs the twin with its intervention, or with none for the control arm, and returns the run's `RunArtifact` ([HTTP API](docs/HTTP_API.md#post-apiquickstartsimulate-intervention)). The example's request names `"scenarioId": "product-first-week"`, the bundled scenario of one person's first week with a tool ([`scenarios/product-first-week.json`](scenarios/product-first-week.json)), so its measures are setup, minutes to a first result, sessions and the return the next day. Run the control arm, the same subject, actor and seed with no intervention, with `twin.simulate()` as above, or over HTTP with the same request and no `intervention`. [Watch a twin run](https://paracosm.agentos.sh/demo/digital-twin-first-week.mp4). The [digital twin API page](https://paracosm.agentos.sh/digital-twin) shows the request, the response and how to run the control arm.

### Conversation twins

A digital twin is a subject in a simulated world. A **conversation twin** is a simulated person who talks with an agent of yours, such as a chatbot, an assistant or a character. It comes back on the dates you plan, keeps a diary between sessions, leaves when its patience runs out, and answers a questionnaire after each session. Its traits are percentiles within a published norm, and you can give it that norm's own inventory to see whether it answers like the person it was given.

You bring the agent and the model call that plays the person:

```typescript
import { runConversation } from 'paracosm/conversation-twin';

const record = await runConversation({
  twin,   // a SubjectConfig with a style, goals and a patience
  plan,   // dated sessions, each with a goal, a mood and any messages you script
  agent,  // { id, reply({ message }) }
  generate, // ({ system, user }) => { text, model }, a call to a model of your own
  seeds: { items: 'questions-1' },
});

for (const session of record.sessions) {
  console.log(session.date, session.endedBy, session.scores?.scales.S1.mean, session.diary);
}
```

The record holds what the twin said, felt and answered. Paracosm does not judge your agent. The [conversation twin guide](docs/CONVERSATION_TWIN.md) has a quick start that runs offline, every question with its source and licence, and the limits. Nobody has compared these twins with real users. The method, and what a twin cannot show, are in [Testing a chatbot with simulated users who come back](https://agentos.sh/blog/digital-twins-as-an-evaluation-instrument/) on the AgentOS blog.

---

## Forking Paths

> "In all fictions, each time a man meets diverse alternatives, he chooses one and eliminates the others. In the work of Ts'ui Pên, he chooses, simultaneously, all of them."
>
> Jorge Luis Borges, *The Garden of Forking Paths*, 1941

A world model that can be forked needs three things: a deterministic substrate that can be rewound, an LLM reasoner that can be replayed against the same state, and a contract for what state actually means. Paracosm carries all three. Snapshots are JSON, the kernel round-trips through `JSON.stringify`, and every fork resumes from the captured state without recomputing the prefix.

```typescript
import { WorldModel } from 'paracosm';
import worldJson from './my-world.json' with { type: 'json' };

const wm = await WorldModel.fromJson(worldJson);

// Trunk run, snapshots captured at every turn
const trunk = await wm.simulate(visionaryActor, {
  maxTurns: 6, seed: 42, captureSnapshots: true,
});

// Fork at turn 3 with a different actor; turns 1 to 3 are reused, not rerun
const branch = await (await wm.forkFromArtifact(trunk, 3)).simulate(
  pragmatistActor,
  { maxTurns: 6, seed: 42 },
);

console.log(trunk.metadata.runId);        // parent run id
console.log(branch.metadata.forkedFrom);  // { parentRunId, atTurn: 3 }
console.log(trunk.fingerprint, branch.fingerprint);
```

`captureSnapshots` defaults to `false` so that ordinary runs stay lean. The dashboard flips it on for every UI run; the Reports tab shows a fork button on each completed turn but the last, posts to `/setup` with the parent artifact (a fork runs in its parent's scenario, so a run loaded from another scenario's file shows a note to switch to that scenario instead of the buttons), and routes the new run into a Branches tab where forks accumulate as cards with per-metric deltas as they stream. Those buttons fork the session's trunk run: opening a branch card shows the Reports tab without moving them to that branch.

### Replay any run for audit

```typescript
const replay = await wm.replay(storedArtifact);
console.log(replay.matches);     // true when each between-turn step reproduces the state the run saved after it
console.log(replay.divergence);  // first path that differs, from the artifact's root, when matches=false
```

With `captureSnapshots: true` the turn loop saves, beside each turn's end-of-turn snapshot, the state its first between-turn step starts from and the state right after each turn's step, before the turn's decisions move it. Replay restores the kernel from the state each step started from, re-runs the step (ageing, dose, deaths, births, food and morale), and compares the result with the state the run saved after it. It calls no model, so it is fast and free. It does not re-apply a turn's decisions. A run saved before the turn loop kept those snapshots gets a `WorldModelReplayError` saying replay cannot verify it, never a match or a mismatch ([#235](https://github.com/framerslab/paracosm/issues/235)). What replay checks, what the seed fixes and what the model decides: [FAQ](docs/FAQ.md#what-does-replay-do).

---

## Change one thing: the leader’s personality

> "We don't want to conquer the cosmos, we only want to extend the boundaries of Earth to the frontiers of the cosmos. We don't want other worlds; we want mirrors."
>
> Stanislaw Lem, *Solaris*, 1961

By default a comparison in paracosm holds the scenario, the seed and the dice fixed and changes one thing. The commonest is the actor’s personality. A fork can also change the seed.

Two simulation runs against an identical compiled scenario, starting from the same kernel state, produce divergent trajectories when the only thing that changes is the actor's personality. The kernel is reproducible. The divergence comes from the LLM stages reading a HEXACO profile and deciding accordingly. Both runs roll the same dice for the same person, so the people who die on one side and not the other are the ones whose world that run changed. In the bundled Mars Genesis scenario, for example, that can mean a habitat that shields more of the dose, supplies held above what the colony arrived with, morale that holds, or a department that keeps them off the airlock. On Mars Genesis, which keeps one death die for each person and cause for a life, a person both sides lose dies no earlier on the side that had a lower chance of dying of each cause in every year.

Actors do not need to be people. The same authoring contract handles colony commanders, ship captains, AI release directors, governing councils, faction leaders, autonomous coordinators, or any entity whose decisions shape the world after a chain of inputs. Paracosm does not care what an actor represents. It cares how the actor decides.

```typescript
import { compileScenario, WorldModel } from 'paracosm';
import worldJson from './my-world.json' with { type: 'json' };

const scenario = await compileScenario(worldJson, {
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
});
const wm = WorldModel.fromScenario(scenario);

const reyes = {
  name: 'Captain Reyes', archetype: 'The Pragmatist', unit: 'Station Alpha',
  hexaco: { openness: 0.4, conscientiousness: 0.9, extraversion: 0.3,
            agreeableness: 0.6, emotionality: 0.5, honestyHumility: 0.8 },
  instructions: 'You lead by protocol. Safety margins first.',
};

const okafor = {
  name: 'Captain Okafor', archetype: 'The Innovator', unit: 'Station Beta',
  hexaco: { openness: 0.9, conscientiousness: 0.4, extraversion: 0.8,
            agreeableness: 0.5, emotionality: 0.3, honestyHumility: 0.6 },
  description: 'Test one small change before expanding it.',
};

const [a, b] = await Promise.all(
  [reyes, okafor].map((actor) =>
    wm.simulate({ actor, maxTurns: 6, seed: 42 }),
  ),
);
console.log(a.fingerprint, b.fingerprint); // diverges visibly within two turns
```

The library uses written leader orders as provided. Omit `instructions` or leave it blank to have Paracosm fill it from the leader's name, archetype, optional `description` and trait scores. The same inputs produce the same orders without a model call. All ten built-in leader presets include their own written orders.

### Inspecting the agent swarm

Each run carries a swarm of ~100 personality-typed agents (cells with departments, roles, mood, family edges, and persistent memory) on `RunArtifact.finalSwarm`. The dedicated `paracosm/swarm` subpath ships pure-projection helpers for the common shapes:

```typescript
import { getSwarm, swarmByDepartment, moodHistogram, departmentHeadcount } from 'paracosm/swarm';

const swarm = getSwarm(a);
if (swarm) {
  console.log(`T${swarm.turn} · ${swarm.population} alive · ${Math.round((swarm.morale ?? 0) * 100)}% morale`);
  console.log(moodHistogram(swarm));        // { focused: 12, anxious: 5, ... }
  console.log(departmentHeadcount(swarm));  // { engineering: 18, agriculture: 22, ... }
  console.log(swarmByDepartment(a));        // org chart with full roster per dept
}
```

Same data is on `WorldModel.swarm(artifact)` if you already have the WorldModel façade imported, and at `GET /api/v1/runs/:runId/swarm` for HTTP consumers. The dashboard's living-swarm grid streams the same shape per-turn via SSE.

Six turns is enough to surface the contrast. The fingerprint is a stable hash over the trajectory, decisions, and final metrics, so two runs are easy to diff.

---

## Quickstart: prompt or document to running simulation

`WorldModel.fromPrompt` compiles a scenario from seed source material (paste, URL, or extracted PDF text), and `wm.quickstart` then generates N contextual HEXACO actors and runs them in parallel. Both paths validate against `DraftScenarioSchema` and route into `compileScenario`. The canonical `ScenarioPackage` contract is never bypassed. The compiled scenario declares each score's start and range and the category tables its events use, so a run holds every score the scenario declares.

```typescript
import { WorldModel } from 'paracosm';

const wm = await WorldModel.fromPrompt({
  seedText: 'Q3 board brief: the company must decide between...',
  domainHint: 'corporate strategic decision',
});

const { actors, artifacts } = await wm.quickstart({ actorCount: 3 });
artifacts.forEach((a, i) => console.log(actors[i].name, a.fingerprint));
```

Run is the default dashboard tab. It shows the loaded scenario, two leaders and their HEXACO scores and written orders, the scenario's living grid at turn 0, and one Start button. At its top, one scenario dropdown chooses the scenario and shows its prompt (the brief it was compiled from, or the premise its file states). Beside the dropdown, **Write your own** opens the brief compiler. Compile a written brief, a public link or a PDF, then read and load the result before pressing **Start**. A curated library of HEXACO archetypes ships at `paracosm.ACTOR_PRESETS` for programmatic `wm.batch` sweeps.

---

## Install

```bash
npm install paracosm   # also: pnpm add paracosm · bun add paracosm
```

Paracosm ships as pure ESM. The root export covers most use cases (`run`, `runMany`, `WorldModel`, `compileScenario`, `marsScenario`, `lunarScenario`, `ACTOR_PRESETS`, all public types). Subpath escape hatches are kept for power users: `paracosm/compiler`, `paracosm/schema`, `paracosm/swarm`, `paracosm/digital-twin`, `paracosm/conversation-twin`, `paracosm/core`. Node 22+, Bun 1.x, and any TypeScript runner with ESM and import-attributes support resolve them out of the box.

---

## Run it offline with Ollama

Paracosm runs on a model on your own computer, with no internet connection and no API key. [Ollama](https://ollama.com) serves the model. The compile, the leaders, every turn and the chat all go to it, and a run on it costs $0.00.

1. Install Ollama from [ollama.com/download](https://ollama.com/download) and start it: the desktop app starts it, or run `ollama serve`.
2. Pull a model: `ollama pull qwen2.5:14b`.
3. Run a what-if on it:

```typescript
import { run } from 'paracosm';

const artifact = await run('A research station on a frozen moon loses its supply ship', {
  provider: 'ollama', model: 'qwen2.5:14b', maxTurns: 4,
});
console.log(artifact.cost?.totalUSD); // 0
```

The same from the command line:

```bash
ollama pull qwen2.5:14b
paracosm run 4 --provider ollama --model qwen2.5:14b
paracosm compile scenarios/submarine.json --provider ollama --model qwen2.5:14b
```

In the dashboard (`paracosm dashboard`), Settings has a row for **Ollama (this computer)** under API keys: press **Use for runs** and it opens on a field for the model and one for the address. The other providers AgentOS knows are in the **Another provider** list under it. The choice holds as soon as you make it, for the whole dashboard: a brief's compile, the leaders, Start, the Digital twin tab and Studio's preparation all go to that provider, model and address, even with a hosted key set. The server compiles nothing when it starts; the first Digital twin run on a model compiles its scenario there, which adds minutes to that run on a slow computer. A fork of a run, and a chat with its people, stay where that run ran: on Ollama for a run on Ollama, on OpenAI or Anthropic for an older run there.

A compile from a brief or a URL on Ollama searches the web for the brief's facts only when you turn search on (`webSearch: true`, `--web-search`); by default its search queries stay on your computer. A brief compiled in the dashboard on Ollama is never searched for. Studio searches only when you tick **Search the web** under Ground it.

Paracosm reaches Ollama at `baseUrl` (`--base-url` on the command line), else `OLLAMA_BASE_URL`, else `http://localhost:11434`. A client from `createParacosmClient()` takes the call's own `baseUrl` first, then the client's `baseUrl` option, then `PARACOSM_BASE_URL`. Before the first model call Paracosm checks that Ollama answers and holds the model (when it makes the calls itself; a compile given a `generateText` of your own makes no such check):

- Ollama not running: ``Can't reach Ollama at http://localhost:11434. Start it with `ollama serve`.``
- Something else answers at the address: `The server at http://localhost:11434 does not answer as Ollama does (GET /api/tags: HTTP 401). Check the address.`
- Model not pulled: ``Model qwen2.5:14b isn't on this machine. Run `ollama pull qwen2.5:14b`.``

Either stops the compile or the run before turn 1, and no partial run is saved. A run on Ollama never falls back to a hosted provider, even with `OPENAI_API_KEY` or `ANTHROPIC_API_KEY` set, and no key is sent to it.

**Other network uses, and how to turn each off.** With a local model, three things can still reach the network:

| What | When | Off |
|---|---|---|
| Live search in a run | `liveSearch: true`, `--live`, Web search in Settings | Off by default. Leave it off. |
| Seed research in a compile from a brief or a URL | On Ollama only when you turn it on (`webSearch: true`, `--web-search`) and a search key is set (`SERPER_API_KEY`, `FIRECRAWL_API_KEY`, `TAVILY_API_KEY`, `BRAVE_API_KEY`). On a hosted provider it is on whenever a search key is set. | Off by default on Ollama, and off in Studio until you tick **Search the web** under Ground it. Elsewhere pass `webSearch: false` (`run()`, `runMany()`, `compileScenario()`) or `--no-web-search`, or unset those keys. |
| Seed from a URL | `seedUrl`, `--seed-url`, `run(new URL(...))`, the Link tab beside a brief, the Link field under Studio's Ground it. The page is read over the network; with a search key set, its address can go to that service to be read. | Pass the text with `seedText`, or paste it into the brief. |

The dashboard on your computer serves its own fonts and loads no analytics: only the hosted demo counts visits.

**Which models.** Small local models fail Paracosm's JSON schemas more often than hosted ones. A failed reply is retried with the schema's error. After the last retry, a step of a run takes its fallback (the top candidates as heads at turn 0, an empty department report, the safe option), so a run on a weak model still finishes, with thinner reports and fewer forged tools. The steps before a run have no such fallback: when the model cannot write a scenario draft or the leaders that `run()` and `runMany()` ask for, the call stops with the schema's error. **Speed matters as much as size.** With no GPU, expect to wait. Measured without one, `qwen2.5:7b` wrote a whole two-turn run and `qwen2.5:3b` left most of it blank, and both were slow ([the figures](docs/COOKBOOK.md#which-models)). Use a model of 7 billion parameters or more. One request to Ollama may take up to an hour, its wait in Ollama's queue included. Set another limit in milliseconds with `requestTimeoutMs` (on `run()`, `runMany()`, `compileScenario()`, `runSimulation()` and `WorldModel`) or `PARACOSM_REQUEST_TIMEOUT_MS`; a request over it stops the compile. A stop ends a run at once, whatever request it waits on. *Untested:* no machine with a GPU and no model over 7 billion parameters has been measured yet, so what follows is advice. Models of 14 billion and up (`qwen2.5:14b`, `qwen2.5:32b`, `llama3.3:70b`) follow the schemas more often. Give Ollama a long context: it defaults to 4k tokens on a machine with less than 24 GiB of VRAM ([Ollama: context length](https://docs.ollama.com/context-length)), which cuts the department prompts short. Start it with `OLLAMA_CONTEXT_LENGTH=32768 ollama serve` or more, and check the `CONTEXT` column of `ollama ps`.

**Other providers.** `provider` takes any text provider [AgentOS](https://github.com/framerslab/agentos) supports, by its id: `openai`, `anthropic`, `ollama`, `gemini`, `groq`, `mistral`, `openrouter`, `together`, `xai` and the rest. `textProviderIds()` lists the ones the installed AgentOS registers, and a provider a later AgentOS adds works with no change to Paracosm. An id the installed AgentOS does not register (a misspelling such as `opnai`) is refused before any model call, with the list of the ones it does. A hosted provider reads its key from its own variable (`GEMINI_API_KEY`, `GROQ_API_KEY`) or from `apiKey`. An OpenAI-compatible server on your computer (LM Studio, a llama.cpp server, vLLM) runs with `provider: 'openai'`, `OPENAI_BASE_URL` set to its address and any non-empty `OPENAI_API_KEY`. Paracosm prices such a run as OpenAI, so read its cost as an estimate.

---

## Defining a world

The authoring contract is JSON because JSON validates, diffs, caches, and snapshots. A draft can be hand-written, generated from a prompt, or grounded with `seedText` / `seedUrl`. The [scenario file reference](docs/SCENARIO_FILE.md) names every part of the file with its rule and an example.

```json
{
  "id": "submarine-habitat",
  "labels": {
    "name": "Deep Ocean Habitat",
    "populationNoun": "crew",
    "settlementNoun": "habitat",
    "timeUnitNoun": "day",
    "currency": "credits"
  },
  "setup": {
    "defaultTurns": 8,
    "defaultPopulation": 50,
    "defaultStartTime": 2040,
    "defaultSeed": 42
  },
  "departments": [
    {
      "id": "life-support",
      "label": "Life Support",
      "role": "Chief Life Support Officer",
      "instructions": "Analyze O2 levels, CO2 scrubbing capacity, water recycling."
    },
    {
      "id": "engineering",
      "label": "Engineering",
      "role": "Chief Engineer",
      "instructions": "Analyze hull integrity, pressure systems, power generation."
    }
  ],
  "metrics": [
    { "id": "population", "format": "number" },
    { "id": "morale", "format": "percent" }
  ]
}
```

Every scenario declares its own vocabulary via `labels.populationNoun` (plural), `labels.settlementNoun` (singular), and `labels.timeUnitNoun`. The dashboard, kernel, and progression hooks pick those up everywhere user-facing copy renders. Without overrides, paracosm falls back to `colonists` / `colony` / `tick`. `labels.actorNoun` names the leader (`release director`, `CEO`); the run's prompts say `leader` without it. A run carries only the metrics and politics its scenario declares in `world`, plus population and morale, so the kernel's Mars-heritage values (power, food, water, `earthDependencyPct`) stay out of the state, stream, outcome effects, prompts and saved runs of a scenario that does not declare them.

Time is unit-agnostic. `setup.defaultTimePerTurn` and `setup.defaultStartTime` are plain numbers; whether they represent years, quarters, hours, or ticks is decided by `timeUnitNoun`. The dashboard turn header reads `Quarter 5`, `Day 22`, or `Year 2043` straight from the label.

Ages, experience and the kernel's yearly rates (births, deaths, partnerships, recovery, promotions) are in years. Between turns the kernel converts the elapsed units to years with `setup.yearsPerTimeUnit`, or, when the scenario declares none, with the length of the unit `timeUnitNoun` names: year 1, quarter 1/4, month 1/12, week 1/52, day 1/365, hour 1/8760, and 1 for any other word (`tick`, `turn`). A month of Atlas Lab ages its people a twelfth of a year and rolls a twelfth of a year's births and deaths; an eight-year Mars turn runs as eight one-year steps, so it ages its colonists eight years, gives the chances eight one-year turns give and settles the colony's morale once a year. Progression hooks get the step as `timeDelta` (the scenario's unit) and as `yearsDelta`, with `yearsSinceStart` and `yearsPerUnit` beside them.

---

## Compile and run

```typescript
import { compileScenario, WorldModel } from 'paracosm';
import worldJson from './my-world.json' with { type: 'json' };

// First compile is roughly $0.10 and caches to disk; reruns are free
const scenario = await compileScenario(worldJson, {
  provider: 'anthropic',
  model: 'claude-sonnet-5-5',
});
const wm = WorldModel.fromScenario(scenario);

const result = await wm.simulate({
  actor,
  maxTurns: 6,
  seed: 42,
  // costPreset: 'economy',  // ~5-10× cheaper iteration on OpenAI
  onEvent(e) { console.log(actor.name, e.type, e.data.summary); },
});

console.log(result.metadata.scenario.name, '→', result.fingerprint);
console.log('cost      $', result.cost?.totalUSD.toFixed(2));
console.log('final       ', result.finalState?.metrics);
console.log('forged tools ', result.forgedTools?.length ?? 0);
console.log('citations    ', result.citations?.length ?? 0);
```

Each call to `wm.simulate` takes one actor. The dashboard fans cohorts out side-by-side and auto-switches to a constellation view past 50; the API has no limit.

### Or use the dashboard

```bash
git clone https://github.com/framerslab/paracosm
cd paracosm && npm install
(cd src/dashboard && npm install) && npm run dashboard:build
cp .env.example .env  # add OPENAI_API_KEY or ANTHROPIC_API_KEY
npm run dashboard     # opens http://localhost:3456
```

`dashboard:build` also writes `tab-frames.json` beside the bundle: what each tab shows before its script runs, which the server puts into the page it sends. Run it again after a change to a tab's placeholder.

The dashboard ships Studio, a creator for writing, opening, checking and running custom worlds from the browser, plus the live Branches view for forks.

### Run: Simulation and Digital twin

A first run takes one press. The landing page's **Run a what-if**, each
scenario's **Run this scenario** and **Run this what-if** open **Watch** and
start the run there, with the scenario's two written leaders: a scenario's
address is `/sim/scenario/<id>?start=1`, so a shared link starts the same way,
and a typed what-if of 200 characters or more is compiled first, as the run's
first stage on Watch. With no free run left on the hosted demo, the same press
plays that scenario's saved run from turn 1 (or the Mars Genesis one when the
scenario has none) and says when free runs return, beside a link to add your
own API key.

The header's **Run** opens the dashboard's **Run** tab at `/sim`, where the
scenario, its leaders and its size can be changed before a run. A row of two
tabs stands at its top.
**Simulation**, the default, shows the scenario, its colony at turn 0, its
two leaders and **Start**. **Digital twin** (`/sim?tab=quickstart&make=twin`)
holds a subject and the change to test on it, with the same **Start** in the
same place, which starts the twin. The address keeps the tab you chose, so a
reload or a shared link opens it again. The arrow keys, Home and End move
between the two tabs.

Under the scenario's name, **Read the whole scenario** opens its full text
with **Details**, **Edit this scenario** and, for a built-in, **The file on
GitHub**. **Details** shows where the scenario comes from (a built-in's file
as a link, a compiled scenario's date and brief), its leaders, its departments,
its recent runs and **View as code**: the launch recipe, with **Copy** and
**Download**. Every scenario has the curl requests for the server you are on.
Mars Genesis and Lunar Outpost, which the package exports, also have the
TypeScript.

To make a scenario, select **Write your own** beside the scenario dropdown.
Describe the place, the people, the decision and what's at stake in **Brief**,
or start with an example and edit it. A link to `/sim?prompt=...` fills the
brief for you. Use **Link** to fetch text from a public page or **PDF** to
extract text from a file on your device. If the PDF is a scan, paste its text
into **Write**. If a link can't be read, paste its text there too.

Press **Compile** to see the steps and sources as they arrive. **Stop waiting**
keeps the server job running. Press **Compile** again within ten minutes to
resume it. The hosted demo has a separate daily compile allowance that resets
at midnight UTC. Compiling keeps your selected scenario and finished Watch run
available. **Read it** opens the compiled scenario and its TypeScript and curl
recipes. **Load it** selects that scenario. Choose who leads and press **Start**
when you're ready. After a cohort finishes, **Compare all actors** on **Watch**
opens that run's leaders side by side.

Each tab keeps what you typed in this browser tab while the other is shown,
through a change of look, Back and a reload. A tab that holds a draft the
other tab hides shows a dot beside its name. From a press of Start on either
tab until the server opens the run or the launch fails, both tabs are
unavailable.

On **Digital twin**, the **Run** group sets three things for the twin.
**World** is the scenario it runs in, one of the built-in scenarios or your
own. It opens on the chosen example's scenario where the example has one, and
otherwise on the scenario loaded on Run. A choice there stays on the card and
changes nothing on Simulation. **Decider** is the leader who decides each
turn, either the Cautious Methodical Evaluator or one of the chosen world's
own leaders. **Turns** takes 1 to 6, and on the hosted demo's keys no more
than the demo's turn limit, which the card states. One line under the three
fields names the world, the decider and the turns in full, and the card keeps
all three with its other fields through a reload.

Under **Duration**, one line sets the length of the change against the run.
It states the span the run's turns cover in the world's own time, then where
the end of the change falls, for example "3 turns cover 4 days, Day 1 to Day
5. The change lasts 3 days and ends between turns 2 and 3." The line is
arithmetic on the world's start time, its time per turn and the duration you
typed. The run's models are told the duration and judge at each turn whether
the change is running, and a run's file records no turn as inside or outside
it, so the line says nothing of what a model decided. A world that names no
unit of time for its turns, or one whose unit has no length in days or
months, says so in place of a comparison. On **Watch**, **What this run was
given** repeats the line beside the subject, the change, the world and the
decider.

**Start** on Digital twin says the twin's turns and about how long they take,
and waits until the subject and the change are named and the change is
described. **Set turns** beside it goes to the Turns field. Both tabs' runs
come out of one count of the day's free runs, which each press reads again.
With none left, both tabs say when they come back, the twin's fields stay as
you wrote them, and the key in Start's place replays your last run. A run the
server cannot start, with every run slot in use or a world it no longer holds,
brings you back to the tab with the reason above Start. One that fails after
it has started says why on Watch, with the way back and **Try again**.

Both tabs open their run on **Watch**: the pair, turn by turn, or the twin's
turns as they arrive, then its Result. A run on the hosted demo's keys shows
no dollar, token or call figure.

A twin's run has one mark a turn on the run line and one block a turn. A block
says what happened, what the departments read, what was decided and why, and
what moved: each figure from its value at the turn before, in the names and
units of the world the twin runs in. **Show the log** opens the turn's events.
The arrow keys move between the turns that have arrived. A phone shows one
turn at a time, a tablet two side by side, and a wide window the turns beside
the figures drawn turn by turn. A world of more than one person shows its
people on the living grid.

When the run is over, **Result** draws each figure from the first turn to the
last and lists the decisions in order with their reasons. **Watch it again**
plays the turns from the first. **Change one thing** goes back to the Digital
twin tab with its fields kept, on the name of the change. For a twin opened
from Library, a link or a file, it fills that tab from the twin's record, and
leaves a twin you wrote there as it is.

**Run the subject with no change**, on the Result of your own saved twin, runs
the same subject in the same world, under the same decider, for the same turns
and from the same seed, with the change left out. The line under the key says
who pays before you press it: one of today's free runs, or your own key. It is
a run like any other, with its own Stop and its own place in Library, and its
inputs come from the first run's record, so what you have written on the tab
since stays yours. Its figures come into the first run's charts turn by turn,
and on a phone, which shows one turn at a time, at the Result:
one chart a figure, solid with the change and dashed without it, each line
named at its end with its last value, and on a phone in the words under the
chart. In a window 1,440 px wide or more, both runs' turns stand side by side
under the charts, and the run line moves both. Two runs of a model are two
runs, and the page says so: either could come out differently if it ran again.
Whichever of the two you open, from Library, by its address or after a reload,
the other stands beside it while the server holds both, with a key that opens
it. A twin has one such run at a time: once it is deleted, the key is back.
Somebody you send a link gets the run it names and nothing of the other. With
no free run left the key says when they come back, and a run the server cannot
start leaves the first Result as it was, with the reason under the key.

A run that fails says so where it was, with the turn it stopped at and the
cause, and keeps the turns that arrived. **Back to the Digital twin** returns
to the fields, and **Try again** runs the same twin once more, except where the
same press would be refused again, as with a refused key or a day with no free
run left; there **Clear** takes the failure off the page. A reload while a twin
runs goes on with it.

A running twin has the **Stop** a pair has, at the top of Watch (on a phone,
for a run that is not on your own key, **Stop the run** in the run actions
menu). It asks first, then ends the run on the server: the model call that is
out comes back, and the twin makes none after it. Watch then says at which
turn you stopped it and keeps the turns that arrived, which the run line plays
from the first. A stopped twin shows no result, since the run never reached
one. **Go to Run** opens the Digital twin tab with its fields as you left them,
and **Start** takes the next run at once. Stopping keeps the free run used.
Starting another run while a twin runs stops the twin the same way.

A digital twin that finishes is kept as a Simulation's run is: the server
saves it for the browser that ran it, under the same limits, and saving it
calls no model. A reload of the page that ran it opens the result again, with
its turns, at the saved run's address (`/sim?tab=sim&replay=<id>`).
**Library** lists it among the saved replays as a digital twin, by its subject
and its change, with its scenario, turns, date and cost. Its row has
**Watch**, which opens the result in the twin's own view, **Copy link** and
**Delete**; **Reports** and **Compare** are for a Simulation's runs, as the
open run says. **Download the record** on the result writes the twin's run file,
which **Choose a file** in Studio, or a drop on the dashboard, opens in the
same view; a file that holds no twin's result, or one that cannot be read, is
refused by its name. While the result is open, **Save** in the run actions menu
writes that same file, and **Copy link**, there and on the result, copies the
saved run's address, which opens on Watch. A saved run of the subject with no
change, started from a Result or over the
[HTTP API](docs/HTTP_API.md#a-run-with-no-change), is listed as "Maria Chen, no
change" and opens the same ways, with "No change" where the change stands. Each
of the two rows says that the other run is kept. **Clear** takes the result off the page and returns
to the Digital twin tab; the saved run stays in Library until it is deleted
there or newer runs take its place. A twin that failed, was stopped or was
replaced by another run keeps nothing. On Watch, a result opened again shows
no dollar, token or call figure.

### Watch a pair

Choose a scenario and two leaders on **Run**, then press **Start**. **Watch**
shows the current crisis, both recorded decisions and figures from each
colony's own grid. Use the colony switch to compare the two sides on a phone.

Over **Start**, a pair asks one optional question, **Who do you think will
win?**, with the two leaders' names as its keys. Press a name to pick it, the
other to change your mind, and the same one again to clear it. The pick
changes nothing in the run and is not sent with it: this browser tab keeps it,
and that run's verdict says whether the judge chose the same leader. A run of
three leaders or more asks nothing, and a saved run says nothing of a pick.

Press **Pause** to hold the turn and its grids while the simulation continues.
Use the run line or step keys to read turns that have arrived. **Play** shows
the arrived turns one at a time from the turn on screen, 6 seconds a turn, and
**Speed** sets that pace to 0.5x, 1x, 2x or 4x. **Latest** takes you back to
the newest turn. Watch and Visualization share the chosen turn and the
playback. The figure histories compare both colonies using each scenario's
readings.

The verdict follows the final turn on **Watch**. It shows the outcome, where
the leaders split, both final colonies and the judge's scores. Open **How the
judge reasoned** when the run includes an explanation. Use **See the full
report** to open the same run in **Reports**, or **Watch it again** to
play the recorded turns back from the first. **Change one thing and run it
again** opens **Run** on that run's scenario with its leaders in view, so you
can change a leader or a figure and press **Start**; it starts nothing itself.
The leaders and figures stand as you last set them for that scenario, or as the
scenario writes them, for a run someone shared and an example too. Leaders
Paracosm wrote for the run, up to eight, are put in place on **Run**, so the
next run has the same ones until you change them. A scenario another visitor
compiled for themselves cannot be run by anyone else, and the verdict says so.
**Share this run** copies a link that plays the run on Watch for anyone who
opens it. It shows once the server has saved the run; a run opened from a file
or kept in this browser alone has no such key. The verdict's keys stand in one
row, which scrolls sideways on a phone. A saved run opened on Watch
plays from turn 1, a turn about every 6 seconds at 1x, and its verdict comes
after the last turn; a link that names a turn opens on that turn. If the run finishes without a
judgment, Watch keeps the final figures and says no verdict came back.

**Stop** asks for confirmation and leaves the turns that already arrived
playable on that page. On a phone using the free run, find **Stop the run** in
the run actions menu. **Save** in the run actions menu keeps the Stop: the file
reopens as a run stopped at its last turn. A run a provider error cut short saves that stop the same way. A fork of a reopened run that stopped, whether by its
reader, a provider error or a server restart, runs as a run of its own with its own **Stop**: the stop and the provider's
error banner stay the parent's, a provider error of the fork's own shows its banner, and the fork's saved file keeps the parent's turns as its history
with no stop but the fork's own. A saved replay plays recorded events without calling a
model. Use **Leave the replay** to return to an empty Watch; **Back** in the
browser opens the replay again.

### Or run the standalone CLI

```bash
npm install -g paracosm

paracosm run                                        # actors.json + default scenario
paracosm run --name "Reyes" --openness 0.85 --turns 6
paracosm dashboard 6                                # auto-launch with 6 turns
paracosm compile scenarios/lunar.json --seed-url <url> --max-searches 5
paracosm init my-app --domain "Submarine crew of 8" --actors 3
paracosm twin sample --n 24 --seed pool-1 --out draws.json     # trait profiles for conversation twins, no model call
paracosm twin check twins.json                                 # exits 1 and names the fields at fault
```

The CLI looks for `actors.json` via `--actors`, then `./actors.json`, then `./config/actors.json`, then a bundled example. `--name` renames the chosen actor, and its written orders take the new name wherever they name the old one. A back-compat `paracosm-dashboard` alias is shipped for existing scripts and Docker invocations.

### Share a sim with a one-click link

The dashboard ships two ways to produce a shareable run link, with no upload step for the viewer.

**From the dashboard UI**, **Share this run** at a verdict on Watch copies `paracosm.agentos.sh/sim?replay=<sessionId>&tab=sim`, which plays the run on Watch. Four more places copy `paracosm.agentos.sh/sim?replay=<sessionId>&tab=viz`, which opens it on the Visualization tab:

- **Share viz link** in the header's run actions menu, while a run is open and has a saved replay. For a digital twin the key is **Copy link**, and its link opens the twin's result on Watch (`&tab=sim`).
- **Share viz link** in a run's detail drawer. Open Library from More, then open the run.
- **Copy viz share link** on a leader's results card in Run.
- **Share** on a Library row whose replay was linked when the run was saved.

All five hit the public `/sessions/:id/replay` SSE endpoint so the viewer streams the stored run directly. Anyone who has the link and can reach the dashboard that made it can watch the run; a link made on a dashboard served at `localhost` opens only on that computer. Every one of these keys shows the link in a field after the press, with whether it was copied and who can open it; when the browser refuses the clipboard or does not answer within three seconds, the note says so and the link stays in the field to copy by hand.

**By URL construction** — any remote `.json` save can be turned into a deep link that fetches, parses, and lands on the tab you choose. No upload step, no preview modal. A file on another site than the dashboard's is fetched after the viewer answers one question that names that site.

```
https://paracosm.agentos.sh/sim?load=<remote-json-url>&tab=viz&autoload=1
```

| Param      | Required | Behaviour |
| ---------- | -------- | --------- |
| `load`     | yes      | URL of the remote `.json` save. Must be `http:` or `https:` and CORS-readable. Pastebins, gists, S3, GitHub raw all work. |
| `tab`      | no       | Tab to open after the run loads. `sim` (default), `viz`, `reports`, `chat`, `library`, `settings`, `studio`. Invalid values fall back to `sim`. |
| `autoload` | no       | `1` or `true` skips the F9 preview modal and confirms the load automatically. Omit to show the preview confirm step. A file on another site still asks the question naming that site first. |

Concrete share links:

```
# r/dataisbeautiful drop — opens straight on the swarm viz
paracosm.agentos.sh/sim?load=https://gist.githubusercontent.com/<user>/<id>/raw/mars-run.json&tab=viz&autoload=1

# Linked from a bug report — opens the reports tab with preview shown
paracosm.agentos.sh/sim?load=https://example.com/runs/diverged-run.json&tab=reports
```

Reports opens at the recorded outcome. Use the contents to jump to Turns, Leaders, Tools, Sources or Details. The Run control opens another saved recording, and turn links keep their position in the URL. Leaders compares recorded colonies and final figures. Download the report offers HTML, PDF and a replayable JSON record.


The `?load=` and `?autoload=` params are stripped after the fetch resolves, so refreshing the page won't re-download. `?tab=` is kept so the URL survives copy/paste. Cross-origin fetches require the host to send permissive CORS headers (`Access-Control-Allow-Origin: *` on Gists, S3 with the right bucket policy, etc.).

---

## The universal result contract

Every simulation returns a `RunArtifact`: one Zod-validated shape exported from `paracosm/schema`. The same shape covers civilization sims (turn-loop), digital-twin runs (batch-trajectory), and one-shot forecasts (batch-point). New results expose `artifact.provenance` with `aiGenerated`, `generator`, and `models` by role.

```typescript
import { RunArtifactSchema, type RunArtifact } from 'paracosm/schema';

const wm = WorldModel.fromScenario(scenario);
const artifact: RunArtifact = await wm.simulate({ actor, maxTurns: 6 });
const parsed = RunArtifactSchema.parse(artifact);   // optional dev-mode validation

switch (artifact.metadata.mode) {
  case 'turn-loop':         // civ sims: per-turn trajectory + decisions
  case 'batch-trajectory':  // digital twin: labeled timepoints over a horizon
  case 'batch-point':       // one-shot forecast: overview + risk flags
}
```

Run JSON, the first replay event, and HTML, PDF and PNG run exports carry `provenance`. Older files can be read without the field. In the dashboard and HTML reports, each model-written block carries `data-ai-generated="true"`. A page with model-written content has one `ai-generated-content` meta tag. Human-written text stays unmarked.

The dashboard shows a disclosure before Start and one at the top of each chat. HTML and PDF reports show one disclosure under the title when a passage is model-written.

For non-TypeScript consumers, `npm run export:json-schema` emits `schema/run-artifact.schema.json` and `schema/stream-event.schema.json`, and `conversation-twin`, `conversation-plan` and `conversation-record` schemas beside them. Python projects generate Pydantic types via `datamodel-codegen`; any ecosystem with a JSON-Schema generator adopts cleanly.

---

## Trait models beyond HEXACO

Actors are not always human. Paracosm ships a `TraitModel` registry with two built-ins for actors and a third for [conversation twins](docs/CONVERSATION_TWIN.md), and registering more is one call.

| Model       | Axes                                                                                              | For                                                                |
|-------------|---------------------------------------------------------------------------------------------------|--------------------------------------------------------------------|
| `hexaco`    | openness, conscientiousness, extraversion, agreeableness, emotionality, honesty-humility           | CEOs, captains, governors, councils, military commanders           |
| `ai-agent`  | exploration, verification-rigor, deference, risk-tolerance, transparency, instruction-following    | Frontier-lab release directors, autonomous coordinators, eval subs |

```typescript
import { WorldModel } from 'paracosm';

const releaseDirector = {
  name: 'Atlas-Bot Release Director',
  archetype: 'Aggressive AI Release Optimizer',
  unit: 'Frontier Lab',
  // hexaco is optional when traitProfile is set; a representative
  // snapshot is also accepted.
  traitProfile: {
    modelId: 'ai-agent',
    traits: {
      exploration: 0.85,
      'verification-rigor': 0.2,
      deference: 0.2,
      'risk-tolerance': 0.85,
      transparency: 0.4,
      'instruction-following': 0.4,
    },
  },
  instructions: 'You weight time-to-market. Verification is overhead.',
};

const wmAi = WorldModel.fromScenario(scenario);
await wmAi.simulate({ actor: releaseDirector, maxTurns: 6, seed: 42 });
```

The orchestrator's `normalizeActorConfig` accepts either shape. End-to-end captures and full surface live in [`docs/COOKBOOK.md`](docs/COOKBOOK.md).

---

## Cost envelope

Running a simulation calls real LLM APIs against the user's key. Paracosm assigns a different model tier per role so flagship cost only lands where it earns its keep (forge-code correctness).

| Preset                | Departments                          | Commander · Director · Judge                       | Reactions                                          | OpenAI / run | Anthropic / run |
|-----------------------|--------------------------------------|-----------------------------------------------------|----------------------------------------------------|--------------|-----------------|
| `quality` (default)   | gpt-6.2-sol · claude-sonnet-5-5      | gpt-6.2-sol (commander), gpt-6.1-terra (director, judge) · claude-haiku-5-5 | gpt-6-luna · claude-haiku-5-5           | ~$0.60       | ~$3 to $7       |
| `economy`             | gpt-6-luna · claude-sonnet-5-5       | gpt-6.1-terra (commander, judge), gpt-6-luna (director) · claude-haiku-5-5 | gpt-6-luna · claude-haiku-5-5           | ~$0.10       | ~$3 to $5    |

Numbers are for one leader over 6 turns. The OpenAI figures double 3-turn Mars Genesis runs of 23 December 2026, with one event a turn: $0.27 and $0.32 on `quality` (5 departments, 100 agents), $0.04 on `economy` (3 departments, 30 agents). More events a turn cost more. Use `economy` for iteration and CI; use `quality` for publishable runs. Explicit `models` entries always win over the preset, so per-role overrides combine cleanly with global defaults.

`WorldModel.simulate` returns a `cost` field with the run's USD spend and its LLM call count; it leaves the token counts empty. Stable system prefixes (the director's instructions, the department prompts) route through a `cacheBreakpoint: true` block, so on Anthropic the shared prefix serves from prompt cache at one-tenth input cost from turn 2 onward once it reaches the model's minimum ([prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)); OpenAI caches a prefix on its own once it reaches the model's minimum (1,024 tokens on GPT-5.6 and later, set by the request on earlier models, [prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching)). The cost payload on each streamed event (`_cost`) carries the tokens, the prompt-cache reads and writes, and the USD the cache saved, per stage.

---

## How a turn runs

Director event → Kernel advance (deterministic, seeded) → Department analysis in parallel (with optional runtime tool forging, each call in a QuickJS WebAssembly instance of its own; an LLM judge approves each forge) → Commander decision (HEXACO-weighted) → Outcome classification → Kernel effects → Agent reactions → Memory consolidation → Personality drift.

Every structured LLM call (director, departments, commander, reactions, verdict) is Zod-validated with retry-with-feedback. Schemas under [`src/runtime/validators/`](src/runtime/validators/). Full per-stage breakdown in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## Seed enrichment

`paracosm compile <scenario.json> --seed-text "..."` or `--seed-url <url>` extracts topics, searches across Firecrawl + Tavily + Serper + Brave in parallel, reranks with Cohere `rerank-v3.5` when `COHERE_API_KEY` is set (Cohere picks the best three of every result the providers return for a query), ingests the result into an AgentOS `AgentMemory.sqlite()` store, and threads citations into department prompts. Bundle cached per-seed. Surface citations land in the dashboard's Reports tab.

---

## Built-in scenarios + APIs

`marsScenario` (100 colonists, 6 turns over 48 years; 5 departments) and `lunarScenario` (50-person south-pole crew; regolith + 1/6g) ship from the `paracosm` root as references for custom scenarios.

Programmatic surfaces: `paracosm` root (`run`, `runMany`, `WorldModel`, `compileScenario`, `createParacosmClient`), plus `paracosm/{compiler,schema,swarm,digital-twin,conversation-twin,core}` for deeper paths. Provider / preset / model defaults can be pinned per client or via `PARACOSM_*` env vars. Full reference + every method signature: [`docs/COOKBOOK.md`](docs/COOKBOOK.md).

For non-SSE consumers there's `POST /simulate` (gated on `PARACOSM_ENABLE_SIMULATE_ENDPOINT=true`) and nine read-and-replay routes under `/api/v1/*`. Wire-level details: [`docs/HTTP_API.md`](docs/HTTP_API.md).

Storage: SQLite through `@framers/sql-storage-adapter` (better-sqlite3, or sql.js when the native module cannot load). Run history (Library) lives in `data/runs.db` under `APP_DIR`, the working directory when unset (`PARACOSM_RUN_HISTORY_DB_PATH` moves it), and saved sessions (Load menu) in `data/sessions.db`; `STORAGE_ADAPTER` and `DATABASE_URL` have no effect on either. Admin write routes (`/admin/sessions/save`, `/admin/data/wipe`, `DELETE /admin/scenarios/:id`, `POST /scenarios/:id/rename`) and the disk write of `POST /scenario/store` (`saveToDisk: true`) require both `ADMIN_WRITE=true` and an `ADMIN_TOKEN` bearer in the `X-Admin-Token` header; off by default. With `ADMIN_WRITE=true` the dashboard's Settings tab shows an Admin Token field, where an operator enters the token once for that browser. The dashboard sends it on Save to Disk, Delete server data, and a scenario's Rename and Delete; Clear local data clears the browser's cached data and lets go of that browser's own run on the server, stopping it when it is running; run history, saved sessions and output files are kept.

On the hosted demo, `PARACOSM_STAFF_POSTS_WEBHOOK_URL` names a Discord webhook that hears of each example run published for the first time: a session an admin pinned with `/admin/sessions/save`, or the run the home page plays. A check every five minutes reads the saved sessions and sends at most one message an hour, with each new run's title and replay link, tagging nobody; a message links ten runs at most, and the rest go with the next. The first check records the examples already published and sends nothing, and `data/staff-feed.db` keeps what was told, so a restart tells nothing twice. A message Discord refuses goes out with the next one; the log names the failure's kind, never the address.

---

## Architecture

```
src/
  index.ts             the package root: run, runMany, WorldModel, compileScenario,
                       the built-in scenarios, trait models, presets and types
  api/                 run() and runMany()
  engine/              scenario contract, compiler and deterministic kernel
    core/              kernel: seeded RNG, state, snapshots, progression (paracosm/core)
    compiler/          scenario draft + source grounding to ScenarioPackage (paracosm/compiler)
    schema/            RunArtifact types and Zod schemas (paracosm/schema)
    digital-twin/      WorldModel as DigitalTwin (paracosm/digital-twin)
    scenarios/         loads Mars Genesis and Lunar Outpost from scenarios/*.json
    data-driven-hooks/ turns a scenario's JSON hooks into runtime hooks
    physics/           per-agent progression physics a scenario names in its JSON
    traits/            trait models: HEXACO, the AI-agent model and HEXACO for a person in conversation
    persona-block/     the prompt text that says who a person is
    conversation-twin/ a conversation twin's record, sampler, item banks and scoring
    registries/        effects, events and metrics
    presets/           actor presets
    provider/          provider key resolution

  runtime/             simulation execution
    orchestrator/      turn pipeline: event director, departments, commander, reactions
    agents/            agent reactions, memory and post-run chat
    world-model/       the WorldModel facade: simulate, replay, fork, intervene, batch
    swarm/             views over a run's agent swarm (paracosm/swarm)
    conversation-twin/ runs a conversation twin's sessions (paracosm/conversation-twin)
    research/          citation and research memory
    validators/        Zod validators for LLM responses
    economics/         cost tracking and pricing
    io/                output writer, artifact assembly, SSE envelopes
    util/              parsers and shared helpers

  llm/                 validated LLM calls shared by the runtime and the compiler
  cli/                 the paracosm command
  server/              the dashboard's HTTP and SSE server
  dashboard/           the React + Vite dashboard at /sim, and the landing page
```

[docs/architecture/INTERNAL_LAYOUT.md](https://github.com/framerslab/paracosm/blob/master/docs/architecture/INTERNAL_LAYOUT.md) describes each folder.

The engine owns the chassis. The scenario owns the domain. The kernel handles state, time, randomness, and invariants. The scenario handles event categories, department instructions, progression hooks, and research citations. The orchestrator connects them.

---

## Built on AgentOS

> "You are not the kind of dead that can be brought back."
>
> *SOMA*, Frictional Games, 2015

Paracosm uses [AgentOS](https://agentos.sh/en) for agent orchestration, LLM dispatch, tool forging, and memory. The composition is what makes the runs feel inhabited rather than scripted: department heads remember, specialists invent tools mid-decision, and the LLM judge holds the line on safety before any forge enters the pipeline.

| AgentOS API                  | Used for                                                              |
|------------------------------|-----------------------------------------------------------------------|
| `agent()`                    | Commander, department, and Event Director agents                      |
| `generateText()`             | LLM calls for event generation and tool evaluation                    |
| `EmergentCapabilityEngine`   | Runtime tool forging; forged code runs in AgentOS's `QuickJSExecutor` |
| `EmergentJudge`              | LLM-as-judge safety review of forged tools                            |
| `WebSearchService`           | Multi-provider seed enrichment with Firecrawl, Tavily, Serper, Brave  |
| `AgentMemory`                | Per-run citation memory with full-text recall                         |

---

## Hosted demo or your own install

| | Hosted demo | Your own install (Apache-2.0) |
|---|---|---|
| Where | [paracosm.agentos.sh/sim](https://paracosm.agentos.sh/sim), in the browser, without an account. A run key on the home page starts a free run on Watch in one press. | Your machine or server: `npm install paracosm` for the SDK and the CLI, `paracosm dashboard` for the same dashboard at `http://localhost:3456`. To reach it by another name (a LAN name, a server behind a proxy), list the name in `PARACOSM_ALLOWED_HOSTS`, and from another machine also set `HOST=0.0.0.0`. |
| Model keys | The host's keys, or your own OpenAI or Anthropic key entered in Settings. | Your own keys, from the environment or a `.env` file. |
| Limits | Runs on the host's keys are capped in turns, population, departments and leaders (two), and each IP address has a daily run limit, under one daily total across every address; a Digital Twin run on the host's keys counts against both. Quickstart compiles count against a daily compile limit, and its grounding, actor and URL requests against a daily limit of their own. Your own key lifts the run caps and the run limit for a run you start, a Digital Twin run included; live search there runs only on search keys you bring. | No hosted quotas: the SDK and `paracosm run` cap no turns, population, departments or daily runs. The API has its own bounds: `runMany()` and `WorldModel.quickstart()` take 2 to 6 actors and throw outside that range (more run through `wm.batch`, whose runs keep no snapshots and cannot be forked), `run()` runs two and returns the first, and a dashboard run takes 2 to 300 actors (a fork takes 1). The dashboard server limits runs on its own keys to `RATE_LIMIT` per IP address per day (1 when unset); `RATE_LIMIT=0` turns the limit off. `RATE_LIMIT_GLOBAL` adds a total a day across every address (none when unset, outside the hosted demo). |
| Cost | Free to try. | Free. You pay your model provider for the runs you make. |
| Support | Community via Discord and GitHub. | Community via Discord and GitHub. |

Commercial, partnership and sponsorship inquiries go to [team@frame.dev](mailto:team@frame.dev).

---

The hosted home, dashboard, About, FAQ, Contact, Privacy, Terms and API reference count visits subject to the site's [analytics choices](https://paracosm.agentos.sh/privacy#analytics). A missing page counts only whether the error occurred in the reference or elsewhere. The email unsubscribe page carries the site's foot without Analytics choices and sends no telemetry.

## Links

|                |                                                              |
|----------------|--------------------------------------------------------------|
| Live demo      | [paracosm.agentos.sh/sim](https://paracosm.agentos.sh/sim)   |
| Landing page   | [paracosm.agentos.sh](https://paracosm.agentos.sh)           |
| About          | [paracosm.agentos.sh/about](https://paracosm.agentos.sh/about): what Paracosm is, who builds it, how to try it |
| FAQ            | [paracosm.agentos.sh/faq](https://paracosm.agentos.sh/faq): cost, API keys, data, license and how a run works |
| Contact        | [paracosm.agentos.sh/contact](https://paracosm.agentos.sh/contact): team@frame.dev, issues and contributions |
| Privacy        | [paracosm.agentos.sh/privacy](https://paracosm.agentos.sh/privacy): what the site and the hosted demo count and keep |
| Terms          | [paracosm.agentos.sh/terms](https://paracosm.agentos.sh/terms): the terms for the site and the hosted demo |
| API docs       | [paracosm.agentos.sh/docs](https://paracosm.agentos.sh/docs) |
| HTTP API       | [docs/HTTP_API.md](https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md) |
| Cookbook       | [docs/COOKBOOK.md](https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md) |
| Conversation twins | [docs/CONVERSATION_TWIN.md](https://github.com/framerslab/paracosm/blob/master/docs/CONVERSATION_TWIN.md): a simulated person who talks with your agent |
| FAQ            | [docs/FAQ.md](https://github.com/framerslab/paracosm/blob/master/docs/FAQ.md): dice, models, seeds, replay and forks |
| npm            | [npmjs.com/package/paracosm](https://www.npmjs.com/package/paracosm) |
| AgentOS        | [agentos.sh](https://agentos.sh/en)                              |
| Discord        | [wilds.ai/discord](https://wilds.ai/discord)                  |

## Contributing and support

| Guide | What |
|---|---|
| [Contributing](https://github.com/framerslab/paracosm/blob/master/CONTRIBUTING.md) | Development setup, commit and pull request rules, review threads, contribution licensing |
| [Releasing and deploying](https://github.com/framerslab/paracosm/blob/master/CONTRIBUTING.md#releasing-and-deploying) | What a merge to master deploys and when npm publishes |
| [Agent instructions](https://github.com/framerslab/paracosm/blob/master/AGENTS.md) | Commands and conventions for coding agents |
| [Code of Conduct](https://github.com/framerslab/paracosm/blob/master/.github/CODE_OF_CONDUCT.md) | Community standards |
| [Security Policy](https://github.com/framerslab/paracosm/blob/master/.github/SECURITY.md) | Reporting vulnerabilities privately |
| [Support](https://github.com/framerslab/paracosm/blob/master/SUPPORT.md) | Where to get help |

## License

Apache-2.0

The landing page, the About, FAQ and Contact pages, the dashboard and the API docs load their fonts from the site itself: Inter and JetBrains Mono, in `assets/fonts/`, from the `@fontsource-variable/inter` and `@fontsource-variable/jetbrains-mono` packages. Both fonts are under the [SIL Open Font License 1.1](https://openfontlicense.org/open-font-license-official-text/); the licence texts are `assets/fonts/LICENSE-Inter.txt` and `assets/fonts/LICENSE-JetBrains-Mono.txt`.

---

<p align="center">
  Built by <a href="https://frame.dev">Frame.dev</a><br />
  <a href="mailto:team@frame.dev">team@frame.dev</a>
</p>
