import { SearchProviderService } from '@framers/agentos-ext-web-search';
import type { ScenarioPackage } from '../../engine/types.js';

/** Identifier for the search provider that surfaced a given result.
 *  Lets the UI render a per-source provider chip and lets the
 *  grounding pass dedupe across providers. */
export type SearchProvider = 'serper' | 'tavily' | 'firecrawl';

export interface SerperResult {
  /** Result title from the search provider. */
  title: string;
  /** Canonical URL of the source. */
  link: string;
  /** Free-text snippet, usually 100-200 chars. */
  snippet: string;
  /** Optional date string, present for news-style results. */
  date?: string;
  /** Origin domain (e.g. "wikipedia.org"); derived from `link`. */
  domain: string;
  /** Which provider surfaced this result. Surfaced in the citation
   *  log so the demo viewer sees parallel-provider grounding. */
  provider: SearchProvider;
}

export interface GroundingCitation {
  /** Query that surfaced this result. Useful for showing the user
   *  WHY a particular source was attached. */
  query: string;
  /** Top results for that query (deduplicated by URL across queries). */
  sources: SerperResult[];
}

export interface GroundingProgressEvent {
  /** Phase tag drives the log-line tone in the Quickstart card. */
  kind: 'query_started' | 'query_done' | 'query_failed' | 'provider_failed' | 'complete';
  provider?: SearchProvider;
  sources?: SerperResult[];
  /** Query string. Populated for query_started/query_done/query_failed. */
  query?: string;
  /** Result count. Populated for query_done/complete. */
  resultCount?: number;
  /** Total citations collected so far. Populated for query_done/complete. */
  totalCitations?: number;
  /** Error message. Populated for query_failed. */
  error?: string;
  /** Wall-clock ms since the grounding pass started. */
  elapsedMs: number;
}

export interface GroundingResult {
  /** Per-query citation buckets. */
  citations: GroundingCitation[];
  /** Total unique sources across all queries. */
  totalSources: number;
  /** Wall-clock duration of the grounding pass in ms. */
  durationMs: number;
  /** Queries that returned 0 results or failed. Used to surface gaps. */
  emptyQueries: string[];
  /** Providers that successfully returned at least one result on at
   *  least one query. Surfaced as a chip row in the Quickstart card so
   *  the demo viewer sees which sources backed the run. */
  providersUsed: SearchProvider[];
  /** Providers that errored out for every query (e.g. Firecrawl when
   *  the account is out of credits). Logged as warn lines so the user
   *  knows why a provider didn't contribute. */
  providersFailed: Array<{ provider: SearchProvider; reason: string }>;
}

/**
 * Derive 3 search queries from the ScenarioPackage. We pick the
 * scenario's primary subject (compiled from the seed text), one
 * department-or-context query, and one crisis-flavored query so the
 * citations cover the world's setting + people + threats. Queries are
 * generic enough that Serper finds Wikipedia/news/research links
 * rather than Twitter or random forums.
 */
export function deriveGroundingQueries(scenario: ScenarioPackage): string[] {
  const queries: string[] = [];
  const subject = scenario.labels?.name || scenario.id || 'simulation scenario';
  queries.push(subject);

  // Department or context query: pick the first department label that
  // looks domain-ish (avoid generic "Operations", "Leadership"). Falls
  // back to the settlement noun + the scenario subject when no
  // departments survive the filter.
  const dept = (scenario.departments ?? [])
    .map((d) => d.label || d.id)
    .find((label) => !!label && label.length > 4 && !/operations|leadership|admin/i.test(label));
  if (dept) {
    queries.push(`${dept} best practices`);
  } else if (scenario.labels?.settlementNoun) {
    queries.push(`${scenario.labels.settlementNoun} ${subject}`);
  }

  // Crisis-flavored query so the run's stress-test events have
  // grounding. EventDefinition is the closest thing to a "crisis" in
  // ScenarioPackage; we pick the first event label that isn't a generic
  // "decision" / "outcome" wrapper.
  const eventLabel = (scenario.events ?? [])
    .map((e) => e.label)
    .find((label) => !!label && !/decision|outcome|notice/i.test(label));
  if (eventLabel) {
    queries.push(`${eventLabel} response strategies`);
  } else {
    queries.push(`${subject} crisis decision making`);
  }

  return [...new Set(queries.filter(Boolean))].slice(0, 3);
}

/** A provider result before grounding has validated its link and added its origin. */
type SearchHit = Pick<SerperResult, 'title' | 'link' | 'snippet' | 'date'>;
type GroundingSearch = (provider: SearchProvider, query: string, maxResults: number) => Promise<SearchHit[]>;

export interface GroundingOptions {
  serperApiKey?: string;
  tavilyApiKey?: string;
  firecrawlApiKey?: string;
  maxResultsPerQuery?: number;
  onProgress?: (event: GroundingProgressEvent) => void;
  search?: GroundingSearch;
}

const PROVIDER_LATE = 'The search provider did not answer within 15 seconds.';
const PROVIDER_LIMITED = "The search provider's rate limit was reached.";
const PROVIDER_FAILED = 'The search provider refused or failed the search.';
const PROVIDER_SILENT = 'Search provider did not answer.';

/** A provider's failure in words safe to return: its kind, never the provider's body. */
class ProviderFailure extends Error {}

