/** Types of `release-notes.mjs`, for the tests that import it. */
export interface RangeCommit {
  sha: string;
  parents?: { sha: string }[];
  commit?: { message?: string };
}
export interface WebhookPayload {
  embeds: { title: string; description: string; color: number; timestamp?: string }[];
  allowed_mentions: { parse: string[] };
}
export interface Outcome {
  announced: boolean;
  reason: string;
  payload?: WebhookPayload;
  base?: string;
  head?: string;
}
export const HEADINGS: string[];
export const EMBED_TOTAL_MAX: number;
export function instructions(product: string, about: string): string;
export function siteLinks(sites: string): string;
export function liveCommit(text: string): string;
export function whatChanged(body: string | null | undefined): string;
export function collectRange(commits: RangeCommit[], head: string): {
  pullNumbers: number[];
  pullCandidates: Map<number, { subject: string; sha: string }[]>;
  direct: string[];
};
export function cleanSummary(text: string): string;
export function orderSummary(summary: string): string;
export function buildMessage(m: {
  summary: string;
  product: string;
  links: string;
  repo: string;
  base: string;
  head: string;
  pullCount: number;
  directCount: number;
  serverUrl?: string;
  time?: string;
}): WebhookPayload;
export function main(options?: {
  env?: Record<string, string | undefined>;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
  write?: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  generate?: (req: { apiKey: string; system: string; prompt: string }) => Promise<string>;
}): Promise<Outcome>;
