import test from 'node:test';
import assert from 'node:assert/strict';

import {
  deriveGroundingQueries,
  groundScenario,
} from './deep-research.js';
import type { ScenarioPackage } from '../../engine/types.js';

function makeScenario(over: Partial<ScenarioPackage> = {}): ScenarioPackage {
  return {
    id: 'test-scenario',
    version: '1.0.0',
    engineArchetype: 'closed_turn_based_settlement',
    labels: {
      name: 'Atlas Coastal Town',
      person: 'colonist',
      people: 'colonists',
      Person: 'Colonist',
      People: 'Colonists',
      settlementNoun: 'town',
      settlementNoun_plural: 'towns',
    } as ScenarioPackage['labels'],
    theme: {} as ScenarioPackage['theme'],
    setup: { defaultSeed: 42, defaultTurns: 6 } as ScenarioPackage['setup'],
    world: { metrics: {}, capacities: {}, statuses: {}, politics: {}, environment: {} },
    departments: [
      { id: 'public-safety', label: 'Public Safety', role: 'safety', icon: 'shield', defaultModel: 'gpt-5.4-mini', instructions: '' },
      { id: 'admin', label: 'Admin', role: 'admin', icon: 'gear', defaultModel: 'gpt-5.4-mini', instructions: '' },
    ],
    metrics: [],
    events: [
      { id: 'hurricane', label: 'Hurricane evacuation', icon: 'storm' } as ScenarioPackage['events'][number],
      { id: 'decision-1', label: 'Decision rendered', icon: 'check' } as ScenarioPackage['events'][number],
    ],
    effects: [],
    ui: {} as ScenarioPackage['ui'],
    knowledge: {} as ScenarioPackage['knowledge'],
    policies: {} as ScenarioPackage['policies'],
    presets: [],
    hooks: {} as ScenarioPackage['hooks'],
    ...over,
  };
}

test('deriveGroundingQueries: picks subject + non-generic department + non-decision event', () => {
  const queries = deriveGroundingQueries(makeScenario());
  assert.equal(queries.length, 3);
  assert.equal(queries[0], 'Atlas Coastal Town');
  assert.match(queries[1], /Public Safety/);
  assert.match(queries[2], /Hurricane evacuation/);
});

test('deriveGroundingQueries: falls back to settlement noun when no domain dept survives filter', () => {
  const queries = deriveGroundingQueries(makeScenario({
    departments: [
      { id: 'admin', label: 'Admin', role: 'admin', icon: 'gear', defaultModel: 'gpt-5.4-mini', instructions: '' },
      { id: 'ops', label: 'Operations', role: 'ops', icon: 'gear', defaultModel: 'gpt-5.4-mini', instructions: '' },
    ],
  }));
  assert.equal(queries.length, 3);
  assert.match(queries[1], /town/i);
});

test('deriveGroundingQueries: falls back to crisis-decision-making query when no concrete event', () => {
  const queries = deriveGroundingQueries(makeScenario({
    events: [
      { id: 'decision-1', label: 'Decision', icon: 'check' } as ScenarioPackage['events'][number],
    ],
  }));
  assert.match(queries[2], /crisis decision making/);
});

test('deriveGroundingQueries: dedupes when subject collides with derived queries', () => {
  const queries = deriveGroundingQueries(makeScenario({
    labels: { name: 'town', settlementNoun: 'town', settlementNoun_plural: 'towns', person: 'p', people: 'p', Person: 'P', People: 'P' } as ScenarioPackage['labels'],
    departments: [],
  }));
  // 'town' as subject + 'town' as fallback dept query should dedupe
  assert.ok(queries.length >= 2 && queries.length <= 3);
});

test('grounding through the extension drops malformed Serper hits and reads the domain', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({
    organic: [
      { title: 'A', link: 'https://www.example.com/a', snippet: 'snip A' },
      { title: 'No link' },
      { link: 'https://example.com/y' },
    ],
  }), { status: 200 }));
  const result = await groundScenario(makeScenario(), {
    serperApiKey: 'fake-key',
    tavilyApiKey: '',
    firecrawlApiKey: '',
  });
  assert.equal(result?.totalSources, 1);
  assert.equal(result.citations[0].sources[0].domain, 'example.com');
});

test('groundScenario: returns null when ALL provider keys missing', async () => {
  const out = await groundScenario(makeScenario(), {
    serperApiKey: '',
    tavilyApiKey: '',
    firecrawlApiKey: '',
  });
  assert.equal(out, null);
});

