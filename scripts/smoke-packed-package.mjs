#!/usr/bin/env node
/**
 * Packs the package, installs the tarball into an empty project, starts the
 * `paracosm-dashboard` command it ships and requests the landing page, the
 * dashboard, every file of the dashboard's bundle the page loads, and the
 * landing page's assets. It fails when the tarball lacks a file
 * the command serves or when a page does not answer, so a package whose
 * dashboard command has nothing to serve is caught before it is published.
 *
 * It also imports `paracosm/conversation-twin` from the installed package and
 * lists every module that loads: a caller of that subpath brings its own
 * agent, so neither `@framers/agentos` nor the package root may be among them.
 *
 * Run it after `npm run build` and `npm run dashboard:build`, as CI does:
 * `npm run check:package`. It runs the prepack copy itself
 * (scripts/pack-dashboard.mjs), then packs with scripts off so the standard
 * output of `npm pack --json` stays parseable.
 *
 * `--tarball <file>` checks a tarball packed already, the one the deploy
 * workflow publishes, instead of packing. `--reinstall-from-lockfile` then
 * removes the project's node_modules and installs it again with `npm ci` from
 * the lockfile the first install wrote, before starting the command: the
 * install of a user who commits a lockfile. The deploy workflow runs that on
 * Node 22 in an image with no make, compiler or Python, where a lockfile
 * install that needs a toolchain fails.
 *
 * Both installs run again when the registry lists a dependency's version but
 * does not serve its tarball yet, as for a version published moments before
 * (scripts/npm-install-retry.mjs); any other install failure fails the check.
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { npmWithRetry } from './npm-install-retry.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The command line: `--tarball <file>` and `--reinstall-from-lockfile`. */
function parseArgs(argv) {
  const options = { tarball: undefined, reinstallFromLockfile: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tarball' && argv[i + 1]) options.tarball = resolve(argv[++i]);
    else if (argv[i] === '--reinstall-from-lockfile') options.reinstallFromLockfile = true;
    else throw new Error(`unknown argument ${argv[i]} (expected --tarball <file> or --reinstall-from-lockfile)`);
  }
  return options;
}

