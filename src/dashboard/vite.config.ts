import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build, defineConfig, type CSSOptions, type Rolldown } from 'vite';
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

const root = fileURLToPath(new URL('.', import.meta.url));

/**
 * A class of a CSS module is named by its file and its own name alone, so the
 * frames below, rendered by a build of their own, carry the very names the
 * page's stylesheet has.
 */
const css: CSSOptions = {
  modules: {
    generateScopedName: (name, file) => {
      const id = createHash('sha256').update(relative(root, file.split('?')[0]).replaceAll('\\', '/')).digest('hex').slice(0, 6);
      return `_${name}_${id}`;
    },
  },
};

/**
 * Keeps the stylesheet of every part a script of the page imports, whether or
 * not that script draws the part. The frames below stand before any script
 * runs and nothing else draws some of their parts, so the build would leave
 * those rules out of the page's stylesheet as unused.
 */
const keepStyles = {
  name: 'paracosm-keep-styles',
  apply: 'build' as const,
  enforce: 'post' as const,
  transform(code: string, id: string) {
    return /\.module\.scss(\?|$)/.test(id) ? { code, map: null, moduleSideEffects: 'no-treeshake' as const } : null;
  },
};

/** The tabs whose code is a file of its own (src/tabCode.tsx), each by the module that opens it. */
const TAB_MODULES: Record<string, string> = {
  studio: 'src/components/studio/StudioTab.tsx',
  library: 'src/components/library/LibraryTab.tsx',
  settings: 'src/components/settings/SettingsPanel.tsx',
  reports: 'src/components/reports/ReportView.tsx',
  viz: 'src/components/viz/SwarmViz.tsx',
};

type BuiltChunk = Rolldown.OutputChunk & { viteMetadata?: { importedCss: Set<string> } };

/** The rules the dashboard's page has before any tab's file is in: the stylesheets of its entry and of what that entry imports. */
function pageStyles(chunks: BuiltChunk[], bundle: Rolldown.OutputBundle): string {
  const seen = new Set<BuiltChunk>();
  const add = (chunk: BuiltChunk | undefined) => {
    if (!chunk || seen.has(chunk)) return;
    seen.add(chunk);
    for (const name of chunk.imports) add(chunks.find(other => other.fileName === name));
  };
  add(chunks.find(chunk => chunk.isEntry && chunk.name === 'index'));
  return [...seen].flatMap(chunk => [...chunk.viteMetadata?.importedCss ?? []])
    .map(name => { const file = bundle[name]; return file?.type === 'asset' ? String(file.source) : ''; }).join('\n');
}

/**
 * Writes tab-frames.json beside the build, for the server to open each tab's
 * page with (src/server/dashboard-page.ts): what each tab shows before the
 * page's script runs, rendered to HTML from the dashboard's own components
 * (src/shell/frames.tsx), and the files each tab's code is in. A frame that
 * does not render or names a class the page's own stylesheet has no rule for,
 * or a tab whose file the build does not hold, fails the build here and names
 * it.
 */
const tabFrames = {
  name: 'paracosm-tab-frames',
  apply: 'build' as const,
  async generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): string }, _options: unknown, bundle: Rolldown.OutputBundle) {
    const chunks = Object.values(bundle).filter((file): file is BuiltChunk => file.type === 'chunk');
    const files = Object.fromEntries(Object.entries(TAB_MODULES).map(([tab, module]) => {
      const opens = chunks.find(chunk => chunk.facadeModuleId !== null && relative(root, chunk.facadeModuleId).replaceAll('\\', '/') === module);
      if (!opens) throw new Error(`tab-frames: no file of the build opens ${module}`);
      // What the page's own script brings already needs no asking for.
      const shared = opens.imports.filter(name => !chunks.some(chunk => chunk.fileName === name && chunk.isEntry));
      const styles = opens.viteMetadata?.importedCss ?? new Set<string>();
      return [tab, { scripts: [opens.fileName, ...shared], styles: [...styles] }];
    }));
    const outDir = join(root, 'node_modules/.tab-frames');
    await build({
      configFile: false,
      root,
      mode: 'production',
      logLevel: 'warn',
      publicDir: false,
      plugins: [react()],
      css,
      build: { ssr: 'src/shell/frames.tsx', outDir, emptyOutDir: true, minify: false, rolldownOptions: { output: { entryFileNames: 'frames.mjs' } } },
    });
    // Node keeps a module by its address: each build of a watching process asks under one of its own.
    const { renderFrames } = await import(`${pathToFileURL(join(outDir, 'frames.mjs')).href}?built=${Date.now()}`) as { renderFrames(): Record<string, string> };
    const frames = renderFrames();
    const rules = pageStyles(chunks, bundle);
    for (const [frame, html] of Object.entries(frames)) {
      const named = new Set(Array.from(html.matchAll(/ class="([^"]*)"/g), ([, names]) => names.split(/\s+/)).flat());
      const bare = [...named].filter(name => /^_.+_[0-9a-f]{6}$/.test(name) && !rules.includes(`.${name}`));
      if (bare.length > 0) throw new Error(`tab-frames: the page's stylesheet has no rule for ${bare.join(', ')} in the frame ${frame}`);
    }
    this.emitFile({ type: 'asset', fileName: 'tab-frames.json', source: `${JSON.stringify({ frames, files })}\n` });
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), siteAnalyticsIds, landingReplay, chatExampleRun, keepStyles, tabFrames],
  css,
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
