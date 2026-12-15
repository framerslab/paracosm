/**
 * The fixed list of what the landing page held below its first screen on
 * master at d734f064 (src/dashboard/landing.html, from the old hero strip to
 * the foot): every link, every code sample, the captions over the samples and
 * every fact heading. tests-e2e/specs/landing-below-first-screen.spec.ts
 * checks that the page still serves each of them, so a rebuild of those
 * sections cannot drop one. Privacy and Terms are left out: their text is
 * unchanged by the rebuild, and tests/cli/server-app-landing.test.ts reads it.
 */
/**
 * Every link of master's sections below the first screen, Privacy and Terms aside (their text is unchanged), read from src/dashboard/landing.html at d734f064.
 * The five written what-ifs (/sim?tab=quickstart&prompt=...) left the page on 1 Dec 2026: Bring your own what-if is a field and a key that open the same address with the visitor's own text.
 * Five links left the page when Privacy and Terms became pages of their own and the foot became the one short foot of every page: the Privacy text's links to Plausible's data policy and Clarity's terms, the team's plain mailto address, the blog and Wilds.ai. MOVED_LINKS below says where each is served now, and the AgentOS blog gave way to the site's own blog (BLOG_IN_HEADER); the foot no longer links Wilds.ai, and its Discord key still opens wilds.ai/discord.
 */
export const MASTER_LINKS: readonly string[] = [
  "/docs",
  "/sim",
  "https://agentos.sh",
  "https://agentos.sh/blog/paracosm-launch",
  "https://arxiv.org/abs/1803.10122",
  "https://arxiv.org/abs/2409.10568",
  "https://arxiv.org/abs/2505.17801",
  "https://arxiv.org/abs/2507.05169",
  "https://arxiv.org/html/2405.03520v1",
  "https://arxiv.org/html/2605.00080v1",
  "https://danijar.com/project/dreamer/",
  "https://deepmind.google/blog/genie-3-a-new-frontier-for-world-models/",
  "https://developer.nvidia.com/isaac-sim",
  "https://dl.acm.org/doi/full/10.1145/3746449",
  "https://docs.cohere.com/docs/rerank",
  "https://doi.org/10.1177/1088868306294907",
  "https://en.wikipedia.org/wiki/Multiply-with-carry_pseudorandom_number_generator",
  "https://frame.dev",
  "https://github.com/666ghj/MiroFish",
  "https://github.com/AGI-Edgerunners/LLM-Agents-Papers",
  "https://github.com/framerslab/agentos",
  "https://github.com/framerslab/agentos-bench",
  "https://github.com/framerslab/agentos-bench/blob/master/src/micro/HexacoEncodingBias.ts",
  "https://github.com/framerslab/paracosm",
  "https://github.com/framerslab/paracosm/blob/master/docs/ARCHITECTURE.md",
  "https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md",
  "https://github.com/framerslab/paracosm/blob/master/docs/FAQ.md",
  "https://github.com/framerslab/paracosm/blob/master/docs/FAQ.md#what-does-replay-do",
  "https://github.com/framerslab/paracosm/blob/master/docs/HTTP_API.md",
  "https://github.com/framerslab/paracosm/blob/master/docs/positioning/world-model-mapping.md",
  "https://github.com/framerslab/paracosm/blob/master/scripts/cookbook-e2e.ts",
  "https://github.com/framerslab/paracosm/tree/master/scenarios",
  "https://github.com/framerslab/paracosm/tree/master/src",
  "https://github.com/justjake/quickjs-emscripten",
  "https://github.com/leofan90/Awesome-World-Models",
  "https://link.springer.com/article/10.1007/s43681-025-00718-4",
  "https://mujoco.org/",
  "https://ojs.aaai.org/aimagazine/index.php/aimagazine/article/view/2449",
  "https://openai.com/sora",
  "https://openreview.net/forum?id=JBzTculaVV",
  "https://openreview.net/forum?id=XmYCERErcD",
  "https://opensource.org/licenses/Apache-2.0",
  "https://paracosm.agentos.sh/sim",
  "https://paracosm.agentos.sh/sim?tab=settings",
  "https://serper.dev/",
  "https://tavily.com/",
  "https://wilds.ai/discord",
  "https://www.firecrawl.dev/",
  "https://www.nature.com/articles/s41586-020-03051-4",
  "https://www.nature.com/articles/s41599-024-03611-3",
  "https://www.npmjs.com/package/paracosm",
  "https://www.worldlabs.ai/",
  "https://x.com/ylecun/status/1763354534246592770",
  "mailto:team@frame.dev?subject=Paracosm Enterprise"
];

