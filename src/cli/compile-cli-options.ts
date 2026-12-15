import type { LlmProvider } from '../engine/types.js';
import { providerFacts } from '../engine/provider/providers.js';

export interface CompileCliOptions {
  scenarioPath?: string;
  /** Any text provider AgentOS supports (`--provider ollama`). Default 'anthropic'. */
  provider: LlmProvider;
  /**
   * The model (`--model`). Default 'claude-sonnet-5-5' when no provider is
   * named; with `--provider` and no `--model`, undefined: the compiler's
   * default for that provider.
   */
  model?: string;
  /** The address of a model on this machine (`--base-url`); else OLLAMA_BASE_URL, else http://localhost:11434. */
  baseUrl?: string;
  cache: boolean;
  cacheDir: string;
  seedText?: string;
  seedUrl?: string;
  /**
   * Search the web for the seed's facts (`--web-search`, `--no-web-search`).
   * Default on, except on a model on this machine (`--provider ollama`),
   * where it is off unless `--web-search` is given.
   */
  webSearch: boolean;
  maxSearches?: number;
}

export function parseCompileCliOptions(argv: readonly string[]): CompileCliOptions {
  const options: CompileCliOptions = {
    provider: 'anthropic',
    model: 'claude-sonnet-5-5',
    cache: true,
    cacheDir: '.paracosm/cache',
    webSearch: true,
  };

  let providerGiven = false;
  let modelGiven = false;
  let webSearchGiven = false;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];

    if (!arg.startsWith('--') && !options.scenarioPath) {
      options.scenarioPath = arg;
      continue;
    }

    switch (arg) {
      case '--provider': {
        const provider = argv[++index];
        if (provider) {
          options.provider = provider;
          providerGiven = true;
        }
        break;
      }
      case '--model': {
        const model = argv[++index];
        if (model) {
          options.model = model;
          modelGiven = true;
        }
        break;
      }
      case '--base-url':
        options.baseUrl = argv[++index] || undefined;
        break;
      case '--no-cache':
        options.cache = false;
        break;
      case '--cache-dir':
        options.cacheDir = argv[++index] ?? options.cacheDir;
        break;
      case '--seed-text':
        options.seedText = argv[++index];
        break;
      case '--seed-url':
        options.seedUrl = argv[++index];
        break;
      case '--no-web-search':
        options.webSearch = false;
        webSearchGiven = true;
        break;
      case '--web-search':
        options.webSearch = true;
        webSearchGiven = true;
        break;
      case '--max-searches': {
        const value = Number.parseInt(argv[++index] ?? '', 10);
        options.maxSearches = Number.isFinite(value) ? value : undefined;
        break;
      }
      default:
        break;
    }
  }

  // The default model is Anthropic's: a provider named without a model
  // takes the compiler's default for that provider.
  if (providerGiven && !modelGiven) delete options.model;
  // A compile on a model on this machine sends the seed's search queries
  // nowhere unless asked to.
  if (!webSearchGiven && providerFacts(options.provider).local) options.webSearch = false;
  return options;
}
