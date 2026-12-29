# Paracosm HTTP API Reference

The dashboard server (`paracosm dashboard`) exposes a versioned HTTP surface under `/api/v1/*`. The same routes power the React dashboard and any external client. This page documents every endpoint, its request shape, response shape, and status codes.

Source of truth: [`src/server/routes/platform-api.ts`](../src/server/routes/platform-api.ts), [`src/server/routes/public-demo.ts`](../src/server/routes/public-demo.ts), [`src/server/routes/bundle.ts`](../src/server/routes/bundle.ts), [`src/server/routes/library-import.ts`](../src/server/routes/library-import.ts) and [`src/server/routes/quickstart.ts`](../src/server/routes/quickstart.ts) for `/api/quickstart/*`. The dashboard route `POST /scenario/store` is in [`src/server/server-app.ts`](../src/server/server-app.ts).

For the SDK (`WorldModel.simulate()`, `WorldModel.batch()`, `WorldModel.intervene()`, etc.) see the [Cookbook](./COOKBOOK.md). This page is the wire-level reference for the HTTP surface only.

AgentOS documentation: [AgentOS Paracosm Guide](https://docs.agentos.sh/features/paracosm) · [Digital Twin API Guide](https://docs.agentos.sh/features/paracosm-digital-twin) · [TypeScript SDK Reference](https://docs.agentos.sh/paracosm/paracosm) · [AgentOS Docs Home](https://docs.agentos.sh/).

## Base URL and gating

- Local: `http://localhost:3456` (override with `PORT`, set in the environment or in a `.env` file in the directory you start the server from)
- All `/api/v1/runs*` and `/api/v1/bundles/*` routes return **403 `run_history_routes_disabled`** when the server is started with `PARACOSM_ENABLE_RUN_HISTORY_ROUTES=false`. Default is `true` except in `hosted_demo` mode.
- Routes are CORS-permissive (`Access-Control-Allow-Origin: *`) for local dashboard development.
- A local server (neither `PARACOSM_HOSTED_DEMO` nor `PARACOSM_PLATFORM_API` set) answers **403 `cross_site_refused`** to any request, the CORS preflight included, sent to a name it does not answer: its `Host` must be a loopback name (`localhost`, `127.0.0.1`, `[::1]`), an IP address, the name `HOST` gives or a name `PARACOSM_ALLOWED_HOSTS` lists (an internationalized name in its ASCII form, `xn--...`), on any port, whatever `Origin` says. It also answers 403 to any request but the preflight whose `Origin` is not a loopback address (any port) or the host the request was sent to, `Origin: null` included. Requests with no `Origin` (same-origin reads, curl, scripts) to such a name pass.
- `paracosm dashboard` listens on `127.0.0.1` on a local server; set `HOST` (for example `HOST=0.0.0.0` in a container or for a LAN demo) to listen elsewhere. The hosted demo and the platform API mode listen on every interface unless `HOST` is set. To reach a local server by a name while it listens on an address, list the name in `PARACOSM_ALLOWED_HOSTS` (empty by default; comma-separated names, no port). Behind a proxy, also have the proxy pass the browser's `Host` header unchanged, name and port (nginx: `proxy_set_header Host $http_host;`); a `Host` without the page's port works only for a page on its scheme's default port.
- On the hosted demo, every model call a request makes runs on the caller's own provider key when the request brings one (`apiKey` for OpenAI, `anthropicKey` for Anthropic in a body; `X-API-Key` and `X-Anthropic-Key` on `/simulate`), on the provider that key belongs to (with both keys, on the `provider` the request names; `compile-from-seed` and `generate-actors` read a `provider` there as naming none and `simulate-intervention` takes none, so each runs such a request on OpenAI). A request with no key of its own runs on the host's keys, always on OpenAI, whatever `provider` it names. No call of either kind falls back to another provider or to another provider's key. A key the server reads as no key (blank, or a masked value such as `sk-...`) is no key, and the dashboard's Settings reads it the same way: such a value leaves its provider and model choices locked and is not posted. This holds for a `/setup` run (its commander, departments, director, reactions, tool review and verdict, and the title of its saved session), `/simulate`, `/compile`, `/chat`, `compile-from-seed` (its draft and its compile), `generate-actors` and `simulate-intervention`. A host-paid `/setup`, `/simulate` or `simulate-intervention` runs on the demo's OpenAI models (the set `applyDemoCaps` gives a `/setup`), whatever `models` or `costPreset` the request names; a host-paid `/compile` compiles on `gpt-6-luna`; a host-paid draft and actor call run on `gpt-6.1-terra`. When the host holds no OpenAI key (`OPENAI_API_KEY`), whatever other key it holds, each of these requests with no key of its own answers **503** with the reason, before any of the day's limits counts it and, for `simulate-intervention`, before its world is prepared. A `simulate-intervention` that names no `scenarioId` runs in the Digital Twin's world, which the server compiles from `scenarios/t2d-glp1-protocol.json` and keeps: a kept world is served to every caller, and serving it makes no model call. A request that finds no kept world compiles it as one more of its model calls: on the caller's own key and that key's provider (`gpt-6.1-terra` on OpenAI, `claude-sonnet-5-5` on Anthropic), else on the host's OpenAI key on `gpt-6.1-terra`, with no fallback to another provider. A compile in flight serves only the requests the same key pays for; a request another key pays for compiles on its own key. A compile that fails is not kept: its request answers **503**, or runs in the world another request's compile has left meanwhile, and the next request compiles again. At most 4 compiles of the world run at once, whoever pays: a request past them starts none, waits for them to end and runs in the world they leave, or answers **503** when they leave none. A request that compiles the world, or waits for a compile, answers after that compile and its own run; behind a gateway with a response deadline such a request can be cut, and then the compile goes on, the world it leaves is kept, and the next request runs in it at once. When the hosted server starts it compiles the world on the host's OpenAI key; a host with no OpenAI key compiles nothing at its start and logs one line saying so. A `/chat` with no key of its own on a run started with the caller's own key (a `/setup` run or a Digital Twin run) runs on that run's key and provider; a `/chat` with no key of its own on a host-paid run is host-paid; a `/chat` that brings a key runs on that key, whoever paid for the run. When a finished run is saved, its title comes from one model call, made with the run's own key when the run had one; a Digital Twin's saved run is named by its subject and its intervention, and its save makes no model call. A local server and the npm package's dashboard keep the routing a request and the environment give them, and compile nothing when they start: there the Digital Twin's world is compiled by the first run that needs it, on that run's provider, model, key and address, and each provider and model keeps its own.
- On the hosted demo, a `POST /simulate` (where enabled) that names `options.seedUrl` answers **400** (send the seed as `options.seedText`), before the day's run limit counts it, and the compile behind every `/simulate` runs without web search: the host's scraping and search keys would read the seed, and the request's model keys do not pay for them. A Quickstart request on the caller's own key takes none of the host's limits on `generate-actors` and `simulate-intervention` (the Quickstart and run limits of the day, the two-leader cap, the turn cap): `generate-actors` writes the 2 to 300 leaders its `count` asks for. On any server, a model that answers `generate-actors` with fewer leaders than it was asked for is asked again for the missing ones, at most twice more; when it still falls short, or one of those later calls fails (a refusal of the caller's own key there answers the **401** that follows), the route answers **502** `{ "error": "The model wrote 6 of the 24 leaders asked for. Start again, or ask for fewer leaders.", "code": "leader_shortfall", "asked": 24, "got": 6 }` and returns no leaders, so no smaller run starts. The dashboard shows `error` as written. When the provider refuses the caller's own key, `generate-actors` answers **401** `{ "error": "key_refused" }` with fixed words and none of the provider's. A host-paid `generate-actors` writes at most 2 leaders and a host-paid `simulate-intervention` runs at most the demo's turns, with the daily limiter on or off. A `compile-from-seed` counts against the day's compiles whoever pays for its model, since its research reads the web on the host's search keys.
- On the hosted demo, a `POST` from a page on another site answers **403 `cross_site_refused`** on `/setup`, `/chat` and `/simulate` (where enabled) without the caller's own provider key; on `/compile` without one or with a `seedText` or `seedUrl` the host's search or scraping keys would read; and on every `/api/quickstart/*` route and `/scenario/switch` always. An `Origin` that `PARACOSM_ALLOWED_ORIGINS` lists counts as the demo's own first; when it lists origins, a request whose `Origin` is any other origin (not `null`) is another site's, whatever `Sec-Fetch-Site` says. Otherwise `Sec-Fetch-Site: cross-site` or `same-site` names another site, and `same-origin` or `none` passes. With no known `Sec-Fetch-Site`, `Origin` must be absent or an HTTP(S) URL whose host and port match `Host`; `Origin: null` is refused. Requests with neither header (curl, scripts) are answered as before. `PARACOSM_ALLOWED_ORIGINS` is hosted-demo-only and empty by default: comma-separated origins (`https://host` or `https://host:port`, also `http:`), with no path, trailing slash, user part or explicit default port, an internationalized name in its ASCII form (`xn--...`). Invalid entries are dropped. The deploy lists the demo's own public origin so its pages pass even when a proxy rewrites `Host`.
- `POST /simulate` (where enabled) runs with the population its scenario declares (`setup.defaultPopulation`, or 100 when it declares none), at most 100 people on any server, since the scenario comes from the request's body.
- In `platform_api` mode every `/api/v1/*` route except `GET /api/v1/demo/status` takes the admin credential, however the request target that names it is written: `ADMIN_WRITE=true`, `ADMIN_TOKEN` set, and a matching `X-Admin-Token` header (403 without `ADMIN_WRITE`, 503 without `ADMIN_TOKEN`, 401 without a matching header).

## Leader orders on simulation requests

Orders are optional in `actors[].instructions` on `POST /setup` and in `leader.instructions` on `POST /simulate` and `POST /api/quickstart/simulate-intervention`. Each leader can also include an optional `description`. Missing, empty or whitespace-only orders are filled deterministically from the leader's name, archetype, temperament and traits. Written orders keep their whitespace.

Host-paid `/setup` and `/simulate` requests limit written orders to 400 UTF-16 code units. If the remaining text is blank, the engine fills it. The Digital Twin endpoint returns **400** when supplied orders exceed 400 UTF-16 code units.

## Dashboard run stream and Stop

`GET /events` opens a run with `active_scenario`. An accepted dashboard run
can include `payer` on that frame. Its values are `host` for a hosted run paid
by the service, `own` for a visitor-key run and `server` for a server-paid
run. A missing value means the payer is unknown. Reconnecting reads the
same run facts.

