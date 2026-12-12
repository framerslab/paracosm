interface BuildScenarioCompileRequestOptions {
  scenario: Record<string, unknown>;
  seedText: string;
  seedUrl: string;
  webSearch: boolean;
  maxSearches: string;
  provider?: string;
  model?: string;
}

export function buildScenarioCompileRequest(options: BuildScenarioCompileRequestOptions): Record<string, unknown> {
  const request: Record<string, unknown> = {
    scenario: options.scenario,
    webSearch: options.webSearch,
  };

  const trimmedSeedUrl = options.seedUrl.trim();
  const trimmedSeedText = options.seedText.trim();
  const trimmedProvider = options.provider?.trim();
  const trimmedModel = options.model?.trim();
  const maxSearches = Number.parseInt(options.maxSearches, 10);

  // Both go when both are given: the server reads the link's page, and the
  // brief in its place when the page cannot be read.
  if (trimmedSeedUrl) request.seedUrl = trimmedSeedUrl;
  if (trimmedSeedText) request.seedText = trimmedSeedText;

  if (Number.isFinite(maxSearches) && maxSearches > 0) {
    request.maxSearches = maxSearches;
  } else if (maxSearches === 0) {
    // No searches asked for is no search: left out, the server would run its own most.
    request.webSearch = false;
  }

  if (trimmedProvider) {
    request.provider = trimmedProvider;
  }

  if (trimmedModel) {
    request.model = trimmedModel;
  }

  return request;
}
