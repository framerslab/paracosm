import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { buildLandingReplay, type SavedRun } from './src/landing/replayDigest';
import pinnedRun from './src/landing/pinned-run.json';

/**
 * Writes site-analytics.json beside the build: the hosted demo's Google
 * Analytics and Clarity ids, read from VITE_GA_MEASUREMENT_ID and
 * VITE_CLARITY_PROJECT_ID, which the deploy workflow sets for the hosted
 * demo's build alone. Any other build writes empty ids. The server reads the
 * file in hosted_demo mode and gives the ids to the consent bar, which loads
 * each tool only under its purpose's yes (src/server/site-analytics.ts).
 */
const siteAnalyticsIds = {
  name: 'paracosm-site-analytics-ids',
  apply: 'build' as const,
  generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }) {
    const ids = {
      ga: (process.env.VITE_GA_MEASUREMENT_ID ?? '').trim(),
      clarity: (process.env.VITE_CLARITY_PROJECT_ID ?? '').trim(),
    };
    this.emitFile({ type: 'asset', fileName: 'site-analytics.json', source: `${JSON.stringify(ids)}\n` });
  },
};

/** The scenario files in the repository's scenarios/, each file's parsed JSON. */
function scenarioFiles(): unknown[] {
  const folder = fileURLToPath(new URL('../../scenarios/', import.meta.url));
  return readdirSync(folder)
    .filter(name => name.endsWith('.json'))
    .map(name => JSON.parse(readFileSync(join(folder, name), 'utf-8')) as unknown);
}

/**
 * Writes landing-replay.json beside the build: the digest of the saved pair
 * run the landing page replays on its first screen, built from the pinned
 * run in src/landing/pinned-run.json, with what the run started from read
 * from its scenario file in scenarios/. The server sends it at
 * GET /landing-replay.json. A pinned run that is not a pair of 6 to 8 turns,
 * or that has neither a brief nor a scenario file's summary, fails the build
 * here and names the run.
 */
const landingReplay = {
  name: 'paracosm-landing-replay',
  apply: 'build' as const,
  generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }) {
    const digest = buildLandingReplay(pinnedRun as SavedRun, scenarioFiles());
    this.emitFile({ type: 'asset', fileName: 'landing-replay.json', source: `${JSON.stringify(digest)}\n` });
  },
};

/**
 * Writes chat-example-run.json beside the build: the record of the example
 * run Chat lists and talks with when a visitor has no run on screen, the
 * same saved pair run the landing page replays, cut to what Chat reads
 * (src/landing/chat-example-run.json, written by
 * scripts/cut-chat-example-run.mjs). The page fetches it only when Chat
 * opens with no run, so the landing page's weight does not change; the
 * server answers POST /chat with `run: "example"` from the same file.
 */
const chatExampleRun = {
  name: 'paracosm-chat-example-run',
  apply: 'build' as const,
  generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }) {
    const record = readFileSync(fileURLToPath(new URL('./src/landing/chat-example-run.json', import.meta.url)), 'utf-8');
    this.emitFile({ type: 'asset', fileName: 'chat-example-run.json', source: `${JSON.stringify(JSON.parse(record))}\n` });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), siteAnalyticsIds, landingReplay, chatExampleRun],
  server: {
    port: 5173,
    proxy: {
      '/events': 'http://localhost:3456',
      '/scenario': 'http://localhost:3456',
      '/scenarios': 'http://localhost:3456',
      '/setup': 'http://localhost:3456',
      '/chat': 'http://localhost:3456',
      '/chat-example-run.json': 'http://localhost:3456',
      '/clear': 'http://localhost:3456',
      '/compile': 'http://localhost:3456',
      '/admin-config': 'http://localhost:3456',
      '/rate-limit': 'http://localhost:3456',
      '/favicon.svg': 'http://localhost:3456',
      '/favicon.png': 'http://localhost:3456',
      '/diagrams': 'http://localhost:3456',
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        index: fileURLToPath(new URL('./index.html', import.meta.url)),
        'site-events': fileURLToPath(new URL('./src/analytics/site-events.ts', import.meta.url)),
        // The saved run as the home page plays it, loaded by assets/landing-replay.js. It shares the
        // dashboard's own Game of Life rule, and keeps its exports for the page to call.
        'landing-run': fileURLToPath(new URL('./src/landing/homeRun.ts', import.meta.url)),
      },
      preserveEntrySignatures: 'exports-only',
      output: {
        // A page outside the build names these two, so they keep one address each.
        entryFileNames: chunk => chunk.name === 'site-events' || chunk.name === 'landing-run' ? 'assets/[name].js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