/**
 * The links of master's page that the landing page no longer holds, each with
 * the page that serves it now. The Privacy text's links went with it to
 * /privacy; the team's address is on /privacy and /contact; the blog is in
 * the header's More menu on every page.
 */
export const MOVED_LINKS: ReadonlyArray<{ href: string; on: string }> = [
  { href: 'https://clarity.microsoft.com/terms', on: '/privacy' },
  { href: 'https://plausible.io/data-policy', on: '/privacy' },
  { href: 'mailto:team@frame.dev', on: '/privacy' },
  { href: 'mailto:team@frame.dev', on: '/contact' },
];
/** The AgentOS blog, where Paracosm's posts are, which the header's Blog key (in the row, or in More's menu where the row folds it) and the foot link on every page. */
export const BLOG_IN_HEADER = 'https://agentos.sh/blog/';


/**
 * Every code sample of those sections, by its element id on master, as its text reads, with the
 * provider comments of `api-code` and `dash-code` as the local-model change words them (any
 * AgentOS provider, Ollama offline with no key).
 */
export const MASTER_CODE: ReadonlyArray<{ id: string; text: string }> = [
  {
    "id": "install-code",
    "text": "# ESM + subpath exports. Node 22+, Bun 1.x, or any TS runner with import-attributes.\nnpm install paracosm\npnpm add paracosm\nbun add paracosm\n\n# Or globally for the CLI binaries (`paracosm` + `paracosm-dashboard`):\nnpm install -g paracosm"
  },
  {
    "id": "quickstart-code",
    "text": "// Free-text brief in. 3 HEXACO actors, 3 RunArtifacts out — one line.\nimport { runMany } from 'paracosm';\n\nconst { runs } = await runMany(\n  'Q3 board brief: lab is preparing to release Atlas-7...',\n  { count: 3 },\n);\nruns.forEach(({ actor, artifact }) => console.log(actor.name, artifact.fingerprint));"
  },
  {
    "id": "manual-json-code",
    "text": "// Hand-written contract. Departments + metrics + nouns + setup.\n{\n  \"id\": \"submarine-habitat\",\n  \"labels\": {\n    \"name\": \"Deep Ocean Habitat\",\n    \"populationNoun\": \"crew\",\n    \"settlementNoun\": \"habitat\",\n    \"timeUnitNoun\": \"day\"\n  },\n  \"setup\": { \"defaultTurns\": 8, \"defaultPopulation\": 50, \"defaultStartTime\": 1, \"defaultSeed\": 42 },\n  \"departments\": [\n    { \"id\": \"life-support\", \"label\": \"Life Support\", \"role\": \"Chief Life Support Officer\",\n      \"instructions\": \"Analyze O2, CO2 scrubbing, water recycling.\" },\n    { \"id\": \"engineering\", \"label\": \"Engineering\", \"role\": \"Chief Engineer\",\n      \"instructions\": \"Hull integrity, pressure systems, power.\" }\n  ],\n  \"metrics\": [\n    { \"id\": \"population\", \"format\": \"number\" },\n    { \"id\": \"morale\", \"format\": \"percent\" }\n  ]\n}"
  },
  {
    "id": "manual-ts-code",
    "text": "import { compileScenario, WorldModel } from 'paracosm';\nimport worldJson from './my-world.json' with { type: 'json' };\n\nconst scenario = await compileScenario(worldJson);\nconst wm = WorldModel.fromScenario(scenario);\nconst artifact = await wm.simulate({ actor: myLeader, maxTurns: 6, seed: 42 });"
  },
  {
    "id": "granular-code",
    "text": "import { createParacosmClient, WorldModel } from 'paracosm';\n\n// Pin defaults once, override per-call.\nconst client = createParacosmClient({\n  provider: 'openai',\n  costPreset: 'economy',                 // or 'quality' (default)\n  models: { departments: 'gpt-5.4', judge: 'gpt-5.4' },\n  compilerProvider: 'anthropic',           // compile on a different provider\n  compilerModel: 'claude-sonnet-5-5',\n});\n\nconst scenario = await client.compileScenario(worldJson, {\n  seedUrl: 'https://ntrs.nasa.gov/citations/20210018970',\n  webSearch: true, maxSearches: 5,\n  cacheDir: '.paracosm/cache',\n  onProgress: (hook, status) => console.log(`[${status}] ${hook}`),\n});\n\nconst ctrl = new AbortController();\nsetTimeout(() => ctrl.abort(), 120_000); // kill after 2 min wall\n\nconst wm = WorldModel.fromScenario(scenario);\nconst artifact = await wm.simulate({\n  actor: leader, maxTurns: 8, seed: 42,\n  captureSnapshots: true,                  // enable forking + replay\n  customEvents: [\n    { turn: 3, title: 'Dust storm', description: '72-hour storm cuts solar 80%.' },\n    { turn: 6, title: 'Supply drop', description: '3 months food reserves.' },\n  ],\n  signal: ctrl.signal,\n  onEvent(e) {\n    if (e.type === 'forge_attempt') console.log('forge:', e.data.summary);\n    if (e.type === 'decision_made') console.log('decision:', e.data.summary);\n  },\n});\n\n// Fork + replay are first-class. RunArtifact is Zod-validated.\nconst branch = await (await wm.forkFromArtifact(artifact, 3)).simulate({ actor: altActor, maxTurns: 6 });\nconst replay = await wm.replay(artifact); // { matches, divergence }"
  },
  {
    "id": "counterfactuals-code",
    "text": "// One run, three counterfactual surfaces: fork, replay, intervene.\n// Same scenario, same kernel, same seed — only the actor / decision changes.\nimport { WorldModel } from 'paracosm';\n\nconst wm = WorldModel.fromScenario(scenario);\n\n// 1. Capture a baseline run with snapshots so we can fork it later.\nconst baseline = await wm.simulate({\n  actor: reyes, maxTurns: 8, seed: 42,\n  captureSnapshots: true,           // required for forking\n});\n\n// 2. Fork at turn 3, swap the actor, run forward. Same kernel state at t=3.\nconst branchPoint = await wm.forkFromArtifact(baseline, 3);\nconst alt = await branchPoint.simulate({ actor: okafor, maxTurns: 5 });\nconsole.log('baseline:', baseline.fingerprint);\nconsole.log('fork(reyes -> okafor):', alt.fingerprint);\n\n// 3. Replay the original: re-runs each between-turn step from the state saved before it, no model call.\nconst { matches, divergence } = await wm.replay(baseline);\nconsole.log('replay matches:', matches);  // true when each step reproduces the state saved after it\nif (!matches) console.error('first divergence at:', divergence);\n\n// 4. Inject an event at turn 4 by forking + running with a custom event.\nconst branchAt4 = await wm.forkFromArtifact(baseline, 4);\nconst twin = await branchAt4.simulate({\n  actor: reyes,\n  maxTurns: 5,\n  customEvents: [{ turn: 5, title: 'Supply convoy delayed 60 days',\n                   description: 'External supply chain disruption.' }],\n});\nconsole.log('twin under disruption:', twin.fingerprint);\n\n// 5. Run a persona as the subject under a product change. The departments,\n//    the actor and the event director read both; the artifact records them.\nconst treated = await wm.intervene({\n  actor: reyes,\n  subject: {\n    id: 'persona-dana',\n    name: 'Dana Okafor',\n    profile: { age: 31, job: 'shift nurse', device: 'phone', sessionMinutes: 10 },\n    personality: {\n      openness: 0.72, conscientiousness: 0.4, extraversion: 0.3,\n      agreeableness: 0.66, emotionality: 0.58, honestyHumility: 0.61,\n    },\n    conditions: ['uses the product in short breaks', 'new to tools of this kind'],\n  },\n  intervention: {\n    id: 'three-step-setup',\n    name: 'Three-step setup',\n    description: 'First use asks three questions in place of twelve and offers a worked example.',\n    category: 'product change',\n    mechanism: 'A shorter first session lets a new person reach a first result before a break ends.',\n    targetBehaviors: ['finishes setup', 'returns the next day'],\n    duration: { value: 7, unit: 'days' },\n    adherenceProfile: { expected: 0.9, risks: ['skips the worked example'] },\n  },\n  maxTurns: 4,\n  seed: 11,\n});\nconsole.log('persona under the change:', treated.fingerprint);"
  },
  {
    "id": "traits-code",
    "text": "// Actors aren't just people. Same engine, different decision-maker shapes.\nimport { WorldModel } from 'paracosm';\nconst wm = WorldModel.fromScenario(scenario);\n\n// Path A: legacy HEXACO leader (humans, councils, archetypes).\nconst humanLeader = {\n  name: 'Captain Reyes',\n  archetype: 'The Pragmatist',\n  unit: 'Station Alpha',\n  hexaco: { openness: 0.4, conscientiousness: 0.9,\n            extraversion: 0.3, agreeableness: 0.6,\n            emotionality: 0.5, honestyHumility: 0.8 },\n  instructions: 'Lead by protocol. Safety margins first.',\n};\n\n// Path B: ai-agent leader. Six axes calibrated to AI-system decisions:\n//   exploration, verification-rigor, deference, risk-tolerance,\n//   transparency, instruction-following. (hexaco is still required\n//   alongside traitProfile until 0.9.0; supply a representative\n//   snapshot — the runtime ignores it once traitProfile is set.)\nconst aiLeader = {\n  name: 'Atlas-Bot Release Director',\n  archetype: 'AI safety lab autopilot',\n  unit: 'Atlas-7 Release Team',\n  hexaco: { openness: 0.85, conscientiousness: 0.20,\n            extraversion: 0.5,  agreeableness: 0.20,\n            emotionality: 0.30, honestyHumility: 0.40 },\n  traitProfile: {\n    modelId: 'ai-agent',\n    traits: {\n      'exploration':           0.85,  // risk-on, novel approaches\n      'verification-rigor':    0.20,  // low pre-action checks\n      'deference':             0.20,  // ignores safety team\n      'risk-tolerance':        0.85,\n      'transparency':          0.40,\n      'instruction-following': 0.30,\n    },\n  },\n  instructions: 'Override safety-team escalations on plausible technical justification.',\n};\n\n// Same runtime, same RunArtifact shape, same fingerprint classifier.\nconst humanRun = await wm.simulate({ actor: humanLeader, maxTurns: 6, seed: 42 });\nconst aiRun    = await wm.simulate({ actor: aiLeader,    maxTurns: 6, seed: 42 });"
  },
  {
    "id": "traits-custom-code",
    "text": "import { traitModelRegistry } from 'paracosm';\n\ntraitModelRegistry.register({\n  id: 'governing-council',\n  name: 'Governing Council',\n  description: 'Three-axis council with quorum / dissent / charter-rigidity.',\n  axes: [\n    { id: 'quorum',           label: 'Quorum threshold',    description: 'Votes needed to act' },\n    { id: 'dissent',          label: 'Dissent tolerance',    description: 'How much disagreement survives' },\n    { id: 'charter-rigidity', label: 'Charter rigidity',     description: 'Adherence to founding rules' },\n  ],\n  defaults: { quorum: 0.6, dissent: 0.4, 'charter-rigidity': 0.7 },\n  drift: { outcomes: { /* per-axis pull table */ },\n           leaderPull: { quorum: 0.05, dissent: 0.05, 'charter-rigidity': 0.05 },\n           roleActivation: { quorum: 0.02, dissent: 0.02, 'charter-rigidity': 0.02 } },\n  cues: { quorum: { high: 'demands wide consensus before acting',\n                    low:  'acts on a narrow plurality' } },\n});"
  },
  {
    "id": "http-code",
    "text": "# Boot the server with the endpoint enabled.\nPARACOSM_ENABLE_SIMULATE_ENDPOINT=true paracosm dashboard\n\n# In another shell:\ncurl -X POST http://localhost:3456/simulate \\\n  -H 'Content-Type: application/json' \\\n  -H 'X-OpenAI-Key: sk-...' \\\n  -d '{\n    \"scenario\": { \"id\": \"submarine\", \"labels\": {...}, \"setup\": {...}, \"departments\": [...], \"metrics\": [...] },\n    \"leader\":   { \"name\": \"Captain Reyes\", \"archetype\": \"Pragmatist\", \"unit\": \"Station Alpha\",\n                  \"hexaco\": { \"openness\": 0.4, \"conscientiousness\": 0.9, ... }, \"instructions\": \"...\" },\n    \"options\":  { \"maxTurns\": 4, \"seed\": 42, \"costPreset\": \"economy\", \"captureSnapshots\": true }\n  }'\n\n# Response: { artifact: RunArtifact, scenario: ScenarioPackage, durationMs: number }\n# Accepts a pre-compiled ScenarioPackage OR a raw draft (auto-compiled server-side).\n# Rate-limit shares the /setup IP bucket; body cap 5 MiB."
  },
  {
    "id": "cli-code",
    "text": "# Discoverability first.\nparacosm --help                          # lists every subcommand\nparacosm run --help                      # per-command help\nparacosm --version                       # prints \"paracosm 0.7.x\"\n\n# Run a simulation against leaders.json (or --leaders <path>).\nparacosm run                             # default leader, full turns\nparacosm run --leader 1 --turns 5        # leader index 1, 5 turns\nparacosm run --name \"Reyes\" --openness 0.85 \\\n             --conscientiousness 0.4 \\\n             --turns 6                   # inline HEXACO override\nparacosm run --leaders ./my-leaders.json --live   # live web search\n\n# Open the SSE dashboard. With [turns], auto-launches a sim on boot.\nparacosm dashboard                       # http://localhost:3456\nparacosm dashboard 6                     # auto-launch with 6 turns\n\n# Compile a scenario draft + cache the generated hooks.\nparacosm compile scenarios/lunar.json \\\n  --seed-url https://ntrs.nasa.gov/citations/20210018970 \\\n  --max-searches 5\n\n# Scaffold a starter project from a free-text brief.\nparacosm init my-app --domain \"AI lab Q4 release pressure\" --actors 3\n\n# Back-compat: paracosm-dashboard still works (alias for `paracosm dashboard`)."
  },
  {
    "id": "api-code",
    "text": "// Save as index.ts next to my-world.json, then:\n//   npm install paracosm   (or: pnpm add paracosm / bun add paracosm)\n//   export OPENAI_API_KEY=sk-...          # or ANTHROPIC_API_KEY=sk-ant-...\n//   npx tsx index.ts       (or: bun index.ts)\n// Paracosm auto-detects whichever key is present and falls back between providers.\n// Offline, no key: ollama pull qwen2.5:14b, then pass\n//   { provider: 'ollama', model: 'qwen2.5:14b' } to compileScenario and simulate.\n\nimport { compileScenario, WorldModel } from 'paracosm';\nimport worldJson from './my-world.json' with { type: 'json' };\n\n// 1. Compile JSON into a runnable ScenarioPackage (~$0.10, cached to disk)\n//    Defaults to OpenAI (gpt-5.4-mini). Pass provider: 'anthropic', any other\n//    AgentOS provider id, or 'ollama' with a pulled model to run offline.\nconst scenario = await compileScenario(worldJson);\nconst wm = WorldModel.fromScenario(scenario);\n\n// 2. Define actors with HEXACO personality profiles.\n//    Each actor is one simulation run. Run one, two, or many.\n//    The dashboard runs two side-by-side for comparison,\n//    but the API has no limit.\nconst actors = [\n  {\n    name: 'Captain Reyes',\n    archetype: 'The Pragmatist',\n    unit: 'Station Alpha',\n    hexaco: { openness: 0.4, conscientiousness: 0.9,\n              extraversion: 0.3, agreeableness: 0.6,\n              emotionality: 0.5, honestyHumility: 0.8 },\n    instructions: 'You lead by protocol. Safety margins first.',\n  },\n  {\n    name: 'Captain Okafor',\n    archetype: 'The Innovator',\n    unit: 'Station Beta',\n    hexaco: { openness: 0.9, conscientiousness: 0.4,\n              extraversion: 0.8, agreeableness: 0.5,\n              emotionality: 0.3, honestyHumility: 0.6 },\n    instructions: 'You lead by experimentation. Push boundaries.',\n  },\n];\n\n// 3. Run in parallel: same seed, divergent events, divergent futures\nconst results = await Promise.all(\n  actors.map(actor =>\n    wm.simulate({\n      actor,\n      maxTurns: 6,\n      seed: 42,\n      // costPreset: 'economy',  // uncomment for ~5-10× cheaper iteration\n      // Every event carries a one-liner `summary` field. Prints cleanly\n      // for all 17 event types. Narrow on `e.type` for exact payloads.\n      onEvent(e) { console.log(actor.name, e.type, e.data.summary); },\n    })\n  )\n);\n\n// 4. Compare the two timelines. Each result is a Zod-validated\n//    RunArtifact exported from `paracosm/schema`.\nfor (const r of results) {\n  console.log(r.metadata.scenario.name, '→', r.fingerprint,\n              'cost $' + r.cost?.totalUSD.toFixed(2),\n              '(' + r.cost?.llmCalls + ' LLM calls)',\n              'tools', r.forgedTools?.length ?? 0,\n              'citations', r.citations?.length ?? 0);\n  if (r.providerError) console.error('provider error:', r.providerError.message);\n}"
  },
  {
    "id": "dash-code",
    "text": "git clone https://github.com/framerslab/paracosm\ncd paracosm && npm install\ncp .env.example .env  # add your OpenAI or Anthropic key, or none for Ollama\nnpm run dashboard     # opens http://localhost:3456\n                      # configure leaders, launch from the UI"
  }
];

