import { hookSourcesOf } from '../engine/compiler/hook-sources.js';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { isIP } from 'node:net';
import type { TLSSocket } from 'node:tls';
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync, unlinkSync, createReadStream, realpathSync, type Stats } from 'node:fs';
import { resolve, dirname, relative, sep } from 'node:path';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import { normalizeSimulationConfig, applyDemoCaps, countMissingOrders, forkParentRouting, localModelRouting, resolveSimulationModels, DEMO_EXECUTION, DEMO_PROVIDER, minutesForTurns, MIN_SIMULATION_ACTORS, MAX_SIMULATION_ACTORS, MAX_SIMULATION_TURNS, type CostPreset, type NormalizedSimulationConfig, type SimulationSetupPayload } from '../cli/sim-config.js';
import { runPairSimulations, runForkSimulation, runBatchSimulations, type BroadcastFn, type RunnerOptions } from '../cli/pair-runner.js';
import {
  handleFetchSeed, handleCompileFromSeed, handleCompileFromSeedStatus,
  handleGenerateActors, handleGroundScenario, handleSimulateIntervention,
  QUICKSTART_SCENARIO_ID_MAX, quickstartModel, defaultModelCalls, endFinishedJobsOf, KEY_REFUSED_WORDS, refusesKey,
  type QuickstartDeps, type QuickstartModelCalls,
} from './routes/quickstart.js';
import { resolveEconomicsProfile } from '../runtime/economics/economics-profile.js';
import { WorldModel } from '../runtime/world-model/index.js';
import { projectStartingColony, type StartingColony } from '../runtime/orchestrator/snapshot-agents.js';
import { handleSimulate, SimulateRequestSchema, type SimulateDeps } from './routes/simulate.js';
import { buildWrittenLeaderPrompt, PROMPT_MODE_HEADER, readLeaderPromptBody, writtenLeaderCount } from './routes/leader-prompt.js';
import { compileScenario as compileScenarioReal, defaultCompileModel } from '../engine/compiler/index.js';
import { marsScenario } from '../engine/scenarios/index.js';
import { lunarScenario, BUILTIN_SCENARIO_SOURCES, SCENARIO_KNOWLEDGE_BUNDLES } from '../engine/scenarios/index.js';
import type { ScenarioPackage } from '../engine/types.js';
import { clipOrderText, MAX_ORDER_CHARS } from '../engine/presets/fill-instructions.js';
import {
  apiKeyForProvider,
  carriesVisitorKey,
  credentialFingerprint,
  hasKeyField,
  hasProviderCredentials,
  holdsVisitorKey,
  LOOPBACK_HOSTNAMES,
  normalizeCredential,
  resolveProviderFromCredentials,
  VISITOR_KEY_FIELDS,
  VISITOR_KEY_TRANSPORT_REFUSAL,
  type VisitorKeyField,
} from '../engine/provider/credentials.js';
import { hostedModelRouting, hostedRunModels } from './hosted-model-policy.js';
import { addressDigest, baseUrlFor, isTextProvider, providerChoices, providerFacts, searchesByDefault, UnknownProviderError } from '../engine/provider/providers.js';
import {
  describeCustomScenarioSource,
  type CustomScenarioEntry,
  isRunnableScenarioPackage,
  loadDiskCustomScenarios,
} from '../cli/custom-scenarios.js';
import {
  COMPILED_SCENARIOS_CAP,
  deletePersistedCompiledScenario,
  loadPersistedCompiledDrafts,
  persistCompiledScenario,
  scenarioJsonPath,
  SCENARIO_ID_RULE,
  type PersistedCompiledMeta,
} from '../cli/persisted-compiled-scenarios.js';
import { IpRateLimiter, readLimitFromEnv, readClientIpHeader, type RateLimitDecision } from './rate-limiter.js';
import {
  canonicalScenarioJson,
  checkScenarioSource,
  recordScenarioSourceDigest,
  scenarioSourceDigestOf,
  withScenarioSourceDefaults,
  SCENARIO_KNOWLEDGE_FILES,
  forgetScenarioSourceDigest,
  scenarioSourceJsonSchema,
} from '../engine/schema/scenario-source.js';
import {
  EXAMPLE_CHAT_RUN,
  chatHistoryPreamble,
  chatRunOfFrames,
  earlierChatMessages,
  leadersOfRun,
  modelRoutingOfFrame,
  personInRun,
  readChatExampleRun,
  type ChatRunSource,
} from './chat-runs.js';
import { questionWithRecords, readNamedRecords, recordsForQuestion, sourcesOf } from './chat-sources.js';
import { openAnswerStream, replyAsWritten, type ChatSession } from './chat-stream.js';
import type { QuickstartRefusal } from './routes/quickstart.js';
import {
  aggregateSchemaRetries,
  aggregateForgeStats,
  aggregateCacheStats,
  aggregateProviderErrors,
  type PerRunSchemaRetries,
  type PerRunForgeStats,
  type PerRunCacheStats,
  type PerRunProviderErrors,
} from './retry-stats.js';
import { createCompilerTelemetry, type CompilerTelemetry } from '../engine/compiler/telemetry.js';
import { DEFAULT_MAX_SESSIONS, openSessionStore, type SessionStore, type TimestampedEvent } from './stores/session.js';
import { generateSessionTitle } from './session-title.js';
import { resolveServerMode } from './server-mode.js';
import {
  countAddresses,
  COUNT_FORWARDS_AT_ONCE,
  countedEvent,
  CountEventLimit,
  forwardCountEvent,
  PLAUSIBLE_DOMAIN,
  PLAUSIBLE_EVENT_URL,
  parseSiteAnalyticsIds,
  readSiteAnalyticsIds,
  SEASON_SCRIPT,
  sendsPrivacySignal,
  withSiteAnalytics,
  countedPage,
  type SiteAnalyticsIds,
} from './site-analytics.js';
import { dashboardPageHtml, openingTab, readTabFrames, type DashboardKnown } from './dashboard-page.js';
import {
  createRunRecord, hashActorConfig, publicResultFrame, recordedRunProvenance,
  resolveRunProvenance, withoutBrief, withRunProvenance,
} from './services/run-record.js';
import { makeRunProvenance } from '../engine/schema/index.js';
import { enrichRunRecordFromArtifact } from './services/enrich-run-record.js';
import { verdictCostUSD, verdictWinner } from './services/run-groups.js';
import { unlink } from 'node:fs/promises';
import { createExampleRunsReader, createSessionSummaries } from './services/example-runs.js';
import { readTwinFirstRun, type BaselineThere, type TwinRunRouting } from './services/twin-baseline.js';
import { isRunOutputFileName, removableRunFile, resolveRunsDir } from './services/run-artifact-file.js';
import { createNoopRunHistoryStore, type RunHistoryStore } from './stores/run-history.js';
import { createSqliteRunHistoryStore } from './stores/sqlite-run-history.js';
import type { RunScope } from './stores/run-history.js';
import { createWaitlistStore } from './stores/waitlist.js';
import { startStaffPosts, type StaffPostsSeams } from './services/staff-posts.js';
import { handleWaitlistClosed } from './routes/waitlist.js';
import { handleUnsubscribeRoute } from './routes/unsubscribe.js';
import { mailDbPath } from './stores/mail-suppression.js';
import { handlePublicDemoRoute } from './routes/public-demo.js';
import { siteHeaderHtml, siteLookScript, siteSkipHtml } from '../../assets/site-header.js';
import { TWIN_RUN_TURNS } from './digital-twin-example.js';
import { buildTwinRecording } from './digital-twin-recording.js';
import { readTwinClip, TWIN_CLIP_FILES } from './digital-twin-clip.js';
import { SITE_PAGE_PATHS, missingPageHtml, scenarioPickPageHtml, siteFooterHtml, sitePageAt, sitePageHtml } from './site-pages.js';
import { blogRedirect } from './blog-redirects.js';
import { readSavedRun } from './saved-run.js';
import { handlePlatformApiRoute } from './routes/platform-api.js';
import { validateForkSetupPreconditions } from './fork-preconditions.js';
import { fetchSeedFromUrl } from '../cli/fetch-seed-url.js';
import {
  ANONYMOUS_VISITOR,
  LiveRunRegistry,
  RUN_CAPACITY_RETRY_AFTER_SECONDS,
  RunCapacityError,
  isClaimed,
  newRunToken,
  readRunClaim,
  VERDICT_COST_KEY,
  readVisitorId,
  runCostUSD,
  runHoldsKey,
  runRecording,
  tokenDigestOf,
  visitorCookie,
  type LiveRun,
  type RunClaim,
} from './live-runs.js';

/** The refusal of an address a request names, anywhere but a dashboard on this computer. */
const REQUEST_ADDRESS_REFUSAL = 'This server takes no model address (baseUrl) from a request. '
  + 'Set OLLAMA_BASE_URL in its environment, or run the dashboard on the computer that runs the model.';

interface HostedScenarioFacts {
  turns?: number;
  leaders: string[];
  summary?: string;
  fictionNote?: string;
}

function hostedScenarioFacts(sc: ScenarioPackage): HostedScenarioFacts {
  const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : undefined;
  // Older compiles wrote the first preset's leaders as `actors`; Start runs either.
  const preset = sc.presets?.[0] as { leaders?: unknown; actors?: unknown } | undefined;
  const firstPreset = (preset?.leaders ?? preset?.actors) as Array<{ name?: unknown } | null> | undefined;
  const leaders = Array.isArray(firstPreset)
    ? firstPreset.map(leader => text(leader?.name)).filter((name): name is string => name !== undefined)
    : [];
  const turns = sc.setup?.defaultTurns;
  const summary = text(sc.labels?.summary);
  const fictionNote = text(sc.labels?.fictionNote);
  return {
    leaders,
    ...(Number.isSafeInteger(turns) && turns > 0 ? { turns } : {}),
    ...(summary ? { summary } : {}),
    ...(fictionNote ? { fictionNote } : {}),
  };
}

function projectHeaderMetrics(sc: ScenarioPackage) {
  const scores = new Map((Array.isArray(sc.metrics) ? sc.metrics : []).filter(score => typeof score?.id === 'string').map(score => [score.id, score]));
  return sc.ui?.headerMetrics?.map(metric => {
    // A header metric can be a capacity: its ceiling tells a percent held as 65 of 100 from one held as 0.65.
    const field = sc.world?.metrics?.[metric.id] ?? sc.world?.capacities?.[metric.id];
    // Which way is better, where the scenario says: the result's page marks who leads by it.
    const better = scores.get(metric.id)?.better;
    return {
      ...metric,
      label: field?.label,
      unit: field?.unit,
      max: field?.max,
      initial: typeof field?.initial === 'number' ? field.initial : undefined,
      ...(better ? { better } : {}),
    };
  });
}

/**
 * Every measure a turn of the scenario records, with its label, unit and how
 * it reads: the header metrics as {@link projectHeaderMetrics} sends them,
 * then the rest of the world's metrics and capacities, which the kernel
 * keeps in one bag. A saved run's report names its measures by these.
 */
function projectMeasures(sc: ScenarioPackage) {
  const header = new Map((projectHeaderMetrics(sc) ?? []).map(metric => [metric.id, metric]));
  const fields = { ...sc.world?.metrics, ...sc.world?.capacities };
  const scores = new Map((Array.isArray(sc.metrics) ? sc.metrics : []).filter(score => typeof score?.id === 'string').map(score => {
    const [bag, key] = (score.source ?? '').split('.');
    return [key && (bag === 'metrics' || bag === 'capacities') ? key : score.id, score] as const;
  }));
  return [...new Set([...header.keys(), ...Object.keys(fields), ...scores.keys()])].map(id => {
    const field = fields[id];
    const score = scores.get(id);
    return header.get(id) ?? {
      id,
      format: score?.format ?? (field?.unit === 'frac' ? 'percent' as const : 'number' as const),
      label: field?.label ?? score?.label,
      unit: field?.unit,
      max: field?.max,
      initial: typeof field?.initial === 'number' ? field.initial : undefined,
      ...(score?.better ? { better: score.better } : {}),
    };
  });
}

function projectScenarioForClient(sc: ScenarioPackage) {
  const sources = hookSourcesOf(sc);
  const compiled = sources && Object.keys(sources.hooks).length > 0;
  return {
    ...(compiled ? { provenance: makeRunProvenance({ compiler: sources.model }) } : {}),
    id: sc.id,
    sourceUrl: sc.sourceUrl,
    version: sc.version,
    labels: sc.labels,
    theme: sc.theme,
    setup: sc.setup,
    departments: sc.departments.map(d => ({ id: d.id, label: d.label, role: d.role, icon: d.icon })),
    presets: sc.presets,
    // A percent metric is held as 0.65 or as 65. The dashboard needs its world
    // field's ceiling, or failing that its starting value, to show it once.
    ui: {
      ...sc.ui,
      headerMetrics: projectHeaderMetrics(sc),
      measures: projectMeasures(sc),
    },
    policies: {
      // Compiled scenarios can express policies either as
      // { toolForging: true } (boolean shorthand) or as
      // { toolForging: { enabled: true } } (object with flags).
      // The server crashed with "Cannot read properties of
      // undefined (reading 'enabled')" on the shorthand form.
      // Defensive reader handles both shapes and missing entries.
      toolForging: typeof sc.policies?.toolForging === 'object'
        ? Boolean((sc.policies.toolForging as { enabled?: boolean }).enabled)
        : Boolean(sc.policies?.toolForging),
      bulletin: typeof sc.policies?.bulletin === 'object'
        ? Boolean((sc.policies.bulletin as { enabled?: boolean }).enabled)
        : Boolean(sc.policies?.bulletin),
      characterChat: typeof sc.policies?.characterChat === 'object'
        ? Boolean((sc.policies.characterChat as { enabled?: boolean }).enabled)
        : Boolean(sc.policies?.characterChat),
    },
  };
}

/** The first-party cookie that holds the scenario a visitor picked. */
export const SCENARIO_PICK_COOKIE = 'paracosm_scenario';
/** Thirty days, in seconds: a returning visitor finds the scenario they picked. */
const SCENARIO_PICK_MAX_AGE_SECONDS = 2_592_000;
// A pick cookie lives 30 days. The extra day covers a cookie set by a
// request that resolved the scenario before it left the catalog.
const RETIRED_SCENARIO_ID_MS = (SCENARIO_PICK_MAX_AGE_SECONDS + 86_400) * 1000;
/**
 * The longest cookie value held as a pick. RFC 6265 section 6.1 asks a
 * browser for at least 4096 bytes per cookie, name and attributes
 * included; 1024 leaves them room.
 */
const SCENARIO_PICK_MAX_BYTES = 1024;

/**
 * The largest scenario POST /scenario/store holds in memory, as JSON
 * (256 KiB). The largest scenario under scenarios/ is about 33 KB.
 */
export const MEMORY_SCENARIO_MAX_BYTES = 256 * 1024;
/** The most scenarios one visitor holds in memory. */
export const MEMORY_SCENARIOS_PER_VISITOR = 10;
/** The most scenarios the memory store holds, every visitor's together. */
export const MEMORY_SCENARIOS_CAP = 100;
/**
 * The most scenarios the memory store holds for one address, every visitor
 * id that address sends together. The address is the one the rate limiter
 * keys on (IpRateLimiter.getIp), so one client that sends many visitor ids
 * holds a fifth of the store at most.
 */
export const MEMORY_SCENARIOS_PER_ADDRESS = 20;
/**
 * How long the memory store holds a scenario after it was last stored, read
 * by its id or run: 24 hours. A scenario idle for longer is dropped, so a
 * full store empties by itself and never stays full until a restart.
 */
export const MEMORY_SCENARIO_IDLE_MS = 24 * 60 * 60 * 1000;

/** What POST /compile answers for an id it may not take. */
function scenarioIdTakenMessage(id: string): string {
  return `"${id}" is taken on this server. Give your scenario an id of its own.`;
}

/**
 * The scenario id in the request's `paracosm_scenario` cookie: the first
 * such pair of the Cookie header, percent-decoded. Null when there is
 * none, when its value is over 1024 bytes, or when it does not decode.
 */
export function readVisitorScenarioId(req: IncomingMessage): string | null {
  const header = req.headers.cookie;
  if (typeof header !== 'string' || header.length === 0) return null;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== SCENARIO_PICK_COOKIE) continue;
    const raw = part.slice(eq + 1).trim();
    if (raw.length === 0 || Buffer.byteLength(raw) > SCENARIO_PICK_MAX_BYTES) return null;
    try {
      return decodeURIComponent(raw);
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * The Set-Cookie value that records a visitor's pick. The id is
 * percent-encoded, since a cookie value may not hold whitespace, quotes,
 * commas, semicolons or backslashes and a stored scenario's id can be any
 * string. Null when the encoded id is over 1024 bytes or does not encode.
 * `secure` adds `Secure`, for the hosted demo, which browsers reach over
 * HTTPS. A local server answers plain HTTP, where a browser would refuse a
 * `Secure` cookie.
 */
export function pickCookie(id: string, secure = false): string | null {
  let value: string;
  try {
    value = encodeURIComponent(id);
  } catch {
    return null;
  }
  if (Buffer.byteLength(value) > SCENARIO_PICK_MAX_BYTES) return null;
  return `${SCENARIO_PICK_COOKIE}=${value}; Path=/; Max-Age=${SCENARIO_PICK_MAX_AGE_SECONDS}; SameSite=Lax; HttpOnly${secure ? '; Secure' : ''}`;
}

/**
 * GET /scenario and GET /scenarios answer each visitor by their cookie, so
 * no shared cache in front of the server may hand one visitor's answer to
 * another.
 */
const PER_VISITOR_HEADERS: Record<string, string> = { 'Cache-Control': 'no-store', Vary: 'Cookie' };

/**
 * The last frame of a saved run's replay (`GET /sessions/:id/replay`): the
 * run has played in whole. The live feed sends the same event once it has
 * replayed its buffer.
 */
const REPLAY_DONE_FRAME = 'event: replay_done\ndata: {}\n\n';

/** Puts {@link PER_VISITOR_HEADERS} on an answer a route handler writes itself. */
function sendPerVisitor(res: ServerResponse): void {
  for (const [name, value] of Object.entries(PER_VISITOR_HEADERS)) res.setHeader(name, value);
}

/** The hostname of a `Host` header value (`name:port`, `[v6]:port`), lowercased; '' when it has none. */
function hostHeaderName(value: string | undefined): string {
  if (typeof value !== 'string' || value.length === 0) return '';
  try {
    return new URL(`http://${value}`).hostname.toLowerCase();
  } catch {
    return '';
  }
}

/** The additional origins whose pages the hosted demo answers on its own keys. */
function readAllowedOrigins(env: NodeJS.ProcessEnv): ReadonlySet<string> {
  const origins = new Set<string>();
  let dropped = 0;
  for (const entry of (env.PARACOSM_ALLOWED_ORIGINS ?? '').split(',')) {
    const piece = entry.trim();
    if (!piece) continue;
    try {
      const parsed = new URL(piece);
      if ((parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === piece.toLowerCase()) {
        origins.add(piece.toLowerCase());
        continue;
      }
    } catch {
      // Count an entry that does not parse with the other invalid entries.
    }
    dropped++;
  }
  if (dropped > 0) console.warn(`[origin] PARACOSM_ALLOWED_ORIGINS: dropped ${dropped} entries that are not origins (https://host or https://host:port)`);
  return origins;
}

/** The additional host names a local server answers, on any port. */
function readAllowedHosts(env: NodeJS.ProcessEnv): ReadonlySet<string> {
  const hosts = new Set<string>();
  let dropped = 0;
  for (const entry of (env.PARACOSM_ALLOWED_HOSTS ?? '').split(',')) {
    const piece = entry.trim();
    if (!piece) continue;
    if (hostHeaderName(piece) === piece.toLowerCase()) hosts.add(piece.toLowerCase());
    else dropped++;
  }
  if (dropped > 0) console.warn(`[host] PARACOSM_ALLOWED_HOSTS: dropped ${dropped} entries that are not host names (a name with no port)`);
  return hosts;
}

/**
 * Listed origins take precedence over fetch metadata, with Origin as the fallback.
 * With origins listed, a request whose Origin is any other origin (not `null`)
 * is another site's, whatever Sec-Fetch-Site says.
 */
function fromAnotherSite(req: IncomingMessage, allowedOrigins: ReadonlySet<string>): boolean {
  const origin = req.headers.origin;
  if (origin !== undefined && allowedOrigins.has(origin.toLowerCase())) return false;
  if (origin !== undefined && allowedOrigins.size > 0 && origin.trim().toLowerCase() !== 'null') return true;
  const site = req.headers['sec-fetch-site'];
  switch (typeof site === 'string' ? site.trim().toLowerCase() : '') {
    case 'cross-site':
    case 'same-site':
      return true;
    case 'same-origin':
    case 'none':
      return false;
  }
  if (origin === undefined) return false;
  try {
    const parsed = new URL(origin);
    return (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
      parsed.host !== (req.headers.host ?? '').toLowerCase();
  } catch {
    return true;
  }
}

/** How long the dashboard's page waits for an answer it could carry. */
const PAGE_ANSWER_WAIT_MS = 60;

/** `answer` where it comes at once; undefined where it is late or fails, and whoever asked goes on without it. */
async function soon<T>(answer: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((done) => { timer = setTimeout(() => done(undefined), PAGE_ANSWER_WAIT_MS); });
  try {
    return await Promise.race([answer.catch(() => undefined), late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * True when a page of this site sent the request, as a browser says it: an
 * Origin that is this site's, or `Sec-Fetch-Site: same-origin`. A script
 * sends neither unless it copies them, so this only decides which share of
 * the day's free totals a request draws on and never lets one past a limit.
 */
function sentByOwnPage(req: IncomingMessage, allowedOrigins: ReadonlySet<string>): boolean {
  if (fromAnotherSite(req, allowedOrigins)) return false;
  const origin = req.headers.origin;
  if (origin !== undefined && origin.trim().toLowerCase() !== 'null') return true;
  return req.headers['sec-fetch-site'] === 'same-origin';
}

/**
 * Keys travel over TLS or stay on this computer. A request came over HTTPS
 * when its own connection is TLS, or when `X-Forwarded-Proto: https` comes
 * from a proxy on this computer or from the proxy the operator named
 * (`namedProxy`: PARACOSM_CLIENT_IP_HEADER is set). A browser that addressed
 * this computer by a loopback name, with no proxy between, sends from this
 * computer, through a container's published port too.
 */
function refuseUnencryptedKeys(req: IncomingMessage, res: ServerResponse, namedProxy: boolean, keys: Record<string, unknown>): boolean {
  if (!carriesVisitorKey(keys)) return false;
  if ((req.socket as TLSSocket).encrypted) return false;

  const peer = req.socket.remoteAddress?.replace(/^::ffff:/, '') ?? '';
  const proxyScheme = req.headers['x-forwarded-proto'];
  const localPeer = LOOPBACK_HOSTNAMES.has(peer) || peer === '::1';
  if (proxyScheme === 'https' && (localPeer || namedProxy)) return false;
  if (proxyScheme === undefined && LOOPBACK_HOSTNAMES.has(hostHeaderName(req.headers.host))) return false;

  res.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify({ error: VISITOR_KEY_TRANSPORT_REFUSAL }));
  return true;
}

/**
 * Whether a compile reads the web on the server's search or scraping keys.
 * Uses the compiler's seed test, including truthy values that are not
 * strings. `webSearch` is the value the compile runs with, its default
 * already worked out for the provider it runs on.
 */
function compileUsesHostSearch(body: Record<string, unknown>, webSearch: unknown, env: NodeJS.ProcessEnv): boolean {
  const seeded = Boolean(body.seedText || body.seedUrl);
  const scrapes = Boolean(body.seedUrl) && normalizeCredential(env.FIRECRAWL_API_KEY) !== undefined;
  return seeded && (webSearch !== false || scrapes);
}

/**
 * Whether a local server answers the name this request was sent to.
 *
 * The name the request was sent to (its `Host`) must be one the server is
 * served under: a loopback name, an address literal, a listed name, or the name `HOST`
 * gives. A site that points a name of its own at this machine (DNS
 * rebinding) sends that name in `Host`, and in `Origin` when it sends one,
 * so a name is never taken because the two agree. An address literal names
 * this machine itself, and no other site's page can be served from it.
 */
function localHostKnown(hostHeader: string | undefined, servedHost: string, allowedHosts: ReadonlySet<string>): boolean {
  const name = hostHeaderName(hostHeader);
  if (!name) return false;
  const served = hostHeaderName(servedHost.trim());
  return LOOPBACK_HOSTNAMES.has(name) || isIP(name.replace(/^\[|\]$/g, '')) !== 0 ||
    (served.length > 0 && name === served) || allowedHosts.has(name);
}

/**
 * Whether a local server answers this request: first its Host is known.
 *
 * Then the request carries no Origin (a same-origin GET, curl, a script),
 * or its Origin is a loopback address on any port (the dashboard itself,
 * the Vite dev server), or its Origin is the host the request was sent to
 * (the dashboard served under its address or its `HOST` name).
 * `Origin: null` and any other site are refused.
 */
export function localOriginAllowed(req: IncomingMessage, servedHost = '', allowedHosts: ReadonlySet<string> = new Set()): boolean {
  if (!localHostKnown(req.headers.host, servedHost, allowedHosts)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  if (LOOPBACK_HOSTNAMES.has(parsed.hostname)) return true;
  const host = req.headers.host;
  return typeof host === 'string' && host.length > 0 && parsed.host === host.toLowerCase();
}

const __dirname = dirname(fileURLToPath(import.meta.url));

/** The path's stats when it names a regular file; undefined for a folder, nothing, or an unreadable path. */
function regularFileStat(path: string): Stats | undefined {
  try {
    const stat = statSync(path);
    return stat.isFile() ? stat : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Stream one file into a response. The status and headers are written only
 * once the file has opened, so a file that cannot be opened (removed or made
 * unreadable after the route checked it) answers 500. A read error after the
 * headers went out closes the connection. Every error is handled here: a read
 * stream's error with no listener is thrown and stops the whole process.
 */
function streamFile(
  res: ServerResponse,
  path: string,
  status: number,
  headers: Record<string, string>,
  range?: { start: number; end: number },
): void {
  const file = createReadStream(path, range);
  file.once('open', () => {
    if (res.destroyed) { file.destroy(); return; }
    res.writeHead(status, headers);
    pipeline(file, res, (err) => {
      if (!err || (err as NodeJS.ErrnoException).code === 'ERR_STREAM_PREMATURE_CLOSE') return;
      console.warn(`[static] stopped streaming ${path}: ${err.message}`);
    });
  });
  file.once('error', (err) => {
    if (res.headersSent) return;
    console.warn(`[static] could not open ${path}: ${err.message}`);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Read failed');
  });
  // A visitor who leaves before the file opens: release the file handle.
  res.once('close', () => { if (!res.writableFinished) file.destroy(); });
}

/**
 * The landing page's link into the demo for the saved pair run it replays:
 * the session named by the digest the dashboard's build wrote beside itself
 * (dist/landing-replay.json), when the session store can serve it. The
 * digest id is cached, while availability follows the store on each request.
 */
let landingRunSession: string | null = null;
/** The session the landing page replays, as the build's digest names it; null when the build wrote none. */
function landingSessionId(distDir: string): string | null {
  if (landingRunSession === null) {
    try {
      const digest = JSON.parse(readFileSync(resolve(distDir, 'landing-replay.json'), 'utf-8')) as { session?: unknown };
      if (typeof digest.session === 'string' && /^[A-Za-z0-9-]{1,80}$/.test(digest.session)) landingRunSession = digest.session;
    } catch {
      // No digest in this build: the link opens the demo.
    }
  }
  return landingRunSession;
}
async function landingRunHref(
  distDir: string,
  savedSessionIds: (ids: readonly string[]) => Promise<ReadonlySet<string>>,
): Promise<string> {
  const id = landingSessionId(distDir);
  if (id === null || !(await savedSessionIds([id])).has(id)) return '/sim';
  return `/sim?replay=${id}&amp;tab=sim`;
}

/** A free run's length as the landing page's key says it, written and spoken: "3½" and "3 and a half". */
function freeRunMinutes(): { written: string; spoken: string } {
  const minutes = minutesForTurns(DEMO_EXECUTION.maxTurns);
  const whole = Math.floor(minutes);
  const half = minutes - whole >= 0.5;
  if (whole === 0) return { written: '½', spoken: 'half a' };
  return { written: half ? `${whole}½` : String(whole), spoken: half ? `${whole} and a half` : String(whole) };
}

/** Resolved paracosm version from package.json (for docs header and API responses). */
const PARACOSM_VERSION: string = (() => {
  try {
    const pkgPath = resolve(__dirname, '..', '..', 'package.json');
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as { version?: string };
    return pkg.version || 'unknown';
  } catch {
    return 'unknown';
  }
})();

class RequestBodyTooLargeError extends Error {
  readonly statusCode = 413;

  constructor(maxBytes: number) {
    super(`Request body too large. Maximum ${maxBytes} bytes.`);
  }
}

/**
 * Whether a presented admin token matches the server's, compared in
 * constant time: both are hashed to the same length first, so neither the
 * length nor the first differing byte of the server's token shows in how
 * long the comparison takes.
 */
function adminTokenMatches(presented: string, expected: string): boolean {
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Whether every percent escape in the request's path decodes to text. A `%`
 * not followed by two hex digits, or escapes whose bytes are not UTF-8,
 * make decodeURIComponent throw, so the routes that read an id from the
 * path decode it only once this holds.
 */
function pathDecodes(url: string | undefined): boolean {
  const path = (url ?? '/').split('?')[0];
  try {
    decodeURIComponent(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a request target names an `/api/v1/` route, read as the routes
 * read it: the target as written (the bundle and Library import routes match
 * it) or the path the URL parser gives it (handlePlatformApiRoute's), which
 * resolves dot segments and reduces an absolute-form target to its path, so
 * `/./api/v1/runs` and `http://host/api/v1/runs` name `/api/v1/runs` too.
 */
function namesPlatformApiRoute(url: string | undefined): boolean {
  if (url === undefined) return false;
  if (url.startsWith('/api/v1/')) return true;
  try {
    return new URL(url, 'http://localhost').pathname.startsWith('/api/v1/');
  } catch {
    return false;
  }
}

/**
 * A scenario source's digest, computed at once with Node's own hash: the
 * value `scenarioSourceDigest` answers in the page
 * (src/engine/schema/scenario-source.ts), which waits on the Web Crypto
 * API. The server reads it between a check and the write the check allows,
 * and before a run starts, where nothing may wait.
 */
function scenarioSourceDigestNow(source: unknown): string {
  return `sha256:${createHash('sha256').update(canonicalScenarioJson(source)).digest('hex')}`;
}

/** A JSON object, not an array. */
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * The scenario files in `dirs` by their ids, as each file reads: the
 * source a person copies and edits. Knowledge files and files that do not
 * parse or carry no id are left out; a later folder's file wins, as the
 * catalog's does.
 */
function readScenarioFileSources(dirs: readonly string[]): Map<string, Record<string, unknown>> {
  const sources = new Map<string, Record<string, unknown>>();
  for (const dir of dirs) {
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      if ((SCENARIO_KNOWLEDGE_FILES as readonly string[]).includes(entry.name)) continue;
      try {
        const parsed: unknown = JSON.parse(readFileSync(resolve(dir, entry.name), 'utf-8'));
        if (isJsonObject(parsed) && typeof parsed.id === 'string' && parsed.id.length > 0) sources.set(parsed.id, parsed);
      } catch {
        // A file that does not read or parse is not a source.
      }
    }
  }
  return sources;
}

/** A prepared package less its hooks, as JSON reads it: the source of a scenario no file was kept for. */
function packageLessHooks(scenario: ScenarioPackage): Record<string, unknown> {
  const { hooks: _hooks, ...rest } = scenario as unknown as Record<string, unknown>;
  return JSON.parse(JSON.stringify(rest)) as Record<string, unknown>;
}

/**
 * The scenario a compile is given for a file that names its knowledge by
 * `knowledgeRef`: the file with the knowledge bundle the reference names in
 * its place, since the compiler reads `knowledge` alone. Any other file is
 * given as it is.
 */
function withReferencedKnowledge(scenario: Record<string, unknown>): Record<string, unknown> {
  const ref = scenario.knowledgeRef;
  if (typeof ref !== 'string' || !Object.hasOwn(SCENARIO_KNOWLEDGE_BUNDLES, ref)) return scenario;
  const { knowledgeRef: _ref, ...rest } = scenario;
  return { ...rest, knowledge: structuredClone(SCENARIO_KNOWLEDGE_BUNDLES[ref]) };
}

/** The answer to a save or a Studio preparation from a request with no visitor cookie. */
const NO_VISITOR_ERROR = 'no_visitor';

/** Most problems a refusal of a scenario lists; its count is of all of them. */
const SCENARIO_PROBLEMS_LISTED = 100;

/** Problems a refusal of a scenario names in its error, for a reader that shows the error alone. */
const SCENARIO_PROBLEMS_NAMED = 3;

/**
 * Answers 422 when `scenario` breaks the scenario source schema
 * (src/engine/schema/scenario-source.ts), the check Studio's creator runs in
 * the page: the error, which names the first problems, the count of all of
 * them and the first hundred, each with its path in the file and its rule
 * in words. True when it answered, so the caller keeps nothing.
 */
function refuseScenarioSource(res: ServerResponse, scenario: unknown, route: string): boolean {
  const check = checkScenarioSource(scenario);
  if (check.ok) return false;
  const count = check.problems.length;
  const problems = check.problems.slice(0, SCENARIO_PROBLEMS_LISTED).map(({ path, message }) => ({ path, message }));
  const named = problems.slice(0, SCENARIO_PROBLEMS_NAMED).map(({ path, message }) => `${path || 'the scenario'}: ${message}`).join('; ');
  const more = count > SCENARIO_PROBLEMS_NAMED ? `; and ${count - SCENARIO_PROBLEMS_NAMED} more` : '';
  console.warn(`[scenarios] ${route} refused: the scenario breaks the scenario schema (${count} ${count === 1 ? 'problem' : 'problems'})`);
  res.writeHead(422, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({
    error: `The scenario breaks Paracosm's scenario schema: ${count} ${count === 1 ? 'problem' : 'problems'}. ${named}${more}.`,
    problemCount: count,
    problems,
  }));
  return true;
}

/**
 * The words a failed request is answered with: an error's own message,
 * never its stack; a thrown value that is not an Error gets a fixed line.
 */
function publicErrorWords(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be handled.';
}

function writeJsonError(res: ServerResponse, error: unknown, fallbackStatus = 400): void {
  const status = error instanceof RequestBodyTooLargeError
    ? error.statusCode
    : fallbackStatus;
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: publicErrorWords(error) }));
}

/**
 * Writes one frame of a stream. Returns nothing while the response has room,
 * so frames written in one turn still go out together; otherwise a promise
 * that resolves once this frame has gone to the socket, the response drains,
 * or it closes.
 *
 * The frame's own write callback is what makes a full response go on, not
 * 'drain' alone: from Node 24.22.0 and 26.9.0, until nodejs/node#66782, a
 * chunked response counts its backpressure in bytes while the socket counts a
 * string in UTF-16 code units, so after frames with characters outside ASCII
 * the response can hold nothing and still never emit 'drain'
 * (https://github.com/nodejs/node/issues/66781).
 */
function writeFrame(res: ServerResponse, frame: string): Promise<void> | undefined {
  let flushed = false;
  let wake: (() => void) | null = null;
  const room = res.write(frame, () => {
    flushed = true;
    wake?.();
  });
  if (room || flushed) return undefined;
  return new Promise(resolveWritten => {
    const done = () => {
      wake = null;
      res.off('drain', done);
      res.off('close', done);
      resolveWritten();
    };
    wake = done;
    res.on('drain', done);
    res.on('close', done);
  });
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolveBody, reject) => {
    let body = '';
    let receivedBytes = 0;
    let settled = false;
    let tooLarge = false;
    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      reject(error);
    };
    req.on('data', chunk => {
      if (tooLarge) return;
      receivedBytes += Buffer.isBuffer(chunk)
        ? chunk.length
        : Buffer.byteLength(String(chunk));
      if (receivedBytes > maxBytes) {
        tooLarge = true;
        body = '';
        fail(new RequestBodyTooLargeError(maxBytes));
        return;
      }
      body += chunk;
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolveBody(body);
    });
    req.on('error', fail);
  });
}

export interface CreateMarsServerOptions {
  env?: NodeJS.ProcessEnv;
  runPairSimulations?: (
    config: NormalizedSimulationConfig,
    broadcast: BroadcastFn,
    signal?: AbortSignal,
    scenario?: ScenarioPackage,
    onArtifact?: (
      artifact: import('../engine/schema/index.js').RunArtifact,
      leader: import('../runtime/orchestrator/index.js').ActorConfig,
    ) => void | Promise<void>,
    /**
     * The server's runs directory, which each leader's output file is
     * written to, and on the hosted demo the empty environment the run's
     * web search reads its keys from.
     */
    runnerOptions?: RunnerOptions,
  ) => Promise<void>;
  /** Runs a fork's branch (a `/setup` body with `forkFrom`); defaults to the pair runner's `runForkSimulation`. */
  runForkSimulation?: typeof runForkSimulation;
  /** Runs a run of three or more actors; defaults to the pair runner's `runBatchSimulations`. */
  runBatchSimulations?: typeof runBatchSimulations;
  /**
   * The model call behind a saved run's title; defaults to AgentOS's
   * `generateText`. `apiKey` is the run's own key for the title's provider,
   * absent on a host-paid run, which then uses the environment's key. A
   * call on the run's own key carries `fallbackProviders: []`.
   */
  generateText?: (args: { provider: string; model: string; prompt: string; apiKey?: string; baseUrl?: string; requestTimeout?: number; fallbackProviders?: [] }) => Promise<{ text: string }>;
  compileScenario?: (scenarioJson: Record<string, unknown>, options: Record<string, unknown>) => Promise<ScenarioPackage>;
  /**
   * The compile behind POST /api/quickstart/compile-from-seed; defaults to
   * the engine's `compileFromSeed`. A test gives a stub that returns a
   * fixture, so no model is called.
   */
  compileFromSeed?: QuickstartDeps['compileFn'];
  /** Supplies deterministic search providers to the browser fixture. */
  quickstartGroundingOptions?: QuickstartDeps['groundingOptions'];
  scenarioDir?: string;
  /** Max simulations per IP per day. 0 = unlimited. Overrides the RATE_LIMIT env var; with neither set the limit is 1. */
  maxSimsPerDay?: number;
  /**
   * Grace period (ms) between a run's last viewer (an /events stream)
   * leaving and the server cancelling that run. Default 600_000ms (10
   * minutes): a hosted demo run takes about 4 to 5 minutes, and a phone
   * drops its stream as soon as the visitor switches apps, so a shorter
   * grace stops runs whose viewer is coming back. See the watchdog
   * comment in createMarsServer for the case that set it.
   */
  disconnectGraceMs?: number;
  /**
   * Override the idle time of a run. A run nobody has read or watched for
   * longer is let go, its file included, and a run written to disk longer
   * ago is not read back at boot. Production default is 30 minutes;
   * tests inject a small value (e.g. 100ms) to exercise the gate
   * without waiting half an hour.
   */
  staleBufferMs?: number;
  /**
   * Override how long the memory store holds a scenario nobody stored, read
   * by its id or ran (MEMORY_SCENARIO_IDLE_MS, 24 hours). Tests give a small
   * value.
   */
  memoryScenarioIdleMs?: number;
  /**
   * The most runs the server has in flight at once, every visitor's
   * together; a visitor above it is told to wait (503). Overrides the
   * PARACOSM_MAX_RUNS env var; with neither set it is 3.
   */
  maxRuns?: number;
  /**
   * The most finished runs held for their visitors; the oldest goes first.
   * Overrides PARACOSM_MAX_HELD_RUNS; default 10.
   */
  maxHeldRuns?: number;
  /**
   * The most the finished runs' event buffers may hold together, in UTF-16
   * code units of SSE text; the oldest run goes first. Overrides
   * PARACOSM_MAX_HELD_RUN_BYTES; default 67_108_864 (64 MiB).
   */
  maxHeldRunBytes?: number;
  /**
   * Builds or reuses a character's chat agent for /chat. Defaults to the
   * agent pool in runtime/agents/chat-agents.ts; a test passes one that
   * calls no model.
   */
  chatAgent?: typeof import('../runtime/agents/chat-agents.js').getOrCreateChatAgent;
  /**
   * The file the example run's record is read from, the run `POST /chat`
   * answers for `run: "example"` and `GET /chat-example-run.json` serves.
   * Defaults to `chat-example-run.json` in the dashboard's build; a test
   * points it at the record in the repository
   * (src/dashboard/src/landing/chat-example-run.json) or at no file.
   */
  chatExampleRunPath?: string;
  generateActorObject?: QuickstartDeps['generateActorObject'];
  /**
   * Override the session store instance. Intended for tests; the
   * default production path opens a SQLite store at
   * `${APP_DIR}/data/sessions.db`.
   */
  sessionStore?: SessionStore;
  runHistoryStore?: RunHistoryStore;
  /** Maximum accepted HTTP request body size. Defaults to 5 MiB. */
  maxRequestBodyBytes?: number;
  /**
   * Supplies the digital-twin world in place of compiling
   * scenarios/t2d-glp1-protocol.json, so a test can run the route with a stub
   * engine. Absent: the compile, which calls a model on its first use.
   */
  getDigitalTwinWorld?: () => Promise<WorldModel | null>;
  /**
   * The hosted demo's Google Analytics and Clarity ids. Absent: the ids the
   * dashboard's build wrote into its site-analytics.json
   * (src/server/site-analytics.ts). A test gives made-up ones.
   */
  siteAnalyticsIds?: SiteAnalyticsIds;
  /**
   * Where the hosted demo's `POST /api/event` forwards page views. Absent:
   * the shared Plausible instance (PLAUSIBLE_EVENT_URL) from the site itself,
   * and nowhere from any other hosted demo. A test of the forward gives a
   * local sink.
   */
  countEventUrl?: string;
  /**
   * Stands in for Discord, the clock and the timers of the staff channel's
   * checks (services/staff-posts.ts), and looks at each check. Absent: the
   * global fetch, Date.now, a first check after a minute and one every
   * five minutes.
   */
  staffPosts?: StaffPostsSeams;
}

/**
 * Optional hooks the /setup handler can pass to startWithConfig so that
 * per-artifact post-flight work (Library-tab record persistence, future
 * webhook notifications, etc.) can run with /setup-handler scope (which
 * is where hasUserKeys, the runRecord base, and the run's scenario
 * already live).
 */
export interface StartConfigHooks {
  /** The accepted pair's shared turn-zero frame. */
  startingColony?: StartingColony;
  payer?: import('./live-runs.js').RunPayer;
  /** Count of admitted leaders whose source orders needed filling. */
  filledOrderCount?: number;
  /**
   * The scenario the config was normalized for: the one the /setup body
   * named, a fork's parent's, or the visitor's pick. Absent: the server's
   * default, Mars Genesis.
   */
  scenario?: ScenarioPackage;
  /**
   * The natural-language brief the scenario was compiled from, when it came
   * out of compile-from-seed. It rides on the run's `active_scenario` event
   * into the saved session, whose replay banner shows it.
   */
  seedText?: string | null;
  /**
   * The visitor whose run this is (the `paracosm_visitor` cookie of the
   * request that started it); it replaces that visitor's current run.
   * Absent: the anonymous visitor, whose run every caller without the
   * cookie reads (the CLI's own run is one).
   */
  visitorId?: string;
  /**
   * The client address of a run on the caller's own key; such runs from
   * one address hold at most all but one of the run slots.
   */
  ownKeyAddress?: string | null;
  /**
   * The environment the run's web search reads a search key from when the
   * run's config names none. Omitted, `process.env`; the hosted demo passes
   * `{}`, so its runs search on the request's own search keys alone.
   */
  searchEnv?: NodeJS.ProcessEnv;
  /** The run's key, which its `active_scenario` event carries; minted when absent. */
  runKey?: string;
  /** The run's token, which the answer to its launch hands the tab that started it. */
  runToken?: string;
  /** What the launch says of the run its tab started before, which this run replaces where the token is that run's. */
  claim?: RunClaim | null;
  /**
   * Fired once per completed leader artifact. Failures inside the hook
   * are caught and logged by the runner; they do not abort the run.
   */
  onArtifact?: (
    artifact: import('../engine/schema/index.js').RunArtifact,
    leader: import('../runtime/orchestrator/index.js').ActorConfig,
  ) => void | Promise<void>;
  /**
   * Fired when the run's verdict comes: the winner it names, a pair's (`''`
   * for a tie) or the first of a ranking, and what its call cost, each where
   * the verdict says so. A failure inside it is caught and logged.
   */
  onVerdict?: (verdict: { winner?: string; costUSD?: number }) => void | Promise<void>;
}

export interface MarsServer extends Server {
  /**
   * Opens a run for `hooks.visitorId` (the anonymous visitor when absent),
   * replacing that visitor's current run and the one `hooks.claim` names, and
   * resolves when the run ends.
   * Throws {@link RunCapacityError} synchronously, before any run opens,
   * when the server already has its most runs in flight; an `await` of the
   * call sees it as a rejection.
   */
  startWithConfig: (config: NormalizedSimulationConfig, hooks?: StartConfigHooks) => Promise<void>;
}

/**
 * Resolve the production run-history store. SQLite by default at
 * `${APP_DIR}/data/runs.db`; env override `PARACOSM_RUN_HISTORY_DB_PATH`.
 * Set `PARACOSM_DISABLE_RUN_HISTORY=1` to fall back to the noop store
 * (useful for ephemeral test environments and CLI smoke tests).
 */
function resolveRunHistoryStore(env: NodeJS.ProcessEnv): RunHistoryStore {
  if (env.PARACOSM_DISABLE_RUN_HISTORY === '1') {
    return createNoopRunHistoryStore();
  }
  const dbPath = env.PARACOSM_RUN_HISTORY_DB_PATH
    ?? resolve(env.APP_DIR || '.', 'data', 'runs.db');
  return createSqliteRunHistoryStore({ dbPath });
}

export function buildResultsPayloadFromEventBuffer(eventBuffer: readonly string[]) {
  const simEvents = eventBuffer
    .filter(msg => msg.startsWith('event: sim\n') || msg.startsWith('event: result\n') || msg.startsWith('event: verdict\n') || msg.startsWith('event: complete\n'))
    .map(msg => {
      const lines = publicResultFrame(msg).split('\n');
      const eventType = lines[0]?.replace('event: ', '') || '';
      try { return { event: eventType, data: JSON.parse(lines[1]?.replace('data: ', '') || '{}') }; }
      catch { return { event: eventType, data: {} }; }
    });
  const results = simEvents.filter(e => e.event === 'result').map(e => e.data);
  const verdict = simEvents.find(e => e.event === 'verdict')?.data || null;
  const isComplete = simEvents.some(e => e.event === 'complete');
  const turns = simEvents.filter(e => e.event === 'sim' && e.data?.type === 'turn_start').length / 2;

  // Reconstruct per-leader timelines from the sim event stream.
  // Group every sim event by leader name, then bucket interesting
  // payload types into typed lists so consumers can pull turn-by-turn
  // crisis info, dept reports, decisions, forges, citations, reactions.
  const byLeader = new Map<string, {
    events: Array<{ turn?: number; time?: number; eventIndex?: number; title?: string; category?: string; description?: string; emergent?: boolean }>;
    decisions: Array<{ turn?: number; time?: number; eventIndex?: number; decision?: string; rationale?: string; selectedPolicies?: unknown[]; outcome?: string }>;
    forges: Array<Record<string, unknown>>;
    citations: Array<{ text?: string; url?: string; doi?: string; department?: string; turn?: number }>;
    deptReports: Array<{ turn?: number; time?: number; eventIndex?: number; department?: string; summary?: string; risks?: unknown[]; recommendedActions?: unknown[]; citations?: number; toolCount?: number }>;
    agentReactions: Array<{ turn?: number; time?: number; reactions?: unknown[]; totalReactions?: number }>;
    promotions: Array<Record<string, unknown>>;
    systemsSnapshots: Array<Record<string, unknown>>;
  }>();
  const ensureLeader = (name: string) => {
    if (!byLeader.has(name)) byLeader.set(name, { events: [], decisions: [], forges: [], citations: [], deptReports: [], agentReactions: [], promotions: [], systemsSnapshots: [] });
    return byLeader.get(name)!;
  };
  // Track decision pending state so we can attach it to outcomes per event.
  const pendingDecision = new Map<string, { decision?: string; rationale?: string; selectedPolicies?: unknown[] }>();
  for (const e of simEvents) {
    if (e.event !== 'sim') continue;
    const inner = e.data as Record<string, unknown>;
    const type = String(inner.type || '');
    const leader = String(inner.leader || '');
    if (!leader) continue;
    const slot = ensureLeader(leader);
    const data = (inner.data as Record<string, unknown>) ?? {};
    const turn = data.turn as number | undefined;
    const time = data.time as number | undefined;
    const eventIndex = data.eventIndex as number | undefined;
    const pendKey = `${leader}-${turn}-${eventIndex ?? 0}`;
    if (type === 'event_start') {
      slot.events.push({ turn, time, eventIndex, title: data.title as string, category: data.category as string, description: data.description as string, emergent: data.emergent as boolean });
    } else if (type === 'turn_start' && data.title && data.title !== 'Director generating...') {
      slot.events.push({ turn, time, title: data.title as string, category: data.category as string, description: data.crisis as string, emergent: data.emergent as boolean });
    } else if (type === 'decision_made') {
      pendingDecision.set(pendKey, {
        decision: data.decision as string,
        rationale: data.rationale as string,
        selectedPolicies: data.selectedPolicies as unknown[],
      });
    } else if (type === 'outcome') {
      const p = pendingDecision.get(pendKey);
      slot.decisions.push({ turn, time, eventIndex, ...p, outcome: data.outcome as string });
      pendingDecision.delete(pendKey);
    } else if (type === 'specialist_done') {
      const dept = data.department as string;
      const cites = (data.citationList as Array<{ text?: string; url?: string; doi?: string }>) || [];
      slot.deptReports.push({
        turn, time, eventIndex, department: dept,
        summary: data.summary as string,
        risks: data.risks as unknown[],
        recommendedActions: data.recommendedActions as unknown[],
        citations: cites.length,
        toolCount: Array.isArray(data.forgedTools) ? (data.forgedTools as unknown[]).length : 0,
      });
      for (const c of cites) {
        slot.citations.push({ ...c, department: dept, turn });
      }
    } else if (type === 'forge_attempt') {
      // The summary keeps a forge's outcome; its trace (the code, the tests and the judge's words) stays on the stream.
      const { trace, traceBytes, ...forge } = data;
      void trace;
      void traceBytes;
      slot.forges.push({ turn, time, eventIndex, ...forge });
    } else if (type === 'agent_reactions') {
      slot.agentReactions.push({ turn, time, reactions: data.reactions as unknown[], totalReactions: data.totalReactions as number });
    } else if (type === 'promotion') {
      slot.promotions.push({ ...data });
    } else if (type === 'systems_snapshot') {
      slot.systemsSnapshots.push({ turn, time, ...data });
    }
  }
  const actors = [...byLeader.entries()].map(([name, slot]) => ({ name, ...slot }));

  return {
    results,
    verdict,
    isComplete,
    turnsCompleted: Math.floor(turns),
    totalEvents: simEvents.length,
    actors,
  };
}

export function createMarsServer(options: CreateMarsServerOptions = {}): MarsServer {
  const env = options.env ?? process.env;
  const serverMode = resolveServerMode(env);
  const siteBatchSetting = env.PARACOSM_BATCH_CONCURRENCY?.trim() ?? '';
  const siteBatch = Number(siteBatchSetting);
  const hostedBatchConcurrency = serverMode === 'hosted_demo' &&
    /^\d+$/.test(siteBatchSetting) && Number.isSafeInteger(siteBatch) && siteBatch > 0
    ? siteBatch
    : undefined;
  const defaultBatchConcurrency = resolveEconomicsProfile({
    provider: DEMO_PROVIDER,
    baseModels: resolveSimulationModels(DEMO_PROVIDER),
    batchConcurrency: hostedBatchConcurrency,
  }).batch.maxConcurrency;
  const allowedOrigins = serverMode === 'hosted_demo' ? readAllowedOrigins(env) : new Set<string>();
  const allowedHosts = serverMode === 'local_demo' ? readAllowedHosts(env) : new Set<string>();
  // The one directory run output, imported artifacts, run reads, the
  // retention sweep and the output wipe all use.
  const runsDir = resolveRunsDir(env);
  // Visitor analytics run on the hosted demo at paracosm.agentos.sh only; a
  // copy run from the package or a clone sends its pages without them. Each
  // runs only under the visitor's yes to its purpose (src/server/site-analytics.ts).
  const siteAnalytics = serverMode === 'hosted_demo';
  // The site itself is the hosted demo that lists the site's own address (deploy.yml sets PARACOSM_ALLOWED_ORIGINS).
  // Any other one, a test's or a copy's, counts nobody.
  const countEventUrl = options.countEventUrl ?? (allowedOrigins.has(`https://${PLAUSIBLE_DOMAIN}`) ? PLAUSIBLE_EVENT_URL : null);
  /** When the last failed forward of a page view was logged; one line a minute at most. */
  let countForwardWarnedAt = 0;
  /** The page views forwarded per address this minute, and the forwards open now. */
  const countEventLimit = new CountEventLimit();
  const promptReadLimit = new CountEventLimit(60, 60_000);
  let countForwardsOpen = 0;
  const pickCookieSecure = serverMode === 'hosted_demo';
  /** The visitor whose compile installed each compiled scenario's brief. */
  const compiledBriefOwners = new Map<string, string>();
  // A read-before-load compile stays in this process and is visible only to
  // its owner. It uses the same bounded catalog as the legacy compile.
  const privateCompiledIds = new Set<string>();
  const canReadCompiled = (id: string, req: IncomingMessage): boolean =>
    !privateCompiledIds.has(id) || compiledBriefOwners.get(id) === readVisitorId(req);
  // A Studio preparation (POST /compile with `"studio": true`) opens for any
  // visitor who names its id and is listed to its maker alone: the maker
  // prepares it again under the same id, and no one else takes the id.
  /** The visitor whose Studio preparation made each Studio-prepared scenario. */
  const studioMakers = new Map<string, string>();
  /**
   * The source each scenario prepared through POST /compile was sent, its digest, and the
   * preparation's revision: a token of its own, so a page that recorded one preparation of an
   * id tells it from a later one under the same id (another tab's, with another brief).
   */
  const preparedSources = new Map<string, { source: Record<string, unknown>; digest: string; preparedAt: number; grounded?: boolean; revision: string }>();
  /** The Studio preparations compiling now, by id, and the visitor preparing each. */
  const studioPreparing = new Map<string, string>();
  /** The scenario source schema as JSON Schema text, made at its first request. */
  let scenarioSourceSchemaText: string | null = null;
  /** Whether GET /scenarios lists the compiled entry `id` to this request's visitor. */
  const listedTo = (id: string, req: IncomingMessage): boolean =>
    canReadCompiled(id, req) && (!studioMakers.has(id) || studioMakers.get(id) === readVisitorId(req));
  /** Answers 403 `no_visitor` when the request carries no visitor cookie; true when it answered. */
  const refuseNoVisitor = (req: IncomingMessage, res: ServerResponse, route: string): boolean => {
    if (readVisitorId(req) !== ANONYMOUS_VISITOR) return false;
    console.warn(`[scenarios] ${route} refused: the request carries no visitor cookie`);
    res.writeHead(403, { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
    res.end(JSON.stringify({
      error: NO_VISITOR_ERROR,
      message: 'This browser sends no visitor cookie, so nothing can be saved or prepared for it. Download keeps your work.',
    }));
    return true;
  };
  /**
   * The brief a compiled scenario came from, for this request: on the hosted
   * demo only the visitor whose compile installed it reads it (a caller with
   * no cookie, or a brief loaded from disk at boot, is read by no one); a
   * local server shows it to its operator.
   */
  const briefFor = (id: string, req: IncomingMessage, seedText: string | null | undefined): string | undefined => {
    if (seedText === null || seedText === undefined) return undefined;
    if (serverMode !== 'hosted_demo' && !privateCompiledIds.has(id)) return seedText;
    const visitorId = readVisitorId(req);
    return visitorId !== ANONYMOUS_VISITOR && compiledBriefOwners.get(id) === visitorId ? seedText : undefined;
  };
  /**
   * The key a visitor's saved sessions are stored under: a SHA-256 of their
   * visitor id, so the session store holds no cookie value. The anonymous
   * visitor (every caller that sent no cookie) owns none.
   */
  const sessionOwner = (visitorId: string): string | null => visitorId === ANONYMOUS_VISITOR
    ? null
    : createHash('sha256').update(`paracosm-session-owner:${visitorId}`).digest('hex');
  /**
   * Whether a saved session's brief is kept from this request: on the
   * hosted demo, for a session no admin saved, from every caller but the
   * visitor whose run it was. A session saved with no visitor shows its
   * brief to no caller there.
   */
  const briefHiddenFrom = (session: { meta: { pinned?: boolean }; owner: string | null }, req: IncomingMessage): boolean =>
    serverMode === 'hosted_demo' && !session.meta.pinned
    && (session.owner === null || session.owner !== sessionOwner(readVisitorId(req)));
  /**
   * The visitor a run a request opens belongs to: the request's own
   * visitor, except that on the hosted demo a caller that sent no cookie
   * gets a fresh visitor id (and the Set-Cookie that gives it to them),
   * since the anonymous visitor holds no run there.
   */
  const runVisitorFor = (req: IncomingMessage): { visitorId: string; setCookie: string | null } => {
    const visitorId = readVisitorId(req);
    if (visitorId !== ANONYMOUS_VISITOR || serverMode !== 'hosted_demo') return { visitorId, setCookie: null };
    const fresh = randomUUID();
    return { visitorId: fresh, setCookie: visitorCookie(fresh, pickCookieSecure) };
  };
  /**
   * What a request says of the run its tab started, whose token reaches it
   * whichever visitor cookie the request carries: two tabs opened before the
   * browser held an id leave it with the last one, and the run the first tab
   * started is the other's. A page on another site says nothing here. Its
   * browser would ask first, and the preflight's answer names no such header.
   */
  const runClaimOf = (req: IncomingMessage): RunClaim | null =>
    fromAnotherSite(req, allowedOrigins) ? null : readRunClaim(req);
  /** The run a request's token reaches, while the server holds it. */
  const claimedRun = (req: IncomingMessage): LiveRun | undefined => liveRuns.claimed(runClaimOf(req));
  // Rate limit default: 1 simulation per IP per day for the public-demo
  // path. Even on DEMO_MODELS + DEMO_EXECUTION a run costs ~$0.40 against
  // the host's keys, so 1/day caps worst-case monthly spend at roughly
  // $30 × unique-daily-IPs. Users who want more runs provide their own
  // key, which fully bypasses rate limiting. Override with RATE_LIMIT
  // env var or maxSimsPerDay option when hosting on your own infra. A
  // RATE_LIMIT that is not a whole number keeps the default, with a warning.
  const maxSims = options.maxSimsPerDay ?? readLimitFromEnv(env, 'RATE_LIMIT', 1);
  // The day's ceiling on those runs across every address, since a pool of
  // rotating addresses has no bound from a per-address limit. The hosted
  // demo's 40 is about $25 a day at the $0.62 a pair docs/FAQ.md measures.
  // Any other server has none unless it sets one. 0 turns it off, and with
  // RATE_LIMIT=0 there is no limiter, so it does not apply.
  const maxSimsGlobal = readLimitFromEnv(env, 'RATE_LIMIT_GLOBAL', serverMode === 'hosted_demo' ? 40 : 0);
  // The same ceiling on the compiles and the Quickstart calls the host's keys
  // pay for. A compile costs about $0.10, so the hosted demo's 40 is about $4 a day.
  const maxCompilesGlobal = readLimitFromEnv(env, 'COMPILE_LIMIT_GLOBAL', serverMode === 'hosted_demo' ? 40 : 0);
  const maxQuickstartGlobal = readLimitFromEnv(env, 'QUICKSTART_LIMIT_GLOBAL', serverMode === 'hosted_demo' ? 200 : 0);
  const adminWrite = (env.ADMIN_WRITE || 'false').toLowerCase() === 'true';
  // Per-request token gate for /admin/* routes and the disk write of
  // POST /scenario/store. When ADMIN_WRITE=true, ADMIN_TOKEN must be set
  // to a non-empty secret (paracosm fails the request closed otherwise),
  // and the header is compared with it in constant time. The dashboard's
  // Wipe All path sends the token via the `X-Admin-Token` header (read from localStorage,
  // matches the existing key-overrides pattern). Operators set
  // ADMIN_TOKEN once in /opt/paracosm/.env; the dashboard pastes it
  // once into Settings. Drive-by visitors get 401.
  const adminToken = (env.ADMIN_TOKEN || '').trim();
  /**
   * Whether the request carries the admin credential: ADMIN_WRITE on, an
   * ADMIN_TOKEN set, and an X-Admin-Token header that matches it. Writes
   * no answer; requireAdminToken answers a request that does not.
   */
  const holdsAdminToken = (req: IncomingMessage): boolean => {
    if (!adminWrite || !adminToken) return false;
    const headerToken = String(req.headers['x-admin-token'] ?? '').trim();
    return headerToken.length > 0 && adminTokenMatches(headerToken, adminToken);
  };
  /**
   * Whose runs a run-history request reaches. On the hosted demo a visitor
   * reaches the runs recorded under their own owner key, the key their
   * saved sessions are stored under (sessionOwner), so the run list and
   * the saved-session list agree on who a visitor is; a caller that sent
   * no cookie reaches none, and the admin credential reaches every run. A
   * local server and the platform API reach every run.
   */
  const runScopeFor = (req: IncomingMessage): RunScope | undefined => (
    serverMode !== 'hosted_demo' || holdsAdminToken(req)
      ? undefined
      : { owner: sessionOwner(readVisitorId(req)) }
  );
  const requireAdminToken = (req: IncomingMessage, res: ServerResponse): boolean => {
    if (!adminWrite) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'ADMIN_WRITE not enabled on this server' }));
      return false;
    }
    if (!adminToken) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        error: 'ADMIN_TOKEN must be set in the server env when ADMIN_WRITE=true. ' +
               'Without it /admin/* routes are unreachable on purpose — open admin endpoints with no per-request auth would let any visitor wipe data.',
      }));
      return false;
    }
    if (!holdsAdminToken(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Invalid or missing X-Admin-Token header' }));
      return false;
    }
    return true;
  };
  const parsedMaxRequestBodyBytes = Number.parseInt(env.MAX_REQUEST_BODY_BYTES || '', 10);
  const defaultMaxRequestBodyBytes = Number.isFinite(parsedMaxRequestBodyBytes)
    ? parsedMaxRequestBodyBytes
    : 5 * 1024 * 1024;
  const maxRequestBodyBytes = options.maxRequestBodyBytes ?? defaultMaxRequestBodyBytes;
  const scenarioDir = options.scenarioDir ?? resolve(__dirname, '..', '..', 'scenarios');
  // A hosted install keeps administrator saves in its writable state tree.
  const scenarioStoreDir = env.PARACOSM_SCENARIO_STORE_DIR
    ? resolve(env.PARACOSM_SCENARIO_STORE_DIR)
    : scenarioDir;
  // Rate-limit state survives pm2 restarts via a JSON file alongside
  // the repo. Without this, a restart gives every blocked IP a full
  // fresh quota. APP_DIR is the install location on the Linode
  // (/opt/paracosm); dev runs default to `.` so the cache file lands
  // next to the project root.
  const rateLimitStatePath = resolve(env.APP_DIR || '.', '.rate-limit.json');
  // Per-IP /chat cap (hourly). Each chat fires a 1k-2k token LLM call
  // against the host key — 30 messages/hr is enough for a real user
  // exploring colonist conversations, well under host-budget noise.
  // Override with CHAT_RATE_LIMIT env var if a local fork wants more.
  const chatPerHour = readLimitFromEnv(env, 'CHAT_RATE_LIMIT', 30);
  // Global /chat cap (hourly, across all IPs). Defends against IP
  // rotation: even if an attacker burns a fresh per-IP quota every
  // request via a proxy pool, they can't exceed the aggregate budget
  // for the host's chat traffic. 500/hr ≈ $1-2 worst-case host spend
  // per hour. Override via CHAT_RATE_LIMIT_GLOBAL.
  const chatGlobalPerHour = readLimitFromEnv(env, 'CHAT_RATE_LIMIT_GLOBAL', 500);
  const rateLimiter = maxSims > 0
    ? new IpRateLimiter(maxSims, 5, chatPerHour, rateLimitStatePath, chatGlobalPerHour, undefined, maxSimsGlobal, maxCompilesGlobal, maxQuickstartGlobal)
    : null;
  // The header the proxy in front of the server sets to the client's
  // address (PARACOSM_CLIENT_IP_HEADER). Unset: the connection's address.
  const clientIpHeader = readClientIpHeader(env);

  /**
   * The 429 of a run past a day's limit, as every route that starts a run on
   * the host's keys answers it. `scope` says which limit it met: the
   * caller's address or the ceiling across every address. `ownKey` is how
   * this route's caller brings a key, which neither limit holds.
   */
  const runLimitRefusal = (
    { scope, limit, resetAt }: Pick<RateLimitDecision, 'scope' | 'limit' | 'resetAt'>,
    ownKey: { address: string; demo: string },
  ): { headers: Record<string, string>; body: Record<string, unknown> } => ({
    headers: {
      'Retry-After': scope === 'demo' ? String(Math.max(1, Math.ceil((resetAt - Date.now()) / 1000))) : '86400',
      'X-RateLimit-Limit': String(limit),
      'X-RateLimit-Remaining': '0',
    },
    body: {
      error: scope === 'demo'
        ? `The demo's free runs for today are used up. They return at 00:00 UTC. ${ownKey.demo}`
        : `Rate limit exceeded. Maximum ${limit} simulations per day.${ownKey.address}`,
      ...(scope ? { scope } : {}),
      limit,
      remaining: 0,
      // When the day's count resets, as GET /rate-limit says it: the page
      // keeps the refusal until a count for a later day has a run.
      resetAt,
    },
  });
  const OWN_KEY_IN_SETTINGS = 'To start a run now, add your own API key in Settings.';

  /** The most web searches one /compile runs on the hosted demo. */
  const HOSTED_COMPILE_MAX_SEARCHES = 5;

  /**
   * Hosted Quickstart limits. Compiles, grounding and link reads use host
   * resources regardless of who pays for the model. Leader generation on
   * the caller's key skips its request limit. Runs use their own allowance.
   */
  const quickstartHostLimits = (req: IncomingMessage): QuickstartDeps['hostLimits'] => {
    const limiter = rateLimiter;
    if (serverMode !== 'hosted_demo' || !limiter) return undefined;
    const ip = IpRateLimiter.getIp(req, clientIpHeader);
    const fromPage = sentByOwnPage(req, allowedOrigins);
    const refusal = (decision: Pick<RateLimitDecision, 'scope' | 'limit' | 'resetAt'>, what: string, retryAfter: string): QuickstartRefusal => ({
      status: 429,
      headers: {
        'Retry-After': retryAfter,
        'X-RateLimit-Limit': String(decision.limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.floor(decision.resetAt / 1000)),
      },
      body: {
        error: decision.scope === 'demo'
          ? `The demo's free ${what} for today are used up. They return at 00:00 UTC.`
          : `Rate limit exceeded. Maximum ${decision.limit} ${what} per day.`,
        ...(decision.scope ? { scope: decision.scope } : {}),
        limit: decision.limit,
        remaining: 0,
        resetAt: decision.resetAt,
      },
    });
    return {
      admitCompile: hostPaid => {
        const decision = limiter.consumeCompile(ip, fromPage, hostPaid);
        if (decision.allowed) return null;
        console.log(`  [rate-limit] Quickstart compile blocked (${decision.limit}/${decision.limit} used)`);
        return refusal(decision, hostPaid || decision.scope !== 'demo' ? 'compiles' : 'web reading requests', String(Math.max(1, Math.ceil((decision.resetAt - Date.now()) / 1000))));
      },
      admitCall: () => {
        const decision = limiter.consumeQuickstart(ip, fromPage);
        if (decision.allowed) return null;
        console.log(`  [rate-limit] Quickstart call blocked (${decision.limit}/${decision.limit} used)`);
        return refusal(decision, 'Quickstart grounding, actor and URL requests', String(Math.max(1, Math.ceil((decision.resetAt - Date.now()) / 1000))));
      },
      run: {
        admit: () => {
          const decision = limiter.check(ip, fromPage);
          if (!decision.allowed) {
            console.log(`  [rate-limit] Digital Twin run blocked (${decision.limit}/${decision.limit} used, ${decision.scope})`);
            const { headers, body } = runLimitRefusal(decision, { address: '', demo: OWN_KEY_IN_SETTINGS });
            return { status: 429, headers: { ...headers, 'X-RateLimit-Reset': String(Math.floor(decision.resetAt / 1000)) }, body };
          }
          limiter.record(ip, fromPage);
          return null;
        },
        refund: () => limiter.unrecord(ip, fromPage),
      },
      maxTurns: DEMO_EXECUTION.maxTurns,
      maxActors: DEMO_EXECUTION.maxActors,
      maxPopulation: DEMO_EXECUTION.maxPopulation,
    };
  };

  // Concurrent-/chat limiter: hard cap on in-flight LLM calls. Stops
  // a burst of N parallel POSTs from spawning N parallel LLM calls
  // before any per-IP / global counter has had a chance to throw.
  // Excess requests get a 429 (clients can retry); we don't queue
  // because long queues hide the back-pressure from clients.
  const chatConcurrencyCap = readLimitFromEnv(env, 'CHAT_CONCURRENCY', 4);
  let chatInflight = 0;

  // What /results and /chat read from a run's buffer, kept per run until
  // the buffer changes, so a reader polling a finished run does not parse
  // every frame again on each request. A buffer only grows, or is trimmed
  // as a frame is added, so its length, size and last frame say whether it
  // changed.
  interface BufferRead<T> { length: number; bytes: number; last: string | undefined; value: T }
  const resultsByRun = new WeakMap<LiveRun, BufferRead<ReturnType<typeof buildResultsPayloadFromEventBuffer>>>();
  const simEventsByRun = new WeakMap<LiveRun, BufferRead<any[]>>();
  const readBuffer = <T>(cache: WeakMap<LiveRun, BufferRead<T>>, run: LiveRun, build: (buffer: readonly string[]) => T): T => {
    const last = run.buffer[run.buffer.length - 1];
    const held = cache.get(run);
    if (held && held.length === run.buffer.length && held.bytes === run.bytes && held.last === last) return held.value;
    const value = build(run.buffer);
    cache.set(run, { length: run.buffer.length, bytes: run.bytes, last, value });
    return value;
  };
  const resultsOf = (run: LiveRun) => readBuffer(resultsByRun, run, buildResultsPayloadFromEventBuffer);
  const simEventsOf = (run: LiveRun) => readBuffer(simEventsByRun, run, buffer => buffer
    .filter(msg => msg.startsWith('event: sim\n'))
    .map(msg => { try { return JSON.parse(msg.split('data: ')[1]); } catch { return null; } })
    .filter(Boolean));

  // The example run Chat talks with when a visitor has no run on screen:
  // the record the dashboard's build wrote beside itself. It is read once
  // it is there and kept; a copy whose build holds none answers 404.
  // A source checkout that has not built the dashboard (the Vite dev
  // server beside this one) reads the record the build would copy.
  const builtExampleRunPath = resolve(__dirname, '../dashboard/dist/chat-example-run.json');
  const sourceExampleRunPath = resolve(__dirname, '../dashboard/src/landing/chat-example-run.json');
  const chatExampleRunFile = (): string => options.chatExampleRunPath
    ?? (regularFileStat(builtExampleRunPath) || !regularFileStat(sourceExampleRunPath) ? builtExampleRunPath : sourceExampleRunPath);
  let heldExampleChatRun: ChatRunSource | null = null;
  const exampleChatRun = (): ChatRunSource | null => (heldExampleChatRun ??= readChatExampleRun(chatExampleRunFile()));

  // Saved runs a chat has read, cut to the events a person is built from.
  // A saved run does not change, so the cut is kept by its id; the four
  // read last are held, since one run's cut is a few hundred kilobytes.
  // The session store says whether a saved run exists: a cut is used only
  // while the store still holds its session, so a run a wipe or an
  // eviction let go answers no more. A store that cannot be read rejects,
  // and the route answers that as a failure to try again, never as a run
  // that is gone.
  const SAVED_CHAT_RUNS_HELD = 4;
  const savedChatRuns = new Map<string, ChatRunSource>();
  const savedChatRun = async (sessionId: string): Promise<ChatRunSource | null> => {
    if (!sessionStore) return null;
    const held = savedChatRuns.get(sessionId);
    if (held) {
      savedChatRuns.delete(sessionId);
      if (!(await sessionStore.existingIds([sessionId])).has(sessionId)) return null;
      savedChatRuns.set(sessionId, held);
      return held;
    }
    const session = await sessionStore.getSession(sessionId);
    if (!session) return null;
    const read = chatRunOfFrames(sessionId, session.events.map(event => event.sse));
    if (!read) return null;
    savedChatRuns.set(sessionId, read);
    for (const oldest of savedChatRuns.keys()) {
      if (savedChatRuns.size <= SAVED_CHAT_RUNS_HELD) break;
      savedChatRuns.delete(oldest);
    }
    return read;
  };

  // New runs one client address may import a day (UTC):
  // PARACOSM_IMPORTS_PER_DAY, 500 by default. A run id the store already
  // holds is not counted.
  const maxImportsPerDay = readLimitFromEnv(env, 'PARACOSM_IMPORTS_PER_DAY', 500);
  const importsByAddress = new Map<string, { count: number; resetAt: number }>();
  const sweepImports = (): void => {
    const now = Date.now();
    for (const [address, entry] of importsByAddress) {
      if (now >= entry.resetAt) importsByAddress.delete(address);
    }
  };
  const importCleanupTimer = setInterval(sweepImports, 60 * 60 * 1000);
  importCleanupTimer.unref?.();
  const admitImport = (address: string): boolean => {
    const now = Date.now();
    let entry = importsByAddress.get(address);
    if (!entry || now >= entry.resetAt) {
      if (importsByAddress.size >= 10_000) {
        sweepImports();
      }
      const resetAt = new Date(now);
      resetAt.setUTCHours(24, 0, 0, 0);
      entry = { count: 0, resetAt: resetAt.getTime() };
      importsByAddress.set(address, entry);
    }
    if (entry.count >= maxImportsPerDay) return false;
    entry.count += 1;
    return true;
  };

  // Open event streams (/events and session replays): at most
  // PARACOSM_MAX_STREAMS_PER_ADDRESS from one client address (32) and
  // PARACOSM_MAX_STREAMS in all (2000). A stream over either answers 429;
  // a stream's slot is given back when its response closes.
  const maxStreamsPerAddress = readLimitFromEnv(env, 'PARACOSM_MAX_STREAMS_PER_ADDRESS', 32);
  const maxStreams = readLimitFromEnv(env, 'PARACOSM_MAX_STREAMS', 2000);
  const openStreamsByAddress = new Map<string, number>();
  let openStreams = 0;
  const admitStream = (req: IncomingMessage, res: ServerResponse, headers: Record<string, string>): boolean => {
    // A reader that left before its stream starts (a replay waits for its
    // session to load) has nothing to hold, and its response's 'close'
    // has already fired, so a slot taken now would never be given back.
    if (res.destroyed || res.closed || req.destroyed) return false;
    const address = IpRateLimiter.getIp(req, clientIpHeader);
    const held = openStreamsByAddress.get(address) ?? 0;
    if (held >= maxStreamsPerAddress || openStreams >= maxStreams) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '10', ...headers });
      res.end(JSON.stringify({
        error: 'Too many open streams. Close another tab or try again shortly.',
        limit: held >= maxStreamsPerAddress ? maxStreamsPerAddress : maxStreams,
      }));
      return false;
    }
    openStreamsByAddress.set(address, held + 1);
    openStreams += 1;
    res.once('close', () => {
      const left = (openStreamsByAddress.get(address) ?? 1) - 1;
      if (left > 0) openStreamsByAddress.set(address, left);
      else openStreamsByAddress.delete(address);
      openStreams -= 1;
    });
    return true;
  };

  // Output retention: sweep run output (v3-*.json, imported copies
  // included) older than OUTPUT_RETENTION_DAYS from the runs directory
  // on boot. Other files there are left alone: PARACOSM_OUTPUT_DIR can
  // name a directory that holds more than run output.
  // The directory otherwise grows unbounded (~300KB per run × N daily runs = GB over months).
  // Default 30 days. Set to 0 to disable the sweep. Non-fatal on any
  // filesystem error — missing dir is fine, permission denied is
  // logged once and skipped.
  (() => {
    const retentionDays = parseInt(env.OUTPUT_RETENTION_DAYS || '30', 10);
    if (retentionDays <= 0) return;
    const outputDir = runsDir;
    if (!existsSync(outputDir)) return;
    const cutoffMs = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
    let removed = 0;
    try {
      for (const name of readdirSync(outputDir)) {
        if (!isRunOutputFileName(name)) continue;
        const full = resolve(outputDir, name);
        try {
          const stat = statSync(full);
          if (stat.mtimeMs < cutoffMs) {
            unlinkSync(full);
            removed++;
          }
        } catch { /* skip unreadable entry */ }
      }
      if (removed > 0) {
        console.log(`  [retention] Pruned ${removed} sim output files older than ${retentionDays} days from ${outputDir}`);
      }
    } catch (err) {
      console.log(`  [retention] Sweep failed: ${err}`);
    }
  })();
  // There is no server-wide scenario. Each request runs in or reads the
  // scenario it names, else the visitor's pick (the paracosm_scenario
  // cookie), else Mars Genesis; see resolveRequestScenario. Nor is there a
  // server-wide run: each visitor's run is their own (liveRuns).
  //
  // The runs are read back from disk first, before the scenario catalog
  // loads, so the idle time of a run read back counts from the boot itself.

  // Runs nobody has read or watched for STALE_BUFFER_MS are let go, and a
  // run written to disk longer ago than that is not read back at boot: a
  // run that has not moved in 30 minutes is terminal in practice (complete
  // and walked away, aborted and walked away, or crashed mid-run).
  // Replaying one of those to its visitor surfaces an "Interrupted" badge,
  // a stale turn counter and a leftover cost meter on the dashboard's first
  // paint, which was an audit's P0 finding. Completed runs a visitor wants
  // to revisit live in sessions.db through the auto-save path; that store
  // is canonical for replay, the live runs are not.
  const STALE_BUFFER_MS = options.staleBufferMs ?? 30 * 60 * 1000;
  const visitorKeyIdleMinutes = STALE_BUFFER_MS / 60_000;
  let chatAgentPool: typeof import('../runtime/agents/chat-agents.js') | undefined;
  /** A `/chat` request from its question to its answer. */
  interface ChatInFlight {
    readonly visitorId: string;
    /** The live run it is on, which that run's token reaches; null on a run that answers for every visitor. */
    readonly runKey: string | null;
    readonly conversation: string | null;
    /** The keys of the visitor's it runs on, the request's or its run's; none on the server's own. Once it is routed to one provider, that one's alone. */
    keys: Readonly<Partial<Record<VisitorKeyField, unknown>>>;
    /** Set when its conversation is cleared. */
    cleared: boolean;
    /** Set when its visitor has the server forget a key it runs on. */
    keysForgotten: boolean;
  }
  /**
   * The `/chat` requests in flight. A clear of a conversation and Forget my
   * keys mark the ones they reach, and a request still building its agent
   * when it is marked closes that agent rather than keep it. A request
   * leaves the set as it ends, so nothing is kept of it after its answer,
   * and a mark reaches it at any moment of its life.
   */
  const chatsInFlight = new Set<ChatInFlight>();

  // Bound each run's event buffer. At 300 actors × 20 turns a buffer
  // approaches 100k events at ~1-3KB per SSE message: 150MB+ resident in
  // the Node process plus a same-size file on disk. Once growth crosses the
  // trim threshold the oldest events go FIFO down to the cap, so live
  // clients keep seeing the most recent N events while late reconnects miss
  // the earliest. Configurable via env to let operators size against their
  // box and typical cohort load.
  const EVENT_BUFFER_MAX_ENTRIES = (() => {
    const raw = env.PARACOSM_EVENT_BUFFER_MAX;
    const parsed = raw ? parseInt(raw, 10) : NaN;
    // Floor at 1 (cap=0 would mean "drop every event" which makes the
    // SSE replay path useless). No upper floor — operators sizing
    // against a small box are free to drop to 5_000 or so.
    return Number.isFinite(parsed) && parsed >= 1 ? parsed : 100_000;
  })();

  // --- Cancel-on-disconnect watchdog ---------------------------------
  //
  // While a run is in flight, watch for its viewers (the /events streams
  // of its visitor, or the streams that named it) going to none. If they
  // stay at none for `disconnectGraceMs`, the run is aborted so the server
  // stops burning API credits on work nobody is watching. A run that never
  // had a viewer (the CLI's own run, a /setup from curl) is never stopped
  // this way.
  //
  // The run's buffer stays intact: a returning visitor reconnects, sees
  // all events up to the cancellation point, and the dashboard labels the
  // run "Unfinished" via the sim_aborted SSE event the orchestrator emits
  // on cancel.
  //
  // The grace period covers a viewer who leaves and comes back: a
  // refresh, an internal link, or a phone that drops its EventSource
  // the moment the visitor switches apps. The default is 10 minutes.
  // A hosted demo run takes about 4 to 5 minutes (30 October 2026:
  // 20:24:31 to 20:29:11 UTC). With the earlier 30 s grace, on 31
  // October 2026 a phone visitor's second /events stream ended 26 s
  // after POST /setup, nothing reconnected, and the watchdog aborted
  // the run about 30 s later after one turn, with nothing saved. Ten
  // minutes outlasts a whole demo run, so a viewer who returns finds it
  // finished, and a run nobody returns to still stops. The spend a
  // longer grace allows is bounded: the hosted demo caps a run at 6
  // turns on the economy profile, and the per-IP limit (50 runs a day on
  // the hosted server) caps how many one visitor can start. At that cap
  // a demo pair cost 0.7397 USD on 1 November 2026 (0.2898 and 0.4499
  // for its two leaders) and 1.6138 USD on 30 October 2026 (1.0529 and
  // 0.5609). The per-LLM-call abort gates in the orchestrator
  // still let at most one in-flight call finish after the watchdog
  // trips.
  const disconnectGraceMs = options.disconnectGraceMs ?? 600_000;

  // Each visitor's run, with its own buffer, viewers, watchdog and flags
  // (live-runs.ts). The server runs at most PARACOSM_MAX_RUNS at once (3):
  // a hosted demo pair cost 2.2498 USD over about six and a half minutes
  // on 2 November 2026, so three in flight is at most three times the rate
  // of the one run at a time the server held before; the per-IP day limit
  // still bounds each visitor. Finished runs are held for their visitors,
  // at most PARACOSM_MAX_HELD_RUNS (10) of them and PARACOSM_MAX_HELD_RUN_BYTES
  // (64 MiB) of buffers, and written to ${APP_DIR}/.live-runs/ so a restart
  // (a deploy, a pm2 reload, a crash) does not evaporate a finished run from
  // its visitor's /chat and /results.
  let legacyBufferPath = resolve(env.APP_DIR || '.', '.event-buffer.json');
  // A root-owned application directory may expose a link to writable state.
  // Delete the legacy data there while leaving the application tree alone.
  try { legacyBufferPath = realpathSync(legacyBufferPath); } catch { /* no legacy data */ }
  const liveRuns = new LiveRunRegistry({
    dir: resolve(env.APP_DIR || '.', '.live-runs'),
    legacyBufferPath,
    maxRuns: Math.max(1, options.maxRuns ?? readLimitFromEnv(env, 'PARACOSM_MAX_RUNS', 3)),
    maxHeldRuns: options.maxHeldRuns ?? readLimitFromEnv(env, 'PARACOSM_MAX_HELD_RUNS', 10),
    maxHeldRunBytes: options.maxHeldRunBytes ?? readLimitFromEnv(env, 'PARACOSM_MAX_HELD_RUN_BYTES', 67_108_864),
    staleMs: STALE_BUFFER_MS,
    disconnectGraceMs,
    bufferMaxEntries: EVENT_BUFFER_MAX_ENTRIES,
    // A visitor with no run of their own watches the anonymous run so the
    // browser that opens the CLI's dashboard sees the CLI's run. The hosted
    // demo has no such run: an anonymous run there is a cookieless caller's,
    // and no visitor's page shows it.
    shareAnonymousRun: serverMode !== 'hosted_demo',
    // On simulation completion, snapshot the run's schema-retry payload to
    // the cross-run ring so /retry-stats can aggregate across production
    // runs, and save a clean run to the session ring.
    onComplete: run => {
      captureRetrySnapshot(run);
      autoSaveOnComplete(run).catch((err) => {
        console.error('[sessions] auto-save failed:', err);
      });
    },
    // A dropped run's chat agents (their memories and histories) go with it.
    onDrop: run => {
      chatAgentPool?.clearPool(run.key);
    },
  });

  // The scenario JSON each visitor stored through POST /scenario/store
  // without a disk write, by visitor (the paracosm_visitor cookie; every
  // caller with no cookie is the one anonymous visitor), then by id. A
  // visitor's stored scenarios are theirs alone: they never enter the
  // catalog below, so no other visitor lists, reads or runs them. Held at
  // most MEMORY_SCENARIOS_PER_VISITOR a visitor, MEMORY_SCENARIOS_PER_ADDRESS
  // an address and MEMORY_SCENARIOS_CAP in all, each until it has gone
  // unused for the idle time or its id enters the catalog (enterCatalog).
  interface MemoryScenario {
    scenario: unknown;
    /** The address that first stored it (IpRateLimiter.getIp), for the per-address count. */
    address: string;
    /** When it was last stored, read by its id or run. */
    usedAt: number;
    /** When it was last stored: the edit time Studio's Your scenarios shows. */
    savedAt: number;
  }
  const memoryScenarios = new Map<string, Map<string, MemoryScenario>>();
  let memoryScenarioCount = 0;
  const memoryScenarioIdleMs = options.memoryScenarioIdleMs ?? MEMORY_SCENARIO_IDLE_MS;
  /** Drops `id` from one visitor's store. */
  const dropMemoryScenario = (visitorId: string, id: string): boolean => {
    const own = memoryScenarios.get(visitorId);
    if (!own?.delete(id)) return false;
    memoryScenarioCount -= 1;
    if (own.size === 0) memoryScenarios.delete(visitorId);
    return true;
  };
  /** Drops `id` from every visitor's store and returns how many held it. */
  const dropFromEveryMemoryStore = (id: string): number => {
    let dropped = 0;
    for (const visitorId of [...memoryScenarios.keys()]) {
      if (dropMemoryScenario(visitorId, id)) dropped += 1;
    }
    return dropped;
  };
  /** Drops every stored scenario past the idle time. The store holds 100 at most, so each read of it runs this. */
  const dropIdleMemoryScenarios = (): void => {
    const cutoff = Date.now() - memoryScenarioIdleMs;
    for (const [visitorId, own] of [...memoryScenarios]) {
      for (const [id, held] of [...own]) {
        if (held.usedAt < cutoff) dropMemoryScenario(visitorId, id);
      }
    }
  };
  const ownMemoryScenarios = (req: IncomingMessage): Map<string, MemoryScenario> | undefined => {
    dropIdleMemoryScenarios();
    return memoryScenarios.get(readVisitorId(req));
  };
  // Runnable scenarios that can appear in the catalog and be switched to.
  // Disk-loaded + builtins register into the SAME map so the switch /
  // list / active-derivation code is universal — no hardcoded branches
  // for specific IDs. New builtins ship by adding one more
  // customScenarioCatalog.set(id, { scenario, source: 'builtin' }) here.
  const customScenarioCatalog = loadDiskCustomScenarios(scenarioDir);
  if (scenarioStoreDir !== scenarioDir) {
    for (const [id, entry] of loadDiskCustomScenarios(scenarioStoreDir)) {
      customScenarioCatalog.set(id, entry);
    }
  }
  // The two builtins are JSON as well. src/engine/scenarios/index.ts lifts
  // scenarios/mars.json and scenarios/lunar.json, with their knowledge
  // bundles, when it is imported, and the per-agent physics the data-driven
  // hooks DSL cannot express (radiation dose and bone-density decay on Mars,
  // regolith exposure and atrophy under 1/6 g on the Moon) is the
  // src/engine/physics module each file names in
  // `dataDrivenHooks.progressionPhysics`. They register as 'builtin', in
  // place of any entry the disk loader made from the same files, because
  // the package exports them, a fresh server starts on Mars, and the
  // catalog refuses to rename or delete a builtin. Every other scenario in
  // `scenarios/` is lifted at boot by `loadDiskCustomScenarios` →
  // `liftDataDrivenDraft` → `buildDataDrivenHooksFromJson`, so a new one is
  // a JSON file checked into `scenarios/`.
  customScenarioCatalog.set(marsScenario.id, { scenario: marsScenario, source: 'builtin' });
  customScenarioCatalog.set(lunarScenario.id, { scenario: lunarScenario, source: 'builtin' });

  // Persistence metadata for compile-from-seed scenarios — keyed by
  // scenario id. Carries `compiledAt` + truncated `seedText` so the
  // /scenarios endpoint can render "compiled 3 days ago from a brief
  // about ..." without re-deriving from the scenario body. Populated
  // both at boot (from on-disk persisted drafts) and at runtime (when
  // a fresh compile-from-seed completes). Plain Map<id, meta> rather
  // than a CustomScenarioEntry extension so the existing entry shape
  // and every consumer of `customScenarioCatalog` stays unchanged.
  const compiledScenarioMeta = new Map<string, PersistedCompiledMeta>();
  const compiledEntryInfo = new Map<string, { enteredAt: number; address: string | null }>();
  // Digests keep each retired id the same size, regardless of its length.
  const retiredScenarioIds = new Map<string, number>();
  // The maker of each id retired at its maker's delete, by the id's digest:
  // the id stays theirs to prepare again, and no one else's for the month.
  const retiredByMaker = new Map<string, string>();
  const pruneRetiredScenarioIds = (): void => {
    const now = Date.now();
    for (const [digest, retiredAt] of retiredScenarioIds) {
      if (now - retiredAt < RETIRED_SCENARIO_ID_MS) break;
      retiredScenarioIds.delete(digest);
      retiredByMaker.delete(digest);
    }
  };

  // Ids of the persisted compiled drafts boot is still re-compiling. Filled
  // before the first compile starts and emptied one id at a time as each
  // lands in the catalog or fails. A visitor whose pick is one of them is
  // told to wait (503 with Retry-After) instead of being run in Mars
  // Genesis: the first reload after a deploy would otherwise answer Mars,
  // and the page would stop retrying and run Mars against a valid pick.
  const hydratingScenarioIds = new Set<string>();

  /**
   * Puts a scenario in the catalog every visitor reads. Its id leaves every
   * visitor's memory store: from here on the id names the catalog's entry
   * (lookupScenario reads the catalog first), so a stored copy would be
   * hidden and would still count toward its visitor's and the store's caps.
   */
  const enterCatalog = (id: string, entry: CustomScenarioEntry, keepDraftOf?: string): void => {
    customScenarioCatalog.set(id, entry);
    // A Studio preparation keeps its maker's own draft of the id beside it:
    // the draft is what they edit next, the preparation what runs.
    const kept = keepDraftOf !== undefined ? memoryScenarios.get(keepDraftOf)?.get(id) : undefined;
    dropFromEveryMemoryStore(id);
    if (kept && keepDraftOf !== undefined) {
      const own = memoryScenarios.get(keepDraftOf) ?? new Map<string, MemoryScenario>();
      memoryScenarios.set(keepDraftOf, own);
      own.set(id, kept);
      memoryScenarioCount += 1;
    }
  };

  /** The saved drafts that folder clean-up must keep. */
  const keep = (id: string): boolean =>
    customScenarioCatalog.get(id)?.source === 'compiled' || hydratingScenarioIds.has(id);

  /** Removes one compiled entry or waiting draft and retires its id. */
  const evictCompiled = (id: string): void => retireCompiled(id, `to keep it at ${COMPILED_SCENARIOS_CAP} compiled scenarios`);
  /**
   * Removes one compiled entry or waiting draft, retires its id and logs
   * why. `maker` names the visitor whose own delete retired it, for whom
   * alone the id stays free.
   */
  const retireCompiled = (id: string, why: string, maker?: string): void => {
    const entry = customScenarioCatalog.get(id);
    if (entry?.source === 'compiled') customScenarioCatalog.delete(id);
    hydratingScenarioIds.delete(id);
    compiledScenarioMeta.delete(id);
    compiledBriefOwners.delete(id);
    // A Studio preparation is never persisted, as a private compile is not.
    const studioPrepared = studioMakers.delete(id);
    preparedSources.delete(id);
    const privateCompile = privateCompiledIds.delete(id) || studioPrepared;
    groundingCitationsByScenarioId.delete(id);
    compiledEntryInfo.delete(id);
    if (!privateCompile) deletePersistedCompiledScenario(scenarioDir, id);
    pruneRetiredScenarioIds();
    const digest = createHash('sha256').update(id).digest('hex');
    retiredScenarioIds.delete(digest);
    retiredScenarioIds.set(digest, Date.now());
    if (maker !== undefined) retiredByMaker.set(digest, maker);
    else retiredByMaker.delete(digest);
    if (entry?.source === 'compiled') endFinishedJobsOf(entry.scenario);
    if (!privateCompile) console.log(`[scenarios] ${JSON.stringify(id)} left the catalog ${why}`);
    else if (studioPrepared) console.log(`[scenarios] a Studio preparation left the catalog ${why}`);
  };

  /** Makes room after a compile, preserving the new entry and every run's scenario. */
  const makeRoomAfter = (enteredId: string): void => {
    const compiledIds = new Set([
      ...[...customScenarioCatalog].filter(([, entry]) => entry.source === 'compiled').map(([id]) => id),
      ...[...hydratingScenarioIds].filter(id => !customScenarioCatalog.has(id)),
    ]);
    const protectedIds = liveRuns.scenarioIdsInRuns();
    while (compiledIds.size > COMPILED_SCENARIOS_CAP) {
      const addressCounts = new Map<string, number>();
      if (serverMode === 'hosted_demo') {
        for (const id of compiledIds) {
          const address = compiledEntryInfo.get(id)?.address;
          if (address != null) addressCounts.set(address, (addressCounts.get(address) ?? 0) + 1);
        }
      }
      // Map order breaks equal timestamps. Null addresses each hold one.
      let oldest: { id: string; enteredAt: number; count: number } | undefined;
      for (const [id, info] of compiledEntryInfo) {
        if (!compiledIds.has(id) || id === enteredId || protectedIds.has(id)) continue;
        const count = serverMode === 'hosted_demo' && info.address !== null
          ? addressCounts.get(info.address) ?? 1 : 1;
        if (!oldest || count > oldest.count || (count === oldest.count && info.enteredAt < oldest.enteredAt)) {
          oldest = { id, enteredAt: info.enteredAt, count };
        }
      }
      if (!oldest) {
        console.log(`[scenarios] kept ${compiledIds.size} compiled scenarios, over the cap of ${COMPILED_SCENARIOS_CAP}: every other one is in a run the server holds`);
        break;
      }
      evictCompiled(oldest.id);
      compiledIds.delete(oldest.id);
    }
  };

  /**
   * Whether `id` already names a scenario for someone other than
   * `visitorId` alone: the catalog holds it (a built-in, a curated or a
   * compiled scenario, which any visitor may have picked), boot is still
   * re-compiling it, it names a scenario file this package ships that this
   * server read (T2D + GLP-1 Care is in no catalog, and its row opens that
   * file), another visitor is
   * preparing it in Studio, its retired digest is held for a recent eviction
   * or another visitor's delete, or another visitor holds it in memory. A
   * compile never lands under such an id, so it never changes what an id
   * already names for another visitor.
   */
  const scenarioIdTaken = (visitorId: string, id: string): boolean => {
    if (customScenarioCatalog.has(id) || hydratingScenarioIds.has(id) || shippedScenarioIds.has(id)) return true;
    const preparing = studioPreparing.get(id);
    if (preparing !== undefined && preparing !== visitorId) return true;
    pruneRetiredScenarioIds();
    const digest = createHash('sha256').update(id).digest('hex');
    const retiredAt = retiredScenarioIds.get(digest);
    if (retiredAt !== undefined && Date.now() - retiredAt < RETIRED_SCENARIO_ID_MS && retiredByMaker.get(digest) !== visitorId) return true;
    dropIdleMemoryScenarios();
    for (const [holder, own] of memoryScenarios) {
      if (holder !== visitorId && own.has(id)) return true;
    }
    return false;
  };

  /**
   * Whether `id` is taken for a compile by `visitorId`: as
   * {@link scenarioIdTaken} says, except that a Studio preparation's maker
   * prepares it again under its own id, the earlier preparation answering
   * until the new one is done.
   */
  const compileIdTaken = (visitorId: string, id: string, studio: boolean): boolean => {
    if (studio && studioMakers.get(id) === visitorId && customScenarioCatalog.get(id)?.source === 'compiled') return false;
    return scenarioIdTaken(visitorId, id);
  };

  // The files of the scenarios on disk, by id, read once at boot: a
  // built-in's or a curated scenario's own file, which GET /scenario/source
  // answers and a copy is made from. The two built-ins come from the
  // engine's own copies of their files, so they answer on any server.
  const scenarioFileSources = readScenarioFileSources(scenarioStoreDir !== scenarioDir ? [scenarioDir, scenarioStoreDir] : [scenarioDir]);
  for (const [id, source] of Object.entries(BUILTIN_SCENARIO_SOURCES)) scenarioFileSources.set(id, source);
  // The ids of the scenario files this package ships that this server read
  // at boot: no compile takes one, so Studio's row for a built-in opens the
  // built-in's own file for every visitor, a file no catalog holds (T2D +
  // GLP-1 Care) included. A visitor's own stored copy under the id stays
  // theirs alone, as before.
  const shippedFiles = readScenarioFileSources([resolve(__dirname, '..', '..', 'scenarios')]);
  const shippedScenarioIds = new Set([
    ...[...shippedFiles.keys()].filter(id => scenarioFileSources.has(id)),
    ...Object.keys(BUILTIN_SCENARIO_SOURCES),
  ]);

  /**
   * The source a catalog entry was made from, whoever asks: the file a
   * POST /compile was sent, a built-in's or a disk scenario's own file, or
   * for any other prepared scenario (a Write your own compile, a scenario
   * restored at boot) the package less its hooks.
   */
  const catalogSource = (id: string, entry: CustomScenarioEntry): { kind: string; source: Record<string, unknown>; digest?: string } => {
    const prepared = preparedSources.get(id);
    if (prepared && entry.source === 'compiled') {
      return { kind: studioMakers.has(id) ? 'studio' : 'compiled', source: prepared.source, digest: prepared.digest };
    }
    const file = scenarioFileSources.get(id);
    if (file && (entry.source === 'builtin' || entry.source === 'disk')) return { kind: entry.source, source: file };
    return { kind: entry.source, source: packageLessHooks(entry.scenario) };
  };

  /**
   * The file GET /scenario/source answers for `id` to this request: the
   * visitor's own saved draft, else the catalog entry's source, else a
   * scenario file on disk that is in no catalog (T2D + GLP-1 Care). A
   * scenario another visitor keeps to themselves answers `private`.
   */
  const scenarioSourceFor = (req: IncomingMessage, id: string, shipped = false):
    | { kind: string; source: Record<string, unknown>; digest?: string }
    | { private: true }
    | { loading: true }
    | null => {
    const visitorId = readVisitorId(req);
    if (visitorId !== ANONYMOUS_VISITOR) {
      const draft = ownMemoryScenarios(req)?.get(id);
      if (!shipped && draft && isJsonObject(draft.scenario)) {
        // A read is a use: the draft stays past the idle time while its maker opens it.
        draft.usedAt = Date.now();
        return { kind: 'draft', source: draft.scenario };
      }
    }
    const entry = customScenarioCatalog.get(id);
    if (entry) return canReadCompiled(id, req) ? catalogSource(id, entry) : { private: true };
    if (hydratingScenarioIds.has(id)) return { loading: true };
    const file = scenarioFileSources.get(id);
    return file ? { kind: 'file', source: file } : null;
  };

  /**
   * Records, for the scenario a run plays, the digest of the source it was
   * made from, so the run's file names the version it played
   * (`metadata.scenario.sourceDigest`). The digest is the one GET
   * /scenario/source answers for a catalog entry. Best effort, and read at
   * once: a run never waits here, nor fails on a failure here.
   */
  const noteRunSourceDigest = (scenario: ScenarioPackage): void => {
    if (scenarioSourceDigestOf(scenario)) return;
    try {
      // A catalog entry's source as GET /scenario/source answers it; a
      // scenario a visitor stored is its own source, the JSON as stored.
      const entry = customScenarioCatalog.get(scenario.id);
      const answer = entry && entry.scenario === scenario
        ? catalogSource(scenario.id, entry)
        : { source: scenario as unknown as Record<string, unknown>, digest: undefined };
      recordScenarioSourceDigest(scenario, answer.digest ?? scenarioSourceDigestNow(answer.source));
    } catch (err) {
      console.warn('[scenarios] the source digest of a run\'s scenario was not recorded:', err);
    }
  };

  // Boot-time restore of persisted compile-from-seed scenarios, in the
  // background: server boot doesn't await it, so the listen() port never
  // waits on it. Each saved scenario's hooks are rebuilt from the sources
  // saved with it, or for a file written before files carried them, from
  // the compiler's disk cache under the model that wrote them, with no
  // model call and on any host, whatever provider keys it holds
  // (`restore` in CompileOptions). Only a saved draft whose hooks neither
  // holds is compiled again, at the going rate (50 drafts x 30s LLM each
  // when every one is cold). As each one resolves the scenario lands in
  // the catalog and shows up in subsequent /scenarios responses.
  void (async () => {
    let saved;
    try {
      saved = loadPersistedCompiledDrafts(scenarioDir);
    } catch (err) {
      console.warn('[scenarios] loadPersistedCompiledDrafts failed:', err);
      return;
    }
    // A saved draft never takes the place of a scenario the catalog already
    // holds (a built-in or one from the scenarios folder): it is left out,
    // uncompiled, and the catalog's scenario stays.
    const drafts = saved.filter(({ id }) => {
      if (!customScenarioCatalog.has(id)) return true;
      console.warn(`[scenarios] left out the persisted compiled draft ${id}: the catalog already holds a scenario under that id`);
      return false;
    });
    if (drafts.length === 0) return;
    for (const { id, meta } of drafts) {
      hydratingScenarioIds.add(id);
      compiledEntryInfo.set(id, { enteredAt: Date.parse(meta.compiledAt) || 0, address: null });
    }
    console.log(`[scenarios] restoring ${drafts.length} persisted compiled draft(s) from disk…`);
    // Wrap the dynamic import + per-draft loop in its own try-catch
    // so a module-resolution failure (deploy with broken compiler
    // bundle, fs hiccup) doesn't surface as an unhandled promise
    // rejection on the top-level IIFE — the catalog stays at builtins
    // only and the server keeps serving live runs.
    //
    // Honor `options.compileScenario` when present (existing
    // injection seam used by the digital-twin path; tests can plug
    // in a stub compiler that returns a fixture without LLM cost).
    // Fallback dynamically-imports the real compileScenario for
    // the production happy path.
    // On the hosted demo the host's keys pay for a compile here, which runs
    // only for a draft whose hooks are neither saved nor cached, so it runs
    // on OpenAI and falls back to no other provider (hosted-model-policy.ts);
    // a host with no OpenAI key leaves such a draft out. A restore resolves
    // no provider, so the routing does not touch it.
    const hostedCompileRouting = serverMode === 'hosted_demo' ? { provider: 'openai' as const, stayOnProvider: true } : {};
    try {
      const compileScenario = options.compileScenario
        ?? (await import('../engine/compiler/index.js')).compileScenario;
      for (const { id, draft, meta, hookSources } of drafts) {
        try {
          if (!hydratingScenarioIds.has(id)) {
            console.log(`[scenarios] left out the persisted compiled draft ${id}: it left the catalog while boot re-compiled it`);
            continue;
          }
          const compiled = await compileScenario(draft as Record<string, unknown>, {
            cache: true,
            ...hostedCompileRouting,
            restore: hookSources ? { hookSources } : {},
          });
          if (!hydratingScenarioIds.has(id)) {
            console.log(`[scenarios] left out the persisted compiled draft ${id}: it left the catalog while boot re-compiled it`);
            continue;
          }
          // Checked again under the compiled id: an earlier draft of this
          // loop, or a scenario saved while this one compiled, may hold it.
          if (customScenarioCatalog.has(compiled.id)) {
            console.warn(`[scenarios] left out the persisted compiled draft ${id}: the catalog already holds a scenario under that id`);
            continue;
          }
          enterCatalog(compiled.id, { scenario: compiled, source: 'compiled' });
          if (compiled.id !== id) {
            compiledEntryInfo.set(compiled.id, compiledEntryInfo.get(id)!);
            hydratingScenarioIds.delete(id);
          }
          compiledScenarioMeta.set(compiled.id, meta);
          makeRoomAfter(compiled.id);
          console.log(`[scenarios] hydrated ${compiled.id} (${meta.compiledAt})`);
        } catch (err) {
          console.warn(`[scenarios] failed to re-compile persisted draft ${id}:`, err);
        } finally {
          hydratingScenarioIds.delete(id);
          if (customScenarioCatalog.get(id)?.source !== 'compiled') compiledEntryInfo.delete(id);
        }
      }
    } catch (err) {
      console.warn('[scenarios] compiler import failed during hydration:', err);
    } finally {
      // Nothing is loading any more: a pick that never landed reads as
      // unknown, so its visitor gets the default.
      for (const id of hydratingScenarioIds) {
        if (customScenarioCatalog.get(id)?.source !== 'compiled') compiledEntryInfo.delete(id);
      }
      hydratingScenarioIds.clear();
    }
  })();

  type ScenarioResolution =
    | { scenario: ScenarioPackage }
    | { unknown: string }
    | { notRunnable: string }
    | { loading: string };

  /**
   * The scenario a request runs in or reads. In order: an id the request
   * names (`explicitId`: ?id= on GET /scenario, the /setup body's
   * scenarioId or quickstart.scenarioId, the id /scenario/switch is given),
   * else a fork's parent's (`parentId`), else the visitor's pick, else the
   * server's default, Mars Genesis, which never changes at run time.
   *
   * A named id must be in the catalog. A pick that is not (a deleted or
   * unknown id) reads as no pick, so its visitor gets the default. An id
   * boot is still re-compiling answers `loading` either way.
   */
  const resolveRequestScenario = (req: IncomingMessage, explicitId?: unknown, parentId?: unknown): ScenarioResolution => {
    const named = typeof explicitId === 'string' ? explicitId : typeof parentId === 'string' ? parentId : null;
    if (named !== null) {
      const scenario = lookupScenario(req, named);
      if (scenario) return { scenario };
      if (hydratingScenarioIds.has(named)) return { loading: named };
      if (ownMemoryScenarios(req)?.has(named)) return { notRunnable: named };
      return { unknown: named };
    }
    const picked = readVisitorScenarioId(req);
    if (picked !== null) {
      const scenario = lookupScenario(req, picked);
      if (scenario) return { scenario };
      if (hydratingScenarioIds.has(picked)) return { loading: picked };
    }
    return { scenario: marsScenario };
  };

  /**
   * The runnable scenario `id` names for this request: the catalog's, which
   * every visitor shares, else one this visitor stored in memory. A
   * visitor's stored scenario never shadows a catalog entry.
   */
  function lookupScenario(req: IncomingMessage, id: string): ScenarioPackage | undefined {
    const entry = customScenarioCatalog.get(id);
    if (entry) return canReadCompiled(id, req) ? entry.scenario : undefined;
    const held = ownMemoryScenarios(req)?.get(id);
    if (!held || !isRunnableScenarioPackage(held.scenario)) return undefined;
    held.usedAt = Date.now();
    return held.scenario;
  }

  /** Answers a request whose scenario did not resolve: 503 while it loads, 400 otherwise. */
  const writeScenarioRefusal = (
    res: ServerResponse,
    refusal: Exclude<ScenarioResolution, { scenario: ScenarioPackage }>,
    headers: Record<string, string> = {},
  ): void => {
    if ('loading' in refusal) {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Retry-After': '5', ...headers });
      res.end(JSON.stringify({ error: `Scenario ${refusal.loading} is still loading after a restart. Try again in a few seconds.` }));
      return;
    }
    res.writeHead(400, { 'Content-Type': 'application/json', ...headers });
    if ('notRunnable' in refusal) {
      res.end(JSON.stringify({
        error: `Scenario "${refusal.notRunnable}" is stored but not runnable: it is a source JSON (missing hooks, world, or canonical policies shape). Open it in Studio and press Run, which prepares it first.`,
        storedButUnrunnable: true,
        id: refusal.notRunnable,
      }));
      return;
    }
    res.end(JSON.stringify({ error: `Unknown scenario: ${refusal.unknown}. Use /compile or /scenario/store for custom scenarios.` }));
  };

  // Side-channel for ground-scenario citations keyed by scenario id.
  // ScenarioPackage has no free-form metadata slot today; this Map
  // lives for the lifetime of the server process so a restart drops
  // citations along with the scenario itself. Future actor-generation
  // and narration prompts can read via a sibling helper if we want to
  // ground prompts on the cited sources directly.
  const groundingCitationsByScenarioId = new Map<string, unknown>();

  // Lazily compiled WorldModel for the Digital Twin tab. Backed by
  // scenarios/t2d-glp1-protocol.json — a clinical digital-twin scenario
  // where the subject is a person (Maria Chen, T2D + obesity) and the
  // intervention is a 12-week semaglutide + lifestyle protocol. Metrics
  // are subject-shaped: HbA1c, fasting glucose, weight, BMI, exercise
  // adherence, sleep hours, quality of life, 10-year mortality risk,
  // cardio fitness, side-effect burden.
  //
  // Why patient-twin over org-twin: the canonical "digital twin" most
  // viewers think of is a person under intervention with concrete,
  // measurable outcomes. Patient-twin is the use case the landing page
  // already names (digital-twin medicine), and the metrics — A1c
  // dropping, weight coming off — are unambiguously person-shaped, so
  // the result panel reads as a real digital twin rather than a
  // generic org sim with labels stapled on.
  //
  // The first request that finds no world compiles one and the server
  // keeps it; later requests reuse the same WorldModel, so a series of
  // digital-twin runs costs one compile. A kept world is served to every
  // request: it holds no key, and serving it calls no model.
  //
  // On a dashboard on this computer the compile is a call of the request
  // that needs the world too, on that request's provider, model and address
  // (Settings' choice), so a person on a model on this machine sends nothing
  // to a hosted provider whose key the server holds. Each provider and model
  // keeps a world of its own there: the same choice always plays the same
  // scenario, whichever ran first.
  //
  // On the hosted demo the compile is a model call of the request that
  // finds no world, routed as that request's other calls are
  // (hosted-model-policy.ts): on the visitor's key and that key's provider
  // when the request brought one, else on the host's OpenAI key, with the
  // Quickstart model of its provider and no fallback to another provider.
  // A compile in flight serves only the requests the same key pays for
  // (the provider and a fingerprint of its key, `env` for the host's); a
  // request another key pays for starts a compile of its own. A compile
  // that fails is not kept, so it fails no later request, and its own
  // request runs in the world another request's compile has left meanwhile,
  // when one has. At most MAX_DIGITAL_TWIN_COMPILES compiles run at once,
  // whoever pays: a request past them starts none, waits for them to end
  // and runs in the world they leave.
  const digitalTwinWorlds = new Map<string, WorldModel>();
  const digitalTwinWorldKey = (calls: QuickstartModelCalls): string => (serverMode === 'hosted_demo' ? 'hosted' : `${calls.provider} ${calls.model}`);
  const digitalTwinCompiles = new Map<string, Promise<WorldModel | null>>();
  const MAX_DIGITAL_TWIN_COMPILES = 4;
  /** The most worlds a dashboard on this computer keeps, one for each provider and model; the oldest leaves first. */
  const MAX_DIGITAL_TWIN_WORLDS = 8;
  /** The Digital Twin requests that have opened no run yet, oldest first: a stop, a newer run or Forget my keys of their visitor's is noted here. */
  const waitingTwins = new Set<{
    visitorId: string;
    key: string | undefined;
    tokenDigest: Buffer | null;
    leave: AbortController;
    /** The provider keys its run would hold: of those its request brought, the ones its calls use. */
    keys: Readonly<Partial<Record<VisitorKeyField, unknown>>>;
    /** The saved twin its run would be the baseline of. */
    baselineOf: string | undefined;
  }>();
  /**
   * Ends the wait of a visitor's Digital Twin requests, the one `runKey`
   * names or all of them, and with `keys` those that brought one of these
   * alone; true when there was one. A request that brings the token of one
   * ends that one whoever's it is, and with no visitor (null) that one alone.
   */
  const leaveWaitingTwins = (visitorId: string | null, runKey?: string, claim: RunClaim | null = null, keys?: readonly VisitorKeyField[]): boolean => {
    const leaving = [...waitingTwins].filter(twin => (runKey === undefined || twin.key === runKey)
      && (keys === undefined || holdsVisitorKey(twin.keys, keys))
      && (twin.visitorId === visitorId || isClaimed(twin, claim)));
    for (const twin of leaving) twin.leave.abort();
    return leaving.length > 0;
  };
  const compileDigitalTwinWorld = async (calls: QuickstartModelCalls): Promise<WorldModel | null> => {
    const worldKey = digitalTwinWorldKey(calls);
    const scenarioPath = resolve(scenarioDir, 't2d-glp1-protocol.json');
    if (!existsSync(scenarioPath)) {
      console.log(`  [digital-twin] Scenario file missing: ${scenarioPath}`);
      return null;
    }
    try {
      const raw = JSON.parse(readFileSync(scenarioPath, 'utf-8')) as Record<string, unknown>;
      // The version a twin run plays is its file's, as GET /scenario/source
      // answers it: the compiled package differs from the file in shape.
      const rawDigest = scenarioSourceDigestNow(raw);
      const compiled = await compileScenarioReal(raw, {
        provider: calls.provider,
        model: calls.model,
        cache: true,
        ...(calls.apiKey ? { apiKey: calls.apiKey } : {}),
        ...(calls.anthropicKey ? { anthropicKey: calls.anthropicKey } : {}),
        ...(calls.baseUrl ? { baseUrl: calls.baseUrl } : {}),
        ...(calls.stayOnProvider ? { stayOnProvider: true } : {}),
      });
      recordScenarioSourceDigest(compiled, rawDigest);
      // Two compiles on different keys may both end: the first one's world is kept.
      const world = digitalTwinWorlds.get(worldKey) ?? WorldModel.fromScenario(compiled);
      digitalTwinWorlds.set(worldKey, world);
      for (const oldest of digitalTwinWorlds.keys()) {
        if (digitalTwinWorlds.size <= MAX_DIGITAL_TWIN_WORLDS) break;
        digitalTwinWorlds.delete(oldest);
      }
      console.log(`  [digital-twin] Compiled + cached ${compiled.id} (${compiled.labels?.name ?? 'unnamed'})`);
      return world;
    } catch (err) {
      console.error('  [digital-twin] Compile failed:', err);
      // The world a compile on another key left while this one ran, if any.
      return digitalTwinWorlds.get(worldKey) ?? null;
    }
  };
  const getDigitalTwinWorld = (calls?: QuickstartModelCalls): Promise<WorldModel | null> => {
    if (options.getDigitalTwinWorld) return options.getDigitalTwinWorld();
    // Nothing is compiled for a caller with no routing.
    if (!calls) return Promise.resolve(null);
    const worldKey = digitalTwinWorldKey(calls);
    const kept = digitalTwinWorlds.get(worldKey);
    if (kept) return Promise.resolve(kept);
    const hostedDemo = serverMode === 'hosted_demo';
    const key = credentialFingerprint(apiKeyForProvider(calls.provider, calls));
    const payer = hostedDemo ? `${calls.provider}:${key}` : `${worldKey} ${calls.baseUrl ?? ''}:${key}`;
    const inFlight = digitalTwinCompiles.get(payer);
    if (inFlight) return inFlight;
    // Each key could otherwise start a compile of its own with no bound.
    if (digitalTwinCompiles.size >= MAX_DIGITAL_TWIN_COMPILES) {
      // On this computer the world another choice leaves is not this one's: its compile waits its turn.
      if (!hostedDemo) return Promise.race(digitalTwinCompiles.values()).then(() => getDigitalTwinWorld(calls));
      return Promise.all([...digitalTwinCompiles.values()]).then(() => digitalTwinWorlds.get(worldKey) ?? null);
    }
    const compile = compileDigitalTwinWorld(calls);
    digitalTwinCompiles.set(payer, compile);
    // `compile` never rejects. It leaves the map once it has ended, whatever
    // its result: a world is read from `digitalTwinWorlds`, and a failed
    // compile is tried again by the next request.
    void compile.finally(() => {
      if (digitalTwinCompiles.get(payer) === compile) digitalTwinCompiles.delete(payer);
    });
    return compile;
  };
  // Pre-warm the digital-twin world on the hosted demo's boot so the first user
  // request does not pay the ~30-60s compile inside its response. Cloudflare
  // proxies paracosm.agentos.sh with a 100s gateway timeout, so a cold
  // compile + 2-turn simulation reliably tripped 524 errors. Pre-warming
  // moves the compile off the user's critical path; the cookbook's
  // disk cache means restarts after the first one are nearly free.
  // Fire-and-forget: a failure is logged from inside the compile, and the
  // first request after a failed pre-warm compiles the world again.
  //
  // On the hosted demo the host pays for this compile, as it pays for a
  // request that brings no key: it runs on the host's OpenAI key. A host
  // with no OpenAI key compiles nothing here and says so once.
  //
  // A dashboard on this computer compiles nothing at its start: the choice of
  // provider is the person's, made in Settings in their browser, and a key in
  // the environment is not that choice. The first twin run compiles the world
  // where it runs; the compiler's disk cache keeps it across restarts.
  const bootRouting = hostedModelRouting({ hostedDemo: serverMode === 'hosted_demo', env, credentials: {} });
  if (options.getDigitalTwinWorld) {
    void getDigitalTwinWorld();
  } else if (!bootRouting) {
    console.log("  [digital-twin] World not compiled at start: the first Digital Twin run compiles it on the provider Settings names");
  } else if (bootRouting.payer === 'host') {
    void getDigitalTwinWorld({
      provider: bootRouting.provider,
      model: quickstartModel(bootRouting.provider),
      stayOnProvider: true,
      hostPaid: true,
    });
  } else {
    console.log('  [digital-twin] World not compiled at boot: the hosted demo has no host OpenAI key to pay for the compile');
  }

  // Auto-save on clean completion. AUTO_SAVE_MIN_TURNS floors the run
  // length at one completed turn: accidental clicks never get saved (no
  // turn_done → nothing to replay anyway), but a legitimate 1- or 2-turn
  // run does. The earlier value of 3 silently excluded most hosted-demo
  // runs from the cache ring, which kept the LoadMenu perpetually empty
  // for visitors.
  const AUTO_SAVE_MIN_TURNS = 1;

  // Persistent storage for completed sim runs. Lives at
  // `${APP_DIR}/data/sessions.db`; the directory is created on first
  // open. On the hosted demo each visitor keeps their 10 newest saved runs
  // and the server keeps at most 50 unpinned runs in all: past that, the
  // save evicts the oldest run in the store, another visitor's included,
  // unless a visitor holds more than 3: then the one holding the most gives
  // up their oldest. Runs an admin saved are never evicted. A local server
  // keeps one ring of 10, whoever saved them (stores/session.ts).
  // The store is opened once at server start so the SQLite handle and
  // prepared statements stay warm across requests.
  // The run the home page plays stays openable on the hosted demo: unpinned,
  // later saves would evict it, and the page's link and the example run with it.
  const homeRun = serverMode === 'hosted_demo' ? landingSessionId(resolve(__dirname, '../dashboard/dist')) : null;
  let sessionStore: SessionStore | null = options.sessionStore ?? null;
  const sessionsDbPath = resolve(env.APP_DIR || '.', 'data', 'sessions.db');
  if (!sessionStore) try {
    sessionStore = openSessionStore(sessionsDbPath, DEFAULT_MAX_SESSIONS, {
      ownerRings: serverMode === 'hosted_demo',
      pinnedIds: homeRun !== null ? [homeRun] : [],
    });
    // The store opens its underlying adapter lazily — fire-and-forget
    // an initial count() so we surface the stored-rows hint at boot
    // without forcing createMarsServer itself to be async.
    sessionStore.count()
      .then((n) => console.log(`  [sessions] Opened session store at ${sessionsDbPath} (${n} stored)`))
      .catch((err) => console.log(`  [sessions] Initial count failed: ${err}`));
  } catch (err) {
    // Don't crash the server if SQL backend init fails (missing native binary,
    // disk full, etc) — sims still run, the /sessions and /admin/sessions
    // routes just return 503.
    console.log(`  [sessions] Failed to open session store: ${err}`);
  }
  // A store the caller opened is pinned here too, and a missing run is named once.
  if (sessionStore && homeRun !== null) {
    sessionStore.pinSession(homeRun)
      .then((held) => { if (!held) console.warn(`  [sessions] The home page's saved run ${homeRun} is not in the session store: its link opens the demo instead.`); })
      .catch((err) => console.warn(`  [sessions] The home page's saved run was not pinned: ${err}`));
  }
  // The hosted demo tells its staff channel of each example run published
  // for the first time, when PARACOSM_STAFF_POSTS_WEBHOOK_URL holds the
  // channel's Discord webhook (services/staff-posts.ts). It reads the
  // session store on a timer, so no request waits for it.
  const staffPosts = serverMode === 'hosted_demo' && sessionStore
    ? startStaffPosts({
      ...options.staffPosts,
      webhookUrl: env.PARACOSM_STAFF_POSTS_WEBHOOK_URL,
      sessions: sessionStore,
      dbPath: resolve(env.APP_DIR || '.', 'data', 'staff-feed.db'),
    })
    : null;
  const runHistoryStore = options.runHistoryStore ?? resolveRunHistoryStore(env);
  /**
   * The session ids the session store holds; with no store, or a store that
   * cannot be read, none, since no replay link could be checked. Run
   * records are then listed without their session links, never refused.
   */
  /**
   * The ids among `ids` of the saved sessions a run record the scope reaches
   * links (its `sessionId`); null when the run history cannot tell. A record
   * that shares only the session's run key does not count: until its link is
   * written the Library reaches the replay through its own row, so a link
   * that never lands leaves the replay in reach.
   */
  const recordedSessions = async (ids: readonly string[], scope: RunScope | undefined): Promise<Set<string> | null> => {
    if (!sessionStore || !runHistoryStore.recordedFor || ids.length === 0) return ids.length === 0 ? new Set() : null;
    const held = await runHistoryStore.recordedFor({ sessionIds: ids, runKeys: [] }, scope);
    return new Set(ids.filter(id => held.sessionIds.has(id)));
  };
  /** The example runs of the session store, each summed up once (example-runs.ts). */
  const readExampleRuns = createExampleRunsReader();
  /** A saved session's summary, read once (example-runs.ts). */
  const summariseSessions = createSessionSummaries();
  const savedSessionIds = async (ids: readonly string[]): Promise<ReadonlySet<string>> => {
    if (!sessionStore) return new Set<string>();
    try {
      return await sessionStore.existingIds(ids);
    } catch (err) {
      console.warn('[sessions] could not read which sessions the store holds; run records go out without session links:', err);
      return new Set<string>();
    }
  };

  // The landing-page waitlist is closed (routes/waitlist.ts answers
  // 410), so the server leaves the signups it collected in
  // `${APP_DIR}/data/waitlist.db` alone and does not open the file.
  // PARACOSM_WAITLIST_STORE=1 opens an existing store at startup and
  // logs how many signups it holds, for the operator who is about to
  // mail them (`scripts/send-waitlist-broadcast.ts --dry-run` counts the
  // confirmed ones). Opening runs the store's own schema bootstrap;
  // no server code inserts, updates or deletes a signup.
  if (env.PARACOSM_WAITLIST_STORE === '1') {
    const waitlistDbPath = resolve(env.APP_DIR || '.', 'data', 'waitlist.db');
    if (existsSync(waitlistDbPath)) {
      createWaitlistStore({ dbPath: waitlistDbPath })
        .count()
        .then((n) => console.log(
          `  [waitlist] Opened waitlist store at ${waitlistDbPath} (${n} signup${n === 1 ? '' : 's'} stored; the route accepts no new ones)`,
        ))
        .catch((err) => console.log(`  [waitlist] Failed to read waitlist store: ${err}`));
    } else {
      console.log(`  [waitlist] No waitlist store at ${waitlistDbPath}; nothing to read`);
    }
  }

  // ── Cross-run schema-retry ring buffer ─────────────────────────────
  //
  // Each completed simulation contributes its `cost.schemaRetries`
  // payload to a rotating ring of the last N runs. The `/retry-stats`
  // endpoint aggregates the ring so operators can answer "is 0.1.228 on
  // Anthropic retrying too much on CommanderDecision?" without replaying
  // individual runs. Persisted to disk so a restart doesn't wipe the
  // telemetry. 100 entries ≈ 2-3 weeks of typical demo traffic.
  const RETRY_RING_MAX = 100;
  const retryRingPath = resolve(env.APP_DIR || '.', '.retry-stats.json');

  // File format v4:
  //   { version: 4, schemas, forges, caches, providerErrors }
  // Prior formats loaded for back-compat:
  //   v1 (bare JSON array) - pre-2026-04-18
  //   v2 (object with schemas + forges) - 2026-04-18 first half
  //   v3 (+ caches) - 2026-04-18 mid
  interface RetryRingFile {
    version: number;
    schemas: PerRunSchemaRetries[];
    forges: PerRunForgeStats[];
    caches: PerRunCacheStats[];
    providerErrors: PerRunProviderErrors[];
  }

  const {
    schemas: retryRing,
    forges: forgeRing,
    caches: cacheRing,
    providerErrors: providerErrorRing,
  } = ((): RetryRingFile => {
    try {
      if (existsSync(retryRingPath)) {
        const raw = readFileSync(retryRingPath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return { version: 4, schemas: parsed.slice(-RETRY_RING_MAX), forges: [], caches: [], providerErrors: [] };
        }
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.schemas)) {
          return {
            version: 4,
            schemas: parsed.schemas.slice(-RETRY_RING_MAX),
            forges: Array.isArray(parsed.forges) ? parsed.forges.slice(-RETRY_RING_MAX) : [],
            caches: Array.isArray(parsed.caches) ? parsed.caches.slice(-RETRY_RING_MAX) : [],
            providerErrors: Array.isArray(parsed.providerErrors)
              ? parsed.providerErrors.slice(-RETRY_RING_MAX)
              : [],
          };
        }
      }
    } catch { /* start empty on corrupt file */ }
    return { version: 4, schemas: [], forges: [], caches: [], providerErrors: [] };
  })();

  const persistRetryRing = () => {
    try {
      const payload: RetryRingFile = {
        version: 4,
        schemas: retryRing,
        forges: forgeRing,
        caches: cacheRing,
        providerErrors: providerErrorRing,
      };
      writeFileSync(retryRingPath, JSON.stringify(payload));
    } catch (err) { console.log(`  [retry-stats] persist failed: ${err}`); }
  };
  /**
   * Scan a run's event buffer back-to-front for the first event
   * whose `_cost` payload carries a `schemaRetries` field. That event
   * has the run's terminal per-schema rollup; earlier events have
   * partial counts. Push to the ring and persist.
   */
  const captureRetrySnapshot = (run: LiveRun) => {
    const eventBuffer = run.buffer;
    let capturedSchemas = false;
    let capturedForges = false;
    let capturedCaches = false;
    let capturedProviderErrors = false;
    const allCaptured = () => capturedSchemas && capturedForges && capturedCaches && capturedProviderErrors;
    for (let i = eventBuffer.length - 1; i >= 0 && !allCaptured(); i--) {
      const msg = eventBuffer[i];
      const dataLine = msg.split('\n').find(l => l.startsWith('data: '));
      if (!dataLine) continue;
      try {
        const payload = JSON.parse(dataLine.slice(6));
        const cost = payload?.data?._cost;
        if (!cost) continue;
        if (!capturedSchemas && cost.schemaRetries && typeof cost.schemaRetries === 'object') {
          retryRing.push(cost.schemaRetries as PerRunSchemaRetries);
          if (retryRing.length > RETRY_RING_MAX) {
            retryRing.splice(0, retryRing.length - RETRY_RING_MAX);
          }
          capturedSchemas = true;
        }
        if (!capturedForges && cost.forgeStats && typeof cost.forgeStats === 'object') {
          forgeRing.push(cost.forgeStats as PerRunForgeStats);
          if (forgeRing.length > RETRY_RING_MAX) {
            forgeRing.splice(0, forgeRing.length - RETRY_RING_MAX);
          }
          capturedForges = true;
        }
        if (!capturedCaches && cost.cacheStats && typeof cost.cacheStats === 'object') {
          cacheRing.push(cost.cacheStats as PerRunCacheStats);
          if (cacheRing.length > RETRY_RING_MAX) {
            cacheRing.splice(0, cacheRing.length - RETRY_RING_MAX);
          }
          capturedCaches = true;
        }
        if (!capturedProviderErrors && cost.providerErrors && typeof cost.providerErrors === 'object') {
          providerErrorRing.push(cost.providerErrors as PerRunProviderErrors);
          if (providerErrorRing.length > RETRY_RING_MAX) {
            providerErrorRing.splice(0, providerErrorRing.length - RETRY_RING_MAX);
          }
          capturedProviderErrors = true;
        }
      } catch { /* skip malformed buffer entries */ }
    }
    if (capturedSchemas || capturedForges || capturedCaches || capturedProviderErrors) {
      persistRetryRing();
    }
  };

  /**
   * Links a saved run's Library records (the RunRecords onArtifactPersist
   * inserted for it) to its saved session. A link that fails is written
   * with the run as still to do and tried again after 1, 5 and 30 seconds,
   * and at the next start, so the records get their replay link once the
   * run-history store answers. Never rejects.
   */
  const LINK_RETRY_DELAYS_MS = [1_000, 5_000, 30_000];
  /**
   * The saves whose session is not committed yet, and the Wipe All in
   * progress that deletes the saved sessions. Such a wipe waits for each
   * save in flight to commit before it deletes the sessions; a save whose
   * recording was still being read when it began is not committed, and a
   * save that starts during it waits for it to end and is not made for a
   * run it let go of (`runsWiped`); so no session the wipe deleted comes
   * back. A wipe that keeps the sessions changes no save, and neither does
   * a held run's eviction.
   */
  const savesCommitting = new Set<Promise<void>>();
  let wipeGeneration = 0;
  let wipeInProgress: Promise<void> | null = null;
  const runsWiped = new WeakSet<LiveRun>();
  const linkRetryTimers = new Set<ReturnType<typeof setTimeout>>();
  let linkRetriesStopped = false;
  const linkLibraryRecords = async (run: LiveRun, sessionId: string, attempt = 0): Promise<void> => {
    if (run.insertedRunIds.length === 0 || !runHistoryStore.linkSessionId) return;
    try {
      await runHistoryStore.linkSessionId([...run.insertedRunIds], sessionId);
      liveRuns.setPendingLink(run, null);
    } catch (error) {
      console.warn(`[run-history] linkSessionId failed for run ${run.key} (try ${attempt + 1}):`, error);
      liveRuns.setPendingLink(run, sessionId);
      const delay = LINK_RETRY_DELAYS_MS[attempt];
      if (delay === undefined || linkRetriesStopped) return;
      const timer = setTimeout(() => {
        linkRetryTimers.delete(timer);
        void linkLibraryRecords(run, sessionId, attempt + 1);
      }, delay);
      timer.unref?.();
      linkRetryTimers.add(timer);
    }
  };

  /**
   * Persist a run to the session ring when it completes cleanly. Called
   * from the run's broadcast on an `event: complete` frame. Silent no-op
   * when conditions aren't met. Errors are logged but never propagate: a
   * cache write failure must not fail the client-facing broadcast.
   */
  const autoSaveOnComplete = async (run: LiveRun) => {
    const broadcast = liveRuns.broadcastFor(run);
    // Every branch logs a single [sessions] line so production can see
    // in server stderr/stdout WHY a run did or did not make it into the
    // ring. Without these, a save silently failing on a writable-but-
    // locked SQLite file (container volume quirk) looked identical to
    // a clean save from outside.
    //
    // Each skip/outcome also fires a `sim_saved` SSE event so the
    // dashboard can surface "saved as <id>" / "save skipped: <reason>"
    // without the user having to SSH the server to find out why the
    // LOAD menu is still empty after a clean run.
    const emitSaveStatus = (status: 'saved' | 'skipped' | 'failed', detail: Record<string, unknown>) => {
      // Call broadcast directly so the client sees the status on the same
      // stream as the rest of the run. Status events are included in the
      // event buffer so a returning user (SSE reconnect + replay) still
      // sees whether the prior run saved.
      try { broadcast('sim_saved', { status, ...detail }); } catch { /* never fail the server on telemetry */ }
    };
    // A run whose save is decided, or in flight here, is not saved again: a
    // doubled `complete` returns here.
    if (run.saved || run.saving) {
      console.log('[sessions] auto-save skipped: already saved for this run');
      return;
    }
    /** The run will never be saved: says why, and lets go of its recording. */
    const skipForGood = (reason: string, detail: Record<string, unknown> = {}) => {
      liveRuns.settleSave(run);
      emitSaveStatus('skipped', { reason, ...detail });
    };
    // A digital-twin run is saved as any run is, under the gates below: a
    // twin that failed or that its provider stopped ends aborted or errored
    // and is not saved, and a twin its visitor replaced was dropped, so its
    // end never comes here. Its saved session holds its artifact in the
    // `result` frame the route wrote, and the dashboard opens it in the
    // twin's own view.
    if (!sessionStore) {
      // Not decided: a restart that opens the store saves the run.
      console.log('[sessions] auto-save skipped: session store not initialized');
      emitSaveStatus('skipped', { reason: 'store_not_initialized' });
      return;
    }
    if (run.aborted) {
      console.log('[sessions] auto-save skipped: run was aborted');
      skipForGood('run_aborted');
      return;
    }
    if (run.errored) {
      console.log('[sessions] auto-save skipped: run had sim_error events');
      skipForGood('run_errored');
      return;
    }
    if (run.buffer.length === 0 && run.spooled === 0) {
      console.log('[sessions] auto-save skipped: empty event buffer');
      skipForGood('empty_buffer');
      return;
    }

    // Completed actor-turns, each counted once, as the run broadcast them
    // (the buffer's trim does not lower the count). A frame that names no
    // actor or turn counts once by itself.
    const turnDoneCount = run.actorTurnsDone;
    if (turnDoneCount < AUTO_SAVE_MIN_TURNS) {
      console.log(`[sessions] auto-save skipped: turn_done count ${turnDoneCount} below AUTO_SAVE_MIN_TURNS (${AUTO_SAVE_MIN_TURNS})`);
      skipForGood('below_min_turns', { turnDoneCount, minTurns: AUTO_SAVE_MIN_TURNS });
      return;
    }

    // Full-completion gate: only cache runs that played every actor
    // through every turn they ran. A pair run of six turns reports 12
    // actor-turns, a run of 300 actors 1,800, and a fork from turn 4 of a
    // six-turn run 2 for its one actor; fewer means the run bailed early
    // (orchestrator timeout, watchdog disconnect, mid-run crash that did
    // not raise sim_error/sim_aborted) and the cached session would replay
    // a half-finished trajectory. The expected count is written with the
    // run, so the gate holds for a run read back after a restart; it is
    // null only for a run with no config (a Digital Twin run, or one
    // written before the count was).
    const expectedTurnDone = run.expectedActorTurns;
    if (expectedTurnDone !== null && expectedTurnDone > 0 && turnDoneCount < expectedTurnDone) {
      console.log(`[sessions] auto-save skipped: ${turnDoneCount} actor-turns completed, below the ${expectedTurnDone} expected — partial run`);
      skipForGood('partial_completion', {
        turnDoneCount,
        expectedTurnDone,
        ...(run.config ? { actors: run.config.actors.length, turns: run.config.turns } : {}),
      });
      return;
    }

    // Claim the save BEFORE the first await so a synchronous double
    // `complete` broadcast doesn't race past the guard above. The save is
    // decided only once it commits: a server stopped before then saves the
    // run after its restart, under the run's key, so it is saved once.
    liveRuns.beginSave(run);
    try {
      if (wipeInProgress) {
        await wipeInProgress;
        // The wipe deleted the saved sessions and let go of this run.
        if (runsWiped.has(run)) {
          console.log(`[sessions] auto-save skipped: a Wipe All let go of run ${run.key} before its save`);
          skipForGood('wiped');
          return;
        }
      }
      const generation = wipeGeneration;
      let releaseCommit: () => void = () => {};
      const commit = new Promise<void>(resolve => { releaseCommit = () => resolve(); });
      savesCommitting.add(commit);
      let events!: TimestampedEvent[];
      let result!: { id: string; evictedId?: string };
      try {
        // Every frame the run broadcast: the frames its live buffer trimmed
        // are read back once, from the run's recording file, so the trim never
        // shortens the saved session.
        const recording = await runRecording(run);
        if (!recording) {
          console.log(`[sessions] auto-save skipped: the recording of run ${run.key} is not whole`);
          skipForGood('recording_incomplete');
          return;
        }
        if (generation !== wipeGeneration) {
          console.log(`[sessions] auto-save skipped: a Wipe All began while run ${run.key} was being saved`);
          skipForGood('wiped');
          return;
        }
        const now = Date.now();
        events = recording.frames.map((sse, i) => ({
          ts: recording.timestamps[i] || now,
          sse,
        }));
        // Each actor's final artifact cost, once each, and the verdict's,
        // summed; the title call below is the server's own and is not
        // counted. A run with no artifact costs (a runner that hands none
        // back) takes the cost its frames carry.
        const totalCostUSD = runCostUSD(run.artifactCosts);
        const override = {
          provenance: run.provenance,
          ...(totalCostUSD === undefined ? {} : { totalCostUSD }),
          ...(run.baselineOf === null ? {} : { baselineOf: run.baselineOf }),
        };
        result = await sessionStore.saveSession(events, override, { owner: sessionOwner(run.visitorId), runKey: run.key });
      } finally {
        savesCommitting.delete(commit);
        releaseCommit();
      }
      // The Library link is written as still to do with the decision, before
      // any await, so a server stopped during the count or the first link
      // links the records at its next start; the link clears it once written.
      liveRuns.settleSave(run, { sessionId: result.id, linkPending: run.insertedRunIds.length > 0 && Boolean(runHistoryStore.linkSessionId) });
      // The row count is for the log line and the status alone: a store
      // that cannot count once the save committed still reports the save,
      // links the run's Library records and titles it.
      let storeCount: number | null = null;
      try {
        storeCount = await sessionStore.count();
      } catch (err) {
        console.warn(`[sessions] saved run ${result.id}, but could not count the saved runs:`, err);
      }
      console.log(`[sessions] auto-saved run ${result.id}: ${events.length} events, ${turnDoneCount} actor-turns (store count: ${storeCount ?? 'unknown'})`);
      // The session is committed and listed, so its page is told now, not
      // once the Library link answers.
      emitSaveStatus('saved', {
        id: result.id,
        evictedId: result.evictedId,
        eventCount: events.length,
        turnCount: turnDoneCount,
        ...(storeCount !== null ? { totalStored: storeCount } : {}),
      });
      // Backfill session_id onto every RunRecord that onArtifactPersist
      // inserted for this broadcast. A link failure does not abort the save:
      // the run is already in the session store and replayable by
      // sessionId, and the link is tried again (linkLibraryRecords).
      await linkLibraryRecords(run, result.id);
      // Title-generation pipeline: fire-and-forget nano-tier LLM call
      // off the save hot path. A failed / slow title call must not
      // block the broadcast pipeline, so the promise is intentionally
      // unawaited. Emits a second `sim_saved` event when the title
      // lands so the dashboard can patch its in-memory session list
      // without a round-trip to /sessions.
      // A digital twin's saved run is named by its subject and its change,
      // which its row holds: no model is asked for a title, so keeping a
      // twin costs no call.
      if (run.kind === 'intervention') return;
      // A run read back after a restart holds no config, so the key that
      // paid for it is gone: it gets no title from a model, since the call
      // would bill the host's key or reach a provider the visitor did not
      // pick.
      if (run.config === null) {
        console.log(`[sessions] saved run ${result.id} gets no title: the key that paid for it is gone after a restart`);
        return;
      }
      // The title call bills whoever pays for the run: the run's own key
      // when the request brought one (the provider that key belongs to, as
      // each leader's run picks it), the environment's key on a host-paid
      // run, where no key is passed.
      const titleCredentials = { apiKey: run.config?.apiKey, anthropicKey: run.config?.anthropicKey };
      const titleProvider = resolveProviderFromCredentials(run.config?.provider, titleCredentials, 'openai');
      const titleApiKey = apiKeyForProvider(titleProvider, titleCredentials);
      // A run on a provider other than OpenAI and Anthropic (a model on this
      // machine), or at an address of its own (an OpenAI-compatible server
      // on this machine), is titled with its own model at its own address.
      const titleOnRunModel = run.config && run.config.provider === titleProvider && (!hasKeyField(titleProvider) || !!run.config.baseUrl);
      const titleModel = titleOnRunModel ? run.config!.models.agentReactions ?? run.config!.models.commander : undefined;
      const titleBaseUrl = titleOnRunModel ? run.config!.baseUrl : undefined;
      const store = sessionStore; // non-null inside this closure
      void generateSessionTitle(events, titleProvider, runGenerateText, titleModel, titleApiKey, run.config?.stayOnProvider === true, titleBaseUrl).then(async (title) => {
        if (!title) return;
        try {
          await store.updateTitle(result.id, title);
          console.log(`[sessions] titled run ${result.id}: ${JSON.stringify(title)}`);
          try {
            broadcast('sim_saved', {
              status: 'titled',
              id: result.id,
              title,
            });
          } catch { /* broadcast failure must not crash the title pipeline */ }
        } catch (err) {
          console.warn('[sessions] title update failed:', err);
        }
      });
    } catch (err) {
      // Not decided: the run stays unsaved, so a restart saves it.
      liveRuns.abandonSave(run);
      const message = err instanceof Error ? err.message : String(err);
      console.warn('[sessions] auto-save failed:', err);
      emitSaveStatus('failed', { error: message });
    }
  };

  const startSimulations = options.runPairSimulations ?? runPairSimulations;
  const startFork = options.runForkSimulation ?? runForkSimulation;
  const startBatch = options.runBatchSimulations ?? runBatchSimulations;

  const runGenerateText = options.generateText ?? (async args => {
    const { generateText } = await import('@framers/agentos');
    return generateText(args as any);
  });
  const runCompileScenario = options.compileScenario ?? (async (scenarioJson, compileOptions) => {
    const { compileScenario } = await import('../engine/compiler/index.js');
    return compileScenario(scenarioJson, compileOptions as any);
  });

  const corsHeaders: Record<string, string> = {
    'Access-Control-Allow-Origin': '*',
  };

  /**
   * Answers a request the hosted model policy refuses (hosted-model-policy.ts):
   * a host-paid request on a hosted demo whose host holds no OpenAI key.
   */
  const writeHostedRefusal = (res: ServerResponse, refusal: { status: number; error: string }, code?: string): void => {
    res.writeHead(refusal.status, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({ error: refusal.error, ...(code ? { code } : {}) }));
  };

  const writeCrossSiteRefusal = (res: ServerResponse): void => {
    console.warn("[origin] refused a request from another site on the host's keys");
    res.writeHead(403, { 'Content-Type': 'application/json', ...corsHeaders });
    res.end(JSON.stringify({
      error: 'cross_site_refused',
      message: "This request came from a page on another site. The hosted demo takes it from its own pages, or on /setup, /compile and /chat with the caller's own provider key (on /compile, and no seed the host's search or scraping keys would read).",
    }));
  };

  const writeLocalRefusal = (res: ServerResponse, logLine: string): void => {
    console.warn(logLine);
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      error: 'cross_site_refused',
      message: 'This local server answers requests from its own pages and from localhost only, sent to a loopback name, its address, the name HOST gives or a name PARACOSM_ALLOWED_HOSTS lists.',
    }));
  };

  /** Answers a run the server has no room for: 503 with the run cap. Nothing has been charged to the caller. */
  const writeRunCapacityRefusal = (res: ServerResponse, err: RunCapacityError): void => {
    res.writeHead(503, {
      'Content-Type': 'application/json',
      'Retry-After': String(RUN_CAPACITY_RETRY_AFTER_SECONDS),
      ...corsHeaders,
    });
    res.end(JSON.stringify(err.body()));
  };

  /** Whether a buffered `complete` frame says the run was stopped before its end. */
  const completeFrameAborted = (frame: string): boolean => {
    const data = frame.split('\n').find(line => line.startsWith('data: '));
    if (!data) return false;
    try {
      return (JSON.parse(data.slice('data: '.length)) as { aborted?: unknown })?.aborted === true;
    } catch {
      return false;
    }
  };

  /** The run a request names with `?run=<key>`, or null when it names none. */
  const namedRunKey = (url: string | undefined): string | null => {
    if (!url || !url.includes('?')) return null;
    try {
      const key = new URL(url, 'http://localhost').searchParams.get('run');
      return key && key.length > 0 ? key : null;
    } catch {
      return null;
    }
  };

  const writeUnknownRun = (res: ServerResponse, key: string): void => {
    res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders, ...PER_VISITOR_HEADERS });
    res.end(JSON.stringify({ error: `Unknown run: ${key}` }));
  };

  /**
   * What the consent bar on the page a request gets is given: the analytics
   * ids (the option, or the dashboard build's site-analytics.json, read per
   * page as the landing page is), whether the request sent a privacy signal,
   * and the version its asset addresses carry.
   */
  const analyticsPage = (req: IncomingMessage, path: string, missingKind?: 'page' | 'docs') => ({
    ids: options.siteAnalyticsIds
      ? parseSiteAnalyticsIds(options.siteAnalyticsIds)
      : readSiteAnalyticsIds(resolve(__dirname, '../dashboard/dist')),
    signal: sendsPrivacySignal(req),
    path,
    missingKind,
    posthog: env.PARACOSM_POSTHOG_KEY?.trim(),
    assetVersion: PARACOSM_VERSION,
  });

  /**
   * GET /admin-config's answer: what the server is, its caps, its providers
   * and which keys its environment holds. The dashboard's page carries it too
   * (dashboardKnown).
   */
  const adminConfigAnswer = (req: IncomingMessage) => {
    // Hosted-demo flag: when true, env-only API keys belong to the
    // host (not the end user), so the dashboard treats env presence as
    // "host is paying" and surfaces demo-mode UX (hidden model picker,
    // rate-limit notice). Local dev leaves this unset and the picker
    // becomes visible whenever any LLM key is configured.
    const hostedDemo = serverMode === 'hosted_demo';
    // Expose the effective demo caps so the Settings UI can show
    // accurate `demo:N` lock labels without hardcoding the number
    // in the client. Lets operators flip the env var + pm2 restart
    // and the UI updates on the next page load without a redeploy.
    return {
      adminWrite,
      hostedDemo,
      serverMode,
      visitorKeyIdleMinutes,
      demoCaps: {
        maxTurns: DEMO_EXECUTION.maxTurns,
        maxPopulation: DEMO_EXECUTION.maxPopulation,
        maxActiveDepartments: DEMO_EXECUTION.maxActiveDepartments,
        ...(hostedDemo ? { maxActors: DEMO_EXECUTION.maxActors } : {}),
      },
      ...(hostedDemo ? {
        run: { minActors: MIN_SIMULATION_ACTORS, maxActors: MAX_SIMULATION_ACTORS, maxTurns: MAX_SIMULATION_TURNS },
        batch: { maxConcurrency: defaultBatchConcurrency },
        compile: { maxSearches: HOSTED_COMPILE_MAX_SEARCHES },
      } : {}),
      memoryScenarios: [...(ownMemoryScenarios(req)?.keys() ?? [])],
      // The providers Settings lists: AgentOS's text providers, each with
      // whether it runs on this machine and the variables its key and
      // address are read from. The hosted demo lists only the two it runs
      // on (OpenAI and Anthropic); a dashboard on this computer lists them
      // all, Ollama among them.
      providers: providerChoices()
        .filter(choice => !hostedDemo || hasKeyField(choice.id))
        .map(choice => ({
          ...choice,
          ...(choice.keyEnv ? { keySet: !!normalizeCredential(env[choice.keyEnv]) } : {}),
          // Whether an address is named there, never the address.
          ...(choice.urlEnv ? { urlSet: !!env[choice.urlEnv]?.trim() } : {}),
        })),
      keys: {
        openai: !!env.OPENAI_API_KEY,
        anthropic: !!env.ANTHROPIC_API_KEY,
        serper: !!env.SERPER_API_KEY,
        firecrawl: !!env.FIRECRAWL_API_KEY,
        tavily: !!env.TAVILY_API_KEY,
        brave: !!env.BRAVE_API_KEY,
        cohere: !!env.COHERE_API_KEY,
      },
    };
  };

  /**
   * GET /rate-limit's answer: this address's free runs, compiles and chat
   * messages left, read without spending one. `fromPage` says the site's own
   * page asks, whose limits are the address's own.
   */
  const rateLimitAnswer = (req: IncomingMessage, fromPage: boolean) => {
    const clientIp = IpRateLimiter.getIp(req, clientIpHeader);
    if (!rateLimiter) return { unlimited: true, ip: clientIp };
    const status = rateLimiter.check(clientIp, fromPage);
    const compile = rateLimiter.checkCompile(clientIp, fromPage);
    // The hour's chat messages of this address, so Chat can say them before the first question.
    const chat = rateLimiter.checkChat(clientIp);
    return {
      ip: clientIp,
      ...status,
      resetAtISO: new Date(status.resetAt).toISOString(),
      chat: {
        limit: chat.limit,
        remaining: chat.remaining,
        resetAt: chat.resetAt,
        ...(chat.scope ? { scope: chat.scope } : {}),
      },
      ...(serverMode === 'hosted_demo' ? {
        turns: DEMO_EXECUTION.maxTurns,
        provider: DEMO_PROVIDER,
        models: hostedRunModels(),
        compile: {
          remaining: compile.remaining,
          limit: compile.limit,
          resetAt: compile.resetAt,
          ...(compile.scope ? { scope: compile.scope } : {}),
        },
      } : {}),
    };
  };

  /** Whether this server answers the run-history routes: by its flag, and without one everywhere but on the hosted demo. */
  const runHistoryRoutesOn = (): boolean => {
    const flag = (env.PARACOSM_ENABLE_RUN_HISTORY_ROUTES ?? '').toLowerCase();
    return flag === 'true' || (flag !== 'false' && serverMode !== 'hosted_demo');
  };

  /**
   * GET /sessions' answer from `store`: the saved runs this visitor's list
   * holds, newest first, each with whether a run record links it.
   */
  const sessionsAnswer = async (req: IncomingMessage, store: NonNullable<typeof sessionStore>) => {
    // On the hosted demo a visitor's list holds their own saved runs and
    // the sessions an admin saved; a local server lists every session.
    const sessions = await store.listSessions(
      serverMode === 'hosted_demo' ? { owner: sessionOwner(readVisitorId(req)) } : undefined,
    );
    // Whether a run record links each session (by the session's id):
    // the Library lists a saved replay no record links as a row of its
    // own, and the rest through their records. A server that keeps
    // its run history private lists no record to a visitor, so there
    // every saved replay is a row of its own.
    const recorded = runHistoryRoutesOn()
      ? await recordedSessions(sessions.map(meta => meta.id), runScopeFor(req)).catch(() => null)
      : new Set<string>();
    // A saved replay no record holds carries how it ended and its line,
    // read once from its frames, since the Library lists it as a row.
    const unrecorded = recorded ? sessions.filter(meta => !meta.pinned && !recorded.has(meta.id)).map(meta => meta.id) : [];
    const summaries = unrecorded.length > 0 ? await summariseSessions(store, unrecorded).catch(() => new Map()) : new Map();
    // It carries its launch's key too, as a run record's row does: the
    // Library knows the copy its browser keeps of the run by it, so a
    // delete takes that copy as well.
    const launches = unrecorded.length > 0 ? await store.runKeysOf(unrecorded).catch(() => new Map<string, string>()) : new Map<string, string>();
    const answer = recorded ? sessions.map(meta => {
      const summary = summaries.get(meta.id);
      const launchKey = launches.get(meta.id);
      return {
        ...meta,
        recorded: recorded.has(meta.id),
        ...(launchKey !== undefined ? { launchKey } : {}),
        ...(summary ? {
          outcome: summary.outcome,
          trajectory: summary.trajectory,
          ...(meta.turnCount === undefined && summary.turns !== undefined ? { turnCount: summary.turns } : {}),
          ...(meta.totalCostUSD === undefined && summary.costUSD !== undefined ? { totalCostUSD: summary.costUSD } : {}),
        } : {}),
      };
    }) : sessions;
    return { sessions: answer };
  };

  /**
   * GET /scenarios/mine's answer: the scenarios this visitor saved (POST
   * /scenario/store) and their Studio preparations, each once, newest edit
   * first. A request with no visitor cookie owns none.
   */
  const mineAnswer = (req: IncomingMessage) => {
    const visitorId = readVisitorId(req);
    interface MineRow { id: string; name: string; draft: boolean; prepared: boolean; savedAt?: string; preparedAt?: string; grounded?: boolean; revision?: string; editedAt: number }
    const rows = new Map<string, MineRow>();
    if (visitorId !== ANONYMOUS_VISITOR) {
      for (const [id, held] of ownMemoryScenarios(req) ?? new Map<string, MemoryScenario>()) {
        const labels = isJsonObject(held.scenario) && isJsonObject(held.scenario.labels) ? held.scenario.labels : {};
        const name = typeof labels.name === 'string' && labels.name.length > 0 ? labels.name : id;
        rows.set(id, { id, name, draft: true, prepared: false, savedAt: new Date(held.savedAt).toISOString(), editedAt: held.savedAt });
      }
      for (const [id, maker] of studioMakers) {
        const entry = customScenarioCatalog.get(id);
        if (maker !== visitorId || !entry) continue;
        const prepared = preparedSources.get(id);
        const preparedAt = prepared?.preparedAt ?? compiledEntryInfo.get(id)?.enteredAt ?? 0;
        const row = rows.get(id) ?? { id, name: entry.scenario.labels?.name || id, draft: false, prepared: false, editedAt: 0 };
        rows.set(id, {
          ...row,
          prepared: true,
          preparedAt: new Date(preparedAt).toISOString(),
          ...(prepared?.grounded ? { grounded: true } : {}),
          // Which preparation of the id this is, as the `complete` event of POST /compile named it.
          ...(prepared ? { revision: prepared.revision } : {}),
          editedAt: Math.max(row.editedAt, preparedAt),
        });
      }
    }
    const scenarios = [...rows.values()]
      .sort((a, b) => b.editedAt - a.editedAt)
      .map(({ editedAt: _editedAt, ...row }) => row);
    return {
      visitor: visitorId !== ANONYMOUS_VISITOR,
      limit: MEMORY_SCENARIOS_PER_VISITOR,
      drafts: scenarios.filter(row => row.draft).length,
      scenarios,
    };
  };

  /**
   * What the dashboard's page for `url` can say before its script runs
   * (dashboardPageHtml): the first reads every tab makes, those the opening
   * tab adds, and whether the server holds a run for this visitor. An answer
   * that is not ready at once is left out, and the page asks for it itself:
   * the page never waits on one. With PARACOSM_PAGE_ANSWERS=off the page
   * carries none and asks each route, as the browser tests that lay their own
   * answers over those routes need it to.
   */
  const pageAnswers = env.PARACOSM_PAGE_ANSWERS !== 'off';
  const dashboardKnown = async (req: IncomingMessage, url: URL): Promise<DashboardKnown> => {
    if (!pageAnswers) return { answers: {} };
    const answers: Record<string, unknown> = {
      '/admin-config': adminConfigAnswer(req),
      '/rate-limit': rateLimitAnswer(req, true),
    };
    const resolved = resolveRequestScenario(req);
    if ('scenario' in resolved) answers['/scenario'] = projectScenarioForClient(resolved.scenario);
    if (openingTab(url) === 'studio') answers['/scenarios/mine'] = mineAnswer(req);
    const known: DashboardKnown = { answers };
    const sessions = sessionStore ? await soon(sessionsAnswer(req, sessionStore)) : undefined;
    if (sessions) {
      answers['/sessions'] = sessions;
      const rows: ReadonlyArray<{ id: string; pinned?: boolean; kind?: string; leaders?: readonly string[] }> = sessions.sessions;
      known.last = rows.some(row => !row.pinned);
      // As the dashboard tells them apart (opensAnotherPage in components/sim/WatchPlaceholder.tsx).
      const saved = rows.find(row => row.id === url.searchParams.get('replay'));
      known.other = saved?.kind === 'digital-twin' || (saved?.leaders?.length ?? 0) > 2;
    }
    // An address that names a run follows that run, which only its stream can answer for.
    if (url.searchParams.has('run')) return known;
    liveRuns.sweep();
    return { ...known, run: liveRuns.watched(readVisitorId(req)) !== undefined };
  };

  function sendMissingPage(req: IncomingMessage, res: ServerResponse, kind: 'page' | 'docs'): void {
    const destination = req.headers['sec-fetch-dest'];
    const accept = req.headers.accept;
    const document = destination === 'document' || destination === 'iframe'
      || (!destination && accept?.toLowerCase().includes('text/html'));
    res.setHeader('Vary', 'Accept, Sec-Fetch-Dest');
    if ((req.method !== 'GET' && req.method !== 'HEAD') || !document) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const html = missingPageHtml(PARACOSM_VERSION);
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(siteAnalytics ? withSiteAnalytics(html, analyticsPage(req, '/404', kind)) : html);
  }

  /** Whether a path names an API docs page TypeDoc built, inside docs/api. */
  const isDocsPage = (pathname: string): boolean => {
    const docsDir = resolve(__dirname, '..', '..', 'docs', 'api');
    const filePath = resolve(docsDir, pathname.replace(/^\/docs\//, ''));
    if (!filePath.startsWith(docsDir + sep)) return false;
    try {
      return statSync(filePath).isFile();
    } catch {
      return false;
    }
  };

  /**
   * POST /api/event forwards one page view or approved dashboard event
   * to the shared Plausible instance under its public page, with nothing of
   * the referring page, and with the visitor's full User-Agent header and
   * one address, as its events API asks. A request from another site, one that
   * sends a privacy signal, a path that is no page of the site, or any event
   * to a hosted demo that is not the site itself (countEventUrl) is
   * answered 204 and forwards nothing. Past COUNT_EVENTS_PER_MINUTE from one
   * address (an IPv6 address by its /64), or COUNT_FORWARDS_AT_ONCE forwards
   * open, it answers 429 and forwards nothing.
   */
  const handleCountEvent = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (req.method !== 'POST') {
      res.writeHead(405, { Allow: 'POST', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    if (fromAnotherSite(req, allowedOrigins) || sendsPrivacySignal(req)) {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    let event: ReturnType<typeof countedEvent>;
    try {
      event = countedEvent(await readBody(req, 4096), isDocsPage);
    } catch (error) {
      // The answer names the refusal alone, never the error's text.
      const tooLarge = error instanceof RequestBodyTooLargeError;
      res.writeHead(tooLarge ? 413 : 400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: tooLarge ? 'body_too_large' : 'invalid_event' }));
      return;
    }
    if (event === 'unlisted') {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
    if (!event || !userAgent) {
      res.writeHead(400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ error: 'invalid_event' }));
      return;
    }
    if (countEventUrl === null) {
      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }
    const { limitKey, address } = countAddresses(req, clientIpHeader);
    if (countForwardsOpen >= COUNT_FORWARDS_AT_ONCE || !countEventLimit.take(limitKey)) {
      res.writeHead(429, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '60' });
      res.end(JSON.stringify({ error: 'too_many_events' }));
      return;
    }
    countForwardsOpen += 1;
    let accepted = false;
    try {
      accepted = await forwardCountEvent(countEventUrl, event, { userAgent, address });
    } finally {
      countForwardsOpen -= 1;
    }
    if (!accepted && Date.now() - countForwardWarnedAt > 60_000) {
      countForwardWarnedAt = Date.now();
      console.warn('  [analytics] The Plausible instance did not accept an event; further failures this minute are not logged.');
    }
    res.writeHead(accepted ? 202 : 502, { 'Cache-Control': 'no-store' });
    res.end();
  };

  const handleRequest = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    if (serverMode === 'local_demo' && !localHostKnown(req.headers.host, env.HOST ?? '', allowedHosts)) {
      writeLocalRefusal(res, '[host] refused a request sent to a name this local server does not answer');
      return;
    }

    // CORS preflight for browser-based requests across the public API.
    // DELETE is in the allow-list because /admin/scenarios/:id is a
    // cross-origin candidate for the embedded landing-page demos;
    // X-Admin-Token sits next to Content-Type so admin-gated routes
    // can pass their token through preflight without the browser
    // refusing the actual DELETE.
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token',
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return;
    }

    // A local server answers its own pages and other local ports alone: a
    // request a browser sends from a page on another site carries that
    // site's Origin, and is refused before any route reads or spends.
    if (serverMode === 'local_demo' && !localOriginAllowed(req, env.HOST ?? '', allowedHosts)) {
      writeLocalRefusal(res, '[origin] refused a request from another site on a local server');
      return;
    }

    if (serverMode === 'hosted_demo' && req.method === 'POST' &&
        (req.url?.startsWith('/api/quickstart/') || req.url === '/scenario/switch' || req.url === '/forget-keys' || req.url === '/chat/forget') &&
        fromAnotherSite(req, allowedOrigins)) {
      writeCrossSiteRefusal(res);
      return;
    }

    // A path whose percent escapes do not decode names no route.
    if (!pathDecodes(req.url)) {
      res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
      res.end(JSON.stringify({ error: 'invalid_path', message: 'The path holds a percent escape that does not decode.' }));
      return;
    }

    // The consent bar's page views, on the hosted demo only.
    if (siteAnalytics && (req.url ?? '').split('?')[0] === '/api/event') {
      await handleCountEvent(req, res);
      return;
    }

    if (handlePublicDemoRoute(serverMode, req, res, corsHeaders, adminWrite && adminToken.length > 0)) {
      return;
    }
    // The platform API mode serves /api/v1 to holders of the admin
    // credential alone (requireAdminToken: 403 without ADMIN_WRITE, 503
    // without ADMIN_TOKEN, 401 without a matching X-Admin-Token), in every
    // form of request target that reaches one (namesPlatformApiRoute).
    if (serverMode === 'platform_api' && namesPlatformApiRoute(req.url) && !requireAdminToken(req, res)) {
      return;
    }
    const paracosmRoutesEnabled = runHistoryRoutesOn();
    // On the hosted demo a run-history answer is its caller's own, so no
    // shared cache in front of the server may keep one.
    const perVisitorRunHistory = serverMode === 'hosted_demo' && paracosmRoutesEnabled;

    // Bundle + Library-import handlers run BEFORE handlePlatformApiRoute
    // because that handler's "unknown_platform_route" 404 fires for any
    // /api/v1/* path it doesn't recognize — including these. Without
    // this ordering the Compare modal showed
    // 'Failed to load bundle: HTTP 404 unknown_platform_route' on every
    // bundle fetch, even though a perfectly good bundle handler lived
    // 30 lines further down.
    if (paracosmRoutesEnabled && req.url === '/api/v1/library/import' && req.method === 'POST') {
      if (perVisitorRunHistory) sendPerVisitor(res);
      if (!runHistoryStore) {
        res.writeHead(503, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'Run-history store disabled' }));
        return;
      }
      try {
        const body = JSON.parse(await readBody(req, maxRequestBodyBytes));
        const { handleLibraryImport } = await import('./routes/library-import.js');
        const address = IpRateLimiter.getIp(req, clientIpHeader);
        // An imported run belongs to the visitor who imports it, as a run
        // they start does: on the hosted demo a caller that sent no cookie
        // gets a visitor id of its own with the answer (runVisitorFor).
        const { visitorId: importVisitorId, setCookie: importSetCookie } = runVisitorFor(req);
        const importOwner = sessionOwner(importVisitorId);
        if (importSetCookie) res.setHeader('Set-Cookie', importSetCookie);
        await handleLibraryImport(req, res, body, {
          runHistoryStore,
          sourceMode: serverMode,
          runsDir,
          admitNewRun: () => admitImport(address),
          owner: importOwner,
          runScope: runScopeFor(req) ? { owner: importOwner } : undefined,
        });
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    // GET /api/v1/runs/held?keys=k1,k2: which of the launch keys the server
    // holds for this caller, as a run record or a saved replay. The Library
    // asks it of the runs its browser keeps, so a run the server holds is
    // one row, and a run kept in the browser only stands in its own group.
    if (paracosmRoutesEnabled && req.method === 'GET' && (req.url === '/api/v1/runs/held' || req.url?.startsWith('/api/v1/runs/held?'))) {
      if (perVisitorRunHistory) sendPerVisitor(res);
      try {
        const keys = (new URL(req.url, 'http://localhost').searchParams.get('keys') ?? '')
          .split(',').map(key => key.trim()).filter(key => /^[A-Za-z0-9_.:-]{1,120}$/.test(key)).slice(0, 50);
        const scope = runScopeFor(req);
        const recordedKeys = keys.length > 0 && runHistoryStore.recordedFor
          ? (await runHistoryStore.recordedFor({ runKeys: keys }, scope)).runKeys : new Set<string>();
        const savedKeys = keys.length > 0 && sessionStore
          // The saved sessions the same scope reaches: every one, or the caller's own (none for a caller with no visitor).
          ? await sessionStore.heldRunKeys(keys, scope === undefined ? undefined : scope.owner ?? '\u0000no-visitor')
          : new Set<string>();
        res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ held: keys.filter(key => recordedKeys.has(key) || savedKeys.has(key)) }));
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    // DELETE /api/v1/runs/by-key/:runKey: one run deleted whole, after its
    // question in Library: every leader record under its run key, each
    // record's file in the runs folder, and the saved replay they share,
    // unless an admin pinned it. Who may delete is set by the server's
    // mode: on the hosted demo the browser that made the run (its cookie's
    // owner key) or the admin token; on a local server, which is one
    // person's, every run; under the platform API the admin token, as every
    // /api/v1 route there asks. A key no record holds names a saved replay
    // no record holds, which goes the same way. Anything out of reach is
    // answered as a run that is not there, and nothing is deleted. A run
    // still running or saving answers 409 `run_in_progress`; a store that
    // cannot delete records answers 501 `delete_not_supported` before
    // anything goes; a file or a replay that would not go answers 500
    // `delete_failed`, the records kept so the same delete can finish it.
    if (paracosmRoutesEnabled && req.method === 'DELETE' && req.url?.startsWith('/api/v1/runs/by-key/')) {
      if (perVisitorRunHistory) sendPerVisitor(res);
      try {
        const runKey = decodeURIComponent(new URL(req.url, 'http://localhost').pathname.slice('/api/v1/runs/by-key/'.length));
        const scope = runScopeFor(req);
        // The owner key a saved session must be under: none to check when the scope reaches every run.
        const owner = scope === undefined ? undefined : scope.owner ?? '\u0000no-visitor';
        const notFound = () => {
          res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ error: 'not_found', runKey }));
        };
        // Any key the list can name (a run key, a leader record's id from an
        // old link, a saved replay's id, an imported run's own id); never one
        // with a control character.
        if (runKey.length === 0 || runKey.length > 500 || /[\u0000-\u001f\u007f]/.test(runKey)) return notFound();
        // A run the server still holds in memory that has ended and settled
        // its save: a delete cannot race it, and it is let go with its run.
        const settled = (run: LiveRun): boolean =>
          !run.inFlight && !run.saving && run.pendingLink === null && !liveRuns.finishedUnsaved().includes(run);
        const inProgress = () => {
          res.writeHead(409, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ error: 'run_in_progress', runKey }));
        };
        // The run's records, read before anything goes: its replay and its
        // files are removed first and its records last, so a delete that
        // stops part way leaves the records that name what is left, and the
        // same delete again finishes it.
        const named = await runHistoryStore.listRuns({ runKey, scope, limit: 10_000 });
        const groupKey = named[0] ? named[0].bundleId ?? named[0].runId : null;
        if (groupKey !== null) {
          // A store that holds the records but cannot delete them leaves the
          // run whole: its replay and its files go only when its records can.
          const deleteRecords = runHistoryStore.deleteRunsByKey?.bind(runHistoryStore);
          if (!deleteRecords) {
            res.writeHead(501, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify({ error: 'delete_not_supported', runKey }));
            return;
          }
          const records = await runHistoryStore.listRuns({ runKey: groupKey, scope, limit: 10_000 });
          // A run is deleted whole or not at all: a record out of the caller's reach keeps every record.
          if (scope !== undefined && (await runHistoryStore.listRuns({ runKey: groupKey, limit: 10_000 })).length !== records.length) return notFound();
          // A run still running, or whose save is under way, would write its
          // records or its replay back after the delete: it waits until it ends.
          const launchKeys = [...new Set(records.map(record => record.runKey).filter((key): key is string => Boolean(key)))];
          if (launchKeys.some(key => {
            const run = liveRuns.get(key);
            return run !== undefined && !settled(run);
          })) return inProgress();
          // The files to remove, each checked before anything goes: a check
          // the file system could not make stops the delete with nothing gone.
          const removable: string[] = [];
          for (const record of records) {
            const file = record.artifactPath ? await removableRunFile(record.artifactPath, runsDir) : null;
            if (file) removable.push(file);
          }
          let sessions = 0;
          if (sessionStore) {
            const linked = new Set(records.map(record => record.sessionId).filter((id): id is string => Boolean(id)));
            for (const id of await sessionStore.idsForRunKeys(launchKeys)) linked.add(id);
            for (const id of linked) if (await sessionStore.deleteSession(id, owner)) sessions += 1;
          }
          let files = 0;
          for (const file of removable) {
            try {
              await unlink(file);
              files += 1;
            } catch (err) {
              // A file that would not go keeps the records, so the delete can be asked again.
              if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
            }
          }
          const deleted = await deleteRecords(groupKey, scope);
          // The run as the server still holds it in memory goes too, so
          // /results?run= and /events?run= no longer answer with it; its
          // viewers are told it is cleared. Its state is read again here:
          // only a run that has ended and settled its save is let go.
          for (const key of launchKeys) {
            const run = liveRuns.get(key);
            if (run && settled(run)) liveRuns.clear(run, 'deleted');
          }
          res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ deleted: { records: deleted?.length ?? 0, files, sessions } }));
          return;
        }
        // A key no record holds names a saved replay no record holds (a
        // server whose run history is off, or a record that failed to go
        // in), and the run it was saved from, while the server holds it in
        // memory: that run waits until it settles, and goes with its replay.
        if (!sessionStore) return notFound();
        const replayLaunch = (await sessionStore.runKeysOf([runKey])).get(runKey);
        const replayRun = replayLaunch !== undefined ? liveRuns.get(replayLaunch) : undefined;
        if (replayLaunch !== undefined && replayRun !== undefined && !settled(replayRun)
          && (await sessionStore.heldRunKeys([replayLaunch], owner)).has(replayLaunch)) return inProgress();
        if (!await sessionStore.deleteSession(runKey, owner)) return notFound();
        const replayRunNow = replayLaunch !== undefined ? liveRuns.get(replayLaunch) : undefined;
        if (replayRunNow && settled(replayRunNow)) liveRuns.clear(replayRunNow, 'deleted');
        res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ deleted: { records: 0, files: 0, sessions: 1 } }));
      } catch (err) {
        // A store or a file that failed: the caller learns the delete did
        // not finish, never the server's error or its paths.
        console.error('[runs] delete by run key failed:', err);
        if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'delete_failed' }));
      }
      return;
    }

    // Compare-runs UI: bundle endpoints. /api/v1/bundles/:id and
    // /api/v1/bundles/:id/aggregate are read-only views over the
    // RunHistoryStore. Same gating as platform-api routes below.
    if (paracosmRoutesEnabled && req.url?.startsWith('/api/v1/bundles/') && req.method === 'GET') {
      if (perVisitorRunHistory) sendPerVisitor(res);
      const match = req.url.match(/^\/api\/v1\/bundles\/([^/?]+)(\/aggregate)?(\?.*)?$/);
      if (!match) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'Invalid bundle URL' }));
        return;
      }
      const bundleId = decodeURIComponent(match[1]);
      const isAggregate = !!match[2];
      const { handleListBundle, handleBundleAggregate } = await import('./routes/bundle.js');
      const runScope = runScopeFor(req);
      try {
        if (isAggregate) await handleBundleAggregate(bundleId, res, { runHistoryStore, runScope });
        else await handleListBundle(bundleId, res, { runHistoryStore, runScope, savedSessionIds });
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    if (await handlePlatformApiRoute(req, res, {
      runHistoryStore,
      corsHeaders: perVisitorRunHistory ? { ...corsHeaders, ...PER_VISITOR_HEADERS } : corsHeaders,
      paracosmRoutesEnabled,
      runsDir,
      scenarioLookup: (id) => lookupScenario(req, id),
      runScope: runScopeFor(req),
      savedSessionIds,
      savedVerdict: async (id, actorName) => {
        const session = await sessionStore?.getSession(id).catch(() => null);
        const event = session?.events.slice().reverse().find(({ sse }) => /^event: (?:cohort_)?verdict\r?\n/.test(sse));
        const json = event?.sse.split('\n').find(line => line.startsWith('data: '))?.slice(6);
        if (!json) return undefined;
        try {
          const verdict = JSON.parse(json) as Record<string, unknown>;
          const fields = Object.fromEntries(
            ['headline', 'summary', 'keyDivergence', 'reasoning', 'verdictModel']
              .filter(field => typeof verdict[field] === 'string')
              .map(field => [field, verdict[field]]),
          );
          const ranking = actorName && Array.isArray(verdict.rankings)
            ? verdict.rankings.find(entry => entry?.actorName === actorName) : undefined;
          if (typeof ranking?.rationale === 'string') {
            return { ...fields, rankings: [{ actorName, rationale: ranking.rationale }] };
          }
          return fields;
        } catch {
          return undefined;
        }
      },
    })) {
      return;
    }

    if (req.url === '/events' || req.url?.startsWith('/events?')) {
      // The stream is its visitor's: it replays and carries their current
      // run, the one they start next included (or, while they have none of
      // their own, the anonymous visitor's, so the browser that opened the
      // CLI's dashboard sees the CLI's run). /events?run=<key> follows one
      // run instead; a key reaches the public only through a saved session,
      // whose replay discloses the run already. On the hosted demo such a
      // stream of another visitor's run carries none of the brief that
      // visitor compiled, as the saved replay and GET /sessions/:id do.
      //
      // A stream that brings the token of the run its tab started follows
      // that run, whichever visitor's it is. While the server holds no such
      // run it is handed none, its visitor's included: the run may be yet to
      // open, as a Digital Twin's is at its launch, and its page is empty for
      // it. `connected` names the run the stream follows, so the page sees
      // whether the server holds its own.
      //
      // Per-actor channel: /events?actor=<leaderName> filters the stream to
      // events tagged with that leader plus all global events (status,
      // active_scenario, complete, etc.). Without it the stream carries
      // everything, which the constellation, distribution panel, and table
      // need.
      let actorFilter: string | null = null;
      if (req.url?.includes('?')) {
        try {
          const parsed = new URL(req.url, 'http://localhost');
          const a = parsed.searchParams.get('actor');
          if (a && a.trim().length > 0) actorFilter = a.trim();
        } catch {
          // Malformed URL — fall through with no filter (safest).
        }
      }
      const visitorId = readVisitorId(req);
      const runKey = namedRunKey(req.url);
      const claim = runKey === null ? runClaimOf(req) : null;
      // A run nobody has read or watched for the idle time goes before a
      // stream attaches, so its visitor gets the empty state instead of an
      // "Interrupted" badge and a frozen turn counter as their first paint.
      liveRuns.sweep();
      if (runKey !== null && !liveRuns.get(runKey)) {
        writeUnknownRun(res, runKey);
        return;
      }
      const run = runKey !== null ? liveRuns.get(runKey) : claim ? liveRuns.claimed(claim) : liveRuns.watched(visitorId);
      if (!admitStream(req, res, { 'Access-Control-Allow-Origin': '*' })) return;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      const connected = { actorFilter, runKey: run?.key ?? null, visitorId, ...(run ? { provenance: run.provenance } : {}) };
      res.write(`event: connected\ndata: ${JSON.stringify(connected)}\n\n`);
      // Replay the run's buffered events so a new client catches up. The
      // trailing `replay_done` marker lets the client distinguish
      // historical-buffer events from truly live ones so toasts (transient
      // per-event notifications) only fire for events that arrive AFTER the
      // user reached the page, never for the replay of a prior run.
      //
      // The replay and the attach run on one Node turn, with no `await`
      // between them, so no event of the run falls between the replay and
      // the stream's first live frame.
      const hideBrief = serverMode === 'hosted_demo' && runKey !== null && run !== undefined && run.visitorId !== visitorId;
      if (run) liveRuns.replay(res, run, actorFilter, hideBrief);
      try { res.write('event: replay_done\ndata: {}\n\n'); } catch {}
      // Attaching disarms the watchdog of the run the stream watches, so a
      // returning viewer keeps the run going.
      liveRuns.attach(res, run, { visitorId, runKey, claim, actorFilter, hideBrief });
      // A run whose last viewer leaves starts its grace-period countdown; if
      // no viewer comes back before it fires, the watchdog stops that run.
      req.on('close', () => liveRuns.detach(res));
      return;
    }

    // The scenario source schema as a JSON Schema file, for a person's own
    // editor. A query (`?v=2`, as an editor or a cache adds to a schema's
    // address) is the same file.
    if (req.method === 'GET' && (req.url === '/schema/scenario-source.json' || req.url?.startsWith('/schema/scenario-source.json?'))) {
      scenarioSourceSchemaText ??= JSON.stringify(scenarioSourceJsonSchema(), null, 2);
      res.writeHead(200, { 'Content-Type': 'application/schema+json; charset=utf-8', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' });
      res.end(scenarioSourceSchemaText);
      return;
    }

    // GET /scenario/source?id= answers the file a scenario was made from,
    // with its digest (scenarioSourceFor): the file Studio's creator opens a
    // copy of, a Download saves, and Edit this scenario compares with a
    // run's digest. GET /scenario?id= keeps answering Run's projection,
    // which leaves out the world, the events, the effects and more.
    if (req.method === 'GET' && (req.url === '/scenario/source' || req.url?.startsWith('/scenario/source?'))) {
      const headers = { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS };
      let id = '';
      try {
        id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? '';
      } catch {
        id = '';
      }
      if (!id.trim()) {
        res.writeHead(400, headers);
        res.end(JSON.stringify({ error: 'id required' }));
        return;
      }
      // `shipped=1` asks for the scenario every visitor sees, past this visitor's own draft: Studio's rows of the built-ins.
      let shipped = false;
      try {
        shipped = new URL(req.url, 'http://localhost').searchParams.get('shipped') === '1';
      } catch {
        shipped = false;
      }
      const found = scenarioSourceFor(req, id, shipped);
      if (!found) {
        res.writeHead(404, headers);
        res.end(JSON.stringify({ error: `Unknown scenario: ${id}` }));
        return;
      }
      if ('private' in found) {
        res.writeHead(403, headers);
        res.end(JSON.stringify({ error: 'private', message: 'The visitor who made this scenario keeps it to themselves.' }));
        return;
      }
      if ('loading' in found) {
        res.writeHead(503, { ...headers, 'Retry-After': '5' });
        res.end(JSON.stringify({ error: `Scenario ${id} is still loading after a restart. Try again in a few seconds.` }));
        return;
      }
      const digest = found.digest ?? scenarioSourceDigestNow(found.source);
      // A scenario a model compiled carries the compiler's mark, as Run's
      // projection does, so a copy made from it keeps the mark.
      const entry = found.kind === 'draft' ? undefined : customScenarioCatalog.get(id);
      const sources = entry ? hookSourcesOf(entry.scenario) : null;
      const provenance = sources && Object.keys(sources.hooks).length > 0 ? makeRunProvenance({ compiler: sources.model }) : undefined;
      // A preparation's maker reads which preparation this file is, as GET /scenarios/mine names it.
      const revision = found.kind === 'studio' && studioMakers.get(id) === readVisitorId(req) ? preparedSources.get(id)?.revision : undefined;
      res.writeHead(200, headers);
      res.end(JSON.stringify({ id, kind: found.kind, digest, source: found.source, ...(provenance ? { provenance } : {}), ...(revision ? { revision } : {}) }));
      return;
    }

    // GET /scenarios/mine lists this visitor's own scenarios: the drafts they
    // saved (POST /scenario/store) and their Studio preparations, each once,
    // newest edit first. A request with no visitor cookie owns none.
    if (req.method === 'GET' && (req.url === '/scenarios/mine' || req.url?.startsWith('/scenarios/mine?'))) {
      res.writeHead(200, { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
      res.end(JSON.stringify(mineAnswer(req)));
      return;
    }

    // DELETE /scenarios/mine?id= deletes this visitor's own saved draft and
    // own Studio preparation of that id, retiring the id for every other
    // visitor as an eviction does (its maker may prepare it again), and
    // nothing another visitor keeps. Refused while that preparation is
    // compiling or a run in flight plays it.
    if (req.method === 'DELETE' && (req.url === '/scenarios/mine' || req.url?.startsWith('/scenarios/mine?'))) {
      const headers = { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS };
      let id = '';
      try {
        id = new URL(req.url, 'http://localhost').searchParams.get('id') ?? '';
      } catch {
        id = '';
      }
      if (!id.trim()) {
        res.writeHead(400, headers);
        res.end(JSON.stringify({ error: 'id required' }));
        return;
      }
      if (refuseNoVisitor(req, res, 'scenario delete')) return;
      const visitorId = readVisitorId(req);
      const ownsPreparation = studioMakers.get(id) === visitorId && customScenarioCatalog.get(id)?.source === 'compiled';
      // A finished run keeps its own copy of the scenario, so only a run in flight holds the delete.
      if (studioPreparing.get(id) === visitorId || (ownsPreparation && liveRuns.scenarioIdsInFlight().has(id))) {
        res.writeHead(409, headers);
        res.end(JSON.stringify({ error: 'in_use', message: 'This scenario is being prepared or a run is playing it. Delete it once that ends.' }));
        return;
      }
      dropIdleMemoryScenarios();
      const draft = dropMemoryScenario(visitorId, id);
      if (ownsPreparation) retireCompiled(id, 'at its maker\'s delete', visitorId);
      if (!draft && !ownsPreparation) {
        res.writeHead(404, headers);
        res.end(JSON.stringify({ error: 'not_found', message: `You hold no scenario under the id ${id}.` }));
        return;
      }
      res.writeHead(200, headers);
      res.end(JSON.stringify({ deleted: id, draft, prepared: ownsPreparation }));
      return;
    }

    // GET /scenario: the scenario for this caller: ?id= when given, else the
    // visitor's pick, else the server's default. The dashboard never sends
    // ?id=; its Run controls stay disabled until this answers 200, so a 503
    // while the pick re-compiles after a restart makes the page wait and try again.
    if ((req.url === '/scenario' || req.url?.startsWith('/scenario?')) && req.method === 'GET') {
      let namedId: string | undefined;
      if (req.url?.includes('?')) {
        try {
          namedId = new URL(req.url, 'http://localhost').searchParams.get('id') ?? undefined;
        } catch {
          namedId = undefined;
        }
      }
      const resolved = resolveRequestScenario(req, namedId);
      const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...PER_VISITOR_HEADERS };
      if ('scenario' in resolved) {
        res.writeHead(200, headers);
        res.end(JSON.stringify(projectScenarioForClient(resolved.scenario)));
      } else if ('loading' in resolved) {
        writeScenarioRefusal(res, resolved, { 'Access-Control-Allow-Origin': '*', ...PER_VISITOR_HEADERS });
      } else {
        res.writeHead(404, headers);
        res.end(JSON.stringify({ error: `Unknown scenario: ${'unknown' in resolved ? resolved.unknown : resolved.notRunnable}` }));
      }
      return;
    }

    // A GET reads the leader the scenario writes for a place; a POST carries one a visitor changed or wrote on Run.
    if ((req.method === 'GET' && (req.url === '/leader-prompt' || req.url?.startsWith('/leader-prompt?')))
      || (req.method === 'POST' && req.url === '/leader-prompt')) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Vary', `Cookie, ${PROMPT_MODE_HEADER}`);
      res.setHeader('Content-Type', 'application/json');
      const refuse = (status: number, error: string) => {
        res.statusCode = status;
        res.end(JSON.stringify({ error }));
      };

      const query = new URL(req.url, 'http://localhost').searchParams;
      let [id, ...otherIds] = query.getAll('scenario');
      let [rawPlace, ...otherPlaces] = query.getAll('place');
      let sent: ReturnType<typeof readLeaderPromptBody> | null = null;
      if (req.method === 'POST') {
        try {
          sent = readLeaderPromptBody(JSON.parse(await readBody(req, maxRequestBodyBytes)));
        } catch {
          return refuse(400, 'invalid_body');
        }
        [id, rawPlace] = [sent.scenarioId ?? '', String(sent.place ?? '')];
      }
      if (!id?.trim() || otherIds.length) return refuse(400, 'invalid_scenario');
      const place = Number(rawPlace);
      if (otherPlaces.length || !/^\d+$/.test(rawPlace ?? '') || place < 1 || place > MAX_SIMULATION_ACTORS) {
        return refuse(400, 'invalid_place');
      }
      if (sent && !sent.leader) return refuse(400, 'invalid_leader');
      if (!promptReadLimit.take(IpRateLimiter.getIp(req, clientIpHeader))) {
        res.setHeader('Retry-After', '60');
        return refuse(429, 'prompt_read_limit');
      }

      const resolved = resolveRequestScenario(req);
      if (!('scenario' in resolved)) return writeScenarioRefusal(res, resolved);
      if (id !== resolved.scenario.id) return refuse(409, 'scenario_changed');
      const written = writtenLeaderCount(resolved.scenario);
      if (!sent && written === 0) return refuse(404, 'no_written_leaders');
      if (!sent && place > written) return refuse(400, 'invalid_place');

      const hostedDemo = serverMode === 'hosted_demo';
      const own = req.headers[PROMPT_MODE_HEADER.toLowerCase()] === 'own';
      const mode = !hostedDemo ? 'server' : own ? 'own' : 'host';
      try {
        const answer = buildWrittenLeaderPrompt(resolved.scenario, place, mode, hostedDemo, sent?.leader ?? undefined);
        res.end(JSON.stringify(answer));
      } catch {
        refuse(500, 'prompt_unavailable');
      }
      return;
    }

    // List scenarios that can be switched to. Builtins, disk-loaded and
    // compiled scenarios all live in the same catalog, and this endpoint is
    // a uniform iteration over it, followed by the runnable scenarios this
    // visitor stored in memory, which no other visitor sees. No hardcoded
    // IDs. `active` is this visitor's pick (or the default), so the answer
    // varies by cookie.
    //
    // Each entry now carries persistence metadata + a run-count from
    // the run-history store so the dashboard's scenario picker can
    // render "compiled 3 days ago · 12 runs" alongside the name.
    // Counts come from `aggregateStats({scenarioId})`; missing store /
    // missing aggregate impl falls through to a 0 count rather than
    // failing the whole list.
    if (req.url === '/scenarios' && req.method === 'GET') {
      type ScenarioListEntry = Partial<HostedScenarioFacts> & {
        id: string;
        name: string;
        description: string;
        departments: number;
        source: string;
        compiledAt?: string;
        seedText?: string | null;
        runCount?: number;
      };
      const entries: ScenarioListEntry[] = [];
      for (const [id, entry] of customScenarioCatalog) {
        if (!listedTo(id, req)) continue;
        const sc = entry.scenario;
        const meta = compiledScenarioMeta.get(id);
        entries.push({
          id,
          name: sc.labels?.name || id,
          description: describeCustomScenarioSource(entry.source),
          departments: sc.departments?.length || 0,
          source: entry.source,
          compiledAt: meta?.compiledAt,
          seedText: briefFor(id, req, meta?.seedText),
          ...(serverMode === 'hosted_demo' ? hostedScenarioFacts(sc) : {}),
        });
      }
      // The runnable scenarios this visitor stored in memory, theirs alone.
      for (const [id, { scenario: stored }] of ownMemoryScenarios(req) ?? new Map<string, MemoryScenario>()) {
        if (customScenarioCatalog.has(id) || !isRunnableScenarioPackage(stored)) continue;
        entries.push({
          id,
          name: stored.labels?.name || id,
          description: describeCustomScenarioSource('memory'),
          departments: stored.departments?.length || 0,
          source: 'memory',
          ...(serverMode === 'hosted_demo' ? hostedScenarioFacts(stored) : {}),
        });
      }
      // While the pick re-compiles after a restart, `active` is its id, so
      // the selector shows it once the list holds it.
      const pick = resolveRequestScenario(req);
      const active = 'scenario' in pick ? pick.scenario.id : 'loading' in pick ? pick.loading : marsScenario.id;
      // Best-effort run-count enrichment. Aggregate one query per
      // scenario id rather than one bulk because aggregateStats
      // already accepts a scenarioId filter. The catalog holds at most 50
      // compiled entries, or one more than the compiled scenarios the
      // server's runs have held, beside the built-ins, the scenarios folder
      // and this visitor's own memory scenarios.
      if (runHistoryStore?.aggregateStats) {
        await Promise.all(entries.map(async (entry) => {
          try {
            const agg = await runHistoryStore.aggregateStats!({ scenarioId: entry.id });
            entry.runCount = agg.totalRuns;
          } catch {
            entry.runCount = 0;
          }
        }));
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...PER_VISITOR_HEADERS });
      res.end(JSON.stringify({ scenarios: entries, active }));
      return;
    }

    // POST /scenarios/:id/rename — let users replace the auto-
    // generated `labels.name` from a compile-from-seed run with a
    // friendlier display name ("Pandemic Sim" instead of
    // `dual-superintelligence-council-x9k2`). The id (and on-disk
    // filename) never change — only the display label flips, so
    // every existing run record + URL keeps resolving. Restricted
    // to `compiled` source: builtins and curated disk drafts are
    // tracked outside the dashboard and shouldn't drift via API. The
    // name is every visitor's and the rename writes the scenario's file,
    // so it takes the admin credential DELETE /admin/scenarios/:id takes.
    const scenarioRenameMatch = req.url
      ? req.url.match(/^\/scenarios\/([^/?#]+)\/rename$/)
      : null;
    if (scenarioRenameMatch && req.method === 'POST') {
      if (!requireAdminToken(req, res)) {
        console.warn('[scenarios] rename refused: admin credential missing, wrong or not configured');
        return;
      }
      const id = decodeURIComponent(scenarioRenameMatch[1]);
      const entry = customScenarioCatalog.get(id);
      if (!entry || privateCompiledIds.has(id)) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'scenario_not_found', id }));
        return;
      }
      if (entry.source !== 'compiled') {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({
          error: 'cannot_rename_non_compiled',
          id,
          source: entry.source,
          message: 'Only compile-from-seed scenarios can be renamed. Builtins and curated disk drafts are tracked in source and read-only via API.',
        }));
        return;
      }
      // A scenario prepared in Studio takes its name from its file, which its
      // maker edits in Studio and Run prepares again; it is never persisted,
      // and a rename here would leave the maker's saved draft behind it.
      if (studioMakers.has(id)) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({
          error: 'cannot_rename_studio_preparation',
          id,
          message: 'A scenario prepared in Studio takes its name from its file. Change its title in Studio, and Run prepares it again.',
        }));
        return;
      }
      let body: { name?: unknown } = {};
      try {
        const raw = await readBody(req, maxRequestBodyBytes);
        if (raw) body = JSON.parse(raw);
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'invalid_json_body' }));
        return;
      }
      if (customScenarioCatalog.get(id) !== entry) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'scenario_not_found', id }));
        return;
      }
      const rawName = typeof body.name === 'string' ? body.name : '';
      // Sanitize: strip control chars (0x00-0x1F + DEL) + HTML
      // angle-brackets so a crafted name never sneaks markup into
      // the dashboard. Collapse repeated whitespace and hard cap at
      // 100 chars. Empty after sanitize → 400 — we never persist a
      // blank labels.name field.
      const sanitized = rawName
        .replace(/[\x00-\x1F\x7F<>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 100);
      if (sanitized.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'name_required' }));
        return;
      }
      // Mutate the scenario's labels.name in place. Every reader
      // (TopBar, /scenario, /scenarios listing) looks it up in
      // customScenarioCatalog, so each sees the new name on the next
      // request without an explicit fan-out.
      // Clone the labels record so we don't pin a mutable reference
      // back into the engine's frozen scenario builtins by accident.
      const sc = entry.scenario;
      sc.labels = { ...sc.labels, name: sanitized };
      // The source changed: the next run reads its digest again.
      forgetScenarioSourceDigest(sc);
      // The file GET /scenario/source answers takes the name too: the
      // renamed scenario is a new version, with a digest of its own that
      // the next run records.
      const prepared = preparedSources.get(id);
      if (prepared) {
        const labels = isJsonObject(prepared.source.labels) ? prepared.source.labels : {};
        const source = { ...prepared.source, labels: { ...labels, name: sanitized } };
        preparedSources.set(id, { ...prepared, source, digest: scenarioSourceDigestNow(source) });
      }
      // Re-persist so the rename survives a server restart. The
      // existing seedText metadata is preserved across the write —
      // we re-read the meta map so the on-disk file never loses the
      // original seed prompt the user submitted.
      const existingMeta = compiledScenarioMeta.get(id);
      const persistResult = persistCompiledScenario(scenarioDir, sc, existingMeta?.seedText ?? null, keep);
      if (persistResult) {
        compiledScenarioMeta.set(id, persistResult.meta);
      }
      console.log(`[scenarios] renamed ${JSON.stringify(id)} → ${JSON.stringify(sanitized)}`);
      res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
      res.end(JSON.stringify({ id, name: sanitized }));
      return;
    }

    // GET /scenarios/:id — single-scenario detail for the dashboard's
    // ScenarioDetailDrawer. Mirrors /scenarios but returns the full
    // scenario shape (presets, departments, world summary) for one
    // entry so the drawer can preview leader pairs + department
    // chips without booting the whole compiled package into memory
    // for every catalog card.
    const scenarioDetailMatch = req.url
      ? req.url.match(/^\/scenarios\/([^/?#]+)$/)
      : null;
    if (scenarioDetailMatch && req.method === 'GET') {
      const id = decodeURIComponent(scenarioDetailMatch[1]);
      // The catalog's scenario, else one this visitor stored in memory, as
      // GET /scenarios lists them: the answer varies by visitor.
      const entry = customScenarioCatalog.get(id);
      const sc = lookupScenario(req, id);
      const detailHeaders = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...PER_VISITOR_HEADERS };
      if (!sc) {
        res.writeHead(404, detailHeaders);
        res.end(JSON.stringify({ error: 'scenario_not_found', id }));
        return;
      }
      const source = entry?.source ?? 'memory';
      const meta = entry ? compiledScenarioMeta.get(id) : undefined;
      const runCount = await (async () => {
        if (!runHistoryStore?.aggregateStats) return 0;
        try {
          const agg = await runHistoryStore.aggregateStats({ scenarioId: id });
          return agg.totalRuns;
        } catch {
          return 0;
        }
      })();
      // Project the scenario down to the fields the drawer actually
      // renders. Hooks are stripped (function values don't serialize)
      // and large bodies (knowledge.topics, full event registry,
      // names.first/last) are dropped to keep the response under a
      // few KB even for elaborate cohort scenarios.
      const presets = (sc.presets ?? []).map((p) => {
        // ScenarioPreset.leaders is the canonical post-0.5 field;
        // some legacy compile-from-seed paths shipped `.actors`
        // instead before the rename. Cast through `unknown` to read
        // both without a TS error since the engine's ScenarioPreset
        // interface only declares `leaders`.
        const raw = p as unknown as {
          leaders?: Array<{ name: string; archetype: string; unit?: string; hexaco?: Record<string, number>; instructions?: string }>;
          actors?: Array<{ name: string; archetype: string; unit?: string; hexaco?: Record<string, number>; instructions?: string }>;
        };
        const leaderList = raw.leaders ?? raw.actors ?? [];
        return {
          id: p.id,
          label: p.label,
          leaders: leaderList.map((l) => ({
            name: l.name,
            archetype: l.archetype,
            unit: l.unit,
            hexaco: l.hexaco ?? {},
            instructions: typeof l.instructions === 'string' ? l.instructions.slice(0, 600) : '',
          })),
        };
      });
      const departments = (sc.departments ?? []).map((d) => ({
        id: d.id,
        label: d.label,
        role: d.role,
        icon: d.icon,
      }));
      res.writeHead(200, detailHeaders);
      res.end(JSON.stringify({
        id,
        name: sc.labels?.name ?? id,
        shortName: sc.labels?.shortName,
        description: describeCustomScenarioSource(source),
        source,
        compiledAt: meta?.compiledAt,
        seedText: briefFor(id, req, meta?.seedText),
        runCount,
        presets,
        departments,
        defaultTurns: sc.setup?.defaultTurns,
        defaultPopulation: sc.setup?.defaultPopulation,
      }));
      return;
    }

    // Admin config: tells client what's enabled. `memoryScenarios` is this
    // visitor's own, so the answer varies by cookie.
    if (req.url === '/admin-config' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ...PER_VISITOR_HEADERS });
      res.end(JSON.stringify(adminConfigAnswer(req)));
      return;
    }

    // Store a scenario in this visitor's memory (any visitor) or, with
    // saveToDisk, write it to <scenarioStoreDir>/<id>.json and the catalog every
    // visitor reads. The disk write takes the admin credential the /admin/*
    // routes take (requireAdminToken) and an id that names one file directly
    // in the scenarios folder (scenarioJsonPath). A memory store is the
    // storing visitor's alone (memoryScenarios), so it never takes an id the
    // catalog holds, and it is held to MEMORY_SCENARIO_MAX_BYTES,
    // MEMORY_SCENARIOS_PER_VISITOR, MEMORY_SCENARIOS_PER_ADDRESS and
    // MEMORY_SCENARIOS_CAP. A refused request stores nothing.
    if (req.url === '/scenario/store' && req.method === 'POST') {
      try {
        const { scenario: scenarioJson, saveToDisk } = JSON.parse(await readBody(req, maxRequestBodyBytes));
        if (!scenarioJson || !scenarioJson.id) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'scenario with id required' }));
          return;
        }
        // Each refusal of a limit carries its figure beside its sentence.
        const refuse = (status: number, error: string, log: string, figures: Record<string, number> = {}): void => {
          console.warn(`[scenarios] scenario store refused: ${log}`);
          res.writeHead(status, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error, ...figures }));
        };
        const switchable = isRunnableScenarioPackage(scenarioJson);
        let savedToDisk = false;
        let preparable = false;
        if (saveToDisk) {
          if (!requireAdminToken(req, res)) {
            console.warn('[scenarios] scenario disk write refused: admin credential missing, wrong or not configured');
            return;
          }
          const diskPath = scenarioJsonPath(scenarioStoreDir, scenarioJson.id);
          if (!diskPath) {
            console.warn('[scenarios] scenario disk write refused: the id is not a plain scenario id');
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `Invalid scenario id for a disk write: ${SCENARIO_ID_RULE}.` }));
            return;
          }
          // The file is checked as Studio's creator checks it: a store keeps
          // only a scenario that breaks no rule of the scenario source schema.
          if (refuseScenarioSource(res, scenarioJson, 'scenario disk write')) return;
          const { writeFileSync, mkdirSync } = await import('node:fs');
          mkdirSync(scenarioStoreDir, { recursive: true });
          writeFileSync(diskPath, JSON.stringify(scenarioJson, null, 2));
          savedToDisk = true;
          // GET /scenario/source and the digest a run records read the file as now saved, when it is
          // the package that runs: a save that is not runnable leaves the catalog's package and its file.
          if (switchable || !customScenarioCatalog.has(scenarioJson.id)) scenarioFileSources.set(scenarioJson.id, scenarioJson as Record<string, unknown>);
          // The saved file takes the id from a compiled scenario or a draft
          // boot is re-compiling, runnable or not: its saved draft goes, so
          // a restart never brings the compiled scenario back. A save that
          // is not runnable also takes the compiled scenario out of the
          // catalog and ends boot's re-compile of it; the file loads at the
          // next restart when the boot loader can read it.
          if (customScenarioCatalog.get(scenarioJson.id)?.source === 'compiled' || hydratingScenarioIds.has(scenarioJson.id)) {
            deletePersistedCompiledScenario(scenarioDir, scenarioJson.id);
            compiledScenarioMeta.delete(scenarioJson.id);
            compiledBriefOwners.delete(scenarioJson.id);
            privateCompiledIds.delete(scenarioJson.id);
            studioMakers.delete(scenarioJson.id);
            preparedSources.delete(scenarioJson.id);
            compiledEntryInfo.delete(scenarioJson.id);
            if (!switchable) {
              if (customScenarioCatalog.get(scenarioJson.id)?.source === 'compiled') customScenarioCatalog.delete(scenarioJson.id);
              groundingCitationsByScenarioId.delete(scenarioJson.id);
              hydratingScenarioIds.delete(scenarioJson.id);
            }
          }
          if (switchable) {
            enterCatalog(scenarioJson.id, {
              scenario: scenarioJson,
              source: 'disk',
            });
          }
          // A saved file that is not runnable is prepared as a visitor's own (Studio's Run), and no
          // preparation lands under an id that already names something else: a built-in's, one the
          // catalog keeps loaded, a file this package ships or another visitor's. The answer says
          // whether POST /compile takes this file under its id.
          preparable = !switchable && !compileIdTaken(readVisitorId(req), scenarioJson.id, true);
        } else {
          const id: unknown = scenarioJson.id;
          if (typeof id !== 'string') {
            refuse(400, 'The scenario id must be a string.', 'an id that is not a string');
            return;
          }
          const visitorId = readVisitorId(req);
          // A visitor saves a draft beside their own Studio preparation of
          // the same id; every other id the catalog holds is refused.
          const ownPreparation = visitorId !== ANONYMOUS_VISITOR && studioMakers.get(id) === visitorId;
          if ((customScenarioCatalog.has(id) && !ownPreparation) || hydratingScenarioIds.has(id)) {
            refuse(409, `"${id}" is the id of a scenario every visitor sees. Give your copy an id of its own.`, 'an id the shared catalog holds');
            return;
          }
          // An id another visitor is preparing in Studio is theirs until that preparation ends.
          const preparing = studioPreparing.get(id);
          if (preparing !== undefined && preparing !== visitorId) {
            refuse(409, scenarioIdTakenMessage(id), 'an id another visitor is preparing');
            return;
          }
          // A request with no visitor cookie is the one anonymous visitor every
          // such request shares, so nothing is saved for it.
          if (refuseNoVisitor(req, res, 'scenario store')) return;
          if (Buffer.byteLength(JSON.stringify(scenarioJson)) > MEMORY_SCENARIO_MAX_BYTES) {
            refuse(413, `A scenario held in memory is at most ${MEMORY_SCENARIO_MAX_BYTES / 1024} KiB of JSON.`, 'over the size held in memory', { limitBytes: MEMORY_SCENARIO_MAX_BYTES });
            return;
          }
          if (refuseScenarioSource(res, scenarioJson, 'scenario store')) return;
          // The counts below are of what is still held: a scenario past the idle time goes first.
          dropIdleMemoryScenarios();
          const own = memoryScenarios.get(visitorId) ?? new Map<string, MemoryScenario>();
          const held = own.get(id);
          if (held) {
            held.scenario = scenarioJson;
            held.usedAt = Date.now();
            held.savedAt = held.usedAt;
          } else {
            if (own.size >= MEMORY_SCENARIOS_PER_VISITOR) {
              refuse(507, `This server holds at most ${MEMORY_SCENARIOS_PER_VISITOR} scenarios in memory for one visitor. Store over one of yours.`, 'the visitor holds the most scenarios in memory', { limit: MEMORY_SCENARIOS_PER_VISITOR });
              return;
            }
            const address = IpRateLimiter.getIp(req, clientIpHeader);
            let atAddress = 0;
            for (const stored of memoryScenarios.values()) {
              for (const other of stored.values()) {
                if (other.address === address) atAddress += 1;
              }
            }
            if (atAddress >= MEMORY_SCENARIOS_PER_ADDRESS) {
              refuse(507, `This server holds at most ${MEMORY_SCENARIOS_PER_ADDRESS} scenarios in memory for one address. Store over one of yours.`, 'the address holds the most scenarios in memory', { limit: MEMORY_SCENARIOS_PER_ADDRESS });
              return;
            }
            if (memoryScenarioCount >= MEMORY_SCENARIOS_CAP) {
              const idle = memoryScenarioIdleMs >= 3_600_000
                ? `${Math.round(memoryScenarioIdleMs / 3_600_000)} hours`
                : `${Math.round(memoryScenarioIdleMs / 1000)} seconds`;
              refuse(507, `This server holds at most ${MEMORY_SCENARIOS_CAP} scenarios in memory, every visitor's together, and it is full. It drops a stored scenario that goes unused for ${idle}, so try again later.`, 'the memory store is full', { limit: MEMORY_SCENARIOS_CAP, idleMs: memoryScenarioIdleMs });
              return;
            }
            memoryScenarios.set(visitorId, own);
            memoryScenarioCount += 1;
            const now = Date.now();
            own.set(id, { scenario: scenarioJson, address, usedAt: now, savedAt: now });
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
        res.end(JSON.stringify({ stored: true, id: scenarioJson.id, savedToDisk, adminWrite, switchable, ...(savedToDisk ? { preparable } : {}) }));
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    // Record this visitor's pick. Uniform catalog lookup: builtins
    // (mars-genesis, lunar-outpost) are registered into the same map at
    // server init, so this handler has no hardcoded ids. Any id that
    // resolves to a runnable entry is answered with the paracosm_scenario
    // cookie; source JSONs that were /scenario/store'd but never compiled
    // get a specific "needs compile" error instead of the misleading
    // "Unknown". The pick is the visitor's alone: the event buffer and the
    // run in it belong to whoever ran it, so nothing shared changes here.
    // `revision` (a Studio preparation's) or `digest` (a published file's)
    // names the version the caller checked: an id that has another version
    // by now answers 409 and is not picked.
    if (req.url === '/scenario/switch' && req.method === 'POST') {
      try {
        const { id, revision, digest } = JSON.parse(await readBody(req, maxRequestBodyBytes)) as { id?: unknown; revision?: unknown; digest?: unknown };
        const named = typeof id === 'string' ? id : String(id);
        const resolved = resolveRequestScenario(req, named);
        if (!('scenario' in resolved)) {
          writeScenarioRefusal(res, resolved);
          return;
        }
        const entry = customScenarioCatalog.get(named);
        const source = digest !== undefined && entry ? catalogSource(named, entry) : null;
        if ((revision !== undefined && preparedSources.get(named)?.revision !== revision)
          || (digest !== undefined && (source === null || (source.digest ?? scenarioSourceDigestNow(source.source)) !== digest))) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'changed', message: 'This id has another version now.' }));
          return;
        }
        const cookie = pickCookie(named, pickCookieSecure);
        if (!cookie) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `Scenario id is too long to hold as a pick: it must percent-encode to at most ${SCENARIO_PICK_MAX_BYTES} bytes.` }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Set-Cookie': cookie });
        res.end(JSON.stringify({ active: resolved.scenario.id, name: resolved.scenario.labels?.name }));
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    // The landing-page waitlist is closed: the route answers 410
    // `{ error: 'waitlist_closed' }` without reading the body or
    // touching the stored signups.
    if (req.url === '/api/waitlist' && req.method === 'POST') {
      handleWaitlistClosed(res);
      return;
    }

    // The unsubscribe link in every email (routes/unsubscribe.ts): a GET
    // asks, a POST stops the mail at once. It reads the mail store the
    // broadcast script writes, `${APP_DIR}/data/mail.db`.
    if (await handleUnsubscribeRoute(req, res, { mailDbPath: mailDbPath(env.APP_DIR || '.') })) {
      return;
    }

    // Tier 5 Quickstart onboarding endpoints.
    if (req.url?.startsWith('/api/quickstart/') && req.method === 'POST') {
      try {
        const body = JSON.parse(await readBody(req, maxRequestBodyBytes));
        if (body && typeof body === 'object' && refuseUnencryptedKeys(req, res, clientIpHeader !== null, body as Record<string, unknown>)) return;
        const quickstartVisitor = readVisitorId(req);
        const installCompiledScenario = (
          compiledFromSeed: ScenarioPackage, seedText: string | undefined, readBeforeLoad: boolean,
        ): ScenarioPackage => {
          const seed = typeof seedText === 'string' && seedText.trim().length > 0
            ? seedText.slice(0, 1000)
            : null;
          // The compile picks the id, and it never replaces a scenario
          // that id already names (scenarioIdTaken): the compiled scenario
          // lands under the next free id instead, `<id>-2`, `<id>-3`, with
          // the id cut short where it must be so the whole stays within
          // QUICKSTART_SCENARIO_ID_MAX, the longest id the page's next
          // Quickstart calls take. The catalog's own entry for this very
          // scenario (a second request for a compile that already landed)
          // keeps its id.
          let sc = compiledFromSeed;
          if (customScenarioCatalog.get(sc.id)?.scenario === sc
            && privateCompiledIds.has(sc.id) === readBeforeLoad
            && (!readBeforeLoad || compiledBriefOwners.get(sc.id) === quickstartVisitor)) return sc;
          if (scenarioIdTaken(quickstartVisitor, sc.id)) {
            const takenId = sc.id;
            const withSuffix = (n: number): string => {
              const tail = `-${n}`;
              return `${takenId.slice(0, Math.max(0, QUICKSTART_SCENARIO_ID_MAX - tail.length))}${tail}`;
            };
            let suffix = 2;
            while (scenarioIdTaken(quickstartVisitor, withSuffix(suffix))) suffix += 1;
            sc = { ...sc, id: withSuffix(suffix) };
          }
          // Quickstart-compiled scenarios reuse the 'compiled' source
          // tag; same post-compile semantics, no new source state
          // required. Only the legacy route updates the visitor's pick
          // in the answer. The readable result waits for an explicit switch.
          enterCatalog(sc.id, { scenario: sc, source: 'compiled' });
          compiledEntryInfo.set(sc.id, {
            enteredAt: Date.now(),
            address: serverMode === 'hosted_demo' ? IpRateLimiter.getIp(req, clientIpHeader) : null,
          });
          compiledBriefOwners.set(sc.id, quickstartVisitor);
          if (readBeforeLoad) privateCompiledIds.add(sc.id);
          makeRoomAfter(sc.id);
          if (readBeforeLoad) {
            compiledScenarioMeta.set(sc.id, { compiledAt: new Date().toISOString(), seedText: seed });
            return sc;
          }
          // Auto-persist to disk so the catalog survives server
          // restarts. The hooks themselves are excluded (functions
          // don't serialize); their sources are saved beside the
          // scenario (`_persistHooks`), and boot rebuilds the hooks
          // from them with no model call.
          // Persistence metadata (compiledAt, truncated seedText)
          // travels alongside the scenario for catalog rendering.
          // Best-effort: filesystem failures stay silent so a read-
          // only volume doesn't break the in-memory run.
          //
          // Mirror the EXACT meta block written to disk into the
          // in-memory map so subsequent /scenarios responses agree
          // with what a fresh restart would re-load. Re-deriving the
          // timestamp here would drift by however long writeFileSync
          // took to flush. A failed write still records the meta in
          // memory, so /setup carries the brief into the run either way.
          const persistResult = persistCompiledScenario(scenarioDir, sc, seed, keep);
          compiledScenarioMeta.set(sc.id, persistResult?.meta ?? { compiledAt: new Date().toISOString(), seedText: seed });
          return sc;
        };
        // This request's entry in waitingTwins, when it is a Digital Twin's.
        let ownTwin: object | undefined;
        /**
         * Who pays for a Digital Twin run and the models it plays on, as its
         * opening frame records them. The run's routing alone: `calls.model`
         * is the draft's and the leaders' model, not every role's.
         */
        const twinRouting = (calls: QuickstartModelCalls, costPreset: CostPreset): TwinRunRouting => {
          const modelRouting = localModelRouting({ provider: calls.provider, models: calls.runModels, baseUrl: calls.baseUrl }, env);
          return {
            payer: calls.apiKey || calls.anthropicKey ? 'own' : serverMode === 'hosted_demo' ? 'host' : 'server',
            provenance: resolveRunProvenance({
              provider: calls.provider,
              ...(calls.apiKey ? { apiKey: calls.apiKey } : {}),
              ...(calls.anthropicKey ? { anthropicKey: calls.anthropicKey } : {}),
              ...(calls.stayOnProvider ? { stayOnProvider: true } : {}),
              models: calls.runModels,
              costPreset,
            }, env),
            ...(modelRouting ? { modelRouting } : {}),
          };
        };
        const quickstartDeps: QuickstartDeps = {
          compileVisitor: quickstartVisitor === ANONYMOUS_VISITOR ? undefined : quickstartVisitor,
          storeReadableCompile: (scenario, seedText) => installCompiledScenario(scenario, seedText, true),
          generateActorObject: options.generateActorObject,
          installCompiledScenario: (scenario, seedText) => installCompiledScenario(scenario, seedText, false),
          getScenarioById: (id) => lookupScenario(req, id),
          pickHeaders: (id): Record<string, string> => {
            const cookie = pickCookie(id, pickCookieSecure);
            return cookie ? { 'Set-Cookie': cookie } : {};
          },
          fetchSeedFromUrl,
          // The provider and model of a Quickstart request that brings no
          // provider key off the hosted demo, matching compileScenario's
          // default. A request with the visitor's key runs on that key's
          // provider (defaultModelCalls, modelCalls below).
          defaultProvider: 'openai',
          defaultModel: 'gpt-6.1-terra',
          // A dashboard on this computer takes the model on this machine a
          // compile, leader or Digital Twin request names (Settings' choice),
          // so each runs where Settings says.
          localModelRoutes: serverMode === 'local_demo',
          // The hosted demo's model policy (hosted-model-policy.ts) for the
          // draft, its hook compile, the actors, a Digital Twin run and the
          // compile of the Digital Twin's world when no request has compiled it: on
          // the visitor's key and its provider, else on the host's keys on
          // OpenAI with the demo's models, turn cap, leader cap and people cap (whether
          // or not the limiter is on), never with a fallback to another
          // provider; a host-paid request on a host with no OpenAI key is
          // refused.
          modelCalls: (credentials, requestedProvider) => {
            const routing = hostedModelRouting({ hostedDemo: serverMode === 'hosted_demo', env, credentials, requestedProvider });
            if (!routing) return defaultModelCalls({ defaultProvider: 'openai', defaultModel: 'gpt-6.1-terra' }, credentials, requestedProvider);
            if (routing.payer === 'refused') {
              console.log('  [demo-mode] Quickstart request refused: a host-paid request needs the host OpenAI key');
              return { status: routing.status, headers: {}, body: { error: routing.error } };
            }
            if (routing.payer === 'host') {
              return {
                provider: routing.provider,
                model: quickstartModel(routing.provider),
                stayOnProvider: true,
                hostPaid: true,
                runModels: hostedRunModels(),
                maxTurns: DEMO_EXECUTION.maxTurns,
                maxActors: DEMO_EXECUTION.maxActors,
                maxPopulation: DEMO_EXECUTION.maxPopulation,
              };
            }
            return {
              provider: routing.provider,
              model: quickstartModel(routing.provider),
              ...(routing.apiKey ? { apiKey: routing.apiKey } : {}),
              ...(routing.anthropicKey ? { anthropicKey: routing.anthropicKey } : {}),
              stayOnProvider: true,
              hostPaid: false,
            };
          },
          recordGroundingCitations: (scenarioId, citations) => {
            groundingCitationsByScenarioId.set(scenarioId, citations);
          },
          getDigitalTwinWorld,
          ...(options.compileFromSeed ? { compileFn: options.compileFromSeed } : {}),
          groundingOptions: options.quickstartGroundingOptions,
          outputDir: runsDir,
          // A run with no change named as a saved twin's baseline is held to that
          // twin: the caller's own on the hosted demo, any the store holds on a
          // local server, whose operator is its one visitor. Another visitor's
          // reads as one the store does not hold.
          baseline: {
            firstRun: async (sessionId) => {
              const session = sessionStore ? await sessionStore.getSession(sessionId) : null;
              if (!session) return null;
              if (serverMode === 'hosted_demo') {
                const owner = sessionOwner(readVisitorId(req));
                if (owner === null || session.owner !== owner) return null;
              }
              return readTwinFirstRun(session);
            },
            // Under way: a request that came before this one and has opened no
            // run yet, or a run until its save is in the store. On the hosted
            // demo the caller's own; a local server's saved runs are every
            // browser's, so there another browser's as well. Then the store,
            // which holds the ones that finished.
            held: async (sessionId): Promise<BaselineThere | null> => {
              const visitorId = serverMode === 'hosted_demo' ? runVisitorFor(req).visitorId : null;
              for (const twin of waitingTwins) {
                if (twin === ownTwin) break;
                if ((visitorId === null || twin.visitorId === visitorId) && twin.baselineOf === sessionId && !twin.leave.signal.aborted) return { runKey: twin.key };
              }
              const underWay = liveRuns.baselineUnderWay(sessionId, visitorId);
              if (underWay) return { runKey: underWay.key };
              const savedId = sessionStore ? await sessionStore.baselineHeld(sessionId) : null;
              return savedId === null ? null : { savedId };
            },
            routing: twinRouting,
            worldDigest: (scenario) => {
              noteRunSourceDigest(scenario);
              return scenarioSourceDigestOf(scenario);
            },
          },
          // A digital-twin run is its caller's run, as a /setup run is: it
          // replaces their current run and leaves every other visitor's
          // alone, and it holds a capacity slot until `finish`. Its events go
          // through the broadcast bound to it, so a late event of a twin its
          // visitor has since replaced is discarded.
          openRun: (scenario, runKey, calls, costPreset, runToken, baselineOf) => {
            noteRunSourceDigest(scenario);
            // A twin on the caller's own key skips the day limit, as a /setup
            // run on one does, so its address holds all but one of the run
            // slots; and it has no config to hold its keys, so the run keeps
            // them, in memory alone, for a chat that brings none.
            const ownKeys = !calls.hostPaid
              ? {
                  provider: calls.provider,
                  ...(calls.apiKey ? { apiKey: calls.apiKey } : {}),
                  ...(calls.anthropicKey ? { anthropicKey: calls.anthropicKey } : {}),
                  ...(calls.baseUrl ? { baseUrl: calls.baseUrl } : {}),
                }
              : null;
            const { visitorId, setCookie } = runVisitorFor(req);
            const run = liveRuns.open({
              visitorId,
              kind: 'intervention',
              scenario,
              seedText: briefFor(scenario.id, req, compiledScenarioMeta.get(scenario.id)?.seedText) ?? null,
              config: null,
              // Who pays for it, the models it plays on and, on a model on this
              // machine, which and a digest of where, as a /setup run says.
              ...twinRouting(calls, costPreset),
              // The first run it is a baseline for, which its saved row names.
              baselineOf,
              runKey,
              token: runToken,
              ownKeyAddress: ownKeys?.apiKey || ownKeys?.anthropicKey ? IpRateLimiter.getIp(req, clientIpHeader) : null,
              ownKeys,
            });
            // The visitor's twins posted before this one would replace it once
            // their scenario is ready; one posted after it is theirs to keep.
            for (const twin of waitingTwins) {
              if (twin === ownTwin) break;
              if (twin.visitorId === run.visitorId && run.visitorId !== ANONYMOUS_VISITOR) twin.leave.abort();
            }
            return {
              runKey: run.key,
              visitorId: run.visitorId,
              ...(setCookie ? { setCookie } : {}),
              broadcast: liveRuns.broadcastFor(run),
              ...(run.controller ? { signal: run.controller.signal } : {}),
              finish: () => liveRuns.finish(run),
            };
          },
          isRunKeyUsed: (runKey) => liveRuns.isKeyUsed(runKey),
          checkRoom: () => liveRuns.checkCapacity(quickstartVisitor),
          waitToOpen: (runKey, runToken, calls, baselineOf) => {
            const twin = {
              visitorId: runVisitorFor(req).visitorId,
              key: runKey,
              tokenDigest: runToken === undefined ? null : tokenDigestOf(runToken),
              leave: new AbortController(),
              keys: calls.hostPaid ? {} : { apiKey: calls.apiKey, anthropicKey: calls.anthropicKey },
              baselineOf,
            };
            ownTwin = twin;
            waitingTwins.add(twin);
            return { left: twin.leave.signal, done: () => { waitingTwins.delete(twin); } };
          },
          hostLimits: quickstartHostLimits(req),
        };
        // compile-from-seed is the first call in a new Quickstart launch
        // flow. Dropping the caller's finished run here means their streams
        // reconnecting between compile and /setup won't re-receive events
        // from it (which was leaving QuickstartProgress's "Run N
        // simulations" stage card with 100+ stale events from the previous
        // bookstore/AGI/clinical run before the new run had even started
        // simulating). A run of theirs in flight is left alone, and so is
        // every other visitor's run. Status polls are NOT a fresh-launch
        // event: they fire every 2s while a compile is in flight.
        if (req.url === '/api/quickstart/compile-from-seed' && body?.readBeforeLoad !== true) {
          const own = liveRuns.current(quickstartVisitor);
          if (own && !own.inFlight) liveRuns.clear(own, 'a new compile');
        }
        if (req.url === '/api/quickstart/fetch-seed') {
          await handleFetchSeed(req, res, body, quickstartDeps);
          return;
        }
        if (req.url === '/api/quickstart/compile-from-seed') {
          sendPerVisitor(res);
          await handleCompileFromSeed(req, res, body, quickstartDeps);
          return;
        }
        if (req.url === '/api/quickstart/compile-from-seed/status') {
          sendPerVisitor(res);
          await handleCompileFromSeedStatus(req, res, body, quickstartDeps);
          return;
        }
        if (req.url === '/api/quickstart/generate-actors') {
          await handleGenerateActors(req, res, body, quickstartDeps);
          return;
        }
        if (req.url === '/api/quickstart/ground-scenario') {
          await handleGroundScenario(req, res, body, quickstartDeps);
          return;
        }
        if (req.url === '/api/quickstart/simulate-intervention') {
          await handleSimulateIntervention(req, res, body, quickstartDeps);
          return;
        }
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: `Unknown quickstart route: ${req.url}` }));
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    // Tier 4 T4.2: POST /simulate one-shot HTTP endpoint. Gated behind
    // `PARACOSM_ENABLE_SIMULATE_ENDPOINT=true` so the hosted demo's
    // SSE path stays the default; self-hosted deployments flip the
    // flag on to expose the sync request-response surface.
    if (
      req.url === '/simulate' &&
      req.method === 'POST' &&
      (env.PARACOSM_ENABLE_SIMULATE_ENDPOINT || '').toLowerCase() === 'true'
    ) {
      try {
        const body = JSON.parse(await readBody(req, maxRequestBodyBytes));
        const userApiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : undefined;
        const userAnthropicKey = typeof req.headers['x-anthropic-key'] === 'string' ? req.headers['x-anthropic-key'] : undefined;
        const simulateCredentials = {
          apiKey: normalizeCredential(userApiKey),
          anthropicKey: normalizeCredential(userAnthropicKey),
        };
        if (refuseUnencryptedKeys(req, res, clientIpHeader !== null, simulateCredentials)) return;
        const hasUserKeys = hasProviderCredentials(simulateCredentials);
        if (serverMode === 'hosted_demo' && !hasUserKeys && fromAnotherSite(req, allowedOrigins)) {
          writeCrossSiteRefusal(res);
          return;
        }
        // The hosted demo's model policy (hosted-model-policy.ts), checked
        // before the day's limit counts the request: a host-paid run on
        // OpenAI with the hosted models, a run on the caller's key on that
        // key's provider, and no fallback to another provider.
        const simulateRouting = hostedModelRouting({ hostedDemo: serverMode === 'hosted_demo', env, credentials: simulateCredentials });
        if (simulateRouting?.payer === 'refused') {
          console.log('  [demo-mode] /simulate refused: a host-paid run needs the host OpenAI key');
          writeHostedRefusal(res, simulateRouting);
          return;
        }
        // On the hosted demo the compile behind /simulate reads no seed URL
        // and runs no web search: both would run on the host's scraping and
        // search keys, which the caller's model keys do not pay for.
        const simulateSeedUrl = (body as { options?: { seedUrl?: unknown } } | null)?.options?.seedUrl;
        if (simulateRouting && typeof simulateSeedUrl === 'string' && simulateSeedUrl.trim() !== '') {
          res.writeHead(400, { ...corsHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'This server reads no seed URL for /simulate. Send the seed as options.seedText.' }));
          return;
        }
        // Rate limit with BYO-key bypass, matching the /setup pattern.
        // `.check()` alone is advisory; `.record()` consumes the slot, in the
        // same step. A body the route refuses below starts no run and is not
        // counted. A run whose compile or engine fails has spent the host's
        // key, so it keeps its charge.
        if (rateLimiter && !hasUserKeys && SimulateRequestSchema.safeParse(body).success) {
          const ip = IpRateLimiter.getIp(req, clientIpHeader);
          const fromPage = sentByOwnPage(req, allowedOrigins);
          const decision = rateLimiter.check(ip, fromPage);
          const { allowed, remaining, limit } = decision;
          if (!allowed) {
            const refused = runLimitRefusal(decision, {
              address: ' Set X-API-Key or X-Anthropic-Key to bypass.',
              demo: 'To start a run now, set X-API-Key or X-Anthropic-Key to a key of your own.',
            });
            res.writeHead(429, { ...corsHeaders, 'Content-Type': 'application/json', ...refused.headers });
            res.end(JSON.stringify(refused.body));
            return;
          }
          rateLimiter.record(ip, fromPage);
          console.log(`  [rate-limit] /simulate: ${remaining - 1} remaining of ${limit}`);
        } else if (hasUserKeys) {
          console.log(`  [rate-limit] /simulate bypassed. BYO key present.`);
        }
        const deps: SimulateDeps = {
          compileScenario: (raw, opts) => {
            const userCompile = options.compileScenario;
            if (userCompile) return userCompile(raw, opts as Record<string, unknown>);
            return compileScenarioReal(raw, opts);
          },
          runSimulation: async (leader, keyPersonnel, runOpts) => {
            const { runSimulation } = await import('../runtime/orchestrator/index.js');
            const actor = simulateRouting?.payer === 'host' && leader.instructions?.trim()
              ? { ...leader, instructions: clipOrderText(leader.instructions) }
              : leader;
            return runSimulation(actor, keyPersonnel, { ...runOpts, outputDir: runsDir });
          },
        };
        await handleSimulate(req, res, body, deps, simulateCredentials, simulateRouting
          ? {
              ...(simulateRouting.payer === 'host' ? { provider: simulateRouting.provider, models: hostedRunModels() } : {}),
              stayOnProvider: true,
              serverSearch: false,
            }
          : {});
      } catch (err) {
        writeJsonError(res, err);
      }
      return;
    }

    // Compile a custom scenario JSON into a ScenarioPackage
    if (req.url === '/compile' && req.method === 'POST') {
      /** The provider the compile runs at on the caller's own key, once that is known. */
      let ownKeyAt: string | null = null;
      try {
        const body = JSON.parse(await readBody(req, maxRequestBodyBytes));
        const { scenario: scenarioJson, provider: requestedProvider, model: requestedModel, seedText, seedUrl, webSearch, maxSearches, apiKey, anthropicKey, studio } = body;
        // The address of a model on this machine: only a dashboard on this
        // computer takes it from a request.
        const requestedBaseUrl = typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl.trim() : undefined;
        if (requestedBaseUrl && serverMode !== 'local_demo') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: REQUEST_ADDRESS_REFUSAL }));
          return;
        }
        // A provider is one the installed AgentOS registers, read once here
        // (its surrounding space removed) and checked before the stream
        // opens, so the caller reads a plain refusal and every later step
        // reads the same value.
        const compileProviderId = typeof requestedProvider === 'string' && requestedProvider.trim()
          ? requestedProvider.trim()
          : undefined;
        // Only `true` turns a compile's search on, and only `false` turns it
        // off: a request that sends anything else is refused, before the
        // stream opens, rather than read by its truthiness.
        if (webSearch !== undefined && webSearch !== null && typeof webSearch !== 'boolean') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'webSearch is true or false.' }));
          return;
        }
        if (compileProviderId !== undefined && !isTextProvider(compileProviderId)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: new UnknownProviderError(compileProviderId).message }));
          return;
        }
        // `"studio": true` makes a Studio preparation: its maker is recorded,
        // it is listed to them alone and opened by anyone who names its id,
        // and its maker prepares it again under the same id.
        const studioPreparation = studio === true;
        if (refuseUnencryptedKeys(req, res, clientIpHeader !== null, { apiKey, anthropicKey })) return;
        if (!scenarioJson || typeof scenarioJson !== 'object') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'scenario JSON object required' }));
          return;
        }
        if (Buffer.byteLength(JSON.stringify(scenarioJson)) > MEMORY_SCENARIO_MAX_BYTES) {
          console.warn('[scenarios] compile refused: over the size a compile takes');
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `A scenario sent to /compile is at most ${MEMORY_SCENARIO_MAX_BYTES / 1024} KiB of JSON.` }));
          return;
        }
        const compileCredentials = {
          apiKey: normalizeCredential(apiKey),
          anthropicKey: normalizeCredential(anthropicKey),
        };
        // The hosted demo's model policy (hosted-model-policy.ts), checked
        // before the compile limit counts the request: a host-paid compile
        // on OpenAI, a compile on the caller's key on that key's provider,
        // and no fallback to another provider.
        const compileRouting = hostedModelRouting({
          hostedDemo: serverMode === 'hosted_demo',
          env,
          credentials: compileCredentials,
          requestedProvider: compileProviderId,
        });
        // The provider the compile runs on, which on the hosted demo is not
        // always the one the request names.
        const envDefaultProvider = env.ANTHROPIC_API_KEY && !env.OPENAI_API_KEY ? 'anthropic' : 'openai';
        const provider = compileRouting && compileRouting.payer !== 'refused'
          ? compileRouting.provider
          : resolveProviderFromCredentials(compileProviderId, compileCredentials, envDefaultProvider);
        // A compile on a model on this machine searches the web only when
        // the request turns search on. Worked out once, so the checks and
        // the day's count below read what the compile itself runs with.
        let compileWebSearch: boolean = webSearch ?? searchesByDefault(provider);
        if (serverMode === 'hosted_demo' &&
            (!hasProviderCredentials(compileCredentials) || compileUsesHostSearch(body, compileWebSearch, env)) &&
            fromAnotherSite(req, allowedOrigins)) {
          writeCrossSiteRefusal(res);
          return;
        }
        if (compileRouting?.payer === 'refused') {
          console.log('  [demo-mode] /compile refused: a host-paid compile needs the host OpenAI key');
          writeHostedRefusal(res, compileRouting);
          return;
        }

        // A compile lands in the catalog every visitor reads, under the id
        // its JSON carries, so it takes only an id that names nothing yet
        // for anyone else (scenarioIdTaken). Refused here, before the stream
        // opens, the compiler runs or the day's compile count moves.
        const compileVisitor = readVisitorId(req);
        if (studioPreparation && refuseNoVisitor(req, res, 'Studio preparation')) return;
        const sourceId: unknown = (scenarioJson as { id?: unknown }).id;
        if (studioPreparation && typeof sourceId === 'string' && studioPreparing.has(sourceId)) {
          console.warn('[scenarios] Studio preparation refused: the same id is being prepared');
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `"${sourceId}" is being prepared already. Wait for that preparation to end.` }));
          return;
        }
        if (typeof sourceId === 'string' && compileIdTaken(compileVisitor, sourceId, studioPreparation)) {
          console.warn('[scenarios] compile refused: its id is taken');
          res.writeHead(409, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: scenarioIdTakenMessage(sourceId) }));
          return;
        }
        // The scenario a compile prepares is the file as its author wrote
        // it, checked as Studio's creator checks it, before the day's
        // compile count moves. What the compile writes, the hooks above all,
        // is checked at its output (isRunnableScenarioPackage).
        if (refuseScenarioSource(res, scenarioJson, 'compile')) return;

        // Rate-limit compile against its own daily bucket. Each compile
        // costs ~$0.10 against the host's API key, so even 10 uncontrolled
        // hits is a real line item. Bypassed when the caller is not
        // billing the host: either a session key was supplied, or the
        // server is in local mode (PARACOSM_HOSTED_DEMO unset) where
        // env keys belong to the operator.
        const userSuppliedKey = hasProviderCredentials(compileCredentials);
        if (userSuppliedKey && hasKeyField(provider)) ownKeyAt = provider;
        const isHostedDemoCompile = serverMode === 'hosted_demo';
        const hostBilled = !userSuppliedKey && isHostedDemoCompile;
        if (rateLimiter && hostBilled) {
          const ip = IpRateLimiter.getIp(req, clientIpHeader);
          const { allowed, remaining, resetAt, limit, scope } = rateLimiter.consumeCompile(ip, sentByOwnPage(req, allowedOrigins));
          if (!allowed) {
            res.writeHead(429, {
              'Content-Type': 'application/json',
              'X-RateLimit-Limit': String(limit),
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Reset': String(Math.floor(resetAt / 1000)),
            });
            res.end(JSON.stringify({
              error: scope === 'demo'
                ? "The demo's free compiles for today are used up. They return at 00:00 UTC. To compile now, add your own API key in Settings."
                : `Compile rate limit exceeded. Maximum ${limit} compiles per day. Add your own API keys to bypass.`,
              ...(scope ? { scope } : {}),
              limit,
              remaining: 0,
              resetAt,
            }));
            return;
          }
          console.log(`  [rate-limit] /compile: ${remaining} remaining of ${limit}`);
        }

        // Web search on the hosted demo runs on the host's search keys,
        // whoever pays for the model. A compile there runs at most
        // HOSTED_COMPILE_MAX_SEARCHES searches, and a caller with their own
        // model key gets the host's search on the same daily compile limit:
        // past it, the compile runs without web search. A seed URL is read
        // through the host's scraping key (FIRECRAWL_API_KEY) whatever
        // webSearch says, so an own-key compile from one counts too, and
        // past the limit it is refused.
        // Whether the compile reads a brief or a link besides the file: its maker's list says so.
        const compileGrounded = [seedText, seedUrl].some(seed => typeof seed === 'string' && seed.trim() !== '');
        // True once the search asked for is left out: the answer says so, and the page does not take the result for a searched one.
        let searchSkipped = false;
        let compileMaxSearches = maxSearches;
        if (isHostedDemoCompile) {
          const requested = typeof maxSearches === 'number' && Number.isFinite(maxSearches) ? Math.floor(maxSearches) : HOSTED_COMPILE_MAX_SEARCHES;
          compileMaxSearches = Math.max(0, Math.min(requested, HOSTED_COMPILE_MAX_SEARCHES));
          // A compile searches only for a seed (seedText or seedUrl), so one
          // with neither spends none of the allowance.
          const hasSeedUrl = typeof seedUrl === 'string' && seedUrl.trim() !== '';
          const hasSeed = hasSeedUrl || (typeof seedText === 'string' && seedText.trim() !== '');
          const scrapesOnHostKey = hasSeedUrl && normalizeCredential(env.FIRECRAWL_API_KEY) !== undefined;
          if (userSuppliedKey && hasSeed && (compileWebSearch !== false || scrapesOnHostKey) && rateLimiter) {
            const ip = IpRateLimiter.getIp(req, clientIpHeader);
            const decision = rateLimiter.consumeCompile(ip, sentByOwnPage(req, allowedOrigins), false);
            if (!decision.allowed && scrapesOnHostKey) {
              console.log(`  [rate-limit] /compile: own model key past the compile limit; seed URL refused`);
              res.writeHead(429, {
                'Content-Type': 'application/json',
                'Retry-After': String(Math.max(1, Math.ceil((decision.resetAt - Date.now()) / 1000))),
                'X-RateLimit-Limit': String(decision.limit),
                'X-RateLimit-Remaining': '0',
                'X-RateLimit-Reset': String(Math.floor(decision.resetAt / 1000)),
              });
              res.end(JSON.stringify({
                error: decision.scope === 'demo'
                  ? "The demo's free web reading requests for today are used up. They return at 00:00 UTC. To compile now, send the seed as seedText instead."
                  : `Compile rate limit exceeded. Maximum ${decision.limit} compiles a day read a seed URL through this server's keys; send the seed as seedText instead.`,
                ...(decision.scope ? { scope: decision.scope } : {}),
                limit: decision.limit,
                remaining: 0,
                resetAt: decision.resetAt,
              }));
              return;
            }
            if (!decision.allowed) {
              searchSkipped = compileWebSearch !== false;
              compileWebSearch = false;
              console.log(`  [rate-limit] /compile: own model key past the compile limit; compiling without the host's web search`);
            }
          }
        }

        // Force the cheapest class only when the host is billing
        // (hosted-demo mode + no session key). Local dev and BYO-key
        // paths honor the requested model.
        const demoCompileModel = provider === 'anthropic' ? 'claude-haiku-5-5' : 'gpt-6-luna';
        const model = !hostBilled
          ? (requestedModel || defaultCompileModel(provider) || 'gpt-6.1-terra')
          : demoCompileModel;

        // SSE progress stream
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
        res.write('event: status\ndata: {"status":"compiling"}\n\n');

        // A request cut before its compile ends (Stop in Studio's creator, a
        // closed tab) stops the compile at the part in hand: no further part
        // is written, and what was compiled is not kept.
        const cut = new AbortController();
        res.on('close', () => {
          if (!res.writableEnded) cut.abort();
        });

        // Forward every compile-hook fallback as an SSE event in real time
        // so the dashboard surfaces degraded compiles instead of showing
        // a silent success. The underlying aggregator still records the
        // attempts + fallbacks for the /retry-stats ring buffer below.
        const baseCompileTelemetry = createCompilerTelemetry();
        const compileTelemetry: CompilerTelemetry = {
          recordAttempt: (hookName, attempts, fromFallback) =>
            baseCompileTelemetry.recordAttempt(hookName, attempts, fromFallback),
          recordFallback: (hookName, details) => {
            baseCompileTelemetry.recordFallback(hookName, details);
            res.write(`event: compile_validation_fallback\ndata: ${JSON.stringify({
              hookName,
              attempts: details.attempts,
              reason: details.reason,
              rawTextExcerpt: (details.rawText ?? '').slice(-500),
            })}\n\n`);
          },
          snapshot: () => baseCompileTelemetry.snapshot(),
        };

        // A file that names its knowledge by `knowledgeRef` is compiled with
        // that bundle in its place; the file as sent is what GET
        // /scenario/source answers. The file may also leave out a part the
        // schema does not ask for (the theme's colours, a policy, a world
        // table, the setup's sections); each takes its default here, so the
        // package passes the prepared check. A scenario the server restores
        // at boot never comes this way and loads as it was saved.
        const compileInput = withScenarioSourceDefaults(withReferencedKnowledge(scenarioJson as Record<string, unknown>));
        if (studioPreparation && typeof sourceId === 'string') studioPreparing.set(sourceId, compileVisitor);
        const compiled = await runCompileScenario(compileInput, {
          provider,
          model,
          cache: true,
          seedText,
          seedUrl,
          webSearch: compileWebSearch,
          maxSearches: compileMaxSearches,
          apiKey: compileCredentials.apiKey,
          anthropicKey: compileCredentials.anthropicKey,
          ...(requestedBaseUrl && !compileRouting ? { baseUrl: requestedBaseUrl } : {}),
          ...(compileRouting ? { stayOnProvider: true } : {}),
          telemetry: compileTelemetry,
          signal: cut.signal,
          onProgress(hookName: string, status: string) {
            res.write(`event: progress\ndata: ${JSON.stringify({ hook: hookName, status })}\n\n`);
          },
        }).finally(() => {
          if (studioPreparation && typeof sourceId === 'string' && studioPreparing.get(sourceId) === compileVisitor) studioPreparing.delete(sourceId);
        });

        if (cut.signal.aborted) {
          console.log('[scenarios] compile not kept: its request was cut before it ended');
          return;
        }

        // Checked again under the compiled id: the compile took a while, and
        // another compile or a store may have taken the id since.
        if (compileIdTaken(compileVisitor, compiled.id, studioPreparation)) {
          console.warn('[scenarios] compile not kept: its id was taken while it ran');
          res.write(`event: error\ndata: ${JSON.stringify({ error: scenarioIdTakenMessage(compiled.id) })}\n\n`);
          res.end();
          return;
        }

        // The digest of the file as sent, read at once: nothing waits between
        // the check above, the package's entry and its marks.
        const preparedDigest = scenarioSourceDigestNow(scenarioJson);

        // Into the catalog only, where it leaves its visitor's memory store
        // if they had stored it (a Studio preparation keeps its maker's own
        // draft). The response is a stream whose headers went out before the
        // compile, so it cannot carry a cookie; the editor that compiled it
        // posts /scenario/switch with the id from `complete`, which makes it
        // that visitor's pick.
        enterCatalog(compiled.id, { scenario: compiled, source: 'compiled' }, studioPreparation ? compileVisitor : undefined);
        compiledEntryInfo.set(compiled.id, {
          enteredAt: Date.now(),
          address: serverMode === 'hosted_demo' ? IpRateLimiter.getIp(req, clientIpHeader) : null,
        });
        // The file as sent, its digest and, for a Studio preparation, its
        // maker: GET /scenario/source answers the file, a run of the package
        // records the digest, and GET /scenarios lists it to its maker alone.
        const revision = randomUUID();
        preparedSources.set(compiled.id, { source: scenarioJson as Record<string, unknown>, digest: preparedDigest, preparedAt: Date.now(), grounded: compileGrounded, revision });
        recordScenarioSourceDigest(compiled, preparedDigest);
        if (studioPreparation) studioMakers.set(compiled.id, compileVisitor);
        else studioMakers.delete(compiled.id);
        makeRoomAfter(compiled.id);

        // Snapshot compile telemetry into the ring buffer so /retry-stats
        // aggregates compile:* schemas alongside runtime schemas, and emit
        // the rollup as SSE so the dashboard can render per-hook attempts
        // and fallbacks immediately without polling the endpoint.
        const compileSnap = compileTelemetry.snapshot();
        if (Object.keys(compileSnap.schemaRetries).length > 0) {
          retryRing.push(compileSnap.schemaRetries as PerRunSchemaRetries);
          if (retryRing.length > RETRY_RING_MAX) {
            retryRing.splice(0, retryRing.length - RETRY_RING_MAX);
          }
          persistRetryRing();
        }
        const perHookMetrics: Record<string, { attempts: number; fromFallback: boolean }> = {};
        for (const [key, bucket] of Object.entries(compileSnap.schemaRetries)) {
          perHookMetrics[key.replace(/^compile:/, '')] = {
            attempts: bucket.attempts,
            fromFallback: bucket.fallbacks > 0,
          };
        }
        res.write(`event: compile_metrics\ndata: ${JSON.stringify({
          hooks: perHookMetrics,
          totalFallbacks: compileSnap.fallbacks.length,
        })}\n\n`);

        res.write(`event: complete\ndata: ${JSON.stringify({ id: compiled.id, version: compiled.version, departments: compiled.departments.length, hooks: Object.keys(compiled.hooks).filter(k => (compiled.hooks as any)[k]).length, ...(searchSkipped ? { searchSkipped } : {}), ...(studioPreparation ? { revision } : {}) })}\n\n`);
        res.end();
      } catch (err) {
        if (!res.headersSent) {
          writeJsonError(res, err, 500);
        } else if (!res.destroyed && !res.writableEnded) {
          res.write(`event: error\ndata: ${JSON.stringify(ownKeyAt !== null && refusesKey(err)
            ? { error: KEY_REFUSED_WORDS, code: 'key_refused', provider: ownKeyAt }
            : { error: String(err) })}\n\n`);
          res.end();
        }
      }
      return;
    }

    // POST /clear drops the caller's own current run: a run in flight is
    // stopped (reason user_aborted), and its other viewers (the visitor's
    // other tabs) are told with `run_cleared`. An optional `{ runKey }`
    // body names the run the page held: a page posts /clear and its next
    // run together, and a /clear that lands after the new run opened names
    // the old one, so it stops nothing. A key of another visitor's run is
    // refused, unless the request brings that run's token: it comes from the
    // tab that started it. A caller with no run of their own clears nothing:
    // the anonymous run they may be watching is not theirs.
    if (req.url === '/clear' && req.method === 'POST') {
      let body: { runKey?: unknown; stop?: unknown } = {};
      try {
        const raw = await readBody(req, maxRequestBodyBytes);
        if (raw.trim()) {
          const parsed: unknown = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) body = parsed as { runKey?: unknown; stop?: unknown };
        }
      } catch (err) {
        if (err instanceof RequestBodyTooLargeError) {
          writeJsonError(res, err);
          return;
        }
        // Not JSON: read as the empty body the dashboard sends.
      }
      const visitorId = readVisitorId(req);
      const answer = (status: number, payload: Record<string, unknown>) => {
        res.writeHead(status, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify(payload));
      };
      const named = typeof body.runKey === 'string' && body.runKey.length > 0 ? body.runKey : null;
      const claim = named === null ? null : runClaimOf(req);
      const claimed = liveRuns.claimed(claim);
      const own = claimed && claimed.key === named ? claimed : liveRuns.current(visitorId);
      if (body.stop === true && named === null) {
        answer(400, { error: 'Stop requires a run key' });
        return;
      }
      // A Digital Twin request whose scenario still compiles has opened no
      // run: ending its wait is what stops it.
      if (leaveWaitingTwins(visitorId, named ?? undefined, claim) && named !== null) {
        answer(200, { cleared: true, runKey: named });
        return;
      }
      if (named !== null && named !== own?.key) {
        const other = liveRuns.get(named);
        if (other && other.visitorId !== visitorId) {
          answer(403, { error: 'Not your run' });
        } else {
          answer(200, { cleared: false, reason: body.stop === true && !own ? 'no_run' : 'not_current' });
        }
        return;
      }
      if (!own) {
        answer(200, { cleared: false, reason: 'no_run' });
        return;
      }
      if (body.stop === true && (own.ended || !own.inFlight)) {
        answer(200, { cleared: false, reason: 'ended' });
        return;
      }
      liveRuns.clear(own, 'cleared', visitorId);
      answer(200, { cleared: true, runKey: own.key });
      return;
    }

    // POST /forget-keys lets go of the visitor's keys: those the body names
    // by the fields a request brings them in (`{ "keys": ["apiKey"] }`), or,
    // with no body, every one. What holds none of them goes on: a run or a
    // chat on the server's own key, or on another key of theirs.
    if (req.url === '/forget-keys' && req.method === 'POST') {
      let keys: readonly VisitorKeyField[] = VISITOR_KEY_FIELDS;
      try {
        const raw = await readBody(req, maxRequestBodyBytes);
        const named: unknown = raw.trim() ? (JSON.parse(raw) as { keys?: unknown } | null)?.keys : undefined;
        if (named !== undefined) {
          const fields: readonly unknown[] = Array.isArray(named) ? named : [];
          keys = VISITOR_KEY_FIELDS.filter(field => fields.includes(field));
          if (keys.length === 0 || keys.length !== new Set(fields).size) {
            res.writeHead(400, { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
            res.end(JSON.stringify({ error: `keys must name one or more of ${VISITOR_KEY_FIELDS.join(', ')}`, code: 'bad_keys' }));
            return;
          }
        }
      } catch (err) {
        writeJsonError(res, err, 400);
        return;
      }
      const visitorId = readVisitorId(req);
      // The visitor's own run, and the one this tab started where another id
      // than the browser's holds it: either can hold a key of theirs, and so
      // can the chats of either id.
      const claimed = claimedRun(req);
      const ids = new Set([visitorId, claimed?.visitorId ?? visitorId]);
      ids.delete(ANONYMOUS_VISITOR);
      // A Digital Twin whose scenario still compiles holds the key its request
      // brought, and would open and run on it: it opens none. The visitor's
      // own go, and the one whose token this brings.
      leaveWaitingTwins(visitorId === ANONYMOUS_VISITOR ? null : visitorId, undefined, runClaimOf(req), keys);
      const runs = new Set([visitorId === ANONYMOUS_VISITOR ? undefined : liveRuns.current(visitorId), claimed]);
      // The runs their chats went to: those, else on a local server the
      // shared run they watch, which stays. Of its agents, those they asked
      // go: another visitor who asks the same run keeps theirs.
      const chatRuns = new Set([visitorId === ANONYMOUS_VISITOR ? undefined : liveRuns.watched(visitorId), claimed]);
      const holders = [...runs].filter((run): run is LiveRun => run !== undefined && runHoldsKey(run, keys));
      // A chat agent being built right now is not in the pool yet: its request closes it once it is.
      for (const chat of chatsInFlight) {
        if (!holdsVisitorKey(chat.keys, keys)) continue;
        if (ids.has(chat.visitorId) || (claimed && chat.runKey === claimed.key)) chat.keysForgotten = true;
      }
      // Agents built on the example run or a saved run hold the key the chat
      // brought as well: they go with the rest.
      let chatAgentsDropped = 0;
      for (const id of ids) chatAgentsDropped += chatAgentPool?.clearPoolOfVisitor(id, keys) ?? 0;
      for (const run of chatRuns) if (run) chatAgentsDropped += chatAgentPool?.clearPool(run.key, keys, run === claimed ? undefined : ids) ?? 0;
      // A run that goes takes its other agents with it (onDrop, above).
      for (const run of holders) liveRuns.clear(run, 'keys_forgotten', visitorId);
      res.writeHead(200, { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
      res.end(JSON.stringify({ runConfigsDropped: holders.length, chatAgentsDropped }));
      return;
    }

    if (req.url === '/setup' && req.method === 'GET') {
      // Where a run is set up: Run, with the figures of the next run open.
      res.writeHead(302, { Location: '/sim?tab=quickstart&focus=run-settings' });
      res.end();
      return;
    }

    // Rate limit status endpoint
    // Post-simulation colonist chat
    // POST /chat/forget: lets go of the agents that hold one conversation
    // of the caller's. The Chat tab's Clear gives the conversation a new id
    // at once, so no later question reaches the cleared one; this closes
    // the agent that still holds what was said in it.
    if (req.url === '/chat/forget' && req.method === 'POST') {
      try {
        const { conversation } = JSON.parse(await readBody(req, maxRequestBodyBytes));
        if (typeof conversation !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(conversation)) {
          res.writeHead(400, { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
          res.end(JSON.stringify({ error: 'conversation must be 1 to 64 letters, digits, hyphens or underscores', code: 'bad_conversation' }));
          return;
        }
        const visitorId = readVisitorId(req);
        const claimed = claimedRun(req);
        // Each request of the conversation still in flight is told, and one
        // still building its agent closes it: the visitor's own, and those
        // on the run this tab started, whichever id they were asked under.
        for (const chat of chatsInFlight) {
          const own = visitorId !== ANONYMOUS_VISITOR && chat.visitorId === visitorId;
          if (chat.conversation === conversation && (own || (claimed && chat.runKey === claimed.key))) chat.cleared = true;
        }
        // A caller with no cookie holds no agent past its answer. A live
        // run's agents are the visitor's where the run is their own, or the
        // one this tab started, by its token: the anonymous run a server
        // shares with every browser that watches it is not one visitor's to
        // clear.
        const owners = [
          ...(visitorId === ANONYMOUS_VISITOR ? [] : [{ visitor: visitorId, runKey: liveRuns.current(visitorId)?.key }]),
          ...(claimed ? [{ runKey: claimed.key }] : []),
        ];
        let dropped = 0;
        for (const owner of owners) dropped += chatAgentPool?.clearPoolOfConversation(conversation, owner) ?? 0;
        res.writeHead(200, { 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
        res.end(JSON.stringify({ dropped }));
      } catch (err) {
        writeJsonError(res, err, 400);
      }
      return;
    }

    if (req.url === '/chat' && req.method === 'POST') {
      let inflightSlot = false;
      /** This request among those in flight, while it is. */
      let inFlight: ChatInFlight | null = null;
      /** The provider the answer is asked of on a visitor's own key, once that is known. */
      let ownKeyAt: string | null = null;
      try {
        const parsed = JSON.parse(await readBody(req, maxRequestBodyBytes));
        const {
          agentId, message, history, apiKey, anthropicKey,
          runKey: chatRunKey, leader: chatLeader, run: chatRunName, conversation: chatConversation,
        } = parsed;
        if (refuseUnencryptedKeys(req, res, clientIpHeader !== null, { apiKey, anthropicKey })) return;
        if (!agentId || !message) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'agentId and message required', code: 'bad_request' }));
          return;
        }
        // `run` names a run that answers for every visitor: `example`, the
        // record the build ships, or a saved run's session id. `conversation`
        // is the id the visitor's browser gave this conversation.
        const namedRun = chatRunName === undefined || chatRunName === null ? null : chatRunName;
        if (namedRun !== null && (typeof namedRun !== 'string' || !/^[A-Za-z0-9-]{1,80}$/.test(namedRun))) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'run must be "example" or the id of a saved run', code: 'bad_run' }));
          return;
        }
        const conversationId = chatConversation === undefined || chatConversation === null ? null : chatConversation;
        if (conversationId !== null && (typeof conversationId !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(conversationId))) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'conversation must be 1 to 64 letters, digits, hyphens or underscores', code: 'bad_conversation' }));
          return;
        }
        if (namedRun !== null && chatRunKey !== undefined && chatRunKey !== null) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Send run or runKey, not both.', code: 'bad_run' }));
          return;
        }
        /** The person the chat is with: their id, never a part of their name. */
        const personId = String(agentId);
        // Hard caps on attacker-controlled inputs. Each /chat fires a
        // multi-thousand-token LLM call against the host's API key, so
        // unchecked message + history bytes are a direct cost-drain
        // vector (one POST with 100KB of crafted history is a 25k+
        // token call). Buckets are conservative — real human chats are
        // a few hundred bytes; a 4KB cap on the live message and 32KB
        // on cumulative history covers any real conversation.
        const MAX_MESSAGE_BYTES = 4_096;
        const MAX_HISTORY_BYTES = 32_768;
        const MAX_HISTORY_TURNS = 32;
        const messageBytes = Buffer.byteLength(String(message), 'utf-8');
        if (messageBytes > MAX_MESSAGE_BYTES) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `message exceeds ${MAX_MESSAGE_BYTES} bytes (got ${messageBytes})`, code: 'too_long' }));
          return;
        }
        if (Array.isArray(history)) {
          if (history.length > MAX_HISTORY_TURNS) {
            res.writeHead(413, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `history exceeds ${MAX_HISTORY_TURNS} turns (got ${history.length})`, code: 'too_long' }));
            return;
          }
          let total = 0;
          for (const h of history) {
            total += Buffer.byteLength(String(h?.content ?? ''), 'utf-8');
            if (total > MAX_HISTORY_BYTES) {
              res.writeHead(413, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: `history exceeds ${MAX_HISTORY_BYTES} bytes (cumulative content)`, code: 'too_long' }));
              return;
            }
          }
        }

        // The run the chat reads: the caller's own current run, else, while
        // they have none, the anonymous run they watch. A `runKey` in the
        // body may name only that run, or the one the request brings the
        // token of: a key read out of a public session replay must not reach
        // another visitor's characters, their memories or their histories.
        // The dashboard sends the key of the run it shows, so a page that
        // shows one run is never answered from another the server holds for
        // the same visitor.
        const chatVisitor = readVisitorId(req);
        const claimed = claimedRun(req);
        const liveChatRun = claimed && claimed.key === chatRunKey ? claimed : liveRuns.watched(chatVisitor);
        if (chatRunKey !== undefined && chatRunKey !== null && chatRunKey !== liveChatRun?.key) {
          res.writeHead(403, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ error: 'Not your run', code: 'not_your_run' }));
          return;
        }
        // A named run is nobody's live run: its people answer on the keys
        // the request brings, else the host's, never on a run's own.
        const chatRun = namedRun === null ? liveChatRun : undefined;

        const ownChatCredentials = {
          apiKey: normalizeCredential(apiKey),
          anthropicKey: normalizeCredential(anthropicKey),
        };
        if (serverMode === 'hosted_demo' && !hasProviderCredentials(ownChatCredentials) && fromAnotherSite(req, allowedOrigins)) {
          writeCrossSiteRefusal(res);
          return;
        }
        // On the hosted demo a chat that brings no key of its own, on a run
        // the visitor's own key paid for, runs on that run's key and
        // provider: the run is the visitor's (their cookie names it, or it
        // is the one their tab started, by its token) and its people are the
        // run's, so the chat is billed as the run was. A chat on a host-paid
        // run is host-paid. Elsewhere a chat runs on the keys it brings,
        // else the environment's. A /setup run's keys are in its config; a
        // Digital Twin run, which has none, keeps its own.
        const runOwnKeys = chatRun?.config ?? chatRun?.ownKeys;
        const runChatCredentials = {
          apiKey: normalizeCredential(runOwnKeys?.apiKey),
          anthropicKey: normalizeCredential(runOwnKeys?.anthropicKey),
        };
        const chatCredentials = serverMode === 'hosted_demo'
          && !hasProviderCredentials(ownChatCredentials)
          && hasProviderCredentials(runChatCredentials)
          ? runChatCredentials
          : ownChatCredentials;
        const asking: ChatInFlight = {
          visitorId: chatVisitor, runKey: chatRun?.key ?? null, conversation: conversationId, keys: chatCredentials, cleared: false, keysForgotten: false,
        };
        inFlight = asking;
        chatsInFlight.add(asking);
        // Whether a key it runs on was forgotten, or its conversation cleared, since this request arrived.
        const keysForgottenSince = (): boolean => asking.keysForgotten;
        const conversationClearedSince = (): boolean => asking.cleared;
        const chatUserKey = hasProviderCredentials(chatCredentials);
        // The hosted demo's model policy (hosted-model-policy.ts), checked
        // before the chat limit counts the request.
        const chatRouting = hostedModelRouting({
          hostedDemo: serverMode === 'hosted_demo',
          env,
          credentials: chatCredentials,
          requestedProvider: runOwnKeys?.provider,
        });
        // Routed to one provider, the chat runs on that one's key alone.
        if (chatRouting?.payer === 'visitor') asking.keys = { apiKey: chatRouting.apiKey, anthropicKey: chatRouting.anthropicKey };
        if (chatRouting?.payer === 'refused') {
          console.log('  [demo-mode] /chat refused: a host-paid chat needs the host OpenAI key');
          // The page says this refusal in its own words, with the way on: the visitor's own key.
          writeHostedRefusal(res, chatRouting, 'host_closed');
          return;
        }

        // Concurrency cap: rejects bursts before they can spawn N
        // parallel LLM calls in flight. Applies even to user-keyed
        // requests because a single laptop spamming requests with a
        // valid key still hammers the server's outbound connection
        // pool and the LLM provider's rate limit. The slot is taken
        // before a saved run is read from the store, so a burst of
        // requests for saved runs reads the store no more than the cap
        // allows at once.
        if (chatInflight >= chatConcurrencyCap) {
          res.writeHead(429, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'Too many concurrent chat requests. Try again in a moment.',
            code: 'busy',
          }));
          return;
        }
        chatInflight++;
        inflightSlot = true;

        // Import chat agent system (lazy to avoid startup cost)
        const chatAgents = chatAgentPool ??= await import('../runtime/agents/chat-agents.js');
        const { extractColonistLife, extractColonistMemories, extractColonistRoster, extractRunTurns } = chatAgents;
        const getOrCreateChatAgent = options.chatAgent ?? chatAgents.getOrCreateChatAgent;

        // A named run is read, and its leader and person found, before the
        // hour's limit counts the request: a run the server does not hold,
        // a leader it does not have, or a person who is not in that
        // leader's colony, spends none of the visitor's messages.
        let namedSource: ChatRunSource | undefined;
        if (namedRun !== null) {
          const found = namedRun === EXAMPLE_CHAT_RUN ? exampleChatRun() : await savedChatRun(namedRun);
          if (!found) {
            res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify(namedRun === EXAMPLE_CHAT_RUN
              ? { error: 'No example run ships with this copy.', code: 'no_example_run' }
              : { error: 'This saved run is gone from the server.', code: 'run_gone' }));
            return;
          }
          if (chatLeader !== undefined && chatLeader !== null && (typeof chatLeader !== 'string' || !leadersOfRun(found.events).includes(chatLeader))) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: `No leader named ${JSON.stringify(chatLeader)} in this run.`, code: 'bad_leader' }));
            return;
          }
          if (!personInRun(found.events, personId, typeof chatLeader === 'string' ? chatLeader : undefined)) {
            res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify({ error: 'That person is not in this run.', code: 'person_not_in_run' }));
            return;
          }
          namedSource = found;
        }

        // A saved run on a model on this machine (its first frame records
        // which, and a digest of where), and a run held here with no config
        // of its own (a Digital Twin run, or one read back after a restart),
        // is answered on that model, at the address the run was given, else
        // this server's own for its provider, and nowhere else: its
        // people's memories are the run's, and they go nowhere the run did
        // not, whatever keys the request or the server hold. A run whose
        // address was another is refused, with what to set, before the
        // hour's limit counts the request. The hosted demo runs no model on
        // a visitor's machine and keeps its own policy.
        const recordedRouting = serverMode === 'hosted_demo' ? undefined
          : namedSource ? namedSource.modelRouting
            : chatRun && !chatRun.config ? modelRoutingOfFrame(chatRun.metaFrame) : undefined;
        const savedRouting = recordedRouting && !hasKeyField(recordedRouting.provider) ? recordedRouting : undefined;
        let savedLocalChat: { provider: string; model?: string; baseUrl?: string } | undefined;
        if (savedRouting) {
          if (!isTextProvider(savedRouting.provider)) {
            res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify({ error: `This run ran on ${savedRouting.provider}, a provider this server cannot call.`, code: 'run_provider_unknown' }));
            return;
          }
          const savedAddress = baseUrlFor(savedRouting.provider, { baseUrl: chatRun?.ownKeys?.baseUrl }, env);
          if (savedRouting.addressDigest && addressDigest(savedRouting.provider, savedAddress) !== savedRouting.addressDigest) {
            const variable = providerFacts(savedRouting.provider).urlEnv ?? 'the address variable';
            res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify({
              error: `This run ran on ${savedRouting.provider} at another address than this server's (${savedAddress ?? 'none'}). `
                + `Set ${variable} to the address the run used, then ask again.`,
              code: 'run_address_differs',
            }));
            return;
          }
          const savedModel = savedRouting.models.agentReactions ?? savedRouting.models.commander;
          savedLocalChat = {
            provider: savedRouting.provider,
            ...(savedModel ? { model: savedModel } : {}),
            ...(savedAddress ? { baseUrl: savedAddress } : {}),
          };
          // It runs on none of the keys the request brought, so one taken away while the run was read is none of its own.
          asking.keys = {};
          asking.keysForgotten = false;
        }

        // Rate-limit chat per IP per hour. Runs against the host's
        // key unless a session key was provided in the request body,
        // in which case the caller is paying and the cap is bypassed
        // (same contract as /setup and /compile). 200/hour leaves
        // plenty of headroom for real host-billed users exploring
        // colonist conversations.
        // The hour's allowance as this answer leaves it, sent with the
        // answer so the page can say it without a request of its own.
        let chatAllowance: { limit: number; remaining: number; resetAt: number } | undefined;
        if (rateLimiter && !chatUserKey) {
          const ip = IpRateLimiter.getIp(req, clientIpHeader);
          const { allowed, remaining, resetAt, limit, scope } = rateLimiter.consumeChat(ip);
          if (!allowed) {
            res.writeHead(429, {
              'Content-Type': 'application/json',
              'X-RateLimit-Limit': String(limit),
              'X-RateLimit-Remaining': '0',
              'X-RateLimit-Reset': String(Math.floor(resetAt / 1000)),
            });
            res.end(JSON.stringify({
              error: `Chat rate limit exceeded. Maximum ${limit} messages per hour. Try again later.`,
              code: scope === 'demo' ? 'limit_demo' : 'limit_visitor',
              limit,
              remaining: 0,
              resetAt,
            }));
            return;
          }
          if (remaining < 5) {
            console.log(`  [rate-limit] /chat: ${remaining} remaining of ${limit}`);
          }
          chatAllowance = { limit, remaining, resetAt };
        }

        // The chat route builds agents from the run's event buffer. If there
        // is no run (the visitor has not run one, the buffer went with the
        // idle time, or the visitor hit /clear) there is nothing to build
        // from. Phrase the error so users understand it is a server-side
        // emptiness, not "the run you just finished is gone forever".
        if (!namedSource && (!chatRun || chatRun.buffer.length === 0)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: 'Server has no simulation in memory right now. Start a run on the Run tab, or reload this page so your saved events restore from cache.',
            code: 'no_run',
          }));
          return;
        }
        if (chatRun) liveRuns.touch(chatRun);
        if (chatRun?.dropped) {
          res.writeHead(409, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ error: 'This run has been cleared.', code: 'run_cleared' }));
          return;
        }

        // Extract sim events and find colonist profile
        const runSimEvents: any[] = namedSource ? namedSource.events : simEventsOf(chatRun!);
        const reactsAs = (r: any) => r.agentId === personId;

        // A pair run holds two colonies of the same people, one under each
        // leader. The character speaks from one of them: the leader the
        // request names, else the first leader under whom they reacted, so
        // their memories, their roster and their agent are that colony's
        // alone and never a mix of two lives.
        const runLeaders: string[] = [];
        for (const e of runSimEvents as any[]) {
          const name = typeof e.leader === 'string' ? e.leader : '';
          if (name && !runLeaders.includes(name)) runLeaders.push(name);
        }
        if (chatLeader !== undefined && chatLeader !== null && (typeof chatLeader !== 'string' || !runLeaders.includes(chatLeader))) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: `No leader named ${JSON.stringify(chatLeader)} in this run.`, code: 'bad_leader' }));
          return;
        }
        const reactedUnder = (runSimEvents as any[]).find(e =>
          e.type === 'agent_reactions' && typeof e.leader === 'string' && e.leader && (e.data?.reactions || []).some(reactsAs),
        )?.leader as string | undefined;
        // A person with no words of their own under any leader is still in
        // the run: the first leader whose latest snapshot lists them.
        const listedUnder = reactedUnder === undefined
          ? runLeaders.find(name => extractColonistRoster((runSimEvents as any[]).filter(e => e.leader === name)).some(p => p.agentId === personId))
          : undefined;
        const leaderName: string | undefined = typeof chatLeader === 'string' ? chatLeader : reactedUnder ?? listedUnder ?? runLeaders[0];
        const simEvents = leaderName
          ? (runSimEvents as any[]).filter(e => e.leader === leaderName)
          : runSimEvents;

        const agentReactions = simEvents
          .filter((e: any) => e.type === 'agent_reactions')
          .flatMap((e: any) => (e.data?.reactions || []).filter(reactsAs));
        const colonist = agentReactions[0];

        // Extract the full agent roster from the latest systems_snapshot so
        // the chat agent knows who else exists. Without this, the agent
        // confabulates fake bios for any name the user invents.
        const roster = extractColonistRoster(simEvents);
        // The person's own line in it. Someone who never reacted is named,
        // and given their role, department and age, from this line.
        const listed = roster.find(p => p.agentId === personId);
        if (namedSource && !colonist && !listed) {
          res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ error: 'That person is not in this run under that leader.', code: 'person_not_in_run' }));
          return;
        }

        // Build colonist profile
        const profile = {
          agentId: personId,
          name: colonist?.name || listed?.name || personId,
          age: colonist?.age ?? listed?.age,
          marsborn: colonist?.marsborn ?? listed?.marsborn,
          role: colonist?.role ?? listed?.role,
          department: colonist?.department ?? listed?.department,
          specialization: colonist?.specialization,
          hexaco: colonist?.hexaco,
          psychScore: colonist?.psychScore,
          boneDensity: colonist?.boneDensity,
          radiation: colonist?.radiation,
        };

        // Extract simulation memories for this colonist. The nouns are the
        // run's, whatever scenario this visitor has picked since.
        // A saved run of a scenario the catalog no longer holds keeps the
        // nouns its own frames recorded and takes neutral words for the
        // rest ("tick", "leader"), never Mars Genesis's.
        const runScenario = namedSource
          ? customScenarioCatalog.get(namedSource.scenarioId)?.scenario
            ?? (namedSource.scenarioId === marsScenario.id ? marsScenario : undefined)
          : chatRun!.scenario ?? customScenarioCatalog.get(chatRun!.scenarioId)?.scenario ?? marsScenario;
        const runLabels = runScenario?.labels;
        // The turns the person lived, where the run's snapshots say: they
        // remember those turns alone. A turn's deaths are taken as the turn
        // begins, before its event, so someone who died at Turn 5 holds no
        // memory of Turn 5 or of Turn 6.
        const lived = extractColonistLife(personId, simEvents) ?? undefined;
        // Someone who died knows the people of the turns they lived: the
        // roster they are told is the one the last snapshot before their
        // death held, never the people who came after. The latest roster
        // above still says who is in the run.
        const livedTo = lived?.diedTurn;
        const knownRoster = livedTo === undefined
          ? roster
          : extractColonistRoster(simEvents.filter((e: any) => typeof e.data?.turn !== 'number' || e.data.turn < livedTo));
        const memories = extractColonistMemories(personId, simEvents, runLabels?.timeUnitNoun, runLabels)
          .filter(m => !lived || (m.turn >= lived.joinedTurn && (lived.diedTurn === undefined || m.turn < lived.diedTurn)));
        // The turns this life ran through, each with its year: the character
        // is told these and the leader, which no memory or roster line names.
        const turns = extractRunTurns(simEvents);
        // The Chat tab opens once the first turn is done, so the run may
        // still be going: its turns so far are then not the run's. The
        // run has ended once its buffer holds the `complete` frame, as
        // /results reads it.
        const runEnded = namedSource ? namedSource.ended : chatRun!.buffer.some(msg => msg.startsWith('event: complete\n'));
        // A run cancelled or cut by a provider error ends with a `complete`
        // frame too, one that says `aborted`: its last turn may not have
        // finished, so its turns are not told as the whole run.
        const runStopped = namedSource
          ? namedSource.stopped
          : chatRun!.buffer.some(msg => msg.startsWith('event: complete\n') && completeFrameAborted(msg));

        // Get or create the agent (lazy init with memory seeding). The pool
        // keys it by run and leader, so two visitors talking to one
        // colonist id in two runs, or one visitor talking to the same
        // person under each leader, get agents with their own memories;
        // and by whether the run had ended, so the first chat after the
        // end gets an agent made from the whole run.
        const envDefaultProvider = env.ANTHROPIC_API_KEY && !env.OPENAI_API_KEY ? 'anthropic' : 'openai';
        const provider = chatRouting
          ? chatRouting.provider
          : savedLocalChat
            ? savedLocalChat.provider
            : resolveProviderFromCredentials(chatRun?.config?.provider, chatCredentials, envDefaultProvider);
        if (chatUserKey && !savedLocalChat && hasKeyField(provider)) ownKeyAt = provider;
        // A named run answers for every visitor, so its conversation is the
        // visitor's own: the pool keys the agent by the visitor and by the
        // conversation's id. A caller with no cookie shares the anonymous
        // visitor with every other such caller, whatever conversation id
        // each sends, so each of their requests gets an agent of its own,
        // told the history it carries and closed once it has answered. A
        // live run is one visitor's already; its agents are keyed by the
        // conversation only when the request names one.
        const anonymousOnNamedRun = namedSource !== undefined && chatVisitor === ANONYMOUS_VISITOR;
        const conversationKey = anonymousOnNamedRun ? randomUUID() : conversationId ?? undefined;
        // A chat on the run's own provider, when that is neither OpenAI nor
        // Anthropic (a model on this machine) or the run has an address of
        // its own (an OpenAI-compatible server on this machine), speaks with
        // the run's own model at the run's own address: the machine may hold
        // no other, and the chat goes nowhere the run did not.
        const runConfig = chatRouting ? null : chatRun?.config ?? null;
        const runModelChat = savedLocalChat
          ? {
            ...(savedLocalChat.model ? { model: savedLocalChat.model } : {}),
            ...(savedLocalChat.baseUrl ? { baseUrl: savedLocalChat.baseUrl } : {}),
          }
          : runConfig && runConfig.provider === provider && (!hasKeyField(provider) || !!runConfig.baseUrl)
            ? {
              model: runConfig.models.agentReactions ?? runConfig.models.commander,
              ...(runConfig.baseUrl ? { baseUrl: runConfig.baseUrl } : {}),
            }
            : {};
        const agentOptions: Parameters<typeof getOrCreateChatAgent>[2] = {
          provider,
          ...runModelChat,
          // A saved run on a model on this machine takes no key: none goes to its address.
          apiKey: savedLocalChat ? undefined : chatCredentials.apiKey,
          anthropicKey: savedLocalChat ? undefined : chatCredentials.anthropicKey,
          visitorKeyIdleMs: STALE_BUFFER_MS,
          isRunDropped: () => (chatRun?.dropped ?? false) || keysForgottenSince() || conversationClearedSince(),
          ...(chatRouting || savedLocalChat ? { stayOnProvider: true } : {}),
          settlementNoun: namedSource?.settlementNoun ?? runLabels?.settlementNoun,
          populationNoun: namedSource?.populationNoun ?? runLabels?.populationNoun,
          labels: runLabels,
          // An empty reading (a run whose snapshots begin at the turn of the death) falls back to the latest roster.
          roster: knownRoster.length > 0 ? knownRoster : roster,
          runKey: namedSource ? namedSource.key : chatRun!.key,
          leader: leaderName,
          turns,
          runEnded,
          runStopped,
          ...(lived ? { lived } : {}),
          ...(namedSource ? { visitor: chatVisitor } : {}),
          asker: chatVisitor,
          ...(conversationKey !== undefined ? { conversation: conversationKey } : {}),
        };
        // The visitor forgot their keys while this agent was being built: it
        // would hold a key they took back. The pool refuses to keep one
        // (isRunDropped), and one that was kept is closed and sent nothing.
        const built = await getOrCreateChatAgent(profile, memories, agentOptions).catch((error: unknown) => {
          if (keysForgottenSince() || conversationClearedSince()) return null;
          throw error;
        });
        if (!built || keysForgottenSince() || conversationClearedSince()) {
          built?.release?.();
          if (built && !options.chatAgent) chatAgents.dropChatAgent(chatAgents.chatAgentPoolKey(profile, agentOptions));
          res.writeHead(409, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify(keysForgottenSince()
            ? { error: 'Your keys were forgotten while this answer was being prepared.', code: 'keys_forgotten' }
            // The visitor cleared the conversation while its agent was being built: it is closed and sent nothing.
            : { error: 'This conversation was cleared while this answer was being prepared.', code: 'conversation_cleared' }));
          return;
        }
        const { session, isNew, release, model } = built;

        // A conversation the server let go (its agent left the pool, or the
        // server restarted) comes back as a new agent with no memory of
        // what was said. The request carries the conversation so far, so
        // the new agent is told it with the first message it gets.
        const earlier = isNew ? earlierChatMessages(history, String(message)) : [];
        // The records of the person that bear on this question go to the
        // model with it, each under its id, and the model names the ones
        // its answer rests on. The route knows what it gave, so the answer
        // can say what it drew on.
        const given = recordsForQuestion(memories, String(message));
        const asked = questionWithRecords(String(message), given);
        const outgoing = earlier.length > 0
          ? `${chatHistoryPreamble(earlier, profile.name)}\n\n${asked}`
          : asked;

        // Send message through the agent session (full history + memory + RAG automatic)
        const askedAt = Date.now();
        // A request that carries `stream: true` is answered as it is
        // written: the head goes out now, the words as the model writes
        // them, and everything a whole answer carries as the last event.
        const answerStream = parsed.stream === true ? openAnswerStream(res, corsHeaders) : null;
        const result = await (answerStream
          ? replyAsWritten(session as unknown as ChatSession, outgoing, answerStream)
          : session.send(outgoing)
        ).finally(() => {
          release?.();
          if (anonymousOnNamedRun && !options.chatAgent) chatAgents.dropChatAgent(chatAgents.chatAgentPoolKey(profile, agentOptions));
        });
        // The caller went away mid-answer (Stop on the page): nobody is left to write to.
        if (answerStream?.gone) return;
        const { model: responseModel, modelId } = result as { model?: unknown; modelId?: unknown };
        const reportedModel = responseModel ?? modelId;
        const chatModel = typeof reportedModel === 'string' && reportedModel.trim() ? reportedModel : model;
        const seconds = Math.round((Date.now() - askedAt) / 100) / 10;
        // The reply ends on the line that names the records it rests on:
        // the line is read and taken off the answer. An id the model was
        // not given is dropped.
        const replied = readNamedRecords(String(result.text ?? ''), given);
        // A reply that holds nothing but that line is no answer: the request fails, and the page offers it again.
        if (!replied.answer) throw new Error('The model wrote no answer.');
        const turnTitles = new Map<number, string>();
        for (const e of simEvents as any[]) {
          if (e.type === 'turn_start' && typeof e.data?.turn === 'number' && e.data.title && e.data.title !== 'Director generating...') {
            turnTitles.set(e.data.turn, String(e.data.title));
          }
        }

        // Surface per-turn token usage + cost so the dashboard footer
        // can fold chat spend into the run-total display. Without this,
        // the cost readout only reflected the simulation pipeline and
        // users racked up chat charges invisibly.
        const usage = (result as { usage?: { totalTokens?: number; costUSD?: number; promptTokens?: number; completionTokens?: number; cacheReadTokens?: number; cacheCreationTokens?: number } }).usage ?? {};
        const answer = {
          reply: replied.answer,
          ...(chatModel ? { aiAuthorship: { model: chatModel, fields: ['reply'] } } : {}),
          // Every record the model was given for this question, each marked
          // named or not, and how long the answer took.
          sources: sourcesOf(given, replied.named, turnTitles),
          seconds,
          colonist: profile.name,
          agentId: personId,
          ...(leaderName ? { leader: leaderName } : {}),
          ...(namedRun !== null ? { run: namedRun } : {}),
          memorySeeded: memories.length,
          firstMessage: isNew,
          // The hour's free messages as they stand now, after this one;
          // absent where the chat ran on the caller's own key or the server
          // sets no limit. An answer that began before the hour turned is
          // sent the new hour's figures, read without spending a message.
          ...(chatAllowance && rateLimiter ? (() => {
            const now = rateLimiter.checkChat(IpRateLimiter.getIp(req, clientIpHeader));
            // The answer that takes the hour's last message across every address says so, so the page waits with everyone.
            return now.scope === 'demo'
              ? { limit: now.limit, remaining: 0, resetAt: now.resetAt, scope: 'demo' }
              : { limit: now.limit, remaining: now.remaining, resetAt: now.resetAt };
          })() : {}),
          usage: {
            totalTokens: usage.totalTokens ?? 0,
            costUSD: usage.costUSD ?? 0,
            promptTokens: usage.promptTokens ?? 0,
            completionTokens: usage.completionTokens ?? 0,
            cacheReadTokens: usage.cacheReadTokens ?? 0,
            cacheCreationTokens: usage.cacheCreationTokens ?? 0,
          },
        };
        if (answerStream) {
          answerStream.end('answer', answer);
        } else {
          res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json' });
          res.end(JSON.stringify(answer));
        }
      } catch (err) {
        // The provider refused the visitor's own key: said as that, with the provider's name, so the page can say so where the key is kept.
        const refused = ownKeyAt !== null && refusesKey(err) ? { error: KEY_REFUSED_WORDS, code: 'key_refused', provider: ownKeyAt } : null;
        if (!res.headersSent) {
          if (refused) {
            res.writeHead(401, { ...corsHeaders, 'Content-Type': 'application/json' });
            res.end(JSON.stringify(refused));
          } else {
            writeJsonError(res, err, 500);
          }
        } else if (!res.writableEnded) {
          // A streamed answer failed after its head went out: the stream
          // says so in a fixed sentence and ends; what went wrong (a
          // provider's own error text among it) is logged here only.
          console.error('[chat] streamed answer failed:', err);
          res.write(`event: failed\ndata: ${JSON.stringify(refused ?? { error: 'The answer could not be finished.', code: 'failed' })}\n\n`);
          res.end();
        }
      } finally {
        // Only release if THIS request actually claimed a slot.
        // Early-return paths (validation failures, rate-limit 429s)
        // exit before chatInflight++, so we'd otherwise decrement
        // somebody else's slot.
        if (inflightSlot) chatInflight--;
        if (inFlight) chatsInFlight.delete(inFlight);
      }
      return;
    }

    // GET /results[?run=<key>] — full structured simulation results
    // including verdict, of the named run, else of the caller's current run
    // (the anonymous run while they have none of their own). Reconstructs
    // per-leader payloads from the run's SSE buffer so consumers get the
    // same rich data the dashboard sees, without having to scrape raw
    // events themselves. The answer varies by cookie, so no cache keeps it.
    if ((req.url === '/results' || req.url?.startsWith('/results?')) && req.method === 'GET') {
      const runKey = namedRunKey(req.url);
      liveRuns.sweep();
      const run = runKey !== null ? liveRuns.get(runKey) : liveRuns.watched(readVisitorId(req));
      if (runKey !== null && !run) {
        writeUnknownRun(res, runKey);
        return;
      }
      if (run) liveRuns.touch(run);
      res.writeHead(200, { ...corsHeaders, 'Content-Type': 'application/json', ...PER_VISITOR_HEADERS });
      res.end(JSON.stringify(run
        ? { ...resultsOf(run), runKey: run.key, scenarioId: run.scenarioId, inFlight: run.inFlight }
        : { ...buildResultsPayloadFromEventBuffer([]), runKey: null }));
      return;
    }

    if (req.url === '/rate-limit' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json', ...(rateLimiter ? { 'Cache-Control': 'no-store' } : {}) });
      res.end(JSON.stringify(rateLimitAnswer(req, sentByOwnPage(req, allowedOrigins))));
      return;
    }

    // Cross-run schema-retry aggregate for production reliability
    // telemetry. Reads the rotating ring of the last N completed runs
    // and rolls up calls/attempts/fallbacks per Zod schema so operators
    // can answer "is this model retrying too much on CommanderDecision?"
    // without scraping individual run results.
    //
    // Query params:
    //   ?limit=N — only aggregate the last N runs from the ring
    // Health endpoint — lightweight liveness + version check. Used by
    // monitors + CI/CD smoke tests to confirm the server came up cleanly
    // and which paracosm build is running. Cheap to hit: no LLM calls,
    // no ring-buffer iteration, just the current counters.
    if (req.url === '/health' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        // Cloudflare sits in front; make sure a stale health snapshot
        // does not get cached at the edge and mislead monitors.
        'Cache-Control': 'no-store, max-age=0',
        ...corsHeaders,
      });
      res.end(
        JSON.stringify({
          status: 'ok',
          version: PARACOSM_VERSION,
          uptimeSeconds: Math.round(process.uptime()),
          runCount: retryRing.length,
          runsInFlight: liveRuns.inFlightCount(),
          runsHeld: liveRuns.heldCount(),
          maxRuns: liveRuns.maxRuns,
        }),
      );
      return;
    }

    // ── Stored sessions: save / list / replay ───────────────────────
    //
    // Lets visitors replay a previously-saved demo via SSE instead of
    // triggering a fresh LLM-powered run. Save is gated by ADMIN_WRITE
    // (existing flag) — admin runs a good demo, hits POST /admin/sessions/save,
    // the in-memory event buffer (with per-event wall-clock timestamps)
    // gets written to SQLite. Public /sessions returns the metadata
    // listing; public /sessions/:id/replay streams the events back at
    // the original pacing (or accelerated via ?speed=N).

    // Saves the run named with ?run=<key>, else the admin's current run.
    if ((req.url === '/admin/sessions/save' || req.url?.startsWith('/admin/sessions/save?')) && req.method === 'POST') {
      if (!requireAdminToken(req, res)) return;
      if (!sessionStore) {
        res.writeHead(503, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session store unavailable' }));
        return;
      }
      const runKey = namedRunKey(req.url);
      const run = runKey !== null ? liveRuns.get(runKey) : liveRuns.watched(readVisitorId(req));
      if (runKey !== null && !run) {
        writeUnknownRun(res, runKey);
        return;
      }
      if (!run || run.buffer.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'no buffered events to save' }));
        return;
      }
      try {
        // Build the timestamped event array from the run's recording (the
        // buffer, with any frames its trim took before the run's save was
        // decided, read back from its recording file). For events whose
        // timestamp is 0 (rehydrated from disk pre-timestamp-tracking), use
        // the next known timestamp so replay pacing stays monotonic instead
        // of bunching at the start.
        const now = Date.now();
        let events: TimestampedEvent[];
        if (run.framesLost) {
          // The buffer no longer holds every frame and no recording file
          // holds the rest: the whole run is its committed session.
          const stored = run.savedSessionId !== null ? await sessionStore.getSession(run.savedSessionId) : null;
          if (!stored) {
            res.writeHead(409, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify({ error: "the run's buffer no longer holds every frame, and no saved session holds the run" }));
            return;
          }
          events = stored.events;
        } else {
          const recording = await runRecording(run);
          if (!recording) {
            res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
            res.end(JSON.stringify({ error: "the run's recording is not whole: a frame its buffer trimmed could not be read back" }));
            return;
          }
          events = recording.frames.map((sse, i) => ({
            ts: recording.timestamps[i] || now,
            sse,
          }));
        }
        // An admin save is pinned: listed to every visitor, never evicted.
        const result = await sessionStore.saveSession(events, undefined, { pinned: true });
        const totalStored = await sessionStore.count();
        res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({
          ...result,
          eventCount: events.length,
          totalStored,
        }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: String(err) }));
      }
      return;
    }

    // Admin scenario delete: drops a single auto-persisted compiled
    // scenario from disk + the in-memory catalog. Builtins (mars,
    // lunar) are protected — those ship with the engine and can't be
    // removed via API. Disk-loaded scenarios from the hand-curated
    // /scenarios directory are also protected so an admin click on a
    // catalog card never wipes a tracked draft. Effectively the
    // catalog gain a per-card delete affordance for compiled
    // scenarios only.
    const adminScenarioMatch = req.url
      ? req.url.match(/^\/admin\/scenarios\/([^/?#]+)$/)
      : null;
    if (adminScenarioMatch && req.method === 'DELETE') {
      if (!requireAdminToken(req, res)) return;
      const id = decodeURIComponent(adminScenarioMatch[1]);
      const entry = customScenarioCatalog.get(id);
      // A scenario visitors stored in memory under this id goes from every
      // visitor's store; the catalog's entry, if any, is handled below.
      const dropFromMemory = (): number => dropFromEveryMemoryStore(id);
      if (!entry) {
        const memoryDeleted = dropFromMemory();
        if (memoryDeleted > 0) {
          console.log(`[scenarios] admin deleted ${id} from ${memoryDeleted} visitor memory store(s)`);
          res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
          res.end(JSON.stringify({ deleted: true, id, fileDeleted: false, catalogDeleted: false, metaDeleted: false, memoryDeleted }));
          return;
        }
        res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'scenario_not_found', id }));
        return;
      }
      if (entry.source === 'builtin') {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'cannot_delete_builtin', id }));
        return;
      }
      if (entry.source === 'disk') {
        // Hand-curated drafts in scenarios/ are tracked in git for the
        // operator's deployment. Admin delete from the dashboard would
        // bypass that workflow. Refuse and tell the user to remove the
        // file via their normal repo flow.
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({
          error: 'cannot_delete_curated_disk_scenario',
          id,
          message: 'Disk-loaded scenarios are tracked in scenarios/. Remove the file via your repo to delete.',
        }));
        return;
      }
      // Compiled-from-seed scenarios: drop disk file (best-effort) +
      // in-memory catalog + meta map. A visitor whose cookie still names
      // it reads as having no pick and gets the default, Mars Genesis.
      const privateCompile = privateCompiledIds.delete(id);
      if (privateCompile && entry) endFinishedJobsOf(entry.scenario);
      const fileDeleted = !privateCompile && deletePersistedCompiledScenario(scenarioDir, id);
      const catalogDeleted = customScenarioCatalog.delete(id);
      const metaDeleted = compiledScenarioMeta.delete(id);
      compiledEntryInfo.delete(id);
      compiledBriefOwners.delete(id);
      studioMakers.delete(id);
      preparedSources.delete(id);
      groundingCitationsByScenarioId.delete(id);
      const memoryDeleted = dropFromMemory();
      if (!privateCompile) console.log(`[scenarios] admin deleted ${id} (file=${fileDeleted} catalog=${catalogDeleted} meta=${metaDeleted} memory=${memoryDeleted})`);
      res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
      res.end(JSON.stringify({
        deleted: true,
        id,
        fileDeleted,
        catalogDeleted,
        metaDeleted,
        memoryDeleted,
      }));
      return;
    }

    // Admin destructive wipe: clears the runs + sessions tables and
    // optionally the v3-*.json artifact files in the runs directory
    // (run output and imported copies).
    // Same admin gate as /admin/sessions/save above. Returns the
    // counts of deleted rows + files.
    if (req.url === '/admin/data/wipe' && req.method === 'POST') {
      if (!requireAdminToken(req, res)) return;
      let body: { wipeRuns?: boolean; wipeSessions?: boolean; wipeOutput?: boolean; wipeEventBuffer?: boolean } = {};
      try {
        const raw = await readBody(req, maxRequestBodyBytes);
        if (raw) body = JSON.parse(raw);
      } catch (err) {
        void err; // Empty body is fine — defaults below.
      }
      const wipeRuns = body.wipeRuns !== false;
      const wipeSessions = body.wipeSessions !== false;
      const wipeOutput = body.wipeOutput === true;
      // Default-on: the live runs' buffers are the SSE replay source.
      // Leaving them intact while wiping every other store means a page
      // reload re-renders the just-wiped run from its buffer, which
      // surprised users and looked like Wipe All wasn't actually working.
      // Runs in flight are left alone: they are some visitor's live run.
      const wipeEventBuffer = body.wipeEventBuffer !== false;

      const result: { runs: number; sessions: number; outputFiles: number; eventBuffer: boolean; runsKept?: number } = { runs: 0, sessions: 0, outputFiles: 0, eventBuffer: false };
      // A wipe that deletes the saved sessions: a save whose recording is
      // still being read is not committed; one already committing is waited
      // for, so the wipe deletes it; a save that starts now waits for the
      // wipe.
      const wipesSessions = Boolean(wipeSessions && sessionStore);
      let finishWipe: () => void = () => {};
      const wipe = new Promise<void>(resolve => { finishWipe = () => resolve(); });
      if (wipesSessions) {
        wipeGeneration += 1;
        wipeInProgress = wipe;
      }
      try {
        if (wipesSessions) await Promise.all([...savesCommitting]);
        if (wipeRuns && runHistoryStore?.wipeAll) {
          result.runs = await runHistoryStore.wipeAll();
        }
        if (wipeSessions && sessionStore) {
          result.sessions = await sessionStore.wipeAll();
        }
        if (wipeEventBuffer) {
          // Every visitor's finished runs go, with their files under
          // .live-runs/; their pages are told with run_cleared.
          result.runsKept = liveRuns.dropFinished(wipesSessions ? run => runsWiped.add(run) : undefined);
          result.eventBuffer = true;
        }
        if (wipeOutput) {
          const outputDir = runsDir;
          if (existsSync(outputDir)) {
            for (const file of readdirSync(outputDir)) {
              if (isRunOutputFileName(file)) {
                try {
                  unlinkSync(resolve(outputDir, file));
                  result.outputFiles += 1;
                } catch (err) {
                  void err; // Best-effort; one failure shouldn't abort the rest.
                }
              }
            }
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ wiped: result }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: String(err) }));
      } finally {
        if (wipeInProgress === wipe) wipeInProgress = null;
        finishWipe();
      }
      return;
    }

    // The session routes match on the parsed path, so a query (`?speed=`)
    // never sends a replay request to the metadata route.
    const sessionsPath = req.url?.startsWith('/sessions') ? new URL(req.url, 'http://localhost').pathname : null;
    const sessionMetaId = sessionsPath !== null ? /^\/sessions\/([^/]+)$/.exec(sessionsPath)?.[1] ?? null : null;
    const sessionReplayId = sessionsPath !== null ? /^\/sessions\/([^/]+)\/replay$/.exec(sessionsPath)?.[1] ?? null : null;

    // The example runs every visitor may open: the pinned sessions and the
    // session the landing page replays, while the store holds it. The
    // Library lists them to a visitor who has no run of their own.
    if (sessionsPath === '/sessions/examples' && req.method === 'GET') {
      if (!sessionStore) {
        res.writeHead(503, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session store unavailable' }));
        return;
      }
      try {
        const examples = await readExampleRuns(sessionStore, landingSessionId(resolve(__dirname, '../dashboard/dist')));
        // The list changes with a release that brings another example. A cache in front of the server keeps it five minutes, not hours of its own choosing, and a browser asks again each time.
        res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=0, s-maxage=300', ...corsHeaders });
        res.end(JSON.stringify({ examples }));
      } catch (err) {
        console.warn('[sessions] the example runs were not read:', err);
        res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'examples_unavailable' }));
      }
      return;
    }

    if (sessionsPath === '/sessions' && req.method === 'GET') {
      if (!sessionStore) {
        res.writeHead(503, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session store unavailable' }));
        return;
      }
      try {
        const answer = await sessionsAnswer(req, sessionStore);
        res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders, ...PER_VISITOR_HEADERS });
        res.end(JSON.stringify(answer));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: String(err) }));
      }
      return;
    }

    // Session metadata-only probe — `GET /sessions/:id` (no `/replay`
    // suffix) returns the session meta without the full event stream
    // so the client can validate a replay id before opening an
    // EventSource. Without this, a bogus ?replay=X URL produced an
    // invisible 404-retry loop on the SSE layer with no user signal.
    if (sessionsPath?.startsWith('/sessions/') && sessionReplayId === null && req.method === 'GET') {
      if (!sessionStore) {
        res.writeHead(503, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session store unavailable' }));
        return;
      }
      const id = sessionMetaId;
      if (!id) {
        res.writeHead(400, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'invalid session id' }));
        return;
      }
      const session = await sessionStore.getSession(id);
      if (!session) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session not found', id }));
        return;
      }
      // The brief a run started from goes only to the visitor whose run it
      // was, or with an admin-saved session, on the hosted demo.
      const meta = briefHiddenFrom(session, req)
        ? { ...session.meta, seedText: undefined }
        : session.meta;
      res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders, ...PER_VISITOR_HEADERS });
      res.end(JSON.stringify({ meta }));
      return;
    }

    if (sessionReplayId !== null && req.method === 'GET') {
      if (!sessionStore) {
        res.writeHead(503, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session store unavailable' }));
        return;
      }
      const url = new URL(req.url ?? '/', 'http://localhost');
      const id = sessionReplayId;
      const speedRaw = url.searchParams.get('speed');
      // Default replay mode is INSTANT (no pacing) — when the user clicks
      // a cached run from the Library / Load menu, they want to scrub
      // through it like a saved file, not watch it play out in real time.
      // The original wall-clock pacing is still available via explicit
      // `?speed=1` (or any number) for callers that want replay-theater.
      // `?speed=instant` and the omitted-param default both bypass pacing
      // entirely.
      const isInstant = !speedRaw || speedRaw === 'instant' || speedRaw === '0';
      const speed = isInstant ? 0 : Math.max(0.25, Math.min(50, parseFloat(speedRaw) || 1));
      const session = await sessionStore.getSession(id);
      if (!session) {
        res.writeHead(404, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'session not found', id }));
        return;
      }
      // SSE stream: same headers as /events. By default events are
      // delivered as fast as the socket allows so the dashboard
      // visualization populates immediately. Pass `?speed=1` (or any
      // positive number) to fall back to the original wall-clock pacing
      // scaled by that factor (1 = real-time, 4 = 4x faster, 0.5 = half).
      if (!admitStream(req, res, corsHeaders)) return;
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-store, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        ...corsHeaders,
      });
      let cancelled = false;
      req.on('close', () => { cancelled = true; });
      res.on('close', () => { cancelled = true; });
      // A replay is shared by its link, but the brief the run started from
      // follows the metadata route's rule: only the visitor whose run it
      // was reads it, on the hosted demo.
      const hideBrief = briefHiddenFrom(session, req);
      void (async () => {
        const provenance = session.meta.provenance
          ?? recordedRunProvenance(session.events.map(event => event.sse))
          ?? makeRunProvenance({});
        // The stream ends with `replay_done`: the saved run has played in
        // whole, and the dashboard keeps it rather than taking the closed
        // stream for a lost connection and reading the run again.
        if (session.events.length === 0) {
          res.end(`event: provenance\ndata: ${JSON.stringify({ provenance })}\n\n${REPLAY_DONE_FRAME}`);
          return;
        }
        let first = true;
        let prevTs = session.events[0].ts;
        for (const ev of session.events) {
          if (cancelled || res.destroyed) return;
          if (!isInstant) {
            const delay = Math.max(0, (ev.ts - prevTs) / speed);
            if (delay > 0) await new Promise(r => setTimeout(r, delay));
            prevTs = ev.ts;
          }
          try {
            // A response with no room waits until its frame has gone to
            // the reader's socket, so a reader that does not read holds a
            // buffer's worth of the session, never the whole of it.
            const frame = publicResultFrame(ev.sse);
            const visible = hideBrief ? withoutBrief(frame) : frame;
            const outgoing = first ? withRunProvenance(visible, provenance) : visible;
            first = false;
            const written = writeFrame(res, outgoing);
            if (written) await written;
          } catch {
            return;
          }
        }
        try { res.end(REPLAY_DONE_FRAME); } catch { /* socket already closed */ }
      })();
      return;
    }

    if (req.url?.startsWith('/retry-stats') && req.method === 'GET') {
      const url = new URL(req.url, 'http://localhost');
      const limitRaw = url.searchParams.get('limit');
      const limit = limitRaw ? Math.max(1, Math.min(RETRY_RING_MAX, parseInt(limitRaw, 10) || RETRY_RING_MAX)) : undefined;
      const schemaWindow = limit ? retryRing.slice(-limit) : retryRing;
      const forgeWindow = limit ? forgeRing.slice(-limit) : forgeRing;
      const cacheWindow = limit ? cacheRing.slice(-limit) : cacheRing;
      const providerErrorWindow = limit ? providerErrorRing.slice(-limit) : providerErrorRing;
      const schemaAgg = aggregateSchemaRetries(schemaWindow);
      const forgeAgg = aggregateForgeStats(forgeWindow);
      const cacheAgg = aggregateCacheStats(cacheWindow);
      const providerErrorAgg = aggregateProviderErrors(providerErrorWindow);
      res.writeHead(200, { 'Content-Type': 'application/json', ...corsHeaders });
      res.end(JSON.stringify({
        ...schemaAgg,
        forges: forgeAgg,
        caches: cacheAgg,
        providerErrors: providerErrorAgg,
      }));
      return;
    }

    if (req.url === '/setup' && req.method === 'POST') {
      try {
        const rawConfig = JSON.parse(await readBody(req, maxRequestBodyBytes));
        // JSON.parse('null') returns null and JSON.parse('"x"') returns
        // a string; both crash the field reads below with a TypeError
        // that bubbles out as the unhelpful "Cannot read properties of
        // null (reading 'apiKey')" the user sees in the launch banner.
        // Reject non-object bodies up front with a 400 the dashboard's
        // mapLaunchErrorToMessage already surfaces as a friendly hint.
        if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Setup payload must be a JSON object.' }));
          return;
        }
        const config = rawConfig as Record<string, unknown> & {
          apiKey?: unknown;
          anthropicKey?: unknown;
          actors?: unknown;
          forkFrom?: unknown;
        };
        if (refuseUnencryptedKeys(req, res, clientIpHeader !== null, config)) return;

        // The run's scenario: the one the body names (Settings and the
        // re-run button at the top level, the Quickstart tab under
        // quickstart), else a fork's parent's, else the visitor's pick,
        // else the server's default. It supplies every setup value the body
        // omits (start time, time per turn, population, seed, turns, key
        // personnel). The Quickstart tab posts only the leaders, turns and
        // seed, so without the scenario here an Atlas Lab run started at
        // "Month 2035" with the Mars colonists. Resolved before the rate
        // limit, so a refused or waiting request does not spend the day's run.
        const bodyScenarioId = config.scenarioId ?? (config.quickstart as { scenarioId?: unknown } | undefined)?.scenarioId;
        const forkParentScenarioId = (config.forkFrom as
          | { parentArtifact?: { metadata?: { scenario?: { id?: unknown } } } }
          | undefined)?.parentArtifact?.metadata?.scenario?.id;
        const resolvedScenario = resolveRequestScenario(
          req,
          typeof bodyScenarioId === 'string' ? bodyScenarioId : undefined,
          config.forkFrom ? forkParentScenarioId : undefined,
        );
        if (!('scenario' in resolvedScenario)) {
          writeScenarioRefusal(res, resolvedScenario);
          return;
        }
        const runScenario = resolvedScenario.scenario;
        const runScenarioSeedText = briefFor(runScenario.id, req, compiledScenarioMeta.get(runScenario.id)?.seedText) ?? null;

        // The per-IP day limit is bypassed when the request brings its own
        // provider keys. It is checked here and charged only once the run
        // is admitted, below: a request refused for any reason costs no run.
        const requestCredentials = {
          apiKey: normalizeCredential(config.apiKey),
          anthropicKey: normalizeCredential(config.anthropicKey),
        };
        const hasUserKeys = hasProviderCredentials(requestCredentials);
        if (serverMode === 'hosted_demo' && !hasUserKeys && fromAnotherSite(req, allowedOrigins)) {
          writeCrossSiteRefusal(res);
          return;
        }
        const rateIp = rateLimiter && !hasUserKeys ? IpRateLimiter.getIp(req, clientIpHeader) : null;
        const fromPage = sentByOwnPage(req, allowedOrigins);
        /** Answers 429 and returns true when the caller's IP, or every IP together, has used the day's runs. */
        const overTheDay = (): boolean => {
          if (!rateLimiter || rateIp === null) return false;
          const decision = rateLimiter.check(rateIp, fromPage);
          const { allowed, limit, scope } = decision;
          if (allowed) return false;
          console.log(`  [rate-limit] /setup blocked (${limit}/${limit} used, ${scope})`);
          const refused = runLimitRefusal(decision, {
            address: ' Add your own API keys in Settings to remove this limit.',
            demo: OWN_KEY_IN_SETTINGS,
          });
          res.writeHead(429, { 'Content-Type': 'application/json', ...refused.headers });
          res.end(JSON.stringify(refused.body));
          return true;
        };
        // Fork setups take exactly one actor (the override for the
        // forked branch). Regular setups take exactly two. Spec 2B.
        const isForkSetup = !!config.forkFrom;
        const actorsArray = Array.isArray(config.actors) ? config.actors : null;
        if (isForkSetup) {
          if (!actorsArray || actorsArray.length !== 1) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Fork setup requires exactly one actor.' }));
            return;
          }
        } else if (!actorsArray || actorsArray.length < 2) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'At least 2 actors required' }));
          return;
        }

        // The visitor whose run this is: the paracosm_visitor cookie the
        // dashboard's HTML gave the browser, else the anonymous visitor. On
        // the hosted demo every caller that sends no cookie is a different
        // person, so such a caller's run gets a visitor id of its own, sent
        // back as its cookie and in the answer (runVisitorFor).
        const { visitorId, setCookie: visitorSetCookie } = runVisitorFor(req);
        // The run this tab started before, which the new one takes the place
        // of as it does of the visitor's own, also where an older visitor id
        // holds it: the tab keeps the token of one run, so nothing could reach
        // that run once the tab has the new one's.
        const claim = runClaimOf(req);
        // Only a dashboard on this computer runs on a provider other than
        // OpenAI and Anthropic, or sends calls to an address a request
        // names. The hosted demo keeps its own providers: a request naming
        // another one (Ollama runs on the caller's own computer) is read as
        // naming none, before its models are resolved.
        const requestedSetup = config as SimulationSetupPayload;
        // An address in a request is refused, not dropped: a run never goes
        // anywhere but where its caller named, without a word.
        if (serverMode !== 'local_demo' && typeof requestedSetup.baseUrl === 'string' && requestedSetup.baseUrl.trim()) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: REQUEST_ADDRESS_REFUSAL }));
          return;
        }
        // A fork of a run on a model on this machine runs where its parent
        // ran: on the parent's provider and its recorded models, whatever
        // the request names, at this server's own address for that provider
        // (OLLAMA_BASE_URL, else its default port). An address in the
        // request is the last launch's, maybe another run's, so it is not
        // taken; a fork that cannot reach the parent's model there stops at
        // the local check with the message that says so. On the hosted demo
        // the run goes to its own providers, below.
        const parentRouting = serverMode === 'hosted_demo' ? undefined : forkParentRouting(requestedSetup.forkFrom);
        // A parent whose file records where its calls went (a digest, not the
        // address) forks only at that address: a fork never sends prompts
        // to another Ollama than the one its parent ran on.
        if (parentRouting?.addressDigest) {
          const forkAddress = baseUrlFor(parentRouting.provider, {}, env);
          if (addressDigest(parentRouting.provider, forkAddress) !== parentRouting.addressDigest) {
            const variable = providerFacts(parentRouting.provider).urlEnv ?? 'the address variable';
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: `This run ran on ${parentRouting.provider} at another address than this server's (${forkAddress ?? 'none'}). `
                + `Set ${variable} to the address the run used, then fork it again.`,
            }));
            return;
          }
        }
        const routedSetup: SimulationSetupPayload = parentRouting
          ? { ...requestedSetup, provider: parentRouting.provider, models: parentRouting.models ?? requestedSetup.models, baseUrl: undefined }
          : requestedSetup;
        const setup: SimulationSetupPayload = serverMode === 'hosted_demo' && routedSetup.provider !== undefined && !hasKeyField(routedSetup.provider)
          ? { ...routedSetup, provider: undefined }
          : routedSetup;
        const useSiteBatch = hostedBatchConcurrency !== undefined &&
          Array.isArray(setup.actors) && setup.actors.length > MIN_SIMULATION_ACTORS &&
          setup.economics?.batchConcurrency == null &&
          (setup.economics?.profileId ?? 'balanced') === 'balanced';
        let simConfig = normalizeSimulationConfig(useSiteBatch ? {
          ...setup,
          economics: { ...setup.economics, batchConcurrency: hostedBatchConcurrency },
        } : setup, runScenario);

        // Spec 2B: validate fork preconditions against the supplied
        // parent artifact before spinning up the orchestrator.
        if (simConfig.forkFrom) {
          const { parentArtifact } = simConfig.forkFrom;
          const forkTurn = simConfig.forkFrom.atTurn;
          const forkValidation = validateForkSetupPreconditions({
            parentArtifact,
            atTurn: forkTurn,
            activeScenarioId: runScenario.id,
            // Only the caller's own run in flight refuses a fork, or the one
            // its tab started; another visitor's run is theirs.
            activeRunInProgress: [...liveRuns.replacedBy(visitorId, claim)].some(run => run.inFlight),
          });
          if (!forkValidation.ok) {
            res.writeHead(forkValidation.statusCode, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
              error: forkValidation.error,
              issues: forkValidation.issues,
            }));
            return;
          }
          simConfig.forkFrom.parentArtifact = forkValidation.parentArtifact;
          // Force captureSnapshots on for forked children so they are
          // themselves forkable.
          simConfig.captureSnapshots = true;
        }

        // Demo-mode enforcement: clamp only when the run bills against
        // the host's provider keys AND the server is in hosted-demo
        // mode. On local dev (PARACOSM_HOSTED_DEMO unset) env keys
        // belong to the operator, so we trust the tiered defaults and
        // any model overrides the client sent. On the hosted Linode
        // this variable is set, so env-only requests get clamped.
        const isHostedDemo = serverMode === 'hosted_demo';
        // The hosted demo's model policy (hosted-model-policy.ts): a run on
        // the host's keys runs on OpenAI with the demo's models and caps, a
        // run on the visitor's key on that key's provider, and no call of
        // either falls back to another provider. A host with no OpenAI key
        // refuses a host-paid run, whatever other key it holds, before the
        // run counts toward the day.
        const setupRouting = hostedModelRouting({
          hostedDemo: isHostedDemo,
          env,
          credentials: requestCredentials,
          requestedProvider: simConfig.provider,
        });
        if (setupRouting?.payer === 'refused') {
          console.log('  [demo-mode] /setup refused: a host-paid run needs the host OpenAI key');
          writeHostedRefusal(res, setupRouting);
          return;
        }
        if (setupRouting) simConfig = { ...simConfig, stayOnProvider: true };
        // A run holds the keys it can use and no other, so taking another key
        // away in Settings leaves it running: on the demo the key of the
        // provider it runs on, and anywhere a search service's only where it
        // searches the web (below).
        if (setupRouting?.payer === 'visitor') {
          simConfig = { ...simConfig, apiKey: setupRouting.apiKey, anthropicKey: setupRouting.anthropicKey };
        }
        if (setupRouting?.payer === 'host') {
          simConfig = applyDemoCaps(simConfig);
          console.log(
            `  [demo-mode] Capped run: turns=${simConfig.turns} pop=${simConfig.initialPopulation} ` +
            `depts=${simConfig.activeDepartments.length} models=${simConfig.models.commander}`,
          );
        }
        // A run's web search on the hosted demo uses only the search keys
        // the request names: the day's run limit does not count a run on
        // the caller's own model key, so the host's search keys would have
        // no bound there. Such a run with no search key of its own runs
        // without live search.
        const hasOwnSearchKey = [simConfig.serperKey, simConfig.firecrawlKey, simConfig.tavilyKey]
          .some(key => normalizeCredential(key) !== undefined);
        if (isHostedDemo && simConfig.liveSearch && !hasOwnSearchKey) {
          simConfig = { ...simConfig, liveSearch: false };
        }
        if (!simConfig.liveSearch) {
          simConfig = { ...simConfig, serperKey: undefined, firecrawlKey: undefined, tavilyKey: undefined, cohereKey: undefined };
        }

        // `turns` is the absolute final turn, after the demo cap. A fork
        // with none left would answer 200 here and fail in the runner.
        if (simConfig.forkFrom && simConfig.turns <= simConfig.forkFrom.atTurn) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            error: `A fork at turn ${simConfig.forkFrom.atTurn} has no turn left to run: this run ends at turn ${simConfig.turns}. Fork at an earlier turn.`,
          }));
          return;
        }

        // The config this request launches. It was a closure variable that
        // a concurrent /clear nulled during the awaits below, which
        // produced "Cannot read properties of null (reading 'actors')"
        // 400s; it is this request's own now.
        const launchConfig = simConfig;
        // The run's key, minted here so the answer and the run's
        // `active_scenario` event carry the same one, and its token, which
        // the answer alone carries.
        const launchRunKey = randomUUID();
        const launchRunToken = newRunToken();

        // Build a base RunRecord for the /setup response (line ~1830). The
        // record is NOT inserted at run-start; instead, server-app inserts
        // one enriched record per completed artifact via the onArtifact
        // callback wired into the runner functions below. That callback
        // captures artifact-derived fields (artifactPath, costUSD,
        // durationMs, mode, actorName, actorArchetype) which the Library
        // tab needs to render gallery cards and to load full artifacts.
        // Generate a bundleId once per /setup invocation when the run
        // is a multi-leader batch. Every per-artifact RunRecord then
        // shares the same bundleId so the LIBRARY can collapse them
        // into one card and the CompareModal can fetch them in one
        // query. Solo runs (1 leader) leave bundleId undefined and
        // render as solo cards exactly as today.
        const { generateBundleId } = await import('./services/bundle-id.js');
        const bundleId = launchConfig.actors.length >= 2 ? generateBundleId() : undefined;
        const runRecord = createRunRecord({
          scenarioId: runScenario.id,
          scenarioVersion: runScenario.version,
          actorConfigHash: hashActorConfig({
            actors: launchConfig.actors,
            turns: launchConfig.turns,
            seed: launchConfig.seed,
          }),
          economicsProfile: launchConfig.economics.id,
          sourceMode: serverMode,
          createdBy: hasUserKeys ? 'user' : 'anonymous',
          bundleId,
        });
        // Insert a per-artifact RunRecord at run-end: the runner fires
        // `onArtifact` for each completed leader, we enrich the base
        // record with artifact fields and use the artifact's own runId
        // so the Library tab links each card to a specific artifact.
        const persistTurns = launchConfig.turns;
        const persistSeed = launchConfig.seed;
        // The winner the launch's verdict named, once it comes: a record
        // written after it carries it, and the records written before it
        // are updated (recordWinner), so every leader of the run has it.
        let launchWinner: string | undefined;
        // What the verdict's call cost, which one record of the launch keeps.
        let launchVerdictCost: number | undefined;
        const recordLaunchVerdict = async ({ winner, costUSD }: { winner?: string; costUSD?: number }): Promise<void> => {
          if (winner !== undefined) {
            launchWinner = winner;
            await runHistoryStore.recordWinner?.(launchRunKey, winner);
          }
          if (costUSD !== undefined) {
            launchVerdictCost = costUSD;
            await runHistoryStore.recordVerdictCost?.(launchRunKey, costUSD);
          }
        };
        const onArtifactPersist = async (
          artifact: import('../engine/schema/index.js').RunArtifact,
          leader: import('../runtime/orchestrator/index.js').ActorConfig,
        ) => {
          // The actor's final cost, kept with the run for its saved
          // session whatever happens to the run-history insert below. It is
          // kept under the actor's place in the launch: an artifact's run id
          // is `<scenario>-<archetype>-<ms>`, which two actors of one
          // archetype that finish in one millisecond share.
          const actorCost = (artifact as { cost?: { totalUSD?: unknown } }).cost?.totalUSD;
          const run = liveRuns.get(launchRunKey);
          const actorIndex = (launchConfig.actors as readonly unknown[]).indexOf(leader);
          const costKey = actorIndex >= 0
            ? `actor:${actorIndex}`
            : typeof artifact.metadata?.runId === 'string' ? artifact.metadata.runId : null;
          if (run && costKey !== null && typeof actorCost === 'number' && Number.isFinite(actorCost)) {
            run.artifactCosts.set(costKey, actorCost);
          }
          try {
            const perArtifactBase = {
              ...runRecord,
              runId: artifact.metadata.runId,
              actorConfigHash: hashActorConfig({
                leader,
                turns: persistTurns,
                seed: persistSeed,
              }),
              // The launch's key, which the saved replay and the browser's
              // copy keep too, so the three name one run alike.
              runKey: launchRunKey,
            };
            const enriched = enrichRunRecordFromArtifact(perArtifactBase, artifact);
            if (launchWinner !== undefined) enriched.winner = launchWinner;
            // The run is its visitor's: recorded under the key their saved
            // sessions are stored under.
            await runHistoryStore.insertRun(enriched, { owner: sessionOwner(visitorId) });
            // A verdict that came while this record was written is written on it now.
            if (launchWinner !== undefined && enriched.winner !== launchWinner) {
              await runHistoryStore.recordWinner?.(launchRunKey, launchWinner);
            }
            if (launchVerdictCost !== undefined) await runHistoryStore.recordVerdictCost?.(launchRunKey, launchVerdictCost);
            // Remember the runId so autoSaveOnComplete can backfill
            // session_id once the broadcast's sessionStore.saveSession
            // returns. The push happens AFTER insertRun resolves so a
            // failed insert doesn't enqueue a runId that doesn't exist.
            liveRuns.get(launchRunKey)?.insertedRunIds.push(enriched.runId);
          } catch (error) {
            console.warn('[run-history] per-artifact insert failed:', error);
          }
        };

        // From here to the charge there is no await: of two requests of one
        // IP at its last run of the day, one gets the run, and a refused
        // request stops nothing. A refused request leaves the visitor's run
        // alone: over their day, or the server at its run cap. The visitor's
        // run in flight, which this run replaces and stops as it opens, does
        // not count against them, nor does a run their Clear stopped right
        // before, a Digital Twin run of theirs included, which the same
        // signal stops; every other run still settling does
        // (LiveRunRegistry.checkCapacity). The new run's runner waits for the
        // run it replaced to settle, a Digital Twin run excepted
        // (startWithConfig).
        if (overTheDay()) return;

        // startWithConfig opens the run with its active_scenario event, so a
        // page that connects later replays it too.
        const payer = setupRouting?.payer === 'visitor' ||
          (!setupRouting && apiKeyForProvider(launchConfig.provider, requestCredentials))
          ? 'own' : setupRouting?.payer === 'host' ? 'host' : 'server';
        const launched = (() => {
          try {
            const startingColony = !launchConfig.forkFrom && launchConfig.actors.length === 2
              ? projectStartingColony(launchConfig, launchConfig.actors[0], runScenario, payer === 'host')
              : undefined;
            return marsServer.startWithConfig(launchConfig, {
              startingColony,
              scenario: runScenario,
              seedText: runScenarioSeedText,
              onArtifact: onArtifactPersist,
              onVerdict: recordLaunchVerdict,
              visitorId,
              runKey: launchRunKey,
              runToken: launchRunToken,
              claim,
              payer,
              ownKeyAddress: hasUserKeys ? IpRateLimiter.getIp(req, clientIpHeader) : null,
              searchEnv: isHostedDemo ? {} : undefined,
              filledOrderCount: countMissingOrders(
                setup.actors.slice(0, launchConfig.actors.length),
                setupRouting?.payer === 'host' ? MAX_ORDER_CHARS : undefined,
              ),
            });
          } catch (err) {
            if (err instanceof RunCapacityError) return err;
            throw err;
          }
        })();
        if (launched instanceof RunCapacityError) {
          console.log(`  [runs] Refused a run for ${visitorId.slice(0, 8)}: ${launched.runsInFlight} in flight, the most is ${launched.maxRuns}`);
          writeRunCapacityRefusal(res, launched);
          return;
        }
        console.log(`  Running scenario: ${JSON.stringify(runScenario.labels?.name ?? runScenario.id)} (${JSON.stringify(runScenario.id)})`);
        launched.catch((error) => {
          console.warn('[setup] simulation failed:', error);
        });
        if (rateLimiter && rateIp !== null) {
          rateLimiter.record(rateIp, fromPage);
          const { remaining } = rateLimiter.check(rateIp, fromPage);
          console.log(`  [rate-limit] /setup: ${remaining} remaining of ${maxSims}`);
        } else if (hasUserKeys) {
          console.log(`  [rate-limit] Bypassed — user provided API keys`);
        }

        // A run in a scenario that is not the visitor's pick makes it their
        // pick. The dashboard opens /sim after a run, and a page shows a run
        // only in its own scenario; two tabs of one browser share the
        // cookie, so a tab that loaded Mars Genesis before another tab
        // picked Atlas Lab would otherwise come up without the Mars Genesis
        // run it started.
        const currentPick = resolveRequestScenario(req);
        const runPickCookie = 'scenario' in currentPick && currentPick.scenario.id === runScenario.id
          ? null
          : pickCookie(runScenario.id, pickCookieSecure);
        const setupCookies = [runPickCookie, visitorSetCookie].filter((c): c is string => typeof c === 'string');
        res.writeHead(200, {
          'Content-Type': 'application/json',
          // The answer holds the run's token: no cache keeps it.
          'Cache-Control': 'no-store',
          ...(setupCookies.length > 0 ? { 'Set-Cookie': setupCookies } : {}),
        });
        res.end(JSON.stringify({
          redirect: '/sim',
          scenarioId: runScenario.id,
          scenarioName: runScenario.labels?.name,
          // The run's key (its active_scenario event's runKey) and the
          // visitor it belongs to. A page whose stream was opened under
          // another visitor id reopens it (two tabs opened at once). The
          // token is the tab's alone: with it the tab reaches this run
          // whichever id its browser holds by then.
          runKey: launchRunKey,
          runToken: launchRunToken,
          visitorId,
          run: {
            id: runRecord.runId,
            sourceMode: runRecord.sourceMode,
            economicsProfile: runRecord.economicsProfile,
          },
        }));
      } catch (error) {
        writeJsonError(res, error);
      }
      return;
    }

    // The site's edge answers this address on the hosted demo; with none before this server there is nothing to dress.
    if (siteAnalytics && req.url?.split('?')[0] === SEASON_SCRIPT) {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    // Serve brand assets. Defensive: bot probes hit `/brand/` (empty
    // suffix) or `/brand/<dirname>`, which `existsSync` reports as
    // present but `readFileSync` then blows up on with EISDIR. The whole
    // block wraps in try/catch + the existsSync check now also requires
    // a file (not a directory) so a probe falls through to 404 instead
    // of crashing the request handler. Server logs were full of these.
    if (req.url?.split('?')[0].startsWith('/brand/')) {
      try {
        const assetsRoot = resolve(__dirname, '..', '..', 'assets');
        const brandPath = resolve(assetsRoot, req.url.split('?')[0].replace('/brand/', ''));
        // Path-traversal guard: bot probes like `/brand/../../etc/passwd`
        // resolve outside `assetsRoot`. Only serve when the resolved
        // path stays inside the allowed root. Without this, a crafted
        // suffix could read any file the server process can.
        const insideRoot = brandPath === assetsRoot || brandPath.startsWith(assetsRoot + sep);
        if (insideRoot && existsSync(brandPath) && statSync(brandPath).isFile()) {
          const ext = brandPath.split('.').pop() || '';
          const types: Record<string,string> = { svg:'image/svg+xml', png:'image/png', jpg:'image/jpeg', css:'text/css', js:'application/javascript', woff2:'font/woff2' };
          // A font file's name stands for its bytes (assets/fonts/fonts.css says so), so a browser keeps it for
          // 30 days and takes a kept one for 30 more while it asks again. The name holds no hash, so it is not immutable.
          const font = ext === 'woff2' && brandPath.startsWith(resolve(assetsRoot, 'fonts') + sep);
          res.writeHead(200, {
            'Content-Type': types[ext] || 'application/octet-stream',
            'Cache-Control': font ? 'public, max-age=2592000, s-maxage=86400, stale-while-revalidate=2592000' : 'public, max-age=300, s-maxage=60',
          });
          res.end(readFileSync(brandPath));
          return;
        }
      } catch (err) {
        console.warn(`[brand] failed to serve ${req.url}: ${(err as Error).message}`);
      }
    }

    // Serve hand-crafted diagram SVGs (system flow, etc). Single source
    // at `assets/diagrams/` — referenced from landing.html and the
    // README. Same path-traversal guard as `/brand/` and `/demo/`; same
    // file types; same cache policy.
    if (req.url?.split('?')[0].startsWith('/diagrams/')) {
      try {
        const diagramRoot = resolve(__dirname, '..', '..', 'assets', 'diagrams');
        const diagramPath = resolve(diagramRoot, req.url.split('?')[0].replace('/diagrams/', ''));
        const insideRoot = diagramPath === diagramRoot || diagramPath.startsWith(diagramRoot + sep);
        if (insideRoot && existsSync(diagramPath) && statSync(diagramPath).isFile()) {
          const ext = diagramPath.split('.').pop() || '';
          const types: Record<string, string> = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg' };
          res.writeHead(200, {
            'Content-Type': types[ext] || 'application/octet-stream',
            'Cache-Control': 'public, max-age=3600, s-maxage=300',
          });
          res.end(readFileSync(diagramPath));
          return;
        }
      } catch (err) {
        console.warn(`[diagrams] failed to serve ${req.url}: ${(err as Error).message}`);
      }
    }

    // Serve demo videos (Remotion-rendered loops shown on the landing
    // page). Long cache: rendered output is content-addressable enough
    // that the landing's <video src> changes when content changes.
    //
    // Honors HTTP Range requests so the landing-page <video controls>
    // scrubber can seek without buffering the whole file. Without this,
    // the prior implementation sent HTTP 200 + the full body even when
    // a Range header was present — Cloudflare cached that as a
    // non-rangeable response, which disabled the timeline scrubber for
    // every visitor. The mp4 itself has +faststart (moov atom at the
    // front) so the browser only needs the byte range it asked for to
    // render any timestamp.
    const demoRequestPath = req.url?.split('?')[0];
    if (demoRequestPath?.startsWith('/demo/')) {
      const demoRoot = resolve(__dirname, '..', '..', 'assets', 'demo');
      const demoPath = resolve(demoRoot, demoRequestPath.slice('/demo/'.length));
      // Path-traversal guard: same vulnerability as the /brand/ route.
      // Reject anything that resolves outside the demo asset root.
      const insideDemo = demoPath === demoRoot || demoPath.startsWith(demoRoot + sep);
      // Only a regular file is served. `/demo/` itself, or any folder under
      // it, answers 404: a folder handed to the read stream fails with EISDIR.
      const stat = insideDemo ? regularFileStat(demoPath) : undefined;
      if (stat) {
        const ext = demoPath.split('.').pop() || '';
        const types: Record<string, string> = {
          mp4: 'video/mp4', webm: 'video/webm', png: 'image/png', jpg: 'image/jpeg',
          gif: 'image/gif', vtt: 'text/vtt; charset=utf-8',
        };
        const contentType = types[ext] || 'application/octet-stream';
        const fileSize = stat.size;
        const rangeHeader = req.headers.range;

        if (rangeHeader) {
          // Parse `bytes=<start>-<end?>`. Accepts open-ended end so
          // browsers can ask for "everything from offset N onward" and
          // suffix-byte ranges (`bytes=-N`) for the last N bytes of the
          // file. Malformed headers fall through to a 416.
          const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
          if (!match) {
            res.writeHead(416, {
              'Content-Range': `bytes */${fileSize}`,
              'Content-Type': 'text/plain',
            });
            res.end('Malformed Range header');
            return;
          }
          let start: number;
          let end: number;
          if (match[1] === '' && match[2] !== '') {
            // Suffix range: "bytes=-N" → last N bytes.
            const suffix = parseInt(match[2], 10);
            start = Math.max(fileSize - suffix, 0);
            end = fileSize - 1;
          } else {
            start = match[1] === '' ? 0 : parseInt(match[1], 10);
            end = match[2] === '' ? fileSize - 1 : parseInt(match[2], 10);
          }
          if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= fileSize) {
            res.writeHead(416, {
              'Content-Range': `bytes */${fileSize}`,
              'Content-Type': 'text/plain',
            });
            res.end('Requested range not satisfiable');
            return;
          }
          end = Math.min(end, fileSize - 1);
          const chunkSize = end - start + 1;
          // Stream the requested chunk so we don't buffer the whole
          // file into memory per request.
          streamFile(res, demoPath, 206, {
            'Content-Range': `bytes ${start}-${end}/${fileSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': String(chunkSize),
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=86400',
          }, { start, end });
          return;
        }

        // No Range header: full-file response, but still advertise
        // Accept-Ranges so browsers know they can seek on subsequent
        // requests.
        streamFile(res, demoPath, 200, {
          'Content-Type': contentType,
          'Content-Length': String(fileSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'public, max-age=86400',
        });
        return;
      }
      // An npm installation keeps the poster and tracks locally and plays the hosted cut.
      if (serverMode !== 'hosted_demo'
        && (demoRequestPath === '/demo/e2e-2026-12-03.mp4' || demoRequestPath === '/demo/calm-2026-12-03.mp4' || demoRequestPath === '/demo/press-2026-12-16.mp4'
          || demoRequestPath === `/demo/${TWIN_CLIP_FILES.video}` || demoRequestPath === `/demo/${TWIN_CLIP_FILES.webm}`)) {
        res.writeHead(302, { Location: `https://paracosm.agentos.sh${demoRequestPath}` });
        res.end();
        return;
      }
    }

    // SEO + AI-crawler assets — sitemap.xml, robots.txt, llms.txt, and
    // llms-full.txt live in the dashboard's public/ tree (Vite copies
    // them to dist/ on build) but Vite only mounts that tree under its
    // own asset routes. Serve them explicitly from the root so
    // paracosm.agentos.sh/sitemap.xml + /robots.txt + /llms.txt +
    // /llms-full.txt resolve cleanly. Without these handlers Cloudflare
    // returns 404 and Search Console / GPTBot / Perplexity can't crawl.
    // /.well-known/llms.txt mirrors /llms.txt for forward-compatibility
    // with the proposed RFC location.
    if (
      req.url === '/sitemap.xml' ||
      req.url === '/robots.txt' ||
      req.url === '/llms.txt' ||
      req.url === '/llms-full.txt' ||
      req.url === '/.well-known/llms.txt'
    ) {
      try {
        // server-app.ts now lives at src/server/, dashboard at src/dashboard/.
        // Resolve relative to the parent (`..`) so the path lands on the
        // sibling dashboard tree rather than `src/server/dashboard/...`.
        const distDir = resolve(__dirname, '../dashboard/dist');
        const fileName = req.url === '/.well-known/llms.txt' ? 'llms.txt' : req.url.slice(1);
        const filePath = resolve(distDir, fileName);
        if (existsSync(filePath)) {
          const contentType = req.url === '/sitemap.xml' ? 'application/xml' : 'text/plain';
          res.writeHead(200, {
            'Content-Type': contentType + '; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
          });
          res.end(readFileSync(filePath, 'utf-8'));
          return;
        }
        res.writeHead(404); res.end();
      } catch {
        res.writeHead(404); res.end();
      }
      return;
    }

    if (req.url === '/favicon.svg' || req.url === '/favicon.png' || req.url === '/favicon.ico' || req.url === '/icon.svg' || req.url === '/apple-touch-icon.png') {
      try {
        const assetsDir = resolve(__dirname, '..', '..', 'assets');
        const favDir = resolve(assetsDir, 'favicons');
        // Apple touch icon
        if (req.url === '/apple-touch-icon.png') {
          const p = resolve(favDir, 'favicon-180.png');
          if (existsSync(p)) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' }); res.end(readFileSync(p)); return; }
        }
        // PNG routes: serve 32px PNG
        if (req.url === '/favicon.png' || req.url === '/favicon.ico') {
          const p = resolve(favDir, 'favicon-32.png');
          if (existsSync(p)) { res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' }); res.end(readFileSync(p)); return; }
        }
        // SVG routes
        const svgPath = resolve(favDir, 'icon.svg');
        const fallbackSvg = resolve(assetsDir, 'mars-genesis-icon.svg');
        const iconPath = existsSync(svgPath) ? svgPath : existsSync(fallbackSvg) ? fallbackSvg : null;
        if (iconPath) {
          res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
          res.end(readFileSync(iconPath, 'utf-8'));
        } else {
          res.writeHead(404); res.end();
        }
      } catch {
        res.writeHead(404); res.end();
      }
      return;
    }

    // ---------------------------------------------------------------------------
    // Static file serving
    // ---------------------------------------------------------------------------
    // server-app.ts is at src/server/, dashboard build at src/dashboard/dist/.
    // The leading `..` walks up to src/ before descending into dashboard.
    const distDir = resolve(__dirname, '../dashboard/dist');
    const hasViteBuild = existsSync(resolve(distDir, 'index.html'));
    const pathname = (req.url || '/').split('?')[0];

    // The digest of the saved pair run the landing page replays, written by
    // the dashboard's build (src/dashboard/vite.config.ts). A copy whose
    // build holds none answers 404, and the page says no saved run ships.
    if (pathname === '/landing-replay.json') {
      const digestPath = resolve(distDir, 'landing-replay.json');
      if (regularFileStat(digestPath)) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
        res.end(readFileSync(digestPath));
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No saved run ships with this copy.');
      }
      return;
    }

    // The example run's record Chat lists and talks with when a visitor has
    // no run on screen, written by the dashboard's build beside the digest.
    // The page asks for it only when Chat opens with no run.
    if (pathname === '/chat-example-run.json') {
      const recordPath = chatExampleRunFile();
      if (regularFileStat(recordPath)) {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
        res.end(readFileSync(recordPath));
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('No example run ships with this copy.');
      }
      return;
    }

    // Landing page at /
    if (pathname === '/' || pathname === '/index.html') {
      const landingPath = resolve(__dirname, '../dashboard/landing.html');
      if (existsSync(landingPath)) {
        // Inject the package version into the schema.org LD+JSON block
        // so search engines and social previews show the real current
        // release instead of the stale literal that sat there
        // (`0.1.0` lingered in the HTML long after we shipped 0.4.x).
        // The placeholder is what lives on disk; we swap it per-request
        // since it's a one-line string replace on a cached template.
        // The Run key says what a run costs and how long it takes: on the
        // hosted demo a free run on the host's keys, elsewhere a run on this
        // server's own keys. The replay's link opens the run the build's
        // digest names when this server holds that saved session, and says
        // so; otherwise it says it opens the demo.
        const freeRun = freeRunMinutes();
        const runHref = await landingRunHref(distDir, savedSessionIds);
        const runWords = runHref === '/sim' ? 'Open the demo' : 'Open this run in the demo';
        const keyLine = serverMode === 'hosted_demo' ? `A free run, about ${freeRun.written} minutes` : 'Runs on this server’s API keys.';
        const keySpoken = serverMode === 'hosted_demo' ? `a free run, about ${freeRun.spoken} minutes` : 'runs on this server’s API keys';
        const header = siteHeaderHtml({ page: 'landing' });
        const page = readFileSync(landingPath, 'utf-8').replace(
          /__PARACOSM_VERSION__/g,
          PARACOSM_VERSION,
        ).replaceAll('__SITE_LOOK__', () => siteLookScript('landing'))
          .replaceAll('__SITE_SKIP__', () => siteSkipHtml('lp-title'))
          .replaceAll('__SITE_HEADER__', () => header)
          .replaceAll('__SITE_FOOTER__', () => siteFooterHtml('landing'))
          .replaceAll('__LANDING_RUN_HREF__', runHref)
          .replaceAll('__LANDING_RUN_WORDS__', runWords)
          .replaceAll('__LANDING_KEY_LINE__', keyLine)
          .replaceAll('__LANDING_KEY_SPOKEN__', keySpoken);
        res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' });
        res.end(siteAnalytics ? withSiteAnalytics(page, analyticsPage(req, '/')) : page);
        return;
      }
    }

    // The blog's old addresses (src/server/blog-redirects.ts): Paracosm's
    // posts live on the AgentOS blog, so /blog, its pages, its feed and each
    // post answer a permanent redirect there, the Location read from the
    // module's table alone.
    const movedBlog = blogRedirect(pathname);
    if (movedBlog) {
      res.writeHead(301, { Location: movedBlog });
      res.end();
      return;
    }

    // The About, FAQ, Contact, Privacy, Terms and digital twin API pages
    // (src/server/site-pages.ts), in the landing page's look under the one
    // header and over the one foot. The FAQ page reads its questions from
    // the landing page's source.
    // An address with a trailing slash answers a permanent redirect to the
    // page's own address, read from the pages' table: nothing of the request
    // goes into it. The pages take no query.
    const slashed = pathname.length > 1 && pathname.endsWith('/') ? sitePageAt(pathname.slice(0, -1)) : null;
    if (slashed) {
      res.writeHead(301, { Location: SITE_PAGE_PATHS[slashed] });
      res.end();
      return;
    }
    const sitePage = sitePageAt(pathname);
    if (sitePage) {
      // Only the FAQ page reads the landing page (for its questions); the other pages skip the read.
      const landingPath = resolve(__dirname, '../dashboard/landing.html');
      const markup = sitePageHtml(sitePage, {
        version: PARACOSM_VERSION,
        landingHtml: sitePage === 'faq' && existsSync(landingPath) ? readFileSync(landingPath, 'utf-8') : null,
        keyIdleMinutes: visitorKeyIdleMinutes,
        hostedDemo: serverMode === 'hosted_demo',
        // The turns the Digital twin tab's run takes here: the route's own
        // figure, capped on the hosted demo by the demo's turn cap.
        twinTurns: serverMode === 'hosted_demo' ? Math.min(TWIN_RUN_TURNS, DEMO_EXECUTION.maxTurns) : TWIN_RUN_TURNS,
        // The worked example's recording, which only the digital twin API page draws.
        twinRecording: sitePage === 'digital-twin' ? buildTwinRecording() : null,
        // The worked example's clip under the page's keys, from assets/demo/.
        twinClip: sitePage === 'digital-twin' ? readTwinClip(resolve(__dirname, '..', '..', 'assets', 'demo'), { hosted: serverMode === 'hosted_demo' }) : null,
        // The saved run the home page plays, whose figures the FAQ and About pages show.
        savedRun: sitePage === 'faq' || sitePage === 'about' ? readSavedRun(distDir) : null,
      });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end(siteAnalytics ? withSiteAnalytics(markup, analyticsPage(req, SITE_PAGE_PATHS[sitePage])) : markup);
      return;
    }

    // API docs (TypeDoc generated). Only /docs and paths under /docs/ reach
    // this route, and it serves only what resolves inside docs/api: the
    // request path arrives as the visitor sent it, `..` segments included.
    // A real file is served first. A path that names no file answers 301 to
    // `<path>.html` when that page exists, so a link written without `.html`
    // finds its page; the page wins over a folder of the same name, as
    // TypeDoc writes both modules.html and modules/. Then a folder serves
    // its index.html.
    if (pathname === '/docs' || pathname.startsWith('/docs/')) {
      const docsDir = resolve(__dirname, '..', '..', 'docs', 'api');
      // The npm package does not ship docs/api, so an install sends the landing
      // page's and the dashboard's docs links to the hosted paracosm reference
      // instead of answering 404.
      if (!existsSync(docsDir)) {
        res.writeHead(302, { Location: 'https://docs.agentos.sh/paracosm' });
        res.end();
        return;
      }
      // A permanent redirect: the navigation, the footers and the structured
      // data all link /docs, and the module index is its page.
      if (pathname === '/docs' || pathname === '/docs/') {
        res.writeHead(301, { Location: '/docs/modules.html' });
        res.end();
        return;
      }
      let docPath = pathname.replace('/docs', '');
      if (!docPath || docPath === '/') docPath = '/modules.html';
      const filePath = resolve(docsDir, docPath.startsWith('/') ? docPath.slice(1) : docPath);
      if (filePath !== docsDir && !filePath.startsWith(docsDir + sep)) {
        sendMissingPage(req, res, 'docs');
        return;
      }
      // A path that names no file: the page with `.html` added, one trailing
      // slash dropped, answers 301. The target comes from the resolved path,
      // so it stays inside docs/api.
      const htmlPath = resolve(docsDir, docPath.slice(1).replace(/\/$/, '') + '.html');
      const redirectToPage = (): boolean => {
        let isPage = false;
        try {
          isPage = htmlPath.startsWith(docsDir + sep) && statSync(htmlPath).isFile();
        } catch {}
        if (!isPage) return false;
        const queryAt = (req.url || '').indexOf('?');
        const query = queryAt === -1 ? '' : (req.url || '').slice(queryAt);
        res.writeHead(301, { Location: `/docs/${relative(docsDir, htmlPath).split(sep).join('/')}${query}` });
        res.end();
        return true;
      };
      try {
        const { statSync } = await import('node:fs');
        const stat = statSync(filePath);
        if (stat.isFile()) {
          const ext = filePath.split('.').pop() || '';
          const mimeTypes: Record<string, string> = {
            html: 'text/html', css: 'text/css', js: 'application/javascript',
            svg: 'image/svg+xml', png: 'image/png', json: 'application/json',
            jpg: 'image/jpeg', gif: 'image/gif', woff: 'font/woff', woff2: 'font/woff2',
          };

          if (ext === 'html') {
            // Inject Paracosm theme into TypeDoc HTML
            let html = readFileSync(filePath, 'utf-8');
            // Rewrite relative asset paths to absolute /docs/ paths
            html = html.replace(/href="\.\.\/assets\//g, 'href="/docs/assets/');
            html = html.replace(/src="\.\.\/assets\//g, 'src="/docs/assets/');
            html = html.replace(/href="assets\//g, 'href="/docs/assets/');
            html = html.replace(/src="assets\//g, 'src="/docs/assets/');
            html = html.replace(/href="\.\.\/media\//g, 'href="/docs/media/');
            html = html.replace(/src="\.\.\/media\//g, 'src="/docs/media/');
            html = html.replace(/href="media\//g, 'href="/docs/media/');
            html = html.replace(/src="media\//g, 'src="/docs/media/');
            // A code sample takes focus, by keyboard or by a tap, so its Copy
            // key shows while it is pointed at or holds focus (the docs' theme).
            html = html.replace(/<pre((?:\s[^>]*)?)>(?=\s*<code)/g, (whole: string, attrs: string) => (
              /\stabindex=/.test(attrs) ? whole : `<pre${attrs} tabindex="0">`
            ));
            const home = docPath === '/modules.html';
            const tools = `<div class="pdh-first"${home ? '' : ' id="sh-page" tabindex="-1"'}>
  <span class="pdh-current">API reference v${PARACOSM_VERSION}</span>
  <button type="button" class="pdh-search" aria-label="Search the docs"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false"><circle cx="7" cy="7" r="5.5" stroke="currentColor" stroke-width="1.5"/><line x1="11" y1="11" x2="15" y2="15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span>Search</span></button>
</div>`;
            if (home) {
              // The docs home sets its own search under its heading and the
              // reference's version beside its modules (scripts/docs-home-head.mjs,
              // docs/design/small-pages-2026-12-14), so it takes no first row.
              html = html.replace(/<header class="pdh-home">([\s\S]*?)<\/header>/, (_header, content: string) =>
                `<div class="pdh-home" id="sh-page" tabindex="-1">${content}</div>`);
              html = html.replace(/(<summary class="tsd-accordion-summary" data-key="section-Modules">[\s\S]*?<\/summary>)/, (summary: string) =>
                `${summary}<p class="pdh-version">API reference v${PARACOSM_VERSION}</p>`);
            }
            // TypeDoc toolbar + page title hidden via CSS (kept in DOM so JS doesn't crash)
            // Add our CSS override + fonts + favicon + inline mobile styles
            html = html.replace('</head>',
              // The first drawing waits until the page is read (see linkedFrameAssets in site-pages.ts).
              `<link rel="expect" href="#sh-page" blocking="render"><link rel="icon" href="/favicon.png" sizes="32x32"><link rel="icon" type="image/svg+xml" href="/icon.svg"><link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png"><link href="/brand/fonts/fonts.css" rel="stylesheet"><link rel="stylesheet" href="/docs/assets/paracosm-override.css"><link rel="stylesheet" href="/brand/site-header.css?v=${PARACOSM_VERSION}">${home ? `<script src="/brand/site-pages.js?v=${PARACOSM_VERSION}" defer></script>` : ''}
${siteLookScript('docs')}
<style>
@media(max-width:1100px){
  header.tsd-page-toolbar{height:0!important;overflow:hidden!important;visibility:hidden!important;padding:0!important;margin:0!important;border:none!important}
  .container-main{display:block!important;grid-template-columns:none!important}
  .col-sidebar{display:none!important}
}
</style></head>`
            );
            // Inject nav header after <body>
            html = html.replace(/<body[^>]*>/, `$&
${siteSkipHtml('sh-page')}${siteHeaderHtml({ page: 'docs' })}
${home ? '' : tools}
<script type="module">
import { mountSiteFoot, mountSiteHeader } from '/brand/site-header.js?v=${PARACOSM_VERSION}';
const bar = document.querySelector('.sh-bar');
if (bar) mountSiteHeader(bar);
const foot = document.querySelector('footer.ft');
if (foot) mountSiteFoot(foot);
</script>
`);
            const docsBehavior = `<script>
(function(){
  var search = document.getElementById('tsd-search');
  // The key that opens the search: the first row's Search, or the docs home's search field.
  var trigger = document.querySelector('.pdh-search') || document.querySelector('.pdh-home-search input');
  if (search && trigger) {
    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'pdh-search-close';
    close.textContent = 'Close';
    search.prepend(close);
    close.addEventListener('click', function () { search.close(); });
    search.addEventListener('click', function (event) {
      if (event.target !== search) return;
      var box = search.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) search.close();
    });
    search.addEventListener('close', function () { trigger.focus(); });
    if (trigger.classList.contains('pdh-search')) {
      trigger.addEventListener('click', function () { document.getElementById('tsd-search-trigger')?.click(); });
    }
  }
  // a11y: typedoc renders <details><summary><a>...</a></summary></details>
  // for module accordion entries in the left nav. axe flags this as
  // nested-interactive (a focusable <a> inside an interactive
  // <summary>). Restructure each match by moving the <a> out of the
  // <details> entirely (as a next-sibling of <details>), so it stays
  // visible regardless of details state, and tag the parent so CSS
  // can flex chevron + link side-by-side. Re-run on every nav
  // mutation since typedoc hydrates the sidebar asynchronously.
  function fixNestedInteractive(){
    var summaries=document.querySelectorAll('details > summary.tsd-accordion-summary > a');
    for(var i=0;i<summaries.length;i++){
      var link=summaries[i];
      var summary=link.parentElement;
      var details=summary&&summary.parentElement;
      if(!details||details.tagName!=='DETAILS') continue;
      if(link.dataset.tsdExtracted) continue;
      var detailsParent=details.parentElement;
      if(!detailsParent) continue;
      var label=(link.textContent||'').trim();
      if(label) summary.setAttribute('aria-label','Toggle '+label);
      summary.removeChild(link);
      detailsParent.insertBefore(link,details.nextSibling);
      link.dataset.tsdExtracted='1';
      link.classList.add('tsd-extracted-summary-link');
      detailsParent.classList.add('tsd-fixed-accordion-row');
    }
  }
  fixNestedInteractive();
  if(window.MutationObserver){
    new MutationObserver(fixNestedInteractive).observe(document.body,{childList:true,subtree:true});
  }
})();
</script>`;
            // Keep the generator credit inside the shared page footer.
            let docsCredit = '';
            html = html.replace(/<footer\b[^>]*>([\s\S]*?)<\/footer>/i, (_match, content: string) => {
              docsCredit = content;
              return '';
            });
            html = html.replace('</body>', () =>
              `${siteFooterHtml('docs', { choices: siteAnalytics, docsCredit })}${docsBehavior}</body>`);
            res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' });
            const publicPath = countedPage(pathname, isDocsPage);
            res.end(siteAnalytics && publicPath ? withSiteAnalytics(html, analyticsPage(req, publicPath)) : html);
            return;
          }

          const content = readFileSync(filePath);
          res.writeHead(200, {
            'Content-Type': mimeTypes[ext] || 'application/octet-stream',
            'Cache-Control': 'no-cache',
          });
          res.end(content);
          return;
        }
        // The page wins over a folder of the same name.
        if (redirectToPage()) return;
        // Directory: try index.html
        if (stat.isDirectory()) {
          const indexPath = resolve(filePath, 'index.html');
          if (existsSync(indexPath)) {
            const content = readFileSync(indexPath);
            res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-cache' });
            res.end(content);
            return;
          }
        }
      } catch {
        // statSync throws when no file or folder has that name.
        if (redirectToPage()) return;
      }
      sendMissingPage(req, res, 'docs');
      return;
    }

    // Vite assets (CSS, JS, fonts)
    if (req.url?.startsWith('/assets/')) {
      const assetPath = resolve(distDir, req.url.slice(1));
      // Path-traversal guard: same vulnerability as the /brand/ and
      // /demo/ routes. Reject anything that resolves outside distDir.
      const insideDist = assetPath === distDir || assetPath.startsWith(distDir + sep);
      // A folder (`/assets/` itself, or one inside it) answers 404; reading
      // it as a file throws EISDIR.
      if (insideDist && regularFileStat(assetPath)) {
        const ext = assetPath.split('.').pop();
        // `mjs` MUST resolve to a JS MIME type — pdfjs-dist ships its
        // worker as `pdf.worker.min.mjs`, and Vite emits other ESM
        // chunks under that extension. Without it the browser sees
        // `application/octet-stream` and rejects the script under
        // strict module MIME checks, surfacing as "PDF parser failed
        // to start" with no real recovery short of a hard refresh.
        // `map` covers source-maps emitted in dev/preview bundles.
        const mimeTypes: Record<string, string> = {
          js: 'text/javascript', mjs: 'text/javascript', css: 'text/css',
          svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
          woff2: 'font/woff2', woff: 'font/woff', map: 'application/json',
          json: 'application/json', wasm: 'application/wasm',
        };
        const content = readFileSync(assetPath);
        res.writeHead(200, {
          'Content-Type': mimeTypes[ext || ''] || 'application/octet-stream',
          // The two files a page outside the build names keep one address each, so a browser asks again for them.
          'Cache-Control': pathname === '/assets/site-events.js' || pathname === '/assets/landing-run.js' ? 'no-cache' : 'public, max-age=31536000, immutable',
        });
        res.end(content);
        return;
      }
    }

    // Simulation dashboard at /sim (SPA)
    if (pathname === '/sim' || pathname.startsWith('/sim/') || pathname === '/sim/index.html') {
      // A home page Run this scenario key opens /sim/scenario/<id>: the
      // visitor's scenario pick becomes that scenario, as /scenario/switch
      // sets it, and the answer is a redirect to the Run tab with the rest of
      // the query kept, start=1 (the run key's ask to start its run on
      // Watch) included. An id no scenario has is dropped without a pick, and
      // with it start=1, so no other scenario's run starts. A
      // stored scenario still loading after a restart answers 503 with a
      // page that asks again, and an id too long to hold as a pick answers
      // 400, so neither opens another scenario. A path keeps the query's own
      // scenario parameter free: the Library filters by it and the Run tab's
      // links carry it.
      const pickPath = /^\/sim\/scenario\/([^/]+)\/?$/.exec(pathname);
      if (pickPath) {
        const asked = new URL(req.url || '/sim', 'http://localhost');
        let named = '';
        try { named = decodeURIComponent(pickPath[1]); } catch { named = ''; }
        asked.searchParams.set('tab', 'quickstart');
        const headers: Record<string, string> = { Location: `/sim${asked.search}`, 'Cache-Control': 'no-store' };
        const resolved = named.trim() ? resolveRequestScenario(req, named) : null;
        // A pick that names no scenario this visitor can run (unknown, or not runnable) starts none.
        if (!(resolved && ('scenario' in resolved || 'loading' in resolved)) && asked.searchParams.has('start')) {
          asked.searchParams.delete('start');
          headers.Location = `/sim${asked.search}`;
        }
        if (resolved && 'loading' in resolved) {
          res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Retry-After': '5', 'Cache-Control': 'no-store' });
          res.end(scenarioPickPageHtml(
            'This scenario is still loading',
            'The server restarted a moment ago and is still loading this scenario. This page tries again in 5 seconds.',
            PARACOSM_VERSION,
            5,
          ));
          return;
        }
        const cookie = resolved && 'scenario' in resolved ? pickCookie(named, pickCookieSecure) : null;
        if (resolved && 'scenario' in resolved && !cookie) {
          res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(scenarioPickPageHtml(
            'This scenario cannot open from a link',
            `Its id is too long to hold as your pick: it must percent-encode to at most ${SCENARIO_PICK_MAX_BYTES} bytes. Store it again under a shorter id to open it from a link or the Run tab.`,
            PARACOSM_VERSION,
          ));
          return;
        }
        if (cookie) {
          // The id rides in the address beside the cookie, so the Run tab can
          // say which scenario the link named in a browser that keeps no cookie.
          asked.searchParams.set('pick', named);
          headers.Location = `/sim${asked.search}`;
          headers['Set-Cookie'] = cookie;
        }
        res.writeHead(302, headers);
        res.end();
        return;
      }
      if (hasViteBuild) {
        // The build's page, with what the server knows written in: the header,
        // the opening tab's frame, its files and the answers it reads first.
        const asked = new URL(req.url || '/sim', 'http://localhost');
        const html = dashboardPageHtml(
          readFileSync(resolve(distDir, 'index.html'), 'utf-8'),
          readTabFrames(distDir),
          asked,
          await dashboardKnown(req, asked).catch((err: unknown): DashboardKnown => {
            console.warn('[dashboard] the page goes out without its answers:', err);
            return { answers: {} };
          }),
        );
        // The dashboard's HTML gives a browser its visitor id, once: the one
        // answer every dashboard load gets before any script runs. The page
        // opens /events and fetches /scenario at the same moment, so if those
        // minted ids too the stream and the run could belong to two visitors.
        // No cache may hand one visitor's id to another.
        const htmlHeaders: Record<string, string> = { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' };
        if (readVisitorId(req) === ANONYMOUS_VISITOR) {
          htmlHeaders['Set-Cookie'] = visitorCookie(randomUUID(), pickCookieSecure);
        }
        res.writeHead(200, htmlHeaders);
        res.end(siteAnalytics ? withSiteAnalytics(html, analyticsPage(req, '/sim')) : html);
        return;
      }
      // A source checkout has no dashboard build until it runs one; the npm
      // package always ships it (scripts/pack-dashboard.mjs refuses to pack without).
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('The dashboard is not built. Run `npm install` in src/dashboard, then `npm run dashboard:build` in the repository root, and reload.');
      return;
    }

    sendMissingPage(req, res, 'page');
  };

  // Every request's handler is awaited here, so an error a route did not
  // catch answers 500 (or ends a response already under way) instead of
  // rejecting the listener's promise, which Node's default unhandled
  // rejection mode turns into the process's exit.
  const server = createServer((req, res) => {
    handleRequest(req, res).catch((err: unknown) => {
      console.error('[server] request failed:', req.method, req.url?.slice(0, 200), err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json', ...corsHeaders });
        res.end(JSON.stringify({ error: 'internal_error' }));
      } else if (!res.writableEnded) {
        res.destroy();
      }
    });
  }) as MarsServer;

  // Clean up on server close: the rate limiter's timers, and the live runs'
  // pending writes (flushed, so a restart reads every run back) and timers.
  (server as Server).on('close', () => {
    clearInterval(importCleanupTimer);
    staffPosts?.stop();
    promptReadLimit.close();
    if (rateLimiter) rateLimiter.destroy();
    linkRetriesStopped = true;
    for (const timer of linkRetryTimers) clearTimeout(timer);
    linkRetryTimers.clear();
    liveRuns.close();
  });

  // A run that finished before the server last stopped, with its save not
  // yet committed, is saved now, under its run key, so it is saved once.
  for (const run of liveRuns.finishedUnsaved()) {
    console.log(`[sessions] saving run ${run.key}, which finished before the restart`);
    autoSaveOnComplete(run).catch((err) => console.warn('[sessions] save after restart failed:', err));
  }
  // A run saved before the restart whose Library link had failed is linked now.
  for (const run of liveRuns.pendingLinks()) {
    console.log(`[run-history] linking the Library records of run ${run.key}, saved before the restart`);
    void linkLibraryRecords(run, run.pendingLink!);
  }

  const marsServer = Object.assign(server, {
    startWithConfig(config: NormalizedSimulationConfig, hooks?: StartConfigHooks): Promise<void> {
      // Opening the run is synchronous: admission (RunCapacityError when the
      // server is at its cap), the replacement of the visitor's current run,
      // and the run's active_scenario event, so /setup can answer 503 before
      // any run exists.
      // The run's own copy of its scenario: an administrator's rename
      // changes the catalog's entry in place and lets its digest go, and a
      // run that waits or plays meanwhile keeps the name and the version it
      // started with, in its first frame and in its file alike.
      const catalogued = hooks?.scenario ?? marsScenario;
      noteRunSourceDigest(catalogued);
      const runScenario: ScenarioPackage = { ...catalogued };
      const playedDigest = scenarioSourceDigestOf(catalogued);
      if (playedDigest) recordScenarioSourceDigest(runScenario, playedDigest);
      const visitorId = hooks?.visitorId ?? ANONYMOUS_VISITOR;
      // Run pressed while running means start over: the visitor's run in
      // flight is replaced as this one opens, dropped (its later events go
      // nowhere) and stopped.
      const claim = hooks?.claim ?? null;
      const replacing = [...liveRuns.replacedBy(visitorId, claim)].filter(replaced => replaced.inFlight && replaced.kind !== 'intervention');
      const run = liveRuns.open({
        visitorId,
        runKey: hooks?.runKey,
        token: hooks?.runToken,
        claim,
        payer: hooks?.payer,
        startingColony: hooks?.startingColony,
        headerMetrics: !config.forkFrom && config.actors.length === 2 ? projectHeaderMetrics(runScenario) : undefined,
        ownKeyAddress: hooks?.ownKeyAddress ?? null,
        kind: config.forkFrom ? 'fork' : config.actors.length >= 3 ? 'batch' : 'pair',
        scenario: runScenario,
        seedText: hooks?.seedText ?? null,
        config,
        provenance: resolveRunProvenance(config, env),
        // A run on a model on this machine says which, and a digest of where.
        modelRouting: localModelRouting(config, env),
        forkedFrom: config.forkFrom
          ? { parentRunId: config.forkFrom.parentArtifact.metadata.runId, atTurn: config.forkFrom.atTurn }
          : null,
      });
      // A twin of theirs whose scenario still compiles is older than this run, and would replace it.
      leaveWaitingTwins(visitorId === ANONYMOUS_VISITOR ? null : visitorId, undefined, claim);
      const filledOrderCount = hooks?.filledOrderCount ?? 0;
      if (filledOrderCount > 0) console.log(`[orders] filled empty instructions for ${filledOrderCount} leader(s)`);
      // The run writes to its own buffer and viewers. Once its visitor has
      // replaced or cleared it, its last events and its end go nowhere.
      const liveBroadcast = liveRuns.broadcastFor(run);
      // What the verdict's call cost joins its leaders' for the saved run,
      // and goes with the winner to the run's records, so the Library can say
      // how the run came out and what all of it cost.
      const onVerdict = hooks?.onVerdict;
      const runBroadcast: typeof liveBroadcast = (event, data, actorId) => {
        const costUSD = verdictCostUSD(event, data);
        if (costUSD !== undefined) run.artifactCosts.set(VERDICT_COST_KEY, costUSD);
        liveBroadcast(event, data, actorId);
        const winner = verdictWinner(event, data);
        if (!onVerdict || run.dropped || (winner === undefined && costUSD === undefined)) return;
        void Promise.resolve().then(() => onVerdict({
          ...(winner === undefined ? {} : { winner }),
          ...(costUSD === undefined ? {} : { costUSD }),
        })).catch(error => {
          console.warn('[run-history] the verdict was not recorded:', error);
        });
      };
      const signal = run.controller!.signal;
      return (async () => {
        try {
          // The run this one replaced gets up to 5 s to settle first, so its
          // last model calls do not run beside this run's first. A Digital
          // Twin run it replaced is stopped by the same signal and is not
          // waited for: this run starts when it always has, and the twin's
          // own request answers once the call it has out comes back.
          if (replacing.some(replaced => replaced.inFlight)) {
            console.log(`  [setup] Run ${run.key} waits for run ${replacing.map(replaced => replaced.key).join(' and run ')}, which it replaced, to stop`);
            const waitStart = Date.now();
            while (replacing.some(replaced => replaced.inFlight) && Date.now() - waitStart < 5000) {
              await new Promise(resolve => setTimeout(resolve, 50));
            }
          }
          // Thread the run's scenario through to the pair
          // runner. Without this the runner defaults to Mars regardless
          // of which scenario the user compiled, so the page title would
          // show the custom name but the simulation would run Mars
          // hooks + content. Fork path (Spec 2B) dispatches to
          // runForkSimulation instead of the pair runner when the
          // config carries a forkFrom reference.
          if (config.forkFrom) {
            await startFork(config, runBroadcast, signal, runScenario, hooks?.onArtifact, { outputDir: runsDir, searchEnv: hooks?.searchEnv });
          } else if (config.actors.length >= 3) {
            // Tier 5 Quickstart dispatches N >= 3 leaders to the batch
            // runner (same SSE contract per leader, no verdict).
            await startBatch(config, runBroadcast, signal, runScenario, hooks?.onArtifact, undefined, { outputDir: runsDir, searchEnv: hooks?.searchEnv });
          } else {
            await startSimulations(config, runBroadcast, signal, runScenario, hooks?.onArtifact, { outputDir: runsDir, searchEnv: hooks?.searchEnv });
          }
        } finally {
          // The run's capacity slot is free once its runner has settled,
          // whether or not it was dropped before that.
          liveRuns.finish(run);
        }
      })();
    },
  });

  return marsServer;
}
