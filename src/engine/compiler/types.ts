/**
 * Shared types for the scenario compiler module.
 */

import type { LlmProvider, MilestoneEventDef } from '../types.js';
import type { RuntimeCredentialOptions } from '../provider/credentials.js';
import type { CompilerTelemetry } from './telemetry.js';
import type { ResearchSearch } from '../provider/web-search.js';
import type { CompiledHookSources } from './hook-sources.js';

/**
 * Function signature for LLM text generation calls used by compile hooks.
 *
 * Supports two call shapes:
 * - Legacy: pass a raw prompt string (no caching)
 * - Cache-aware: pass `{ system, prompt }` to route the stable prefix
 *   through cacheBreakpoint-tagged system blocks
 *
 * Wrappers in llm-invocations/ always use the cache-aware form; direct
 * callers (CLI scripts, tests) can still use the string form.
 */
export type GenerateTextFn = (
  promptOrOptions:
    | string
    | {
        system?: Array<{ text: string; cacheBreakpoint?: boolean }>;
        prompt: string;
        /**
         * Upper bound on completion tokens for this call. Caps tail spend
         * when a model misbehaves and yaps beyond the intended output
         * size (provider defaults sit at 4-8k tokens). Use ~2× the
         * typical response size so well-behaved calls finish naturally
         * and only runaway generations hit the cap.
         */
        maxTokens?: number;
      },
) => Promise<string>;

/**
 * The state a compile step reports through `onProgress`: `generating` when it
 * starts, `cached` when a cached result stands in for it, `done` when it wrote
 * its result, `fallback` when it used its default instead, `failed` when it
 * ended with an error, and `skipped` when it did not run.
 */
export type CompileStepStatus = 'generating' | 'cached' | 'done' | 'fallback' | 'failed' | 'skipped';

/** A web source a compile search returned: its title and its address. */
export interface CompileSource {
  title: string;
  url: string;
}

/** The search a seed compile runs its research queries through, in place of the configured providers. */
export interface SeedResearchSearch {
  hasProviders: ResearchSearch['hasProviders'];
  search(query: string, maxResults: number): Promise<{
    results: Array<CompileSource & { snippet: string }>;
  }>;
}

/**
 * One report of the seed's research searches: `skipped` once when no search
 * runs (web search off, no query, or no provider configured); for each query,
 * `generating` when it is sent, then `done` with the sources it returned or
 * `failed` when the search threw. `provider` names the provider when one is
 * pinned.
 */
export type SeedSearchProgress =
  | { status: 'skipped' }
  | { status: 'generating' | 'failed'; query: string; provider?: string }
  | { status: 'done'; query: string; provider?: string; sources: CompileSource[] };

/** A milestone the compile wrote, with the turn it falls on (1 for the founding one, the last turn for the legacy one). */
export type CompileMilestone = Pick<MilestoneEventDef, 'title' | 'relevantDepartments'> & { turn: number };

/** Options for compileScenario(). */
export interface CompileOptions extends RuntimeCredentialOptions {
  /** LLM provider to use for hook generation. */
  provider?: LlmProvider;
  /** Model name for hook generation. */
  model?: string;
  /** Whether to use disk caching. Default: true. */
  cache?: boolean;
  /** Base directory for the disk cache. Default: '.paracosm/cache'. */
  cacheDir?: string;
  /** Custom generateText function (overrides provider/model). */
  generateText?: GenerateTextFn;
  /** Progress callback for each hook being generated. */
  onProgress?: (hookName: string, status: CompileStepStatus) => void;
  /**
   * Stops the compile at the part in hand: once it fires, no further part
   * is written and the compile rejects with {@link CompileStoppedError}.
   * A model call already sent runs to its answer, which is then left unused;
   * one to a model on this machine ends at once.
   */
  signal?: AbortSignal;
  /** Supplies seed research at the search service boundary. */
  seedSearch?: SeedResearchSearch;
  /** Observes live seed searches and the results retained for knowledge. */
  onSearchProgress?: (event: SeedSearchProgress) => void;
  /** Observes validated written milestones, including restored ones. */
  onMilestone?: (milestone: CompileMilestone) => void;
  /** Prompt, brief, or document text to ingest into the scenario's knowledge bundle via LLM extraction + optional web search. */
  seedText?: string;
  /**
   * URL to fetch and ingest as source material. If set, its page is what
   * the seed extraction reads, in place of `seedText`. When the page cannot
   * be read, a `seedText` given with it is read instead; with no `seedText`
   * the compile ends in the read's error.
   */
  seedUrl?: string;
  /**
   * Reads the text of the page a seed URL names, in place of the compiler's
   * own reader (Firecrawl when a key is set, else a plain fetch of a public
   * address: 15 s and 2 MiB at most). For a caller that already holds the
   * page, and for tests. A rejection is a page that cannot be read.
   */
  readSeedUrl?: (url: string) => Promise<string>;
  /**
   * Enable live web search during seed ingestion. Requires search API keys.
   * Default: true, except on a model on this machine (`provider: 'ollama'`),
   * where it is off unless set to true, so the brief's search queries never
   * leave the machine without being asked to.
   */
  webSearch?: boolean;
  /** Max web searches during seed ingestion. Default: 5. */
  maxSearches?: number;
  /**
   * Optional telemetry sink that collects per-hook attempt counts and
   * any exhausted-retry fallbacks. Use when you want to surface compile
   * reliability in a dashboard or snapshot into /retry-stats. See
   * {@link CompilerTelemetry}.
   */
  telemetry?: CompilerTelemetry;
  /**
   * Restore a saved compiled scenario instead of compiling it: the server's
   * boot restore sets this for each saved scenario. When `hookSources` were
   * generated under the current compile schema version, every hook is
   * rebuilt from them alone, a record that names no hook included;
   * otherwise, when the disk cache holds one or more hooks of this exact
   * scenario JSON that restore, from those under the model that wrote them.
   * Either way no provider is resolved and no model is called: a hook that
   * source does not hold, or holds in a form the hook runner refuses, gets
   * the compiler's own fallback for it, as the compile that saved the
   * scenario did. With neither, the scenario is compiled as the other
   * options say.
   */
  restore?: { hookSources?: CompiledHookSources };
}

/** What a compile rejects with when its `signal` stopped it. */
export class CompileStoppedError extends Error {
  constructor() {
    super('The compile was stopped.');
    this.name = 'CompileStoppedError';
  }
}