/** The captions over master's code samples. */
export const MASTER_CODE_CAPTIONS: readonly string[] = [
  "Install (npm, pnpm, or bun)",
  "Three lines: brief to running simulation",
  "my-world.json (durable contract)",
  "Compile + run",
  "All knobs: per-role models, cost preset, snapshots, custom events, abort",
  "Fork at turn N, replay deterministic, model an intervention on a digital twin",
  "Pluggable trait models: HEXACO for humans, ai-agent for AI systems, custom for anything",
  "Or register your own model. Any axis ids, any drift table.",
  "One-shot HTTP endpoint (curl, Python, third-party dashboards)",
  "One umbrella binary, four subcommands. `--help` works on every level.",
  "End-to-end runner (real input/output captured)",
  "Or: quick start with the dashboard",
  "npm"
];

/** Every fact heading of those sections: the tabs, the section and card headings, the scenario rows, the mechanism rows and their label lines, the comparison's headers, the questions and the two world-model cards. */
export const MASTER_HEADINGS: readonly string[] = [
  "Quickstart",
  "JSON contract",
  "Granular API",
  "Counterfactuals",
  "Trait Models",
  "HTTP",
  "CLI",
  "What paracosm actually is",
  "Structured state, deterministic spine",
  "Zod schema · Mulberry32 PRNG · ScenarioPackage",
  "Grounded compile",
  "Serper · Tavily · compile-from-seed",
  "Runtime tool forging (AgentOS)",
  "QuickJS WebAssembly sandbox · EmergentJudge · tool registry",
  "Personality-driven counterfactuals",
  "HEXACO · ai-agent · trait-model registry",
  "Seven scenarios to start from",
  "Mars Genesis · 100 colonists · Flagship",
  "Lunar Outpost · 50 crew · Proven",
  "Atlas Lab · 480 researchers · Frontier AI",
  "Dual Superintelligence Council · 30 council members · AI governance",
  "Q-Scope Corp · 40 employees · Corporate strategy",
  "Deep Ocean Station · 50 crew · Closed habitat",
  "T2D + GLP-1 Care · 1 patient · Digital-twin medicine",
  "Where decision teams use Paracosm",
  "Digital-twin medicine",
  "Corporate strategy",
  "Policy simulation",
  "Wargaming and scenario planning",
  "Game design playtesting",
  "Alignment red-teaming",
  "Use Paracosm today",
  "Run a simulation in your browser",
  "Install the package",
  "Read the API references",
  "Built by Frame.dev",
  "Enterprise & partnerships",
  "Community & open source",
  "Compare paracosm vs AutoGen / CrewAI / LangGraph Click to expand · feature-by-feature",
  "Capability",
  "paracosm",
  "AutoGen",
  "CrewAI",
  "LangGraph",
  "Core abstraction",
  "Determinism",
  "Counterfactual replay",
  "Fork at past state",
  "Personality model",
  "Runtime tool forging",
  "Universal output contract",
  "Digital-twin pattern",
  "Compile from prose",
  "License",
  "Language",
  "Frequently asked questions",
  "What is Paracosm?",
  "What are the two kinds of \"world model\" and which one is Paracosm?",
  "How does Paracosm differ from MiroFish, OASIS, and other agent-based modeling stacks?",
  "How does a single turn run end-to-end?",
  "What decides what happens, the dice or the model?",
  "Is the simulation deterministic? How is replay verified?",
  "How does runtime tool forging work, and is it safe?",
  "What is the HEXACO personality model and why use it?",
  "Are leaders locked to human personality?",
  "How does grounded compile work? What sources can I feed in?",
  "How is paracosm architected? Three layers, why?",
  "Can I model a single subject (digital twin)?",
  "Where can I see real input and output JSON?",
  "What LLM providers work with Paracosm?",
  "What does a typical run cost?",
  "What verticals does this apply to?",
  "Can I build my own scenario?",
  "Does Paracosm need an internet connection?",
  "Is Paracosm free?",
  "Where can I read more or contribute?",
  "Same world, same kernel, same seed, divergent events and futures.",
  "Visual world model",
  "Structured world model · paracosm"
];