The frame also carries `sourceDigest`, the digest of the scenario source the
run plays (`sha256:` and 64 hexadecimal characters, as `GET /scenario/source`
answers it and the run's file records as `metadata.scenario.sourceDigest`),
when the server recorded one. Studio's Edit this scenario compares it with
the digest the source route answers now. A run file Watch's Save writes names
it beside its scenario (`scenario.sourceDigest`), so the comparison holds
when the file is opened again.

The `status` frame with `phase: "parallel"` names each leader of the run:
`name`, `archetype`, `unit`, `hexaco`, `aiAuthorship`, the orders the leader
runs on (`instructions`) and, for a leader on another trait model, its
`traitProfile` (`modelId` and `traits`). A fork's `fork-running` frame names
its leader the same way. Watch's leader card reads the scores and orders from
it.

Each `forge_attempt` event tells one forge of a tool: `approved`,
`confidence`, `errorReason`, its id (`forgeId`), how it ended (`forgeOutcome`:
`approved`, `rejected`, `refused` or `failed`), AgentOS's code for the stage
where it ended (`stage`) and its `trace`, which holds the code or the steps as
they arrived, each test case with what it gave, the judge's words and checks,
and the runner. A trace over 128 KiB is left out, and so is one past its
leader's share of the run: 512 KiB, and less in a run of more than 32 leaders,
whose traces share 16 MiB. Such an event has `trace: null` and the trace's
size as `traceBytes`. The artifact on a `result` frame lists the same forges
under `scenarioExtensions.paracosmInternal.forgeAttempts` without their
traces, and `/results` answers each forge without its own; the run's artifact
file holds them. A run saved before traces has none of these fields.

For an accepted pair, `active_scenario.startingColony` can carry the shared
turn-zero roster. It contains `scenarioId`, `seed`, `turn: 0`, `time`, `agents`,
the initial population, morale and world metrics, `births`, `deaths`,
`rosterDepartments`, `activeDepartments` and `capped`. Later
`systems_snapshot` events belong to individual leaders. The opening frame
can also include `fictionNote` from the scenario's labels and `headerMetrics`
with the definitions used to display the run's figures, each with `better`
(`higher` or `lower`) where the scenario says which way is better. Older
recordings can omit these fields.

A pair's `verdict` payload can include `decidingTurn`, the integer turn
where the judge identified the divergence. When the field is absent, the
dashboard displays the recorded divergence without a turn number.

A pair's `verdict` and a ranking's `cohort_verdict` carry `_cost`, what the
one call that wrote it cost: `totalCostUSD`, `totalTokens` and `llmCalls`,
with a `breakdown` of the one stage `verdict`. A leader's events carry the
same shape for that leader alone, so a run's cost is every leader's last
`_cost` and the verdict's. A verdict whose provider reported no usage, and
one from before this field, has none.

An `outcome` payload can include `barCheck`, the recorded trait threshold
and bold-option decision check. Watch uses that field as soon as it arrives.
For older streams without it, Watch can read the recorded check from the
leader's result artifact using the leader, turn and event index.

`POST /clear` accepts an optional JSON field `stop`. With
`{"runKey":"<run key>","stop":true}`, it stops the caller's current run if it
is still in flight. Success returns HTTP 200 with
`{"cleared":true,"runKey":"<run key>"}`. If that run has finished, the server
keeps it and returns HTTP 200 with `{"cleared":false,"reason":"ended"}`.
A replaced or absent run answers with `not_current` or `no_run`. The page
that confirmed a matching Stop keeps the turns it already received
available to read and replay. A request without `stop` uses ordinary Clear,
which can also remove a finished run. A Digital Twin run is stopped the same
way: its own request then answers with what the run had
([`simulate-intervention`](#post-apiquickstartsimulate-intervention)).

## The run token

A run belongs to the visitor whose `paracosm_visitor` cookie its launch carried. A browser can hold another id later: two dashboard tabs opened before it holds one are each given an id and it keeps the last, and an id lasts 30 days. So the tab that starts a run holds that run's token, and a request that brings it reaches the run whichever cookie it carries.

- `POST /setup` answers it as `runToken`, beside `runKey` and `visitorId`: 256 random bits in base64url. That answer carries `Cache-Control: no-store`.
- `POST /api/quickstart/simulate-intervention` answers once its run is over, so its caller makes the token and names it in the request, as `runToken` beside `runKey`. The answer does not repeat it.
- Every request about a run that has a token brings it in one header, `X-Paracosm-Run-Token: <runKey>.<runToken>`. The server reads it from that header and from the body that starts a Digital Twin, above, and never from an address.

| Request | With a run's token |
|--------|------|
| `GET /events` | Follows that run, the brief it was compiled from included, and once it goes the runs the visitor starts next. While the server holds no such run the stream is handed none: it waits for a run that is yet to open and follows it from its opening. The `connected` frame's `runKey` names the run the stream follows, or is null. |
| `POST /clear` | Reaches the run when `runKey` names it, with `stop` or without. A Digital Twin request whose run has not opened, while its scenario compiles, is ended and opens none. As with a run of their own the visitor cleared, their next run is let in beside it once while it settles, unless it is a Digital Twin run, which holds its slot until it ends. The visitor is the one the request's cookie names: on the hosted demo a caller that sends no cookie is a new visitor with each run, so there the slot is not kept for them. They bring the token with `POST /setup` instead |
| `POST /setup` | The new run takes the place of the run, as it does of the visitor's own: the run is dropped, and stopped when in flight, as the new one opens, a Digital Twin request that waits for its scenario opens none, and the slot the run holds while it settles is not counted against the new one, unless it is a Digital Twin run, which holds its slot until it ends. A launch the server refuses leaves the run as it was. A fork answers 409 while the run is in flight |
| `POST /chat` | Reads the run when `runKey` names it |
| `POST /chat/forget` | Closes the agent that holds the conversation on the run, as on the visitor's own, and one being built for a question on it, whichever id asked |
| `POST /forget-keys` | Drops the run where it holds a key to let go of, and closes the chat agents built on one, as the visitor's own: the run's, and those its visitor id has on the example run and on saved runs. A Digital Twin request that brought such a key and whose run has not opened is ended and opens none |

A script that keeps no cookies can stop, clear, replace and chat with the run it started this way. The token gives nothing else. A run's key is no secret, since the opening frame of a saved run's replay carries it, and by itself it stops, clears and talks with nobody's run. With a token that is not the run's, or of a run the server neither holds nor is about to open, a stream is handed no run and every other request is answered by its cookie. A token sent by a page on another site is read as absent. Another site's page cannot send the header from a browser either: the preflight's answer does not allow it. The token is no allowance: a run, a stream or a message counts as it does without one. However many runs a caller stopped or replaces, by cookie or by token, their next run is let in beside one of them.

The server keeps the token's SHA-256 alone, in memory: neither goes to disk or into a log. The token ends with its run, when the run is cleared, replaced or let go of, and at a restart, after which the run is its visitor cookie's alone.

`GET /events?run=<runKey>` and `GET /results?run=<runKey>` take no token: they read a run the server holds for whoever names its key, and on the hosted demo the stream leaves out the brief for anyone but the run's visitor.

## Run history in `hosted_demo` mode

In `hosted_demo` mode the run-history routes are off unless `PARACOSM_ENABLE_RUN_HISTORY_ROUTES=true` turns them on. With them on, each visitor reaches their own runs:

- A run is recorded for the visitor who started or imported it. The visitor is the one the `paracosm_visitor` cookie names, the same visitor `GET /sessions` lists saved sessions for. The store keeps a SHA-256 of the visitor id with the run, never the cookie value, and no answer holds it.
- `GET /api/v1/runs` and `GET /api/v1/runs/aggregate` hold the caller's runs alone; `total`, `hasMore` and every filter work inside them.
- `GET`, `HEAD`, `/swarm`, `/replay` and `/replay-result` for a run another visitor holds answer exactly as they do for a run id no run has (`404`).
- `GET /api/v1/bundles/:bundleId` and its `/aggregate` answer with the caller's members of the bundle. A bundle with none of them answers `404`, as a bundle no run is in does.
- `POST /api/v1/library/import` stores a run as the caller's. A caller that sent no cookie gets a `paracosm_visitor` cookie with the answer. Each import is stored under a run id of the caller's own, made from the caller and the artifact's `metadata.runId`, and the stored copy carries that id in its `metadata.runId`; the response's `runId` is the id to read it by. The same artifact imported twice by one visitor is one run (`alreadyExisted: true` the second time). An artifact whose run id is one of the caller's own runs answers `alreadyExisted: true` with that id. An artifact whose run id another visitor's run holds is imported as any other is. `addToBundle` puts the caller's runs under that bundle id; each visitor reads their own runs in it.
- A caller that sent no cookie lists no run and reads none.
- A request that carries the admin credential (`ADMIN_WRITE=true`, `ADMIN_TOKEN` set, and a matching `X-Admin-Token` header) reaches every run, and its imports keep the run id their artifact carries.
- A run recorded with no visitor, which is every run recorded before runs had owners, is reached with the admin credential alone.
- Every answer of these routes carries `Cache-Control: no-store` and `Vary: Cookie`.

A local server and `platform_api` mode answer every caller that reaches the routes with every run.

## Endpoint index

| Method | Path | Purpose |
|--------|------|---------|
| GET    | `/api/v1/runs` | List runs with filters and pagination |
| GET    | `/api/v1/runs/aggregate` | Rollup stats for the filtered set |
| GET    | `/api/v1/runs/:runId` | Run record + full RunArtifact JSON |
| GET    | `/api/v1/runs/:runId/swarm` | Final agent-swarm snapshot (lightweight) |
| POST   | `/api/v1/runs/:runId/replay` | Re-run each between-turn step of the stored artifact and check the state saved after it |
| POST   | `/api/v1/runs/:runId/replay-result` | Record a client-side replay outcome |
| GET    | `/api/v1/bundles/:bundleId` | Bundle metadata + member RunRecords |
| GET    | `/api/v1/bundles/:bundleId/aggregate` | Bundle-scoped rollup |
| POST   | `/api/v1/library/import` | Import an externally-produced RunArtifact |
| GET    | `/api/v1/demo/status` | Public-demo capability flags (always reachable) |
| POST   | `/scenario/store` | Store a scenario in this visitor's memory; with `saveToDisk`, write it to the scenarios folder and the shared catalog instead (admin credential) |
| POST   | `/compile` | Compile a scenario JSON into the shared catalog under an id that names nothing yet; with `"studio": true`, a Studio preparation listed to its maker alone |
| GET    | `/scenario/source?id=` | The file a scenario was made from, as Studio's creator opens it, and its digest |
| GET    | `/schema/scenario-source.json` | The scenario source schema as a JSON Schema file |
| GET    | `/scenarios/mine` | This visitor's saved drafts and Studio preparations |
| DELETE | `/scenarios/mine?id=` | Delete this visitor's own draft and Studio preparation of an id |
| POST   | `/api/quickstart/compile-from-seed` | Start or resume compilation from a brief |
| POST   | `/api/quickstart/compile-from-seed/status` | Read a job's status and result |
| POST   | `/api/quickstart/generate-actors` | Write the leaders of a run of one scenario |
| POST   | `/api/quickstart/simulate-intervention` | Run a subject under an intervention and return its `RunArtifact` |
| GET    | `/rate-limit` | The day's run allowance, the hour's chat messages and, on the hosted demo, the compile allowance and host model settings |
| POST   | `/chat` | Ask one person of a run a question: the caller's live run, the example run or a saved run |
| GET    | `/chat-example-run.json` | The record of the example run Chat lists and talks with when a visitor has no run on screen |
| GET    | `/admin-config` | What the dashboard may show: server mode, run caps and bounds, batch concurrency, key presence, the key idle time |
| GET    | `/leader-prompt` | The exact opening inputs and a sample turn for a written leader in the selected scenario |
| POST   | `/leader-prompt` | The same for a leader the body carries, changed or written on Run |
| GET    | `/scenarios` | The scenarios this visitor can run, with their figures, leaders and labels |
| POST   | `/chat/forget` | Close the chat agents that hold one conversation of this visitor's |
| POST   | `/forget-keys` | Drop the run and chat agents that hold this visitor's keys, or the keys the body names |
| POST   | `/api/event` | Hosted demo only: one page view from the consent bar, or one named dashboard or landing page event, forwarded as the public page it names to the site's Plausible count |
| GET    | `/landing-replay.json` | The digest of the saved pair run the landing page replays on its first screen |
| DELETE | `/api/v1/runs/by-key/:runKey` | Deletes one run whole: every leader record under its run key (the `bundleId` of two leaders and more, the `runId` of one; a leader record's own id names its run too), each record's run file (`v3-*.json`) in the runs folder, and the saved replay they share unless an admin pinned it; a key no record holds names a saved replay of the caller's, which goes the same way. On the hosted demo it reaches the caller's own runs (or every run with the admin token), on a local server every run, and under the platform API it asks the admin token. A run out of reach, or with one record out of reach, is answered `404 not_found` and nothing is deleted; a run still running or saving is answered `409 run_in_progress`; a run history store that cannot delete records is answered `501 delete_not_supported` before anything goes. Every file is checked first, and a file the server cannot check stops the delete with nothing gone; the replay and the files go before the records, so a delete that stops part way (`500 delete_failed`) can be sent again. A run deleted is let go from the server's memory too, so `/results?run=` and `/events?run=` answer it as unknown. `200 { "deleted": { "records": 2, "files": 2, "sessions": 1 } }` |
| GET    | `/api/v1/runs/scenarios` | Every scenario the caller's runs were made in, with its count of runs (a run of several leaders counted once), most first: `{ "scenarios": [{ "scenarioId": "mars-genesis", "runs": 12 }] }`. Library's scenario filter lists them. Gated as the other run-history routes |
| GET    | `/api/v1/runs/held?keys=k1,k2` | Which of the launch keys given (up to 50) the server holds for this caller, as a run record or a saved replay: `{ "held": ["k1"] }`. Library asks it of the runs its browser keeps, so a run the server holds is one row and a run kept in the browser only stands in its own group. Gated as the other run-history routes |
| GET    | `/sessions` | The saved sessions this caller may list (on the hosted demo, their own and the pinned ones). Each row says `recorded`: whether a run record links it by its id (a record that shares only its run key, its link not yet written, does not count). A row no record links, and no admin pinned, carries its `outcome` and `trajectory` read once from its frames, since Library lists it as a row of its own, and `launchKey`, the key its run opened with, by which Library deletes the copy the browser keeps of that run too. A Digital Twin's saved run carries `kind: "digital-twin"` and `twin`, the names of its subject and its intervention (`{ "subject": "...", "intervention": "..." }`, each cut at 120 characters, and empty where the name is only spaces; `intervention` is `null` for a run with no change). A saved baseline carries `baselineOf`, the id of the run it is a baseline for, and that run carries `baseline`, the id of its newest one, each while the list holds the other. A Simulation's row carries none of these |
| GET    | `/sessions/examples` | The example runs every visitor may open: each saved session an admin pinned, and the one the landing page replays while the session store holds it. A run the landing page replayed before the one it replays now is left out; `?replay=<id>` still opens it. The hosted demo pins that one at startup, so no later save evicts it, and logs a warning when the store does not hold it. Each answers `{ id, scenarioId, scenarioName, title, createdAt, leaders, turns, costUSD, durationMs, outcome, trajectory }`, read from its saved frames; `outcome` is shaped as in `GET /api/v1/runs?group=run`. Watch and Reports open one as `?replay=<id>` |

---

## `GET /api/v1/runs`

List runs newest-first with optional filters.

**Query parameters**

| Param | Type | Notes |
|-------|------|-------|
| `mode` | `turn-loop` \| `batch-trajectory` \| `batch-point` | Filter by simulation mode |
| `sourceMode` | `local` \| `hosted_demo` \| `platform_api` | Server mode that produced the run |
| `scenario` | string | Filter by `scenarioId` |
| `leader` | string | Filter by `actorConfigHash` |
| `bundleId` | string | Scope to one Quickstart submission |
| `runKey` | string | The one run with this run key, or the run one of whose leader records has this `runId` |
| `q` | string | Full-text match on actor name, archetype and scenario id |
| `createdFrom` | ISO 8601 instant | Runs made at or after it. With `group=run`, a run counts by its first leader record |
| `createdBefore` | ISO 8601 instant | Runs made before it, the instant itself left out |
| `sortBy` | `date` \| `scenario` \| `turns` \| `cost` \| `runtime` (and with `group=run`, `leaders` \| `outcome`) | Default `date`; any other value reads as `date`. `runtime` is the run's time, its longest leader's with `group=run`; a run that records none comes last either way |
| `sortOrder` | `desc` \| `asc` | Default `desc` |
| `group` | `run` | One row a run instead of one row a leader record (below) |
| `limit` | number | Default 50, clamped to `[1, 500]` |
| `page` | number | A page of `limit` rows, from 1; when given it wins over `offset` |
| `offset` | number | Default 0, clamped to `[0, ∞)` |

Without `group`, each row is one leader record, as below.

**200 response**

```json
{
  "runs": [
    {
      "runId": "run_a1b2c3d4-...",
      "createdAt": "2026-04-30T12:34:56.789Z",
      "scenarioId": "mars-genesis",
      "scenarioVersion": "1.2.0",
      "actorConfigHash": "leaders:9f2c...",
      "economicsProfile": "standard",
      "sourceMode": "local",
      "createdBy": "anonymous",
      "costUSD": 0.34,
      "durationMs": 217000,
      "mode": "turn-loop",
      "actorName": "Maya Patel",
      "actorArchetype": "industrialist",
      "bundleId": "8b1e...",
      "summaryTrajectory": [0.42, 0.46, 0.51, 0.48, 0.44, 0.39, 0.36, 0.33],
      "summaryMetric": "morale"
    }
  ],
  "total": 132,
  "hasMore": true
}
```

**With `group=run`.** One row a run: the leader records of one launch taken together, named by the run key, which is the `bundleId` of a run of two leaders and more and the `runId` of a run of one. `total` counts runs, a search that matches one leader keeps the whole run, and the answer says the page, the page count and the order its rows are in (an unknown `sortBy` reads as `date`).

```json
{
  "runs": [
    {
      "runKey": "8b1e...",
      "runIds": ["mars-genesis-the-visionary-1765185240000", "mars-genesis-the-engineer-1765185241000"],
      "leaderCount": 2,
      "leaders": [{ "runId": "mars-genesis-the-visionary-1765185240000", "name": "Aria Chen" }, { "runId": "mars-genesis-the-engineer-1765185241000", "name": "Dietrich Voss" }],
      "scenarioId": "mars-genesis",
      "createdAt": "2026-12-08T09:14:00.000Z",
      "turns": 6,
      "costUSD": 0.34,
      "durationMs": 248976,
      "outcome": { "kind": "verdict", "name": "Dietrich Voss" },
      "trajectory": [30, 34, 39, 44, 49, 55],
      "trajectoryMetric": "population",
      "trajectoryLeader": "Dietrich Voss",
      "sessionId": "694fff92-...",
      "launchKey": "c2f4...",
      "mode": "turn-loop"
    }
  ],
  "total": 16,
  "hasMore": false,
  "page": 1,
  "pageCount": 1,
  "pageSize": 24,
  "sortBy": "date",
  "sortOrder": "desc",
  "sortKeys": ["scenario", "leaders", "turns", "date", "cost", "outcome"]
}
```

In a list of leader records `costUSD` is that leader's own. What the launch's verdict cost is `verdictCostUSD`, on one record of the launch and no other, so a sum over the records counts it once; `totalCostUSD` of `GET /api/v1/runs/aggregate` and a bundle's `costTotalUSD` hold it.

`leaders` names the first two leaders; a run of three and more is read by `leaderCount`, and `GET /api/v1/bundles/:bundleId` lists them all. `outcome.kind` is `verdict` (a pair's winner), `tie`, `ranked` (the first of a ranking of three leaders and more), `stopped` or `failed` (with the `turn`), or `none`. `costUSD` adds up every leader's cost and the verdict's, `durationMs` is the longest leader's, `trajectory` is the winner's summary trajectory (else the first leader's), `trajectoryLeader` names the leader whose record it was read from, `trajectoryMetric` names the metric it draws (`population` for every run the engine makes; absent for a record kept before the metric was), and `launchKey` is the key `/setup` minted, which the saved replay keeps as its `runKey`.

Note: `artifactPath` is stripped from the public projection of every record, including bundle members. Artifacts in run answers, `/simulate`, `/api/quickstart/simulate-intervention`, `/results` and SSE `result` frames (including saved-session and held-run replay) omit `scenarioExtensions.outputPath`. Use `GET /api/v1/runs/:runId` to load the artifact JSON.

## `GET /api/v1/runs/aggregate`

Rollup counters across the filtered set.

**Query parameters:** `mode`, `sourceMode`, `scenario`, `leader`, `q`, `createdFrom` and `createdBefore` (same semantics as `/runs`), and `group=run` to count runs rather than leader records: each run once, its cost every leader's and the verdict's, its time its longest leader's.

**200 response**

```json
{
  "totalRuns": 132,
  "totalCostUSD": 47.62,
  "totalDurationMs": 28800000,
  "replaysAttempted": 18,
  "replaysMatched": 17
}
```

## `GET /api/v1/runs/:runId`

Single run record plus the full RunArtifact loaded from disk.

**200 response**

```json
{
  "record": {
    "runId": "run_a1b2...",
    "sessionId": "<uuid>",
    "...": "all fields from /runs response"
  },
  "artifact": { "metadata": { "...": "..." }, "trajectory": { "...": "..." } }
}
```

`sessionId` is the session-store id the run's events were saved under. Populated for runs whose broadcast `autoSaveOnComplete` pass succeeded and whose saved session the store still holds; omitted on legacy rows (runs persisted before the link wire-up), runs whose save was skipped (`below_min_turns` / `partial_completion`), runs whose saved session the store has since evicted, every run while the session store cannot be read, and runs persisted by code paths that bypass the broadcast handler (CLI batch runs, replay-only flows). Consumers can build a deep link to the live SSE replay endpoint with `https://<host>/sim?replay=<sessionId>&tab=viz` when this field is set.

**Status codes**

- `404 not_found` — `runId` not in the run-history store
- `410 artifact_unavailable` — record exists but `artifactPath` was never preserved (legacy run)
- `410 artifact_unreadable` — file was preserved but is missing or unreadable on disk. `missing: true` beside it says the file is not there (the server removes run files after `OUTPUT_RETENTION_DAYS`, 30 by default, and keeps their records); without it a read failed, or the file holds no JSON, and another request may answer
- `410 artifact_outside_runs_dir` — the record's artifact path resolves outside the server's runs directory (`PARACOSM_OUTPUT_DIR`, else `<cwd>/output`, links resolved); the file is not read. A record imported before imports wrote their own copy can carry such a path.

A `410` from `GET` also carries the run's `record`, as a `200` does, so a reader shows what the record holds without its file.

The runs directory is resolved from the environment the server was started with. The server's own runs (`/setup` and `/simulate`) write their output files there, as imports do, so every record the server stores points into it. A digital-twin run through `/api/quickstart/simulate-intervention` returns its artifact without writing an output file. Like any run, its stream frames are held in `<APP_DIR>/.live-runs/<key>.json` until the run is dropped. The `result` frame of a run that finishes, written before `complete`, carries the artifact the answer carries, and with it the subject and the intervention as the route kept them. A run that finishes is saved from those frames as a session (`data/sessions.db`), as a `/setup` run is, so its saved session holds them too, for as long as the session is kept. Text a model wrote in the other frames (a decision, a report, an event, a forged tool's code and tests) can name either, since the run's prompts include both. The run's prompts carry the fields the route keeps: the subject's `id`, `name`, `profile`, `signals` and `markers`, and the intervention's `id`, `name`, `description`, `duration` and `adherenceProfile`. The route drops any other field, `personality`, `conditions`, `category`, `mechanism` and `targetBehaviors` among them. The server's log lines for the run leave out its decisions' text, its events' titles and categories, the replies a schema refused, and the names its models give effects and tools.

The server resolves the path, opens the resolved file once without following a link at its last component, checks that the path still resolves inside the runs directory to that same open file, and reads from it. On Linux it also reads the path the kernel holds for the open file (`/proc/self/fd/<n>`) and refuses the file when that path is outside the runs directory, so a parent directory swapped between the checks cannot point the read elsewhere. An entry that changes between the check and the read answers `410 artifact_unreadable`, or `410 artifact_outside_runs_dir` when it then resolves outside the runs directory.

`HEAD /api/v1/runs/:runId` answers `200`, `404` or `410` with no body. It checks the record's path text against the runs directory and does not open the file or resolve links, so a `200` there can still be a `410` on `GET`.

## `GET /api/v1/runs/:runId/swarm`

Final agent-swarm snapshot for the run — every agent's name, department, role, mood, family edges, and last short-term memory entries. Lighter payload than the full RunArtifact when the consumer (network viz, org-chart UI, family-tree renderer) only needs the roster.

**200 response**

```json
{
  "runId": "run_a1b2c3d4-...",
  "swarm": {
    "turn": 6,
    "time": 6,
    "population": 98,
    "morale": 0.72,
    "births": 1,
    "deaths": 2,
    "agents": [
      {
        "agentId": "agent-001",
        "name": "Maria Chen",
        "department": "engineering",
        "role": "lead-engineer",
        "rank": "lead",
        "alive": true,
        "marsborn": false,
        "psychScore": 0.84,
        "age": 6,
        "generation": 0,
        "partnerId": "agent-014",
        "childrenIds": ["agent-072"],
        "featured": true,
        "mood": "focused",
        "shortTermMemory": [
          "Repaired the backup oxygen line.",
          "Argued with logistics over the rover schedule."
        ]
      }
    ]
  }
}
```

**Status codes**

- `404 not_found` — unknown `runId`
- `404 swarm_not_captured` — run exists but did not produce a swarm (e.g., `batch-point` mode that bypassed the turn loop)
- `410 artifact_unavailable` — record exists but the artifact file was never preserved
- `410 artifact_unreadable` — file is missing or unreadable on disk
- `410 artifact_outside_runs_dir` — same as `/runs/:runId`

Equivalent SDK access: `WorldModel.swarm(artifact)` (or `artifact.finalSwarm` directly). Derived helpers: `WorldModel.swarmByDepartment(artifact)`, `WorldModel.swarmFamilyTree(artifact)`.

## `POST /api/v1/runs/:runId/replay`

Re-run each between-turn step the stored artifact recorded, from the state the run started it from, and report whether every fresh state equals the state the run saved right after that step (`scenarioExtensions.kernelSnapshotsAfterProgression`) under canonical JSON. A 200 result is persisted to the run-history store, so `/runs/aggregate` counters reflect every replay that compared.

**No request body.**

**200 response**

```json
{ "matches": true,  "divergence": "" }
```

```json
{ "matches": false, "divergence": "/scenarioExtensions/kernelSnapshotsAfterProgression/3/state/metrics/population (188 vs 186)" }
```

**Status codes**

- `404 not_found` — unknown `runId`
- `410 artifact_unavailable` / `410 artifact_unreadable` / `410 artifact_outside_runs_dir` — same as `/runs/:runId`
- `410 scenario_unavailable` — the scenario referenced by the artifact is not in the active catalog
- `422 replay_preconditions_unmet` — replay refused, with the underlying `WorldModelReplayError` message: the artifact holds no snapshots or no decisions, it was saved before the turn loop kept the state after each between-turn step, or it lacks the state a step started from or the state after a turn's step, which replay cannot verify a run without ([#235](https://github.com/framerslab/paracosm/issues/235)). No result is recorded.

## `POST /api/v1/runs/:runId/replay-result`

Record a client-side replay outcome (used by the dashboard's verification loop when replay runs in the browser instead of the server).

**Request body**

```json
{ "matches": true }
```

**Responses**

- `204 No Content` on success
- `400 invalid_json` — body did not parse
- `400 matches must be a boolean` — `matches` field missing or wrong type
- `404 not_found` — unknown `runId`
- `413 body_too_large` — the body is over 16 KiB (16,384 bytes); nothing is recorded

## `GET /api/v1/bundles/:bundleId`

Bundle metadata plus the member RunRecords, sorted by `createdAt` ascending. Used by the Compare modal as its entry-point fetch.

**200 response**

```json
{
  "bundleId": "8b1e...",
  "scenarioId": "mars-genesis",
  "createdAt": "2026-04-30T12:34:56.789Z",
  "memberCount": 3,
  "members": [
    { "runId": "run_...", "actorName": "Maya Patel", "...": "RunRecord" }
  ]
}
```

**Status codes**

- `404` — bundle id has no members
- `501` — store implementation does not support bundle queries (only the noop in-memory store hits this)

## `GET /api/v1/bundles/:bundleId/aggregate`

Bundle-scoped rollup. Used by the Compare modal's `AggregateStrip`.

**200 response**

```json
{
  "bundleId": "8b1e...",
  "count": 3,
  "costTotalUSD": 1.07,
  "meanDurationMs": 218000,
  "outcomeBuckets": {}
}
```

`outcomeBuckets` is currently always `{}` — outcome classification is queued for the v2 fingerprint extraction pass. The dashboard treats an empty map as "data unavailable" gracefully.

## `POST /api/v1/library/import`

Import an externally-produced RunArtifact (Studio JSON drop, shared export, replay clone) so it shows up in the Library tab. The artifact is enriched into a RunRecord and inserted into the active store.

The server keeps its own copy of each imported artifact: it writes the artifact to a new file, `v3-imported-<hash of runId>-<random suffix>.json`, in its runs directory (`PARACOSM_OUTPUT_DIR`, else `<cwd>/output`) and the record's artifact path points at that file. The file is created exclusively: an entry already at that name, a link included, is never followed or overwritten. No file path is taken from the request; a `scenarioExtensions.outputPath` in the imported artifact is dropped from the stored copy. `GET /api/v1/runs/:runId` then serves the imported artifact.

When two imports of one `runId` arrive together, the record stored first is kept with its file; the other import answers `alreadyExisted: true` and removes the file it wrote. An import whose record cannot be read back right after its insert keeps its file and answers `alreadyExisted: false`.

The server writes the copy as compact JSON. One client address imports at most `PARACOSM_IMPORTS_PER_DAY` new runs a day (UTC), 500 unless set; a run id the store already holds is not counted. An import past the limit answers `429` with `Retry-After` set to the seconds until the next UTC midnight and `{ "error": "Daily import limit reached. Try again tomorrow." }`, with `bundleId` and `insertedSoFar` for a bundle part of which was stored before the limit.

The output-retention sweep at boot (`OUTPUT_RETENTION_DAYS`, default 30, removes `v3-*.json` files older than that) and `POST /admin/data/wipe` with `wipeOutput: true` (removes `v3-*.json` files) work on the same runs directory, so they remove imported copies as they do run output. Neither removes any other file in the directory.

**Request body — single**

```json
{ "artifact": { "metadata": { "...": "..." }, "trajectory": { "...": "..." } } }
```

**Request body — bundle (1–50 artifacts share one bundleId)**

```json
{ "artifacts": [ { "...": "RunArtifact" }, { "...": "RunArtifact" } ] }
```

The route gives the bundle a new id, `bundle_` and a random UUID. With `addToBundle` set to an id of that form, such as the `bundleId` an earlier request's response gave or a new one the caller makes, the artifacts go in that bundle instead, and the response answers that id:

```json
{ "addToBundle": "bundle_8b1e...", "artifacts": [ { "...": "RunArtifact" } ] }
```

**A bundle over the request body limit**

The server refuses a request body over its limit, 5 MiB (5,242,880 bytes) unless `MAX_REQUEST_BODY_BYTES` sets another, with `413` and `Request body too large. Maximum N bytes.` A run saved with `captureSnapshots` carries three kernel snapshot sets in `scenarioExtensions` (`kernelSnapshotsPerTurn`, `kernelSnapshotAtStart`, `kernelSnapshotsAfterProgression`), which replay and fork read from the server's copy, so a bundle of such runs can pass the limit.

The Studio tab sends a bundle in one request when its JSON fits the limit, and otherwise in parts of whole runs, in the bundle's order, each part under the limit. The page names a new bundle in `addToBundle` on every part, the first included, so a part the server stored but whose reply was lost is in the bundle a later promote adds the rest to. Every run goes whole, its snapshots included. A part the server refuses with `413` and a lower limit is made again under that limit. A run whose JSON alone passes 5 MiB goes in one request with the rest of the bundle until the server has stated its limit, so a server started with a higher limit takes it; a run alone over the stated limit is refused with one message naming it, its size and the limit. The import stops at the first part the server does not take, and the page says which runs were imported, into which bundle, and which were not; promoting the same bundle again, from the same file dropped again included, adds the rest to that bundle while the Studio tab stays open.

**Responses (single)**

```json
{ "runId": "run_a1b2...", "alreadyExisted": false }
```

**Responses (bundle)**

```json
{
  "bundleId": "bundle_8b1e...",
  "runIds": ["run_a1b2...", "run_c3d4..."],
  "alreadyExisted": [false, false]
}
```

`alreadyExisted` is `true` for any artifact whose `metadata.runId` was already present in the store — re-imports collapse to the existing row instead of duplicating.

**Status codes**

- `201 Created` — single or full bundle inserted
- `400 Invalid artifact body` / `400 Bundle item N is not a valid RunArtifact` — Zod validation failed (shape or content)
- `400 Invalid bundle` — bundle missing `artifacts` array, exceeds the 50-artifact cap (`MAX_BUNDLE_SIZE`), or has an `addToBundle` that is not `bundle_` and a lowercase UUID
- `413`: the request body is over `MAX_REQUEST_BODY_BYTES` (5 MiB by default); the error states the limit
- `500` — store insert raised; the response includes `failedRunId` and (for bundles) `bundleId` and `insertedSoFar` so the client can show partial-success state and retry the broken artifact

## `GET /api/v1/demo/status`

Always reachable (not gated by `paracosmRoutesEnabled`). Lets a public-demo client probe what the running server allows.

**200 response**

```json
{
  "mode": "local",
  "replayAvailable": true,
  "authenticatedApiAvailable": false
}
```

`mode` is one of `local`, `hosted_demo`, `platform_api`. `replayAvailable` is `false` only in `platform_api` mode (where replay needs an authenticated path that is not yet exposed). `authenticatedApiAvailable` is `true` only in `platform_api` mode with `ADMIN_WRITE=true` and `ADMIN_TOKEN` set, the credential `/api/v1` takes there.

## `POST /api/event`

Served on the hosted demo alone (`PARACOSM_HOSTED_DEMO=true`); elsewhere the path answers `404`. Only the site itself counts, the hosted demo whose `PARACOSM_ALLOWED_ORIGINS` lists `https://paracosm.agentos.sh`; any other one answers `204` and forwards nothing. It takes page views and named events. The consent bar's script sends one page view per public path. The landing page and dashboard send named interaction events, and a displayed missing page sends one named count. The server forwards each to the shared Plausible instance with the visitor's `User-Agent` and address, as Plausible's [events API](https://plausible.io/docs/events-api) asks. The address is the connection's, or the `PARACOSM_CLIENT_IP_HEADER` header's value as the rate limits read it. The count limit below keys on it as the other per-client limits do (an IPv6 address by its /64), holds it in memory only, and drops it when its minute ends.

**When a browser sends it.** Both kinds go while the visitor's count purpose is on. The count is on before the visitor answers the consent bar, and stops on Reject all, on the count's own switch, or when the browser sends Global Privacy Control or Do Not Track. The dashboard reads the consent bar's current answer at each action and keeps no queue, so an action made while the count is off is never sent later. A page with no consent bar, which is every self-hosted server, sends neither kind. Google Analytics 4 and PostHog receive run metrics and the named events' fixed fields after a yes to measure, each hit with the public page's address and no query, run id or referring address. A replay of a saved run reports the cost its session's meta lists (`totalCostUSD` from `GET /sessions/:id`). Microsoft Clarity marks events by name and adds numeric metrics as recording tags after a yes to record. These tools receive events from the browser. The missing-page event goes to the count receiver alone.

**Request body** (any content type; at most 4,096 bytes)

A page view:

```json
{ "n": "pageview", "u": "/sim" }
```

`u` is the page's path. The server forwards one of the site's public pages in its place, on the counted domain: `/` (for `/` and `/index.html`), `/sim` (for `/sim` and any path under it, whose rest is never sent), one of `/about`, `/faq` and `/contact`, or a built API docs page under its own path. Queries and fragments stay out of the count. No referrer is sent: the server ignores any other field of a page view's body.

A named event with listed string fields:

```json
{ "n": "qs_pair_switch", "u": "/sim", "p": { "to": "2" } }
```

The body holds exactly `n`, `u` and `p`. `n` names an event in the table. `u` is the page the event belongs to. Landing events use `/`, dashboard events use `/sim` and missing-page events use the fixed value `/404`; `leader_card_open`, which both send, uses the page that sent it. `p` holds exactly that event's fields, each a string from the field's list, and `{}` for an event with no fields. The server copies those values and nothing else. Another name, a missing, extra or inherited field, a value off its list, free text, a number, an array or `null` in place of a value, a key other than `n`, `u` and `p`, or a malformed path answers `400`, and nothing is forwarded. An event sent from a page other than its own answers `204`.

| Event | Sent when | Fields and their values | Clarity |
|-------|-----------|-------------------------|---------|
| `qs_view` | The Run screen's input shows, once its state is known | `state`: `ready`, `no_run_left`. `entry`: `direct`, `from_landing`, `from_tab` | Yes |
| `qs_start` | An enabled Start takes a press | `picked`: `yes`, `no` (whether the visitor picked a leader under Who do you think will win?). `key`: `host`, `own`, `server`. `size`: `2`, `3_8`, `9_24`, `25_100`, `101_300` | Yes |
| `run_started` | A launch from the Run screen opens Watch | `key`: `host`, `own` | Yes |
| `run_failed` | That launch ends before its run opens | `reason`: `no_run_left` (the address's free runs of the day), `demo_limit` (the demo's across every address), `capacity`, `network`, `key_refused`, `other` | Yes |
| `qs_how_open` | The header opens How it works | none | No |
| `qs_no_run_left_view` | The Start band shows the daily limit | none | Yes |
| `qs_no_run_left_action` | At that limit, a visitor picks the offered replay or Settings | `action`: `replay_last`, `add_key` | Yes |
| `saved_run_shown_instead` | A home page run key or Run this what-if, pressed with no free run left, plays a saved run on Watch in place of a run (the what-if is not compiled) | `reason`: `no_free_run`, `demo_limit` (the demo's free runs across every address are used up) | Yes |
| `qs_pair_switch` | The narrow layout shows the other leader of a pair | `to`: `1`, `2` | No |
| `qs_prompt_open` | A written leader’s full prompt opens | `side`: `left`, `right` | Yes |
| `tab_change` | A visitor picks a different section in the header's section row or its More menu; links inside a page that open another section are not counted | `to`: `quickstart`, `sim`, `reports`, `studio`, `viz`, `chat`, `library`, `settings`, `about` | No |
| `mk_tab` | A visitor chooses the other tab of the Run screen's row, Simulation or Digital twin, by press or by key | `to`: `simulation`, `twin` | No |
| `mk_start` | An enabled Start takes a press on either tab of the Run screen | `tab`: `simulation`, `twin`. `key`: `host`, `own`, `server` | No |
| `library_view` | Library is drawn, by a tab press or by an address that opens on it | `from`: `tab`, `link` | No |
| `library_run_open` | A run opens in Library's panel | `kind`: `own`, `example`, `browser`. `from`: `list`, `table`, `link` (`gallery`, the view the list replaced, stays readable in counts already sent) | Yes |
| `library_panel_key` | A key of the open run's panel takes a press | `key`: `watch`, `reports`, `compare`, `export_json`, `export_html`, `export_pdf`, `copy_link` | No |
| `library_run_check` | The panel's Replay check answers | `result`: `same`, `differs`, `failed`, `refused` (the run's file lacks what a replay needs) | Yes |
| `library_run_delete` | A run is deleted from its panel | `kept`: `server`, `browser` | Yes |
| `lp_demo_open` | The landing page's Run a what-if key, the header's Run key on the landing page, the replay's link to the demo, its Read the whole scenario link or a scenario row's Run this scenario key opens `/sim`, or Run this what-if sends the visitor's own what-if to Quickstart (the text is never in the event); on the digital twin API page, its Run a digital twin key or its closing line's link opens the Digital twin tab, counted under `/digital-twin` | `from`: `hero`, `header`, `closing`, `replay`, `replay_scenario`, `scenario`, `size`, `whatif`, `twin_page`, `twin_page_closing`. `state`: `run_left`, `no_run_left`, `unknown` | Yes |
| `lp_copy` | A press of a copy key on the landing page, or on the digital twin API page, counted under `/digital-twin` | `what`: `install`, `example`, `fork`. `result`: `copied`, `refused` | Yes |
| `lp_replay` | The landing page's saved-run replay starts by itself, is played, paused or stepped, reaches the verdict, or is played again | `action`: `auto_start`, `play`, `pause`, `step`, `end`, `again`. `motion`: `full`, `reduced`, the visitor's reduced-motion setting when the event is sent | Yes |
| `lp_run_open` | A person, a tool or a source of the landing page's saved run is opened by a press on a field or in the trace, or a source's own page is followed | `kind`: `person`, `tool`, `source`, `link` | Yes |
| `leader_card_open` | A leader's card opens for the first time in a page view, from the leader's name on the landing page's saved run or on Watch; counted under the page that sent it, `/` or `/sim` | `surface`: `home`, `watch`. `trait_model`: `hexaco`, `ai_agent`, `other` (another trait model), `none` (a leader with no recorded scores) | No |
| `lp_look` | The landing page's look switch | `to`: `light`, `dark` | No |
| `lp_github_open` | The repository opens from the landing page: the header's GitHub key, Star on GitHub on the first screen, or the trust line's link | `from`: `header`, `hero`, `trust` | Yes |
| `lp_social_open` | One of Frame.dev's social keys in the landing page's foot takes a press | `network`: `x`, `linkedin`, `github`, `discord` | Yes |
| `page_404` | A missing page is displayed while counting is enabled | `kind`: `page`, `docs` | No |
| `github_open` | The header's GitHub key takes a press in the dashboard | `from`: `header` | No |
| `studio_arrive` | Studio's Author tab comes into view, by any way in | `from`: `tab`, `address`, `history`, `edit` | No |
| `studio_file_open` | A file is dropped or chosen on Studio's Author tab | `kind`: `scenario`, `run`, `bundle`, `refused` | No |
| `studio_create` | A scenario opens in Studio's scenario creator | `from`: `blank`, `template`, `builtin`, `file`, `yours`, `watch`, `reports`, `run`, `settings` | No |
| `studio_view` | A visitor chooses another view of the scenario creator | `to`: `form`, `both`, `json`, `preview` | No |
| `studio_save` | Save takes a press in the scenario creator | `result`: `saved`, `refused_size`, `refused_limit`, `offline`, `failed` | No |
| `studio_run` | Run takes a press in the scenario creator | `result`: `opened`, `prepared`, `refused_limit`, `failed`. `key`: `host`, `own`, `server` | No |
| `studio_run_started` | The Run tab accepts a run of the scenario Studio handed to it | `key`: `host`, `own`, `server` | No |
| `studio_download` | Download takes a press in the scenario creator | `result`: `downloaded`, `failed` | No |
| `studio_copy_link` | Copy link takes a press in the scenario creator | `result`: `copied`, `refused` | No |
| `chat_open` | Chat shows, once a page load, the first time it shows: by the address the page was loaded on, a link to a person on another tab, a change of tab, or beside the run on Watch or Visualization | `from`: `tab`, `address`, `link`, `beside` | No |
| `chat_person_choose` | A person is chosen in Chat: a row of the list, a ring of the map, a row while Find holds words, a starting row, the other colony's tab keeping the person, a link (an address, a name under About), or a name pressed on Watch, in Reports or on Visualization's person card. The back and forward keys send none | `from`: `list`, `grid`, `find`, `start`, `colony`, `link`, `watch`, `reports`, `viz` | No |
| `chat_message_send` | A message leaves for `POST /chat`: typed and sent, or a pressed question; the conversation's first or a later one | `how`: `typed`, `question`. `turn`: `first`, `later` | No |
| `chat_answer` | The answer to a sent message ends: it arrived, was stopped, failed, or was refused by the hour's limit of the visitor's address, the demo's, or the limit on answers at once | `result`: `answered`, `stopped`, `failed`, `limit_visitor`, `limit_demo`, `busy` | No |
| `chat_source_follow` | A turn's link to Watch is pressed in Chat: on the person's line of turns, under an answer, or among the records the model was given and did not name. Opening and folding an answer's events sends none | `where`: `spine`, `under`, `more` | No |

The prompt event records one open. `left` is the first written card and `right` the second, including on the narrow switch. Closing, retrying and moving between parts send no additional event.

`size` gives the number of leaders as a range: 2, 3 to 8, 9 to 24, 25 to 100, or 101 to 300.

`mk_tab` records one choice of the other tab on the Run screen. A press of the tab already chosen, a tab the address opens, a tab the page restores and a press while a run starts send none. `mk_start` goes out once a press, with `qs_start` on Simulation and alone on Digital twin: `tab` is the Run tab Start was pressed on, and `key` is who pays for the run, the host's keys (`host`), the visitor's own key (`own`) or the keys of the server the dashboard runs on (`server`).

`studio_run` with `prepared` means the scenario was prepared on this press and the Run tab opened, and `opened` that an earlier preparation was still the version in hand. `studio_run_started` goes out once when Run accepts a run of the scenario the creator handed over, matched by an id this browser tab keeps and never sends; a run of another scenario sends none.

`studio_arrive` goes out once each time Studio's Author tab comes into view: `tab` for a press in the header's section row, `address` for a page loaded or reloaded on an address that names the tab, `history` for the browser's back or forward key onto one, and `edit` for a link that opens a scenario in the creator. A change inside the tab sends none. `studio_file_open` names the kind of file by what it holds, and `studio_create` the way a scenario reached the creator; neither carries a file's name, a title, an id or a typed word.

`qs_view` and `qs_no_run_left_view` count the Start band when it shows, once for a visit to Run, whichever of its two tabs shows first: the other tab, a return along the row and the first screen a failed compile brings back send no second one; leaving Run for another section and coming back counts a new view, `from_tab`.

A simulation metric:

```json
{ "n": "simulation_finished", "u": "/sim", "p": { "count": 1, "duration_ms": 1200, "cost_usd": 0.012, "tokens": 1200 } }
```

The numeric event names are `simulation_started`, `simulation_finished`, `simulation_failed`, `simulation_forked`, `simulation_saved`, `simulation_replayed`, `scenario_compiled`, `daily_limit_reached`, `keys_added` and `first_turn_seen` (the time from a home page run key's press to its run's first turn on Watch). Each event has `count: 1` and a nonnegative integer `duration_ms` of at most 86,400,000 (a day). Reported usage can add a nonnegative `cost_usd` of at most 1,000 and a nonnegative integer `tokens` of at most 1,000,000,000. An event past any of these, other properties and events attributed to another page are dropped whole.

The page that saw a run open sends its end once: `simulation_finished`, or `simulation_failed` when the run was cut or one of its leaders failed, with the whole run's spend. A pair or a batch whose leader fails ends with its other leaders, so the event goes at that end; a fork ends with its one leader's error. A page that loads, or a tab that opens, after the run began finds the run in the server's replay and sends nothing for it, also when its first connection closed before that replay ended.

**What the server forwards**

A page view goes to the instance as its name and its public page:

```json
{ "name": "pageview", "url": "https://paracosm.agentos.sh/sim", "domain": "paracosm.agentos.sh" }
```

A named event goes with its copied fields as `props` under its assigned public address:

```json
{ "name": "qs_pair_switch", "url": "https://paracosm.agentos.sh/sim", "domain": "paracosm.agentos.sh", "props": { "to": "2" } }
```

Page views cover the home page, dashboard, About, FAQ, Contact, Privacy, Terms and built API reference pages. Each displayed missing page sends a count-only `page_404` event once while counting is enabled. Its synthetic address is `/404` and its only field is `kind`, either `page` or `docs`. The unsubscribe page sends no telemetry and carries the site's foot without Analytics choices.

The count uses only the assigned public path. The rest of the path, queries, fragments, referrers and cookies stay out of the count. The request to the instance carries the visitor's `User-Agent`, and the address in `X-Plausible-IP` (the header the instance reads first) and `X-Forwarded-For`.

**Responses**

- `202`: the instance took the page view or event
- `204`: nothing was forwarded, because the request sent a privacy signal (`Sec-GPC: 1` or `DNT: 1`), came from a page on another site (the rule in "Base URL and gating"), or named a path that is no page of the site (for a named event, a path outside its assigned public page)
- `400 invalid_event`: the body is neither a page view of a path nor a named event that passes the checks above, or the request has no `User-Agent`
- `405`: a method other than `POST`
- `413 body_too_large`: the body is over 4,096 bytes
- `429 too_many_events`: the address (an IPv6 address by its /64) has sent 120 page views and named events together in its current minute, or 32 forwards are open at once across all visitors; nothing is forwarded, and `Retry-After` is 60 seconds
- `502`: the instance did not take it (refused, unreachable or slower than 5 seconds)

## `GET /landing-replay.json`

The landing page's first screen replays one saved pair run of Mars Genesis from this file. The dashboard's build writes it from the pinned run in `src/dashboard/src/landing/pinned-run.json` (cut from a saved run's replay by `scripts/cut-landing-run.mjs`; `buildLandingReplay` in `src/dashboard/src/landing/replayDigest.ts`) into `src/dashboard/dist/landing-replay.json`, and a pinned run that is not a pair of 6 to 8 turns fails the build. It holds the run's session id, scenario, seed and turns; both leaders with their HEXACO profiles, a leader's profile on another trait model where the run records one (`traitProfile`: `modelId` and `traits`), and their orders (`instructions`, which the leader's card shows in full: the orders the run records, else an empty string, and a leader with none shows its scores alone; a preset's orders are never taken, since the run may not have run on them), with where they come from (`instructionsFrom`: `run` or `none`); every measure the run tracks (`measures`: each key of its turns' `turn_done.metrics`, in the scenario's order, with its `label`, its `unit` where the label does not say it, its `format` (`number`, `percent`, `currency` or `duration`; a percent is held as a fraction) and which way is `better`, read from the run's scenario file in `scenarios/`); the people both colonies start with and the value of each measure they start with (`start.metrics`, in the order of `measures`: what the run recorded it started with, else the starting colony its opening `active_scenario` event records (the kernel's starts after the launch's own resources), else the roster as the population and the scenario file's declared starts, and a measure with none of these fails the build); for each turn, each timeline's event as the scenario or the event director wrote it, the leader's decision and its outcome class, the tools the departments forged with the judge's verdict and confidence, the population, morale, the value of each measure as the turn ended (`metrics`, in the order of `measures`, `null` where the turn holds none) and each person's state; the run's spend at the end of each turn; the verdict with the turn where the two timelines split; and what the run started from (`input`): the brief it was compiled from (`kind: "brief"`) when its `active_scenario` frame carries one, else the `labels.summary` of its scenario file in `scenarios/` (`kind: "premise"`), and a pinned run with neither fails the build. The pinned run is the team's own, so a brief in it is never a visitor's. The replay's head shows that text under the run's name, the brief in quotation marks, cut at a word to two lines at 1,440 px and three at 390 px, with a Read the whole scenario link to the same place as the replay's own link. Each frame of the replay pairs what happened with a table of every measure in `measures`: turn 0 the values both colonies start with, each turn both colonies' values, the gap and both colonies' trend so far, and the verdict the measures where the colonies end furthest apart. The page asks no model and no saved-run store for anything. A build that holds no digest answers `404`, and the page says no saved run ships with that copy. When this server holds the saved session, the replay's link says "Open this run in the demo" and opens `/sim?replay=<session id>&tab=sim` on Watch at the frame the replay shows (`watchTurn=<turn>`, or `watchTurn=end` at the verdict), and the verdict links to the whole run from turn 1; otherwise it says "Open the demo" and opens `/sim`.

## `POST /chat`

Asks one person of a run a question and answers in that person's voice. The body names the person by id and, optionally, the run:

```json
{
  "run": "example",
  "agentId": "col-erik-lindqvist",
  "leader": "Aria Chen",
  "message": "What happened to you at turn 2?",
  "conversation": "3f0c1a52-9d1e-4a57-b1a6-0c1f3e0b7a11",
  "history": [{ "role": "user", "content": "What happened to you at turn 2?" }]
}
```

- `run` names a run that answers for every visitor: `"example"`, the example run from the record the dashboard's build ships (see `GET /chat-example-run.json`), or the id of a saved run (`GET /sessions`). Without `run` the request reads the caller's own live run, else, while they have none, the anonymous run they watch; `runKey` may then name only that run, or the run whose [token](#the-run-token) the request brings (403 `not_your_run` otherwise). The dashboard sends the key of the run it shows, so a page that shows one run is never answered from another the server holds for the same visitor, and it sends nothing for a run it loaded from a file or from the browser's history, which the server holds under no name. A request that sends both `run` and `runKey` answers 400.
- `agentId` is the person's id as the run's `systems_snapshot` and `agent_reactions` events carry it. A person is their id: a name, or a part of one, names nobody. In a named run, an id the run does not hold, or does not hold in the colony of the `leader` named, answers **404** `{ "code": "person_not_in_run" }` and spends none of the hour's messages. Everyone in the colony's latest snapshot can be asked: a person with no reaction of their own is named and given their role, department and age from their line in that snapshot.
- `leader` is the leader under whom the person lived. A pair run holds one colony of the same people under each leader, and the person answers from that colony's record alone. Without it the route takes the first leader under whom the person reacted, else the first whose latest snapshot lists them. A name that is no leader of the run answers 400.
- `conversation` is an id the caller makes for one conversation with one person (1 to 64 letters, digits, hyphens or underscores). On a named run each conversation is one visitor's own: the server keys the person's agent by the visitor (the `paracosm_visitor` cookie) and by this id, so two visitors who ask the same person never share a conversation, and a new id starts a conversation that reaches nothing of the old one. A caller that sends no cookie cannot be told from any other such caller, so each of its requests gets an agent of its own, whatever `conversation` it sends: that agent is told the request's `history` and closed once it has answered.
- `history` is the conversation so far, oldest first, each entry `{ "role": "user" | "assistant", "content" }`: at most 32 entries and 32,768 bytes, and `message` at most 4,096 bytes (413 past either). The server holds a conversation in memory while its agent is in the pool (50 agents by default, the least recently used going first, and none across a restart). When a request reaches an agent the server has just built, the agent is told the conversation in `history` before the new message, so a conversation outlives the agent that held it.

The person remembers the turns they lived: someone who joined or was born after the first turn is told so. A run takes a turn's deaths as the turn begins, before its event, so someone the run lists as dead from turn 5 lived turns 1 to 4: they hold no record of turn 5 or of turn 6 and are told they did not live them.

The answer:

```json
{
  "reply": "I was on the water loop when the readings came back.",
  "aiAuthorship": { "model": "gpt-6-luna", "fields": ["reply"] },
  "colonist": "Erik Lindqvist",
  "agentId": "col-erik-lindqvist",
  "leader": "Aria Chen",
  "run": "example",
  "memorySeeded": 36,
  "firstMessage": true,
  "sources": [
    { "id": "t2-crisis-1", "turn": 2, "year": 2043, "kind": "crisis", "title": "Perchlorate in the Water Loop: Quiet Poison, Slow Fallout", "words": "Trace perchlorate is found in the water loop.", "named": true },
    { "id": "t2-decision-1", "turn": 2, "year": 2043, "kind": "decision", "title": "Perchlorate in the Water Loop: Quiet Poison, Slow Fallout", "words": "Run the full cycle and re-calibrate on the fly.", "named": false }
  ],
  "seconds": 2.1,
  "limit": 30,
  "remaining": 29,
  "resetAt": 1795482000000,
  "usage": { "totalTokens": 1204, "costUSD": 0.0003, "promptTokens": 1100, "completionTokens": 104, "cacheReadTokens": 0, "cacheCreationTokens": 0 }
}
```

`sources` says what the answer drew on. For each question the route picks, by rule, the records of the person that bear on it (at most 5: the records of a turn or a year the question names, the records that share its words, and of those a turn's event first, then the leader's decision and the person's own words, then the departments' reports; with nothing that bears on it, the person's own words and their latest turn). It gives them to the model with the question, each under its id (the turn, the kind and the record's place among that turn's records of that kind, as in `t2-crisis-1`), and asks the model to name, on a last line, the ones its answer rests on. The route reads that line and takes it off `reply`; words the model writes after the line stay in `reply`, and a reply that holds nothing but the line is answered as a failure: **500** where the request was answered whole, a last `failed` event where it was streamed (the stream's head, **200**, went out before the model wrote). `sources` lists every record the model was given, each with `named` true where the model named it; an id the model was not given is dropped, so the list never holds a record the server did not hand over. `kind` is `reaction` for the person's own words at a turn and `crisis`, `department`, `decision` or `outcome` for the colony's record of it. `seconds` is how long the answer took.

A request that carries `"stream": true` is answered as it is written, as server-sent events on the same response (`Content-Type: text/event-stream`):

```
event: words
data: {"text":"I was on the water loop "}

event: words
data: {"text":"when the readings came back."}

event: answer
data: {"reply":"I was on the water loop when the readings came back.","sources":[...],"seconds":2.1,"usage":{...}}
```

Each `words` event carries the next piece of the answer. The last event is `answer`, whose data is the whole answer as shown above (the finished `reply`, `sources`, `seconds`, `usage`, the hour's figures), or `failed` with `{ "error": "The answer could not be finished.", "code": "failed" }` where the model failed, or wrote nothing but the records line, after the stream opened; the error's own text is logged on the server and never sent. The line the model ends its reply on to name its records is held back from the `words` from its first letter; it is the route's to read. A request that is refused before the model is asked (every row of the table below) is answered in JSON with its status, streamed or not. Closing the connection ends the model's stream: the Chat tab's Stop does that and keeps the words that arrived. An agent that cannot stream answers whole, and its words go out as one `words` event.

```bash
curl -sN localhost:3456/chat -H 'Content-Type: application/json' -d '{
  "run": "example", "agentId": "col-erik-lindqvist", "leader": "Aria Chen",
  "conversation": "my-first-conversation", "message": "What happened to you at turn 2?", "stream": true
}'
```

`limit`, `remaining` and `resetAt` are the hour's chat messages of the caller's internet address after this one, the figures `GET /rate-limit` reads as `chat`; they are absent where the chat ran on the caller's own provider key or the server sets no limit. Where this answer took the hour's last message across every address, they are that total's figures with `remaining: 0` and `scope: "demo"`, as `GET /rate-limit` then reads them. `run` is present when the request named one.

A request that is not answered says why in `code`, beside `error`:

| Status | `code` | When |
|--------|--------|------|
| 400 | `bad_request` | `agentId` or `message` is missing |
| 400 | `bad_run` | `run` is neither `"example"` nor an id of letters, digits and hyphens, or the request sends `run` and `runKey` together |
| 400 | `bad_conversation` | `conversation` is not 1 to 64 letters, digits, hyphens or underscores |
| 400 | `bad_leader` | `leader` is no leader of the run |
| 400 | `no_run` | The request named no run and the server holds no live run of the caller's |
| 400 | `run_address_differs` | Off the hosted demo, `run` names a saved run on a model on someone's own computer whose calls went to another address than this server's. `error` names this server's address and the variable to set (`OLLAMA_BASE_URL`); no agent is made |
| 400 | `run_provider_unknown` | Off the hosted demo, `run` names a saved run on a provider the installed AgentOS does not register |
| 403 | `not_your_run` | `runKey` is not the key of the run the request would read |
| 413 | `too_long` | `message` is over 4,096 bytes, or `history` is over 32 entries or 32,768 bytes |
| 404 | `no_example_run` | `run` is `"example"` and this copy's build ships no record |
| 404 | `run_gone` | `run` names a saved run the session store does not hold, also one it held when an earlier question was answered |
| 404 | `person_not_in_run` | The named run holds no person with that id, under any leader or under the `leader` named |
| 409 | `run_cleared` | The caller's live run was cleared while the request was in flight |
| 401 | `key_refused` | The provider refused the key the answer ran on, where it is the caller's own. `provider` names it; the provider's own words stay on the server. An answer sent as it is written ends on `failed` with the same fields |
| 409 | `keys_forgotten` | The caller's keys were forgotten (`POST /forget-keys`) while the agent their key was building was not yet ready; the agent is closed and sent nothing |
| 409 | `conversation_cleared` | The caller cleared the conversation (`POST /chat/forget`) while its agent was not yet ready; the agent is closed and sent nothing |
| 429 | `limit_visitor` | The hour's messages of the caller's address are spent (30 by default, `CHAT_RATE_LIMIT`); `limit`, `remaining` and `resetAt` say when sending opens again |
| 429 | `limit_demo` | The hour's messages across every address are spent (500 by default, `CHAT_RATE_LIMIT_GLOBAL`) |
| 429 | `busy` | The server is answering as many chats at once as it allows (4 by default, `CHAT_CONCURRENCY`) |
| 503 | `host_closed` | On the hosted demo the request brought no key of its own and the host holds no OpenAI key; it spends no message |

A session store that cannot be read answers **500** with no `code`: the request can be sent again, and it spends no message. A request that brings the caller's own provider key (`apiKey` or `anthropicKey`) is not counted against the hour's messages; `POST /forget-keys` closes the agents such a key built for the visitor, on a named run as on their own. The hosted demo's rules on keys, on pages of another site and on which provider answers are under [Base URL and gating](#base-url-and-gating).

## `POST /chat/forget`

Closes the agents that hold one conversation of the caller's, so nothing said in it stays in the server's memory. The body names the conversation by the id the caller's requests to `POST /chat` carried:

```json
{ "conversation": "3f0c1a52-9d1e-4a57-b1a6-0c1f3e0b7a11" }
```

It answers `{ "dropped": 1 }` with the count of agents closed: the ones built for this visitor (the `paracosm_visitor` cookie) on the example run or a saved run under that id, and the ones of the visitor's own live run under it. Another visitor's conversation under the same id is not touched, and a caller with no cookie and no token closes none. The run must be the caller's own, or the one whose [token](#the-run-token) the request brings: the anonymous run a server shares with every browser that watches it is not one visitor's to clear. A request of the caller's, or one on the run whose token this brings, that is still building the conversation's agent when this arrives closes that agent and answers **409** `conversation_cleared`. On the hosted demo a request from another site is refused, as for `POST /forget-keys`. An id that is not 1 to 64 letters, digits, hyphens or underscores answers **400** `{ "code": "bad_conversation" }`. The Chat tab's Clear gives the conversation a new id at once, so no later question reaches the cleared one, and calls this when it has a connection; without the call the pool lets the agent go in its own time.

## `GET /chat-example-run.json`

The record of the example run, the saved Mars Genesis pair run the landing page plays, cut to what Chat reads: for each leader, every `systems_snapshot` with each person's id, name, department, role, rank, age, partner and children; every `agent_reactions` with each person's own words and trait scores; each turn's event (`turn_start`), each department's summary (`specialist_done`), the leader's decision (`decision_made`) and how the turn ended (`outcome`). The dashboard's build writes it from `src/dashboard/src/landing/chat-example-run.json` (cut from a saved run's replay by `scripts/cut-chat-example-run.mjs`) into `src/dashboard/dist/chat-example-run.json`. The Chat tab fetches it only when it opens with no run on screen, and `POST /chat` with `run: "example"` answers from the same file, so the example run needs no session store. A copy whose build holds none answers `404`, and Chat says the example run could not be loaded.

## `GET /rate-limit`

The Run tab reads this for the notice beside Start, and the Chat tab for the line under its message field. It reports the day's run allowance for the caller's internet address: `allowed`, `remaining`, `limit` and `resetAt` (Unix time in milliseconds), with `resetAtISO` for the same instant. While no run is left it also holds `scope`: `address` when the address's own runs of the day (`RATE_LIMIT`) are spent, and `demo` when the day's total across every address (`RATE_LIMIT_GLOBAL`, 40 on the hosted demo unless set, 0 for none) is; `limit` is then that total. `remaining` is never more than the total has left, and both counts reset at 00:00 UTC. `chat` holds the hour's chat messages of the same address (`limit`, `remaining` and `resetAt`), read without spending one; while they are spent it also holds `scope`, `address` when the caller's own hour is spent and `demo` when the hour's total across every address is. On the hosted demo it also names what a run on the host's keys uses: `turns`, the most turns such a run takes, `provider`, and `models`. The address below is a documentation address and the reset time is an example.

```json
{
  "ip": "192.0.2.1",
  "allowed": true,
  "remaining": 1,
  "limit": 1,
  "resetAt": 1795478400000,
  "resetAtISO": "2026-11-24T00:00:00.000Z",
  "chat": { "limit": 30, "remaining": 30, "resetAt": 1795395600000 },
  "turns": 6,
  "provider": "openai",
  "models": {
    "commander": "gpt-6.1-terra",
    "departments": "gpt-6-luna",
    "judge": "gpt-6.1-terra",
    "director": "gpt-6-luna",
    "agentReactions": "gpt-6-luna"
  }
}
```

`models` gives the model each simulation role runs on: `commander`, `departments`, `judge`, `director` and `agentReactions`. Several roles can share a model. The notice beside Start names the provider and each model once. A run on the visitor's own provider key runs on that key's provider and does not use the allowance.

A local or platform server with a limiter answers with the two allowances alone. It has a total across every address only when `RATE_LIMIT_GLOBAL` sets one.

```json
{
  "ip": "192.0.2.1",
  "allowed": false,
  "remaining": 0,
  "limit": 1,
  "resetAt": 1795478400000,
  "scope": "address",
  "resetAtISO": "2026-11-24T00:00:00.000Z",
  "chat": { "limit": 30, "remaining": 30, "resetAt": 1795395600000 }
}
```

A server with no limiter, in any mode, answers with exactly these two fields.

```json
{ "unlimited": true, "ip": "192.0.2.1" }
```

### A run past a limit

`POST /setup` (a fork too), a Digital Twin run and `POST /simulate` on the server's keys answer `429` past either limit, with `scope`, `limit`, `remaining: 0`, `resetAt` and a `Retry-After` header. A run that does not start is counted on neither limit; a `/simulate` whose compile fails has spent the server's key and stays counted. A run on the caller's own provider key meets neither limit and is not counted.

On the hosted demo, compiles (`POST /compile` and `/api/quickstart/compile-from-seed`) and the Quickstart grounding, actor and URL requests have a total a day across every address too: 40 (`COMPILE_LIMIT_GLOBAL`) and 200 (`QUICKSTART_LIMIT_GLOBAL`) unless set. Past one they answer `429` with `scope: "demo"`.

A request that no page of the site sent, one with neither the site's own `Origin` nor `Sec-Fetch-Site: same-origin`, uses at most a quarter of each of the three totals, and 10 at least: 10 runs, 10 compiles and 50 Quickstart requests a day, shared by every such caller. Past that it answers the same `429`, with that share as `limit`, while the pages still start runs. A script that needs more runs or leaders brings its own provider key.

An own key pays for the model, and the host still pays for the web reading. On the hosted demo a compile with a brief or a link on an own key counts against the address's compiles of the day and the Quickstart requests' total, and leaves the free compiles alone; grounding and URL requests count whoever pays. Past a limit, `/compile` with a `seedText` goes on without web search, and with a `seedUrl` it answers `429`. An own-key compile with neither counts against nothing.

```json
{
  "error": "The demo's free runs for today are used up. They return at 00:00 UTC. To start a run now, add your own API key in Settings.",
  "scope": "demo",
  "limit": 40,
  "remaining": 0,
  "resetAt": 1795478400000
}
```

## `GET /admin-config`

Reports what the dashboard may show: whether the server takes admin writes (`adminWrite`), its mode (`hostedDemo`, `serverMode`), `visitorKeyIdleMinutes`, the caps on a run the host pays for (`demoCaps`), which keys the server holds (`keys`, booleans only, never a key), and `memoryScenarios`, the ids of the scenarios this visitor stored in memory. On the hosted demo it also gives `run`, `batch` and `compile`, whose `maxSearches` is the most web searches one `POST /compile` runs there. A hosted answer:

```json
{
  "adminWrite": false,
  "hostedDemo": true,
  "serverMode": "hosted_demo",
  "visitorKeyIdleMinutes": 30,
  "demoCaps": { "maxTurns": 6, "maxPopulation": 30, "maxActiveDepartments": 3, "maxActors": 2 },
  "run": { "minActors": 2, "maxActors": 300, "maxTurns": 100 },
  "batch": { "maxConcurrency": 8 },
  "compile": { "maxSearches": 5 },
  "memoryScenarios": [],
  "providers": [
    { "id": "openai", "label": "OpenAI", "local": false, "needsKey": true, "keyEnv": "OPENAI_API_KEY", "keySet": true, "urlEnv": "OPENAI_BASE_URL", "urlSet": false, "defaultModel": "gpt-6.2-sol" }
  ],
  "keys": { "openai": true, "anthropic": false, "serper": false, "firecrawl": false, "tavily": false, "brave": false, "cohere": false }
}
```

- `demoCaps` holds a run on the host's keys to its turns, population, active departments and, on the hosted demo, two leaders (`maxActors`).
- `run` gives the bounds of a run's leader count and turns. The size control on Run offers 2 to 300 leaders on the visitor's own key.
- `batch.maxConcurrency` is how many leaders of a run of more than two the server runs at once by default. On the hosted demo `PARACOSM_BATCH_CONCURRENCY` (a whole number above 0) sets it for the site, for runs on the default economics profile. Another profile runs at its own concurrency, and `economics.batchConcurrency` on `POST /setup` sets it for one run. How it works names the figure a launch from Run takes.
- `visitorKeyIdleMinutes` is the server's idle limit for the keys a finished run or a visitor-key chat agent holds. Settings and the Privacy page (`/privacy#keys`) print it. **Remove** on a key's row in Settings, and **Remove all keys** there, clear them from the tab at once and ask the server to let go of the run and the chats that hold them with [`POST /forget-keys`](#post-forget-keys).
- `providers` lists the providers Settings offers: on the hosted demo OpenAI and Anthropic, and on a server of your own every text provider AgentOS registers. Each has its `id`, `label`, whether it runs on this computer (`local`), whether it `needsKey`, its `defaultModel`, the variables its key and address are read from (`keyEnv`, `urlEnv`), and whether each of those is set (`keySet`, `urlSet`), never their values.
- `keys` names each provider and search key the server's environment sets. On a server of your own the dashboard sends a run to the provider whose key it holds, and offers web search when it holds a Serper, Tavily, Firecrawl or Brave key. On the hosted demo those keys are the host's, so a run searches on a search key of the visitor's alone.
- A local or platform answer leaves out `demoCaps.maxActors`, `run` and `batch`.

The answer carries `Cache-Control: no-store` and `Vary: Cookie`.

## `GET /leader-prompt`

Request `GET /leader-prompt?scenario=mars-genesis&place=1` to read the first written leader in the visitor's selected scenario. Pass one scenario id and a one-based place in the first preset's written leaders. The server selects the scenario from the visitor's current selection and checks that it matches the query. The route reads no request body and needs no provider credentials.

The optional `X-Paracosm-Prompt-Mode: own` header selects the visitor-key preview on the hosted demo. Omit it to preview the host-paid run's order limit of 400 UTF-16 code units. Other values select the host-paid preview. A self-hosted server uses the full configured orders in either case. A launch determines its payer independently.

Example with shortened prompt text and one of the six scores:

```json
{
  "scenarioId": "mars-genesis",
  "place": 1,
  "name": "Aria Chen",
  "filled": false,
  "parts": {
    "system": "…",
    "opening": "…",
    "sampleTurn": "[this turn's event] … [the department reports, written during the run]"
  },
  "scores": [{ "trait": "openness", "value": 0.95, "line": "…" }],
  "speaking": ["emotionality", "extraversion", "openness"],
  "bar": 36,
  "model": null
}
```

`POST /leader-prompt` answers the same for a leader the scenario does not write, as Run sends one the visitor changed or wrote: `{ "scenario": "mars-genesis", "place": 3, "leader": { "name", "archetype", "instructions", "hexaco" } }`, with `instructions` and `hexaco` optional and each score from 0 to 1. It starts nothing and stores nothing. A body that is not JSON answers **400 `invalid_body`**, and one with no leader a run could take **400 `invalid_leader`**. A place past the scenario's written leaders is taken, and so is one on a scenario that writes none. The scenario, minute limit and preview refusals are the GET's, and both count toward one limit.

`filled` reports when the run would supply deterministic orders. `parts.system` and `parts.opening` are the exact initial inputs to the commander. `parts.sampleTurn` uses example options and placeholders for the event and reports. `scores[].line` is the corresponding personality directive or `null`. `speaking` lists the traits with directives in prompt order. `bar` gives the starting decision threshold as an integer out of 100. For a leader on another trait model, `scores` and `speaking` are empty and `bar` is `null`. The hosted demo returns the free-run commander's `{ provider, model }` in both preview modes. A self-hosted server returns `null`.

| Status | Meaning |
|--------|---------|
| `200` | The written leader's prompt. |
| `400` | Missing or invalid scenario or place, a place outside the written roster, or a scenario that cannot be resolved or run. |
| `404` | The selected scenario has no written leaders. |
| `409` | `scenario_changed`. Reload the selected scenario before requesting again. |
| `429` | `prompt_read_limit`. The address has reached the separate in-memory limit of 60 reads per minute. The response carries `Retry-After: 60`. |
| `500` | `prompt_unavailable`. The server could not construct the prompt. |
| `503` | The selected scenario is still loading. The response carries `Retry-After: 5`. |

All responses carry `Content-Type: application/json`, `Cache-Control: no-store` and `Vary: Cookie, X-Paracosm-Prompt-Mode`. Reading a prompt makes no model call and leaves the daily run allowance unchanged.

## `GET /sim/scenario/:id`

The home page's Run this scenario keys. The address makes the scenario `:id` the visitor's pick, as `POST /scenario/switch` does, and answers **302** to `/sim?tab=quickstart` with the rest of the query kept and `pick=<id>` added beside its `Set-Cookie`, so the Run tab opens on that scenario and the page knows the scenario the link named in a browser that keeps no cookie. An id no scenario has, or a stored scenario that is not runnable yet (a source JSON that still needs Compile), is dropped: the answer is the same redirect with no pick, and the visitor's existing pick stays as it was. A stored scenario still loading after a restart answers **503** with `Retry-After: 5` and a page that asks again by itself after 5 seconds, so the address is kept and no other scenario opens. A scenario whose id percent-encodes to more than 1024 bytes cannot be held as a pick: the address answers **400** with a page that says so and asks for the scenario to be stored again under a shorter id, since `POST /scenario/switch` refuses that id too. The Digital Twin's row links to `/sim?tab=quickstart&make=twin&twin=t2d-glp1-protocol`, the Run tab's Digital twin side, since its world is not a scenario a visitor picks: `twin=t2d-glp1-protocol` opens the side with that scenario's example chosen and its subject and intervention filled, and leaves the address once applied.

## `GET /scenarios`

Lists the scenarios this visitor can run, and `active`, the visitor's pick. A hosted answer, with one row shown:

```json
{
  "scenarios": [
    {
      "id": "lunar-outpost",
      "name": "Lunar Outpost",
      "description": "Built-in scenario",
      "departments": 5,
      "source": "builtin",
      "leaders": ["Commander Sarah Lindgren", "Commander Raj Patel"],
      "turns": 8,
      "summary": "A crew at the Moon's south pole. Two commanders decide how hard to push.",
      "runCount": 0
    }
  ],
  "active": "mars-genesis"
}
```

- `departments` and `turns` are the scenario's own department count and default length. A run on the host's keys takes the lesser of each and the host's cap (`demoCaps.maxActiveDepartments`, and `turns` from `GET /rate-limit`). The scenario dropdown on Run shows each row's `name` and its `summary` line, and the selected scenario's `seedText`, when the server sends it, as its prompt.
- `leaders` names the leaders of the scenario's first preset, in its order. An empty array means the scenario names none, and Paracosm writes the leaders when the run starts.
- `summary` and `fictionNote` are the scenario's own labels. A row leaves out a label the scenario does not carry, and leaves out `turns` when the scenario names no default length.
- A local or platform server leaves out `leaders`, `turns`, `summary` and `fictionNote`.
- A compiled row carries `compiledAt`. On the hosted demo its brief (`seedText`) goes only to the visitor who compiled it. `runCount` counts the scenario's recorded runs where the server keeps run history.
- The list joins the shared catalog and the runnable scenarios this visitor stored with [`POST /scenario/store`](#post-scenariostore). Another visitor's stored scenarios and pick never appear in it. The answer carries `Cache-Control: no-store` and `Vary: Cookie`.

## `POST /scenario/switch`

Makes a scenario this visitor's pick, the one `GET /scenario` answers them and the Run tab opens. The body is `{ "id" }`, with two optional fields that name the version the caller has checked:

- `revision`: a Studio preparation's, as its `complete` event and `GET /scenarios/mine` name it;
- `digest`: a published scenario's, as `GET /scenario/source` answers it.

**200** answers `{ "active", "name" }` beside the `paracosm_scenario` cookie that holds the pick. **409** answers `{ "error": "changed" }` and picks nothing when the id has another version by now: it was prepared again, or published again. An id no scenario has, one not runnable yet and one still loading after a restart are refused with an `error`.

## `GET /scenario/source`

Studio's creator reads a scenario's file here, to open it as the visitor's copy, or as itself when it is the visitor's own. `?id=` names the scenario. The answer is `{ "id", "kind", "digest", "source" }`, and `provenance` when a model wrote the scenario's hooks (see below): `source` is the file, `digest` its `scenarioSourceDigest` (`sha256:` and 64 hexadecimal characters, of the file's JSON with no spaces and its keys in the file's order), and `kind` where the file came from, the first that holds the id:

- `draft`: this visitor's own saved draft (`POST /scenario/store`);
- `studio`: a Studio preparation's file as sent, or `compiled`: the file another `POST /compile` was sent;
- `builtin` or `disk`: a built-in's or a scenarios-folder scenario's own file, as the server last read or saved it (Mars Genesis and Lunar Outpost from the engine's own copies, so any server answers them);
- the catalog's `source` with the package less its hooks, for a scenario written on Run's Write your own or restored at boot;
- `file`: a scenario file in the scenarios folder that no catalog holds (T2D + GLP-1 Care).

A scenario whose hooks a model wrote also carries `provenance`, `{ "aiGenerated": true, "generator": "paracosm", "models": { "compiler": "<model>" } }`, as `GET /scenario` does, so the copy Studio opens of it keeps the mark. A visitor's own draft carries none.

A Studio preparation's file also carries its `revision` for its maker, as [`GET /scenarios/mine`](#get-scenariosmine) names it; another visitor's answer carries none.

With `shipped=1` the route skips this visitor's own draft and answers the scenario every visitor sees; Studio's rows of the built-ins read it so. The answer carries `Cache-Control: no-store` and `Vary: Cookie`.

**Status codes**

- `200`: the answer above
- `400 id required`: no `id`
- `403 private`: a compiled scenario its maker keeps to themselves
- `404`: no scenario has the id
- `503`: a scenario still loading after a restart, with `Retry-After: 5`

## `GET /schema/scenario-source.json`

The scenario source schema that Studio's check, `POST /scenario/store` and `POST /compile` read, as a JSON Schema document (`application/schema+json`), for a person's own editor, which any site's page may read. It holds each part's shape and bounds; the checks that tie parts together (a header entry naming a measure, two leaders with one name) are the check's own and are not in it. A query on its address (`?v=2`) answers the same file. Text lengths count characters as JSON Schema does, one a Unicode code point, and Studio's check counts the same way. The [scenario file reference](SCENARIO_FILE.md) names each part with its rule.

## `GET /scenarios/mine`

Lists this visitor's own scenarios: the drafts they saved and their Studio preparations, each id once, the newest edit first. A request with no visitor cookie owns none.

```json
{
  "visitor": true,
  "limit": 10,
  "drafts": 1,
  "scenarios": [
    { "id": "harbour-evacuation", "name": "Harbour Evacuation", "draft": true, "prepared": true, "savedAt": "2026-12-10T17:20:00.000Z", "preparedAt": "2026-12-10T17:21:00.000Z", "revision": "0b6c7c1e-4f0e-4d3a-9a51-2f7e3c1d8a90" }
  ]
}
```

`visitor` is `false` for a request with no visitor cookie. A row carries `"grounded": true` when its preparation read a brief or a link besides the file, and `revision`, the preparation's own token as its `complete` event named it: a later preparation of the same id has another. `limit` is the drafts a visitor keeps at most (`MEMORY_SCENARIOS_PER_VISITOR`) and `drafts` how many they keep. The answer carries `Cache-Control: no-store` and `Vary: Cookie`.

## `DELETE /scenarios/mine`

`?id=` names the scenario. Deletes this visitor's own saved draft and own Studio preparation of that id, and nothing another visitor keeps. A deleted preparation leaves the catalog as one that leaves to make room does: a request that names it answers as for an unknown id, and for 31 days, or until the server restarts, its id is no other visitor's to compile or prepare; its maker may prepare it again. The answer is `{ "deleted": "<id>", "draft": true, "prepared": false }`, saying which of the two it deleted.

**Status codes**

- `200`: deleted
- `400 id required`: no `id`
- `403 no_visitor`: a request with no visitor cookie
- `404 not_found`: this visitor holds neither a draft nor a preparation of the id
- `409 in_use`: the preparation is compiling, or a run in flight plays it; a finished run keeps its own copy of the scenario and does not hold the delete

## `POST /forget-keys`

Settings uses this endpoint when the visitor takes a key away, one or all of them. The body names the keys by the fields a request brings them in, as in `{ "keys": ["apiKey", "serperKey"] }`: any of `apiKey`, `anthropicKey`, `serperKey`, `firecrawlKey`, `tavilyKey` and `cohereKey`. With no body, or one without `keys`, every key is meant. An empty list, or one with any other name, answers **400** `{ "code": "bad_keys" }` and lets go of nothing.

The server drops the run held for this visitor's dashboard cookie, and the run whose [token](#the-run-token) the request brings, where it holds one of those keys, and stops it if it is running. It closes the pooled chat agents built on one of them: those on these runs, and those the visitor of each has on the example run or a saved run. What holds none of them goes on: a free run of the hosted demo, a run or a chat on the server's own keys, and one on another key of the visitor's. A run holds only the keys it can use: on the hosted demo the key of the provider it runs on, and anywhere a search service's key only where the run searches the web. A Digital Twin request of this visitor's, or the one whose token the request brings, opens no run on such a key it brought while its scenario still compiles: it answers 409 `run_left`. The compile itself goes on to its end, on the key that started it. On a local server, a visitor with no run of their own chats on the shared run they watch: the chat agents they asked there are closed, those of another visitor stay, and so does the run. A Digital Twin run in flight is stopped as any other run is: its engine takes the run's stop signal, makes no model call after the one that is out, and its request answers with what it had. The response counts the runs let go (`runConfigsDropped`) and the agents closed (`chatAgentsDropped`). Saved replays and run history remain available.

Model and search keys entered in Settings are kept for the current browser tab, and never in the last launch the dashboard saves on the device for Run again. The dashboard starts an action that would send a visitor key only from a page the browser calls a secure context and that was opened over HTTPS or at a loopback name (`localhost`, `127.0.0.1`, `[::1]`). On any other page it sends no key, keeps the key in its field, and shows the server's refusal beside the key fields and at the control that was pressed. A blank or masked value in a key field is no key, to the page and to the server. The server refuses a key-bearing request (403) unless it came over TLS, or carries `X-Forwarded-Proto: https` from a proxy on the same computer or from behind the proxy `PARACOSM_CLIENT_IP_HEADER` names, or was sent to a loopback name (`localhost`, `127.0.0.1`, `[::1]`) with no proxy between, as through a container's published port. `GET /admin-config` reports `visitorKeyIdleMinutes`, the server's idle limit for the keys a finished run or a visitor-key chat agent holds.

## `POST /scenario/store`

Studio's Save route: Save and Run store the creator's scenario here, and Save to this server's disk (in the creator's More) sends `saveToDisk: true`. Any visitor can store a scenario JSON in memory. The stored scenario is the visitor's own: the visitor is the `paracosm_visitor` cookie the dashboard gives a browser, and a caller that sends no such cookie, or one whose value is not a UUID, is answered `403` with `{ "error": "no_visitor" }` and nothing is kept for it, since every such caller would share one store. When the JSON is a runnable scenario package, that visitor's `GET /scenarios` lists it with `source: "memory"`, and their `GET /scenarios/:id`, `POST /scenario/switch`, `GET /scenario?id=`, `POST /setup` and the Quickstart routes take its id. No other visitor lists, reads or runs it, and `GET /admin-config` lists each visitor's own stored ids under `memoryScenarios`.

A memory store never takes an id the shared catalog holds (a built-in such as `mars-genesis`, a scenario from the scenarios folder, or a compiled one), nor the id of a saved compiled draft the server is still re-compiling after a restart, nor an id another visitor is preparing in Studio: the server answers `409` and the visitor gives their copy an id of its own. A visitor's own Studio preparation is the exception: they save a draft beside it under its id, and `GET /scenario/source` answers them that draft.

The memory store holds a scenario of at most 256 KiB of JSON (`MEMORY_SCENARIO_MAX_BYTES`), at most 10 scenarios a visitor (`MEMORY_SCENARIOS_PER_VISITOR`), at most 20 for one address, every visitor id that address sends together (`MEMORY_SCENARIOS_PER_ADDRESS`; the address is the one the rate limiter keys on), and at most 100 in all (`MEMORY_SCENARIOS_CAP`). A visitor at any of those counts can still store over an id of their own. A stored scenario leaves the store:

- when 24 hours pass in which it was not stored again, read by its id or run (`MEMORY_SCENARIO_IDLE_MS`), so a full store makes room by itself;
- when its id enters the shared catalog, through an admin's disk save or its own visitor's [`POST /compile`](#post-compile) or Quickstart compile: from then on the id names the catalog's scenario;
- when `DELETE /admin/scenarios/:id` names it, from every visitor's store;
- when the server restarts.

With `saveToDisk: true` the server writes the scenario to `<scenarios folder>/<id>.json`, where the boot loader reads it after a restart, and, when it is runnable, puts it in the catalog every visitor reads; it does not also hold it in memory. The disk write takes the admin credential the `/admin/*` routes take: the server started with `ADMIN_WRITE=true` and `ADMIN_TOKEN` set, and the request's `X-Admin-Token` header equal to `ADMIN_TOKEN` (compared in constant time). Its id must be 1 to 128 letters, digits, hyphens or underscores, starting with a letter or digit, and must name one file directly in the scenarios folder. A refused request stores nothing, in memory or on disk.

The dashboard sends the header from the token an operator enters in Settings, in the Admin token row, the last under Stored data. The row shows only when `GET /admin-config` answers `adminWrite: true`. Add token opens a password field with Save, and a saved token has Replace and Remove, which asks first; the token is kept in that browser's localStorage under `paracosm:adminToken` (in memory until the page reloads, where the browser cannot store it) and is sent as `X-Admin-Token` on four calls only: this disk write (Save to this server's disk, in the More menu of Studio's creator), `POST /admin/data/wipe` (Delete server data, under Stored data in Settings and in the run actions menu while a run is open), and `POST /scenarios/:id/rename` and `DELETE /admin/scenarios/:id` (Rename and Delete in a scenario's details). A `401` from any of the four clears the token it was sent with, and its message ends by saying where to enter the token. A token saved while the call was out is not the refused one: it is kept, and the message says the server refused the token the call was sent with and that the newer one is saved. In Settings the token's row says that the server refused it. A request header carries characters up to U+00FF only, so Save refuses a token holding any other character, or a control character, and says which characters a token may hold: U+0020 to U+007E and U+00A0 to U+00FF. A call that finds such a token stored clears it with the same words and sends nothing. Clear on The run on screen, under Stored data in Settings, and Clear local data, in the run actions menu while a run is open, empty that browser's view of its run, with a token saved or not, and send `POST /clear`, which lets go of that browser's own run on the server and stops it when it is running, so a reload does not replay the events just cleared; run history, saved sessions and output files are kept. Each asks first and says so. Settings asks in the row, sends one request, says when the server did not answer it, and sends it again on Try again or once the browser is online. Clear on Runs kept in this browser, in Settings, empties the browser's own list of finished runs and sends nothing. Delete server data, under Stored data and in the run actions menu, shows only where `adminWrite` is true and a token is saved; it sends `POST /admin/data/wipe` with `wipeRuns`, `wipeSessions` and `wipeOutput`, after a question that says it deletes the server's stored runs, saved sessions and run output files for every visitor, and that every page showing a finished run the server holds, the asking page included, empties its view of it: the wipe drops those runs and tells their pages with `run_cleared`. A finished Digital Twin's result is a view of its run and empties with it. A run in progress keeps running. When the dashboard's `GET /admin-config` request fails, it asks again after 2 seconds, then at twice the gap up to 15 seconds, and at once when the run actions menu opens or Settings shows Stored data. When the wipe's answer does not arrive or cannot be read, the dashboard says the outcome could not be confirmed. When the server answers the wipe with an error of its own (a `5xx` other than the `503` of a server with no `ADMIN_TOKEN`), the dashboard shows the error and says the server may have deleted some of its data before it: the wipe deletes store by store and restores nothing.

**Request body**

```json
{ "scenario": { "id": "deep-ocean-station", "...": "..." }, "saveToDisk": false }
```

**200 response**

```json
{ "stored": true, "id": "deep-ocean-station", "savedToDisk": false, "adminWrite": false, "switchable": true }
```

`adminWrite` is the server's `ADMIN_WRITE` setting. `switchable` is `true` when the JSON is a runnable scenario package, which `POST /scenario/switch` can then pick. A disk save (`savedToDisk: true`) also carries `preparable`: `true` when the saved JSON is not runnable and the caller's Studio preparation (`POST /compile` with `studio: true`) can land under its id, `false` when it is runnable or its id still names another scenario (a built-in, one the catalog keeps loaded, a file the package ships, another visitor's), so a draft saved there is prepared under an id of its own.

**Status codes**

- `200` — stored (and written, when `savedToDisk` is `true`)
- `400 scenario with id required` — no `scenario` or no `scenario.id`
- `400 The scenario id must be a string.` — a memory store whose id is not a string
- `403 no_visitor` — a memory store from a request with no visitor cookie; nothing is kept
- `409` — a memory store under an id the shared catalog holds (other than the caller's own Studio preparation), the id of a saved compiled draft still re-compiling after a restart, or an id another visitor is preparing in Studio
- `400 Invalid scenario id for a disk write` — `saveToDisk` with an id outside the pattern above (a path separator, a dot, a percent sign, a null byte, over 128 characters, or not a string)
- `401 Invalid or missing X-Admin-Token header` — `saveToDisk` without the header or with a wrong token
- `403 ADMIN_WRITE not enabled on this server` — `saveToDisk` on a server started without `ADMIN_WRITE=true`
- `503` — `saveToDisk` on a server with `ADMIN_WRITE=true` and no `ADMIN_TOKEN` (fail closed)
- `413` — the body is over `MAX_REQUEST_BODY_BYTES` (5 MiB by default), or a memory store's scenario is over 256 KiB of JSON
- `507` — a memory store of a new id by a visitor who holds 10, from an address that holds 20, or when the store holds 100 in all

At boot the server restores the drafts the compile-from-seed flow saved under `<scenarios folder>/compiled/`, newest first, at most 50 (`COMPILED_SCENARIOS_CAP`); a draft whose id is outside the pattern above is skipped with a log line naming its file, and the drafts past the cap are left unread, in one log line. A draft whose id the catalog already holds (a built-in or a scenario from the scenarios folder) is left out with a log line and is not compiled: the catalog's scenario stays.

Boot restores each saved draft whose hooks its file or the compiler's disk cache holds with no model call, on any host, whatever provider keys it holds. The compile-from-seed flow saves, beside the scenario, the source of every hook its compile kept, the model that generated them and the compile schema version (`_persistHooks`; a compile that kept every hook on its fallback saves a record that names no hook), and boot rebuilds the hooks from that record alone. A file written before saved files carried their hooks is restored from the hooks the compiler's disk cache (`.paracosm/cache/`) holds for its exact JSON, under the model that wrote them, when one or more of them restores. A hook the record or the cache does not hold (one the compile left on its fallback), or holds in a form the hook runner now refuses, gets the compiler's fallback for it; a refused one is logged. Only a draft that neither holds is compiled again: its file carries no record of the current compile schema version, and the cache holds no hook of it that restores. On the hosted demo that compile runs on the host's OpenAI key alone, so a host with no OpenAI key leaves such a draft out, with a log line.

The shared catalog holds at most 50 compiled scenarios (`COMPILED_SCENARIOS_CAP`), whatever compiled them: Quickstart compiles, `POST /compile`, and the saved drafts boot re-compiles, which count from the start of boot. When a compile takes the catalog past 50, one compiled scenario leaves: on the hosted demo the oldest of the client address that holds the most (each draft loaded at boot counts as an address of its own), elsewhere the oldest. A scenario that a run the server holds is in never leaves; when such runs hold every other compiled scenario, none leaves, so the catalog passes 50 only when `PARACOSM_MAX_RUNS` and `PARACOSM_MAX_HELD_RUNS` together reach 50. A scenario that leaves goes as `DELETE /admin/scenarios/:id` takes it, its file included: a pick of it reads as no pick and gets the default, a request that names it answers as one that names an unknown id, and for 31 days, or until the server restarts, no compile lands under its id: `POST /compile` answers `409` and the Quickstart takes the next free id. A visitor's own copy held in memory (`POST /scenario/store` without `saveToDisk`) may use the id, and only that visitor sees it. The folder `<scenarios folder>/compiled/` holds the files of the compiled scenarios in the catalog. Its clean-up, which runs while the folder holds more than 50, deletes the oldest `<id>.json` files whose JSON holds that same id and whose scenario is neither a compiled scenario in the catalog nor a draft boot is re-compiling. A disk save (`saveToDisk`) under the id of a compiled scenario or a draft boot is re-compiling deletes that scenario's file in `compiled/`. When the saved JSON is not a runnable package (`switchable: false`), the save also takes the compiled scenario out of the catalog and ends boot's re-compile of it; the boot loader reads the saved file at the next restart when it is runnable or carries `dataDrivenHooks`.

## `POST /compile`

The compile route. It compiles the scenario JSON in `scenario` and puts the result in the shared catalog under the JSON's `id`, with `source: "compiled"`, where every visitor's `GET /scenarios` lists it. It becomes nobody's pick: a caller that wants to run it posts `/scenario/switch` with the id. The catalog holds at most 50 compiled scenarios; past that one leaves, as the boot paragraph under [`POST /scenario/store`](#post-scenariostore) says.

With `"studio": true` the compile is a Studio preparation, as Studio's Run sends it. It needs a visitor cookie (`403 no_visitor` without one). `GET /scenarios` lists it to its maker alone, and any visitor who names its id opens it (`GET /scenario?id=`, `POST /scenario/switch`, `GET /sim/scenario/:id`). Its maker prepares it again under the same id, the earlier preparation answering until the new one is done; a second preparation of the id while one compiles answers `409`. A preparation is held in memory and never written to disk, so a restart drops it. The file as sent and its digest are kept for [`GET /scenario/source`](#get-scenariosource), and a run of it records that digest as `metadata.scenario.sourceDigest`.

A file that names its knowledge by `knowledgeRef` (`mars-knowledge.json` or `lunar-knowledge.json`) is compiled with that bundle in its place, Studio preparation or not.

A compile never replaces a scenario. The server answers `409` when the id is taken, which is any of:

- the shared catalog holds it: a built-in, a scenario from the scenarios folder, or a compiled scenario, whoever compiled it, the caller included, except a Studio preparation its own maker prepares again;
- it is the id of a saved compiled draft the server is still re-compiling after a restart;
- it is the id of a scenario file this package ships that the server read, in a catalog or not (`t2d-glp1-protocol`, whose Studio row opens that file for every visitor);
- another visitor is preparing it in Studio;
- it is the id of a compiled scenario that left the catalog to make room, or of a Studio preparation another visitor deleted, for 31 days after it left or until the server restarts (a visitor who deleted their own preparation prepares its id again);
- another visitor holds it in memory (`POST /scenario/store`).

The refusal comes before the stream starts, before the compiler runs and before the request counts toward the day's compiles. To change a compiled scenario, compile it under a new id. An id that only the caller stored in memory is free: the compiled scenario lands in the catalog and the stored copy leaves the memory store.

The id is checked again when the compile finishes. If something took it while the compile ran, the stream ends with an `error` event that carries the same message, and the catalog is unchanged.

The Quickstart compile (`POST /api/quickstart/compile-from-seed`) picks the scenario's id itself. When that id is taken, the scenario lands under the next free id (`<id>-2`, then `<id>-3`), with the id cut short where it must be so the whole is at most 64 characters, the longest id the Quickstart routes take, and the status answer's `scenarioId` and `scenario.id` report the id it landed under. A finished compile whose scenario left the catalog to make room answers its status with `status: "error"` and no scenario, and the same seed sent again starts a new compile. A request with the same seed joins a pending or finished compile only when it runs on the same provider and the same keys (the caller's own, or the host's); otherwise it starts a compile of its own. At most 4 such compiles are pending at once (503 with `Retry-After: 60` above it), and one pending for 10 minutes ends with `status: "error"` and is never installed. That 10 minutes holds on a hosted provider. A compile on Ollama may be pending for 12 hours, and each of its requests to the model has a limit of its own (`PARACOSM_REQUEST_TIMEOUT_MS`, one hour by default); the four pending at once are counted whatever their provider, and a finished one is kept until 12 hours after it started, so the page can pick it up for as long as it waits.

**Request body**

```json
{ "scenario": { "id": "deep-ocean-station", "...": "..." }, "seedText": "optional grounding text", "webSearch": true }
```

Optional fields:

- `provider`: any text provider AgentOS supports, by its id (`openai`, `anthropic`, `ollama`). Absent, the provider of the request's key, else of the server's. The hosted demo runs OpenAI and Anthropic only.
- `model`: the model on that provider, else the provider's default.
- `baseUrl`: the address of a model on this computer (`http://localhost:11434`). Only a dashboard on your own computer takes one; absent, Ollama is reached at the server's `OLLAMA_BASE_URL`, else `http://localhost:11434`.
- `seedText`, `seedUrl`: the brief the scenario is grounded in.
- `webSearch`: whether a compile with a seed searches the web for its facts. The default follows the provider the compile runs on: `true` on a hosted provider, `false` on Ollama, where only `"webSearch": true` sends the seed's search queries out.
- `maxSearches`: the most searches (5 by default).
- `apiKey`, `anthropicKey`: the caller's own provider keys. Ollama gets neither.
- `studio`: a Studio preparation, as above.

**200 response**

A `text/event-stream`: `status`, one `progress` event per hook, a `compile_validation_fallback` event for each hook that fell back, `compile_metrics`, then `complete` (`{ "id", "version", "departments", "hooks" }`, `"searchSkipped": true` where the web search asked for was left out, as it is for a compile on the caller's own model key past the day's count, and for a Studio preparation its `revision`, which `GET /scenarios/mine` names too) or `error` (`{ "error" }`). A compile on Ollama that cannot start ends with an `error` event whose message says what to do: start Ollama, or pull the model.

**Status codes**

- `200`: the stream above
- `400 scenario JSON object required`: no `scenario` object in the body
- `400 Unknown provider '<id>'.`: `provider` is no text provider the installed AgentOS registers; the message lists the ones it does
- `400 This server takes no model address (baseUrl) from a request.`: `baseUrl` sent to a server that is not a dashboard on your own computer
- `413 A scenario sent to /compile is at most 256 KiB of JSON.`: the `scenario` is over 256 KiB (262,144 bytes) of JSON; refused before the 409 check, the stream and the day's compiles
- `403 no_visitor`: a Studio preparation from a request with no visitor cookie
- `403 cross_site_refused`: on the hosted demo, a request from a page on another site with no key of its own, or with a seed the host's search or scraping keys would read
- `409 "<id>" is taken on this server. Give your scenario an id of its own.`: the id is taken, as above
- `429`: on the hosted demo, the address is past its compiles for the day, or the demo's total across every address is spent (`scope: "demo"`), and the request carries no API key of its own; or an own-key request with a `seedUrl` is past the limits above
- `503`: on the hosted demo, a request with no key of its own on a host that holds no OpenAI key; refused before the day's compiles count it

---

## Compile a brief before loading it

Send `POST /api/quickstart/compile-from-seed` with `seedText` (200 to
50,000 characters), optional `domainHint` (up to 80 characters), optional
`sourceUrl` (a public HTTP(S) URL up to 2,048 characters) and
`readBeforeLoad: true`. Set `ground: true` to request grounding, a web search
for the compiled scenario's subject. On a dashboard on your own computer,
`provider` (any text provider AgentOS supports but OpenAI and Anthropic, which
the request's keys choose), `model` and `baseUrl` run the compile on that
model, with none of the request's keys and no fallback. Elsewhere that
`provider` and `model` are ignored and a `baseUrl` answers **400**, as it does
anywhere for a hosted provider, whose call would carry the server's key.
`"provider": "openai"` or `"anthropic"` decides which of two keys the compile
runs on, when the request brings both. On Ollama the compile
sends no web search; with `ground: true` its first step is then
`{"step": "grounding", "status": "skipped"}`.

A new or pending matching job answers **202** with `{jobId, status: "pending"}`.
A matching completed job can answer **200** with the result and
`cached: true`.

Send `POST /api/quickstart/compile-from-seed/status` with
`{jobId, readBeforeLoad: true}` and the submitting visitor's cookie. The
answer has `pending`, `done` or `error` status. The same response carries
ordered `steps`, `searches`, kept `sources` (title, link and domain),
`milestones` and elapsed job time. A done answer includes `scenario` and
`scenarioId`. An unknown or expired id, a different visitor, or a poll
without the job's read mode answers **404**. A poll that finds a failed job
returns its `error` alongside its status; on Ollama that can be the message
that says to start it or to pull the model. A job whose provider refused the
caller's own key has `code: "key_refused"` and that `provider`, with a fixed
sentence for its `error`. A `provider` the installed AgentOS
does not register answers **400** on the first request.

A readable job and its deduplication belong to the submitting visitor.
Compile leaves the current scenario and run in place. To select the result,
send `POST /scenario/switch` with `{id: scenarioId}` using that cookie.
Existing clients can omit `readBeforeLoad` on both requests to retain
automatic selection. Such a compile request also clears the visitor's
finished run that is not running; send `readBeforeLoad: true` to keep the
current run.

On the hosted demo, `GET /rate-limit` includes a noncharging
`compile: {remaining, limit, resetAt}` read alongside the run allowance.
The compile limit is five per address each day, with the same limit when a
visitor supplies a provider key. A cache hit or a poll spends no compile,
and compiling spends no run. Link reads and grounding have a separate
daily limit of 20. At most four brief compiles can wait at once. A new job
above that cap answers **503** with `capacity`, `retryAfter` and a
`Retry-After` header. The dashboard polls every two seconds for up to five
minutes and can resume the same job within its ten-minute window. For a brief
on a model on your own computer it waits until the job ends.

---

## `POST /api/quickstart/generate-actors`

Writes the leaders of a run of one scenario, as the Run tab does before it starts one.

**Request body**

```json
{ "scenarioId": "mars-genesis", "count": 2, "provider": "ollama", "model": "qwen2.5:14b", "baseUrl": "http://localhost:11434" }
```

- `scenarioId` (required): a scenario on this server, 3 to 64 characters.
- `count` (optional, 2 to 300, default 3): how many leaders to write.
- `provider`, `model`, `baseUrl` (optional): a model on your own computer, taken as `compile-from-seed` takes them above.
- `apiKey`, `anthropicKey` (optional): the caller's own provider keys, routed as [Base URL and gating](#base-url-and-gating) says. Ollama gets neither.

**200 response**: `{ "actors": [...] }`, each with its `name`, `archetype`, `unit`, `hexaco` scores and `instructions`.

**Status codes**

- `400 Invalid payload`: the body failed the schema; `issues` lists up to 3
- `400 Unknown provider '<id>'.`: `provider` is no text provider the installed AgentOS registers
- `400 This server takes no model address (baseUrl) from a request.`: `baseUrl` sent to a server that is not a dashboard on your own computer
- `401 key_refused`: the provider refused the caller's own key; `provider` names it, and `message` holds none of the provider's words
- `404 Scenario '<id>' not found.`: `scenarioId` names no scenario on this server
- `429`: on the hosted demo, a host-paid request from an address past its limit for the day
- `500 Actor generation failed: <message>`: the model call failed
- `502` with `code: "leader_shortfall"`: the model wrote fewer leaders than asked for, with `asked` and `got` ([Base URL and gating](#base-url-and-gating))
- `503` with `code: "local_model_unavailable"`: Ollama is not running, something else answers at its address, or the model is not pulled. `error` says which and what to do; no prompt was sent
- `503` with no `code`: on the hosted demo, the host holds no OpenAI key and the request brings none

---

## `POST /api/quickstart/simulate-intervention`

Run a digital twin with one subject, one intervention and one leader, or the same subject with no change. The endpoint streams turns to the dashboard like `/setup` and returns the `RunArtifact` when the run ends. For the TypeScript equivalent, see [`DigitalTwin.intervene()`](../README.md#digital-twins-subjects-and-interventions). The [digital twin API page](https://paracosm.agentos.sh/digital-twin) shows the request, the response and how to run the control arm. For multi-turn GMI playtesting, branch forking and SDK recipes, see the [Digital Twin API Guide](https://docs.agentos.sh/features/paracosm-digital-twin) and [TypeScript SDK Reference](https://docs.agentos.sh/paracosm/paracosm).

**Request body**

```json
{
  "subject": {
    "id": "persona-dana",
    "name": "Dana Okafor",
    "profile": { "age": 31, "job": "shift nurse", "device": "phone" },
    "signals": [{ "label": "sessions a week", "value": 4 }],
    "markers": [{ "id": "new-to-tool", "value": true }]
  },
  "intervention": {
    "id": "three-step-setup",
    "name": "Three-step setup",
    "description": "First use asks three questions in place of twelve and offers a worked example.",
    "duration": { "value": 7, "unit": "days" },
    "adherenceProfile": { "expected": 0.9, "risks": ["skips the worked example"] }
  },
  "scenarioId": "product-first-week",
  "options": { "maxTurns": 2, "seed": 11, "costPreset": "economy" }
}
```

- `subject` (required): `id` (1 to 80 characters), `name` (1 to 120), optional `profile` (an object of at most 8,000 characters of JSON), optional `signals` (at most 40 of `{label, value, unit?, recordedAt?}`) and optional `markers` (at most 40 of `{id, category?, value}`).
- `intervention` (optional): `id` (1 to 80 characters), `name` (1 to 120), `description` (1 to 600), optional `duration` (`{value, unit}`) and optional `adherenceProfile` (`{expected` from 0 to 1, `risks?}`). Absent, the subject runs with no change ([A run with no change](#a-run-with-no-change)).
- `baselineOf` (optional, with no `intervention`): the id of the caller's saved digital twin this run is the baseline for ([A run with no change](#a-run-with-no-change)).
- The route keeps only these fields. Any other field is dropped before the run, including a subject's `personality` and `conditions` and an intervention's `category`, `mechanism` and `targetBehaviors`. `DigitalTwin.intervene()` in TypeScript accepts those fields.
- `leader` (optional): `name`, `archetype`, the six HEXACO scores from 0 to 1 in `hexaco`, and optional `unit`, `instructions` and `description` ([Leader orders](#leader-orders-on-simulation-requests)). Absent, the run is led by a cautious, methodical evaluator.
- `scenarioId` (optional, 3 to 80 characters): a scenario on this server. The example names `product-first-week`, the bundled scenario of one person's first week with a tool (`scenarios/product-first-week.json`), whose measures are setup done, minutes to a first result, sessions a week, minutes a session, the return the next day, confidence, frustration, sessions cut short and the chance of quitting. The server reads it from `scenarios/` with no model call. Absent, the run is in the Digital Twin's world, compiled from `scenarios/t2d-glp1-protocol.json`, whose measures are a patient's ([Base URL and gating](#base-url-and-gating) says who pays for that compile).
- `runKey` (optional, 8 to 64 of `A-Z`, `a-z`, `0-9`, `_`, `-`): the key the run opens with, so a page can tell its own run on the stream. Absent, the server makes one.
- `runToken` (optional, 43 to 128 of the same characters: at least 256 random bits in base64url): the run's token. A stream that names both in its header follows the run from its opening, whichever visitor cookie the request carries ([The run token](#the-run-token)).
- `options` (optional): `maxTurns` from 1 to 6 (default 2), `seed` (an integer, default 11) and `costPreset` (`economy` or `quality`, default `economy`). A host-paid run on the hosted demo runs the smaller of `maxTurns` and the demo's turn cap, on the demo's models and the `economy` preset whatever `options` names, so the default of 2 turns stays 2 under a cap of 6.
- `apiKey` and `anthropicKey` (optional): the caller's own provider keys, routed as [Base URL and gating](#base-url-and-gating) says.
- `provider`, `model` and `baseUrl` (optional, on a dashboard on your own computer): run the twin, and compile its world, on a provider other than OpenAI and Anthropic, as `"provider": "ollama", "model": "qwen2.5:7b"`. Every role runs on `model` (absent, the provider's default), `costPreset` has no effect, no key is sent and nothing falls back to another provider. `baseUrl` is the model's address; absent, the server's own for that provider (`OLLAMA_BASE_URL`, else `http://localhost:11434`). `"provider": "anthropic"` or `"openai"` decides between two keys. An address for a hosted provider, or with no provider named, is refused with a **400**: that call would carry the key the server holds. The hosted demo refuses any address, and reads a provider other than OpenAI and Anthropic as naming none.

On a model on your own computer the server checks the model, then starts the answer at once, since the compile and the run can take an hour: a 200, a space every 20 seconds, and the JSON when the run ends. A failure after that point is `{ "error": "..." }` with the 200 already sent, so read `artifact`, then `error`.

On a hosted provider nothing is sent until the run is over, and a proxy in front of the server can give up on a long run before then. The run goes on. Its stream (`GET /events?run=<runKey>`) carries the same artifact in its `result` frame, so name a `runKey` in the body and read it there.

**200 response**

```json
{ "artifact": { "metadata": { "mode": "turn-loop" } }, "durationMs": 48211, "runKey": "a1b2c3d4", "visitorId": "..." }
```

On the hosted demo a caller that sent no `paracosm_visitor` cookie gets one with this answer, for the visitor its run is saved for.

`artifact` is the run's whole `RunArtifact`, with `subject` and `intervention` recorded and `scenarioExtensions.outputPath` left out. The run holds the population its scenario declares (`setup.defaultPopulation`): 1 person in `product-first-week` and 1 patient in the clinic world, so `finalState.metrics.population` and each turn's `metrics.population` count that roster. A host-paid run on the hosted demo holds at most the demo's people cap of 30. Every department the scenario declares still reports: a roster smaller than the department list heads as many departments as it has people, and each of the others reports without a head. The route writes no output file. A run that finishes is saved as a session, as a `/setup` run is: `GET /sessions` lists it with `kind: "digital-twin"` and its subject's and its intervention's names, `GET /sessions/:id/replay` plays its frames back, its `result` frame with the artifact among them, and `DELETE /api/v1/runs/by-key/:id` with the session's id removes it. A run that fails, and one that is cut short by a stop, by its provider or by its caller's next run, writes no `result` frame and is not saved. The run keeps no turn snapshots, so `forkFromArtifact()` and `replay()` refuse its artifact; run the twin from TypeScript with `captureSnapshots: true` to fork or replay it.

**A stopped run.** The run takes its stop signal on every provider. It is stopped by `POST /clear` with its `runKey` and `stop: true` (the dashboard's Stop on Watch), by its caller's next run, by `POST /forget-keys`, and when its last viewer has been gone for the server's grace time. A run that no `/events` stream ever watched is not stopped for want of a viewer. On a server of your own, callers that send no cookie are one visitor, so a second request from such a caller stops the first. On a hosted provider the model call that is out comes back and the run makes none after it; on a model on the caller's computer the stop ends the request in flight. The request then answers **200** with what the run had: `artifact.aborted` is `true`, and the artifact holds the turns that finished. When stopped by `POST /clear`, replacement, or `POST /forget-keys`, the server lets the run go, so its stream carries no later frame. When stopped by the disconnect watchdog after viewers leave, the server retains the run and can still publish its final aborted frames. The day's run a host-paid twin took stays used, and the run holds its place under the run cap until its engine has returned; the caller's next run alone is let in beside it.

**Status codes**

- `400 Invalid simulate-intervention payload`: the body failed the schema, or names both an `intervention` and a `baselineOf`; `issues` lists up to 5 issues as `path: message`
- `403`: a request from a page on another site ([Base URL and gating](#base-url-and-gating)), or provider keys sent where the server refuses them
- `404 Scenario '<id>' not found.`: `scenarioId` names no scenario on this server
- `404` with `code: "baseline_not_found"` and `409` with `code: "baseline_unlike"`: a `baselineOf` the server cannot hold this run to ([A run with no change](#a-run-with-no-change))
- `409` with `code: "baseline_exists"` or `code: "baseline_running"`: the run `baselineOf` names has a baseline already, saved or under way ([A run with no change](#a-run-with-no-change))
- `409 That run key has already opened a run.`: `runKey` names a run this server has had
- `409` with `code: "run_left"`: the caller stopped the run (`POST /clear` with its `runKey`), had the server forget their keys (`POST /forget-keys`) or started another before the run's world was compiled, so it opened none
- `429 Rate limit exceeded. Maximum <n> simulations per day.`: on the hosted demo, a host-paid run past the address's runs for the day, with `limit`, `remaining`, `resetAt`, `scope` and a `Retry-After` header. Past the day's total across every address, `scope` is `demo` and `error` says the demo's free runs are used up ([A run past a limit](#a-run-past-a-limit)). Runs on the caller's key are outside the daily allowance
- `500 Intervention run failed: <message>`, or `500 The run with no change failed: <message>`: the run failed
- `502 Failed to prepare digital-twin scenario.`: compiling the Digital Twin's world failed
- `503`: the host holds no OpenAI key and the request brings no key of its own, the Digital Twin's world is not available, or the server is running as many runs as it holds (with a `Retry-After` header)
- `503` with `code: "local_model_unavailable"`: Ollama is not running, something else answers at its address, or the model is not pulled. `error` says which and what to do; no prompt was sent and no run opened

### A run with no change

Leave `intervention` out and the subject runs with no change: the control arm of a twin. Everything else is as it is for a change. One request runs the engine once, for one of the day's runs, with the same caps, models, stream, stop and save, and `artifact.intervention` is absent. The saved run opens on Watch as a twin's does, with "No change" where the change stands, and Library names it by its subject with "no change".

Name the first run in `baselineOf`, by its saved session's id from `GET /sessions`, and the server holds this run to it, so the two can be set side by side:

```json
{
  "subject": {
    "id": "persona-dana",
    "name": "Dana Okafor",
    "profile": { "age": 31, "job": "shift nurse", "device": "phone" },
    "signals": [{ "label": "sessions a week", "value": 4 }],
    "markers": [{ "id": "new-to-tool", "value": true }]
  },
  "scenarioId": "product-first-week",
  "options": { "maxTurns": 2, "seed": 11, "costPreset": "economy" },
  "baselineOf": "0b9f6a1e-6f0c-4b57-9b0e-2f1d9a1c7e55"
}
```

- The subject, the scenario (its source unchanged since, where its digest is known), the leader with its orders, the turns after the server's caps, the seed, who pays and the models must be the first run's. Send the same fields the first request sent, without `intervention`, and with a `runKey` and `runToken` of its own where you name them. A difference is refused with `409` and `code: "baseline_unlike"`: `differs` names the part (`subject`, `world`, `decider`, `turns`, `seed`, `payer`, `provider`, or `change` for a saved run that has none) and `error` says what the first run had.
- An id that names no saved digital twin of the caller's is refused with `404` and `code: "baseline_not_found"`. On the hosted demo another visitor's run reads the same way.
- A first run has one baseline. While one is saved, a second request is refused with `409`, `code: "baseline_exists"` and its `savedId`; while one is under way, the caller's own on the hosted demo and any browser's on a local server, with `409`, `code: "baseline_running"` and its `runKey`. One that finished is under way until it is saved. Neither is counted, and the run under way goes on. Deleting the saved one, or stopping the one under way, makes room for another.
- Each of these refusals comes before the run is counted or opened.
- The two saved runs are separate. Deleting either leaves the other. When the server lets saved runs go to make room, both count as saved when the newer one was, and the baseline goes first. `GET /sessions` gives each the other's id (`baselineOf`, `baseline`). The baseline's own replay and its file do not name the first run.
- No key is kept with a saved run. A baseline of a run on the caller's own key brings that key again.

---

## `POST /scenarios/:id/rename`

Changes the display name (`labels.name`) of a compiled scenario, the name every visitor sees, and writes the scenario's file under `<scenarios folder>/compiled/` so the name holds after a restart. `GET /scenario/source` answers the file with the new name and a new `digest`; a run started before the rename keeps the name and the digest it started with. A scenario prepared in Studio takes no rename: its name is its file's, which its maker changes in Studio. The id never changes. It takes the admin credential the `/admin/*` routes take: the server started with `ADMIN_WRITE=true` and `ADMIN_TOKEN` set, and the request's `X-Admin-Token` header equal to `ADMIN_TOKEN`. The dashboard's scenario drawer shows the rename control only when an admin token is saved in the browser, as it does the delete control. A rename the server refuses with `401` clears the token it was sent with and says where to enter one, as the delete does.

**Request body**

```json
{ "name": "Pandemic Sim" }
```

The name loses control characters and `<` `>`, its runs of whitespace become one space, and it is cut to 100 characters.

**200 response**

```json
{ "id": "dual-superintelligence-council-x9k2", "name": "Pandemic Sim" }
```

**Status codes**

- `200` — renamed and written
- `400 invalid_path` — the path holds a percent escape that does not decode
- `400 cannot_rename_non_compiled` — a built-in or a scenario from the scenarios folder
- `400 cannot_rename_studio_preparation` — a scenario prepared in Studio
- `400 invalid_json_body` or `400 name_required` — no JSON body, or a name that is empty once cleaned
- `401 Invalid or missing X-Admin-Token header` — no header or a wrong token
- `403 ADMIN_WRITE not enabled on this server` — a server started without `ADMIN_WRITE=true`
- `404 scenario_not_found` — no scenario has that id, or the scenario left the catalog before the request's body arrived
- `503` — a server with `ADMIN_WRITE=true` and no `ADMIN_TOKEN` (fail closed)

---

## Error envelope

Every error response is JSON-encoded with at minimum an `error` field. Most also include a contextual key (`runId`, `scenarioId`, `path`) to help clients build readable messages.

```json
{ "error": "not_found", "runId": "run_does_not_exist" }
```

Unknown routes under `/api/v1/` return `404 unknown_platform_route` with the requested path echoed.

A request whose path holds a percent escape that does not decode (`/scenarios/%E0`, `/scenarios/%ZZ`) answers `400 invalid_path`, whatever the route. A path the URL parser refuses, such as `//`, is answered by the routes after the platform routes, which give `404`. An error a route does not handle answers `500 internal_error` and is logged; the server goes on answering other requests.

## Related docs

- [Cookbook](./COOKBOOK.md) — SDK-level walkthrough with input + output JSON for every public method
- [Architecture](./ARCHITECTURE.md) — engine, runtime, CLI layering and replay semantics

## Dashboard deep links

The dashboard at `/sim` also accepts a client-side query-param contract for sharing runs without server upload — useful for one-click Reddit posts and bug reports. Not an HTTP endpoint, but documented next to the rest of the wire-level surface for discoverability.

| Param      | Required | Behaviour |
| ---------- | -------- | --------- |
| `?load=`   | yes      | URL of a remote `.json` save (http/https only, CORS-readable). A file on another site is fetched only after the visitor answers a question that names that site; Cancel fetches nothing. A file that a redirect serves from another origin than the link's is not loaded. |
| `?tab=`    | no       | Tab to land on after the load resolves: `sim` (default), `viz`, `reports`, `chat`, `library`, `settings`, `studio`. |
| `?autoload=` | no     | `1` or `true` skips the F9 preview-confirm modal. For a file on another site, the question naming the site is still asked first. |
| `?focus=`  | no       | With `tab=settings`, `api-key` puts the keyboard focus on the OpenAI key's row once when Settings opens, and `api-key-anthropic` on the Anthropic key's: in its field, on Replace where the provider refused the key, or on the row's first control where a key is saved. The `#key-openai` and `#key-anthropic` addresses do the same. `run-settings` opens the Run tab with the figures of the next run open and the focus on Turns; `GET /setup` redirects there. Moving to another tab or sub-tab drops it. |
| `?replay=` | no       | Session ID from a server-stored run. Switches the SSE source to `/sessions/:id/replay` instead of fetching a remote file. Pairs with `?tab=` the same way. |

A loaded run's provider error banner links only to the provider key and billing pages the server itself sends (`platform.openai.com`, `console.anthropic.com`); any other address in the file is shown as text.

Full example walkthrough: [Cookbook → Sharing a run via deep link](./COOKBOOK.md#sharing-a-run-via-deep-link-loadurltabautoload).
