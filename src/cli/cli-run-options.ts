import type { LlmProvider, SimulationModelConfig } from './sim-config.js';

/** What `paracosm run` and `paracosm dashboard` read from their arguments. */
export interface CliRunOptions {
  maxTurns?: number;
  seed?: number;
  startTime?: number;
  liveSearch: boolean;
  /** Any text provider AgentOS supports (`--provider ollama`). */
  provider?: LlmProvider;
  /** Every role on one model (`--model qwen2.5:14b`), under the per-role flags. */
  model?: string;
  /** The address of a model on this machine (`--base-url`); else OLLAMA_BASE_URL, else http://localhost:11434. */
  baseUrl?: string;
  models?: Partial<SimulationModelConfig>;
}

export function parseCliRunOptions(argv: readonly string[]): CliRunOptions {
  const options: CliRunOptions = { liveSearch: false };

  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];

    if (!arg.startsWith('--') && options.maxTurns === undefined) {
      const turns = Number.parseInt(arg, 10);
      if (Number.isFinite(turns)) options.maxTurns = turns;
      continue;
    }

    switch (arg) {
      case '--live':
        options.liveSearch = true;
        break;
      case '--seed':
        options.seed = Number.parseInt(argv[++index] ?? '', 10);
        break;
      case '--start-time':
        options.startTime = Number.parseInt(argv[++index] ?? '', 10);
        break;
      case '--provider':
        options.provider = argv[++index] || undefined;
        break;
      case '--model':
        options.model = argv[++index] || undefined;
        break;
      case '--base-url':
        options.baseUrl = argv[++index] || undefined;
        break;
      case '--commander-model':
        options.models = { ...(options.models ?? {}), commander: argv[++index] };
        break;
      case '--department-model':
        options.models = { ...(options.models ?? {}), departments: argv[++index] };
        break;
      case '--judge-model':
        options.models = { ...(options.models ?? {}), judge: argv[++index] };
        break;
      default:
        break;
    }
  }

  return options;
}