/** The tarball's file paths, without npm's `package/` prefix. */
function tarballPaths(tarball) {
  return execFileSync('tar', ['-tzf', tarball], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n')
    .filter((entry) => entry && !entry.endsWith('/'))
    .map((entry) => entry.replace(/^package\//, ''));
}

/** Tarball paths the dashboard command reads. */
const REQUIRED_FILES = [
  'dist/cli/serve.js',
  'dist/server/server-app.js',
  'dist/dashboard/dist/index.html',
  'dist/dashboard/landing.html',
  'assets/landing.css',
  'assets/landing-replay.js',
  'assets/landing-sections.js',
  'assets/digital-twin-page.js',
  // The About, FAQ and Contact pages' and the docs home's script: Copy keys, the FAQ's keys and search, About's drawing of the saved run.
  'assets/site-pages.js',
  // The recorded worked example the digital twin page draws as its figure of two arms.
  'assets/digital-twin-recording.json',
  'assets/site-header.js',
  'assets/site-header.css',
  'dist/dashboard/dist/landing-replay.json',
  'dist/dashboard/dist/assets/landing-run.js',
  // The example run Chat lists and talks with when a visitor has no run on screen.
  'dist/dashboard/dist/chat-example-run.json',
  'assets/fonts/fonts.css',
  'assets/fonts/inter-latin-wght-normal.woff2',
  'assets/diagrams/paracosm-flow.svg',
  'assets/favicons/favicon-32.png',
  'assets/demo/e2e-atlas-8-poster.jpg',
  'assets/demo/e2e-2026-12-03-poster.jpg',
  'assets/demo/calm-2026-12-03-poster.jpg',
  'assets/demo/press-2026-12-16-poster.jpg',
  'assets/demo/e2e-2026-12-03.vtt',
  'assets/demo/calm-2026-12-03.vtt',
  'assets/demo/press-2026-12-16.vtt',
  'assets/demo/e2e-2026-12-03-chapters.vtt',
  'assets/demo/calm-2026-12-03-chapters.vtt',
  'assets/demo/press-2026-12-16-chapters.vtt',
  // The digital twin API page's clip: its poster and captions track (the clip's address goes to the hosted copy).
  'assets/demo/digital-twin-first-week-poster.jpg',
  'assets/demo/digital-twin-first-week.vtt',
  // The home page's scenario rows: each Run key picks one of these.
  'scenarios/atlas-lab.json',
  'scenarios/corporate-quarterly.json',
  'scenarios/dual-superintelligence-council.json',
  'scenarios/submarine.json',
  'scenarios/product-first-week.json',
];

/** The home page's Run keys that pick a scenario: /sim/scenario/<id> must make each the visitor's pick. */
const SCENARIO_PICKS = ['mars-genesis', 'lunar-outpost', 'atlas-lab', 'dual-superintelligence-council', 'corporate-quarterly', 'deep-ocean-station'];

/** [path, content type prefix, text the body must contain (or null)] */
const PAGES = [
  ['/', 'text/html', '<title>Paracosm'],
  // The landing page's first screen replays the saved pair run the build's digest holds.
  // A packed copy holds no saved session, so the replay's link opens the demo.
  ['/', 'text/html', 'data-lp-demo="replay">Open the demo</a>'],
  ['/brand/landing-replay.js', 'application/javascript', '/landing-replay.json'],
  // The page below the first screen: its folds, tabs and Copy keys.
  ['/brand/landing-sections.js', 'application/javascript', 'lp-example-list'],
  // The digital twin API page, its run key, and the script that adds its Copy keys and counts its presses.
  ['/digital-twin', 'text/html', 'data-lp-demo="twin_page"'],
  // An installed copy draws the recorded run, never the figure's empty state.
  ['/digital-twin', 'text/html', '<figure class="sp-figure" aria-label='],
  ['/brand/digital-twin-page.js', 'application/javascript', 'twin'],
  // The FAQ page, with the cost answer's figures from the build's digest, and the small pages' script.
  ['/faq', 'text/html', '<figure class="sp-shows sp-facts">'],
  ['/brand/site-pages.js', 'application/javascript', 'sp-faq'],
  ['/landing-replay.json', 'application/json', '"leaders"'],
  // The module that draws that run's fields, built with the dashboard.
  ['/assets/landing-run.js', 'text/javascript', 'mountHomeRun'],
  // Chat's example run: the record the page reads when it opens with no run.
  ['/chat-example-run.json', 'application/json', '"systems_snapshot"'],
  ['/sim', 'text/html', '<div id="root">'],
  // A tab's own frame stands in the page before any script: the package holds the frames the build drew.
  ['/sim?tab=studio', 'text/html', '<section class="boot-frame" data-boot-frame'],
  ['/brand/landing.css', 'text/css', null],
  // The one header of every page: the server writes it into the landing page from this module.
  ['/', 'text/html', '<header class="sh-bar" role="banner" data-page="landing"'],
  ['/brand/site-header.js', 'application/javascript', 'export function mountSiteHeader'],
  ['/brand/site-header.css', 'text/css', '.sh-bar'],
  ['/brand/fonts/fonts.css', 'text/css', "font-family: 'Inter'"],
  ['/brand/fonts/inter-latin-wght-normal.woff2', 'font/woff2', null],
  ['/diagrams/paracosm-flow.svg', 'image/svg+xml', '<svg'],
  ['/favicon.png', 'image/png', null],
  ['/demo/e2e-2026-12-03-poster.jpg', 'image/jpeg', null],
  ['/demo/calm-2026-12-03-poster.jpg', 'image/jpeg', null],
  ['/demo/press-2026-12-16-poster.jpg', 'image/jpeg', null],
  ['/demo/e2e-2026-12-03.vtt', 'text/vtt', 'WEBVTT'],
  ['/demo/calm-2026-12-03.vtt', 'text/vtt', 'WEBVTT'],
  ['/demo/press-2026-12-16.vtt', 'text/vtt', 'WEBVTT'],
  ['/demo/e2e-2026-12-03-chapters.vtt', 'text/vtt', 'What-if'],
  ['/demo/calm-2026-12-03-chapters.vtt', 'text/vtt', 'Write your own what-if'],
  ['/demo/press-2026-12-16-chapters.vtt', 'text/vtt', 'Write your own what-if'],
];

/**
 * Hosts the visitor analytics load from, and the consent bar's own assets. Only the hosted demo adds the bar,
 * which loads each tool under the visitor's yes (src/server/site-analytics.ts), and the Privacy page
 * (/privacy) tells visitors a copy installed from npm loads none of them.
 */
const ANALYTICS_HOSTS = ['analytics.manic.agency', 'googletagmanager.com', 'clarity.ms', '/brand/consent/'];

/** [path, Location of the redirect] for media and docs, served outside the package. */
const REDIRECTS = [
  ['/docs', 'https://docs.agentos.sh/paracosm'],
  ['/docs/modules.html', 'https://docs.agentos.sh/paracosm'],
  ['/demo/e2e-2026-12-03.mp4', 'https://paracosm.agentos.sh/demo/e2e-2026-12-03.mp4'],
  ['/demo/calm-2026-12-03.mp4', 'https://paracosm.agentos.sh/demo/calm-2026-12-03.mp4'],
  ['/demo/press-2026-12-16.mp4', 'https://paracosm.agentos.sh/demo/press-2026-12-16.mp4'],
];

/**
 * [path, Location of the 301] for the blog's old addresses: Paracosm's posts
 * live on the AgentOS blog, and an install answers as the hosted site does
 * (src/server/blog-redirects.ts).
 */
const BLOG_REDIRECTS = [
  ['/blog', 'https://agentos.sh/blog/'],
  ['/blog?page=2', 'https://agentos.sh/blog/'],
  ['/blog/feed.xml', 'https://agentos.sh/blog/'],
  ['/blog/digital-twin-playtesting', 'https://agentos.sh/blog/digital-twin-playtesting/'],
  ['/blog/digital-twin-playtesting/', 'https://agentos.sh/blog/digital-twin-playtesting/'],
  ['/blog/llm-multi-agent-simulation-three-runs', 'https://agentos.sh/blog/llm-multi-agent-simulation-three-runs/'],
  ['/blog/no-such-post', 'https://agentos.sh/blog/'],
];

/**
 * Prints every module importing `process.argv[2]` loads, and the names it exports.
 * `registerHooks` (Node 22.15) sees each one in the thread that loads it, imported or required.
 */
const LIST_MODULES = `
import { registerHooks } from 'node:module';
const loaded = [];
registerHooks({ load(url, context, nextLoad) { loaded.push(url); return nextLoad(url, context); } });
const names = Object.keys(await import(process.argv[2]));
process.stdout.write('\\n' + JSON.stringify({ loaded, names }) + '\\n', () => process.exit(0));
`;

/** The modules importing one of the package's entry points loads, in the installed project, and what it exports. */
function importInProject(project, specifier) {
  const script = join(project, 'list-modules.mjs');
  writeFileSync(script, LIST_MODULES);
  const output = execFileSync(process.execPath, [script, specifier], {
    cwd: project, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 120_000,
  });
  return JSON.parse(output.trim().split('\n').at(-1));
}

/** Folders of the package a module of `paracosm/conversation-twin` may come from, and the one file outside them. */
const TWIN_MODULES = ['dist/runtime/conversation-twin/', 'dist/engine/', 'dist/runtime/io/canonical-json.js'];

/** `paracosm/conversation-twin` loads neither AgentOS nor the package root, and no module of another part of the package. */
function checkTwinSubpath(project) {
  const agentOs = (urls) => urls.filter((url) => url.includes('/node_modules/@framers/agentos'));
  const { loaded, names } = importInProject(project, 'paracosm/conversation-twin');
  for (const name of ['createConversationTwin', 'runConversation', 'runPairedConversations', 'sampleTwinProfiles']) {
    if (!names.includes(name)) throw new Error(`paracosm/conversation-twin exports no ${name}`);
  }
  const own = loaded.filter((url) => url.includes('/node_modules/paracosm/') && url.endsWith('.js'))
    .map((url) => url.split('/node_modules/paracosm/')[1]);
  if (!own.includes('dist/runtime/conversation-twin/index.js')) throw new Error('the list of loaded modules lacks the subpath itself');
  const strays = [...agentOs(loaded), ...own.filter((path) => !TWIN_MODULES.some((allowed) => path.startsWith(allowed)))];
  if (strays.length > 0) throw new Error(`importing paracosm/conversation-twin loads ${strays.slice(0, 10).join(', ')}`);
  // The package root does load AgentOS. If this list did not show it, the check above could not fail.
  if (agentOs(importInProject(project, 'paracosm').loaded).length === 0) {
    throw new Error('the list of modules the package root loads shows no @framers/agentos, so it cannot vouch for the subpath');
  }
  console.log(`import paracosm/conversation-twin: ${own.length} modules of the package, none of @framers/agentos`);
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolvePort(port));
    });
  });
}

