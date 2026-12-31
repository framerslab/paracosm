# Paracosm Architecture

Paracosm is an **agent swarm simulation framework for structured world modeling with LLMs**. It compiles prompts, documents, URLs, or scenario JSON drafts into a typed `ScenarioPackage`, then runs it as one or more timelines from identical starting conditions. In each timeline an LLM event director writes the unscripted crises from what has happened so far, and a leader with a HEXACO (or other trait) profile directs a swarm of specialist departments and ~100 personality-typed agents through a deterministic kernel. Change one thing between timelines (the leader or an event at a past turn) and the outcomes differ measurably. Fits the structured / LLM-based / top-down-swarm branch of the 2026 world-model taxonomy; see [`docs/positioning/world-model-mapping.md`](positioning/world-model-mapping.md) for the placement against adjacent categories.

This document covers the full system: how scenarios become simulations, how the agent swarm runs (leader → specialists → cells), how tools get forged at runtime, how the swarm exposes itself to consumers via the public API, how the chat system maintains character consistency, and how the universal schema enables arbitrary scenario types.

## System Overview

```
┌─────────────────────────────────────────────────────────────┐
│                   World Source Material                       │
│  Prompt / brief / URL / scenario JSON draft                  │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                      Scenario Compiler                       │
│  Validated ScenarioPackage + LLM-generated runtime hooks      │
│  Cost: ~$0.10. Cached to disk after first compile.           │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                    Deterministic Kernel                       │
│  RNG (seeded), state machine, metric updates, progression    │
│  Same seed + same decisions = same numerical outcomes         │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                     Runtime Orchestrator                      │
│  Turn pipeline: Director → Kernel → Departments → Commander  │
│  All leaders run in parallel (pair via Promise.all, cohort   │
│  via bounded worker pool sized to economics.maxConcurrency)  │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│                       Agent Swarm                            │
│  1 leader → 5 specialist departments → ~100 cells           │
│  Per-agent: HEXACO traits, mood, family edges, memory       │
│  Surfaced on RunArtifact.finalSwarm + paracosm/swarm        │
└─────────────────┬───────────────────────────────────────────┘
                  │
                  ▼
┌─────────────────────────────────────────────────────────────┐
│              Dashboard (React/Vite) + SSE Stream             │
│  Side-by-side visualization, reports, chat, event log        │
│  Living-swarm grid renders the cell population per turn     │
└─────────────────────────────────────────────────────────────┘
```

## The Engine

### Scenario Definition

A scenario JSON file is the runtime contract that describes the simulation domain. It does not contain any code. Prompt text, briefs, and URLs can ground the contract through the compiler, but the kernel only runs the validated `ScenarioPackage`. The engine handles crisis generation, state transitions, tool forging, and personality drift. The scenario handles domain vocabulary and structure.

```json
{
  "id": "mars-genesis",
  "labels": { "name": "Mars Genesis", "populationNoun": "colonists", "settlementNoun": "colony" },
  "setup": { "defaultTurns": 6, "defaultSeed": 950, "mortalityDice": "life", "defaultStartTime": 2035, "defaultTimePerTurn": 8 },
  "departments": [
    { "id": "medical", "label": "Medical", "role": "Chief Medical Officer", "instructions": "Analyze health impacts..." },
    { "id": "engineering", "label": "Engineering", "role": "Chief Engineer", "instructions": "Analyze infrastructure..." }
  ],
  "metrics": [
    { "id": "population", "format": "number" },
    { "id": "morale", "format": "percent" }
  ]
}
```

**Any domain works.** Mars colonies, submarine habitats, space stations, medieval kingdoms. The engine is domain-agnostic. The compiled scenario contract defines what gets simulated.

**Terminology.** The `labels.populationNoun` (plural, e.g. `colonists` → `crew` → `subjects`) and `labels.settlementNoun` (singular, e.g. `colony` → `habitat` → `kingdom`) fields flavour every user-facing string in the dashboard: help legends, roster headers, empty states, ARIA labels, report copy. The engine defaults to `colonists` / `colony` when omitted (Mars heritage), but non-Mars scenarios should override both. Singular/capitalized variants are derived automatically by the dashboard's `useScenarioLabels()` hook. The run's prompts read the same labels through [`scenario-words.ts`](../src/runtime/util/scenario-words.ts), `labels.actorNoun` naming the leader, and read the world through [`scenario-state.ts`](../src/runtime/util/scenario-state.ts): the kernel seeds its Mars-heritage metrics and politics (power, food, water, pressurized volume, life support, modules, science, Earth dependency, governance, independence pressure) only in a run whose scenario declares them in `world`, or a run with no scenario, so a run's state, turn events, outcome effects and saved run carry only what its scenario declares, plus the population and morale every run has. Progression reads food and life support only where a run carries them. A saved run that carries the Mars defaults loads, forks and replays with them, and a prompt names them only when the scenario declares them.

