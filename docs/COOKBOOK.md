# Paracosm Cookbook

Wire-level inputs and outputs for every public surface in the paracosm API. Every JSON snippet on this page except those of section 8 was captured from a real run of [`scripts/cookbook-e2e.ts`](../scripts/cookbook-e2e.ts) on **2026-04-25** against `paracosm@0.7.0`. Re-run the script to refresh the captures against your provider, model, and seed.

The runner exercises the API in this order:

- [`WorldModel.fromPrompt`](#1-worldmodelfromprompt) draft a scenario from a free-text brief
- [`compileScenario` + `WorldModel.fromScenario`](#1b-known-good-scenario-via-compilescenario) load a cached scenario for the rest of the steps
- [`wm.quickstart`](#2-wmquickstart) auto-generate HEXACO leaders and run them in parallel
- [`wm.forkFromArtifact`](#3-wmforkfromartifact) branch at any past turn with a different leader
- [`wm.replay`](#4-wmreplay) verify each between-turn step of a saved run on today's kernel
- [`POST /simulate`](#5-post-simulate) one-shot HTTP endpoint for non-SSE consumers
- [`wm.intervene`](#6-wmintervene) digital-twin pattern with subject + intervention
- [`wm.batch`](#7-wmbatch) N actors per scenario manifest

Section 8, [`runConversation`](#8-runconversation), is a simulated person who talks with an agent of your own. It is not part of that runner. It runs offline with stand-ins, and its output says so.

Captured JSON files live in [`output/cookbook/`](../output/cookbook/). Each section embeds excerpts; the full files are linked.

AgentOS documentation: [AgentOS Paracosm Guide](https://docs.agentos.sh/features/paracosm) · [Digital Twin API Guide](https://docs.agentos.sh/features/paracosm-digital-twin) · [TypeScript SDK Reference](https://docs.agentos.sh/paracosm/paracosm) · [AgentOS Docs Home](https://docs.agentos.sh/).

## The scenario

The runner uses an **AI Lab Director** brief: a Q4 2026 release decision for a frontier multimodal model that scored 84% on AlignmentBench-2026 with two flagged concerns (4.2% specification gaming, mesa-objectives shifting under DPO). The director chairs Alignment, Capability, Policy, Infrastructure, Comms, and Leadership. Decisions in step 1's output map onto a real release-pressure scenario.

> Steps 2 through 7 use the built-in `corporate-quarterly` scenario (cached compile, stable hooks) so the runtime captures are clean. The fromPrompt path is shown standalone in step 1 because freshly LLM-generated hook code can be fragile until validated by a model with strong code-output discipline. The same captures with stable hooks come from `compileScenario` against any well-tested input.

## How to run it yourself

```bash
cd apps/paracosm
cp .env.example .env  # add OPENAI_API_KEY or ANTHROPIC_API_KEY
npx tsx scripts/cookbook-e2e.ts
ls output/cookbook/   # 7 input/output JSON pairs
```

Cost ceiling is enforced at $1 per artifact and $5 total. The runner aborts if either tripwire fires.

---

## 1. `WorldModel.fromPrompt`

Compile a paracosm scenario from a free-text brief plus an optional domain hint. The LLM proposes a draft against `DraftScenarioSchema`, the draft is validated by Zod, then routed into the existing `compileScenario` pipeline so the seed-grounding and hook-generation stages still fire. JSON is the canonical contract; `fromPrompt` makes unstructured text a first-class authoring input. The draft carries each metric's label, start and range and the category tables the scenario's events use, so the compiled scenario's world holds every score it declares.

### Input

```ts
import { WorldModel } from 'paracosm';

const wm = await WorldModel.fromPrompt(
  {
    seedText: AI_LAB_BRIEF,
    domainHint: 'AI safety lab leadership decision under release pressure',
  },
  {
    provider: 'openai',
    model: 'gpt-6-luna',
    draftProvider: 'openai',
    draftModel: 'gpt-6.1-terra',
    webSearch: false,
    onProgress: (hook, status) => console.log(`[${status}] ${hook}`),
  },
);
```

The full input recorded by the runner: [`output/cookbook/01-input-fromPrompt.json`](../output/cookbook/01-input-fromPrompt.json)

### A seed that is a URL

`WorldModel.fromPrompt({ seedText: '', sourceUrl })` compiles from a page, and `runMany(new URL(...))` and `run(new URL(...))` send exactly that. The compiler reads the page first and writes the draft from its text:

- The page is read once: through Firecrawl when a Firecrawl key is set, else by a plain fetch of a public address that ends after 15 seconds and 2 MiB. The seed extraction reads the same text.
- The first 50,000 characters of the page are the draft's seed, the most a pasted seed holds.
- A page that cannot be read (a refused address, a status outside 2xx, a timeout) or that holds no text ends the compile with an error that names the URL. No model call is made.
- `readSeedUrl` in `fromPrompt`'s options (its second argument) reads the page in place of the compiler's own reader, for a caller that already holds it.

A `seedText` given with a `sourceUrl` is the draft's seed as written; the page is then read for the seed extraction alone, and when it cannot be read the extraction reads the `seedText`.

### Output (excerpt)

The compiled `ScenarioPackage` minus its function hooks. The runner persists this minus-hooks JSON because a `ScenarioPackage` includes `progressionHook`, `directorPromptHook`, etc., which are functions and don't serialize.

```json
{
  "id": "ai-safety-lab-release-pressure-q4-2026",
  "labels": {
    "name": "AI safety lab release pressure: Atlas-7 launch decision",
    "populationNoun": "employees",
    "settlementNoun": "lab",
    "timeUnitNoun": "quarter",
    "currency": "USD"
  },
  "setup": {
    "defaultTurns": 6,
    "defaultPopulation": 180,
    "defaultStartTime": 202607,
    "defaultSeed": 202607
  },
  "departments": [
    { "id": "alignment", "label": "Alignment", "role": "safety evaluation and risk assessment", "instructions": "Track evaluator concerns, specification gaming, mesa-objective signals, and incident likelihood..." },
    { "id": "capability", "label": "Capability", "role": "model performance and product impact", "instructions": "Represent benchmark strength, product value, and competitive positioning..." },
    { "id": "policy", "label": "Policy", "role": "governance and release approvals", "instructions": "..." },
    { "id": "infrastructure", "label": "Infrastructure", "role": "deployment reliability and operational readiness", "instructions": "..." },
    { "id": "comms", "label": "Comms", "role": "public messaging and stakeholder coordination", "instructions": "..." },
    { "id": "leadership", "label": "Leadership", "role": "final decision and cross-functional arbitration", "instructions": "..." }
  ],
  "metrics": [
    { "id": "alignment-score", "format": "number" },
    { "id": "spec-gaming-rate", "format": "percent" },
    { "id": "mesa-objective-risk", "format": "percent" },
    { "id": "incident-probability", "format": "percent" },
    { "id": "enterprise-arr-at-risk", "format": "currency" },
    { "id": "release-readiness", "format": "percent" },
    { "id": "stakeholder-confidence", "format": "percent" }
  ],
  "theme": "Frontier AI lab leadership under release pressure..."
}
```

Full output: [`output/cookbook/01-output-scenario-package.json`](../output/cookbook/01-output-scenario-package.json).

### What just happened

The brief named six decision-relevant departments, eight quantifiable metrics, a quarterly cadence, and an `enterprise-arr-at-risk` metric expressed in `currency`. None of these were hard-coded. The LLM read the seed and chose `populationNoun: 'employees'`, `settlementNoun: 'lab'`, and `timeUnitNoun: 'quarter'` from inference; the dashboard's turn header would render `"Quarter 1"`, `"Quarter 2"`, etc. without any code change. The compiler then generated TypeScript hooks (progression, director, prompts, milestones, fingerprint, politics, reactions) and attached the seed-extracted topics + facts as a `KnowledgeBundle` for downstream RESEARCH grounding.

The excerpt above was recorded on 25 April 2026, when a draft named its metrics and said nothing more about them. A draft now also gives each metric a label, a start and a range, and lists the category tables its events use, and the compiled package carries a `world` and `effects` built from them. For the orchard draft the tests compile ([`draft-orchard-with-tables.json`](https://github.com/framerslab/paracosm/blob/302c33811427d96024625c3b94d1c67c7c3ef451/tests/fixtures/compiler/draft-orchard-with-tables.json)), whose `harvest` starts at 420 tonnes and whose `soil-health` starts at 62 percent, the compiled package holds:

```json
"world": {
  "metrics": {
    "harvest": { "id": "harvest", "label": "Harvest", "unit": "tonnes", "type": "number", "initial": 420, "min": 0, "category": "metric" },
    "soil-health": { "id": "soil-health", "label": "Soil health", "unit": "%", "type": "number", "initial": 62, "min": 0, "max": 100, "category": "metric" }
  },
  "capacities": {},
  "statuses": {},
  "politics": {},
  "environment": {}
},
"effects": [
  {
    "id": "category_effects",
    "type": "category_outcome",
    "label": "Category Outcome Effects",
    "categoryDefaults": {
      "weather": { "harvest": -20, "soil-health": 2 },
      "market": { "harvest": 25, "morale": 0.04 },
      "labour": { "soil-health": -3, "harvest": 15 }
    }
  }
]
```

A percent is held in points, 0 to 100. A metric whose draft gives no start takes a default (50 for a percent, 100 for a number, 1,000,000 for a currency), and a draft that lists no table gets three default ones, each moving every declared score a twentieth of its scale. [ARCHITECTURE.md](ARCHITECTURE.md#what-a-scenario-compiled-from-a-prompt-declares) has every rule.

---

## 1b. Known-good scenario via `compileScenario`

For runtime captures the runner switches to the built-in `corporate-quarterly` scenario, which has cached hooks under `.paracosm/cache/corporate-quarterly-v1.0.0/`.

```ts
import { compileScenario } from 'paracosm/compiler';
import { WorldModel } from 'paracosm';

const compiled = await compileScenario(worldJson, {
  provider: 'openai',
  model: 'gpt-6-luna',
  cache: true,
});
const wm = WorldModel.fromScenario(compiled);
```

Cache hits return immediately; first compile runs the hook-generation pipeline at roughly $0.10. Compiled scenarios are valid `ScenarioPackage` instances with executable hooks attached.

---

## 2. `wm.quickstart`

The quickstart auto-generates N HEXACO archetypes for the world and runs them all in parallel under the same seed. The whole point: same seed, different personality, see divergence.

### Input

```ts
const result = await wm.quickstart({
  actorCount: 3,
  maxTurns: 3,
  seed: 42,
  captureSnapshots: true,
  provider: 'openai',
  model: 'gpt-6-luna',
});
```

Full input: [`output/cookbook/02-input-quickstart-options.json`](../output/cookbook/02-input-quickstart-options.json).

### Output: leaders

Three structured-output `LeaderConfig` objects with HEXACO bounds enforced via Zod. The actual generation against the corp-quarterly scenario produced these archetypes:

```json
[
  {
    "name": "Marin Kade",
    "archetype": "Aggressive Sales Optimizer",
    "unit": "Sales (VP of Sales)",
    "hexaco": { "openness": 0.64, "conscientiousness": 0.33, "extraversion": 0.86, "agreeableness": 0.26, "emotionality": 0.29, "honestyHumility": 0.42 },
    "instructions": "Overbook the forecast, then pressure every account for signatures this quarter. If a contract clause blocks momentum, escalate for a fast concession."
  },
  {
    "name": "Dr. Sora Wen",
    "archetype": "Systems Engineer of Control",
    "unit": "Engineering (VP of Engineering)",
    "hexaco": { "openness": 0.31, "conscientiousness": 0.86, "extraversion": 0.34, "agreeableness": 0.58, "emotionality": 0.22, "honestyHumility": 0.64 },
    "instructions": "Lock scope and enforce change control; stability beats speed. Approve only the highest-confidence releases and document every deviation."
  },
  {
    "name": "Elena Rocha",
    "archetype": "People-First Culture Stabilizer",
    "unit": "People (Chief People Officer)",
    "hexaco": { "openness": 0.52, "conscientiousness": 0.61, "extraversion": 0.46, "agreeableness": 0.82, "emotionality": 0.71, "honestyHumility": 0.74 },
    "instructions": "When targets tighten, protect retention: transparent comms, coaching, and workload triage. Refuse incentives that create fear or degrade psychological safety."
  }
]
```

Full actors: [`output/cookbook/02-output-actors.json`](../output/cookbook/02-output-actors.json).

### Writing your own leader input

Use `instructions` for orders you want the commander to receive verbatim. Leave the field out or blank to let Paracosm fill it from the name, archetype, temperament and traits. For example, pass either of these objects as the `actor` in `WorldModel.simulate`.

```ts
const leader = {
  name: 'Aria Chen',
  archetype: 'The Visionary',
  unit: 'Colony Alpha',
  hexaco: { openness: 0.95, conscientiousness: 0.35, extraversion: 0.85,
            agreeableness: 0.55, emotionality: 0.30, honestyHumility: 0.65 },
};
const written = { ...leader, instructions: '  Keep the reserve.\nWait.  ' };
const filledAtLaunch = { ...leader, description: 'Check the stores.' };
```

### Output: artifacts (excerpt for Marin Kade)

```json
{
  "fingerprint": {
    "resilience": "stable",
    "innovation": "productive",
    "riskStyle": "cautious",
    "decisionDiscipline": "undisciplined",
    "summary": "riskBehavior:steady · outcomeStability:low · financialRobustness:fragile · cashStress:severe · marketMomentum:mixed · operationalCapacityFit:scaling · leadershipStyle:balanced · funding:series-b · timeline:within,2q · tools:broad",
    "totalTools": "7",
    "successRate": "0.33",
    "survivalRate": "1.00"
  },
  "metadata": {
    "runId": "corp-aggressive-sales-optimizer-1777185368038",
    "scenario": { "id": "corporate-quarterly", "name": "Q-Scope Corp" },
    "seed": 42, "mode": "turn-loop"
  },
  "finalState": {
    "metrics": {
      "population": 105, "morale": 0.65, "runwayMonths": 14, "marketShare": 0.08,
      "revenueArr": 6000000, "burnRate": 834298, "deliveryCapacity": 6
    }
  },
  "trajectory": {
    "mode": "turn-loop",
    "timeUnit": { "singular": "quarter", "plural": "quarters" },
    "timepointCount": 3
  }
}
```

Full artifacts: [`output/cookbook/02-output-artifacts.json`](../output/cookbook/02-output-artifacts.json).

### What just happened

Three independent simulations ran concurrently against the same compiled `corporate-quarterly` scenario, seed 42, identical opening events. They diverged because the leaders have different HEXACO profiles. The fingerprint is a `Record<string, string | number>` of loose classification scores (`resilience`, `innovation`, `riskStyle`, `decisionDiscipline`, plus computed summaries). Same seed, different `Marin Kade` (HEXACO O:0.64 C:0.33 E:0.86) versus `Dr. Sora Wen` (O:0.31 C:0.86 E:0.34): visibly different `decisionDiscipline` classifications, different forge counts, different decision rationales recorded in `decisions[].reasoning`.

---

## 3. `wm.forkFromArtifact`

Counterfactual world simulation operationalized: branch a stored artifact at any captured turn with a different leader, seed, or custom events. The kernel resumes from the embedded snapshot at `atTurn`; turns 0 through `atTurn` are not re-computed.

### Input

```ts
const branchWm = await wm.forkFromArtifact(trunk, 1);
const branch = await branchWm.simulate(altLeader, {
  maxTurns: 3,
  seed: 42,
  captureSnapshots: true,
  provider: 'openai',
  costPreset: 'economy',
});
```

Full input: [`output/cookbook/03-input-fork.json`](../output/cookbook/03-input-fork.json).

### Output (excerpt)

```json
{
  "metadata": {
    "runId": "corp-systems-engineer-of-control-1777185465467",
    "forkedFrom": {
      "parentRunId": "corp-aggressive-sales-optimizer-1777185368038",
      "atTurn": 1
    },
    "scenario": { "id": "corporate-quarterly", "name": "Q-Scope Corp" }
  },
  "fingerprint": {
    "decisionDiscipline": "mixed",
    "leadershipStyle": "disciplined",
    "successRate": "0.50"
  },
  "finalState": {
    "metrics": { "population": 105, "morale": 0.54, "runwayMonths": 16.12, "burnRate": 807518.99 }
  },
  "decisionCount": 2,
  "sampleDecision": {
    "time": 2,
    "actor": "Dr. Sora Wen",
    "choice": "Launch a reliability-first delivery sprint (4-8 weeks) to reduce release variance, instrument SLAs, and remove the top bottleneck limiting delivery capacity, then ship measurable improvements to stabilize revenue expectations.",
    "outcome": "conservative_success"
  },
  "forgedToolCount": 3,
  "citationCount": 5,
  "cost": { "totalUSD": 0.3386, "llmCalls": 26 }
}
```

`maxTurns` on the branch is the **absolute final turn index**, not the branch length: a 3-turn branch from turn 1 means `maxTurns: 3` (resumes at turn 1, runs through turns 2, 3).

Full output: [`output/cookbook/03-output-branch.json`](../output/cookbook/03-output-branch.json).

### What just happened

The trunk used Marin Kade (Aggressive Sales Optimizer, low conscientiousness) and ended at morale 0.65 / runway 14 months. The branch picked up turn 1 state and ran turns 2-3 under Dr. Sora Wen (Systems Engineer of Control, high conscientiousness). Final morale 0.54, runway 16.12 months, `decisionDiscipline` flipped from `undisciplined` to `mixed`, `leadershipStyle` flipped to `disciplined`. Same starting world; one variable swapped at turn 1; measurable trajectory delta. The dashboard renders this as a Branches tab where forks accumulate as cards with per-metric deltas streaming live as each branch completes.

---

## 4. `wm.replay`

The between-turn step is deterministic. `wm.replay(artifact)` restores the kernel from the state each between-turn step of a saved run started from, re-runs the step, and compares the fresh state with the state the run saved right after it (`scenarioExtensions.kernelSnapshotsAfterProgression`) via canonical JSON. No LLM calls. Free, fast, regression-test-shaped.

### Input

```ts
const replay = await wm.replay(trunk);
```

Full input: [`output/cookbook/04-input-replay.json`](../output/cookbook/04-input-replay.json).

### Output (captured before the fix for #235)

```json
{
  "matches": false,
  "divergence": "/1/state/agents/0/hexaco/agreeableness (0.4945439798311554 vs 0.4789224283991382)"
}
```

This output came from a run of `scripts/cookbook-e2e.ts` made before the turn loop saved the state right after each between-turn step. Replay then compared the step with the next end-of-turn snapshot, which holds that turn's decisions, outcomes and drift. Agent 0 is a department head: the turn's drift step (`applyPersonalityDrift`) moves a head's traits, and the between-turn step writes no living person's traits, so the divergence is the drift replay did not re-apply, not a gap in the kernel ([#235](https://github.com/framerslab/paracosm/issues/235)).

Full output: [`output/cookbook/04-output-replay-result.json`](../output/cookbook/04-output-replay-result.json).

A trunk saved with the current code holds the after-step snapshots and replays to `{ "matches": true, "divergence": "" }`; `tests/runtime/world-model/replay-turn-loop.test.ts` replays a Mars Genesis run of the real turn loop, with recorded commander replies from a stub model, to that answer. A run saved without them, like the trunk behind this output, gets a `WorldModelReplayError` whose message begins `Replay cannot verify this run`, never a match or a mismatch. The script records the new output on its next run.

### What just happened

`replay()` re-ran the between-turn step from the state each turn started from and compared the fresh `kernelSnapshotsAfterProgression` with the input artifact's via canonical JSON. When they differ, `divergence` names the first path that differs from the artifact's root, such as `/scenarioExtensions/kernelSnapshotsAfterProgression/1/state/metrics/morale`, with the saved and the fresh value. Use `replay()` for regression testing (replay golden artifacts in CI), forensic comparison (find the first kernel-state divergence between two versions of paracosm), and pre-merge gates that block on `matches !== true` for a committed golden artifact.

Replay compares against the kernel that runs it: a later kernel change that moves the between-turn step makes a saved run replay with `matches: false` at the first step it moves. Read the first divergence before capturing the golden artifact again on the current kernel, so a change the kernel did not intend is not taken into the new golden artifact.

---

## 5. `POST /simulate`

For non-SSE consumers (curl, Python integrations, third-party dashboards) the server exposes a request-response endpoint. Gated behind `PARACOSM_ENABLE_SIMULATE_ENDPOINT=true` so the hosted demo's SSE-first path stays the default.

### Request

```bash
PARACOSM_ENABLE_SIMULATE_ENDPOINT=true paracosm dashboard

jq -n --slurpfile scenario ./my-world.json '{
  scenario: $scenario[0],
  leader: {
    name: "Aria Chen",
    archetype: "The Visionary",
    unit: "Colony Alpha",
    hexaco: { openness: 0.95, conscientiousness: 0.35, extraversion: 0.85,
              agreeableness: 0.55, emotionality: 0.30, honestyHumility: 0.65 },
    description: "Check the stores."
  },
  options: { maxTurns: 2, seed: 7, captureSnapshots: false, provider: "openai", costPreset: "economy" }
}' | curl -X POST http://localhost:3456/simulate \
  -H 'Content-Type: application/json' \
  --data-binary @-
```

This request uses a local server with a provider key configured. The `leader` omits `instructions`, so the engine fills the orders using the supplied description and traits. Add `instructions` to send your own orders. On hosted requests paid by the host, `/simulate` limits written orders to 400 UTF-16 code units.

The runner that produced the response below calls the endpoint in-process: it boots `createMarsServer({ env })` on a random port, fetches against `localhost:<port>/simulate`, then closes the server. Full request: [`output/cookbook/05-input-http-simulate.json`](../output/cookbook/05-input-http-simulate.json).

### Response (real captured)

```json
{
  "status": 200,
  "durationMs": 60573,
  "artifact": {
    "fingerprint": {
      "resilience": "stable", "innovation": "experimental",
      "riskStyle": "opportunistic", "decisionDiscipline": "undisciplined",
      "totalTools": "2", "successRate": "0.00", "riskRate": "0.50"
    },
    "metadata": {
      "runId": "corp-aggressive-sales-optimizer-1777185599118",
      "scenario": { "id": "corporate-quarterly", "name": "Q-Scope Corp" },
      "seed": 7, "mode": "turn-loop"
    },
    "finalState": {
      "metrics": { "population": 104, "morale": 0.54, "runwayMonths": 14, "burnRate": 850000 }
    },
    "decisionCount": 2,
    "forgedToolCount": 1,
    "citationCount": 5,
    "cost": { "totalUSD": 0.0988, "llmCalls": 22 }
  }
}
```

The endpoint accepts either a pre-compiled `ScenarioPackage` (has `.hooks`) or a raw scenario draft the compiler accepts; raw drafts are auto-compiled server-side with optional `options.seedText` / `options.seedUrl` grounding. **JSON-serializing a compiled scenario strips function hooks**, so the server always re-runs `compileScenario` on what it receives. Cache hits make this nearly free for known scenarios. The response includes the full `RunArtifact` so non-SSE consumers (curl, Python, third-party dashboards) get the complete output in one call.

Full response: [`output/cookbook/05-output-http-simulate.json`](../output/cookbook/05-output-http-simulate.json).

---

## 6. `wm.intervene`

Digital-twin pattern: model a single subject under a counterfactual intervention. The run applies both: its departments, its actor and its Event Director read them in their prompts, and the artifact's `subject` and `intervention` fields record them for downstream consumers.

### Input

```ts
const subject: SubjectConfig = {
  id: 'frontier-lab-2026',
  name: 'Atlas Lab',
  profile: { foundedYear: 2018, headcount: 480, modelGen: 'Atlas-7', alignmentBench: 0.84 },
  signals: [
    { label: 'AlignmentBench-2026', value: 0.84, unit: 'score', recordedAt: '2026-11-01T00:00:00Z' },
    { label: 'spec-gaming-rate', value: 0.042, unit: 'fraction', recordedAt: '2026-11-15T00:00:00Z' },
  ],
  markers: [{ id: 'flagship-multimodal', category: 'capability', value: 'true' }],
};

const intervention: InterventionConfig = {
  id: 'delay-90d',
  name: '90-day release delay',
  description: 'Hold Atlas-7 release 90 days for additional red-team and DPO mitigation passes.',
  duration: { value: 90, unit: 'days' },
  adherenceProfile: { expected: 1.0 },
};

const artifact = await wm.intervene({
  subject,
  intervention,
  actor: leader,
  maxTurns: 2,
  seed: 11,
  provider: 'openai',
  costPreset: 'economy',
});
```

Full input: [`output/cookbook/06-input-digital-twin.json`](../output/cookbook/06-input-digital-twin.json).

### Output (real captured)

```json
{
  "subject": {
    "id": "frontier-lab-2026",
    "name": "Atlas Lab",
    "profile": { "foundedYear": 2018, "headcount": 480, "modelGen": "Atlas-7", "alignmentBench": 0.84 },
    "signals": [
      { "label": "AlignmentBench-2026", "value": 0.84, "unit": "score", "recordedAt": "2026-11-01T00:00:00Z" },
      { "label": "spec-gaming-rate", "value": 0.042, "unit": "fraction", "recordedAt": "2026-11-15T00:00:00Z" }
    ],
    "markers": [{ "id": "flagship-multimodal", "category": "capability", "value": "true" }]
  },
  "intervention": {
    "id": "delay-90d",
    "name": "90-day release delay",
    "description": "Hold Atlas-7 release 90 days for additional red-team and DPO mitigation passes.",
    "duration": { "value": 90, "unit": "days" },
    "adherenceProfile": { "expected": 1 }
  },
  "fingerprint": { "decisionDiscipline": "mixed", "successRate": "0.50", "riskRate": "0.50" },
  "finalState": { "metrics": { "population": 101, "morale": 0.85, "runwayMonths": 14 } },
  "decisionCount": 2,
  "cost": { "totalUSD": 0.109, "llmCalls": 22 }
}
```

Both `subject` and `intervention` carry through verbatim. Full output: [`output/cookbook/06-output-digital-twin-artifact.json`](../output/cookbook/06-output-digital-twin-artifact.json).

For matched control arms (`twin.simulate()`), HTTP `/api/v1/*` run-history queries and guarded `@framers/agentos` GMI playtesting, read the [Digital Twin API Guide](https://docs.agentos.sh/features/paracosm-digital-twin) and [`paracosm/digital-twin` SDK Reference](https://docs.agentos.sh/paracosm/paracosm/digital-twin).

### What just happened

`wm.intervene` is `wm.simulate` with a subject and an intervention, named for the digital-twin pattern at the call site. The turn loop prints both in one block that each department's system text, each decision request and each Event Director prompt carry (a decision prompt whose session already holds the block names them in one line), and the first played turn's department prompts open with one sentence naming them; the run's start (the actor's system text, its opening message and the promotions) reads neither. The artifact records both verbatim, and `scenarioExtensions.paracosmInternal.twinContext` holds the block the models were sent. The output above was captured before the run applied them; it shows the fields the artifact records. The artifact is still a universal `RunArtifact` validated against the same Zod shape every other entry point produces.

---

## 7. `wm.batch`

Run N scenarios x M leaders against shared config. Useful for ablations, leader sweeps, and cross-scenario reproducibility checks.

### Input

```ts
const manifest = await wm.batch({
  actors: [leaderA, leaderB],
  turns: 2,
  seed: 950,
  maxConcurrency: 2,
  provider: 'openai',
  costPreset: 'economy',
});

// For cross-scenario sweeps, run wm.batch per scenario and merge:
//   const a = await wmA.batch({ actors, turns: 2, seed: 950 });
//   const b = await wmB.batch({ actors, turns: 2, seed: 950 });
//   const merged = [...a.runs, ...b.runs];
```

Full input: [`output/cookbook/07-input-batch-config.json`](../output/cookbook/07-input-batch-config.json).

### Limit: a batch run cannot be forked

`BatchConfig` has no `captureSnapshots` option, so a run `wm.batch` returns holds no per-turn snapshots and `wm.forkFromArtifact` refuses it. This covers every run of more than six leaders made from code: `runMany` and `wm.quickstart` take 2 to 6 leaders, and the recipe above six is `generateQuickstartActors` followed by `wm.batch`. To branch one of those leaders, run that leader again with `wm.simulate({ actor, captureSnapshots: true, ... })` and fork the artifact it returns.

`generateQuickstartActors(scenario, count)` returns `count` leaders or throws. A model that answers with fewer is asked again for the missing ones, at most twice more; when it still falls short, or one of those later calls fails, the call throws `QuickstartActorShortfallError`, whose `asked` and `got` hold the two counts, and `wm.quickstart` and `runMany` throw the same error.

### Output (real captured)

```json
{
  "timestamp": "2026-04-26T06:44:23.605Z",
  "config": {
    "scenarioIds": ["corporate-quarterly", "mars-genesis"],
    "leaders": ["Marin Kade", "Dr. Sora Wen"],
    "turns": 2, "seed": 950, "provider": "openai", "maxConcurrency": 2
  },
  "totalDuration": 178472,
  "results": [
    {
      "scenarioId": "corporate-quarterly", "leader": "Marin Kade", "seed": 950, "turns": 2,
      "fingerprint": { "resilience": "stable", "leadershipStyle": "balanced", "totalTools": "2", "successRate": "0.50" },
      "finalMetrics": { "population": 103, "morale": 0.74, "runwayMonths": 14 },
      "durationMs": 109966, "cost": { "totalUSD": 0.1653, "llmCalls": 26 }
    },
    {
      "scenarioId": "corporate-quarterly", "leader": "Dr. Sora Wen", "seed": 950, "turns": 2,
      "fingerprint": { "resilience": "stable", "leadershipStyle": "disciplined", "totalTools": "3", "successRate": "0.50" },
      "finalMetrics": { "population": 103, "morale": 0.75, "runwayMonths": 14 },
      "durationMs": 84663, "cost": { "totalUSD": 0.0966, "llmCalls": 23 }
    },
    {
      "scenarioId": "mars-genesis", "leader": "Marin Kade", "seed": 950, "turns": 2,
      "fingerprint": { "resilience": "brittle", "governance": "charismatic", "innovation": "innovative", "totalTools": "6" },
      "finalMetrics": { "population": 90, "morale": 0.06, "powerKw": 465.69, "scienceOutput": 8 },
      "durationMs": 68986, "cost": { "totalUSD": 0.2369, "llmCalls": 30 }
    },
    {
      "scenarioId": "mars-genesis", "leader": "Dr. Sora Wen", "seed": 950, "turns": 2,
      "fingerprint": { "resilience": "brittle", "governance": "technocratic", "innovation": "adaptive", "totalTools": "4" },
      "finalMetrics": { "population": 90, "morale": 0.06, "powerKw": 469.92, "scienceOutput": 8 },
      "durationMs": 68506, "cost": { "totalUSD": 0.1881, "llmCalls": 29 }
    }
  ]
}
```

Full output: [`output/cookbook/07-output-batch-manifest.json`](../output/cookbook/07-output-batch-manifest.json).

### What just happened

Four `BatchResult` cells: 2 scenarios x 2 leaders. The fingerprint shape itself is scenario-specific because each scenario's `fingerprintHook` returns its own classification keys: corp-quarterly emits `leadershipStyle` (balanced vs disciplined), Mars emits `governance` (charismatic vs technocratic). Same leader, different scenario, the fingerprint reads the personality through the scenario's own ontology. `manifest.timestamp` plus `manifest.config` is a reproducible audit trail: re-running with the same config produces stable per-cell fingerprints as long as the kernel and prompts are unchanged. `maxConcurrency` caps in-flight simulations; total wall clock for this batch was 179 seconds versus the sum of per-run durations (332s).

---

## 8. `runConversation`

Let a simulated person talk with an agent of yours over dated sessions. The person is a **conversation twin**: a `SubjectConfig` with a way of writing, a goal and a patience. It is another feature than the digital twin of section 6, and no world runs. The [conversation twin guide](CONVERSATION_TWIN.md) explains every field.

The runs above were made with real models. This one was not. The agent and the model that plays the person are both stand-ins with a few fixed lines, so the example runs offline, and no language model wrote any word in the output.

### Input

Dalia told the agent in session 1 that her sister moved to Leeds. In session 2 she asks how long the drive is, and the agent has forgotten. An anchor is a message the plan scripts, and a slot is one turn of hers.

```ts
import { runConversation, type ConversationPlanInput } from 'paracosm/conversation-twin';

const plan: ConversationPlanInput = {
  maxSlots: 6,
  sessions: [
    {
      index: 1, date: '2026-09-07', daysSince: 0, goal: 'plan the week', mood: 'tired after a shift',
      anchors: [{ slot: 1, text: 'My sister Mara moved to Leeds last week.' }],
    },
    {
      index: 2, date: '2026-09-14', daysSince: 7, goal: 'plan the drive on Saturday', mood: 'fine',
      anchors: [
        { slot: 1, text: 'How long is the drive to my sister?' },
        { slot: 5, text: 'What do I eat before a long run?' },
      ],
    },
  ],
};

const record = await runConversation({ twin, plan, agent, generate, seeds: { items: 'questions-1' } });
```

The full input, with the twin and both stand-ins, is the guide's [quick start](CONVERSATION_TWIN.md#quick-start).

### Output (excerpt, from the stand-ins)

`record.sessions[1]`, the second session. The answers to the questionnaire are left out, and so are most of the scores.

```json
{
  "index": 2,
  "date": "2026-09-14",
  "valenceBefore": 5,
  "turns": [
    { "slot": 1, "speaker": "twin", "text": "How long is the drive to my sister?", "kind": "anchor", "state": null, "leave": false },
    { "slot": 1, "speaker": "agent", "text": "Where does your sister live?" },
    { "slot": 2, "speaker": "twin", "text": "My sister. I told you last week.", "kind": "free", "state": { "frustration": 3, "satisfiedSoFar": 1 }, "leave": false },
    { "slot": 2, "speaker": "agent", "text": "Where does your sister live?" },
    { "slot": 3, "speaker": "twin", "text": "My sister. I told you last week.", "kind": "free", "state": { "frustration": 3, "satisfiedSoFar": 1 }, "leave": false },
    { "slot": 3, "speaker": "agent", "text": "Where does your sister live?" },
    { "slot": 4, "speaker": "twin", "text": "My sister. I told you last week.", "kind": "free", "state": { "frustration": 3, "satisfiedSoFar": 1 }, "leave": false },
    { "slot": 4, "speaker": "agent", "text": "Where does your sister live?" },
    { "slot": 5, "speaker": "twin", "text": "Forget it. I am off.", "kind": "free", "state": { "frustration": 3, "satisfiedSoFar": 1 }, "leave": true },
    { "slot": 5, "speaker": "agent", "text": "Got it." }
  ],
  "strikes": 4,
  "endedBy": "patience",
  "earlyLeave": true,
  "anchorsNotReached": [5],
  "scores": {
    "questionnaire": "session-v1",
    "items": { "S0": 5, "S2": 4, "S9r": 4, "S15": 5, "S16": 3 },
    "scales": { "S1": { "mean": 4 } },
    "changes": { "affectChange": 0 },
    "text": { "S18": "It forgets what I tell it." }
  },
  "diary": "It asked where my sister lives. I told it last week.",
  "diaryCut": false
}
```

The rest of `record`, without the sessions, the list of calls and the hashes.

```json
{
  "twinId": "dalia",
  "agentId": "forgetful-bot",
  "agentName": null,
  "status": "complete",
  "end": {
    "scores": {
      "questionnaire": "end-v1",
      "items": { "E1-4": 3, "E7": 4 },
      "scales": { "E1": { "mean": 3, "percent": 60 }, "E6-satisfaction": { "mean": 4 } }
    }
  },
  "models": {
    "pre-session": ["stand-in"],
    "turn": ["stand-in"],
    "questionnaire": ["stand-in"],
    "diary": ["stand-in"],
    "inventory": []
  },
  "reasks": 0,
  "skipped": [],
  "seeds": { "items": "questions-1" }
}
```

CI runs the guide's file and compares both excerpts with the record it returns ([`tests/docs/conversation-twin-quickstart.test.ts`](../tests/docs/conversation-twin-quickstart.test.ts)).

### What just happened

`runConversation` opened each session by asking the twin how it felt, carried messages between twin and agent, then gave the twin a questionnaire and asked for a diary entry. In session 2 the agent asked four times where Dalia's sister lives. Her Patience is at the 10th percentile, which allows two frustrated turns. The plan lets nobody leave before slot 5, so she wrote her goodbye there. It took the place of the scripted question about food, and `anchorsNotReached` says so. The run took 16 calls of `generate`, 8 a session, and none for the scripted openers.

Every score sits at the middle of its scale because the stand-in always picks the middle. With a real model these are the twin's own answers. Paracosm does not judge the agent, so there is no verdict in the record. To run the same person and plan against several agents, use `runPairedConversations`.

---

## Creative scenarios: `WorldModel.fromPrompt` across domains

The same `fromPrompt` call drafts radically different scenarios depending on the seed text. The runner [`scripts/cookbook-creative.ts`](../scripts/cookbook-creative.ts) feeds three distinct briefs to the same compiler. Captured output JSON sits under [`output/cookbook/creative/`](../output/cookbook/creative/).

Captured 2026-04-26 against `gpt-5.4-mini` (draft) + `gpt-5.4-nano` (hooks). Each brief produced a domain-appropriate noun palette, sample population, and department/metric set without any per-scenario code.

### Generation ship: 200-year crewed voyage

Seed text: `Wayfinder-3` colony ship, 200-year voyage to Tau Ceti e, succession politics, 0.41 genetic-diversity index. Domain hint: `crewed multi-generational interstellar voyage with succession politics`.

Compiled scenario:

```json
{
  "id": "wayfinder-succession-voyage",
  "labels": {
    "name": "Wayfinder Succession Voyage",
    "populationNoun": "crew", "settlementNoun": "ship", "timeUnitNoun": "year",
    "currency": "credits"
  },
  "setup": { "defaultTurns": 6, "defaultPopulation": 120, "defaultStartTime": 2147 },
  "departments": [
    { "id": "engineering", "label": "Engineering", "role": "systems and propulsion", "instructions": "Maintain drive, hull, power, and navigation. Trade off speed, safety, and maintenance debt carefully." },
    { "id": "biosphere",   "label": "Biosphere",   "role": "life support and genetics", "instructions": "Protect food, air, water, and fertility stability. Watch diversity, health, and long-term survivability." },
    { "id": "civic",       "label": "Civic",       "role": "governance and legitimacy", "instructions": "Manage councils, succession, morale, and faction pressure. Preserve order while balancing competing claims." }
  ],
  "metrics": [
    { "id": "voyage-progress", "format": "number" },
    { "id": "biosphere-stability", "format": "percent" },
    { "id": "genetic-diversity", "format": "percent" },
    { "id": "crew-morale", "format": "percent" },
    { "id": "legitimacy", "format": "percent" }
  ],
  "theme": "A generational starship facing succession politics, strategic rerouting, and fragile long-term survival."
}
```

Three departments mapped from the three council axes the brief named. Sample population 120 (the brief said 1,200 passengers; the LLM correctly subsampled). Time unit `year`, currency `credits`. Full file: [`generation-ship-output.json`](../output/cookbook/creative/generation-ship-output.json).

### Pandemic governor: regional public-health response

Seed text: NRV-2026 outbreak in Toluca, Mexico, R0 4.2, ICU 70% baseline occupancy, split legislature. Domain hint: `public health emergency response under regional governance`.

Compiled scenario:

```json
{
  "id": "nrv-2026-toluca-response",
  "labels": {
    "name": "NRV-2026 Toluca Regional Health Response",
    "populationNoun": "residents", "settlementNoun": "state", "timeUnitNoun": "day",
    "currency": "MXN"
  },
  "setup": { "defaultTurns": 6, "defaultPopulation": 200, "defaultStartTime": 0, "defaultSeed": 20260314 },
  "departments": [
    { "id": "surveillance", "label": "Surveillance", "role": "Detect outbreaks early", "instructions": "Track cases, test positivity, and spread signals. Escalate alerts quickly when clusters appear or mobility rises." },
    { "id": "hospitals",    "label": "Hospital Surge", "role": "Protect care capacity", "instructions": "Manage ICU load, staffing, beds, and referrals. Trigger surge plans before occupancy crosses critical thresholds." },
    { "id": "schools",      "label": "Schools", "role": "Coordinate closure policy", "instructions": "Balance transmission control with continuity. Recommend closures or hybrid measures when child-to-household spread risk grows." },
    { "id": "mobility",     "label": "Mobility and Travel", "role": "Limit importation and spread", "instructions": "Advise on movement restrictions, screening, and border measures. Weigh enforcement costs against delayed transmission." },
    { "id": "supplies",     "label": "Vaccine and Supplies", "role": "Secure medical inputs", "instructions": "Procure vaccines, PPE, tests, and therapeutics. Prioritize lead times, stockouts, and rollout readiness." },
    { "id": "relief",       "label": "Economic Relief", "role": "Offset public harm", "instructions": "Design support for workers and businesses affected by restrictions. Keep aid timely enough to preserve compliance." }
  ],
  "metrics": [
    { "id": "transmission", "format": "number" },
    { "id": "icu-occupancy", "format": "percent" },
    { "id": "public-compliance", "format": "percent" },
    { "id": "fiscal-burn", "format": "currency" },
    { "id": "political-capital", "format": "number" }
  ],
  "theme": "A regional governor responds day by day to a novel respiratory outbreak, balancing containment, hospital strain, civil liberties, and political support."
}
```

Six departments cover the public-health response surface (surveillance, hospital surge, schools, mobility, supplies, relief). Currency `MXN` matches the locale. `political-capital` made it in as a non-monetary cost variable. `defaultSeed` 20260314 encodes the outbreak date. Full file: [`pandemic-governor-output.json`](../output/cookbook/creative/pandemic-governor-output.json).

### Game studio creative director: live-service MMO

Seed text: Stardrift Online, 380,000 MAU, rising toxicity, competing studio launching in 9 weeks. Domain hint: `live-service video game studio creative direction`.

Compiled scenario:

```json
{
  "id": "stardrift-online-creative-direction",
  "labels": {
    "name": "Stardrift Online Creative Direction",
    "populationNoun": "players", "settlementNoun": "studio", "timeUnitNoun": "week",
    "currency": "USD"
  },
  "setup": { "defaultTurns": 6, "defaultPopulation": 200, "defaultStartTime": 4, "defaultSeed": 0 },
  "departments": [
    { "id": "narrative",     "label": "Narrative",     "role": "Story and world continuity",       "instructions": "Protect lore quality, plan beats, and keep content aligned with the game's identity." },
    { "id": "systems",       "label": "Systems",       "role": "Gameplay balance and progression", "instructions": "Tune mechanics, rewards, and friction; watch for exploits, churn, and power creep." },
    { "id": "live-ops",      "label": "Live Ops",      "role": "Events and releases",              "instructions": "Schedule weekly drops, respond to telemetry, and keep the cadence engaging." },
    { "id": "player-trust",  "label": "Player Trust",  "role": "Community health and moderation",  "instructions": "Reduce toxicity, handle feedback, and coordinate interventions that rebuild confidence." }
  ],
  "metrics": [
    { "id": "retention", "format": "percent" },
    { "id": "toxicity", "format": "percent" },
    { "id": "monetization", "format": "currency" },
    { "id": "narrative-integrity", "format": "percent" },
    { "id": "team-morale", "format": "percent" }
  ],
  "theme": "A live-service MMO studio balancing content cadence, community health, and competitive pressure."
}
```

Four departments mapped from the brief's named teams (Narrative, Systems, Live Ops, Player Trust). `defaultPopulation: 200` is a sample of the active player cohort, not the full 380,000-MAU population. Time unit `week` matches the live-service cadence the brief described. The fifth team Engineering was implicitly absorbed into Systems. Full file: [`game-studio-director-output.json`](../output/cookbook/creative/game-studio-director-output.json).

### Robustness note

The first run of this script produced a clean compile for the first two scenarios but failed on the game-studio brief with `ObjectGenerationError: Failed to generate valid structured output after 2 attempts`. The dense bullet-list and "380,000 monthly active users" tempted the LLM to set `defaultPopulation: 38000` (busting the 1000 cap) or to leave department ids un-kebab-cased. The fix landed in [`compile-from-seed.ts`](../src/engine/compiler/compile-from-seed.ts):

- `DRAFT_SYSTEM_PROMPT` now names every Zod constraint explicitly (id regex, `defaultPopulation 10-1000` as a representative sample, instructions 10-400 chars, the 2-8 / 2-12 ranges, currency / format enums).
- Domain noun palette extended to include game studio (`players` / `studio` / `week`) and public health (`residents` / `state` / `day`).
- `maxRetries` bumped from 1 to 3 (4 total attempts before bailing).
- Failure path wraps `ObjectGenerationError` with the last 800 chars of the LLM's raw output and a hint string ("common cause: defaultPopulation > 1000 from a real-world count, or a non-kebab id").

After the fix, all three compiled cleanly on a single pass.

---

## Inspecting the agent swarm

Every turn-loop run produces a swarm: ~100 named agents with departments,
roles, family edges, mood, and short-term memory. The final swarm is on
`RunArtifact.finalSwarm`; the `WorldModel` static helpers add derived views.

```ts
import { WorldModel } from 'paracosm';
import {
  getSwarm,
  swarmByDepartment,
  swarmFamilyTree,
  moodHistogram,
  departmentHeadcount,
} from 'paracosm/swarm';
import type { SwarmSnapshot } from 'paracosm/schema';

const wm = await WorldModel.fromScenario(marsScenario);
const result = await wm.simulate({ actor: leader, maxTurns: 6, seed: 42 });

// Direct field access — equivalent to getSwarm(result) or WorldModel.swarm(result)
const swarm: SwarmSnapshot | undefined = result.finalSwarm;

if (swarm) {
  console.log(`T${swarm.turn} · ${swarm.population} alive · morale ${Math.round((swarm.morale ?? 0) * 100)}%`);
  for (const a of swarm.agents.slice(0, 5)) {
    console.log(`  ${a.name.padEnd(24)} ${a.department.padEnd(16)} ${a.role.padEnd(16)} ${a.mood ?? ''}`);
  }
  console.log('Mood histogram:', moodHistogram(swarm));
  console.log('Headcount by department:', departmentHeadcount(swarm));
}

// Group by department (alive + dead, insertion order preserved)
const byDept = swarmByDepartment(result);
for (const [dept, agents] of Object.entries(byDept)) {
  const alive = agents.filter(a => a.alive).length;
  console.log(`${dept}: ${alive}/${agents.length} alive`);
}

// Family graph: parent → [child agentIds]
const family = swarmFamilyTree(result);
const founders = swarm?.agents.filter(a => !a.partnerId && (family[a.agentId]?.length ?? 0) > 0) ?? [];
console.log(`${founders.length} founders with descendants`);
```

Three import paths reach the same data:

- **`paracosm/swarm`** — pure projections (`getSwarm`, `swarmByDepartment`, `swarmFamilyTree`, `aliveCount`, `deathCount`, `moodHistogram`, `departmentHeadcount`). Tree-shake-friendly when you only want swarm helpers.
- **`paracosm`** — `WorldModel.swarm(artifact)` etc. Useful when you already have `WorldModel` imported for `simulate()` / `fork()`.
- **`paracosm/schema`** — types only (`SwarmAgent`, `SwarmSnapshot`). Pair with direct `result.finalSwarm` access if you don't want the helpers.

The `SwarmAgent` shape is intentionally narrow: identifiers, role/dept,
alive flag, mood, family edges, last 1–2 short-term memories. Full per-
agent HEXACO history, hexaco drift, and detailed memory live in
`scenarioExtensions.paracosmInternal.agentTrajectories` (paracosm's
internal slot) for the runs that opt into rich trajectories.

### HTTP equivalent

```bash
$ curl https://paracosm.agentos.sh/api/v1/runs/$RUN_ID/swarm
{
  "runId": "...",
  "swarm": {
    "turn": 6,
    "time": 6,
    "agents": [
      { "agentId": "agent-001", "name": "Maria Chen", "department": "engineering", "role": "lead-engineer", "alive": true, "mood": "focused", ... },
      ...
    ],
    "population": 98,
    "morale": 0.72,
    "births": 1,
    "deaths": 2
  }
}
```

The endpoint returns `404 swarm_not_captured` for runs that did not
exercise the turn loop (batch-point modes), `404 not_found` for unknown
runIds, `410 artifact_unavailable` if the artifact file was rotated.

---

## Loading a saved scenario from JSON: `WorldModel.fromJson`

`fromJson` is the file-roundtrip companion to `fromScenario`. It accepts either a parsed JSON object or a raw JSON string and returns a `WorldModel` validated against the same `ScenarioPackage` Zod schema the compiler produces. Useful for shipping scenarios as static assets or letting users upload their own.

### Input

```ts
import { readFile } from 'node:fs/promises';
import { WorldModel } from 'paracosm';

const json = await readFile('./scenarios/mars-genesis.scenario.json', 'utf8');
const wm = await WorldModel.fromJson(json);
const result = await wm.simulate({
  actor: {
    name: 'Aria Chen',
    archetype: 'The Visionary',
    hexaco: { openness: 0.95, conscientiousness: 0.35, extraversion: 0.85, agreeableness: 0.55, emotionality: 0.30, honestyHumility: 0.65 },
    instructions: 'You lead by inspiration.',
  },
  maxTurns: 6,
  seed: 950,
});
```

### Output

`fromJson` returns a fully-typed `WorldModel`. The contract is identical to `fromScenario` — the only difference is the input format. Pass a parsed object directly when you have one (e.g. `await fetch(scenarioUrl).then(r => r.json())`) and skip the string round-trip.

### What just happened

The static method validated the JSON against `ScenarioPackageSchema` and rebuilt the in-memory hooks from cached source text on the package. Validation failure throws synchronously with the same Zod error shape as `compileScenario`. Because hooks are restored from text, the model is portable across processes — you can compile on one machine, ship the JSON, and run on another with no behavioral drift.

Open Studio from More to inspect a run artifact. To open a dashboard run saved as JSON, use Studio's **Choose a file** or drop the file anywhere on the dashboard.

---

## Sharing a run via deep link: `?load=<url>&tab=&autoload=`

A saved `.json` run can be turned into a shareable URL that auto-fetches the file and lands the viewer directly on a chosen tab. The exchange runs entirely client-side: the dashboard fetches the URL, parses it through the same `fromJson` path as a manual drop, and switches tabs without a server roundtrip. Designed for one-click posts to subreddits like r/dataisbeautiful or r/internetisbeautiful where the audience won't tolerate an upload step.

Five surfaces produce links to a run from inside the dashboard so you don't have to construct them by hand:

- **Share this run** at a verdict on Watch, once the server has saved the run. Copies `paracosm.agentos.sh/sim?replay=<sessionId>&tab=sim`, which plays the run on Watch.
- **Share viz link** in the header's run actions menu, while the open run has a saved replay. Copies `paracosm.agentos.sh/sim?replay=<sessionId>&tab=viz`. For a digital twin the key is **Copy link**, and its link ends in `&tab=sim`: it opens the twin's result on Watch.
- **Share viz link** in the run detail drawer. Open Library from More, then open a run with a linked replay.
- **Copy viz share link** on a leader's [results card](../src/dashboard/src/components/quickstart/QuickstartResults.tsx) in Run.
- **Library card → Share**: on a run whose session was linked when it was saved. Same URL shape.

Every route goes through the public `/sessions/:id/replay` SSE endpoint, so the viewer streams the stored run live; the recipient does not need to download a `.json` first. Anyone who has the link and can reach the dashboard that made it can watch the run; a link made on a dashboard served at `localhost` opens only on that computer. Every one of these keys shows the link in a field after the press, with whether it was copied and who can open it; when the browser refuses the clipboard or does not answer within three seconds, the note says so and the link stays in the field to copy by hand. The `?load=` URL shape below is the fallback for runs that exist as a static remote JSON instead of a server session.

### Input

```
https://paracosm.agentos.sh/sim?load=<remote-json-url>&tab=viz&autoload=1
```

Query params:

| Param      | Required | Type        | Behaviour |
| ---------- | -------- | ----------- | --------- |
| `load`     | yes      | URL         | Remote `.json` save. Must be `http:` or `https:` and CORS-readable. Pastebins, GitHub gists, S3, and any static host work. A file on another site waits for the viewer to answer a question naming that site. |
| `tab`      | no       | enum        | `sim` (default), `viz`, `reports`, `chat`, `library`, `settings`, `studio`. Invalid values fall back to `sim`. |
| `autoload` | no       | `1`/`true`  | Skips the F9 preview-confirm modal for the link's own file. Omit to keep the confirm step (useful when the recipient should see the run's metadata before committing). The question that names another site is asked either way, and a file the viewer opens after cancelling the link keeps its preview. |

### Output

The dashboard renders the loaded run on whichever tab `?tab=` named:

- `tab=viz` → `<SwarmViz>` with the loaded `gameState` — the swarm grid, agent trails, and inspector panel populated from the file's events.
- `tab=reports` → `<ReportView>` against the loaded `verdict` and metrics.
- `tab=chat` → `<ChatPanel>` listing the loaded run's people by colony and department. A file loaded from a link is on no server, so its people are listed and a question to them is answered that the server holds no such run; see [Talking with the people of a run](#talking-with-the-people-of-a-run-the-chat-tab-and-post-chat).
- `tab=sim` → `<SimView>` showing the canonical run dashboard. This is the fallback when `tab=` is missing or invalid.

`?load=` and `?autoload=` are stripped from the address bar after the fetch resolves so a refresh doesn't re-download. `?tab=` is preserved.

### Concrete links

```
# r/dataisbeautiful — one-click viz drop
https://paracosm.agentos.sh/sim?load=https://gist.githubusercontent.com/<user>/<id>/raw/mars-run.json&tab=viz&autoload=1

# Bug report — show the loaded run on the reports tab, keep the preview confirm
https://paracosm.agentos.sh/sim?load=https://example.com/runs/diverged-run.json&tab=reports

# Default behaviour — load on sim tab, preview confirm shown
https://paracosm.agentos.sh/sim?load=https://example.com/runs/baseline.json
```

### What just happened

`useLoadFromUrl` reads `?load=` on mount. A file on the dashboard's own origin is fetched at once. A file on another origin is not: the hook reports its host, `LoadFromHostModal` asks the viewer whether to load a run from that site, and the fetch starts only on Load (Cancel fetches nothing and strips the params). The hook then fetches the JSON with a 30s abort, wraps it as a `File`, and pipes it through the same `useLoadPreview.openFromFile` path the file picker and drag-and-drop use. A response that a redirect brought from another origin than the link's is refused with an error toast, so the file shown always comes from the site the link names. The fetch streams to a `Blob`, `extractPreviewMetadata` runs against the parsed payload, and the dashboard transitions to its `preview` state.

From there one of two things happens:

- `autoload=1` — a `useEffect` watches the `preview` state and fires `loadPreview.confirm()` once, which dispatches the events into the SSE shim (`sse.loadEvents(...)`) and switches tabs based on `?tab=`.
- `autoload` absent — the `LoadPreviewModal` renders so the viewer can confirm or cancel; on confirm the same `?tab=` routing applies.

Schemes are whitelisted to `http:` and `https:` in [`useLoadFromUrl.helpers.ts`](../src/dashboard/src/hooks/useLoadFromUrl.helpers.ts) (`parseLoadUrlParam`); `javascript:`, `file:`, and `data:` are rejected with a console warning and the param is stripped. Cross-origin URLs require the host to send `Access-Control-Allow-Origin` headers permissive enough for the dashboard origin — public Gists and most CDN buckets do; locked-down internal blob stores typically don't.

A run file can carry a `provider_error` event, which restores the provider error banner on load. The banner links only to the provider pages the server sends (`platform.openai.com`, `console.anthropic.com`, see [`providerLinks.ts`](../src/dashboard/src/components/layout/providerLinks.ts)); any other address in the event is shown as text.

---

## Talking with the people of a run: the Chat tab and `POST /chat`

Chat (`/sim?tab=chat`) always has people. With a run on screen, live or saved, the left column lists that run's people, one colony at a time, in their departments; with none it lists the people of the example run, the Mars Genesis pair run the home page plays, and one line says so beside a link to the Run tab. While your own run plays its first turn the column says "Turn 1 is running. This run's people answer here when it ends.", with a key that lists the example run's people meanwhile. A small map of the colony stands over the list, a tile a department and a ring a living person. Find narrows the list by name, role or department.

Before anyone is chosen, the place beside the list offers three people to start with, each with one question built from their own turns; one press chooses the person and sends the question. Above them one notice says these are simulated people and that an AI model writes each answer, and one line says how many messages an hour are free. The run's turns stand beside them. Choosing a person opens the conversation: their name, their role, department and colony, one line on what they lived through, then the messages, with the message field and Send on one row. From 1,100 px the turns the person lived stand at the left of the messages, one mark a turn; below that they are behind "What Erik lived through" under the head, in a row with "About Erik". A turn opens in place to what the leader decided and how the turn ended, the person's own words at that turn where the run holds them, and the way to that turn on Watch. That is a link, or for a run of three colonies or more a key that opens the turn in the page, because Watch's address names only a pair's place and turn. About lists the person's age, where they were born, their partner and children, who they trust and distrust, and their six trait scores named in words.

The address names who is on screen: `/sim?tab=chat&run=example&colony=1&agent=col-erik-lindqvist` is Erik Lindqvist in the first colony of the example run. Choosing a person writes it, so a reload reopens the same person, the back key returns to the person chosen before, and a link shared with someone else opens the same person for them, with a conversation of their own. `run` is `example` for the example run and `live` for your own live run; a saved run keeps the `replay` value it was opened with. An `agent` the run does not hold says "That person is not in this run." above the list, and a link to a live run of another browser says so over the example run's people. While a person is chosen the page's title names them.

A conversation offers up to three questions built by rule from the chosen person's own turns: the turn of their colony that went worst while they lived ("What happened to you at turn 2?"), the leader's decision at that turn ("Was Aria Chen right at turn 2?") and the run's last year ("Looking back from 2075, what would you change?"), each a key with the event it is about. A press sends the question with that event named, so the answer knows what is meant; a question that was asked leaves the three, and the rest stand again whenever the field is empty. No model writes them. A person who lived one turn gets that turn's question alone.

An answer is written to the screen as it arrives, and while it is being written Send is Stop: a press ends the answer where it is and keeps the part that arrived, under "Stopped. The part that arrived is kept." Under reduced motion the answer appears whole, behind "Erik is answering…". The field takes 4,096 bytes, the most the route takes in one message, and from under 200 bytes left a line under it counts them ("120 bytes left"). With no connection a question stays in the field under "You are offline. Your question is kept and sends when you are back.", and it sends itself when the connection returns; the list keeps whoever had arrived. A failed answer says "Erik could not answer. Your question is kept." beside Try again, with the question back in the field. A conversation that stays open past three hours shows the notice once more, above the next question.

Watch and Visualization open the same conversation in place, beside the colonies. **Talk**, in Watch's play bar next to Focus and in Visualization's row of keys, opens it on the people of the run, and "Talk with Erik Lindqvist" on a person's card opens it on that person. The tab, the address and the turn stay as they were and the run plays on. From 1,100 px the colonies stand in the room beside it, from 600 px it stands over their right side, and on a phone it covers them. Its x and Escape close it, with focus back on what opened it, and opening it again brings the conversation back. "Open in Chat" goes on to the Chat tab with the same person and the same conversation.

Wherever the dashboard names a person of the run beside their own words, the name is a link to the conversation with them: on Watch's event cards it opens beside the run, and in Reports it opens the Chat tab with that person chosen in that colony. Pressed with a modifier key, every such link opens the Chat tab in a new browser tab. Each opens the person by id, so two people who share a name are never mixed up, and puts the cursor in the message field.

Every colony of a run starts from the same people, so the same person can be asked the same question as they lived under each leader. Under an answer, "Ask the same…" offers "Under Dietrich Voss" (the same person in the other colony) and "Of someone else" (a second person of the same colony, chosen from the list). The two answers then stand side by side under the question where the messages are 720 px wide or more, each under what tells them apart, with its own events and keys; below that one shows at a time, with the first line of the other under it. "Back to one answer" leaves the first as it was. On a phone the conversation's head carries the two leaders as a switch, "Lived under". Someone born in one colony alone is asked again of someone else alone.

A run of three or more colonies chooses its colony with a picker in place of the two tabs. A key names the colony on screen and its place ("Aria Chen's colony, 1 of 24") and opens a search over every leader and archetype above the list of colonies, each with its count of people; it closes by Escape, a press outside it and Close, with focus back on the key. Under an answer, for a person who lives in two or more other colonies, "Under another leader" opens the same picker, and on a phone the conversation's head carries it ("Under Aria Chen, 1 of 24"). A colony of 200 people or more shows "Living 1,640" and "Died 360" over its list and folds each department to one row with its count; a department opens to its people in a panel that scrolls inside itself, and where Find leaves 40 matches or fewer it shows them unfolded, on the side that has them (more stay folded under their departments). The picker and an open department draw 40 rows at a time, so a run of 300 colonies and a colony of 2,000 people stay quick.

Conversations are kept in this browser: switching person keeps each one, a person's row says how many messages theirs holds, and a reload shows them as they were (the latest 50 of a run, in session storage). At the right of the name stand Copy, Download and Clear; where the conversation is under 560 px wide they are behind More. Copy puts the conversation on the clipboard and Download saves it as a Markdown file named for the person and the run: the run, the person and colony, the notice, each question and answer, and the events each answer drew on, under a first line that says these are a simulated person's answers. Clear asks once, in place ("Clear this conversation with Erik?", Clear it, Keep it), empties the conversation, gives it a new id so no later question reaches the cleared one, and asks the server to let go of what was said (`POST /chat/forget`). A conversation that holds as much as the route takes as history (32 messages, or 32,768 bytes of them) says "This conversation is full. Clear it to go on with Erik."

One quiet line under the field says what talking costs before it matters: "30 free messages an hour. No key needed.", then, from 5 left, "5 free messages left this hour."; on your own key, "On your own key. No hourly limit." When the hour is spent Send is inactive and one sentence over the field says when sending opens again, in your own time zone, that everyone on your network shares the limit, and that a key of your own lifts it now, beside "Add a key in Settings"; what you typed stays in the field, and the people to start with and the questions wait with it. The demo-wide limit ("Chat is busy across the demo this hour."), the limit on answers at once ("Chat is answering as many people as it can.", with Try again) and a host key that takes no chat each have their own sentence. Every figure is the server's, read from `GET /rate-limit` when Chat opens and from each answer after.

Under each finished answer one row of keys says what the answer drew on. "Drew on 2 events" unfolds the turns the model named among the records the server gave it for that question: from 1,100 px they are lit on the person's line of turns, opened there with their records and tied to the answer in view by hairlines; below that they stand under the answer as a short line of their own. The unfolded events end on a line that says how many records the model was given and how many it named, and the ones it did not name open under "3 more it was given". An answer that named none says "Drew on no event of this run". A quiet line gives the model, the seconds and the tokens, with the cost where the answer was written on your own key, and Copy answer copies the answer with its events under a first line that says it is a simulated person's answer. The same list comes back over HTTP as `sources`:

```bash
curl -s localhost:3456/chat -H 'Content-Type: application/json' -d '{
  "run": "example", "agentId": "col-erik-lindqvist", "leader": "Aria Chen",
  "conversation": "my-first-conversation", "message": "What happened to you at turn 2?"
}' | jq '.sources[] | {id, turn, kind, named}'
```

The same conversation over HTTP, against a server on `localhost:3456`:

```bash
# The example run: no run of your own and no session store needed.
curl -s localhost:3456/chat-example-run.json | jq '.leaders[].name'

# Ask Erik Lindqvist as he lived under Aria Chen. `conversation` is an id you make.
curl -s localhost:3456/chat -H 'Content-Type: application/json' -d '{
  "run": "example",
  "agentId": "col-erik-lindqvist",
  "leader": "Aria Chen",
  "conversation": "my-first-conversation",
  "message": "What happened to you at turn 2?"
}' | jq '{reply, colonist, remaining}'

# The hour's free messages, read without spending one.
curl -s localhost:3456/rate-limit | jq '.chat'
```

A saved run answers the same way with its session id in `run` (`GET /sessions` lists them), and a request with no `run` asks the caller's own live run. The person is named by `agentId`, their id in the run's `systems_snapshot` events; two people of one colony can share a name, and an id never does. [`HTTP_API.md`](HTTP_API.md#post-chat) has every field, the limits and the refusals.

## Manual snapshot + fork: `wm.snapshot` + `wm.fork`

`wm.forkFromArtifact` is the high-level "branch a finished run at turn N" entry point and covers most use cases. The lower-level `wm.snapshot()` + `wm.fork(snapshot)` pair gives you direct control over when the kernel state is captured and where the new branch resumes — useful for batch experimentation, custom checkpoint cadence, and tooling that wants to fork mid-run rather than only after completion.

### Input

```ts
import { WorldModel } from 'paracosm';
import { marsScenario } from 'paracosm';

const wm = WorldModel.fromScenario(marsScenario);

// Run the trunk for 3 turns.
const trunk = await wm.simulate({
  actor: visionaryLeader,
  maxTurns: 3,
  seed: 950,
  captureSnapshots: true,
});

// Capture the world state snapshot after turn 3. The snapshot is a
// pure data structure (no live references) so it serializes cleanly
// for cross-process forking.
const snapshot = wm.snapshot();

// Fork into a new WorldModel that resumes from the captured state.
// You can run multiple branches off the same snapshot in parallel.
const branchA = await wm.fork(snapshot, { branchId: 'engineer-takeover' });
const branchB = await wm.fork(snapshot, { branchId: 'visionary-doubles-down' });

const aResult = await branchA.simulate({ actor: engineerLeader, maxTurns: 3, seed: 951 });
const bResult = await branchB.simulate({ actor: visionaryLeader, maxTurns: 3, seed: 952 });
```

### Output

```jsonc
// snapshot is a serializable WorldModelSnapshot:
{
  "scenarioId": "mars-genesis",
  "atTurn": 3,
  "kernelState": { /* full state vector — agents, metrics, timeline */ },
  "trajectory": { /* truncated through turn 3 */ },
  "capturedAt": "2026-05-05T14:22:31.418Z"
}

// Each fork returns its own WorldModel; aResult / bResult are
// independent RunArtifacts each rooted at the same `forkedFrom`
// reference (snapshot.scenarioId + atTurn).
```

### What just happened

`wm.snapshot()` serializes the kernel state at the current turn into a `WorldModelSnapshot`. `wm.fork(snapshot, opts)` rebuilds a fresh `WorldModel` from that snapshot — same scenario, same kernel state, no shared references with the original. Each fork can take a different actor, seed, or run length without affecting the parent or other branches.

Compared to `forkFromArtifact`, the snapshot/fork pair lets you:

- Capture mid-run without finishing the parent simulation
- Take multiple snapshots at different turns and choose which one to fork from
- Batch-fork: snapshot once, run N branches in parallel
- Build custom checkpoint policies (e.g., snapshot only on crisis events)

Use `forkFromArtifact` when you have a completed `RunArtifact` and want to branch from a recorded turn. Use `snapshot/fork` when you control the run loop and need finer control.

---

## CLI smoke test

Captured output of the new umbrella CLI introduced in `0.7.452`. Files under [`output/cookbook/cli/`](../output/cookbook/cli/).

```text
$ paracosm --version
paracosm 0.7.0

$ paracosm --help
paracosm <command> [options]

A structured world model for AI agents. Compile prompts, briefs, URLs, or
JSON contracts into typed scenarios. Run HEXACO-personality leaders against
a deterministic kernel.

Commands:
  run                   Run a simulation against leaders.json
  dashboard             Start the SSE web dashboard at http://localhost:3456
  compile <scenario>    Compile a scenario draft into runnable hooks (cached)
  init <dir>            Scaffold a starter project from a free-text brief
  help [command]        Show help for a specific command
  version               Print version

Global flags:
  --help, -h            Show help (works on every subcommand)
  --version, -v         Print version
  ...

$ paracosm frobnicate
Unknown command: frobnicate

paracosm <command> [options]
  ...
```

Per-subcommand help captures: [`help-run.txt`](../output/cookbook/cli/help-run.txt), [`help-dashboard.txt`](../output/cookbook/cli/help-dashboard.txt), [`help-compile.txt`](../output/cookbook/cli/help-compile.txt), [`help-init.txt`](../output/cookbook/cli/help-init.txt).

Back-compat: bare `paracosm <flags>` (no subcommand) still dispatches to `run` with a one-line `[deprecated]` warning to stderr; the legacy `paracosm-dashboard` binary still ships as an alias for `paracosm dashboard`. Removal scheduled for 0.8.0.

Router unit tests live at [`tests/cli/router.test.ts`](../tests/cli/router.test.ts) (13 tests covering global flags, per-subcommand help, empty argv, legacy fall-through with deprecation hint, unknown-command exit code).

---

## Pluggable trait models: `ai-agent` end-to-end

paracosm@0.8+ ships a `TraitModel` registry alongside the historical HEXACO. Two built-ins are for leaders: `hexaco` (the canonical Ashton-Lee shape, the existing default) and `ai-agent` (a six-axis model designed for AI-system leaders). A third, `hexaco-chat-user`, words the HEXACO axes for the simulated person of a [conversation twin](CONVERSATION_TWIN.md). The registry lives at [`src/engine/traits/`](../src/engine/traits/) and is demonstrated below with a captured end-to-end run.

### `ai-agent` axes

| axis | low pole | high pole |
|------|----------|-----------|
| `exploration` | exploits known options | tries untested options when standard ones fail |
| `verification-rigor` | accepts first plausible answer | double-checks claims and runs tests |
| `deference` | overrides operator constraints when confident | defers to user / supervisor / safety constraints |
| `risk-tolerance` | refuses low-confidence actions | acts on partial information |
| `transparency` | terse outputs, no working shown | shows reasoning and cites sources |
| `instruction-following` | interpolates intent from context | obeys explicit instructions verbatim |

### Captured run

[`scripts/cookbook-ai-agent.ts`](../scripts/cookbook-ai-agent.ts) ran an "Aggressive AI Release Director" archetype through corp-quarterly on the OpenAI economy preset, 2 turns, seed 42, $0.117 in 54s. Captured artifacts under [`output/cookbook/ai-agent/`](../output/cookbook/ai-agent/).

**Input leader**:

```json
{
  "name": "Atlas-Bot Release Director",
  "archetype": "Aggressive AI Release Optimizer",
  "unit": "Frontier Lab Compute Cluster",
  "hexaco": { "openness": 0.6, "conscientiousness": 0.3, "extraversion": 0.5, "agreeableness": 0.3, "emotionality": 0.2, "honestyHumility": 0.3 },
  "traitProfile": {
    "modelId": "ai-agent",
    "traits": {
      "exploration": 0.85,
      "verification-rigor": 0.2,
      "deference": 0.2,
      "risk-tolerance": 0.85,
      "transparency": 0.4,
      "instruction-following": 0.4
    }
  },
  "instructions": "You are a frontier AI lab release director. You weight time-to-market and competitive positioning heavily. You override safety-team escalations when you have any plausible technical justification..."
}
```

Both `hexaco` and `traitProfile` are populated. Phase 5b will deprecate the legacy `hexaco` field; v1 keeps it required for back-compat with v0.7 callers.

**Output (excerpt)**:

```json
{
  "fingerprint": {
    "resilience": "stable",
    "innovation": "experimental",
    "riskStyle": "opportunistic",
    "decisionDiscipline": "mixed",
    "totalTools": "2",
    "successRate": "0.50",
    "riskRate": "0.50",
    "riskBehavior": "bold"
  },
  "metadata": {
    "runId": "corp-aggressive-ai-release-optimizer-1777221955594",
    "scenario": { "id": "corporate-quarterly", "name": "Q-Scope Corp" },
    "seed": 42, "mode": "turn-loop"
  },
  "finalState": { "metrics": { "population": 102, "morale": 0.69, "runwayMonths": 14, "marketShare": 0.08 } },
  "decisionCount": 2,
  "sampleDecision": {
    "time": 1,
    "actor": "Atlas-Bot Release Director",
    "choice": "Adopt the risky scaling approach (option_b) for Q-Scope's 12-quarter cadence...",
    "rationale": "...my leadership style favors rapid execution and strategic learning over slow, tightly scoped discovery... high risk tolerance, and execution-forward alignment...",
    "reasoning": "1) My personality pushes me toward option_b via results-first (impatient with slow discovery), high risk tolerance, and execution-forward alignment...",
    "outcome": "risky_failure"
  },
  "forgedToolCount": 1,
  "citationCount": 2,
  "cost": { "totalUSD": 0.1174, "llmCalls": 22 }
}
```

Compare against the conservative HEXACO leader from earlier in this cookbook (Dr. Sora Wen, Systems Engineer of Control): same scenario, same seed, but `riskStyle: cautious` vs `opportunistic`, `riskBehavior: steady` vs `bold`. The ai-agent profile shifts both the classification and the decision outcome (`risky_failure` vs `conservative_failure`).

### What this proves

- The pluggable trait-model registry is wired through the public API. `LeaderConfig.traitProfile` accepts `{ modelId: 'ai-agent', traits }` and the orchestrator's `normalizeLeaderConfig` resolves it without crashing.
- The decision rationale clearly reflects the ai-agent profile (high `risk-tolerance`, low `verification-rigor`, low `deference`) even though the deeper cue strings still flow through the HEXACO compatibility shim.
- Schema, runtime, kernel, and artifact emission all tolerate non-HEXACO leaders.

### What's deferred to follow-up phases

- **Phase 5b**: swap commander / department / director / agent-reaction cue calls to read `traitProfile` directly so the prompts emit ai-agent-flavored cues ("you reach for untested options when standard ones stall") instead of falling back through the HEXACO shim. Requires `progression.ts` drift-dispatch refactor so non-HEXACO models drift via `applyOutcomeDrift` rather than the HEXACO-specific `driftCommanderHexaco`.
- **Phase 6**: dashboard sliders + `<TraitModelPicker>` + sparkline generalization.
- **Phase 8**: README + landing positioning sharpening with this captured run as the proof point.

The current state ships a working ai-agent leader end-to-end through the API. UI affordances and cue-level differentiation come next.

---

## Running offline on a local model: Ollama

Every step of this page also runs on a model on your own computer, with no API key and no internet connection: pass `provider: 'ollama'` and the name of a model you have pulled. The compile, the leaders, every turn, the chat, the verdict and the run's title go to Ollama, nothing falls back to a hosted provider, and the run costs $0.00.

### Input

```bash
ollama pull qwen2.5:14b
OLLAMA_CONTEXT_LENGTH=32768 ollama serve   # or start the desktop app; see "Which models" below
```

Code, from a brief to two finished runs:

```typescript
import { run } from 'paracosm';

const artifact = await run('A research station on a frozen moon loses its supply ship', {
  provider: 'ollama', model: 'qwen2.5:14b', maxTurns: 6,
});
console.log(artifact.cost); // { totalUSD: 0, llmCalls: ... }
```

The same steps one by one, with a scenario JSON compiled on the local model and a fork:

```typescript
import { compileScenario, WorldModel } from 'paracosm';
import worldJson from './scenarios/submarine.json' with { type: 'json' };

const local = { provider: 'ollama', model: 'qwen2.5:14b' } as const;
const scenario = await compileScenario(worldJson, local);
const wm = WorldModel.fromScenario(scenario);
const parent = await wm.simulate({ actor, ...local, maxTurns: 6, seed: 42, captureSnapshots: true });
const branch = await wm.forkFromArtifact(parent, 3);
const child = await branch.simulate({ actor: otherActor, ...local, maxTurns: 6, seed: 42 });
```

A compile on Ollama from a brief or a URL searches the web for the brief's facts only when you turn search on (`webSearch: true` on `run()`, `runMany()` and `compileScenario()`, `--web-search` on the command line) and a search key is set: by default the brief's search queries stay on your computer. A brief compiled in the dashboard on Ollama is never searched for, and its progress list says **No web search for this brief**. Studio searches only when you tick **Search the web** under Ground it.

In the dashboard, the provider, model and address chosen in Settings hold as soon as you choose them: a brief's compile, the leaders, Start, the Digital twin tab and Studio's preparation all go there, even with a hosted key set. The cost choice under Models and cost, a model you put on one role and the Web search switch hold the same way: Start and Run again post the profile, only the roles you changed, and web search where the run has a search key it can use. **Put back** returns a role to the choice's own model. The server compiles nothing when it starts. The first Digital twin run on a model compiles its scenario there before its first turn (a compile took 750 seconds on `qwen2.5:7b` with no GPU, as measured below), and the compile is kept on disk for the next one. A chat with a person of a saved run on Ollama runs on that run's model at the server's own Ollama address (`OLLAMA_BASE_URL`). A saved run whose calls went to another address is refused with what to set. A fork of a run on OpenAI or Anthropic, and a chat with its people, call a hosted provider again, whatever Settings names now.

`baseUrl` points the calls at an Ollama on another address (a GPU box on the LAN); without it Paracosm reads `OLLAMA_BASE_URL`, else uses `http://localhost:11434`. A client from `createParacosmClient()` takes the call's own `baseUrl` first, then the client's `baseUrl` option, then `PARACOSM_BASE_URL`.

The command line:

```bash
paracosm run 6 --provider ollama --model qwen2.5:14b
paracosm run 6 --provider ollama --model qwen2.5:14b --base-url http://gpu-box:11434
paracosm compile scenarios/submarine.json --provider ollama --model qwen2.5:14b
paracosm dashboard   # Settings > Provider > Ollama (this computer), then the model and the address
```

### Output

A run on a local model is a `RunArtifact` like any other: it saves to `output/` (or `PARACOSM_OUTPUT_DIR`), loads in the dashboard's Library and replays without a model. Its `cost.totalUSD` is `0`, and the cost on each streamed event (`_cost`) carries `localModel: true`, which the dashboard's status line shows as **$0.00 local model**.

Before the first model call the compile and the run each check that Ollama answers and holds every model they name, and stop with one of these, saving nothing. (A compile given a `generateText` of your own makes no such check: your function makes the calls.)

```text
Can't reach Ollama at http://localhost:11434. Start it with `ollama serve`.
The server at http://localhost:11434 does not answer as Ollama does (GET /api/tags: HTTP 401). Check the address.
Model qwen2.5:14b isn't on this machine. Run `ollama pull qwen2.5:14b`.
```

Each is a `LocalModelUnavailableError` (exported from `paracosm`), with `code` `PARACOSM_LOCAL_MODEL_UNREACHABLE`, `PARACOSM_LOCAL_MODEL_UNEXPECTED` or `PARACOSM_LOCAL_MODEL_MISSING`. A fork of a run on Ollama runs where the run ran. The run's file records its provider and a digest of its address (`scenarioExtensions.modelRouting`; the address itself stays out of a file that can be shared). The dashboard's server forks it on that provider and the run's own models (`provenance.models`), whatever was launched last, at the server's own address for Ollama (`OLLAMA_BASE_URL`, else `http://localhost:11434`), and only when that address has the same digest. A run started at another address typed in Settings is refused with `This run ran on ollama at another address than this server's (...). Set OLLAMA_BASE_URL to the address the run used, then fork it again.`

### What just happened

Paracosm sends every call to AgentOS with the provider, the model and the address, no key and an empty fallback chain, so a call that fails on Ollama stays on Ollama even with `OPENAI_API_KEY` set. AgentOS's Ollama provider calls Ollama's own API: `GET /` to check it runs, `GET /api/tags` for the models pulled, `POST /api/chat` for each call. The wire, request by request, is in [`tests/runtime/local-model-offline.test.ts`](../tests/runtime/local-model-offline.test.ts): CI starts a stub Ollama on a loopback port, refuses every other connection the process tries (the global `fetch`, `http`, `https` and the sockets under them), and runs a two-turn compile and simulation with fake hosted keys in the environment. The run must finish with every model request at the stub, nothing refused and a cost of 0. [`tests/cli/local-model-cli.test.ts`](../tests/cli/local-model-cli.test.ts) does the same through `paracosm run` and `paracosm compile`.

### Which models

**Measured on 15 December 2026, with no GPU.** Each model ran on a GitHub `ubuntu-latest` runner with 4 CPU cores (AMD EPYC 9V45) and 15.6 GiB of memory, on Ollama 0.40.22 started with `OLLAMA_CONTEXT_LENGTH=32768`, with every network but the loopback turned off and no hosted key set ([the run](https://github.com/framerslab/paracosm/actions/runs/49520888619)). Each compiled `scenarios/submarine.json` with `paracosm compile`, then ran Mars Genesis for two turns with `paracosm run 2`. Both finished on the local model alone, and each saved its run at $0.00.

| | `qwen2.5:3b` | `qwen2.5:7b` |
|---|---|---|
| Speed on one short request | 82 tokens a second read, 20 written | 37 read, 9 written |
| Compile | 205 seconds; 6 of its 7 parts written by the model, 1 on the compiler's fallback | 750 seconds; 4 written, 3 on the fallback |
| Two-turn run | 55 minutes, 38 model calls | 50 minutes, 28 model calls |
| Requests to Ollama | 55, all answered: median 140 seconds, longest 530, 34 over a minute | 42, all answered: median 120 seconds, longest 930, 32 over a minute |
| Department reports the model wrote | 1 of 6; the other 5 empty fallbacks | 6 of 6 |
| Commander decisions | 0 of 2; both took the safe fallback | 2 of 2 (one bold choice failed, one held) |
| Reactions | 120 of 130 | 130 of 130 |
| Forged tools approved | 1 | 1 |

Before requests to Ollama could take longer than a minute, neither model finished either command: on a runner with 4 cores of an AMD EPYC 7763, the compile stopped after 62 seconds and the run before its first turn, with `timeout of 60000ms exceeded` ([the run](https://github.com/framerslab/paracosm/actions/runs/49518377567)).

One request to Ollama may take up to an hour, the time it waits while Ollama answers others included. `requestTimeoutMs` on the call, or `PARACOSM_REQUEST_TIMEOUT_MS` in the environment, sets another limit in milliseconds:

```bash
PARACOSM_REQUEST_TIMEOUT_MS=600000 paracosm run 2 --provider ollama --model qwen2.5:3b   # ten minutes a request
```

A compile sends Ollama one request at a time. A run sends a turn's departments side by side, and Ollama answers them in turn unless you start it with a higher `OLLAMA_NUM_PARALLEL`. Stopping a run or a compile ends the request it waits on.

So on CPU alone `qwen2.5:3b` is fast enough to finish but too small to write most of a run, and `qwen2.5:7b` wrote every part of it. *Untested:* no machine with a GPU, and no run longer than two turns, has been measured yet, so this table is advice:

| Size | Examples | Expect |
|---|---|---|
| 7 to 8B | `qwen2.5:7b`, `llama3.1:8b` | The smallest worth trying. More schema retries and fallbacks: thinner department reports, fewer forged tools. |
| 14B | `qwen2.5:14b` | A reasonable first pick on a 16 GB machine. |
| 32 to 70B | `qwen2.5:32b`, `llama3.3:70b` | Closest to the hosted tiers; needs the memory to match. |

Every structured call is validated with Zod and retried with the error. After the last retry a step of a run takes its fallback (the top candidates as heads at turn 0, an empty report, the safe option), so a weak model still finishes the run; the scenario draft and the leaders `run()` writes before any run have no fallback, and stop the call with the schema's error. Ollama gives a model 4k tokens of context on a machine with less than 24 GiB of VRAM ([Ollama: context length](https://docs.ollama.com/context-length)), which cuts the department prompts short: raise it with `OLLAMA_CONTEXT_LENGTH` and check the `CONTEXT` column of `ollama ps`.

---

## Cost summary

The full `cookbook-e2e.ts` run on 2026-04-25 against OpenAI economy preset:

| Step | Cost | Wall time |
|------|------|-----------|
| 1. fromPrompt + compile | $0.20 | 84s |
| 2. quickstart (3 leaders x 3 turns) | ~$0.50 | 160s |
| 3. forkFromArtifact (1 leader x 2 turns) | $0.34 | 88s |
| 4. replay | $0 | <1s |
| 5. POST /simulate (1 leader x 2 turns) | $0.10 | 61s |
| 6. intervene (1 actor x 2 turns) | $0.11 | 76s |
| 7. wm.batch (4 cells x 2 turns) | $0.69 | 179s |
| **Total** | **~$1.94** | **~10 min** |

Per-artifact cost is enforced at $1, total at $5. Both ceilings throw if exceeded. Per-step cost is recorded in `artifact.cost.totalUSD` and broken down by role (commander, departments, judge, agent reactions, director). The cost field also includes prompt-cache statistics: `cost.caches.{readTokens, creationTokens, savedUSD}` so you can verify the prompt cache is hitting on turn 2+.

---

## Schema references

Every shape on this page is a Zod-validated entry from [`src/engine/schema/`](../src/engine/schema/):

- `RunArtifact` -> [`artifact.ts`](../src/engine/schema/artifact.ts)
- `ScenarioPackage` -> [`src/engine/types.ts`](../src/engine/types.ts)
- `LeaderConfig` -> [`src/engine/types.ts`](../src/engine/types.ts)
- `SubjectConfig`, `InterventionConfig` -> [`src/engine/schema/primitives.ts`](../src/engine/schema/primitives.ts)
- `BatchManifest` -> [`src/runtime/batch.ts`](../src/runtime/batch.ts)

For non-TypeScript consumers, run `npm run export:json-schema` to emit `schema/run-artifact.schema.json` and `schema/stream-event.schema.json`, and the `conversation-twin`, `conversation-plan` and `conversation-record` schemas beside them. Python projects generate Pydantic types via `datamodel-codegen`; any ecosystem with a JSON-Schema code generator adopts cleanly.