test('groundScenario: fans out to Serper + Tavily when both keys set', async t => {
  let serperCalls = 0;
  let tavilyCalls = 0;
  const fakeFetch = (async (url: string | URL | Request) => {
    const u = typeof url === 'string' ? url : url.toString();
    if (u.includes('serper')) {
      serperCalls += 1;
      return new Response(JSON.stringify({
        organic: [{ title: `Serper ${serperCalls}`, link: `https://serper.example/${serperCalls}`, snippet: '' }],
      }), { status: 200 });
    }
    if (u.includes('tavily')) {
      tavilyCalls += 1;
      return new Response(JSON.stringify({
        results: [{ title: `Tavily ${tavilyCalls}`, url: `https://tavily.example/${tavilyCalls}`, content: '' }],
      }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  t.mock.method(globalThis, 'fetch', fakeFetch);
  const out = await groundScenario(makeScenario(), {
    serperApiKey: 's',
    tavilyApiKey: 't',
    firecrawlApiKey: '',
  });
  assert.ok(out);
  assert.equal(serperCalls, 3, 'Serper called once per query');
  assert.equal(tavilyCalls, 3, 'Tavily called once per query');
  // Sources from both providers should be present in the output, with
  // provider tags carried through.
  const allProviders = out.citations.flatMap((c) => c.sources.map((s) => s.provider));
  assert.ok(allProviders.includes('serper'), 'Serper sources present');
  assert.ok(allProviders.includes('tavily'), 'Tavily sources present');
  assert.deepEqual(new Set(out.providersUsed), new Set(['serper', 'tavily']));
  assert.equal(out.providersFailed.length, 0);
});

test('groundScenario: provider that 402s on every query lands in providersFailed', async t => {
  const fakeFetch = (async (url: string | URL | Request) => {
    const u = typeof url === 'string' ? url : url.toString();
    if (u.includes('firecrawl')) {
      return new Response('{"error":"Insufficient credits"}', { status: 402 });
    }
    if (u.includes('serper')) {
      return new Response(JSON.stringify({
        organic: [{ title: 'OK', link: `https://serper.example/ok`, snippet: '' }],
      }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  }) as typeof fetch;

  t.mock.method(globalThis, 'fetch', fakeFetch);
  const out = await groundScenario(makeScenario(), {
    serperApiKey: 's',
    tavilyApiKey: '',
    firecrawlApiKey: 'fc',
  });
  assert.ok(out);
  assert.deepEqual(out.providersUsed, ['serper']);
  assert.equal(out.providersFailed.length, 1);
  assert.equal(out.providersFailed[0].provider, 'firecrawl');
  // A refusal reads apart from a provider that ran out of time; no body text is passed on.
  assert.equal(out.providersFailed[0].reason, 'The search provider refused or failed the search.');
  assert.doesNotMatch(out.providersFailed[0].reason, /credits/);
});

test('groundScenario: dedupes a Wikipedia URL that appears on both providers', async t => {
  const wikiHit = { title: 'Wikipedia article', link: 'https://en.wikipedia.org/wiki/Hurricane', snippet: '' };
  const fakeFetch = (async (url: string | URL | Request) => {
    const u = typeof url === 'string' ? url : url.toString();
    if (u.includes('serper')) {
      return new Response(JSON.stringify({ organic: [wikiHit] }), { status: 200 });
    }
    if (u.includes('tavily')) {
      return new Response(JSON.stringify({ results: [{ ...wikiHit, url: wikiHit.link, content: '' }] }), { status: 200 });
    }
    return new Response('{}', { status: 200 });
  }) as typeof fetch;
  t.mock.method(globalThis, 'fetch', fakeFetch);
  const out = await groundScenario(makeScenario(), {
    serperApiKey: 's',
    tavilyApiKey: 't',
    firecrawlApiKey: '',
  });
  assert.ok(out);
  // 3 queries × Wikipedia via 2 providers each = 6 raw results, but
  // all share the same URL → 1 unique source total.
  assert.equal(out.totalSources, 1);
});

test('groundScenario: dedupes URLs across queries', async t => {
  const fakeResults = [
    { title: 'Shared', link: 'https://shared.example/a', snippet: '', domain: 'shared.example' },
    { title: 'Q1-only', link: 'https://q1.example/x', snippet: '', domain: 'q1.example' },
  ];
  let call = 0;
  const fakeFetch = (async () => {
    call += 1;
    return new Response(JSON.stringify({
      organic: call === 1
        ? fakeResults.map((r) => ({ title: r.title, link: r.link, snippet: r.snippet }))
        : [
          { title: 'Shared', link: 'https://shared.example/a', snippet: '' },
          { title: 'Q2-only', link: 'https://q2.example/y', snippet: '' },
        ],
    }), { status: 200 });
  }) as typeof fetch;

  t.mock.method(globalThis, 'fetch', fakeFetch);
  const out = await groundScenario(makeScenario(), {
    serperApiKey: 'k',
    tavilyApiKey: '',
    firecrawlApiKey: '',
  });
  assert.ok(out);
  // 3 queries derived from the scenario; total unique URLs across all
  // queries is bounded by what fakeFetch returns. Important: every
  // citation bucket should NOT contain "https://shared.example/a"
  // more than once across all buckets combined.
  const allUrls = out.citations.flatMap((c) => c.sources.map((s) => s.link));
  const sharedCount = allUrls.filter((u) => u === 'https://shared.example/a').length;
  assert.equal(sharedCount, 1, 'shared URL should appear exactly once after dedup');
});

test('groundScenario: emits progress events for each phase', async t => {
  const events: string[] = [];
  const fakeFetch = (async () => new Response(JSON.stringify({ organic: [] }), { status: 200 })) as typeof fetch;
  t.mock.method(globalThis, 'fetch', fakeFetch);
  await groundScenario(makeScenario(), {
    serperApiKey: 'k',
    tavilyApiKey: '',
    firecrawlApiKey: '',
    onProgress: (e) => { events.push(e.kind); },
  });
  // 3 queries × 2 events each (start + done) + 1 complete = 7 events.
  assert.equal(events.length, 7);
  assert.equal(events.filter((e) => e === 'query_started').length, 3);
  assert.equal(events.filter((e) => e === 'query_done').length, 3);
  assert.equal(events[events.length - 1], 'complete');
});

test('groundScenario: failed query reports query_failed and adds to emptyQueries', async t => {
  let call = 0;
  const fakeFetch = (async () => {
    call += 1;
    if (call === 2) return new Response('boom', { status: 502 });
    // Return distinct URLs per call so dedup doesn't accidentally empty
    // the third bucket — we want to isolate the failure case.
    return new Response(JSON.stringify({
      organic: [{ title: `OK ${call}`, link: `https://ok.example/${call}`, snippet: '' }],
    }), { status: 200 });
  }) as typeof fetch;
  t.mock.method(globalThis, 'fetch', fakeFetch);
  const events: Array<[string, string | undefined]> = [];
  const out = await groundScenario(makeScenario(), {
    serperApiKey: 'k',
    tavilyApiKey: '',
    firecrawlApiKey: '',
    onProgress: event => { if (event.kind === 'query_done' || event.kind === 'query_failed') events.push([event.kind, event.query]); },
  });
  assert.ok(out);
  assert.equal(out.emptyQueries.length, 1);
  // The query whose only provider failed says so; the others finish.
  assert.deepEqual(events.map(([kind]) => kind).sort(), ['query_done', 'query_done', 'query_failed']);
  assert.deepEqual(events.filter(([kind]) => kind === 'query_failed').map(([, query]) => query), out.emptyQueries);
});

test('grounding reports provider failures and keeps sources in query and provider order', async () => {
  const scenario = makeScenario();
  const queries = deriveGroundingQueries(scenario);
  const calls: Array<[string, string, number]> = [];
  const failures: string[] = [];
  const output = await groundScenario(scenario, {
    serperApiKey: 'fixture-serper',
    tavilyApiKey: 'fixture-tavily',
    firecrawlApiKey: 'fixture-firecrawl',
    search: async (provider, query, maxResults) => {
      calls.push([provider, query, maxResults]);
      if (provider === 'serper') throw new Error('fixture request failed');
      if (query !== queries[0] && provider === 'firecrawl') return [];
      return [{
        title: provider,
        link: provider === 'firecrawl' ? 'https://ground.example/0' : `https://ground.example/${queries.indexOf(query)}`,
        snippet: '',
      }];
    },
    onProgress: event => {
      if (event.kind === 'provider_failed' && event.provider) failures.push(event.provider);
    },
  });
  assert.deepEqual(calls, queries.flatMap(query =>
    ['serper', 'tavily', 'firecrawl'].map(provider => [provider, query, 4])));
  assert.deepEqual(failures, ['serper', 'serper', 'serper']);
  assert.deepEqual(output?.citations.map(({ query, sources }) => [query, sources.map(s => s.provider)]),
    queries.map(query => [query, ['tavily']]));
});

test('grounding asks Tavily for a basic search, the depth it used before the extension', async t => {
  const depths: unknown[] = [];
  t.mock.method(globalThis, 'fetch', (async (url: string | URL | Request, init?: RequestInit) => {
    const u = typeof url === 'string' ? url : url.toString();
    if (u.includes('tavily')) depths.push(JSON.parse(String(init?.body)).search_depth);
    return new Response(JSON.stringify({ results: [] }), { status: 200 });
  }) as typeof fetch);
  await groundScenario(makeScenario(), { serperApiKey: '', tavilyApiKey: 't', firecrawlApiKey: '' });
  assert.deepEqual(depths, ['basic', 'basic', 'basic']);
});

test('a limit of zero results a query keeps no citation', async () => {
  const out = await groundScenario(makeScenario(), {
    serperApiKey: 's',
    tavilyApiKey: '',
    firecrawlApiKey: '',
    maxResultsPerQuery: 0,
    search: async (_provider, query) => [{ title: query, link: `https://zero.example/${encodeURIComponent(query)}`, snippet: '' }],
  });
  assert.ok(out);
  assert.equal(out.totalSources, 0);
  assert.deepEqual(out.citations.map(citation => citation.sources.length), [0, 0, 0]);
});