async function waitForServer(url, timeoutMs, server, closed) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (server.exitCode !== null || server.signalCode !== null) {
      // 'exit' can come before the last of the server's output; 'close' follows once
      // stdout and stderr have ended, so the output main() prints with this error is complete.
      await Promise.race([closed, new Promise((wait) => setTimeout(wait, 5_000).unref())]);
      throw new Error(`paracosm-dashboard exited (${server.signalCode ?? `code ${server.exitCode}`}) before it answered`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((wait) => setTimeout(wait, 500));
  }
  throw new Error(`${url} did not answer within ${timeoutMs / 1000} s`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const work = mkdtempSync(join(tmpdir(), 'paracosm-pack-'));
  let child;
  let serverOutput = '';
  try {
    let tarball;
    if (options.tarball) {
      tarball = options.tarball;
    } else {
      execFileSync(process.execPath, [join(root, 'scripts/pack-dashboard.mjs')], { cwd: root, stdio: 'inherit' });
      const packed = JSON.parse(
        execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', work], { cwd: root, encoding: 'utf8' }),
      )[0];
      tarball = join(work, packed.filename);
    }
    const paths = new Set(tarballPaths(tarball));
    const missing = REQUIRED_FILES.filter((path) => !paths.has(path));
    if (missing.length > 0) throw new Error(`the tarball lacks ${missing.join(', ')}`);
    if (![...paths].some((path) => path.startsWith('dist/dashboard/dist/assets/') && path.endsWith('.js'))) {
      throw new Error('the tarball has no dashboard bundle (dist/dashboard/dist/assets/*.js)');
    }
    const videos = [...paths].filter((path) => path.endsWith('.mp4'));
    if (videos.length > 0) throw new Error(`the tarball ships video files: ${videos.join(', ')}`);
    console.log(`${basename(tarball)}: ${paths.size} files, ${(statSync(tarball).size / 1e6).toFixed(1)} MB packed`);

    // Install the tarball as a user would, into a project with nothing else in it.
    const project = join(work, 'project');
    mkdirSync(project);
    writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'paracosm-package-smoke', private: true }));
    await npmWithRetry(['install', tarball, '--no-audit', '--no-fund'], { cwd: project });
    if (options.reinstallFromLockfile) {
      // The lockfile the install wrote, installed again as `npm ci` installs it: npm builds a
      // package from its lockfile entry, which can differ from the fresh install (a package
      // whose entry records no `gypfile` gets `node-gyp rebuild`, which needs make and Python).
      if (!existsSync(join(project, 'package-lock.json'))) throw new Error('the install wrote no package-lock.json');
      rmSync(join(project, 'node_modules'), { recursive: true, force: true });
      await npmWithRetry(['ci', '--no-audit', '--no-fund'], { cwd: project });
      console.log(`reinstalled from package-lock.json with npm ci on Node ${process.version}`);
    }

    checkTwinSubpath(project);

    const port = await freePort();
    // The installed command: its bin link, executable bit and shebang, not the file it points to.
    const command = join(project, 'node_modules', '.bin', 'paracosm-dashboard');
    child = spawn(command, [], {
      cwd: project,
      // APP_DIR roots the server's state (sessions, run history, rate limits); keep it in the
      // temp project, whatever the environment says.
      env: { ...process.env, PORT: String(port), APP_DIR: project },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // A command that cannot start (a missing bin link, no executable bit) makes spawn emit 'error';
    // unheard, it would end this process before the failure is printed and the temp project removed.
    // The child then has a negative exit code, which waitForServer reports.
    child.once('error', (error) => { serverOutput += `${error.message}\n`; });
    child.stdout.on('data', (chunk) => { serverOutput += chunk; });
    child.stderr.on('data', (chunk) => { serverOutput += chunk; });
    const closed = new Promise((resolveClose) => child.once('close', resolveClose));

    const base = `http://127.0.0.1:${port}`;
    await waitForServer(`${base}/`, 60_000, child, closed);
    const deployedVersion = JSON.parse(readFileSync(join(project, 'node_modules/paracosm/package.json'), 'utf8')).version;
    const health = await (await fetch(`${base}/health`)).json();
    if (health.version !== deployedVersion) throw new Error(`/health reports ${health.version}, expected ${deployedVersion}`);
    console.log(`GET /health: version ${deployedVersion}`);
    for (const [path, type, marker] of PAGES) {
      const response = await fetch(`${base}${path}`);
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok) throw new Error(`GET ${path} answered ${response.status}`);
      if (!contentType.startsWith(type)) throw new Error(`GET ${path} answered ${contentType}, not ${type}`);
      if (marker !== null && !(await response.text()).includes(marker)) throw new Error(`GET ${path} has no ${marker}`);
      console.log(`GET ${path}: ${response.status} ${contentType}`);
    }
    for (const path of ['/', '/sim']) {
      const page = await (await fetch(`${base}${path}`)).text();
      const found = ANALYTICS_HOSTS.filter((host) => page.includes(host));
      if (found.length > 0) throw new Error(`GET ${path} loads analytics from ${found.join(', ')}`);
      console.log(`GET ${path}: no analytics`);
    }
    // The dashboard's bundle: every /assets/ file the /sim page loads must answer with its type.
    const dashboardPage = await (await fetch(`${base}/sim`)).text();
    const bundle = [...dashboardPage.matchAll(/(?:src|href)="(\/assets\/[^"?#]+)"/g)].map((match) => match[1]);
    if (!bundle.some((asset) => asset.endsWith('.js'))) throw new Error('GET /sim loads no /assets/*.js bundle');
    for (const asset of bundle) {
      const response = await fetch(`${base}${asset}`);
      const contentType = response.headers.get('content-type') ?? '';
      await response.arrayBuffer();
      if (!response.ok) throw new Error(`GET ${asset}, which /sim loads, answered ${response.status}`);
      const type = asset.endsWith('.js') ? 'text/javascript' : asset.endsWith('.css') ? 'text/css' : '';
      if (!contentType.startsWith(type)) throw new Error(`GET ${asset} answered ${contentType}, not ${type}`);
      console.log(`GET ${asset}: ${response.status} ${contentType}`);
    }
    for (const [path, location] of REDIRECTS) {
      const response = await fetch(`${base}${path}`, { redirect: 'manual' });
      const target = response.headers.get('location');
      if (response.status !== 302 || target !== location) {
        throw new Error(`GET ${path} answered ${response.status} to ${target}, not 302 to ${location}`);
      }
      console.log(`GET ${path}: 302 to ${target}`);
    }
    for (const [path, location] of BLOG_REDIRECTS) {
      const response = await fetch(`${base}${path}`, { redirect: 'manual' });
      const target = response.headers.get('location');
      if (response.status !== 301 || target !== location) {
        throw new Error(`GET ${path} answered ${response.status} to ${target}, not 301 to ${location}`);
      }
      console.log(`GET ${path}: 301 to ${target}`);
    }
    for (const id of SCENARIO_PICKS) {
      const response = await fetch(`${base}/sim/scenario/${id}`, { redirect: 'manual' });
      const picked = response.headers.getSetCookie().some((cookie) => cookie.startsWith(`paracosm_scenario=${id};`));
      if (response.status !== 302 || !picked) {
        throw new Error(`GET /sim/scenario/${id} answered ${response.status} without picking ${id}: the package must hold that scenario`);
      }
      console.log(`GET /sim/scenario/${id}: 302 with the pick`);
    }
  } catch (error) {
    if (serverOutput) console.error(`--- paracosm-dashboard output ---\n${serverOutput}`);
    throw error;
  } finally {
    // Wait for the server to exit before removing the project it runs from.
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise((resolveExit) => child.once('exit', resolveExit));
      child.kill();
      await Promise.race([exited, new Promise((wait) => setTimeout(wait, 10_000).unref())]);
    }
    rmSync(work, { recursive: true, force: true });
  }
}

main().then(
  () => console.log('smoke-packed-package: the installed dashboard command serves its pages'),
  (error) => {
    console.error(`smoke-packed-package: ${error.message}`);
    process.exitCode = 1;
  },
);