function createGroundingSearch(keys: Pick<GroundingOptions, 'serperApiKey' | 'tavilyApiKey' | 'firecrawlApiKey'>): GroundingSearch {
  // Tavily's basic search, the depth grounding used before the extension,
  // costs one credit a search; the extension's default, advanced, costs two.
  const service = new SearchProviderService({ ...keys, tavily: { searchDepth: 'basic' } });
  return async (provider, query, maxResults) => {
    // Pinned Serper exposes its response directly. Tavily and Firecrawl
    // report failures as outcomes only through the extension's multiSearch.
    const results = provider === 'serper'
      ? await service.search(query, { provider, maxResults, signal: AbortSignal.timeout(15_000) })
        .then(({ results }) => results, (error: unknown) => {
          const name = (error as { name?: unknown } | null)?.name;
          throw new ProviderFailure(name === 'TimeoutError' || name === 'AbortError' ? PROVIDER_LATE : PROVIDER_FAILED);
        })
      : await service.multiSearch(query, { providers: [provider], fallback: false, maxResults, deadlineMs: 15_000 })
        .then(({ results, metadata }) => {
          const outcome = metadata.outcomes[provider];
          if (outcome === 'answered' || outcome === 'empty') return results;
          throw new ProviderFailure(outcome === 'late' ? PROVIDER_LATE : outcome === 'limited' ? PROVIDER_LIMITED : PROVIDER_FAILED);
        });
    return results.map(({ title, url, snippet }) => ({ title, link: url, snippet }));
  };
}

function collectSources(hits: SearchHit[], provider: SearchProvider, maxResults: number): SerperResult[] {
  const sources: SerperResult[] = [];
  for (const hit of hits) {
    if (sources.length >= maxResults) break;
    if (typeof hit.title !== 'string' || !hit.title.trim() || typeof hit.link !== 'string') continue;
    let url: URL;
    try {
      url = new URL(hit.link);
    } catch {
      continue;
    }
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) continue;
    url.hash = '';
    sources.push({
      title: hit.title,
      link: url.href,
      snippet: typeof hit.snippet === 'string' ? hit.snippet : '',
      date: hit.date,
      domain: url.hostname.replace(/^www\./, ''),
      provider,
    });
  }
  return sources;
}

/** Searches the configured providers and keeps citations in query order. */
export async function groundScenario(
  scenario: ScenarioPackage,
  options: GroundingOptions = {},
): Promise<GroundingResult | null> {
  const keys = {
    serperApiKey: options.serperApiKey ?? process.env.SERPER_API_KEY ?? '',
    tavilyApiKey: options.tavilyApiKey ?? process.env.TAVILY_API_KEY ?? '',
    firecrawlApiKey: options.firecrawlApiKey ?? process.env.FIRECRAWL_API_KEY ?? '',
  };
  const configured = [
    ['serper', keys.serperApiKey],
    ['tavily', keys.tavilyApiKey],
    ['firecrawl', keys.firecrawlApiKey],
  ] as const;
  const providers = configured.filter(([, key]) => !!key).map(([provider]) => provider);
  if (!providers.length) return null;

  const maxPerQuery = options.maxResultsPerQuery ?? 4;
  const search = options.search ?? createGroundingSearch(keys);
  const started = Date.now();
  const report = (event: Omit<GroundingProgressEvent, 'elapsedMs'>) =>
    options.onProgress?.({ ...event, elapsedMs: Date.now() - started });
  const queries = deriveGroundingQueries(scenario);
  const seenUrls = new Set<string>();
  const citations: GroundingCitation[] = [];
  const emptyQueries: string[] = [];
  const providersUsed = new Set<SearchProvider>();
  const failures = new Map<SearchProvider, number>();
  const reasons = new Map<SearchProvider, string>();

  for (const query of queries) {
    report({ kind: 'query_started', query });
  }
  const requests = queries.map(query =>
    Promise.allSettled(providers.map(async provider => search(provider, query, maxPerQuery))));
  for (const [index, query] of queries.entries()) {
    const settled = await requests[index];
    const sources: SerperResult[] = [];
    for (const [providerIndex, provider] of providers.entries()) {
      const answer = settled[providerIndex];
      if (answer.status === 'rejected') {
        failures.set(provider, (failures.get(provider) ?? 0) + 1);
        reasons.set(provider, answer.reason instanceof ProviderFailure ? answer.reason.message : PROVIDER_SILENT);
        report({ kind: 'provider_failed', query, provider });
        continue;
      }
      const found = collectSources(answer.value, provider, maxPerQuery);
      if (found.length) providersUsed.add(provider);
      for (const source of found) {
        if (seenUrls.has(source.link)) continue;
        seenUrls.add(source.link);
        sources.push(source);
      }
    }
    if (!sources.length) emptyQueries.push(query);
    citations.push({ query, sources });
    report({
      kind: settled.every(answer => answer.status === 'rejected') ? 'query_failed' : 'query_done',
      query,
      sources,
      resultCount: sources.length,
      totalCitations: seenUrls.size,
    });
  }
  report({ kind: 'complete', totalCitations: seenUrls.size });

  return {
    citations,
    totalSources: seenUrls.size,
    durationMs: Date.now() - started,
    emptyQueries,
    providersUsed: providers.filter(provider => providersUsed.has(provider)),
    providersFailed: providers
      .filter(provider => failures.get(provider) === queries.length)
      .map(provider => ({ provider, reason: reasons.get(provider) ?? PROVIDER_SILENT })),
  };
}