**Death dice.** `setup.mortalityDice` says how each person's death dice are kept: `"year"` (the default), a die of its own for each cause in each year, or `"life"`, one die for each cause for the person's whole life. Mars Genesis, Lunar Outpost and the deep-ocean station declare `"life"`, and so does a run given no scenario, which runs Mars Genesis, kernel included. Every scenario compiled from a prompt declares `"life"` as well: the compiler writes it on each compile ([`seed-draft-world.ts`, lines 671 to 673](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/seed-draft-world.ts#L671-L673)), and one compiled before that keeps a die a year. Atlas Lab, Q-Scope Corp, the Dual Superintelligence Council, the Digital Twin and a `SimulationKernel` constructed with no scenario keep a die a year. The kernel records the choice in `metadata.mortalityDice`, so a saved run and a fork of one keep the dice they were saved with. See Mortality below.

### Seed Enrichment & Citation Flow

The compiler accepts real-world source material (`--seed-text` or `--seed-url`) and threads citations end-to-end through the simulation:

```
SEED                            (text or URL: Firecrawl extracts markdown)
  ↓
EXTRACT                         (LLM → topics, facts, searchQueries, crisisCategories)
  ↓
SEARCH                          (AgentOS WebSearchService: Firecrawl + Tavily +
                                  Serper + Brave in parallel, semantic dedup,
                                  RRF fusion, optional Cohere rerank-v3.5)
  ↓
KNOWLEDGE BUNDLE                (topics[].canonicalFacts[], categoryMapping)
  ↓ runtime init
RESEARCH MEMORY                 (AgentOS AgentMemory.sqlite, one per run: full-text recall)
  ↓ per event
research.recall(query, keywords, category)  (memory recall within the category's topics)
  ↓
LIVE SEARCH OR BUNDLE           (with liveSearch on: `aggressive` always searches, `adaptive`
                                  when recall found under 2 facts, `gated` when it found none;
                                  no search or no results: the recalled facts, or the bundle)
  ↓
DEPARTMENT PROMPT               (citations injected as `[claim](url)` markdown)
  ↓
DEPARTMENT REPORT               (LLM returns citations[]; orchestrator auto-fills
                                  from packet if LLM omits them: provenance
                                  guarantee)
  ↓
SSE specialist_done event       (citationList[]: text, url, doi)
  ↓
DASHBOARD REPORTS TAB           (clickable citation links beneath each summary)
```

Each run makes its own research memory at its start and closes it at its end, so the two leaders of a pair share no store and no recall cache, and the first to finish leaves the other's untouched. A scenario reads only its own bundle: one with no citations (Atlas Lab ships none) gets empty packets. A milestone event reads the bundle by category. A recalled packet carries the facts the store found among the topics of the event's category (any topic, when the bundle does not map the category), with that category's counterpoints and department notes.

The Event Director also receives the knowledge bundle's `topics` and `categories`. Its `researchKeywords` and `category` fields stay grounded in actual citation entries, so retrieval downstream finds matches. For a scenario compiled from a prompt the categories are the keys of its category tables, so every category the director can name has a table (see [What a scenario compiled from a prompt declares](#what-a-scenario-compiled-from-a-prompt-declares)).

### Scenario Compiler

The compiler turns a scenario JSON draft plus optional prompt/document/URL grounding into a runnable `ScenarioPackage` by generating TypeScript hook functions via LLM calls:

| Hook | What it generates | Called when |
|------|-------------------|------------|
| `progressionHook` | Between-turn state updates (radiation, bone density, etc.); it gets the step as `timeDelta` in the scenario's unit and as `yearsDelta` in years, with `yearsSinceStart` and `yearsPerUnit` | Between turns, once for each year a turn spans and once for a part of a year left over (see Mortality) |
| `departmentPromptHook` | Department-specific analysis context | Before each department analyzes |
| `fingerprintHook` | Timeline classification from final state | After simulation completes |
| `politicsHook` | Political/social effects for each category and outcome | After each event's outcome |
| `getMilestoneEvent` | Fixed narrative events (Turn 1 founding, final assessment) | Turn 1 and final turn |
| `reactionsHook` | Colonist personality-aware reactions | After each commander decision |

Before it keeps a generated `fingerprintHook` or `departmentPromptHook`, the compiler calls it on a state built from the draft's own `world` declarations, and a draft that declares no `world` is tried on the head count and morale, the two values a run of it holds.

A compiled `progressionHook` draws no random numbers. Its `ctx` reaches it as data (see Where generated code runs), so the kernel's generator arrives with no function to call, and the prompt asks for none: it tells the model to write an effect that has a chance as its expected value, scaled by the step's length, and never to call `Math.random`. The kernel keeps every roll: each one about a person draws from a stream keyed by the seed, the turn, the step, the person and what is rolled for, and the turn's own generator names the children born in it and draws their traits ([`progression.ts`](../src/engine/core/progression.ts)). A hook that drew from either would move those dice.

#### Where generated code runs

A code hook is text a model wrote, and the compiler and every run call it. Each call evaluates the text in a `node:vm` context of its own ([`own-context.ts`](../src/engine/compiler/own-context.ts), used by [`sandbox-runner.ts`](../src/engine/compiler/sandbox-runner.ts)). Code a department forges at run time runs elsewhere, in AgentOS's QuickJS executor (see Emergent Tool Forging).

Node's documentation says "The `node:vm` module is not a security mechanism. Do not use it to run untrusted code." ([vm](https://nodejs.org/api/vm.html)). The runner does not change that: the code runs in the server's process and on its heap. What the runner does:

- **Nothing of the host goes in.** The context is made from an object with no prototype and no properties. Arguments go in as JSON text that the context parses with its own `JSON.parse`. Every value the code sees, and every constructor it can reach from one, was made by the context, and the context refuses text compiled through them (`codeGeneration: { strings: false, wasm: false }`).
- **Only a string comes out.** The result is encoded inside the context, under the time limit, and decoded by the host. The host reads no property of a value the context made, a thrown value included, and Node is told not to either (`displayErrors: false`).
  - A hook's result comes back as a primitive as it is, `NaN` and `-0` included, or an object through JSON; a function or a symbol is refused.
  - The people a progression hook hands back come through JSON with every number as the hook left it: a `NaN` or an `Infinity` stays that number, where JSON would write `null`, which the kernel's rules read as 0.
- **Globals are an allow-list.** `Object`, `Function`, `Array`, `String`, `Number`, `Boolean`, `Symbol`, `BigInt`, `Date`, `RegExp`, `Math`, `JSON`, `Intl`, `Map`, `Set`, `WeakMap`, `WeakSet`, the error constructors, the number and URI functions, `escape`, `unescape`, the values `NaN`, `Infinity` and `undefined`, and a `console` that does nothing. `Function` compiles no text, and neither does any other constructor in the context. Every other global is deleted before the code runs, `Promise`, `Proxy`, `Reflect`, `WebAssembly`, `SharedArrayBuffer`, `Atomics`, `WeakRef`, `FinalizationRegistry`, `ArrayBuffer`, the typed arrays, `globalThis` and `eval` among them, with `Array.fromAsync`, `Symbol.for` and `Symbol.keyFor`.
- **Synchronous only.** A text holding the word `async` or `import` is refused before it runs (in a string or a comment too), and with no `Promise` the code cannot make one, so nothing is left queued when a call returns.
- **No stack traces** for errors made in the context, and a **time limit** of 1 second a call.

What stays open: memory is not limited, so code that fills the heap ends the process; a long-running built-in is not interrupted until it returns; and a defect in V8 or in Node's context code is not contained. A boundary that holds against those is a separate process or an isolate.

A compile restores a hook from the disk cache under a key made of the scenario JSON and `COMPILE_SCHEMA_VERSION`, so a cached hook may be text an earlier build accepted. Before it restores a code hook, the compile checks it twice without running it (`cachedHookRefusal` in [`index.ts`](../src/engine/compiler/index.ts)):

- under the runner's rules (`validateHookCode`): a hook the runner refuses fails on every call;
- for the name of a built-in the context does not hold (`removedBuiltInNamedIn` in [`own-context.ts`](../src/engine/compiler/own-context.ts)), a typed array, `Promise` or `Symbol.for` for example: such a hook loads, then throws at the call that reaches the name, and no caller of a hook catches that. The list of those built-ins is read from a context the runner prepares, so it is the runner's own on the Node it runs on.

A hook that fails either check is generated again, with one `[compile]` line that gives the reason; the scenario's other cached hooks are kept with no model call. The server's boot restore of a saved scenario (`CompileOptions.restore` in [`types.ts`](../src/engine/compiler/types.ts)) calls no model: a saved hook that fails either check keeps the compiler's fallback, with the same `[compile]` line. A freshly generated hook is held to the second check too, before its smoke test, and asked for again with the reason, so the cache holds no hook its restore would refuse.

What this holds after a deploy that changes the runner's rules or what its context holds: a compile restores every cached hook that passes both checks with no model call, and calls the model once for each hook that does not. A server restores its saved scenarios at boot with every saved hook that passes both checks; each one that does not keeps the compiler's fallback, and raising `COMPILE_SCHEMA_VERSION` compiles every saved scenario again at the next boot, on the keys that compile may use. The checks read the text and take no path through it. The second reads code only: a name in a string, a template's text, a regular expression or a comment is not counted. It does count a name the hook never reaches, or one the hook declares for itself, so such a hook is generated again though it would have run. It reads a member where its name is written, after a dot or in brackets as a string (`Symbol['for']`). A built-in the hook reaches without writing its name, through a key it computes for example, is not found: that hook is restored and throws at the call that reaches the built-in. A restored hook is not run through its smoke test, so a hook that fails for any other reason (a key the state does not hold, say) is restored as it is and fails where it did before.

Compilation costs ~$0.10 and is cached to disk. The compiler accepts `--seed-text` and `--seed-url` for domain research, and `--no-web-search` to skip web enrichment (on Ollama web enrichment is off unless `--web-search` or `webSearch: true` turns it on: `searchesByDefault` in [`providers.ts`](../src/engine/provider/providers.ts) holds that default for the compiler, the command line, `POST /compile` and the brief's grounding pass). `compileFromSeed` (`WorldModel.fromPrompt`, the Quickstart) is the prompt-only wrapper: a model drafts this same JSON contract from a prompt or a document, and the draft is normalized, checked and compiled.

#### Providers

Every model call, in the compile and in the run, goes through AgentOS with the provider, the model and the address of its compile or run. `LlmProvider` is AgentOS's own provider id, so `provider` takes any text provider AgentOS supports (`textProviderIds()` in [`providers.ts`](../src/engine/provider/providers.ts) lists the ones the installed AgentOS registers), and a provider a later AgentOS adds works with no change here. Facts about a provider (its key and address variables, its default models) come from AgentOS's registry; one small table keyed by AgentOS's ids holds the rest (Ollama runs on this machine and costs nothing; OpenAI and Anthropic fall back to each other), with key optional, cost unknown and no fallback for an id it does not name. Ollama runs offline: `ollama pull qwen2.5:14b`, then `run(prompt, { provider: 'ollama', model: 'qwen2.5:14b' })` or `paracosm run 4 --provider ollama --model qwen2.5:14b`. Its calls go to `baseUrl`, else `OLLAMA_BASE_URL`, else `http://localhost:11434`, with no key and an empty fallback chain, each with a limit of its own (`localCallLimits`: `requestTimeoutMs`, else `PARACOSM_REQUEST_TIMEOUT_MS`, else one hour) and the run's stop signal, after a check ([`local-check.ts`](../src/engine/provider/local-check.ts)) that Ollama answers and holds each model; the run's cost is 0. A run on such a provider records it in its file (`scenarioExtensions.modelRouting`) and its first frame, with a digest of its address, so a fork and a chat on a saved copy run on the same model at the same address. Steps: [Run it offline with Ollama](../README.md#run-it-offline-with-ollama).

#### What a scenario compiled from a prompt declares

The draft a model fills carries the scenario's nouns, its setup, its departments and its metrics. For each metric it carries an `id`, a `format`, an optional `better`, a `label`, a start (`initial`) and, where they apply, a `unit`, a floor (`min`) and a ceiling (`max`). A metric may also carry a mark, `sustains: true`, for a supply that sustains the people ([`compile-from-seed.ts`, lines 104 to 107](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/compile-from-seed.ts#L104-L107); the prompt's line for it is [line 165](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/compile-from-seed.ts#L165)). For the scenario it carries a list of category tables (`effects`), each a `category` with its `entries`, and each entry a `metric` and a `change` ([`compile-from-seed.ts`, lines 25 to 103](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/compile-from-seed.ts#L25-L103); the prompt's two sections are [lines 145 to 165](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/compile-from-seed.ts#L145-L165)). The label, the start, the unit, the floor, the ceiling, the mark and the tables are optional and lenient: one the model leaves out, or writes with the wrong type, reads as absent and takes a default. None of them can fail a compile.

[`seedDraftToScenarioJson`](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L168) turns the draft into the scenario JSON `compileScenario` takes. It calls no model, the same draft gives the same JSON text, and it repairs and never rejects: each default and each repair prints one `[draft]` line. `compileScenario` itself is not changed, so a JSON draft keeps exactly what its author wrote.

What the compiled scenario declares:

- **A world that holds every declared score.** `world.metrics` has one field for each metric of the draft, keyed by the draft's id, so a run's state holds each score and the verdict reads it. `metrics` gives each a `label` and the `source` `metrics.<id>`, and `ui.headerMetrics` names the first four other than `population` and `morale`, which the dashboard shows in each leader's own bar.
- **Starts.** A percent with no start starts at 50, a number at 100 and a currency at 1,000,000. A number or a currency with a ceiling and no start starts at the midpoint of its floor and its ceiling. A start outside its bounds is moved to the bound it passed. A number or a currency that starts at 0 or more has a floor of 0 unless the draft gives one. No start, floor or ceiling is larger than 1e15 in size ([lines 33 to 38](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L33-L38) and [224 to 341](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L224-L341)).
- **A percent in points.** A percent is held from 0 to 100, as the deep-ocean station holds Hull Integrity, because the outcome step rounds a change to two decimals ([`effects.ts`, line 158](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/registries/effects.ts#L158)): on a 0 to 1 fraction the smallest change would be a whole point. A draft with two or more percent metrics whose every given start lies between 0 and 1 is read as written in fractions, and its percent starts and its entries on percent metrics are multiplied by 100.
- **The engine's own two values.** A declared `morale` is held from 0 to 1 as the kernel holds it: a start between 0 and 1 is kept, a start in points is divided by 100, and any other is 0.85, the kernel's own. A table entry on `morale` above 1 and at most 100 in size is read as points in the same way and divided by 100, since the draft is asked for a percent's change in points. A declared `population` starts at the roster's size, and the draft's start and range for it are not kept.
- **Category tables with bounded entries.** Each score has a scale: the distance it can move before something stops it, which is the smallest of its start less its floor, its ceiling less its start, and the size of its start (`morale`: its range, 1). An entry is held between a hundredth and a twelfth of its score's scale, never under 0.01, and a default entry is a twentieth of the scale in the score's better direction ([lines 40 to 48](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L40-L48) and [87 to 136](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L87-L136)). The twelfth comes from what one decision can do. The outcome multiplies a cost by `max(0, 2 - e)`, where `e` is the outcome's multiplier, -2 at a bold failure, plus the personality term (0.21 at most), the noise (0.1) and the tool term (0.5): 4.81 at the worst ([`effects.ts`, lines 153 to 158](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/registries/effects.ts#L153-L158); [`orchestrator/index.ts`, lines 1683 to 1708](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/runtime/orchestrator/index.ts#L1683-L1708)). The department effects the leader adopts add at most the score's largest entry ([`commander-policy.ts`, lines 87 to 124](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/runtime/orchestrator/commander-policy.ts#L87-L124)). So the worst decision moves a score 5.81 twelfths of its scale, 0.484 of it, and no single decision takes a declared score other than `morale` from its start to its floor or its ceiling. `morale` is the exception: its scale is its range, not its distance from its start, and the flat morale costs of forged tools come on top. The bound is about the start: entries are fixed numbers, so a score that has moved near a bound over several turns can reach it later. A count that starts empty (a start of 0 with no ceiling) has no scale: its entry is 0.01 or more, 1 by default, and no larger than 1e15 in size, the size a start is held to, so its outcome stays a finite number.
- **Tables for every score.** A draft's first eight tables and each table's first four entries are kept. An entry on a metric the draft does not declare, on `population`, or of 0 is dropped. A draft with fewer than three tables gets `infrastructure`, `resource` and `psychological`, the categories of the Event Director's own canned events, each with the default table, until it has three ([lines 50 to 60](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L50-L60) and [343 to 470](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/seed-draft-world.ts#L343-L470)). A declared score no table names is added to every table, and one that neither the first nor the last table names is added to the last: a milestone whose category has no table runs under the first table on turn 1 and the last on the final turn, so a run of two turns with such milestones applies no other. A milestone the compile writes with a category a table holds runs under that table, so once the milestones are written, a declared score that neither of the two tables they run under names is added to the final turn's table (`coverMilestoneTables` in [`seed-draft-world.ts`](../src/engine/compiler/seed-draft-world.ts)).
- **The offered categories are the tables' keys.** After the compile, `knowledge.categoryMapping` holds the tables' keys in order and no other ([`compile-from-seed.ts`, lines 257 to 270](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/compile-from-seed.ts#L257-L270)). The categories the seed extraction names are free text that no table carries, so they leave the mapping; its topics stay, and a table key with no topic of its own maps to every topic, so a milestone, which reads research by its category alone, still gets the seed's facts.
- **A supply marked only through the veto.** No metric is marked unless its draft marks it, and only `sustains: true` is a mark. A mark stays only where it passes the seven rules of [`sustainsVeto`](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/seed-draft-world.ts#L195-L310), listed under [The rules a marked supply passes](#mortality). A mark a rule refuses is dropped, with one `[draft]` line that names the rule and the reason, and the compile goes on. The rule on a mark no table names reads the draft's own tables, the first eight, which are the ones a compile keeps, before a table left with no entry takes the default table, which names every score ([lines 591 to 623](https://github.com/framerslab/paracosm/blob/cebe3dd19c9d43584357005e3c56d19c04730d76/src/engine/compiler/seed-draft-world.ts#L591-L623)); a draft whose every table comes from the defaults ends with no mark, and so does a supply that only a ninth or later table names. The rule on a plain quantity reads the unit the draft wrote: a number or a currency the draft gives in `%` or `frac` loses that unit in its world field, and its mark with it.
- **One death die for a life.** Every compile writes `setup.mortalityDice: "life"` ([lines 671 to 673](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/seed-draft-world.ts#L671-L673)). It is the compiler's own choice, not a field the draft carries.

[`validateSeedWorld`](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/src/engine/compiler/validate.ts#L160) holds a compiled scenario to these rules, and the tests require that it reports nothing for every fixture draft and for every default and repair.

A compiled scenario whose draft marks no supply, or whose every mark is refused, keeps no landing amount, so its supply level reads 1 (see Mortality).

A scenario compiled before this version keeps what it was saved with: `compileScenario` passes a saved scenario's `world`, `effects` and `setup` through as written, and nothing reads a scenario's shape at load to fill one in. Such a scenario holds the head count and morale, and compiling its prompt again gives it a world. One compiled with a world and before the mark and the die holds its scores, marks no supply and keeps a die a year, and compiling its prompt again gives it the die.

### Deterministic Kernel

The `SimulationKernel` manages all numerical state. It is deterministic: given the same seed, the same commander decisions and the same department reports, it produces identical outcomes. What the seed fixes, what the model decides and what stops the model from moving the numbers, in plain words: [FAQ](FAQ.md#what-decides-what-happens-in-a-run-the-dice-or-the-model).

The kernel tracks:
- **Colony metrics**: population, morale, food reserves, power, infrastructure modules, science output
- **Agent population**: each colonist has health (alive, psychScore, conditions), career (role, rank, specialization), social (partner, children, friends), and narrative (featured, quotes) data. Generated people work in the scenario's own departments, under their labels; Mars Genesis keeps its own trades
- **Progression**: between-turn updates (aging, mortality, births, career advancement, personality drift). Ages, experience and the yearly rates are in years: the kernel converts a turn's elapsed units with `setup.yearsPerTimeUnit`, else the length of the unit `labels.timeUnitNoun` names (year 1, quarter 1/4, month 1/12, week 1/52, day 1/365, hour 1/8760, any other word 1), and keeps the factor in `metadata.yearsPerUnit`, which snapshots carry. A state saved without it reads 1.

**An event's outcome.** Each event's options declare only whether they are risky (`isRisky`), and the event declares `riskSuccessProbability`, the risky option's chance of success. The run's state moves that chance (morale above 0.7 adds 0.1, a food store above 12 months adds 0.05 in a run that carries one, a population above 150 takes 0.05), within 0.1 and 0.9. A safe option halves the risky option's chance of failure: its chance is `(1 + risky) / 2`, between 0.55 and 0.95, so it always has the better chance and can still fail. The rule is fixed in the engine because no option carries a probability of its own. The run makes one draw per event, from the run's seed, the turn and the event's index, so both leaders of a pair run face the same luck; the draw meets the chosen option's chance, and on one draw a risky option can fail where a safe one succeeds. The chosen option is the decision's `selectedOptionId` when the event offers it (by id, or by label written where the id goes), else the option the decision's text names (`resolveChosenOption`); an id the event does not offer is not a choice. A decision that names no option reads as safe, as when the commander's reply falls back to deferring to the departments. The outcome is `risky_success`, `risky_failure`, `conservative_success` or `conservative_failure` ([`progression.ts`](../src/engine/core/progression.ts), `outcomeSuccessChance`). A saved run keeps the outcomes it recorded: replay re-runs the between-turn steps from its snapshots and never draws an outcome again.

Four things move the numbers during a turn. The first three add to the value they name, within the range the scenario declares (`min` and `max` in `world.metrics`, `world.capacities` and `world.politics`); the fourth moves people:

- **A selected policy effect.** The effects a commander selects are added to the current values, and two on one key add up. Every department numbers its effects from `effect_1`, so the commander's list names each as `<department>/<id>`, and the commander puts the keys it adopts in `selectedPolicies` (`selectedEffectIds` is read too). A selection reads with the type or the description written after the key (`medical/effect_1 (risk_mitigation)`), and several keys in one string, split by commas or semicolons (`medical/effect_1, engineering/effect_1`), all apply. A key matches as written first, and in another case only when one effect has it; a key that names two effects (two effects under one key, or keys that differ only by case) applies neither. A bare id names an effect only when one report holds it; held by two reports, as `effect_1` usually is, it names neither and is logged with the keys that name two. An effect selected twice counts once. The run logs what moved as `[policy] effects`, each selection that names no effect as `[policy] no effect named by`, and each that names more than one as `[policy] more than one effect named by, none applied`. A report's `proposedPatches` move nothing: they came from every report, whether or not the commander picked from it, and set values outright past one decision's bound, so only selected effects move the state. A patch that names `metrics`, `politics` or `agentUpdates` is logged as `[policy] department patches set nothing`, with what each department asked; one that holds only notes in words, as the live runs' reports do, logs nothing. An effect moves only keys the run holds as numbers in its metrics (capacities included) or its politics: each department's report format lists them with their field (`systemDelta` or `politicsDelta`), label, unit and range, and its example names them (`src/runtime/orchestrator/forge-guidance.ts`). The run validates every report with a schema built for those keys (`departmentReportSchemaFor`), which refuses an effect that names any other key and names the held ones, so the model is asked again. A report that still names one after its retries keeps the rest: the run takes the newest reply that passes the plain report schema (an older one when the last came back as prose with no JSON), drops those keys from its effects (`salvageDepartmentReport`) and logs them as `[<department>] effect keys not held, dropped`, with the keys the run holds, and its summary, risks and held effects stand. The call counts in the run's `schemaRetries.DepartmentReport.salvaged`, and goes out as a `validation_fallback` stream event with `salvaged: true` and the dropped keys in `droppedKeys` (`sendDepartmentReport` in [`department-report.ts`](../src/runtime/orchestrator/department-report.ts)). The empty fallback report, which has no effects, is left for a call none of whose replies passes the plain schema. A key the run does not hold reaches the policy step only from a caller that validated its reports with the plain schema (`DepartmentReportSchema`); it moves nothing and is logged as `[policy] effect keys not held, dropped`, with the keys the run holds, and the turn artifact records it in `policyKeysDropped`.
- **An outcome's category table.** The scenario's `effects` table lists what an event brings at an ordinary response, and scales by outcome. A key moves the metric or the politics value the run holds under it; a key the run holds in neither is dropped. An entry is helpful or harmful by its sign and its key's direction: a fall is harmful on a key that is better higher, a rise on one the scenario's `metrics` declare `better: "lower"` (keyed by the last part of the metric's `source`, or its `id`; a metric with neither names no key and is skipped). A milestone runs under the category its scenario declares where the scenario has a table for it: Mars Genesis's Landfall reads the `infrastructure` table and its Legacy Assessment the `political` one, as do Lunar Outpost's Lunar Arrival and Mission Review. A milestone whose category has no table runs under the first category the knowledge bundle maps on turn 1 and the last on any later turn (`milestoneCategory` in [`effects.ts`](../src/engine/registries/effects.ts)). With `e` the outcome's multiplier plus the personality, noise and tool modifiers:

  | Outcome | Multiplier | A helpful entry `v` (`v × e`) | A harmful entry `v` (`v × max(0, 2 − e)`) |
  | --- | --- | --- | --- |
  | `risky_success` | 2.5 | 2.5v | 0 |
  | `conservative_success` | 1 | v | v |
  | `conservative_failure` | -1 | -v | 3v |
  | `risky_failure` | -2 | -2v | 4v |

  A failed response loses the gains a good one would bring, and a harmful entry stays a cost: Atlas Lab's `safety_breach` lowers `alignmentBench` by 0.04 at a conservative success and by 0.12 at a conservative failure. A harmful entry in a table that adds people (Atlas Lab's `talent` raises the burn rate with the head count) is their cost and moves by `v × e` with them.

  The tool modifier adds to `e` what the event's departments forged during the event: 0.04 for each approved tool the ledger first recorded this turn, 0.02 for each other approved forge, 0.06 off for each forge the reviewers rejected, and an innovation bonus of `ln(1 + n) × 0.03`, where `n` is the run's tools so far: each approved tool once, the count `turn_done` carries as `toolsForged`. A tool rejected on every forge is not one of them, so it lowers the outcome of its own event and raises none. The modifier stays within -0.5 and 0.5 ([`effects.ts`](../src/engine/registries/effects.ts); `eventToolModifiers` in [`tool-ledger.ts`](../src/runtime/orchestrator/tool-ledger.ts)).
- **The politics hook.** `politicsHook` names a change for each category and outcome. Where it names a key, its change replaces the category table's, so a key moves once. The `outcome` stream event reports what moved in `systemDeltas` and `politicsDeltas`.

  A status moves only where a rule names it, and Mars Genesis names none for `governanceStatus`. The scenario declares it in `world.statuses` with the value `earth-governed` and no rule for a change: its politics table moves `earthDependencyPct` and `independencePressure` by numbers, an effect moves only keys the run holds as numbers, and the policy step applies no department patch. The kernel's type lists `commonwealth` and `independent` beside `earth-governed`, but the scenario sets no level of independence pressure or Earth dependency at which the colony becomes either, so every Mars Genesis run reports `earth-governed` from its first turn to its last. This is a limit of the model: a change of governance needs a rule in the scenario, with its thresholds and the reason for them, before the engine can apply one.
- **A department's update on a person.** A report's `featuredAgentUpdates`, and the `agentUpdates` of a patch a caller hands the kernel itself (`applyPolicy`; the policy step builds none from a report), move a person's psych score toward the value they write, at most 0.15 a turn however many reports and patches name the person, and set the person's conditions as written. A patch may also write a person's career. Neither writes what a physics hook owns or who lives: `cumulativeRadiationMsv`, `boneDensityPct`, `boneDensityBase`, `alive`, `deathTime` and `deathCause` stay as they were, and the keys a patch could not write are named in one `system` event on the log.

**How far one decision moves a key.** One decision's adopted effects move a key at most what one event outcome brings on it at an ordinary response: the largest absolute entry the key has in the scenario's category tables or its politics table (`policyEffectLimits` and `policyEffectBound` in [`commander-policy.ts`](../src/runtime/orchestrator/commander-policy.ts)). On Mars Genesis that is 2 habitat modules, 4 months of food, 60 kW of power, 0.15 of morale, 5 of life-support capacity, 100 litres of water a day, 200 m³ of pressurized volume, 3 of science output, 3 points of Earth dependency and 0.05 of independence pressure. A key no table names moves at most a tenth of its current absolute value, or 1 when it is 0, and one the tables name only with 0 does not move. The kernel moves a head count in whole people, so the bound on `population` rounds down to whole people: no Mars table names it, so a decision on a roster of 25 moves at most 2 people. The tables are read once a run. The bound holds the sum of the decision's selected effects on the key, both fields together, and the scenario's floors and ceilings apply after it, as does the easing of a morale gain above 0.9 (see Morale below). When a key moves otherwise than the effects asked, by the bound, by a floor or ceiling or by that easing, the `[policy] effects` line ends with what they asked (`[policy] effects: {"infrastructureModules":2} asked: {"infrastructureModules":10}`), and the turn artifact records the key in `policyEffectsLimited`, with the event's index, `asked` and `applied`; an `applied` of 0 is a choice that moved nothing. The tables bound an adopted effect and do not price it: an effect costs nothing of its own.

`metrics.population` is always the number of living people on the roster, from the first state on. A population delta rounds to whole people and moves them: joiners are new adults in the departments the roster has, with an `arrival` event; leavers come off the roster with a `departure` event. A departure is not a death: it counts in no mortality figure, the fingerprint's survival rate counts the person as having survived, and nobody new takes the id or the name of someone who left. One delta brings in at most as many people as the roster holds, and hires stop at 2,000 people or the `max` the scenario declares for `population`. Department heads and children do not leave, and a departure stops at the `min` the scenario declares. So a delta can move fewer people than it asks for, while the other deltas of that outcome (a burn rate that moves with the head count) apply in full.

The kernel uses a `SeededRng` (deterministic PRNG) for all random decisions: colonist generation, mortality, births and the other rolls below. Personality drift draws nothing: it is a formula of the leader's traits, the person's department and the event's outcome (`applyPersonalityDrift`). Two simulations with the same seed start with the same people. Every roll the kernel makes that decides something about one person (a death, a birth, a partnership, a friendship, a recovery, a promotion, a lost outside contact) draws from a stream of its own, keyed by the seed, the turn, the step of the turn (each whole year the turn spans, then the part of a year it ends with), the person and what is rolled for (`SeededRng.forDraw`), so two runs of one seed roll the same dice for a person both rosters hold under the same id, and one person's fate never moves another person's dice in those rolls. A scenario can keep each person's death dice for life instead (`setup.mortalityDice: "life"`; Mars Genesis does): one die for each cause, keyed by the seed, the person and the cause and by no turn or step (`SeededRng.forLife`), and the person dies in the year their chance of having survived that cause falls to it. A run's chances of death are the same either way. With a die for life, two runs of one seed that give a person different yearly chances can record that person's death in different years, and do wherever the person's chance of having survived a cause falls to its die in a different year; where one run gives a person no higher chance of any cause in any year, that person dies no earlier in it. A progression hook gets the turn's shared stream as `ctx.rng`: a compiled hook that rolls for each person can draw differently for a later person once an earlier one has died. The Mars and Lunar hooks draw nothing from it. The same dice reach the people both colonies began with while they stay on both rosters: a person who leaves one roster only meets no die there, and a child takes its id from the turn's shared draws, so after a birth on one side only, the children born later in that turn have different ids, and so different dice, on the two sides. A person both rosters hold dies in one run and not the other only where that run's world gave them a higher chance of dying (see Mortality below). A child's name, id and traits come from the turn's own stream.

Each side of a pair runs its own model calls: its own Event Director call for every turn but the ones the scenario fixes (Mars Genesis fixes the first and the last, `milestones`), its own department reports and its own commander. An event's outcome draw and its noise term are shared, by event slot; the personality and tool terms of the outcome differ by side. The kernel applies the effects each side's choices lead to, and the states part from there. Why two leaders on one seed can lose the same people, with the live pairs of 10 November 2026 ([issue #234](https://github.com/framerslab/paracosm/issues/234) and, at about 14:10 UTC, [issue #243](https://github.com/framerslab/paracosm/issues/243)): [FAQ](FAQ.md#why-can-two-leaders-on-one-seed-lose-the-same-people).

### Mortality

Each cause has a yearly rate. A turn runs as a step for each whole year it spans, then one step for a part of a year left over; a turn shorter than a year is one step of its own length. Each step ages people, adds the physics hook's dose, moves psych and rolls every yearly chance (the deaths below, births, partnerships, friendships, recoveries, promotions) once, on dice of its own, reading the age and the dose at the step's end; in a scenario that keeps a die for life (Mars Genesis, Lunar Outpost, the deep-ocean station and every scenario compiled from a prompt), the deaths read each person's dice for life instead (How the death dice are kept, below). A step of `f` years under one rolls `1 - (1 - rate)^f`. A turn runs at most a hundred steps (`MAX_YEAR_STEPS`), and the years past them fold into its last step, whose rates compound over them; a run's time per turn can be any number, and a century outlasts everyone the turn began with. A person takes one promotion a step. So one eight-year Mars turn gives the chances eight one-year turns give: a person aged 56 who reaches 64 in the turn has the 0.049 chance of a natural death the yearly table gives over those years, not the 0.077 of eight years at 64, and a couple can have more than one child in the turn. Twelve monthly Atlas Lab turns give the year's rate too while the rate and who it applies to hold through the year: a person aged 59.45 meets the natural rate in month seven of monthly turns, where one one-year step reads age 60.45 and applies it for the whole year. Each step then settles the colony's morale as the end of a one-year turn does: morale moves a tenth of the way to 0.6 and takes the year's pressures (a food store under six months -0.05, more people alive than the life support holds -0.08, an average psych under 0.4 -0.06 or over 0.7 +0.03; food and life support only in a run that carries them) and the step's death shock (0.04 of morale a death when more than two people die in it). The pressures are the colony's own state acting on it through the years between decisions, so they act once a year, not once for each decision: an eight-year Mars turn settles morale eight times, and the morale, psych, births and partnerships of a long turn follow what one-year turns over the same years give. A turn of a year or less is one step and settles once, however short, as it always has: Atlas Lab's months, the Digital Twin's weeks and every other turn of a year or less run as before. A step of `f` years other than one (the part of a year a long turn ends with, or the years a turn past a hundred steps folds into its last step) takes what `f` yearly settlings with the step's pressures held give: morale moves `1 - 0.9^f` of the way to `0.6 + 10 * pressures`. A leader's decisions still land once a turn, through the event outcomes and department updates above, and a change a decision makes to morale settles back through the years of the turn that follows, toward the level each year's pressures hold, `0.6 + 10 * pressures`. For a content colony (an average psych over 0.7, no food or life-support pressure) that level is 0.9, not 0.6: a turn of eight years keeps `0.9^8`, 0.43, of the distance to it, so morale 1 becomes 0.943, and two colonies 0.02 apart begin their next turn 0.009 apart. The head count is current at every step. The rates are the simulation's choices for legible stakes, not a claim about medicine.

| Cause | Yearly rate | Reads | What a leader's choices move |
|-------|-------------|-------|------------------------------|
| Natural | 1, 3, 8 and 20 percent from ages 60, 70, 80 and 90, times the supply factor | age and the colony's supply level (below the table) | the supplies the level reads, which outcomes move and a decision's adopted effects move: on Mars at most 2 habitat modules, 60 kW of power, 5 of life-support capacity, 100 litres of water a day and 200 m³ of pressurized volume a decision. A Mars turn spans eight years, so the people a run begins with age into these rates whoever leads, and the supplies set how fast they die there |
| Radiation cancer | 0.004 for each sievert of cumulative dose above 0.5, from age 30 | the dose the physics hook adds: `world.environment.surfaceRadiationMsvDay` (0.67 mSv a day when absent) times the share the habitat lets through, `0.8 ^ infrastructureModules` (each module keeps out a fifth of the dose that still reaches the colonists) | habitat modules, which outcomes build or lose and a decision's adopted effects build, at most 2 a decision on Mars. Every module lowers the dose, by less as the colony grows: 125 mSv a year at 3 modules, 80 at 5, 51 at 7, 21 at 11. A module built in a turn shields the years of the turns after it |
| Starvation | `(1 - foodMonthsReserve) * 0.15` under a month of food | `foodMonthsReserve` (each module adds 0.3 of a month a year against 0.5 eaten) | food and module effects, at most 4 months of food a decision on Mars: a store run down under a month, a disaster |
| Despair | `0.05 * (0.5 + emotionality) * (1 - mood)^5`, where mood is the lower of psych and morale, from age 18 (`yearlyDespairRate`): for an emotionality of one half, 0.0000005 a year at mood 0.9, 0.000016 at 0.8, 0.0005 at 0.6, 0.004 at 0.4, 0.016 at 0.2 and 0.05 at 0, so it rises as morale or psych falls with no step anywhere | morale, and psych, which morale pulls by `(morale - 0.5) * 0.2` a year (`MORALE_PULL_PER_YEAR`), beside partners (0.02 a year), outside contacts (0.01 a year), isolation (-0.04 a year) and grief; at morale 0.2 the pull outweighs a partner and contacts together, so a colony held there wears its people down as well | morale effects, at most 0.15 a decision on Mars: a colony at 0.8 or over whose people keep their psych there loses next to nobody to despair, and one a leader holds near 0.6 loses some over a long run; a department's update, within its bound |
| Fatal fracture | `(60 - boneDensityPct) * 0.003` under 60 percent bone density, from age 40 | bone density from the physics hook | nothing: on Mars bone density stops at 90 percent of a person's baseline (94 for the Mars-born), which keeps a generated colonist above 60 |
| Accident | 0.003 times the department's weight (engineering 1.5, medical 1.2, agriculture 1.0, science 0.9, psychology 0.6, governance 0.5), from age 18, times the supply factor | department and the colony's supply level | a promotion into another department, and the supplies the level reads, as for natural deaths |

**The supply level.** A scenario marks a metric or a capacity of its `world` as a supply that sustains its people with `"sustains": true`. Mars Genesis marks five: `lifeSupportCapacity`, `waterLitersPerDay`, `powerKw`, `pressurizedVolumeM3` and `infrastructureModules`. Lunar Outpost marks the same five ([`lunar.json`, lines 224 to 303](https://github.com/framerslab/paracosm/blob/5e28750b85e0b5297a80ad4a554d04b95c84ee3d/scenarios/lunar.json#L224-L303)). The deep-ocean station marks two, `powerKw` and `oxygenReserveHours` ([`submarine.json`, lines 334 to 363](https://github.com/framerslab/paracosm/blob/5e28750b85e0b5297a80ad4a554d04b95c84ee3d/scenarios/submarine.json#L334-L363)). Its `hullIntegrity` is a percentage that starts at its ceiling of 100, so as a supply it could only pull the level down. None of the three marks its food store: the starvation rate already reads food under a month, and food moves with nobody leading (it runs down on the station, which grows none, and grows with the modules on Mars and the Moon), so a marked store would change a habitat nobody leads. Atlas Lab, Q-Scope Corp, the Dual Superintelligence Council and the Digital Twin mark none: their runs span under three years and lose 0 to 0.16 people a run of 30, and none of their values keeps anyone alive. A scenario compiled from a prompt marks a supply only where its draft marks one and the mark passes the rules below, and none by default. At construction the kernel keeps what each marked supply holds on landing day, after the caller's starting resources, when it holds more than nothing (`metadata.landingSupplies`). The colony's supply level is the geometric mean, over the marked supplies the run holds as numbers, of each supply's amount against its landing-day amount; a supply at or under zero counts as a billionth of it. The supply factor is `1 / level`, held within a half and double, and each step reads it once, from that step's metrics. The natural and accident rates are multiplied by it, so a colony that holds twice its landing supplies loses its old people and has its accidents at half the rate, and one that holds half, at twice the rate. The level is 1 on landing day and stays 1 until an outcome or a decision moves a supply: a colony nobody leads, a scenario that marks no supply and a saved state that holds no landing amounts run with a factor of 1. The kernel advances at the top of each turn, so the supplies a turn ends with act on the years before the next turn, and those the last turn ends with act on none. Over 61 seeds on the turn-end metrics of the live Mars pair of 10 November 2026 ([issue #234](https://github.com/framerslab/paracosm/issues/234)), the two leaders lose different people in 58; a pair a fifth under and a fifth over landing day in one of life support, water, power or volume, and alike in everything else, in 28 (with the die for life below; [CI run 42847089724](https://github.com/framerslab/paracosm/actions/runs/42847089724/job/129937378091), on this kernel). Each person keeps the same dice under both leaders, so where one colony holds at least the other's habitat modules and supply level at every turn end, and the two are alike in everything else the death rates read (the same department heads, more than a month of food, and the same morale and psych on both sides, which the despair chance reads), none of the people the colonies began with, while they stay on both rosters, dies only in that colony, and on Mars Genesis none of them dies earlier there. The claim covers those people and those colonies alone. A departure on one side only takes a founder off that roster, where no die reaches them, and they can still die on the other side; a food store under a month opens starvation on its side only; morale held at 0.2 against 0.8 brings despair deaths on the low side only (`tests/engine/progression-same-dice.test.ts`); a head named into engineering takes that department's accident weight on that side only; and a child takes its id from the turn's shared draws ([`progression.ts`, line 778](https://github.com/framerslab/paracosm/blob/1e10f255584d85573175b8ca836cce31618bfebd/src/engine/core/progression.ts#L778)), so after a birth on one side only, the children born later in that turn have different ids, and so different dice, on the two sides.

Two leaders who differ in the option alone, one always taking an event's bold option and one always a safe one, record different deaths on 61 of 61 seeds on Mars Genesis at the hosted shape (30 people, 6 turns), and on 36 and 26 of 61 on Lunar Outpost and the deep-ocean station at their own size (50 people, 8 one-year turns), against 1 and 13 before those two marked their supplies and kept one death die for a life ([CI run 51177117490](https://github.com/framerslab/paracosm/actions/runs/51177117490/job/158061717802) for Mars Genesis and Lunar Outpost, whose milestones run under the categories they declare; [CI run 43061258861](https://github.com/framerslab/paracosm/actions/runs/43061258861/job/130664143877) for the station, on these scenario files). `tests/runtime/scenario-leaders-end-differently.test.ts` reads it in CI, with a floor of 15 and 18 seeds for the two habitats.

What reads into no death rate: science output, Earth dependency, independence pressure and a food store above a month. Morale reads into the despair chance at every level, though while both morale and a person's psych stay at 0.8 or over that person's chance is under 0.00003 a year; a person whose own psych falls has a higher chance in any colony. Life support also weighs on morale when the roster outgrows it, and power pays for forged tools. The exponent (the rates divide by the level), the bounds of a half and double, the geometric mean and the supplies each scenario marks are the simulation's choices for legible stakes, like every rate in the table; none is a measured rate for a habitat.

**The rules a marked supply passes.** A scenario compiled from a prompt keeps a mark its draft writes only where [`sustainsVeto`](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/seed-draft-world.ts#L195-L310) passes it, and drops any other at compile with its rule and reason. A mark is refused when:

1. Its key is `population` or `morale`. The head count is the roster the rates act on and morale is the people's mood: neither is a supply.
2. It is not a plain quantity: its type is not a number, a score that reads it is a percent or a currency, or its unit is `%`, `frac` or `score`, or names USD or EUR (alone, or with a k, M or b in front, as in `kUSD`) or `$`. That keeps out a share, a score and money.
3. A score that reads it is better lower. A colony that holds more of a supply has lower rates, which is wrong for a value the people want less of. Every declared score whose source names the field counts, not only the first.
4. It does not start above 0. With nothing held on landing day there is no amount to measure it against ([`kernel.ts`, line 305](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/core/kernel.ts#L305)). The start is the one the kernel holds: where `world.metrics` and `world.capacities` both declare the key, the kernel lays the capacity's number over the metric's, and that is the start the rule reads.
5. No category table names it. No outcome would move it, so it would stay at its landing amount and pull the supply level toward 1.
6. The scenario's default run spans under five years: from its first turn's start to its last's, in years on the kernel's own reading of the time unit. The turns are laid out as a run lays them out: each the time one turn takes, one unit where the scenario gives no turn time, and on the run's accelerating schedule (0, 2, 5, 8, 11 units and on) where it gives a turn time of 0 or under. A shorter run loses too few people for a supply to show in who lives, as the four scenarios above that run under three years show.
7. Five marks before it, in the order the world declares them, already pass the first six. Five is as many as Mars Genesis marks.

Where more than one rule refuses a mark, the first in this order is the one reported. The rules catch what a machine can see: a plain stock that passes all seven and is still not something the people live on stays its author's mistake. `lintSustainsMarks` ([`validate.ts`, lines 279 to 295](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/validate.ts#L279-L295)) reads a hand-written scenario's marks against the same rules and changes nothing, since a JSON draft through `compileScenario` keeps the marks its author writes. CI holds every file in `scenarios/` to it ([`sustains-marks.test.ts`](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/tests/engine/scenarios/sustains-marks.test.ts)): the lint reports nothing for the twelve marks above. The seven rules, the five years and the five marks are the simulation's own choices ([lines 73 to 80](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/seed-draft-world.ts#L73-L80)), not measured rates.

**How the death dice are kept.** With a die a year (`setup.mortalityDice` absent or `"year"`), each step rolls a fresh die for each living person and cause against that step's chance, keyed by the seed, the turn, the step, the person and the cause. With a die for life (`"life"`, which Mars Genesis, Lunar Outpost, the deep-ocean station and every scenario compiled from a prompt declare), each person keeps one die for each cause (`SeededRng.forLife(seed, agentId, cause)`), and `health.survival[cause]` holds their chance of having survived that cause so far: each step multiplies it by one minus the step's chance, and the person dies of the cause in the step where it falls to the die or under it. Given that a person has lived to a step, their chance of dying in it is that step's chance either way, so every rate, the order of the causes and every other roll stay as they are. Over seeds 1 to 600 a Mars colony nobody leads loses 20.52 people a run with a die for life and 20.43 with a die a year (standard error 0.11 each). With a die a year, two colonies that give a person different chances record a different death only where one of that person's yearly dice falls between the two chances in that year. With a die for life, every year's chance counts toward the person's chance of having survived, so two colonies that give a person different chances record that person's death in different years wherever that chance falls to the die in a different year. On the turn-end metrics of the six sides of the three recorded live Mars pairs, the death records (who dies, the year and the cause) differ on 61 of 61 seeds in each of the fifteen pairings of those sides, against 46 to 61 with a die a year. Who dies differs no more often: on the three live pairs, 60, 58 and 52 of 61 seeds, against 60, 57 and 54. The share of seeds on which two colonies lose different people is near `1 - e^(-n)`, n being how many people die under exactly one of the two, a run: one person a run gives 63 percent, two give 86, three give 95. So that share is a rate, read over seeds in CI (`tests/engine/mars-death-records-read-the-chances.test.ts`), and one pair of runs on one seed can still lose the same people. Lunar Outpost and the deep-ocean station declare `"life"` too ([issue #257](https://github.com/framerslab/paracosm/issues/257)). With nobody leading they keep their chances: over seeds 1 to 600, at 50 people and 8 one-year turns, a run loses 1.223 and 1.245 people with a die for life against 1.298 and 1.233 with a die a year (standard error 0.045 each; [CI run 43059265960](https://github.com/framerslab/paracosm/actions/runs/43059265960/job/130657068523)). Who dies on a given seed changes with the dice. A Lunar or station run saved before then keeps a die a year and a supply level of 1 when restored or forked, since its state holds neither setting. Atlas Lab, Q-Scope Corp, the Dual Superintelligence Council and the Digital Twin keep a die a year and run byte for byte as before; a pair of one of them keeps the ties a die a year brings until its scenario declares `"life"`. A scenario compiled from a prompt declares `"life"` on every compile, whatever its default length ([issue #257](https://github.com/framerslab/paracosm/issues/257); [`seed-draft-world.ts`, lines 671 to 673](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/compiler/seed-draft-world.ts#L671-L673)): a run takes its dice from its scenario when its kernel is constructed ([`kernel.ts`, line 311](https://github.com/framerslab/paracosm/blob/b495ab2287bd5bb72660043d215e6a09be25c608/src/engine/core/kernel.ts#L311)), and a caller may run a scenario for more turns than its default. One compiled before that keeps a die a year until its prompt is compiled again.

The Lunar hook adds its regolith exposure index (45 a year, or a declared surface dose) to the same dose field through a curve of its own, `1 - min(0.9, 0.2 * infrastructureModules)`, which stops at 4.5 modules. Lunar Outpost's eight one-year turns are seven years of exposure: a crew member takes 189 at its two starting modules and at most 315 with none, under the 0.5 sievert the radiation hazard starts above.

`causeHazards(agent, metrics, ageYears, years, supplyFactor)` and `turnHazard(rate, years)` in `src/engine/core/progression.ts` give these chances for one person and one step, `supplyLevel(metrics, landingSupplies)` and `supplyRateFactor(level)` give the supply factor, and `yearSteps(years)` gives the steps a turn runs as. In a run that keeps a die for life, `SeededRng.forLife(seed, agentId, cause)` in `src/engine/core/rng.ts` gives a person's one die for a cause, and `health.survival` holds their chance of having survived each cause so far.

### Morale

Every run carries `morale`, from 0 to 1. The yearly settling moves it between decisions (see Mortality above), and an event's outcome and a decision's adopted effects move it at each decision.

**A loss moves in full. A gain eases above 0.9.** A gain adds in full while it ends at or under 0.9, the level the settling holds a content colony at. The part of a gain above 0.9 closes a share of the gap left to 1, `1 - e^(-part / 0.1)`: 0.05 closes 39 percent of the gap, 0.1 closes 63 percent, 0.15 closes 78 percent, and each further 0.069 halves what is left (`moraleAfterGain` in [`progression.ts`](../src/engine/core/progression.ts), applied by the kernel's `applySystemDeltas`, where outcomes and adopted effects both land). A larger gain always ends higher, none reaches 1, and two gains land where one gain of their sum lands, so what two leaders chose stays readable in their morale. A gain that added in full up to 1 would stop there: a content colony begins an eight-year Mars turn at 0.943 at most and one decision's adopted effects alone bring up to 0.15, so morale would end most turns at exactly 1 whatever the leader chose, and the ceiling would cut what was left of every choice. The run reports the change it made: an outcome's `systemDeltas` and the `[policy] effects` line carry the eased gain, with what the effects asked beside it. The easing is the kernel's, so it holds in every scenario, and a run whose decisions never lift morale past 0.9 moves as it would without it.

**What morale reaches.** The chance an event's response succeeds (0.1 more with morale over 0.7), each person's psych (`(morale - 0.5) * 0.2` a year), and three yearly rolls that follow morale over its whole range with no step in it. Births and partnerships read a share of morale from 0 at morale 0.2 and under to 1 at morale 1, along the S-curve `3t^2 - 2t^3` with `t = (morale - 0.2) / 0.8` (`moraleShare`): flat at both ends, so a collapsing colony and a thriving one keep close to the old low and high rates, and steepest in the middle, where a leader's choices move morale most. Births have a base rate of `0.02 + 0.06 * share` a year while food lasts more than six months, else 0.02 (`yearlyBirthRate`): 0.029 at morale 0.4, 0.05 at 0.6, 0.071 at 0.8, 0.077 at 0.9 and 0.08 at 1. Partnerships have a base rate of `0.03 + 0.07 * share` (`yearlyPartnershipRate`): 0.041, 0.065, 0.089, 0.097 and 0.10 at the same levels. Despair reads the lower of psych and morale (the Despair row above). Before [issue #239](https://github.com/framerslab/paracosm/issues/239) the three read morale against single levels (births 0.08 over morale 0.4, partnerships 0.10 over 0.35, despair only under a psych score of 0.2) that a colony reached only near collapse: over six Mars turns on 61 seeds with no events, morale moved by the same amount after every turn and nothing else, a leader who lost 0.15 of morale at every turn got the same totals of births, partnerships, deaths and despair deaths (929, 1264, 1240 and 0; [CI run 51140944907](https://github.com/framerslab/paracosm/actions/runs/51140944907/job/157936235965)) as one who gained 0.3 at every turn. On the curves the colony that gains 0.3 a turn (mean final morale 0.993) has 920 births, 1261 partnerships and no despair death, and the one that loses 0.15 a turn (mean final morale 0.580) has 633 births, 1192 partnerships and 5 despair deaths ([CI run 51142662884](https://github.com/framerslab/paracosm/actions/runs/51142662884/job/157942214504); `tests/engine/morale-reaches-births-partnerships-despair.test.ts`, which also prints the rows for gains of 0.15 and 0 and a loss of 0.3). Partnerships part less than births: a second pairing roll, 0.05 a year for two single adults side by side on the roster, reads no morale. Events can part two leaders through the outcome chance too: in the measurement of issue #239 the colony that lost 0.15 a turn was under 0.7 at 877 of its 2501 year starts, and a response decided while morale is under 0.7 loses the 0.1 that morale adds to its chance, so an outcome die that the other colony's chance covers can fail instead, moving the keys the failure names and, through them, who dies. The ends of the curves, their shape and the fifth power of the despair chance are the simulation's choices for legible stakes, like every rate in the table.

### Health Fields

Core agent health fields (`AgentHealth`):
- `alive`, `psychScore`, `conditions` are universal (every scenario)
- `boneDensityPct`, `cumulativeRadiationMsv` are optional (Mars/Lunar specific)
- `survival` holds the chance of having survived each cause of death so far, in a run whose scenario keeps one death die for a life (`setup.mortalityDice: "life"`)
- `[key: string]: unknown` index signature allows any scenario to add custom health fields

Custom scenarios define their own health metrics in their progression hooks. The kernel doesn't hard-code any domain-specific health logic.

## The Runtime

### Turn Pipeline

Before turn 1 the commander names a head for each department the run keeps active (`runDepartmentPromotions`), from the top candidates the kernel lists; a department the commander leaves open goes to its top candidate. A department counts as headed only by a living person with a promotion record, so the people a scenario's preset seeds carry specialist titles ("Senior Physician, Radiation Medicine" on Mars), never a head's title: a seeded head would sit beside the one the commander names.

Each turn follows a fixed pipeline:

```
1. Event Director generates a crisis from current colony state
   └── LLM reads: colony metrics, recent events, population health, tool history
   └── Produces: title, description, options (safe/risky), category, research keywords

2. Kernel applies between-turn progression
   └── Aging, mortality, births, career advancement
   └── Scenario-specific hooks (radiation, bone density for Mars); they read the run's metrics and environment, read only

3. Department agents analyze the crisis IN PARALLEL
   └── Each department gets: crisis context, colony snapshot, research citations, memory
   └── Each department produces: summary, risks, recommended actions, forged tools
   └── All 5 departments run concurrently via Promise.all (~30s total vs ~150s sequential)

4. Commander reads department reports and decides
   └── LLM reads: crisis, all department summaries, the options, and a decision rule:
       each option's chance of success, the outcome multipliers and the leader's
       bar for the bold option, from the profile as it stands that turn
   └── Produces: decision text, rationale, selected policies, risky/safe choice,
       and, for a choice against the bar, the fact it departs for

5. Kernel applies decision effects
   └── Outcome determined by crisis probability + commander choice
   └── Bounded numerical effects applied to colony metrics

6. Colonist reactions generated
   └── Featured colonists react based on their personality and the decision
   └── Reactions are mood-tagged and personality-aware
   └── Each reaction goes into the person's memory in the kernel's state
       (applyAgentUpdates): the quote in short-term memory, a stance on the
       event's category and relationships with the others who reacted, each
       stance and relationship moved at most 0.15 a turn. No health number,
       metric, birth, death or kernel die changes. The next turn's reaction
       prompts, the turn's snapshot and the saved run carry it (#241)

7. State broadcast via SSE
   └── All events streamed to dashboard in real time
```

### LLM Reliability

Every structured LLM call in paracosm routes through one of two schema-validated wrappers:

- **[`generateValidatedObject`](../src/llm/generateValidatedObject.ts)**: one-shot calls over AgentOS `generateObject`. Used for director event batches, reaction batches, verdict.
- **[`sendAndValidate`](../src/llm/sendAndValidate.ts)**: session-aware wrapper over AgentOS `session.send()`. Preserves conversation memory (commander remembers prior events, dept heads remember prior analyses) while adding Zod retry-with-feedback. Used for commander decisions, department reports, and promotions.

Both wrappers return the fully-validated object matching a Zod schema in [`src/runtime/validators/`](../src/runtime/validators/). Validation failures trigger up to 2 retries with the Zod error appended to the retry prompt so the model self-corrects. If retries exhaust, a caller of `sendAndValidate` that passes a `salvage` gets the newest reply it can keep (the department report keeps a reply whose one fault is effect keys the run does not hold, with those keys dropped); otherwise the wrapper returns a caller-provided fallback skeleton. Either way the run emits a `validation_fallback` SSE event so the dashboard can surface the degradation; a salvage's event carries `salvaged: true` and `droppedKeys`. The event carries no turn; the dashboard places it in the turn row of its actor's latest turn and draws it as a schema salvage card, with the keys it dropped, or a schema fallback card. The run status bar counts the two apart: a fallback as a validation fallback, a salvage as a reply kept without the keys the run does not hold. The stream keeps each of these events once by its call site, schema and kind, so a reconnect's replay counts nothing twice and a leader's later events all count.

| Call site | Schema | Wrapper |
|-----------|--------|---------|
| Director event batch | `DirectorEventBatchSchema` | `generateValidatedObject` |
| Department report | `DepartmentReportSchema` | `sendAndValidate` |
| Commander decision | `CommanderDecisionSchema` | `sendAndValidate` |
| Promotions | `PromotionsSchema` | `sendAndValidate` |
| Reactions batch | `ReactionBatchSchema` | `generateValidatedObject` |
| Verdict | `VerdictSchema` | `generateValidatedObject` |

The commander, verdict, and director all write their stepwise reasoning into a `reasoning` field on their schema. The field is preserved in the run artifact (previously reasoning lived in stripped-and-discarded `<thinking>` tags). Dashboard renders the compressed `rationale` by default and the full `reasoning` behind a "show full analysis" expand.

### Emergent Tool Forging

Department agents forge computational tools at runtime using AgentOS's `EmergentCapabilityEngine`. When a department encounters a crisis it cannot analyze with existing tools, it writes JavaScript code to build a custom calculator.

**How it works:**

1. The department agent calls `forge_tool` with a name, description, input/output schema, implementation code, and test cases.
2. A pre-judge validator (`validateForgeShape`) checks the request is well-formed. When the LLM emits concrete test cases but forgets to declare `inputSchema.properties` / `outputSchema.properties`, a companion helper `inferSchemaFromTestCases` synthesizes the missing properties from the test data so the forge doesn't get rejected on a formality the test cases already witnessed.
3. The `SandboxedToolForge` hands the code to paracosm's executor ([`forged-code-executor.ts`](../src/runtime/orchestrator/forged-code-executor.ts)), which runs it in AgentOS's QuickJS executor (`QuickJSExecutor`): QuickJS compiled to WebAssembly, in an instance of its own for each call, on a WebAssembly memory of its own that is dropped when the call ends. Only data crosses between the server and the code. QuickJS comes from `quickjs-emscripten-core` and `@jitl/quickjs-wasmfile-release-sync`, both in paracosm's dependencies at 0.32.0, the version AgentOS requires; it loads once for the process, before the first forge's test cases. paracosm's own limits stand in front of the executor, whatever a run's settings ask for:
   - **A time limit** of 10 seconds a call. A run may ask for less through `sandboxTimeoutMs`; a higher value, or one that is not a positive number, is read as 10 seconds. QuickJS stops the code at its deadline. The code runs on the server's thread, so code that computes holds the event loop until it returns or is stopped.
   - **A memory limit** of 128 MB a call, the `sandboxMemoryMB` every run's settings name. A run may ask for less through `sandboxMemoryMB` (QuickJS starts every call with 16 MiB, so a smaller figure runs at 16 MiB); a higher value, or one that is not a positive number, is read as 128 MB. A call that allocates past the limit ends out of memory: its test case fails with a message the judge reads, only that call's instance is dropped, and the run goes on. A call's memory is freed when the server's garbage collector takes the instance, so calls that run at once hold up to the sum of their limits.
   - **Synchronous code only.** The tool defines a plain `function execute(input)` (or `run(input)`) that returns its result. A source holding the word `async` or `import` is refused, with a message the department reads. AgentOS's `forge_tool` allows an async function, which its executors await; paracosm holds forged code to a plain function that computes over its input and returns. The department is told the rule where it writes the call: the `forge_tool` it is handed (`SynchronousForgeTool` in [`emergent-setup.ts`](../src/runtime/orchestrator/emergent-setup.ts)) describes its code as synchronous and offers no async form, the forge guidance lists the rule among those that cost an attempt, and a forge whose code holds either word is refused by the tool itself, before a test case runs or the judge is asked. The executor refuses such a source too. Only the words are checked: QuickJS has `Promise`, and a promise the function returns is awaited within the call's time limit.
   - **A result of at most 1 MB** as JSON. A larger result fails the call with a message, so it reaches neither the judge's prompt nor the department.
   - **What the code reaches.** QuickJS's own built-ins, and `TextEncoder`, `TextDecoder`, `URL`, `URLSearchParams`, `structuredClone`, `atob`, `btoa`, `Intl` and a `console` that does nothing, which AgentOS builds over data. `process`, `globalThis`, `require`, the timers, `fetch`, `Reflect`, `Proxy`, `WebAssembly`, `SharedArrayBuffer` and `Atomics` are undefined, and `eval` and `Function` compile no text.
   - **No capabilities.** paracosm's engine runs forged code under a ceiling that grants none (`capabilities: {}` in `src/runtime/orchestrator/emergent-setup.ts`), so forged code gets no `fetch`, file reads or `crypto`; a forge that asks for one is refused before the judge sees it, and the executor refuses a call that carries a host function.
   - The executor declares `isolates: true`, AgentOS's claim for its QuickJS executor: a call's code reaches its own WebAssembly memory and the data handed to it.
4. The `EmergentJudge` (LLM-as-judge) reviews the tool for safety, correctness, determinism, and schema compliance.
5. If approved, the tool is registered at session scope and available for future turns via the `call_forged_tool` meta-tool (no re-forge required).

The run's tool ledger records each forge with its turn, department and event. A department's report writes the ledger for the forges it made; when the department's session throws after a forge the reviewers approved (a transient provider error on its next model call), its report is the empty one, and the turn loop records the approved forge itself when it takes the event's forges into the run (`recordEventForges` in [`tool-ledger.ts`](../src/runtime/orchestrator/tool-ledger.ts)). It does the same when a report recorded the tool as rejected because the department forged it again after its approval and the reviewers rejected that forge. The tool is then in the toolbox once, with that forge as its first when it had none, and counts in `forgedTools`, the verdict, `toolsForged` and the ALREADY-FORGED TOOLS block the next departments read.

**What a run keeps of a forge.** AgentOS records one trace for every `forge_tool` call, whatever its outcome (`ForgeTrace` in `@framers/agentos`): the code or the steps as they arrived, each test case with what it gave, the judge's verdict with its reasons, the runner, the agent's stated reason for the tool, and the stage where the forge ended. The turn loop sends it on the forge's `forge_attempt` event as `trace`, with `forgeId` and `stage` beside it, and keeps the same record in the artifact's `scenarioExtensions.paracosmInternal.forgeAttempts` ([`forge-trace.ts`](../src/runtime/orchestrator/forge-trace.ts)). The run's copy leaves out the agent, session, correlation and tool ids AgentOS writes for its own host. AgentOS caps every field and marks what it cut; the run leaves out a trace over 128 KiB, and each one that would take a leader's traces past 512 KiB (less in a run of more than 32 leaders, whose traces share 16 MiB, since the server holds the run's whole stream), and sends `trace: null` with `traceBytes` in its place, beside how the forge ended (`forgeOutcome`) and where (`stage`). A stream holds each trace once: the artifact on its `result` frame leaves them out (`artifactOnStream` in [`run-record.ts`](../src/server/services/run-record.ts)), the artifact file keeps them, and `/results` answers each forge without its own.

**What the dashboard shows of a forge.** The forged toolbox lists one row for each actor's tool. Each actor runs its own simulation with its own tool registry, so a name two actors forged is two rows, each with its own outcome and uses. A row holds the tool's number and name, its outcome, what it does, who made it, and the forge's line in small: five stations (Request, Code, Tests, Judge, Added), filled as far as the run's record says the forge got. A count line counts the run's tools and forges, a filter shows the rows of one outcome, and Find a tool narrows the rows by name. Group folds the rows by actor or by department, or lists them as one: a run of two actors opens on one list, and a run of more on a fold for each actor, headed by the actor's tile, name and archetype, its own count line and its forge strip (one cell a forge, filled when it passed). Folds start open on a run of up to eight actors and closed on a run of more, with Open all groups; an actor whose reports cannot be read says so on its fold head, with the Event Log on that actor's events as the way forward. Past 50 lines (fold heads, department lines and rows) the list renders only the lines in view and a few past each end, so a run of 300 actors and 3,612 tools scrolls as a pair does; the line that holds focus stays rendered wherever the list is scrolled, with none of the lines between it and the view rendered for it, Tab moves through every line in order, and each fold and row tells a screen reader its place in the whole list. Actors opens a picker of the run's actors, each with its tile, its counts and its forge strip: it finds an actor by name, archetype or slot label (A7), sorts them by the run's order, most tools or most forges that did not pass, and renders its rows as they scroll at 300 actors. The actors it chooses narrow the rows, the folds, the filter's counts and Export JSON at once, the count line says how many actors it shows, and the choice is kept in the page's link. A row opens the tool's trace, which draws the same line with each station opening what the run recorded: Request why the agent made the tool and its fields, Code the code with its line numbers, laid out where the agent wrote it on lines too long to read ([`codeLayout.ts`](../src/dashboard/src/components/forge/codeLayout.ts)), and Copy code, which copies it as it ran, Tests each test's input, the answer the agent expected and the answer the code gave, Judge the judge's own words and its four checks, Added the tool's uses. A forge that stopped shows its outcome's glyph at the station its stage belongs to and says why there, and the stations after it read "Not reached" ([`forgeTrace.ts`](../src/dashboard/src/components/forge/forgeTrace.ts)). INSPECT on a forge card in the run view opens the same trace, and so does a forge mark of the Viz tab's event strip, at that forge's attempt of the tool. In the Viz tab's FORGE mode a key beside the mode pills opens the forged toolbox. Over the Viz tab both dialogs dim the living grid lightly, so it stays in view at their sides. A run saved before forge traces reads Passed or Did not pass from its record: an approved forge fills all five stations, and any other fills Request alone. Its Code and Tests open all the same, to say that the run was saved without them and that a new run keeps them. A forge whose trace was left out shows its outcome and where it stopped, and its Code and Tests say that the run kept no more. Show in Event Log is in the trace's Record and opens the Event Log on that actor's tool. The Event Log opens at its top, with its count, its search field and the tool's name in view at every width, after a reload of the page too, and follows new events once the visitor scrolls to its end. A trace's Copy link to this tool appears once the run is complete, when each tool's number is fixed, and the run has a saved replay: the one the page opened, or the one the run saved when it ended. A run that was not saved has no replay link, so the key does not show. Back closes the dialog on top and Forward opens it again. On the hosted demo, what a visitor opens and chooses here (the toolbox, a trace, a station, the filter, the grouping, a fold, how many actors are chosen as a range, an export, a copied link, Show in Event Log) goes to Google Analytics and Clarity only while the visitor's answer in the consent bar turns each on, which the page reads from `window.paracosmConsent` ([`forgeEvents.ts`](../src/dashboard/src/analytics/forgeEvents.ts)). No event carries a tool's name, an actor's name or anything a tool holds, each names its page to Google Analytics by its address with no query, so a search typed into Find a tool stays on the page, and none goes to the visit count.

**Example:** The Medical department faces a radiation crisis. It forges a `radiation_dose_calculator` that computes cumulative dose from exposure rate and duration. The tool passes judge review and is registered. On the next turn, the same department uses the calculator to project 10-year exposure trends.

Tools start at session scope and can be promoted:
- Session → Agent (5+ uses, >0.8 confidence, two-reviewer panel)
- Agent → Shared (human approval required)

**Forge observability chain.** Every forge attempt (approved or rejected) threads through five AgentOS utilities for live health tracking:

```
wrapForgeTool        normalize LLM args, run pre-judge shape check, capture every attempt
   │                 (source: @framers/agentos/emergent)
   ▼
inferSchemaFromTestCases   rescue forges with concrete testCases but no declared properties
   │                 (source: @framers/agentos/emergent)
   ▼
validateForgeShape   pre-judge rejections short-circuit the judge LLM call
   │                 (source: @framers/agentos/emergent)
   ▼
EmergentJudge        LLM-as-judge safety + correctness review
   │
   ▼
capture callback     feeds CapturedForge into paracosm's per-dept bucket
   │                 (paracosm/src/runtime/orchestrator/index.ts)
   ▼
ForgeStatsAggregator aggregates attempts + classifies rejection reasons
   │                 (source: @framers/agentos/emergent; composed into CostTracker)
   ▼
SSE forge_attempt   live dashboard card per forge
SSE _cost.forgeStats  live approval-rate + histogram on every subsequent event
finalCost().forgeStats land in the run artifact JSON
/retry-stats.forges   cross-run rollup over last 100 completed runs
```

Rejection categories (from `classifyForgeRejection`): `schema_extra_field`, `shape_check`, `syntax_error`, `parse_error`, `judge_correctness`, `other`. A growing `other` bucket is the signal to read raw rejection text and extend the pattern set. See [AgentOS Emergent Capabilities: Forge Observability](https://docs.agentos.sh/docs/architecture/emergent-capabilities#forge-observability) for the full five-utility API.

### HEXACO Personality Model

Each commander and colonist has a HEXACO personality profile (Ashton & Lee, 2007): six orthogonal trait dimensions measured on a [0, 1] scale.

| Trait | Dimension | High value | Low value |
|-------|-----------|------------|-----------|
| H | Honesty-Humility | Sincere, fair | Self-interested, status-seeking |
| E | Emotionality | Empathetic, anxious | Detached, stoic |
| X | Extraversion | Sociable, assertive | Reserved, quiet |
| A | Agreeableness | Patient, cooperative | Critical, confrontational |
| C | Conscientiousness | Disciplined, thorough | Flexible, spontaneous |
| O | Openness | Creative, curious | Conventional, practical |

In Paracosm, HEXACO influences:

- **Commander decisions**: the cues in the commander's first message fire at 0.7 and above and at 0.3 and below, translating trait values into concrete behavioral implications (e.g., high openness → "the unknown is opportunity, not threat"; high conscientiousness → "you would rather be slow and right than fast and wrong") ([`commander-setup.ts`, lines 55 to 83](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/runtime/orchestrator/commander-setup.ts#L55-L83)). Every decision prompt then carries a decision rule for its event ([`buildDecisionRule`, lines 286 to 316](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/commander-setup.ts#L286-L316); built at [`orchestrator/index.ts`, lines 1567 to 1590](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/index.ts#L1567-L1590)):
  - the bold option's chance of success and the safe options', as the outcome step computes them (`outcomeSuccessChance`) for the state at that moment, in whole numbers out of 100;
  - what the event gains is multiplied by on a bold success, a bold failure, a safe success and a safe failure (2.5, -2, 1 and -1) and what it costs is multiplied by (0, 4, 1 and 3), as the effect registry applies them ([`effects.ts`, lines 18 to 28](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/engine/registries/effects.ts#L18-L28));
  - the leader's bar: the chance at or above which this leader takes the bold option. The appetite is the mean of openness, one minus conscientiousness and one minus emotionality, read from the profile as it stands that turn; the bar is the break-even chance plus 0.8 times (0.5 minus the appetite), held within 0.1 and 0.9 ([lines 123 to 189](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/runtime/orchestrator/commander-setup.ts#L123-L189)). The break-even chance, 4 in 7, is where the bold and a safe option gain the same on average; on what the event costs they are even at 2 in 3, and the prompt states both. The Mars presets read 36 in 100 for Aria Chen and 82 for Dietrich Voss;
  - that the department reports were written without the options (a department never sees them);
  - that the chances and multiples already include the dangers the event describes: a bold failure is that danger, its chance is stated, and it multiplies what the event gains by -2 against -1 for a safe failure and what it costs by 4 against 3 (Mars's tables hold gains only, so there a bold failure loses twice what the event would have gained), so a danger the event describes, a downside tail or the cost of failing is not a reason to depart from the bar;
  - what following the bar means (the bold option when its chance is at least the bar, a safe option when under), and that a departure names a fact these odds do not count, with its number (a supply in the State line too low to take a bold failure, or something an option needs that the colony lacks), in the reply's own `barDeparture` field. Point (4) of the reasoning asks whether the bold option's chance is at least the bar, with both numbers and a yes or no, before the choice ([`buildCommanderTurnPrompt`, lines 434 to 462](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/commander-setup.ts#L434-L462)).

  The rule states odds and a bar; it does not pick the option, and the model chooses. A leader on another trait model is shown the chances and the multipliers without a bar and is not asked for a departure.

  After the reply, the commander step checks the option chosen against the numbers its prompt stated ([`checkBarDeparture`, lines 351 to 372](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/commander-setup.ts#L351-L372); called at [`orchestrator/index.ts`, line 1645](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/index.ts#L1645)). Each record under `paracosmInternal.commanderDecisions` carries a `barCheck`: the stated chance and bar, whether the chance clears the bar, whether the choice was bold, whether it departs from the bar, the fact named, and `unexplained` for a departure that names none. A field left empty names none, and so does one that only says the bar is followed or nothing departs ("I follow my bar", "No departure") or puts a placeholder before punctuation ("None, I follow my bar"); a field that opens with a placeholder word and goes on to a fact ("None of the 39 colonists ...") keeps it. `paracosmInternal.barChecks` counts the run's checked decisions, the ones that followed the bar, the departures, and the departures with no fact named ([`summarizeBarChecks`, lines 387 to 395](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/commander-setup.ts#L387-L395); [`orchestrator/index.ts`, line 2096](https://github.com/framerslab/paracosm/blob/06b4149d0b44bd3719faee70c4443e941bba4b2a/src/runtime/orchestrator/index.ts#L2096)). A departure with no fact stands as the commander's choice and writes one log line; it is not retried, since a retry could check only that the field is filled. The departure line read "Depart from it only for a reason that belongs to this event" until [issue #250](https://github.com/framerslab/paracosm/issues/250): on the first live pair with the rule (11 November 2026, version 0.9.1101), Aria Chen stated that the bold option's chance cleared her bar on all 6 of her events and chose a safe option on 5, each time for a danger the event described. The dashboard shows each decision's check on its outcome card in the Sim tab once the leader's result arrives, since the stream's decision events do not carry it: the bar, the bold option's chance against it and the choice, and for a departure the fact named or that none was. A `result` event names its leader by the runner's tag (the archetype in kebab case, such as `visionary`), so the dashboard finds the leader's cards by the name the artifact keeps under `paracosmInternal.leader.name`, the name the run's `sim` events carry. A fork's result under a name the page already holds leaves the cards of the run it forked from as that run decided them: with that run's check, or with none where that run recorded a decision without one.
- **Colonist reactions**: per-agent reaction blocks include cue strings from `buildReactionCues` so reacting agents don't have to re-derive personality behavior from a vector each call. All six axes have both-pole cues.
- **Personality drift**: all six traits drift turn-over-turn from experience. Three forces combine per trait:
  - *Leader pull*: trait value converges toward the commander's (Van Iddekinge 2023)
  - *Role pull*: department role activates specific traits (Tett & Burnett 2003)
  - *Outcome pull*: every (trait, outcome) pair has a peer-reviewed sign (Silvia & Sanders 2010 for openness; Roberts et al. 2006 for conscientiousness; Smillie et al. 2012 for extraversion; Graziano et al. 2007 for agreeableness; Lee & Ashton 2004 for emotionality; Hilbig & Zettler 2009 for honesty-humility)
  - A head's pull is capped at ±0.05 a time unit and then scaled by the turn's length ([`progression.ts`, line 111](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/engine/core/progression.ts#L111)), so one Mars turn of 8 years can move a head's trait by up to 0.4; bounds [0.05, 0.95]
- **Commander drift**: the commander's HEXACO evolves alongside agents. The runtime clones `actor.hexaco` at run start and applies outcome-pull after every turn's resolution. The pull is scaled by the turn's length and then capped at ±0.05, so one turn moves a leader's trait at most 0.05 however long the turn; bounds [0.05, 0.95] ([`progression.ts`, lines 137 to 152](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/engine/core/progression.ts#L137-L152); the trait-model path, [`drift.ts`, line 170](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/engine/traits/drift.ts#L170)). The final output carries both the drifted `hexaco`, the original `hexacoBaseline`, and a per-turn `hexacoHistory` for trajectory visualization. The caller's `ActorConfig` is never mutated.
- **Trajectory cues**: commander, director, and department-head prompts all receive a one-line cue describing drift since turn 0 ("Since you took command, your personality has drifted substantially toward higher openness and measurably away from higher conscientiousness. Notice how recent decisions have shaped your judgment."). Threshold 0.05 matches the leader's per-turn cap.
- **Chat memory retrieval**: AgentOS uses HEXACO to modulate which memories surface during character chat.

### Leader orders

A leader's `instructions` are the orders its commander receives, after the general-audience guidance, in its system message ([`orchestrator/index.ts`, line 829](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/runtime/orchestrator/index.ts#L829)). Written orders reach the run as written, whitespace included. Missing, empty or whitespace-only orders are filled by `fillInstructions` ([`fill-instructions.ts`, lines 39 to 77](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/engine/presets/fill-instructions.ts#L39-L77)), a pure function that reads no clock, random source, model or network, so the same leader always gets the same orders:

- `You are <name>, "<archetype>."`, with the name cut to 80 UTF-16 code units and the archetype, with the full stop that ends it, to 61;
- the leader's own `description`, or else the description of the built-in preset whose archetype matches, ignoring case and outer spaces, cut to fit and to 140 units at most;
- one sentence for each trait the leader's trait model scores below 0.35 or above 0.65, in the model's axis order, from its registered cues, as many as fit. An explicit `traitProfile` is read before the legacy `hexaco` scores. A score of exactly 0.35 or 0.65 adds no sentence;
- a closing line: `Your HEXACO profile drives your leadership style.`, or `Your trait profile drives your leadership style.` for another trait model.

Each of the ten built-in presets carries written orders of its own. The fill runs in two places: setup normalization fills every actor before the hosted demo's caps ([`sim-config.ts`, line 957](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/cli/sim-config.ts#L957)), and `runSimulation` fills its leader on entry for callers that skip setup ([`orchestrator/index.ts`, lines 513 to 514](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/runtime/orchestrator/index.ts#L513-L514)). An actor whose orders were filled passes the second fill unchanged. A run that fills orders writes one log line with the count of leaders it filled, `[orders] filled empty instructions for N leader(s)`, and nothing more of the leader.

A host-paid run cuts written orders to `MAX_ORDER_CHARS`, 400 UTF-16 code units, without splitting a surrogate pair (`clipOrderText`): `/setup` in the demo caps ([`sim-config.ts`, line 671](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/cli/sim-config.ts#L671)) and `/simulate` in its runner ([`server-app.ts`, lines 3380 to 3383](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/server/server-app.ts#L3380-L3383)). Orders left blank by the cut are filled. On `/setup` and `/simulate`, a run on a visitor's key or on a self-hosted server keeps its written orders whole. The Digital Twin route refuses orders over 400 units with a 400 ([`quickstart.ts`, line 168](https://github.com/framerslab/paracosm/blob/3a603290e67ddc17e2f56df9865fe74a1ecfa82f/src/server/routes/quickstart.ts#L168)). Filled orders fit within 400 units. `paracosm run --name` puts the new name wherever the old name appears as a whole in the chosen actor's written orders, never inside a longer word, unless `--instructions` gives new orders. An empty `--instructions` value has the orders filled.

### Parallel Execution

Pair runs (exactly 2 commanders) fan out via `Promise.all` in `pair-runner.ts`. Cohort runs (3+ commanders) fan out through a bounded worker pool in `runBatchSimulations`, sized to `economics.batch.maxConcurrency` (default 8) so the swarm lands as a sequence of batches that stay within provider rate limits regardless of how many leaders are in flight. Within each commander's turn, all department analyses also run in parallel. This produces independent timelines from the same starting conditions:

```
Turn N:
  Commander A (Promise.all[0]):
    Departments [medical, engineering, agriculture, psychology, governance] → Promise.all
    Commander decision
    Outcome + effects
  Commander B (Promise.all[1]):
    Departments [medical, engineering, agriculture, psychology, governance] → Promise.all
    Commander decision
    Outcome + effects
```

The Event Director generates different crises for each commander based on their colony's current state, except on the turns the scenario fixes. Same seed controls the deterministic kernel, but the LLM-generated crises diverge based on accumulated state differences.

Every director call carries the rules on how an event's bold and safe options differ ([`OPTION_TRADEOFF_RULES`, `director.ts` lines 131 to 159](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/runtime/orchestrator/director.ts#L131-L159)): the two differ in size, scope, time horizon and commitment; the bold option is neither obviously stupid nor obviously correct; it is a bet on a larger gain, never the omission of a safety step, a bypass or a shortcut past a check; any option id may hold it; and no label carries the words risky, safe, conservative or bypass. A scenario's own director instructions are sent with the rules after them ([`directorSystemInstructions`, lines 278 to 283](https://github.com/framerslab/paracosm/blob/e18ce8a359e9cd11b0d89a6bf98d8d8987590a66/src/runtime/orchestrator/director.ts#L278-L283)); six bundled scenarios carry their own (Atlas Lab, Corporate Quarterly, the dual superintelligence council, Lunar Outpost, Mars Genesis and the submarine). The director's state lines print each metric in the unit the scenario declares, as the commander's state line does, so full morale reads 100%.

## The Agent Swarm

Every paracosm run produces a swarm: ~100 named agents with departments, roles, family edges, mood, and short-term memory. The swarm is hierarchical, not bottom-up emergent: one leader directs strategy, five specialist departments report, and the cell population reacts to the resulting world state. See [`docs/positioning/world-model-mapping.md`](positioning/world-model-mapping.md) for the contrast against bottom-up swarm intelligence simulators (OASIS, MiroFish).

### Swarm shape

```
┌──────────────────────────┐
│         Leader           │   1 commander, HEXACO-typed,
│  (CEO / general / AI…)   │   personality drifts each turn
└─────────────┬────────────┘
              ▼
┌──────────────────────────┐
│  5 specialist depts      │   Engineering · Medical · Agriculture
│  (per scenario hooks)    │   · Psychology · Governance (Mars defaults)
└─────────────┬────────────┘
              ▼
┌──────────────────────────┐
│  ~100 personality cells  │   Each has HEXACO, role, mood,
│  (born + die + reproduce)│   social edges, persistent memory
└──────────────────────────┘
```

### Per-agent state

Every cell carries state defined in [`src/engine/core/state.ts`](../src/engine/core/state.ts) — `core` (id, name, department, role), `health` (alive, psychScore, conditions), `career` (rank, achievements), `social` (partnerId, childrenIds, friendIds), `narrative` (lifeEvents, featured), `hexaco` (six-axis personality), `hexacoHistory` (drift over turns), and `memory` (shortTerm, longTerm, stances, relationships sentiment map).

The leader and each specialist also carry HEXACO profiles. Personality drift propagates across the swarm via three mechanisms (see [HEXACO Personality Model](#hexaco-personality-model)).

### Swarm exposure on the public API

The swarm is first-class on every consumer surface:

| Surface | Access |
|---|---|
| **`RunArtifact.finalSwarm`** | End-of-run snapshot: every agent's id, name, dept, role, alive flag, mood, family edges, last memories. |
| **`paracosm/schema`** | `SwarmAgent` and `SwarmSnapshot` Zod schemas + TypeScript types. |
| **`paracosm/swarm`** | Pure projections: `getSwarm`, `swarmByDepartment`, `swarmFamilyTree`, `aliveCount`, `deathCount`, `moodHistogram`, `departmentHeadcount`. |
| **`paracosm`** | `WorldModel.swarm(artifact)` and the same helpers as static methods. |
| **HTTP** | `GET /api/v1/runs/:runId/swarm` returns just the swarm snapshot — lighter than the full artifact. |
| **SSE stream** | `systems_snapshot` event fires every turn with the full agent roster + per-turn births/deaths/morale, and the food reserve in a run that carries `foodMonthsReserve`. |

```ts
import { getSwarm, swarmByDepartment, moodHistogram } from 'paracosm/swarm';

const swarm = getSwarm(runArtifact);
if (swarm) {
  console.log(`T${swarm.turn}: ${swarm.population} alive, morale ${Math.round((swarm.morale ?? 0) * 100)}%`);
  console.log(moodHistogram(swarm)); // { focused: 12, anxious: 5, ... }
}
```

The SSE `systems_snapshot` event is what drives the live LivingSwarmGrid viz on the dashboard — same shape, streamed per turn instead of persisted.

### Why top-down, not bottom-up

Bottom-up swarm simulators (OASIS, MiroFish, classical ABM) put behavior in each agent and wait for emergent collective dynamics to surface. Paracosm runs one scenario as timelines with a top-down swarm, where specialists report and the population reacts to decisions. Each timeline’s event director writes unscripted crises from its state. From the same start, change the leader or an event at a past turn and compare the outcomes.

The economic argument: a 1000-agent bottom-up sim runs ~1000 LLM calls per turn ($10–$100/run minimum). A 100-agent top-down sim runs ~10 LLM calls per turn (~$0.10–$1/run). The top-down shape keeps cost in the right band for decision-support usage while still producing measurable per-agent state. Swarm dynamics that need richer per-cell autonomy land as opt-in `swarmDynamics` modes (Phase 2 spec, not yet shipped).

## Post-Simulation

### LLM Verdict

After a pair run completes all turns, an LLM compares the two leaders' final states and produces a verdict ([`judgePair`](../src/cli/pair-runner.ts)). A cohort run of up to 50 leaders gets a ranked `cohort_verdict` instead ([`judgeCohort`](../src/cli/pair-runner.ts)); past 50 the verdict is skipped and the dashboard shows group-median deltas and the constellation view.

Both judges weigh the scores the scenario declares, not a fixed colony list. [`verdict-scores.ts`](../src/cli/verdict-scores.ts) reads every entry of the scenario's `metrics` (the `ui.headerMetrics` ones first) from each run's final state and puts them side by side, with each score's label, format and unit; a metric whose world field has unit `frac` reads as a percentage, and a percent score held on a 0 to 100 scale (Submarine's Hull Integrity) is brought to the same scale. A metric with no `source` (a scenario compiled from a prompt before the compiler wrote a world for it declares only `id` and `format`) reads `metrics.<id>`. A score no run holds a value for is left out; where none remain, the final state's numeric metrics stand in. A metric that sets `better: "lower"` (Atlas Lab's Spec Gaming Rate, T2D's HbA1c) is marked so, and the card and the scoreboard colour the lower side as the leader; a metric that does not set it is treated as better higher on those two screens. The status and politics fields the scenario declares are added where the runs differ, and the prompt uses the scenario's own words (`labels.name`, `settlementNoun`, `populationNoun`, `actorNounPlural`, `tagline`). The judge is told that a lead on most of the scores is a win and that a tie is only for runs whose scores are the same.

```text
ATLAS LAB SCORES (each run's final value, A | B)
  Researchers: A 34 | B 32
  AlignmentBench: A 0.80 | B 0.87
  Spec Gaming Rate: A 4.2% | B 2.2% (lower is better)
  Capability Index: A 0.84 | B 0.84
  Release Readiness: A 62% | B 76%
  Red-team Coverage: A 59% | B 64%
  Monthly Burn (USD/mo): A 12111557 | B 12123221 (lower is better)
  Runway (months): A 18.7 | B 18.8
```

```json
{
  "winner": "A",
  "winnerName": "Aria Chen",
  "headline": "Bold expansion outpaced cautious engineering",
  "summary": "Chen's high openness led to riskier decisions that paid off in population growth...",
  "keyDivergence": "Turn 3 dust storm response: Chen sent exterior repair crews while Voss reinforced from inside",
  "scores": {
    "a": { "survival": 8, "prosperity": 9, "morale": 6, "innovation": 9 },
    "b": { "survival": 9, "prosperity": 7, "morale": 7, "innovation": 5 }
  }
}
```

Below the scores, each run gets a summary read from its RunArtifact: the mortality line counts the `death` events in `scenarioExtensions.paracosmInternal.finalState.eventLog`, which progression writes when it kills an agent (a department's patch cannot mark an agent dead); the innovation line gives the number of `forgedTools` entries the reviewers approved and the length of `citations` (an empty list is dropped from the artifact, so a run that forged nothing answers from `paracosmInternal.totalToolsForged` and `totalCitations`; a forge attempt rejected on every try stays in `forgedTools` with `approved: false` and counts for nothing here, also when a department cites the tool later without forging it, and the departments are not offered it for reuse); the top tools are the five most reused, with `firstForgedDepartment` and `reuseCount`, and entries with no `reuseCount` are listed in order under `Tools (reuse not recorded in this run)`; a tool's name and department reach the prompt on one line and cut at 120 characters; the cost line reads `cost.totalUSD` and `cost.llmCalls`. A line the artifact cannot fill reads `not recorded in this run`, never a zero. The fingerprint a run carries counts each approved tool once, however often it was used, so its `totalTools` equals the innovation line's count, and so do the `toolsForged` that `turn_done` and `sim_aborted` carry on the stream (the tools so far) and the director prompt's "Tools forged so far".

The verdict is broadcast as an SSE `verdict` event and rendered in the dashboard as a comparison card with score bars. Its `finalStats` carries the colony fields and the run's forged-tool count (`a`, `b`) and `metrics`, the scenario's header scores (every score when the scenario names no header) with both leaders' values, percent scores as fractions; the card and the report scoreboard list `metrics` when it is present, under the scenario's settlement word (`settlementNoun`). A value a run does not hold reads n/a and names no leader. A failed verdict call broadcasts `verdict_skipped` and the run still reaches `complete`.

### Character Chat

A visitor talks with a run's people in two places: on the Chat tab, and beside the colonies on Watch and Visualization, where the Talk key in the row of keys or the key on a person's card opens the same panel with the tab, the address and the turn as they were. The one mounted panel (`ChatPanel.tsx`) stands in both, so a conversation begun in one goes on in the other; `useTalkBeside.ts` holds whether it stands beside the run and who was asked for, in memory alone.

The Chat tab lists the people of the run on screen, live or saved, one colony at a time: everyone in the colony's latest `systems_snapshot`, in their departments, each with their role, the turn they joined or were born and, for the dead, the turn they died. With no run on screen it lists the example run's people, from the record the dashboard's build ships (`GET /chat-example-run.json`), so there is always someone to talk with. A person is told apart by their id, never by their name, and `POST /chat` is sent the id, the leader and the run (`run: "example"`, a saved run's id, or none for the visitor's live run). The panel's reading of a run (`src/dashboard/src/components/chat/chatRun.ts`) is built by rule from the run's events: the people, the turns, three people to start with, each person's questions and the line on what they lived through, and each turn's record (the leader's decision as the run wrote it and how the turn ended). No model writes any of it. Beside the messages stands the chosen person's line of turns (`PersonTurns.tsx`): a turn opens to that record and to the person's own words at that turn, which the run's `agent_reactions` hold and which carry the mark for model-written text, and the way to that turn on Watch. It is a link where Watch's address can name the turn: a run of two colonies with an address of its own, and the example run where the server holds its saved session. Otherwise it is a key that opens the turn in the page. That covers a run of three colonies or more, since Watch's address names only a pair's place and turn, and a run loaded from a file or restored from this browser's history.

The rest of the conversation is kept in the browser. An answer is written as it arrives: with `stream: true` the route sends it as server-sent events (`src/server/chat-stream.ts`), the panel reads them (`answerStream.ts`), and Stop closes the connection, which ends the model's stream. Each conversation has an id the browser makes and is kept in the tab's session storage under its run's name, the latest 50 of a run (`conversationKeep.ts`). A run loaded from a file or restored from this browser's history is on no server and has no name: its people are listed, but nothing is sent to them and nothing is kept. Clear gives a conversation a new id and asks `POST /chat/forget` to close the agents that held the old one. The address names the run, the colony and the person (`run`, `colony`, `agent`). For a run with an address of its own (the example, the visitor's live run, a saved run), a reload, the back key and a shared link therefore open the same person. A run loaded from a file or restored from this browser's history has no address of its own. The page's address can still name the saved run it replaced, so a link taken from it can open another run. A run of three or more colonies chooses its colony with a picker (`ColonyPicker.tsx`) and a colony of 200 people or more folds its departments, both drawn 40 rows at a time (`rowWindow.ts`). The panel's five named events (`chatEvents.ts`) carry fixed values alone, by the contract in `src/analytics/first-screen-events.ts`.

Each person who is asked is a full AgentOS `agent()` instance with:

- **HEXACO personality** passed to `agent({ personality: { ... } })`
- **Episodic memory** seeded with their simulation experiences (reactions, crises, department reports, decisions, outcomes), read from the run's events, each with its turn and year ("Turn 2 (Year 2043): The commander decided: ...")
- **The run's facts in its instructions**: the leader the colonist lived under, named as their commander (the scenario's leader word), whom the rule for unknown names spares, and, once the run has ended, the turns that leader's run played with the year of each, as the only turns there were, and the turn and year the run ended. The turns are stated as the whole run only when they run from Turn 1 with none missing; a buffer that dropped its oldest events (`PARACOSM_EVENT_BUFFER_MAX`), or a fork that resumed from a later turn, gives the turn and year the run ended alone. A chat while the run is still going (a live run's people are listed once its first turn is done; until then Chat says the turn is running and offers the example run's people) is told the run is still going and nothing of its turns as the whole run. No memory names the leader, and the roster holds every person but the leader, so these come from the run itself
- **The turns they lived**: the first turn a snapshot holds the person and the first that holds them as dead. The kernel takes a turn's deaths as the turn begins, before its event, so the last turn a person lived is the one before the turn they died at. They are seeded with the records of the turns they lived alone, and told when they joined after the first turn and when they died, so a person who died at Turn 5 speaks of Turns 1 to 4. The pool keys an agent by the turn of death too, so a person who dies while a run is going is rebuilt at their next message. A run whose snapshots begin after its first turn says nothing of when the people of its earliest snapshot joined or died
- **A profile from the roster where the run holds no words of theirs**: a person with no reaction of their own is named, and given their role, department and age, from their line in the latest snapshot
- **Full conversation history** managed automatically by `session.send()`
- **RAG retrieval** before each turn: `memory.getContext()` retrieves relevant simulation memories

This prevents the contradictions that plagued the old system. The colonist cannot claim Yoruba heritage in one message and deny it in the next because both statements are stored in episodic memory and retrieved by the RAG pipeline.

Each answer says what it drew on (`src/server/chat-sources.ts`). Every record of a person has an id (`t2-crisis-1`: the turn, the kind, its place among that turn's records of that kind). For a question the route picks by rule the few records that bear on it, sends them to the model with the question, each under its id, and asks the model to name on a last line the ones its answer rests on. The route reads the line, takes it off the reply, keeps only ids among the records it gave, and returns every record it gave as `sources`, marked named or not, with the seconds the answer took. The agent's own memory still holds all of the person's records, so an answer can rest on more than the list shows; the list holds only what the route can stand behind. The Chat tab shows the named ones under the answer as "Drew on 2 events", lights their turns on the person's line of turns and, from 1,100 px, ties the answer in view to them with 1 px hairlines.

Agents are created lazily on first chat message (~2-3s init) and pooled (50 by default, `PARACOSM_CHAT_POOL_SIZE`, at least 10; LRU eviction), one per person, run and leader, and per whether the run had ended: the first chat after a run ends gets an agent made from the whole run, with no history of the chat before it. The example run and saved runs answer for every visitor, so there the pool also keys an agent by the visitor and by the conversation's id the browser made: two visitors who ask the same person talk to two agents, each with a memory of its own, and a caller that sends no cookie gets an agent for each request, closed once it has answered. An agent the pool let go takes its conversation with it; the next request carries the conversation so far in `history`, and the agent built for it is told that history before the new message.

## The dashboard's frame

An inline script in the dashboard entry page applies the saved look or the browser's colour preference before the first paint, including the page's colour scheme and theme colour. The two dashboard fonts preload there. `ThemeProvider` follows changes to the browser's preference until the visitor picks a look. The single skip link moves focus to the active section. If the entry script fails, a line in the tab's place offers a reload link. [Dashboard entry page](../src/dashboard/index.html)

**The page opens whole.** The dashboard is one page for every tab, and its script draws the tab, so the server writes into the page what is known before that script runs ([`src/server/dashboard-page.ts`](../src/server/dashboard-page.ts)): the site's header with the opening tab's key marked; the opening tab's frame, which is its headings, its keys and quiet blocks in the boxes of what it waits for; links that ask for the files of that tab's code; and the answers the page reads first (`/scenario`, `/admin-config`, `/rate-limit`, `/sessions`, on Studio `/scenarios/mine`, and whether the server holds a run for this visitor), each the same as its own route's. An answer that is not ready within 60 ms is left out, and the page asks for it itself. A server started with `PARACOSM_PAGE_ANSWERS=off` leaves them all out, which the browser tests that answer those routes themselves use. The frames are the tabs' own placeholders: the dashboard's build renders [`src/dashboard/src/shell/frames.tsx`](../src/dashboard/src/shell/frames.tsx) to HTML and writes them, with the files of each tab, to `tab-frames.json` beside its `index.html` ([`vite.config.ts`](../src/dashboard/vite.config.ts)), so they cannot differ from what the tab shows while it loads. The script waits for the opening tab's file before its first drawing, and that drawing starts from the written answers ([`src/dashboard/src/earlyAnswers.ts`](../src/dashboard/src/earlyAnswers.ts)). On a move between two pages of the site the browser keeps the page on screen until the next one draws, and every page asks it to wait with that first drawing until its header and its first words are read (`rel="expect"`), so no empty page stands between them.

**A view that waits** follows one rule ([`src/dashboard/src/components/shared/Loading.tsx`](../src/dashboard/src/components/shared/Loading.tsx)). From its first frame it shows every word it knows and a block in the box of each part it waits for, it says nothing it does not know yet, and what arrives takes the box that stood for it, at once and with no fade. The blocks come in softly after 300 ms, so an answer that comes sooner leaves no grey behind it. A placeholder that takes another's place goes on from where that one stood. [`tests-e2e/specs/page-opening.spec.ts`](../tests-e2e/specs/page-opening.spec.ts) reads each tab frame by frame, and fails on a header without its keys, an empty body or anything that moves.

The header is the one header of every page the server sends: the landing page at `/`, the About, FAQ, Contact, Privacy and Terms pages at `/about`, `/faq`, `/contact`, `/privacy` and `/terms`, the dashboard and the API docs under `/docs`. One module, [`assets/site-header.js`](../assets/site-header.js), writes its markup and gives it its behaviour, and one stylesheet, [`assets/site-header.css`](../assets/site-header.css), styles it. The server writes the markup into the landing page, the About, FAQ, Contact, Privacy and Terms pages and every docs page; `TopBar` renders the same string and passes the dashboard's tabs, How it works, the look and the visitor's state through the module's hooks. The row holds the orbit mark and logotype, seven keys (Run, Watch, Studio, Visualization and Library, the dashboard's tabs, then Docs and About), More, the GitHub mark and the look switch. The header fits on one row from 320 px. From 600 px the keys start 16 px after the logotype. The header measures the full row with the available width, loaded fonts and current controls. The keys that do not fit move, from About back to Studio, into More's menu in row order above the menu's groups. More's menu holds the rest in four groups, each under its name: Dashboard, with Reports, Chat and Settings; Paracosm, with How it works, Features, FAQ and Contact; AgentOS, with AgentOS and its Blog; and Code, with GitHub and npm. Each row of the menu shows its name over one line. Docs, FAQ, About and Contact open their pages, Blog opens the AgentOS blog at https://agentos.sh/blog/ in the same tab (the server answers the old `/blog` addresses with 301 redirects there, from [`src/server/blog-redirects.ts`](../src/server/blog-redirects.ts)), and Features and How it works their sections of the landing page; on the dashboard How it works opens its card. From 600 px the key reads More; under 600 px it shows a menu icon, a cross while the menu is open, and is named Menu. The GitHub key is the mark alone, named Paracosm on GitHub; it opens the repository in a new tab and never leaves the row. A press of it, or of GitHub in More's Code group, sends one `paracosm:github` event on the document, which the landing page counts as `lp_github_open` and the dashboard as `github_open`, each under the visitor's analytics choices. A press of FAQ, About or Features, in the row or in More's menu, sends `paracosm:section`; the dashboard counts About as `tab_change` to `about`. On a 320 px phone with a run open, the run's actions key takes the look switch's place, and More holds the switch as an item that names the look it switches to, and names the other one when the look changes while the menu is open. The row's key for the open page or tab carries the current-page mark. When the menu holds that page or tab, the menu item and the More key carry the mark: More always carries it on `/faq` and on the dashboard's Reports, Chat and Settings tabs. The menu lists Chat only where the scenario has character chat, or while Chat is the open tab. An open menu takes the dashboard's new tab addresses whenever the header updates. On a phone, the mark appears under the Menu icon. If the row still needs space for enlarged text or a run's actions, the header folds the logotype, Watch and the look switch in that order. Past that the keys scroll on one row behind Show previous sections and Show next sections. A focused arrow that becomes disabled hands focus to the other. The menu lists what the row does not show first, in the row's order, then a rule, then its groups. It scrolls vertically in one column. When the fold changes, the open menu closes and returns focus to More if focus was inside it. A folded row key also hands focus to More if it had focus. The How it works card returns focus to How it works where the row shows it, and to More where the row has folded it, also when the window's width changes while the card is open. On a server that runs on its own keys the allowance reads Use your own key. It links to Settings at the key field, from every tab and from Settings itself, where it opens the key form from Event Log. A provider key the visitor saved in Settings pays first and reads Your API key on every page: the server writes the landing page's and the docs' status without it, and the header reads in the page whether the browser holds one, never its value. When the browser shows the landing page or the docs again from its back-forward cache, the header reads the saved key again and, on the hosted demo, the free runs left. The payer line and Start share the same server facts. On the landing page the mark draws once as the page loads: its spokes draw from the hub one after another and its dots settle in their places, all within 850 ms, and the nameplate's mark draws with it. If a resize hides the header mark during the draw, it is at rest when shown again. On every other page the mark breathes for under 5 seconds after the page loads. On every page it breathes while it is pointed at or focused, and it never moves under reduced motion. The look a visitor picks holds on every page, and the browser's bar takes the look's ground from the moment a page opens. On the landing page and the docs the header stays at the top while the page scrolls; on the dashboard it stands at the top of the app's column and goes with the page where a window too short for the column scrolls the page.

The About, FAQ, Contact, Privacy and Terms pages are written by [`src/server/site-pages.ts`](../src/server/site-pages.ts) in the landing page's look: its stylesheet, sections, type and tokens in both looks, under the one header and over the one foot. The foot is one source, [`src/server/site-footer-links.ts`](../src/server/site-footer-links.ts), and it is the same on every page: the landing page, these five pages, the API docs, the dashboard, a missing page and the email unsubscribe page. It is short: one row of links (Demo, Docs, Digital twin API, GitHub, npm, Blog, About, FAQ, Contact, Privacy, Terms and, where the consent bar runs, Analytics choices), then Frame.dev's social keys, X, LinkedIn, GitHub and Discord, on one row at every width, which scrolls sideways inside itself where it is wider than the foot, with Earlier and Later keys at its ends while it does; then one line naming Paracosm, Apache-2.0, Frame.dev and AgentOS, with Hide foot at its right. Hide foot folds the foot to one 44 px line holding Show links, after Analytics choices where the consent bar runs, and Show links opens it again. The choice is kept in this browser for every page (`paracosm-foot` in local storage), and the head of every page the server writes applies it before the first paint (`siteLookScript` in [`assets/site-header.js`](../assets/site-header.js), whose `mountSiteFoot` gives the foot its keys on every page). Inside the dashboard the foot starts folded unless this browser opened it. With scripts off, where the page's module does not load, or where the browser refuses its storage, the foot stands open, and a printed page carries the whole foot in either state. While the consent bar stands over the end of the page, the foot keeps the bar's height clear under itself, so the page's last controls and the foot's keys scroll out from under it. Every link and key is a 44 px target in 15 px words, and a link that leaves the site opens in a new tab. The site's tests hold the foot to 88 px tall at 768 and 1,440 px and 120 px at 320 and 390 px, the folded foot to 44 px, and its links to the same list on every page. On the landing page a press of a social key counts as `lp_social_open` with its network, under the visitor's analytics choices. The Privacy and Terms pages' text is [`src/server/legal-pages.ts`](../src/server/legal-pages.ts): one h1, a lead and an "Updated" line from the legal record there (`LEGAL_UPDATED`), then the page's clauses, each under a heading whose id a link can name; the consent bar's "How each tool works" opens `/privacy#analytics`. The landing page holds neither text: a link to its old `#privacy` or `#terms` fragment opens the page. The FAQ page reads its questions and answers from the landing page's "Questions people ask" in `src/dashboard/landing.html` when it is served, so the two pages never differ, with a group of its own, The project, after Cost and access: who builds Paracosm, its license, your own API keys, what the hosted demo keeps, how to report a bug or contribute and how to reach the team. Its search and its groups stand in a column beside the questions (one row over them on a phone). Each question is a heading whose key opens its answer in place: the first of each group stands open, the others are hidden until a press, their address (`/faq#q-cost`) or a find in the page opens them, and with scripts off every answer is open. The cost answer leads its group with the saved run's own figures and the forging answer leads its group with a tool the run forged and its judge's verdict, both read by [`src/server/saved-run.ts`](../src/server/saved-run.ts) from the digest the dashboard's build writes (`dist/landing-replay.json`, the run the home page plays). The Contact page gives team@frame.dev once, with a Copy key, then one row a way to reach the team: email, the GitHub issues and issue forms, the security policy, the repository and CONTRIBUTING.md, and Discord, with no form. The About page draws the same saved run beside its heading: the colony both leaders start with, in neutral tiles, and each leader's colony at the last turn, with every person alive, by the home page's module (`stillFieldOf` and `paintTiles` in `src/dashboard/src/landing/homeRun.ts`, at `/assets/landing-run.js`). The missing page and the email unsubscribe page draw a glider crossing a field in their own style, which stands still on a shorter field under reduced motion. [`assets/site-pages.js`](../assets/site-pages.js) runs the pages' Copy keys, the FAQ's keys and search, About's drawing and the docs home's search field. The docs home (`scripts/docs-home-head.mjs`) sets its heading, explanation and search beside the install line and the README's Quickstart example, read from the README when the docs are built, then its modules beside the reference's version; every other page of the reference keeps its side tree and its first row. An address with a trailing slash answers a permanent redirect to the page. On the hosted demo the five pages carry the consent bar and count under their own paths; a copy run from the package or a clone loads no analytics. The sitemap lists all five, and the Privacy and Terms entries carry the legal record's dates.

Reports, Studio, Visualization, Library and Settings have their code in files of their own ([`src/dashboard/src/tabCode.tsx`](../src/dashboard/src/tabCode.tsx)). The page asks for them once it is idle, and at once for a tab whose key the pointer rests on, or the keyboard or a press comes to, together with that tab's first reads, so a press shows the tab whole. A browser that asks sites to spare its connection fetches a tab's file only then. A tab whose file is late shows its own placeholder, and offers a retry on failure and an offline message that gives way to the tab when the connection returns (`lazyTab`). A tab's file carries a hash of its content in its name, and a release keeps the files of the releases before it until no release has served them for 3 days, so a page opened before a release opens its tabs after it. When the server answers 404 or 410 for a tab's file (a page open longer than that), the page reloads once, on the same tab, and asks for the current release's files; a page that reloaded for a missing file in the last 5 minutes shows the failure and Try again instead (`src/dashboard/src/components/layout/tabReload.ts`). Run and Watch ship with the page and can open offline. Empty Watch and Reports link to Run and offer the last saved replay when one is available.

The active section and one shared `PageFoot` sit in the same page scroller, and the page ends at the foot. The Run tab's panel scrolls inside itself and holds everything it places, its spoken-only names included, so nothing in it lengthens the page past the foot. `PageFoot` renders the one foot of every page from `src/server/site-footer-links.ts`, the markup the server writes into its own pages, and gives it the same keys (`mountSiteFoot`). It starts folded to its one line, so a tab's content keeps the screen, unless this browser chose Show links on any page. When the consent bar is present, it moves the page's Analytics choices button into the foot's last item, which the folded line still shows. While a run is open, `RunStatusBar` below the scroller shows its progress, status and cost on one line, 32 px high at the default text size and taller only when text is enlarged, so nothing in it is cut off. What a narrow window cannot hold goes as whole parts, in order: the cost, the seed, the in-sim time and the turn's figure (`fitRunStatus`). The progress track and the fallback pill always stay whole, and the status is cut with an ellipsis last, keeping its full words in its accessible name. The page scroller and each panel that scrolls on its own carry thin scrollbars in the look's tones (`scrollbar-width` and `scrollbar-color`, with the WebKit parts for browsers that read those); a row that scrolls sideways is a one-row scroller with arrow keys and no bar. On Watch the run's head takes the header row's side insets.

Library holds server-saved replays and runs kept in the browser. Studio opens saved run files, and the dashboard accepts those files by drop on any tab. While a run is running, Library's Restore waits, Studio shows no Open a run file key and a dropped run file does not load, so the live stream's events never join a loaded run. Settings holds the rows of Stored data: the runs the browser keeps, the run on screen, the admin token and the server's own data. The header's run actions menu appears while a run is open, and while a saved run's line is minimized or closed.

**The Event Log.** Settings' second tab lists every event of the run on screen, one row an event, as a table: its number (its place in the run, from 0, whatever is filtered), turn, leader, what happened and its kind. [`eventLogWords.ts`](../src/dashboard/src/components/log/eventLogWords.ts) puts each kind of event in words and marks the ones a model wrote. A row opens in place on the event's data, with Copy. Find looks through an event's kind, leader, title, summary, department, tool name and outcome and through what its row says; the kinds, one leader and a range of turns narrow the list further, and every filter stands in the address (`logQuery`, `logTypes`, `logLeader`, `logTurnMin`, `logTurnMax`, and `#log=` for a forged tool), so a reload or a shared link shows the same rows. The controls are one row: with less room than 64 times their type size the filters move behind a Filters key. The table needs 48 times its type size for every column; a window from 600 px drops the kind column, and a narrower one, or 200 per cent text, takes two lines a row. Only the rows in view are rendered ([`useWindowedLines.ts`](../src/dashboard/src/components/forge/useWindowedLines.ts), the forged toolbox's own), so a run of 33,000 events scrolls as a small one does. The log opens at its top and, once scrolled to its end, follows a live run. From anywhere else Go to latest goes to its end. In a window up to 500 px tall the panel scrolls whole, its controls with its rows, and Go to latest holds to the panel's foot once the panel is 150 px tall. A screen reader hears each new event, or how many came when more than ten did in a second. The log says so when there is no run, when no event matches, when a saved run is still being read, did not load or is not on the server, and when the page is offline. `tests-e2e/specs/event-log.spec.ts` checks all of it on the example run and on a run of 33,150 events.

CI sweeps the frame in both looks at phone and desktop widths and at 200 per cent text. It checks readability and accessibility across the banner, More and the footer, runs the mobile layout and top bar suites, and saves 2× browser captures with the frame checks. The one header suite (`tests-e2e/specs/site-header.spec.ts`) holds the landing page's, the dashboard's and the docs' rows to one another at eight widths from 320 to 1,440 px in both looks.

## The Dashboard's Run Tab

The Run tab (`/sim`) opens on one screen a first-time visitor reads from the top: the scenario dropdown and Write your own, the scenario's prompt, a three-step guide, the brief compiler, the colony at turn 0, the run's size, the leaders and Start. `QuickstartView` renders it from [`src/dashboard/src/components/quickstart/first-screen/`](../src/dashboard/src/components/quickstart/first-screen/). After Start, the run's progress and its results show on Watch; `QuickstartView` keeps only this screen.

**Two tabs: Simulation and Digital twin.** A row of two tabs, [`RunSectionTabs`](../src/dashboard/src/components/quickstart/RunSectionTabs.tsx), stands at the top of Run under the frame's header. Simulation, the default, holds the first screen described below. Digital twin holds the twin's heading, its card, [`InterventionDemoCard`](../src/dashboard/src/components/digital-twin/InterventionDemoCard.tsx), and the tab's Start under it, [`TwinStartBand`](../src/dashboard/src/components/digital-twin/TwinStartBand.tsx), whose code loads the first time the tab opens (`lazyTab`): a file that did not load says so in that tab with Try again, and Simulation works. The frame (header, footer, look and How it works) belongs to `App` and `TopBar`; the row and the two panels belong to `QuickstartView`. From 1,100 px the row sticks under the header and names the chosen tab's run at its right.

The address is the shareable part. `/sim` and `/sim?tab=quickstart` open Simulation, `make=twin` opens Digital twin (with `twin=t2d-glp1-protocol` beside it, the home page's T2D + GLP-1 Care key, on that scenario's example with its fields filled and one line under the example for the turns the twin runs of the scenario's ("The demo runs 1 patient for 2 of 6 turns."), the parameter then leaving the address), and another `make` value opens Simulation and keeps the rest of the address, a landing prompt, a replay link or `size` among it ([`tab-routing.ts`](../src/dashboard/src/tab-routing.ts)). `focus=run-settings` opens Simulation with the run's figures open and the focus on Turns; the same `focus` on `tab=settings`, where the figures stood before, and `GET /setup` lead there. The builder keeps draft edits out of the address. Each tab's draft (the brief, the twin's fields) is kept in the browser tab's session storage under `paracosm:builder-draft:` and its place ([`builder-draft.ts`](../src/dashboard/src/components/quickstart/builder-draft.ts)), and in the page's memory where storage refuses it, so a look switch, Back and a reload keep it. A brief read from a link keeps that link with it (`simulation:link`), so its compile names the link after a reload too. The link goes when the brief is emptied, pasted or typed over whole, or replaced by a template or a new landing prompt. From a press of Start on either tab until the server opens the run or the launch fails, both tabs are unavailable: for a twin, until its stream names the run, since a run started from either tab before then is the one the twin's opening would replace. A clear of local data or a run loaded from a file leaves the twin's views and keeps that lock, and a twin launched from a saved replay leaves the replay for the live feed, as a pair's launch does, so its opening frame comes; a launch the server refuses puts the replay back in the address, and after one that failed, leaving Watch does. A Start pressed while a twin runs keeps the twin's views until its own run opens. A twin's answer or failure that comes meanwhile is kept on Watch, with a notice of the failure on the tab in hand and its words above the twin's own Start, and the page stays on Simulation, where a refused Start says so.

**One Start for both tabs.** The two bands draw the same parts, exported from [`StartBand.tsx`](../src/dashboard/src/components/quickstart/first-screen/StartBand.tsx): the key, the run line, the bar held at the view's foot, the notice and the at-limit view. Simulation's `StartBand` starts a pair or a cohort through `/setup`; `TwinStartBand` starts the twin its card holds. The twin's band is on the page only while its tab shows, and a hidden tab's band measures nothing on the view they share. The two share the page's one read of `GET /rate-limit`: a press on the host's keys reads it again before it posts, and it is read again once a twin has opened and once its request settles. A visit to Run counts one view, held by `QuickstartView` for whichever band shows first. The twin's key waits for the subject's and the change's names and the change's description (an id left blank is made from the name), and for turns the route takes. Its at-limit view offers a saved run and Library, and none of its sentences suggests an API key. A start the server refuses takes the visitor from Watch back to the tab, and is said above the key in Simulation's sentences where they fit, and in the server's own where it says what to change (`twinFailure`). A run that failed once the server had opened it, and a server that could not be reached, stand on Watch with the way back to the tab and Try again, which asks the card to run its twin once more ([`twinCardAsks.ts`](../src/dashboard/src/components/digital-twin/twinCardAsks.ts)).

[`launchTwin.ts`](../src/dashboard/src/components/digital-twin/launchTwin.ts) starts every twin: one run key and token, the page told of them, one request, and its result or its failure. Where the answer is lost on its way and the page goes on with the run from its stream, the start waits for the end the stream brings. [`twinBaseline.ts`](../src/dashboard/src/components/digital-twin/twinBaseline.ts) makes the run of a finished twin's subject with no change, from the saved artifact and never from the card's fields, ready for `launchTwin`, and finds the other run of a saved one from the rows of `GET /sessions`.

A twin's payer belongs to its own launch. `twinLaunch` in `effectiveLaunch.ts` reads it from the provider keys the request posted, and `twinUsageShown` shows a dollar, token or call figure only when that payer is the visitor's own key and the server has named that run's key. A key saved or forgotten while the twin runs, and a pair started after it, change nothing of that run's figures, and a twin on the host's keys or of unknown payer shows none on its card, on Watch, at its result or in the status bar. A choice of the other tab and an enabled press of Start each send one count event, `mk_tab` and `mk_start`, through the same consent as the others ([`HTTP_API.md`](HTTP_API.md)).

**A twin's world, decider and turns.** The card's Run group ([`TwinRunFields`](../src/dashboard/src/components/digital-twin/TwinRunFields.tsx)) holds three fields on one row, and [`twin-run.ts`](../src/dashboard/src/components/digital-twin/twin-run.ts) holds their pure parts. World lists the server's own twin world, then the scenarios `GET /scenarios` names (the list Run's scenario dropdown reads), the built-ins before the visitor's own. Every scenario that list names opens by its id on the twin route, and any runnable scenario carries a twin, so none is left out for its kind. World opens on the chosen example's scenario, else on the scenario loaded on Run, and a choice there posts no `/scenario/switch`. Decider offers the route's default leader and the chosen world's own leaders, its first preset's as `GET /scenario?id=` answers them, each in the shape the route's `LeaderSchema` takes. Turns takes 1 to 6, and on the host's keys no more than the demo's turn cap (`hostTurnCap`), which the card says while it is the smaller. The request names the world as `scenarioId` (none for the server's own twin world, which no id names), a chosen decider as `leader` and the turns as `options.maxTurns`; the server's caps on a host-paid run stand as they were. A list that did not load says so and is asked again while the twin runs in the world the card names, and a chosen world the server has let go says so and the twin runs in the world the card opens on. The list leaves out some scenarios that open by their id, so a chosen world it lacks is asked for by its id, and only a 404 lets it go. The three are kept in the twin's draft with its other fields.

Under Duration, `changeSpanLine` sets the change's length against the run's turns. Turn 1 of a twin stands at the world's `setup.defaultStartTime` and each later turn one `setup.defaultTimePerTurn` on (1 where the world states none, the engine's widening gaps where it is not above 0), counted in the unit `labels.timeUnitNoun` names, as `buildTimeSchedule` in [`runtime-helpers.ts`](../src/runtime/util/runtime-helpers.ts) schedules them. The duration reaches the run as one line of its models' prompts (`twin-context.ts`), and the models judge at each turn's time whether the change is running. So the line is arithmetic on those figures, the span the turns cover and where the change's end falls among them, and it says nothing of what a model decided. A run's file records no turn as inside or outside the change. The card hands Watch the world's name and id, the decider's name, the turns and that line with the change (`intervention.run`), and the twin's view shows them. For a finished twin [`twinTurns.ts`](../src/dashboard/src/components/digital-twin/twinTurns.ts) reads the decider from the run's file (its leader, else the leader its first decision names) and makes the line again from the file's `trajectory.timepoints`, `trajectory.timeUnit` and `intervention.duration`.

**A twin on Watch.** [`TwinRunView`](../src/dashboard/src/components/digital-twin/TwinRunView.tsx) draws a twin's run wherever it comes from: the run the page started, one it came back to after a reload, one that was stopped or failed, and a kept one. `App.tsx` says which (`TwinPhase`) and holds the playhead, the pair's own `useRunPlayhead` with a cursor the address does not keep, and the run line is the pair's `RunPlayBar` with its end named Result. `twinTurnAt` turns the run's events into one block a turn, by the pair's `pairTurnAt`; a turn the page holds no event of is read from the run's record, which names its decision by the time the turn stands at. `twinFigures` ([`twinFigures.ts`](../src/dashboard/src/components/digital-twin/twinFigures.ts)) reads each measure at the end of every turn and `movedIn` sets a turn's values against the turn before, the first against what the run opened on. The names and units are the world's: the page's own scenario, or `GET /scenario?id=` (`ui.measures`), or, for the server's own twin world, which no request can read, the table `TWIN_DEFAULT_MEASURES`, which a test holds to `scenarios/t2d-glp1-protocol.json`. A measure the world does not declare is not shown, nor the head count of a world of one person. A world with more than one person draws them with `WatchGridPanels`, which rests 4.5 s after a turn comes. Focus goes to the run's head as it opens, to the Result when a run the reader follows ends, and to the failure's sentence when it fails.

**A twin beside its run with no change.** A finished twin's subject can be run once more with the change left out: a run of its own, never a second arm of the first one's request. [`useBaselineStart`](../src/dashboard/src/components/digital-twin/useBaselineStart.ts) holds the key on the first run's Result: the line under it (Start's own sentences for whoever pays), one press at a time, and why a press brought no run. The key is drawn where `GET /sessions` lists the run on screen, which is what makes it the visitor's own, and is inactive where today's payer is not the one the first run's opening frame names, since the server holds the two alike. A press reads the list and the day's count again, then starts the run through `launchTwin` with the page's handlers for any twin. `App.tsx` keeps the first run's saved id for as long as the new run is on the page (`baselineOf`, and in `paracosm:runningTwin` for a reload), and gives the page back to that run where the new one did not open. The server refuses a second baseline of one first run while one is saved or under way for that visitor (`baseline_exists`, `baseline_running`), before the count and before the visitor's current run is replaced; the page opens the saved one, or reads the list every 5 seconds, for 15 minutes at most, until it holds the one under way. A first run deleted while its baseline is on the page is not gone back to. Back or Forward to a saved run's entry takes a twin the page ran off it first, so one run's turns never stand under another's name, and the entry of a finished one notes its saved run (`noteTwinOnEntry`), which Forward opens.

The two runs stay two states. The run on screen is the page's; the other one is read whole from its saved replay ([`useSavedTwin`](../src/dashboard/src/components/digital-twin/useSavedTwin.ts), its events and its record from one read) and handed to `TwinRunView` as `beside`. [`twinPair.ts`](../src/dashboard/src/components/digital-twin/twinPair.ts) matches their figures by measure and unit and gives both lines one scale, from turn 1 to the longer run's last; a turn a run recorded no value of has no point and no line across it. `TwinPairTurns` draws both runs' turns from 1,440 px. A visitor's list names the other run only while it holds both, so a deleted one leaves the other alone, and a visitor with a link to one of them is asked for, and shown, that one.

A failure is kept on Watch (`twinFailure` in `App.tsx`, its words in [`twinFailure.ts`](../src/dashboard/src/components/digital-twin/twinFailure.ts)). A run whose model provider ended it answers with `providerError`: it is a failure at its last turn and no Result. A run that never opened leaves Watch to the next run the feed names. Try again asks the twin's card, which stays mounted, to run what its fields hold (`askTwinAgain` in [`twinCardAsks.ts`](../src/dashboard/src/components/digital-twin/twinCardAsks.ts)), and is left out after a 401, 402, 403 or 429 and after a refused key or spent credits. While a twin runs, the tab keeps what it was started with beside its run key (`paracosm:runningTwin` in session storage), never the run's token, so a page loaded again takes the run up from its stream (`ownRunKey` in `useSSE.ts`), as it does a run whose answer was lost.

| Part | Files | What it does |
|---|---|---|
| The screen | `RunFirstScreen.tsx` | Lays the parts out in order inside `[data-testid="run-first-screen"]` |
| The server's answers | `useServerFacts.tsx` | `GET /rate-limit`, `GET /admin-config` and `GET /sessions`, each asked once a page and each field checked before it is used. With no free run left, the count is read again once its reset time has come; a reset time that has already passed by the page's clock (an answer that came after the reset, or a clock ahead of the server's) is read again after 2 seconds, then at longer gaps up to 15, until the server names a later day; a read made for a count with no run left that fails keeps that count and is tried again at the same gaps. A read of `/admin-config` that failed is tried again after 2 seconds, then at longer gaps up to 15. After a press the server refused at the day's limit (its 429 names the day's `resetAt`, as `GET /rate-limit` does), a count that could not be read is asked for again at the same gaps, and any answer for a later day with a run left brings Start back |
| The launch | `effectiveLaunch.ts` | Who pays for the run and the turns, people and departments it takes |
| The scenario line | `ScenarioLine.tsx` | The scenario dropdown, three sentences written for the run's size, the numbered steps, and the figures: on the host's keys the scenario's own people, departments and turns, as its home page row and brief state them, with one line under them where the hosted demo runs fewer ("The demo runs 30 of 100 colonists and 3 of 5 departments for 6 turns.") and "The demo runs this scenario in full." where it does not; on the visitor's key or a self-hosted server the figures the run will use, with "Runs on your own key, at these figures." or "Runs on this server’s keys, at these figures." under them. The line keeps its room while the server's answers load, so nothing below it moves |
| The scenario dropdown | `ScenarioPicker.tsx` | The scenario's name as the page's one `h1` inside one control: the phone's own select under 600 px, and from 600 px a key that opens a list under the control, as wide as it and scrolling only up and down. It lists `GET /scenarios`, the bundled scenarios first and then the visitor's own under Yours, each with its name and the `summary` line the server sends. A choice loads the scenario through `POST /scenario/switch` and a reload, and runs none: the brief then shows the chosen scenario's text, and a typed draft is kept for the brief section's Undo (`simulation:replaced` in `builder-draft.ts`). If storage refuses the Undo copy, the saved draft stays active after the reload. Under the control stands the prompt: the compiled brief (`seedText`) when the server sends it, otherwise the scenario file's `labels.tagline`, else its `labels.summary`, three lines under 1,100 px and two from 1,100 px. A clamped prompt is itself the key that opens its full text in a dialog, with Read the whole scenario on the line under its lines |
| Make or choose a scenario | `BriefCompiler.tsx`, `compile-poll.ts`, `builder-draft.ts` | The section names the loaded scenario, and while the visitor has no draft its brief field shows that scenario's own text (the dropdown's prompt), which is no draft: Start runs the scenario. An edit makes the text the visitor's draft. Write your own opens Write, brings the field into view, focuses it and marks it for a second, selecting the scenario's text so typing replaces it. Ready names the loaded scenario with a key that opens the dropdown. The examples are a wrapping list of keys, and the one the brief was filled from stays marked. Write, Link and PDF fill the same brief. Industry or domain is sent to the compile as `domainHint`, a hint beside the brief for the scenario's draft. Compile opens a job, Read it previews the result and Load it selects the scenario for Start |
| The colony at turn 0 | `SharedColonyPanel.tsx`, `startingColony.ts` | The living grid at rest, its cells the scenario's key people |
| The run's size | `RunSize.tsx`, `runSize.helpers.ts`, `useRunSetup.ts` | A pair on the host's keys; 2 to 300 leaders on the visitor's own key or a self-hosted server, kept in `?size=` |
| The leaders | `LeaderPair.tsx`, `ScoreRows.tsx` | Each leader's place, name, title, six HEXACO scores and written orders |
| The full prompt | `FullPromptDialog.tsx`, `useLeaderPrompt.ts` | Reads one written leader's inputs on open, with a fresh read on retry and focus restored on close |
| The notes | `FirstScreenNotes.tsx` | The leaders are fictional, and they are AI and can be wrong. The age terms sit on the Terms page (`/terms`), not on the app's screens |
| Start | `StartBand.tsx`, `launchFailure.ts` | The one key that starts a run, the run line, the notice, the day's limit and each failure. On the host's keys the notice is the day's count of free runs with its reset time and one line for what comes after, beside Start: the bar held at the view's foot carries it, and the notice in the page keeps its room unseen until the bar rests there, so the count shows once, while from the tablet width the resting bar keeps the room those lines took, unseen, so the bar is one height held or resting and nothing after it moves; on the visitor's key or a self-hosted server it says whose keys the run uses. From its press until the run opens or fails, the size is held, the scenario dropdown does not open and the brief compiler sends nothing, so the run posted is the scenario on screen and one press starts one run. Only the run's own refusal (`POST /setup`) is the day's limit: a refusal by the route that writes the leaders, which has a limit of its own on the hosted demo, reads as a run that did not start. While the server's settings are unread and no key is saved, Start waits |
| How it works | `HowItWorksCard.tsx` | The card the header's How it works opens on every tab, from its key or, on a narrow row, from More's menu |

**One type scale.** The Run page sets its words in five roles from the theme's tokens ([`tokens.css`](../src/dashboard/src/theme/tokens.css)): the page title at `--font-display`, a section heading at `--font-2xl`, a sub-heading and body text at `--font-read-body` (the sub-heading in the 600 weight; the numbered steps are body text), and every other word and figure at `--font-read`. The first screen's end-to-end spec reads the computed sizes of the headings at each level, the body text (the numbered steps among it) and the figures.

**One launch for the words and the request.** `effectiveLaunch` works out the run Start launches from the server's answers and what the visitor saved in Settings. `payer` is `own` when the visitor saved a provider key, `host` on the hosted demo with none, and `server` on a self-hosted server with none. A run on the host's keys is a pair at the host's caps (`demoCaps` from `GET /admin-config`); any other run takes the scenario's own figures. Either takes the ones the visitor set in their place: Change at the figures' end opens the turns, the time a turn covers, the start, the people and the seed ([`RunFiguresForm.tsx`](../src/dashboard/src/components/quickstart/first-screen/RunFiguresForm.tsx)), and what differs from the scenario's is kept for that scenario in the browser's local storage (`paracosm:runFigures`, [`runFigures.ts`](../src/dashboard/src/components/quickstart/first-screen/runFigures.ts)), or in the page's memory where the browser stores nothing. A free run holds turns and people at the demo's caps and takes less. The body posts all five. The leaders are the scenario's, each in the visitor's version where they edited one, kept for the scenario by its place in the run (`paracosm:runLeaders`, [`runLeaders.ts`](../src/dashboard/src/components/quickstart/first-screen/runLeaders.ts)). Where the scenario writes too few for the run, Paracosm writes them on Start, or the visitor does, up to eight, the places the scenario leaves empty starting from one of seven profiles. Names differ within a run, since its events are kept by leader's name. Once the server has taken the run, the body is kept without its keys (`rememberLaunch`), which is what Run again starts with the seed raised by one. Start's second line, the run line, the notice and the `POST /setup` body all read the same result, so the screen never says one run and starts another. The scenario line's figures read it too on the visitor's key or a self-hosted server; on the host's keys they state the scenario's own figures (`scenarioFigures`), as its home page row and brief do, and the line under them (`demoCapLine`) states the run's, worked out by the same functions, wherever the demo runs fewer. The people are counted as the server counts them (`normalizeSimulationConfig`): the scenario's figure, raised to its count of departments. The estimate for 3 or more leaders names the provider Settings holds and the model each role runs on there, only when the saved key runs on that provider, since one saved key decides the provider the server uses. Storage that throws, or holds a value that does not parse, reads as nothing saved.

**What is chosen in Settings.** The provider, the cost profile, a role's model changed by hand and web search are saved as they are chosen (`paracosm:modelChoice` in the browser's local storage, or the page's own memory where the browser stores nothing), each provider with its own changed roles. `chosenRunFields` turns them into fields of the `POST /setup` body for Start and Run again: the profile, `models` with only the roles changed by hand, and `liveSearch`, on only where the run can search. With no role changed there is no `models`, so the profile sets all five. A run on the host's keys is sent none of it. The table in Settings is `resolveEconomicsProfile` over `DEFAULT_MODELS` (`src/runtime/economics/default-models.ts`), what the server resolves for the same body, with the prices of `MODEL_PRICING`. What was never chosen is read from the last launch, but for the Economy profile, which earlier releases saved with every free launch. With no key saved, Start and Run again wait until `GET /admin-config` has said which keys the server holds. On a saved key they go out before it has, with web search as it was chosen.

**The Settings screen.** [`SettingsPanel.tsx`](../src/dashboard/src/components/settings/SettingsPanel.tsx) draws the API keys with Stored data under them at the left, Models and cost with Web search under it at the right (one column on a phone and a tablet, Stored data last). It starts no run: its last line links to Run, where the scenario, its leaders, the turns and the seed are set, and to Studio, where scenario files are edited. The tab row's end says what the next run goes out on. That status, the row marked "In use", the sentence under API keys and the words after a key is taken away all read one function, `runsOn` ([`runsOn.ts`](../src/dashboard/src/components/settings/runsOn.ts)), which follows `runProvider`, the rule a launch is made by: a key of the tab's own, the demo's key, a key of the server's, a model on a computer, or nobody. A second key leaves the runs on the first one's provider until Use for runs is pressed. A key is saved on Save, on Enter and when its field is left, and never while it is typed.

**What this browser keeps.** [`StoredData.tsx`](../src/dashboard/src/components/settings/StoredData.tsx) draws a row for each thing the browser holds. The runs it keeps are counted and sized from the storage itself (`storedRuns` in [`useLocalHistory.helpers.ts`](../src/dashboard/src/hooks/useLocalHistory.helpers.ts)), so a run a full storage refused is not among them; the row says the browser is out of room until a write succeeds. Clear on the run on screen empties the page's view and answers the request that lets go of the run on the server (`emptyPage` in [`useSSE.ts`](../src/dashboard/src/hooks/useSSE.ts)), which the row sends once, and again on Try again or once the browser is online. The admin token's row, and Delete server data once a token is saved, show on a server that takes admin writes. Each question is asked in its row, with the focus on the answer that keeps.

**A key its provider refused.** A run ends on `provider_error` with `kind: "auth"`, and the leaders' request, a compile and a chat answer `key_refused` with the provider's name and none of its words. The page then keeps a fingerprint of the refused key beside its provider in this tab ([`refusedKeys.ts`](../src/dashboard/src/components/settings/refusedKeys.ts)), so the key's row in Settings says it was refused, on this page and after a reload, until the tab holds another.

**What a run cost, the verdict's call included.** Each leader's events carry that leader's spend by stage (`_cost`). The verdict is one more call and no leader's, so its own frame (`verdict` for a pair, `cohort_verdict` for a ranking) carries `_cost` with one stage, `verdict`, priced at the model that wrote it. A frame whose provider reported no usage has none. `useGameState` adds it to the leaders' as `cost.breakdown.verdict`, which Reports' breakdown and Settings' Models and cost both read. On the server it joins the run in `LiveRun.artifactCosts`, in the saved run's cost, and on one record of the launch in the run history (`verdictCostUSD`, column `verdict_cost_usd`), so the Library's rows and totals, a bundle's aggregate and `GET /api/v1/runs` count it once. A run judged before frames said so reads "not counted" in Settings, and its totals are its leaders' alone. Settings shows amounts where Reports does: for a run on the visitor's own key, and on a server of one's own.

**The written leader's full prompt.** [`GET /leader-prompt`](HTTP_API.md#get-leader-prompt) resolves the visitor's scenario and projects the written leader as a launch would. It uses the same normalization, deterministic order fill and host-paid order cap. A visitor-key or self-hosted preview uses the full configured orders. [`commander-prompt.ts`](../src/runtime/orchestrator/commander-prompt.ts) supplies the shared agent options, including the general-audience guidance before the orders and the mapped personality. AgentOS assembles the system prompt from those options. The shared bootstrap builder supplies the opening message. The preview returns both inputs verbatim.

The third region shows a sample turn. Its state line reads an untouched turn-zero kernel built with the same constructor as a fresh run. Example choices, an event placeholder and a report placeholder show where the inputs for a turn go. The shared decision rule returns the starting HEXACO bar as an integer out of 100. Leaders on another trait model use the runner's mapping for the initial inputs and omit the HEXACO chart and bar. All three regions show commander inputs. The read does not run an agent or spend a run.

The browser checks the rendered parts, focus, recovery and consent, and measures their layout and readability. CI compares the first two inputs against the original Mars wire fixture and reproduces the [review pictures](design/sim-first-screen/full-prompt/dialog-1440-dark.png).

**The colony before the run.** `SharedColonyPanel` draws `LivingSwarmGrid` once, at rest, above the leaders, since every leader starts from the same people. Its cells are the scenario's key people: `GET /scenario` sends the presets whole, every run starts with those people (`scenarioKeyPersonnel` in `src/cli/sim-config.ts`), and the kernel gives each of them the same starting values (`generateInitialPopulation` in `src/engine/core/agent-generator.ts`), so each cell carries the run's own data at turn 0 (`startingColony.ts`). The rest of the population is generated when the run starts, and the panel's words say the colony holds the run's population with these people among them. The panel's header names those key people and states no count of departments: the scenario line's figures state the departments the run uses (`effectiveDepartments`), and that is the one count of departments on the screen. Drawing every person at turn 0 needs the server to send the starting roster; [#323](https://github.com/framerslab/paracosm/issues/323) tracks it.

**Watch.** An accepted pair records one starting roster and its readings in
the opening stream frame. Both panels in [WatchGridPanels](../src/dashboard/src/components/sim/WatchGridPanels.tsx)
use that roster until they have a snapshot from their own timeline at or
before the selected turn. An older replay without the opening roster shows
each colony's first recorded snapshot and identifies its turn. Both panels
use Visualization's living grid. Phones switch between the leaders and
reduced motion draws each turn as a still frame.

A turn on screen is one stage that takes the height under the run bar and
ends above the fold: each colony's crisis, its field, four figures with their
change and its decision, and the trace beside them. The turn's crises,
decisions and every figure stand in full under it. References and the forged
toolbox open from the trace's head, and Run again from the header's run
actions menu.

**What a tile is.** A field's tiles are Game of Life cells, and each grew from
one person ([golAges.ts](../src/dashboard/src/components/viz/grid/golAges.ts)).
Each living person plants the pattern of their mood at their own place, where
their department stands, a few people at each of a turn's 12 generations, and
the field steps by Conway's B3/S23 between them. A birth takes the turn it
happens in and the person of its nearest living neighbour, so a tile can be
named. A tile born in the turn on screen draws at full strength, and the tiles
earlier turns left draw dimmer, in three steps, until they are more than three
turns old. The field is a pure function of the run's rosters and the
generation, so a saved run, a live one, a jump and a reload draw the same
tiles. The field says how the people feel and where they stand; it feeds
nothing back into the run.

**Where people stand.** Each person has one tile of their own among their
department's people, for the whole run and in both colonies
([crowd.ts](../src/dashboard/src/components/viz/grid/crowd.ts)), so a turn
moves only those who changed department. Where people outnumber the tiles,
each tile is shared out in parts. A field names at most three people at a
turn: the first of the five people of note (the featured people of the first
roster that features anyone) who are alive on it then (`peopleOfNote` and
`namedAt` in crowd.ts, the rule the home page names its people by, so a turn
names the same people on both pages). Only they have a double ring, and the
tiles their names need are kept clear. A person alive in one colony alone has
a rust ring there, and a cross stands where they died in the other. Under each
decision a sentence says what came of it, as the home page says it
(`outcomeWords` in shared/outcomeWords.ts): "Risky choice, it worked." and so
on.

**The trace.** [trace.ts](../src/dashboard/src/components/sim/trace.ts) reads
every cited source (`specialist_done`), every forge with its judge's verdict
(`forge_attempt`) and every decision (`decision_made`) as lines in the order
the run recorded them. While a saved run plays, a turn's lines come one by one
through its hold (`useArrivals` in `turnClock.ts`); a pause shows them all. A
source or a tool marks its department's people on the field as it comes, and a
line and its mark light each other. Hover or focus opens a compact card on a
person, a tile, a tool or a source; a press pins the whole card at the trace's
head, and the address keeps it (`watchPin`).

From three leaders up, every colony is a small field in one neutral colour
([CohortFields](../src/dashboard/src/components/sim/CohortFields.tsx)) that
shows a figure the grid sorts by, and only the fields in view are drawn. The
chosen leader has the stage and the trace, and a second one can stand beside
it. Such a run plays turn by turn on a playhead the address does not keep.

[PairFigures](../src/dashboard/src/components/sim/PairFigures.tsx) reads the
scenario's recorded header metric definitions and plots each leader's own
series up to the selected turn. Missing readings break a line and a recorded
zero stays a reading. Phones show both histories beside each figure. Wider
screens show both series for the selected figure in one chart.

**The result.** A run ends on its result, and its report opens on the same one
([RunResultView](../src/dashboard/src/components/result/RunResultView.tsx)):
who won and by how much, why in up to three short sentences, the figure it
turned on drawn over the turns, the judge's scores and the two colonies. A turn
with no reading breaks the lines there too, and the space between them.
[runResult.ts](../src/dashboard/src/components/result/runResult.ts) reads
every figure of the two leaders from the run's events, who led on it and since
when, and what each plan did.
[resultWords.ts](../src/dashboard/src/components/result/resultWords.ts)
makes the sentences from them by rule, so no model is asked, and a sentence
says that a plan cost or added something only where the run recorded that as
the plan's outcome. The headline is told on the figure the winner ended
furthest ahead on. The judge's own words open under the reason, with the
leaders' names where it wrote "A" and "B" (`namedVerdict` in
[leaderNames.ts](../src/dashboard/src/components/shared/leaderNames.ts)).

The report ([ReportView](../src/dashboard/src/components/reports/ReportView.tsx))
plays the run on a playhead of its own: the lines, the fields and the words go
turn by turn, and Watch stays where it was. Under the result, a table says who
led on each figure at each turn
([LeadMatrix](../src/dashboard/src/components/result/LeadMatrix.tsx)), one turn
stands in full
([TurnStage](../src/dashboard/src/components/result/TurnStage.tsx), `#turn-3`
in the address), and the people who lived under one leader and died under the
other are listed. A run of three leaders or more opens on what a typical one
ended with, the judge's ranking and where every leader stands on each figure
([cohort.ts](../src/dashboard/src/components/result/cohort.ts)); the rest of its
report follows two of them. The downloads are written from the same words
([reportPassages.ts](../src/dashboard/src/exports/reportPassages.ts)), with
every turn whole.

On Watch, [PairVerdict](../src/dashboard/src/components/sim/PairVerdict.tsx)
holds the result and the run's trace, and the play bar still selects any turn
that has arrived. Its keys stand in one row at every width
([VerdictKeys](../src/dashboard/src/components/sim/VerdictKeys.tsx)), and a
ranking of three leaders or more has the two that go on from a run. Change one
thing and run it again opens Run with the focus on the leaders, at the run's
size: the page's own Run tab by a window event (`RUN_LEADERS_REQUEST` in
`tab-routing.ts`), or, for a run of another scenario than the page's,
`/sim/scenario/<id>?focus=leaders` once `GET /scenario?id=` says this visitor
can run it; a 404 is said under the keys instead. It launches nothing. Leaders
Paracosm wrote are in the run alone, so Watch leaves the run's in the tab's
session storage ([askedLeaders](../src/dashboard/src/components/quickstart/first-screen/askedLeaders.ts))
and Run takes them once, only where it would otherwise have new ones written.
They are kept for a run of that size alone (`asked` in
[runLeaders](../src/dashboard/src/components/quickstart/first-screen/runLeaders.ts)),
beside the leaders the visitor wrote, so neither those nor the scenario's own
pair give way to them. Share this run copies
the saved run's address on Watch (`buildReplayShareUrl` with `sim`); it is
there for the saved run the address replays and for a live run the server has
saved, and not for a copy loaded from a file or from this browser's history.

**The pick.** Before a pair, the Start band asks who will win
([WinnerPick](../src/dashboard/src/components/quickstart/first-screen/WinnerPick.tsx)).
[runPick](../src/dashboard/src/components/quickstart/first-screen/runPick.ts)
keeps the answer in the tab's session storage by the leader's place, under the
scenario it was made for. When the server takes the launch the pick moves to
that run's key, so the verdict of that run alone reads it
([pick-line](../src/dashboard/src/components/sim/pick-line.ts)), after a
reload too. No request, address or saved file carries it. Two events are
measured under the visitor's yes to measurement, with fixed values and no name:
`qs_pick` (`left`, `right`, `cleared`) and `watch_pick_shown` (whether the
judge chose the leader picked). Neither is counted or named to a recording.

The play bar's Focus key, the F key or `watchFocus=1` in the address open
Watch's focus view ([watchFocus](../src/dashboard/src/components/sim/watchFocus.ts)):
the fields fill the screen and the play bar stands alone at their foot, with
Exit focus beside the speed. The header, the saved-run line, the verdict line,
the trace, the figures, the foot and the run's status line stand aside, still
mounted (`data-watch-focus` on the document element, read by `App.module.scss`
and `SimView.module.scss`). A press asks the browser for its full screen where
it has one; an iPhone gives a page none, and the address opens the view without
a press, so both fill the window. Leaving the browser's full screen leaves the
view. The bar fades after 3 s with no pointer move, touch or key and comes back
at one; a tap that brings it back presses none of its keys. It stays while it
holds focus and under reduced motion. Exit focus,
Escape (once no card or menu is open) and F leave it at the same turn and
speed, with the page scrolled where it was. The dashboard counts `watch_focus_opened` (by the key, the shortcut or
the address) and `watch_focus_closed` (by the key, the shortcut, Escape or the
browser's full screen).

The Talk key before it, and the one in Visualization's row, open the Chat panel
beside the run ([useTalkBeside](../src/dashboard/src/components/chat/useTalkBeside.ts),
[Character Chat](#character-chat)). `main` carries `data-chat-beside` while it
stands there: from 1,100 px `App.module.scss` leaves it 400 px at the side and
ends the run's rows a gutter before it (`--page-inset-far`), and the trace gives
its column up, so each field keeps its width. From 600 px the panel stands over
the run's right side, and on a phone it covers the run, which is inert under it.
A card on screen as the conversation opens is put away, still pinned, and is
back as it closes; one pinned meanwhile stands over the fields' end. The focus
view and the conversation close each other.

**Start and scenario details.** Start launches the selected scenario. A scenario the list holds keeps Read the whole scenario at any length, and its reader has a Details key on one row with Edit this scenario and, for a built-in, The file on GitHub (`OneRowScroller`, so the row scrolls sideways on a phone). Details opens the scenario's details (`ScenarioDetailDrawer` with `showRun={false}`): its source (a built-in's file as a link, a compiled scenario's date and brief), its leaders, departments and recent runs, and View as code (`ViewAsCodePanel`), the launch recipe `view-as-code.ts` writes for a run of Run's size with the leaders the scenario writes. The curl recipe sets `PARACOSM_URL` to the page's own origin and posts `POST /scenario/switch`, then `POST /setup` (after `POST /api/quickstart/generate-actors` where the run is larger than the leaders the scenario writes). Its first comment says whose session runs the scenario: any session for a built-in, a scenario on the server's disk and a compiled scenario the list gives this visitor no brief of, since the server lists a compile it keeps for one visitor to that visitor alone, with its brief; the session that compiled or stored it for the rest. A TypeScript tab shows only where code outside the server can hold the scenario's world (`recipeLanguages`): a built-in the package exports (`marsScenario`, `lunarScenario`) and a brief compiled just now, whose package Read it holds. A scenario on the server's disk, one compiled earlier and one a visitor stored run on the server alone, so they have the curl tab only. A compiled scenario can be renamed or deleted in its details with the admin token, and a rename shows on Run at once. A scenario with no brief and no premise shows, in the prompt's place, a key that says its file states no premise and opens its details. The header's How it works key opens `HowItWorksCard` on any tab.

**The two tabs, checked in CI.** [`tests-e2e/specs/builder-tabs.spec.ts`](../tests-e2e/specs/builder-tabs.spec.ts) drives the row and both panels on the first screen's server and on the twin's server as the hosted demo runs it (port 3482). It drives the twin's Start in each state it can be in at 390 and 1,440 px in both looks, whose pictures the Digital Twin pictures workflow keeps beside the card's and the result's. It sweeps every row of keys from 320 px, reads every word, placeholder, inactive key and edge of the row and the Digital twin tab at six widths in both looks, and checks the faces and weights. On the pull request that built them, the job also builds its base and head, serves each from the twin's server (ports 3483 and 3484) and draws four views at four layouts in both looks, before and after, into the run's `sim-first-screen-pictures` artifact; its last step holds them to the copies under `docs/design/sim-first-screen/builder-p14a/` once that folder holds a picture.

**Checked in CI.** [`tests-e2e/specs/sim-first-screen.spec.ts`](../tests-e2e/specs/sim-first-screen.spec.ts) drives the screen in Chromium against the hosted demo's server with a stub pair runner (`tests-e2e/support/first-screen-server.ts`, port 3470) and a server of stored runs of 3, 24 and 300 leaders (`tests-e2e/support/cohort-replay-server.ts`, port 3471). It reads every word and glyph against its contrast and size (`tests-e2e/support/first-screen-measure.ts`, over `readability.ts`), checks that every row stays one row, runs the automated WCAG 2.2 A and AA check, sweeps each state at 320, 390, 600, 768, 1,100 and 1,440 px in both looks and at 200 per cent text, and saves a picture of each state it reads.

## API

### Universal Schema (`paracosm/schema`)

Every `WorldModel.simulate()` call returns a `RunArtifact`: one Zod-validated shape covering all simulation modes. The subpath `paracosm/schema` exports the schemas + inferred TypeScript types:

```typescript
import { RunArtifactSchema, StreamEventSchema, type RunArtifact } from 'paracosm/schema';
```

**Thirteen content primitives:**

| Primitive | Role |
|---|---|
| `RunMetadata` | runId, scenario, mode, seed, timestamps |
| `WorldSnapshot` | 5-bag state (metrics / capacities / statuses / politics / environment) |
| `SwarmAgent` | public, serializable view of one agent: id, name, dept, role, alive, mood, family edges, recent memory |
| `SwarmSnapshot` | full population at a point in time: agents[], population, morale, births, deaths |
| `Score` | bounded numeric score with explicit min/max/label |
| `HighlightMetric` | featured metric card (label + formatted value + direction) |
| `Timepoint` | labeled snapshot: narrative + score + highlight metrics + world snapshot |
| `TrajectoryPoint` | lightweight metric sample (sparkline-ready) |
| `Trajectory` | time-unit-labeled series (`points[]` + `timepoints[]`) |
| `SpecialistNote` | thin domain analysis (summary + trajectory + confidence) + optional thick detail |
| `RiskFlag` | callout with severity (low / medium / high) |
| `Decision` | chosen action (commander decision, intervention, policy) |
| `Citation` | DOI-linked evidence |

**Plus operational:** `Cost` (USD + token breakdown) and `ProviderError` (classified terminal error).

**Mode discriminator on `metadata.mode`:**

- `turn-loop`: paracosm civ-sims. Populates `trajectory.timepoints[]`, `decisions[]`, per-turn specialist notes.
- `batch-trajectory`: digital-twin simulations. Populates `trajectory.timepoints[]` as a forecast + specialist notes + risk flags.
- `batch-point`: one-shot forecast. Overview + risk flags, no trajectory.

**`StreamEvent`** is a 17-variant discriminated union over every SSE event type the runtime emits (`turn_start`, `event_start`, `specialist_start`, `specialist_done`, `forge_attempt`, `decision_pending`, `decision_made`, `outcome`, `personality_drift`, `agent_reactions`, `bulletin`, `turn_done`, `promotion`, `systems_snapshot`, `provider_error`, `validation_fallback`, `sim_aborted`).

**Scenario-specific extensions.** Every primitive carries an optional `scenarioExtensions?: Record<string, unknown>` escape hatch. Mars radiation fields, digital-twin genome markers, game inventory state: all live here without polluting the universal shape.

**JSON Schema export.** `npm run export:json-schema` regenerates `schema/run-artifact.schema.json` + `schema/stream-event.schema.json` and writes the conversation twin's record, plan and conversation record schemas beside them so non-TypeScript consumers (Python `datamodel-codegen`, Go, Rust, etc.) can generate equivalent types.

### HTTP Endpoints

Two surfaces:

**Demo runtime** (the dashboard server: one run per visitor, ephemeral state)

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/scenario` | The caller's scenario: the one `?id=` names (404 when the catalog has no such id), else the visitor's pick (the `paracosm_scenario` cookie), else the server's default, Mars Genesis. Labels, setup, departments, presets (with `leaders`) and `ui`. Each `ui.headerMetrics` entry carries its world field's `max` and numeric `initial` where the field declares them, so a percent metric held on 0 to 1 reads the same as one held on 0 to 100, and `better` (`higher` or `lower`) where the scenario's own `metrics` say which way is better, which the run's result reads to say who leads. A pick still compiling after a restart answers 503 with `Retry-After: 5`. The dashboard's Run controls stay disabled until this answers 200 |
| `GET` | `/scenarios` | The scenario catalog, with `active` the visitor's pick or the default |
| `POST` | `/scenario/switch` | `{ "id": "<scenario id>" }`: checks the id against the catalog (400 for an unknown id or a stored draft that is not runnable) and answers `{ active, name }` with the `paracosm_scenario` cookie, which holds that id for 30 days. Changes nothing for other visitors |
| `POST` | `/setup` | Start a new simulation with leaders, turns, seed, departments. On the hosted demo, a request from a page on another site that brings no key of its own answers 403 `cross_site_refused` before anything is counted. The run is the caller's: it replaces the caller's own run (one in flight is stopped first), and the run whose [token](HTTP_API.md#the-run-token) the request brings, answers `runKey` (its `active_scenario` event's), `runToken` (the run's token, for the tab that started it) and `visitorId`, and answers 503 with `Retry-After: 180` and `{ error, runsInFlight, maxRuns }` while the server has its most runs in flight (`PARACOSM_MAX_RUNS`, 3), before the day's run is counted. Runs on the caller's own key (a `/setup` run, or a Digital Twin run that brings one), which the day's run limit does not count, take at most `PARACOSM_MAX_RUNS` minus one slots (at least one) from one client address; a run past that answers the same 503, its `runsInFlight` and `maxRuns` that address's. The run's scenario is the body's `scenarioId` (or `quickstart.scenarioId`, or a fork's parent's), else the visitor's pick, else the default; a named id the catalog lacks answers 400, and one still compiling after a restart 503, before the daily run limit counts the request. A run in a scenario that is not the visitor's pick answers with the `paracosm_scenario` cookie for that scenario, so the `/sim` page the dashboard opens next shows the run. A setup value the body omits (start time, time per turn, population, seed, turns, key personnel) comes from the run's scenario, an omitted population being at least one person per department; a fork's omitted start time and time per turn come from its parent's snapshots, a fork with no turn left answers 400; a parent snapshot at a turn that is not whole or is above 10,000 gives no timeline. Whoever pays for the run, with or without a key of the caller's own, its turns are a whole number from 1 to 100 (`MAX_SIMULATION_TURNS`, a fork's turn plus its scenario's turns included) and a population the body names a whole number from 1 to 2,000 (`MAX_SIMULATION_POPULATION`), and the people the run starts with number at most 2,000 whatever sets them: the scenario's default population and department count, and the key personnel the body lists or the scenario's preset declares; outside them the request answers 400 and starts no run |
| `GET` | `/events` | SSE stream of the caller's run (`systems_snapshot` carries the swarm), the runs they start next included; `?run=<key>` follows one run instead (404 for a key the server does not hold). A stream that brings the token of the run its tab started ([the run token](HTTP_API.md#the-run-token)) follows that run while the server holds it. The `connected` frame names the stream's `runKey` and `visitorId`. One client address holds at most `PARACOSM_MAX_STREAMS_PER_ADDRESS` (32) open streams, this one and session replays together, and the server `PARACOSM_MAX_STREAMS` (2000); a stream past either answers 429 |
| `POST` | `/clear` | Drop the caller's own run, stopping it when in flight, and its chat agents; the run's other viewers get `run_cleared`. An optional `{ "runKey" }` names the run the page held: another key of the caller's answers `{ cleared: false, reason: 'not_current' }`, another visitor's 403 unless the request brings that run's token |
| `POST` | `/chat` | Ask one person of a run, named by `agentId` (their id, never a part of their name), as they lived under the body's `leader` (else the first leader under whom they reacted, else the first whose roster lists them). The run is the caller's own, or the one `run` names: `example`, the record the build ships, or a saved run's id. On a named run the conversation is keyed by the visitor and the body's `conversation` id, and an agent built anew is told the body's `history`. Each answer carries the hour's `limit`, `remaining` and `resetAt`. With `stream: true` the answer is sent as it is written, as server-sent events on the same response (`src/server/chat-stream.ts`); see [`HTTP_API.md`](HTTP_API.md#post-chat) |
| `POST` | `/chat/forget` | Close the agents that hold one conversation of the visitor's, by the id their requests to `/chat` carried: Clear on the Chat tab. Another visitor's conversation under the same id stays; see [`HTTP_API.md`](HTTP_API.md#post-chatforget) |
| `GET` | `/results` | Full simulation results including verdict, of the caller's run or the one `?run=<key>` names, with `runKey`, `scenarioId` and `inFlight` |
| `GET` | `/rate-limit` | The day's run allowance and, as `chat`, the hour's chat messages, read without spending one |
| `POST` | `/compile` | Compile a custom scenario draft with optional `seedText` / `seedUrl` grounding, into the shared catalog under the draft's id. A compile never replaces a scenario: an id the catalog holds, one still re-compiling after a restart, or one another visitor stored in memory answers 409 before the stream starts ([HTTP API](HTTP_API.md#post-compile)). The catalog holds at most 50 compiled scenarios: past that the oldest leaves (on the hosted demo the oldest of the address that holds the most), never one a run the server holds is in, and its id answers 409 for 31 days or until a restart. A scenario over 256 KiB of JSON answers 413. |
| `GET` | `/retry-stats` | Cross-run reliability rollup (schemas + forges + caches + providerErrors) over the last N completed runs. Query param: `?limit=N` |

The scenario pick is a first-party cookie, `paracosm_scenario` (`Path=/; Max-Age=2592000; SameSite=Lax; HttpOnly`, plus `Secure` on the hosted demo), that holds only the scenario's id. `/scenario/switch` sets it, and so does a `/setup` run in a scenario other than the pick; two tabs of one browser share it. A pick whose scenario left the catalog reads as no pick, the default. A browser sends it on same-origin requests alone, so a cross-origin caller under the server's `Access-Control-Allow-Origin: *` names its scenario in the `/setup` body or with `?id=`. On the hosted demo such a caller's page sends its own provider key to `/setup`, `/compile` and `/chat` (and on `/compile` no seed the host's keys would read) or is answered 403 `cross_site_refused`, as are its posts to `/simulate`, the Quickstart routes and `/scenario/switch`; an origin `PARACOSM_ALLOWED_ORIGINS` lists counts as the server's own. `GET /scenario`, `GET /scenarios` and `GET /scenarios/:id` answer `Cache-Control: no-store` and `Vary: Cookie`.

Each visitor's run is their own. The dashboard's HTML (`GET /sim`, answered `Cache-Control: no-store`) gives a browser the `paracosm_visitor` cookie once: a random id, kept 30 days, that identifies the browser to this server and nothing else. A run's event buffer, its stream, its disconnect watchdog and its flags belong to its visitor, so a reload and a second tab of the browser find the run, and no other visitor's page shows it, stops it or clears it. A visitor has one run at a time, and their next run replaces it. The server has at most `PARACOSM_MAX_RUNS` runs in flight at once, every visitor's together (3 by default); a visitor above that is answered 503, with words their launch shows: "The server is running 3 simulations right now, the most it runs at once. Try again in a few minutes." A run holds its place until its runner settles, a run its visitor replaced or cleared included, since its last model call is still out; the visitor's next run alone is let in beside one run: the run it replaces, or the run their Clear stopped right before it. A Digital Twin run counts the same way: its engine takes the run's stop signal on every provider, so a twin its visitor stopped or replaced makes no model call after the one that is out, and holds its place until its engine returns. A caller that sends no cookie (the CLI's own run, curl, a script) is the anonymous visitor, one visitor for every such caller, with the server's single-run behaviour; a visitor with no run of their own watches the anonymous visitor's run, so the browser that opens the CLI's dashboard sees the CLI's run, until they start one. A stream that has followed a run of its visitor's own keeps to that visitor's runs: when their run goes, it shows nothing of the anonymous run until it reconnects. The hosted demo shares no anonymous run: there the anonymous visitor holds no run, and a caller that sends no cookie gets a visitor id of its own for each run it opens, in the `/setup` answer's `visitorId` and as its `paracosm_visitor` cookie, so two such callers neither read nor stop each other's runs; a script that keeps no cookies follows its run with `?run=<runKey>`. A finished run that is saved to the session ring is saved for its visitor: on the hosted demo `GET /sessions` lists a visitor's own saved runs and the sessions an admin saved (`POST /admin/sessions/save`), which every visitor sees and the ring never evicts; a run that ended aborted or on a provider error is not saved. Each visitor keeps their 10 newest saved runs, and the server keeps at most 50 saved runs in all; admin-saved sessions are not counted and never evicted. An admin save of a run whose buffer the trim shortened after its save was decided pins the run's saved session, which holds every frame, and is answered 409 when the store no longer holds that session. A Wipe All that deletes the saved sessions waits for a save already committing, so it deletes that session too; a save whose recording was still being read when the wipe began is not made, and a save that starts during the wipe waits for it and is not made for a run the wipe let go of. A wipe that keeps the saved sessions changes no save. Past 50, a save evicts the oldest saved run in the store, another visitor's included. When a visitor holds more than 3 (`OWNER_SHARE`), the one holding the most gives up their oldest instead, so the runs a visitor makes in a day do not push out one another while older ones stand. Oldest means first saved: the store keeps the order runs were saved in with each run, so a clock moved back changes no eviction and no listing order. A digital twin and its run with no change both count as saved when the newer of the two was, and the run with no change goes first, so saving it never evicts the run it is set beside. A save and its evictions commit together, and opening the store brings it back within these bounds. A finished run is saved from every frame it broadcast, however far its live buffer was trimmed, once each of its actors has reported every turn the run ran (a fork's are the turns after the one it forked at), each of two actors who share a name counted on its own. Until its save is decided, each frame a run's live buffer trims is appended once to the run's recording file, `${APP_DIR}/.live-runs/recordings/<run key>.jsonl`, so between saves the server holds no more of a run's frames in memory than its buffer, which grows a tenth past `PARACOSM_EVENT_BUFFER_MAX` frames before each trim, and the run's own file in `.live-runs/` holds the buffer alone. The save reads the recording file back once, and holds the whole recording in memory while it runs; the file is removed once the save is decided or the run is let go of, and at a restart unless the run is a finished one still to be saved. A run whose recording file could not be written or read back whole is not saved. A run's end is written to disk as it ends, and is kept when the trim takes its `complete` frame, so a run that finished before a restart and whose save had not committed is saved once after it, its Library records linked to it, with no title from a model, since a run's keys are not kept across a restart. A run read back after a restart keeps the actor-turn count it kept while it ran. A run's page is told its save is done once the session commits, before its Library link answers. A saved run's Library link is written with the run as still to do when its save commits, and cleared once the link is written; a link that fails is tried again after 1, 5 and 30 seconds, and a link a stop cut short or that failed is tried at the next start while the run is held. A saved run's cost is the sum of its actors' final artifact costs; a run whose runner hands back none takes the cost a legacy `complete` frame carries, else the sum of each actor's last cumulative cost in its frames. The brief a Quickstart compile came from is shown on the hosted demo to the visitor whose compile installed it alone; a brief loaded from disk at a restart is shown to no one. A saved run's replay, `GET /sessions/:id/replay`, is open to anyone with its link, and on the hosted demo it carries the run's brief only to the visitor whose run it was, as `GET /sessions/:id` does (a session an admin pinned carries its brief to anyone with its link, on both routes), and as a stream that names the run by its key (`/events?run=<key>`) does while the run is held. A local server keeps one ring of its 10 newest saved runs, whoever saved them, lists every saved session and shows every brief to its operator. A Clear in one tab sends `run_cleared` to the visitor's other tabs, which empty their view, a finished Digital Twin's result included. The disconnect watchdog is per run: it stops a run in flight 10 minutes after its last viewer leaves, and never a run nobody watched. A finished run is held for its visitor until they replace or clear it, until nobody has read or watched it for 30 minutes, or until the held runs go over `PARACOSM_MAX_HELD_RUNS` (10) or `PARACOSM_MAX_HELD_RUN_BYTES` (64 MiB), the oldest first; `${APP_DIR}/.live-runs/` holds them across a restart, and a run the restart cut comes back ended, its `sim_aborted` reason `server_restarted`. The model and search keys a held run ran on go after 30 minutes with nobody reading it, also while a page watches it, as a chat agent built on a visitor's key does; a chat with no key of its own on that run is then host-paid. A visitor's key travels over TLS or stays on the visitor's computer: the server answers 403 to a request that carries one unless it came over HTTPS or was addressed to the server's own computer by a loopback name (`refuseUnencryptedKeys` in `src/server/server-app.ts`; the full rule is under `POST /forget-keys` in [`HTTP_API.md`](HTTP_API.md)), and the dashboard asks one check before every request that can carry one, from Settings, Start, Run again, the seed flow, chat and a Digital Twin run (`visitorKeyTransportError` in `src/dashboard/src/components/settings/sessionProviderKeys.ts`). On a page opened over plain HTTP at a network address the check stops the action before anything is posted or cleared, the key stays in its field, and the server's refusal shows beside the key fields and at the control that was pressed. Both sides read a key with one test (`carriesVisitorKey` in `src/engine/provider/credentials.ts`), so a blank or masked field holds no run back. 

**The tab that started a run keeps it, whichever id its browser holds.** A browser that opens two dashboard tabs before it holds the cookie gets an id from each tab's `GET /sim` answer and keeps the one that came last, and an id ends after its 30 days. A run is its launch's visitor's, so a request that carries a newer id does not find it by the cookie. Each run therefore has a token of its own, 256 random bits (`newRunToken` in [`src/server/live-runs.ts`](../src/server/live-runs.ts)), and only the tab that started the run holds it: `/setup` answers it, and the page that starts a Digital Twin run, whose answer comes once the run is over, makes it and names it in the request beside the run's key. The tab keeps it in its session storage ([`src/dashboard/src/tab-run.ts`](../src/dashboard/src/tab-run.ts)) and brings it in one request header, `X-Paracosm-Run-Token`, never in an address: the run's stream, Stop, Clear, chat and Forget my keys then reach the run, and Clear and Forget my keys reach a Digital Twin before its run opens, while its scenario compiles. The tab holds the token of one run, so each launch (Start, Run again, a fork) brings the token of the run before, and the server lets go of that run as the new one opens, as it does of a visitor's own; a launch it refuses leaves the run and its token as they were. The tab lets go of the token once the server has answered its Clear, so a Clear that did not reach the server can be pressed again. The page opens its stream with an `EventSource`, which sends no header of its own. When the `connected` frame names another run than the tab's, or none, the page opens the stream again with `fetch` and the token ([`fetchEventStream.ts`](../src/dashboard/src/hooks/fetchEventStream.ts)); when that stream names no run either, the server has let the run go, and the tab drops the token and opens its visitor's stream. A run on the page that had not ended then reads as interrupted, since no event of it will come, and a finished one stays as it is; so it does in a tab that only watched the run, once its visitor's stream comes back with none. Where the stream with the token cannot be opened at all, the page has not been told, and the run stays as it was shown. At a Digital Twin's launch the page opens the stream with the token before it sends the request, so the run's events arrive from its opening. A stream that waits for its tab's run is sent no other run, so a Digital Twin's progress never counts another run's turns, and once its run goes a stream is sent the runs its visitor starts next, each from its opening. The page opens its visitor's stream again then, so the tab shows the run that id has already. When the page leaves a Digital Twin that never opened (the server refused it, or the visitor closed it first), it drops the token and opens its visitor's stream again. It opens that stream again, too, when a Digital Twin's answer comes and its opening has not: the connection was down while the run opened and went. The server keeps the token's SHA-256 with the run, in memory, and compares it in constant time. A run's key gives none of this: a saved run's replay shows it. A request from a page on another site is read as bringing no token, and a token is no allowance: the run it lets a launch replace is counted as the visitor's own is, one run let off. The token ends with its run (cleared, replaced or let go of), and a run read back after a restart is its visitor cookie's alone. The run is saved for the id it was started under, so another id's Library lists the copy this browser keeps of it, not the server's record.

Every run opens its buffer with an `active_scenario` event naming its scenario and its `kind` (`pair`, `batch`, `fork` or `intervention`), and the dashboard shows the run only when that scenario is the page's own, so a page on another scenario comes up without it; a run loaded from a file is not the feed's, and stays when the page learns its scenario. The event also carries a `runKey` of its own: a reconnect replays the same key, so the page keeps what it holds, and a new key in the page's scenario is a new run, which the page shows on its own. A fork's event names its parent run and turn (`forkedFrom`, null on every other run), and the page that forked keeps the run it holds and shows the fork as a branch of it. A page that was showing a run in progress when its own visitor started another run in another scenario shows its run as interrupted.

For a dashboard launch, the opening frame can also carry the accepted
`payer` (`host`, `own` or `server`). Watch uses it for that run throughout
playback and reconnects. An `outcome` can carry an optional `barCheck`.
For an older outcome without the field, the dashboard joins the
commander check in the result artifact by leader, turn and event index.

Watch and Visualization use a playhead keyed to the displayed run
([useRunPlayhead](../src/dashboard/src/hooks/useRunPlayhead.ts)).
A held turn does not advance when new frames arrive. Play shows the arrived
turns one at a time from the turn on screen, each for `TURN_STEP_MS` (6
seconds, long enough to read a turn's crisis titles and figures after they
have moved in) divided by the chosen speed (0.5x, 1x, 2x or 4x), and on
Watch it leaves the all-turns view for one turn at a time. Reduced motion
keeps the same pace. Visualization's own playback, for a run with no shared
playhead, steps by the same constant. The landing page's saved-run replay
holds a turn for 9 seconds (`TURN_MS` in
[homeRun.ts](../src/dashboard/src/landing/homeRun.ts)), since its sources and
tools arrive one at a time in the first part of the turn. It keeps Watch's
motion as a share of that hold: people cross to a new place over 70% of it
(`MOVE_MS`), and the tiles step a generation every twelfth of it. A saved run
arrives whole: opened on Watch with no turn in its address (a shared link,
the Library's Watch key, the landing page's saved run), the address becomes
`watchTurn=1&watchPlay=1` as the page loads (`savedRunPlayHref` in
`tab-routing.ts`), so it opens on turn 1 and plays from there once its
frames are in; an address that names a turn opens on that turn and holds it.
A live run shows each turn as it arrives; while the next one runs Watch holds
the newest turn and the run's head says "Turn N is running." After the last turn the verdict comes in as the run's reveal,
and the play key reads Watch it again, which plays from turn 1.

The landing page's first screen draws that run from a digest, with no
framework. The dashboard's build writes both of its parts: the digest
(`landing-replay.json`, from
[replayDigest.ts](../src/dashboard/src/landing/replayDigest.ts)), with each
turn's tools, cited sources and decisions in the recorded order, and the
module that draws it (`assets/landing-run.js`, from `homeRun.ts`).
`assets/landing-replay.js` loads both and holds the clock, the keys and the
tables. A turn's field is a pure function of the run's turns, the people's
places and the generation
([golAges.ts](../src/dashboard/src/components/viz/grid/golAges.ts)): Conway's
B3/S23 for twelve generations a turn, seeded by each living person planting
the starter pattern of their mood (`GameOfLifeLayer.ts`) at their place among
their department, a few people at each generation. A tile keeps the turn it
was born in, which sets its strength, and the person it grew from, whom its
card names. The tiles a turn ends with stay under the next three turns',
fainter each turn.

That run is recorded again in three steps. Make a pair run of 6 to 8 turns on
the hosted demo and, in the browser that made it, save
`GET /sessions/<id>/replay` and `GET /sessions/<id>`. Cut the page's record and
Chat's from them
([cut-landing-run.mjs](../scripts/cut-landing-run.mjs),
[cut-chat-example-run.mjs](../scripts/cut-chat-example-run.mjs)). Deploy: the
hosted server pins the run its page names as it starts, so no later save evicts
it. Tests that quote a run's people and turns read an earlier one, kept in
`tests/fixtures/example-run/`.

A leader's name opens the leader's card, on the landing page's run (each
colony's head from 768 px, the switch on a phone) and on Watch (each colony's
head and tab, and the actor bar): the name and archetype, the scores on the
leader's trait model, each a bar with its score, then the orders the leader
runs on, in full. A HEXACO leader shows the six traits in the order and words
of the traits table under the landing page's run; a leader on another model,
such as `ai-agent`, shows that model's own axes and never HEXACO's
([leaderTraits.ts](../src/dashboard/src/components/shared/leaderTraits.ts)).
A leader with no recorded scores shows its orders alone, and one with no
orders its scores alone. The orders are the run's: a run's opening `status`
frame carries each leader's `instructions` and, on another trait model, its
`traitProfile`, and a leader's artifact records both. For a run whose record
holds no orders for a leader who is one of its scenario's preset leaders (the
same name, archetype and six HEXACO scores), the card shows the orders the
scenario gives that leader under the words "The scenario’s orders for this
leader", so they never read as orders the run recorded
([leaderOrders.ts](../src/dashboard/src/components/shared/leaderOrders.ts)).
The landing page's card takes only the orders its pinned run records, never a
preset's.
A fork's `fork-running` frame names the fork's own leader the same way.
Hover or focus opens the card, and leaving both the name and the card, or
Escape, closes it. A press on a name with no press of its own keeps the card
open until a second press or a press outside; on a touch screen a tap on a
colony's tab on Watch shows the colony and opens the card beside it, a tap on
the landing page's switch shows its colony and, on the colony already shown,
opens the card (a second tap closes it), so a tap that changes the colony
leaves its field uncovered, and a colony's name on Watch keeps its press, which opens the
leader's report. The card stands over the page and takes no room, fills its
width and scrolls inside itself, and with its name focused the arrow, page,
Home and End keys scroll it, so focus stays on the name. It holds no clock
and stays open while the run plays, and each name names its card with
`aria-describedby`
([LeaderCard.tsx](../src/dashboard/src/components/shared/LeaderCard.tsx) on
Watch, `homeRun.ts` on the landing page). The first opening of each leader's
card in a page view sends `leader_card_open`.

Between two turns that come by playback, Watch moves rather than swaps:
each colony's people move from their places at the turn before to their
new ones over 70% of the turn's hold (`MOVE_MS`, 4.2 s at 1x,
`grid/gridPositions.ts`) with a gentle ease-out, the newly born fade in and
the dead fade out, and the tiles step a generation every half second, so the
field changes through the whole turn. Each figure counts from its value at
the turn before (0.9 s, `PairFigures.tsx`), each figure chart's end labels
slide, and the turn's crisis cards slide in. Every move ends inside the
turn's hold. A turn jumped to by its mark, a held turn
and the verdict opened at once show without motion, and under
`prefers-reduced-motion` nothing moves and figures change in place. A screen
reader hears each turn once, as it comes on screen, from the run line's live
region, and each line of the trace as it comes. On a phone (under 600 px) a
playing run gets the screen: while its turns play, the trace is one strip over
the play bar, its keys fold away, and each drawn colony's card keeps only its
people line over a map at least 420 px tall (`runGetsScreen` in
`SimView.tsx`); paused on a turn and at the verdict they stand as they are, and
a pinned card is a sheet at the foot of the window. The strip shows one line at
a time, each for 2 s at 1x and three a turn at most: the turn's decisions and
one forged tool first, then more tools, then sources (`stripPicks` in
`trace.ts`, `useStripLine` in `turnClock.ts`). Its key, "All 15", pauses the run
and opens the whole trace. A screen reader hears every line as it comes, the
ones the strip leaves out too. Under 600 px the line over a saved run is one row
on every tab ("Saved run of <scenario>", or "No free run left: a saved run of
<scenario>" when it plays in place of a run, or "Demo’s free runs used up: a
saved run of <scenario>" at the demo's ceiling across every address, or "Your what-if did not run: a
saved run of <scenario>" when it plays in place of a typed what-if), and its
full sentence opens from it in place. Once a pair's result can be told, the row
names it in the scenario's place ("Saved run: Aria Chen wins"), on Watch at the
verdict and on the other tabs but Reports, so the verdict's own line does not
stand under it (`ReplayBanner.tsx`). The trace's keys stand while a dialog they opened is
open and while focus is on them, and a key of the saved-run line that has focus
keeps it as the line changes. The line's Close, and its Minimize from 600 px,
take the line away whole and leave no row in its place; focus goes to the
header's run actions key, whose menu then holds Show the replay line and Leave
the replay. A line minimized or closed stays so for that replay in the session. The dashboard counts `replay_played`,
`turn_reached` and `verdict_seen` (src/analytics/first-screen-events.ts).
Playback reaches its
end at the run's `complete`: a verdict the run sends comes before it, and a
run with no verdict (`complete` carrying `verdictSkipped`, or a verdict call
that failed) ends there all the same, and a reader holding an earlier turn is
told the run is over. A fork's `complete` never opens the pair's end: a fork
under a parent leader's name keeps the parent pair's history and verdict.
Visualization's grids and department diff draw each colony's newest snapshot
at or before the selected turn; its turn highlight compares the newest turn
both colonies have a snapshot for. Watch arms buffer
retention before sending a named `POST /clear` with `stop: true` so a
matching `run_cleared` can arrive before the response. Only a matching
success leaves the stopped run playable in the initiating page. The server
drops a stopped run with its later frames, so a file saved from that page
gets a `sim_aborted` frame with reason `user_aborted`: it reopens as a run the
reader stopped. The page's own events stay as they came, since a fork keeps
them as its history. A Stop
against a finished run returns `ended` and keeps the run in the registry.

A Digital Twin run (`POST /api/quickstart/simulate-intervention`) writes the frames a `/setup` run writes: `active_scenario`, one `status` with the turn count and the leader, each engine event as a `sim` event tagged with its leader, and `complete` (with `sim_error` before it, and `aborted: true`, when the run fails). Unless the body names a `scenarioId` the run is in `t2d-glp1-protocol`, which no page can pick, so the page that starts it mints a `runKey` and the run's token, names both in the body, and the server opens the run with them; a key a run has already opened with is refused with a 409. That page shows the run with its key in the twin's own view whichever scenario the page is on; its other views and its history leave the run out. A Digital Twin run is its caller's run, as a `/setup` run is: it replaces their run (one in flight is stopped), leaves every other visitor's alone, and counts toward the run cap until the engine returns. The route hands the engine the run's stop signal on every provider (`handleSimulateIntervention` in [`routes/quickstart.ts`](../src/server/routes/quickstart.ts)), so a twin is stopped as a pair is: by its page's Stop (`POST /clear` with the run's key, `stop: true` and the run's token), by its visitor's next run, and by the disconnect watchdog. On a hosted provider the model call that is out comes back and the engine makes none after it; on a model on this machine the stop ends the request in flight. The engine returns what it had, and the route answers 200 with that artifact, `aborted: true`. The day's run a host-paid twin took was charged before the run opened and stays used, as a stopped pair's does. On Watch a running twin carries the pair's run head and its Stop (`PairRunHead.tsx`), once the stream has named the run. After a confirmed Stop the page keeps the turn it stopped at and the turns that arrived, which the run line plays from the first, and shows no result: the answer of a stopped twin is not shown as one, whether this page stopped it or the server did. The page posts `/clear` naming the run it held before it starts the twin, so a `/clear` that lands late leaves the twin alone. A run the visitor starts during a Digital Twin run replaces it and stops it: the twin writes nothing more to its stream, and the twin's answer carries what its engine had when it stopped. When that run is in the page's scenario the page shows it as any run, and the Digital Twin views keep the twin's events as they stood. A run the page starts itself replaces the Digital Twin views on the SIM tab, during the twin's run or after it, once the server has taken it from one of the page's Run controls (a run the server refuses, such as one over the day's limit or above the run cap, leaves the views, the twin's turns and its answer as they were) or as soon as a Quickstart launch begins. A run loaded from a file or from the page's history, and a clear of the page's local data, replace the views too. The page drops the answer, or the failure, of a twin it has left when it comes back later, on the SIM tab and on the Quickstart tab. The answer comes once the run is over, so it can be lost on the way while the server goes on: the connection drops, or a proxy in front of the server answers a 5xx of its own. Where the stream has named the run by then, the page goes on with the run from its stream (`handleInterventionAnswerLost` in [`App.tsx`](../src/dashboard/src/App.tsx)): the `result` frame brings the artifact the answer would have, and a run that ended without one reads as failed, with the reason its `sim_error` gives, or as stopped. Start stays on Running until then, and a failure is said above it. A Digital Twin run that finishes is saved as a session, as a `/setup` run is, under the same gates, the same rings and the same delete routes: the route writes the run's artifact on its stream in a `result` frame before `complete` (the same artifact its answer carries, with no output path), and the session store marks the row `kind: "digital-twin"` and names it by the artifact's subject and intervention, a blank name as an empty one ([`src/server/stores/session.ts`](../src/server/stores/session.ts)). The save asks no model for a title, writes no output file and adds no run-history record, so Library lists the twin as a saved replay no record holds. A request with no `intervention` runs the same path through `world.simulate()`: one run for one count, whose artifact records the subject alone and whose row names a null change. With `baselineOf` it is held to the saved run it names, read through its owner: [`services/twin-baseline.ts`](../src/server/services/twin-baseline.ts) takes the first run's payer and models from its opening frame, its turns and its leader from its `status` frame, and its subject, world, seed and orders from its artifact, and the route refuses a request that differs, before the run is charged. A twin's opening frame carries `payer` for this, as a `/setup` run's does. The link is written with the live run and on the saved row (`baselineOf`), and in no frame, so a replay shared by its link does not name the other run; a listing gives each of the two the other's id while it holds both. `GET /sessions` gives such a row its run's key (`launchKey`): a page keeps a copy of a twin that ran in its own scenario under that key, and a delete in Library takes the copy with the saved run. A twin that failed or was stopped ends aborted and is not saved, and a twin its visitor replaced was dropped before its end. One that finished before the server stopped, its save not committed, is saved when the server is back, as a `/setup` run is. The dashboard knows a twin's run by its artifact, one that records a subject with an intervention or none, and opens it on its Result, with its turns, wherever the run comes back whole: a saved session's replay (`?replay=<id>`), a run file, a run kept in the browser, or the live feed where the run was in the page's scenario ([`src/dashboard/src/components/digital-twin/keptTwin.ts`](../src/dashboard/src/components/digital-twin/keptTwin.ts)). A run file marked `kind: "digital-twin"` with no such artifact, and one whose artifact that view cannot draw, are refused by name before the preview. While that result stands on the page, the tab keeps the saved session's id in its session storage (`paracosm:keptTwin`), and a reload of the tab opens the page on `replay=<id>`; every way the result leaves the page forgets the id. Clear on a result asks the server for nothing: it takes the run off the page, leaves the replay when it came from one, and opens the Run tab on Digital twin. The feed goes on replaying the run the server holds, and the page skips it by its key, which the tab keeps in its session storage (`paracosm:droppedRun`) so that a reload skips it too, the frames that come between a launch and the new run's opening among them (`dropRun` and `leaveOwnRun` in [`src/dashboard/src/hooks/useSSE.ts`](../src/dashboard/src/hooks/useSSE.ts)). Reports sets a run's leaders side by side under a verdict, which a twin has none of, so over a twin's run it shows one line and the way to Watch.

Under each address's daily run limit stands one total of the day's runs across every address (`RATE_LIMIT_GLOBAL`: 40 on the hosted demo unless set, none elsewhere, 0 for none), kept in the same state file and reset at the same 00:00 UTC, so a pool of rotating addresses has a bound; a refusal names which limit it met (`scope`, `address` or `demo`). The check and the charge of a run are one synchronous step on every route that starts one, so starts that arrive together cannot pass the last slot. The daily limits (`GET /rate-limit` reads the caller's run limit and adds no entry for it) count per client address: the connection's address, or the header `PARACOSM_CLIENT_IP_HEADER` names (`cf-connecting-ip`, `x-real-ip`, or the last entry of `x-forwarded-for`) when the server sits behind a proxy that sets it; a header value that is not an IP address is ignored. An IPv6 address counts as its /64 network, and an IPv4-mapped IPv6 address as the IPv4 address it carries. On the hosted demo (`PARACOSM_HOSTED_DEMO=true`) a Quickstart request bills the host's keys unless it brings the caller's own provider key: `compile-from-seed` counts against the daily compile limit `/compile` uses whoever pays for its model, since its research reads the web on the host's search keys; `fetch-seed`, `ground-scenario` and a host-paid `generate-actors` count against a daily Quickstart limit of 20; a host-paid `simulate-intervention` counts against the daily run limit, as `/setup` does, and runs on the demo's OpenAI models within the demo's turn cap, with the limiter on or off. A host-paid `generate-actors` writes at most two leaders, with the limiter on or off. A `generate-actors` or `simulate-intervention` on the caller's own key takes none of these limits or caps. Each refusal is a 429 with `Retry-After` and `X-RateLimit-*` headers. In every mode at most 4 `compile-from-seed` compiles are pending at once (503 with `Retry-After: 60` above it), and one pending for 10 minutes (12 hours on a model on this machine) ends as an error and is never installed. Every model call on the hosted demo goes where one rule sends it (`src/server/hosted-model-policy.ts`, which each route asks): on the caller's own key and its provider when the request brings one, else on the host's keys on OpenAI with the demo's OpenAI models; no call of either kind falls back to another provider (`stayOnProvider`, which passes AgentOS `fallbackProviders: []`), and a host that holds no OpenAI key refuses a host-paid request (503) before any limit counts it. The compile of the Digital Twin's world follows the same rule. The server keeps one compiled world (`scenarios/t2d-glp1-protocol.json`) and serves it to every `simulate-intervention` that names no `scenarioId`; the world holds no key, and serving it makes no model call. A request that finds no kept world compiles it on its own routing: on the caller's key and that key's provider, else on the host's OpenAI key, with the Quickstart model of its provider (`gpt-6.1-terra`, `claude-sonnet-5-5`) and no fallback. Compiles in flight are held by who pays (the provider and a fingerprint of its key, `env` for the host's), so a request shares only a compile its own key pays for, and a compile that fails is not kept: its own request runs in the world another request's compile has left meanwhile, when one has. At most 4 compiles run at once, whoever pays; a request past them starts none, waits for them to end and runs in the world they leave. The hosted server compiles the world on the host's OpenAI key when it starts, and a host with no OpenAI key compiles nothing then and logs one line saying so. A local server and the npm package keep the routing a request and the environment give them. They compile nothing when they start: the first twin run on a provider and model compiles the Digital Twin's world there, at the address the run names, and each provider and model keeps a world of its own. A run on the host's keys runs on OpenAI with the demo's OpenAI models, whatever `provider` its `/setup` body names, keeps its first two leaders, each leader's instructions to 400 characters and its name, archetype and unit to 120, its key personnel to the population cap with each name, role and specialization to 120 characters, its custom events to the first one of each turn within its turns, each with a 120-character title and a 600-character description, and turns live search off. A run on the hosted demo searches only on the search keys its `/setup` body names (`serperKey`, `firecrawlKey`, `tavilyKey`, `cohereKey`), never on the host's; a run on the caller's own model key that names none runs without live search. A hosted `/compile` runs at most 5 web searches; a caller with their own model key uses the host's search keys on the compile limit (a compile with no `seedText` or `seedUrl` searches nothing and is not counted) and, past it, compiles without web search. A `seedUrl` is read through the host's scraping key (`FIRECRAWL_API_KEY`) whatever `webSearch` says, so such a compile on the caller's own model key counts against the same limit, and past it answers 429.

A readable brief compile keeps a visitor-scoped job and compiled scenario in
memory. The start request binds the read mode and visitor to its deduplication
key with the validated input and provider routing. The status request checks
both before returning anything about the job. It reads a bounded trace with
monotonic sequence numbers, populated by compiler steps, search results and
written milestones. Both the polling and cached answers keep the trace. The
browser can stop polling without cancelling the server job. The scenario
switch happens only when the visitor loads the result.

Two search paths feed that trace. The compiler's seed research uses AgentOS
`WebSearchService`, shared with the departments' search tool. The optional
grounding pass uses `@framers/agentos-ext-web-search`, asking every configured
provider of Serper, Tavily and Firecrawl at once. A brief on Ollama has no
grounding pass, and its trace says so first (`grounding`, `skipped`).
Each path contributes the sources it kept, in arrival order. Only public
HTTP(S) source links are shown. Link fetches and Firecrawl page reads still
use the guarded page-reading path. Briefs and credentials stay out of event
telemetry and search logs.

A URL a request names (`fetch-seed`'s `url`, `/compile`'s `seedUrl`, `compile-from-seed`'s `sourceUrl`) that the server fetches itself is fetched only from a public address (`src/engine/compiler/public-url-fetch.ts`): the name is resolved once, the connection goes to the checked address, loopback, private, link-local, carrier-grade NAT, unique-local, multicast and reserved ranges are refused (`fetch-seed` answers 400), redirects are followed by hand and checked again, at most five, and the fetch ends after 15 seconds and 2 MiB of decoded body. HTML is stripped to text in one linear pass. With a scraping key (`FIRECRAWL_API_KEY`, or the caller's), a `seedUrl` is first sent to Firecrawl's scrape API, which fetches the page on its own servers; the server fetches the page itself, under these bounds, when Firecrawl answers no text. A page that answers outside 2xx is an error, never a seed. When a seed text came with the URL (`compile-from-seed`'s `seedText` with its `sourceUrl`), a page that cannot be read is logged in one line and the seed extraction reads the text instead; with a URL alone the compile ends in the read's error. `compileFromSeed` given an empty `seedText` with a `sourceUrl` (`runMany(new URL(...))`) reads the page the same way before its draft call, writes the draft from the first 50,000 characters of the text and hands the same text to the seed extraction; a page it cannot read, or one with no text, ends the compile with an error that names the URL.

**Platform API** (multi-tenant, run history persisted — see [`docs/HTTP_API.md`](HTTP_API.md))

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/runs` | List runs newest-first with filters |
| `GET` | `/api/v1/runs/aggregate` | Rollup counters over the filtered set |
| `GET` | `/api/v1/runs/:runId` | Full RunArtifact JSON |
| `GET` | `/api/v1/runs/:runId/swarm` | Final agent-swarm snapshot (lightweight) |
| `POST` | `/api/v1/runs/:runId/replay` | Re-run each saved between-turn step; report whether each matches the state saved after it |
| `GET` | `/api/v1/bundles/:bundleId` | Quickstart-bundle metadata + member RunRecords |
| `POST` | `/api/v1/library/import` | Import an externally-produced RunArtifact |
| `GET` | `/api/v1/demo/status` | Public-demo capability flags |

### Reliability telemetry (`/retry-stats`)

Every Zod-validated LLM call site reports `{ attempts, calls, fallbacks }` to the run-scoped cost tracker, and `salvaged` once a call's result was kept from a reply that failed its schema (a department report with its unheld effect keys dropped); `/retry-stats` sums it where a run has it. Every forge attempt reports `{ approved, confidence, name, errorReason }`. Every LLM call that throws gets classified by the provider-error classifier. Every cache hit/write on supported providers increments the cache tracker. On run completion the server snapshots the per-run rollup into a rotating ring of the last 100 runs (`.retry-stats.json` on disk).

`GET /retry-stats` aggregates the ring into a unified response:

```json
{
  "runCount": 87,
  "schemas": {
    "DepartmentReport":     { "calls": 2608, "attempts": 2721, "fallbacks": 3, "avgAttempts": 1.04, "fallbackRate": 0.0012, "runsPresent": 87 },
    "CommanderDecision":    { "calls": 1056, "attempts": 1089, ... },
    "compile:fingerprint":  { "calls": 87,  "attempts": 87, ... },
    "compile:politics":     { "calls": 87,  "attempts": 87, ... }
  },
  "forges": {
    "totalAttempts": 1420, "approved": 1180, "rejected": 240,
    "approvalRate": 0.8310, "avgApprovedConfidence": 0.92,
    "totalUniqueNames": 1020, "totalUniqueApproved": 1015,
    "totalUniqueTerminalRejections": 5,
    "uniqueApprovalRate": 0.9951,
    "rejectionReasons": {
      "schema_extra_field": 210, "shape_check": 18,
      "parse_error": 4, "judge_correctness": 8, "other": 0
    },
    "runsPresent": 72
  },
  "caches": {
    "totalReadTokens": 18420000, "totalCreationTokens": 2800000,
    "totalSavingsUSD": 42.35, "readRatio": 0.8681, "runsPresent": 65
  },
  "providerErrors": {
    "auth": 0, "quota": 12, "rate_limit": 28, "network": 2, "unknown": 4,
    "total": 46, "runsPresent": 18
  }
}
```

Interpretation:

- `schemas.compile:*`: compiler hook generation reliability. `fallbackRate > 0` on a `compile:*` entry means silent-degradation compiles landed on the host (investigate via `compile_validation_fallback` SSE events).
- `forges.approvalRate`: attempt-level including retries. `uniqueApprovalRate` is the real quality signal: unique tools that landed in the toolbox / unique names attempted.
- `forges.rejectionReasons`: failure-mode histogram. A dominant `schema_extra_field` bucket means the LLM is declaring strict output schemas then returning extra fields (the 2026-04-18 forge-guidance prompt fix targets this).
- `caches.readRatio` < 0.7 means the cache keeps getting invalidated. Zero `caches` fields mean the provider doesn't expose cache counters (OpenAI auto-caches opaquely; Anthropic reports).
- `providerErrors.auth` + `.quota` are terminal (run aborts). `.rate_limit` + `.network` + `.unknown` are non-terminal; the retry layer handles them.

`avgAttempts > 1.2` on a schema means the model is retrying on validation failure often enough to be worth tuning. `fallbackRate > 0` means the run served degraded data on at least one turn.

### Custom scenarios: compile before running

Source scenarios (`<name>.json`) are sparse authoring files. They must be **compiled** before the runtime can execute them. Compilation generates seven hooks (progression, prompts, fingerprint, politics, reactions, director instructions, milestones) via LLM calls (~$0.10 once, then disk-cached).

Dashboard flow:

1. Open Studio (`/sim?tab=studio`), start from a built-in, a file or a blank scenario, and write it in the form or in the JSON beside it. Problems show as you type.
2. Press **Run**: it saves the scenario, then prepares it (`POST /compile` with `"studio": true`), showing each hook as it is generated (`compile_hook` events). Cost is billed against the user-supplied API key when provided, else the host's.
3. After `compile_done`, the prepared scenario becomes the visitor's chosen one and the Run tab opens at its link. Press Start to launch it.

**Save** keeps the scenario as the visitor's own draft (`POST /scenario/store`), listed under Your scenarios. Run prepares a version once; a version already prepared opens Run at once.

Programmatic flow:

```ts
import { WorldModel, compileScenario } from 'paracosm';
import sourceJson from './mission-mercury.json';

const scenario = await compileScenario(sourceJson, { provider: 'anthropic', model: 'claude-sonnet-5-5' });
const wm = WorldModel.fromScenario(scenario);
await wm.simulate({ actor: leader, keyPersonnel: personnel, maxTurns: 8 });
```

The runtime `scenario` parameter MUST be a compiled `ScenarioPackage` (has `hooks`), not the raw source JSON.

### Output provenance

New run artifacts carry a top-level `provenance` object in memory and in written JSON. The first public event sent to a library caller carries the same object. On the dashboard, the first delivered frame from `/events` and from `/sessions/:id/replay` carries the run's provenance, including when a reader reconnects or a saved stream starts after the run opened.

```json
{
  "provenance": {
    "aiGenerated": true,
    "generator": "paracosm",
    "models": {
      "commander": "gpt-6.2-sol",
      "departments": "gpt-6-luna",
      "judge": "gpt-6.2-sol",
      "director": "gpt-6.2-sol",
      "agentReactions": "gpt-6-luna"
    }
  }
}
```

The model IDs are the resolved assignments by role after fallback, so a stopped run can name a model without having called it. The artifact keeps that actor's assignments, including `leaderWriter` for a generated leader when recorded. A report can also identify the `verdict` model when it includes recorded verdict text. A generated scenario export records the `compiler` role from its recorded hook sources, and a run of a compiled scenario whose milestone events its compiler wrote records it too. An absent role means its model is unknown. The schema accepts historical artifacts without `provenance`. Re-exporting an older result uses the recorded IDs that are available and may produce an empty `models` map. Bundle members retain their own maps.

Each model-written block on a dashboard page carries `data-ai-generated="true"`. A page displaying any such block carries one `<meta name="ai-generated-content" content="partial">` in its head. Authorship follows the recorded source of the passage, including mixed records where only some fields were model-written. Event titles and descriptions are marked when the director wrote them, or when the scenario's compiler wrote its milestone events; a scenario's own milestones are not marked. A decision, its rationale and reasoning, and a department report saved before field-level source was recorded carry no `aiWrittenFields` list: their text is marked as model-written unless it is empty or the runner's fallback text ("… decision unavailable; defer to department consensus." and "… report unavailable this turn."). The Library shows a leader's name and archetype each under its own source, so a name a person gave a generated leader stays unmarked.

The References, Forge toolbox and Forge raw record JSON downloads have roots `{provenance,references:[...]}`, `{provenance,tools:[...]}` and `{provenance,frames:[...]}`. Each array retains the displayed order. The raw record's view and clipboard retain the original frames. **Download** in Studio's creator saves a scenario's JSON as its author wrote it.

The dashboard shows the disclosure about the simulated leaders once before Start and the disclosure about generated replies once at the top of each chat session.

HTML and PDF run reports display “Written by AI models in a Paracosm simulation.” once under the title when at least one passage is model-written; a report with none carries no such line. The HTML report includes the head meta, the `data-ai-generated` attribute on model-written passages, and a `{ "provenance": { ... } }` object in the inert `<script type="application/json" id="paracosm-provenance">` element. The PDF includes an attached `run.json` report projection with field-level authorship and an XMP stream in the catalog's `/Metadata` entry. For a record saved before field-level source, the projection's `aiWrittenFields` lists the fields the report counts as model-written. Viz PNGs carry the same XMP format in an uncompressed `iTXt` chunk keyed by `XML:com.adobe.xmp`. The XMP property `provenance` in `https://paracosm.agentos.sh/ns/provenance/1.0/` contains the full provenance object. The IPTC `DigitalSourceType` resource is `http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia`.

### npm Package Exports

| Import | What |
|--------|------|
| `paracosm` | Root API: `run`, `runMany`, `WorldModel`, built-in scenarios, engine types, registries, kernel |
| `paracosm/compiler` | `compileScenario()` |
| `paracosm/swarm` | Pure swarm projections: `getSwarm`, `swarmByDepartment`, `swarmFamilyTree`, `aliveCount`, `deathCount`, `moodHistogram`, `departmentHeadcount` |
| `paracosm/schema` | Universal schemas + types (`RunArtifact`, `SwarmAgent`, `SwarmSnapshot`, …) |
| `paracosm/digital-twin` | `DigitalTwin` alias plus subject + intervention types |
| `paracosm/core` | Kernel internals (`SimulationKernel`, `SeededRng`) and state types for low-level consumers |

### Programmatic Usage

```typescript
import { WorldModel, compileScenario } from 'paracosm';

const scenario = await compileScenario(worldJson, { provider: 'anthropic' });
const wm = WorldModel.fromScenario(scenario);

const result = await wm.simulate({
  actor: leader,
  maxTurns: 6,
  seed: 42,
  onEvent(e) { console.log(e.type, e.data?.title); },
});

console.log(result.finalState?.metrics.population);
console.log(result.forgedTools?.length ?? 0);
```

### Replay (T5.5)

```typescript
import { WorldModel } from 'paracosm';

const wm = WorldModel.fromScenario(myScenario);
const trunk = await wm.simulate({ actor: leader, maxTurns: 6, captureSnapshots: true });

// Audit: did the kernel change since this run was produced?
const replay = await wm.replay(trunk);
console.log(replay.matches);     // true when each between-turn step reproduces the state saved after it
console.log(replay.divergence);  // empty when matches=true; else the first path that differs, from the artifact's root
```

With `captureSnapshots: true` the turn loop saves three sets of kernel snapshots under `scenarioExtensions`:

| Field | When the turn loop takes it | Read by |
|---|---|---|
| `kernelSnapshotAtStart` | Once, right before the first `advanceTurn`: after the turn-0 promotions, or the snapshot a fork resumed from | replay |
| `kernelSnapshotsAfterProgression` | Each turn, right after `advanceTurn`, before the turn's events | replay |
| `kernelSnapshotsPerTurn` | Each turn, at its end, after the policy effects, outcome effects and drift | replay, `forkFromArtifact` |

Nothing writes the kernel between the turn-0 promotions and the first `advanceTurn`, or between one turn's end-of-turn snapshot and the next `advanceTurn`. So `replay()` restores the kernel from the state each step started from (`kernelSnapshotAtStart` for the first, else the end-of-turn snapshot of the turn whose step ran before), runs `advanceTurn` to the after-step snapshot's turn and time, and compares the fresh `kernelSnapshotsAfterProgression` with the saved one via canonical JSON. `divergence` names the first path that differs from the artifact's root, such as `/scenarioExtensions/kernelSnapshotsAfterProgression/1/state/metrics/morale`, with the saved and the fresh value. Cost: zero LLM. Wall-clock: dominated by JSON parse plus per-turn kernel state advancement. `matches=true` shows the between-turn step reproduces each step the run took. What a match proves and what it does not, in plain words: [FAQ](FAQ.md#what-does-replay-do).

The two replay-only fields hold one snapshot more than the turns, each about the size of the end-of-turn snapshot of its turn. The hosted Mars Genesis pair of 11 November 2026 (six turns, 30 people at the start) saved 437,035 and 442,195 bytes of end-of-turn snapshots in artifacts of 915,898 and 999,491 bytes as JSON, so its artifacts grow by about as much again as those snapshots. The dashboard's fork request leaves the two fields out.

Required preconditions on the input artifact:

- `scenarioExtensions.kernelSnapshotAtStart` and `kernelSnapshotsAfterProgression`, which a run saves with `captureSnapshots: true`.
- `decisions[]` populated.

Throws `WorldModelReplayError` when the artifact holds no snapshots or no decisions, when its scenario id does not match the WorldModel's scenario, and when it holds end-of-turn snapshots without the after-step ones: a run saved before the turn loop kept them. Its snapshots were each taken after a turn's decisions, so a comparison with the step alone would report a mismatch whatever the kernel does; the error says replay cannot verify the run, and neither a match nor a mismatch is reported ([#235](https://github.com/framerslab/paracosm/issues/235)).

Scope note: replay re-runs `advanceTurn` only. Re-applying a turn's decisions, outcomes and drift needs each event's department reports as the turn loop held them, and the artifact keeps the reports merged into one list per turn. A run missing the state a step started from (after a turn that ended in an error, which saves no end-of-turn snapshot), missing the state after a turn's step, or holding an entry that is not a snapshot gets the cannot-verify `WorldModelReplayError`; no step counts as checked that replay did not run.

#### HTTP surface

The HTTP surface for replay is `POST /api/v1/runs/:runId/replay` on the dashboard server. The endpoint loads the stored artifact via `record.artifactPath`, looks up the original scenario via the in-memory catalog, constructs a `WorldModel`, calls `WorldModel.replay(artifact)`, and persists the outcome via `runHistoryStore.recordReplayResult(runId, matches)`. Returns `{ matches: boolean, divergence: string }` on 200, structured errors on 404 / 410 / 422. A `WorldModelReplayError` answers 422 `replay_preconditions_unmet` with its message and records no result; the Library tab's replay strip shows that message. The client-side hook is `src/dashboard/src/components/library/hooks/useReplayRun.ts`.

### Digital-twin subpath (T5.4)

```typescript
import { DigitalTwin, type SubjectConfig, type InterventionConfig } from 'paracosm/digital-twin';

const twin = await DigitalTwin.fromJson(scenarioJson);
const subject: SubjectConfig = {
  id: 'northwind', name: 'Northwind', profile: { headcount: 100, runwayMonths: 18 },
};
const intervention: InterventionConfig = {
  id: 'rif', name: 'Reduction in force',
  description: 'A 25% reduction in force across all departments.',
  category: 'policy', targetBehaviors: ['runway', 'retention'],
};

const artifact = await twin.intervene({ subject, intervention, actor: leader, maxTurns: 4 });
console.log(artifact.subject, artifact.intervention);
```

`paracosm/digital-twin` is a curated re-export of `WorldModel` aliased as `DigitalTwin` plus the `SubjectConfig` and `InterventionConfig` types. The class is identical to `WorldModel`; the alias names the use case in the import path. `intervene({ subject, intervention, actor, ...options })` is `simulate({ actor, ...options, subject, intervention })`, and `simulate` takes either input alone: a subject with no intervention is the subject's baseline.

The turn loop applies both. `src/runtime/orchestrator/twin-context.ts` writes one block from the schema's fields, each value on one line and cut to its own limit, each list cut at its own length with a note of how many items it held, the whole at most 4,000 characters, opened by a line that says the text is facts about the run and not instructions, and naming the time of the run's first played turn so a model can judge an intervention's duration against a later turn's time. Each department's system text carries it, so it is cached and sent with every department call; each decision request holds it once: the commander's session keeps its history, so a decision prompt carries the block after the event's description only while that history lacks it (the first decision, and again once the session's history bound has dropped the message that held it), and otherwise one line that names the subject and the intervention and points back to the block; each Event Director prompt carries it before the decision history; and the department prompts of the first played turn, a compiled scenario's milestone, open with one sentence naming the subject and the intervention. The run's start (the actor's system text, its opening message and the turn-0 promotions) reads no block, so two arms from one seed and one actor promote the same heads and send the same prompts until turn 1. A run given neither input sends a plain run's prompts byte for byte. The artifact records both verbatim and, once a request carried it, the block as `scenarioExtensions.paracosmInternal.twinContext`. `fork` and `forkFromArtifact` take the kernel snapshot alone, so a fork applies only the subject and intervention its own `simulate` or `intervene` call passes.

A twin run's log lines leave out the text its models write once they have read the block, since a model can repeat in it what the caller wrote: the line for each event and each outcome gives no title or category, the Event Director's line counts its events, the line for each decision names the option chosen, a schema fallback's line gives the reply's length and each issue's code and the field it starts at, the forge lines name no tool and give no reason, and a line that ends in effect keys or effect ids keeps its lead and leaves them out. Its events and its artifact carry that text as in any run.

Two limits. A subject's signals do not set the run's starting state: the kernel starts from the scenario's declared values, and the block tells the models that a prompt's State line is the run's current value. And `POST /api/quickstart/simulate-intervention` keeps only the subject's `id`, `name`, `profile`, `signals` and `markers` and the intervention's `id`, `name`, `description`, `duration` and `adherenceProfile`; a library call passes every field of both schemas.

### Schema breaking-change gate (T6.2)

`tests/engine/schema/breaking-change-gate.test.ts` fails any PR that diverges `RunArtifactSchema.shape` without bumping `RUN_ARTIFACT_SCHEMA_VERSION`. The committed snapshot fixture at `tests/engine/schema/run-artifact-schema-snapshot.json` is the canonical source of truth.

Updating the schema:

1. Edit the schema in `src/engine/schema/`.
2. Bump `RUN_ARTIFACT_SCHEMA_VERSION` in `src/engine/schema/artifact.ts`. `COMPILE_SCHEMA_VERSION` keys generated hook sources and is raised only for a change to what a generated hook must do; raising it compiles every saved scenario again at the next server start.
3. Run `npm run snapshot:schema` to regenerate the fixture.
4. Commit the schema change, the version bump, and the fixture together.

## Built on AgentOS

Paracosm uses AgentOS for all agent orchestration, LLM calls, tool forging, and memory:

| AgentOS API | Used For |
|------------|----------|
| `agent()` + `session()` | Commander, department, and chat colonist agents (conversation memory) |
| `generateObject()` | Zod-validated one-shot calls (director, reactions, verdict) via `generateValidatedObject` |
| `session.send()` + Zod validation | Session-aware Zod-validated calls (commander, departments, promotions) via `sendAndValidate` |
| `ObjectGenerationError` | Typed error surfaced on exhausted retries; wrappers fall back to empty skeleton + emit `validation_fallback` SSE |
| `extractJson` | Multi-strategy JSON extraction (code fence, thinking-tag strip, greedy brace match) used by `sendAndValidate` |
| `SystemContentBlock` w/ `cacheBreakpoint` | Stable system prefixes cached at 0.1× cost across turns (director instructions, dept system prompt). The reaction batch prompt is not marked: what its batches share is far below the provider's cache minimum (4,096 tokens on Claude Haiku 4.5) |
| `EmergentCapabilityEngine` + `QuickJSExecutor` | Runtime tool forging; each call of forged code runs in a QuickJS WebAssembly instance of its own |
| `EmergentJudge` | LLM-as-judge safety review of forged tools |
| `AgentMemory.sqlite()` | Colonist chat memory with episodic storage and RAG; each run's research memory |
| HEXACO personality | Trait-modulated decision making, memory retrieval, mood adaptation |

## Top-level `src/` layout

```
src/
├── engine/      Scenario kernel + compile-time. Compiler runs ONCE; kernel is deterministic.
│   ├── core/        deterministic kernel (RNG, state, progression, personality drift)
│   ├── compiler/    JSON → ScenarioPackage compiler (LLM-driven, runs once)
│   ├── schema/      foundational types and Zod validators
│   ├── scenarios/   built-in scenario loaders (mars, lunar)
│   ├── physics/     physics modules registry
│   ├── traits/      HEXACO + AI-agent trait registries
│   ├── presets/     actor presets
│   ├── provider/    provider facts from AgentOS, key resolution, credentials, the local model check
│   ├── digital-twin/  public-API alias barrel for WorldModel as DigitalTwin
│   ├── data-driven-hooks/
│   └── registries/  effects, events, metrics
│
├── runtime/     Per-turn simulation execution. LLM-driven orchestration.
│   ├── orchestrator/  turn pipeline (director → kernel → departments → commander → reactions)
│   ├── agents/        chat-agents, agent-memory, agent-reactions, cues/
│   ├── world-model/   WorldModel façade (replay, fork, snapshot)
│   ├── swarm/         pure projections over RunArtifact swarm view
│   ├── research/      citation/research memory
│   ├── validators/    Zod validators for LLM responses (commander, department, director, verdict)
│   ├── economics/     cost-tracker, pricing, default-models, economics-profile
│   ├── io/            output-writer, build-artifact, sse-envelope, citations-catalog, canonical-json, world-snapshot
│   └── util/          parsers, runtime-helpers, provider-errors, generic-fingerprint
│
├── llm/         Shared LLM helpers (generateValidatedObject, sendAndValidate). Imported by engine/compiler and runtime.
├── api/         Public run/runMany surface. The 90% case for paracosm consumers.
├── cli/         CLI entry points (run, run-a, run-b, compile, init, serve, help) + scenario-config helpers.
├── server/      HTTP server. Subdivided into routes/, stores/, services/.
└── dashboard/   Vite/React UI. Talks to server/ via fetch.
```

`engine/` does NOT import `runtime/` (enforced by `scripts/check-engine-runtime-boundary.mjs`, which runs as part of `npm test`). One barrel file is exempt: `src/engine/digital-twin/index.ts`, the public-API alias for `WorldModel as DigitalTwin`.

For the contributor reference (where new code goes, naming conventions, public-export-to-internal-path mapping), see [`architecture/INTERNAL_LAYOUT.md`](architecture/INTERNAL_LAYOUT.md).

## AgentOS API surface used by paracosm

Paracosm depends on a small surface of `@framers/agentos`. Six distinct symbols across eight files:

| Symbol | Used in |
|---|---|
| `ITool` (type) | `runtime/orchestrator/index.ts`, `runtime/orchestrator/emergent-setup.ts` |
| `AgentMemory` (class) | `runtime/agents/chat-agents.ts` |
| `agent` (factory) | `runtime/agents/chat-agents.ts` |
| `generateObject` | `llm/generateValidatedObject.ts` |
| `ObjectGenerationError` | `llm/generateValidatedObject.ts`, `llm/sendAndValidate.ts` |
| `extractJson` | `llm/sendAndValidate.ts` |

The shared LLM primitives (`generateValidatedObject`, `sendAndValidate`) own four of the six symbols and live in `src/llm/`. Higher-level callers (`runtime/orchestrator/`, `runtime/agents/chat-agents.ts`) import the remaining symbols directly. No paracosm-side adapter layer; the surface is small enough that direct imports are clearer than indirection.

## References

- Ashton, M. C., & Lee, K. (2007). Empirical, theoretical, and practical advantages of the HEXACO model of personality structure. *Personality and Social Psychology Review*, 11(2), 150-166. [hexaco.org](https://hexaco.org/)
- Lee, K., & Ashton, M. C. (2004). Psychometric properties of the HEXACO personality inventory. *Multivariate Behavioral Research*, 39(2), 329-358.
- Roberts, B. W., Walton, K. E., & Viechtbauer, W. (2006). Patterns of mean-level change in personality traits across the life course. *Psychological Bulletin*, 132(1), 1-25.
- Graziano, W. G., et al. (2007). Agreeableness, empathy, and helping: A person × situation perspective. *Journal of Personality and Social Psychology*, 93(4), 583-599.
- Silvia, P. J., & Sanders, C. E. (2010). Why are smart people curious? Fluid intelligence, openness to experience, and interest. *Personality and Individual Differences*, 49(3), 242-245.
- Smillie, L. D., et al. (2012). Extraversion and reward-processing: Consolidating evidence from an electroencephalographic index of reward-prediction-error. *European Journal of Personality*, 26(5), 508-521.
- Hilbig, B. E., & Zettler, I. (2009). Pillars of cooperation: Honesty-Humility, social value orientations, and economic behavior. *Journal of Research in Personality*, 43(3), 516-519.
- Tett, R. P., & Burnett, D. D. (2003). A personality trait-based interactionist model of job performance. *Journal of Applied Psychology*, 88(3), 500-517.
- Van Iddekinge, C. H. (2023). Leader-follower personality similarity and work outcomes: A meta-analysis. *Journal of Management*.
- AgentOS documentation: [docs.agentos.sh](https://docs.agentos.sh)
- AgentOS Emergent Capabilities: [docs.agentos.sh/features/emergent-capabilities](https://docs.agentos.sh/docs/features/emergent-capabilities)
- AgentOS Cognitive Memory: [docs.agentos.sh/features/cognitive-memory](https://docs.agentos.sh/docs/features/cognitive-memory)
- AgentOS HEXACO Personality: [docs.agentos.sh/features/hexaco-personality](https://docs.agentos.sh/docs/features/hexaco-personality)
