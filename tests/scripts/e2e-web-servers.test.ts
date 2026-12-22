import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { SPECS_DIR, namedSpecs, serversFor, specFiles, suiteServers, type SuiteServer } from '../../tests-e2e/web-servers.js';

const root = resolve(import.meta.dirname, '..', '..');
const cli = ['/usr/bin/node', resolve(root, 'node_modules/playwright/cli.js')];
const files = specFiles();
const spec = (name: string): string => resolve(SPECS_DIR, name);

/** The port each server's url names, in order. */
function urlPorts(servers: readonly SuiteServer[]): number[] {
  return servers.map(({ ports }) => ports[0]).sort((a, b) => a - b);
}

test('one spec named on the command line starts the dashboard and that spec\'s servers only', () => {
  const named = namedSpecs([...cli, 'test', 'tests-e2e/specs/chat-keep.spec.ts', '--project=chromium-desktop'], files);
  assert.deepEqual(named, [spec('chat-keep.spec.ts')]);
  assert.deepEqual(urlPorts(serversFor(suiteServers({}), named)), [3456, 3490]);
});

test('option values are not read as spec names', () => {
  const builder = namedSpecs([...cli, 'test', 'tests-e2e/specs/builder-compile.spec.ts', '--project=chromium-desktop', '--workers=1', '--grep', 'captures the (before|after) builder'], files);
  assert.deepEqual(builder, [spec('builder-compile.spec.ts')]);
  const screen = namedSpecs([...cli, 'test', 'tests-e2e/specs/run-screen.spec.ts', '-g', 'chat', '--reporter', 'list', '--project', 'chromium-desktop'], files);
  assert.deepEqual(screen, [spec('run-screen.spec.ts')]);
});

test('several specs named start the servers of each', () => {
  const named = namedSpecs([...cli, 'test', 'tests-e2e/specs/landing-first-screen.spec.ts', 'tests-e2e/specs/chat-keep.spec.ts:40', '--project=chromium-desktop'], files);
  assert.deepEqual(named, [spec('chat-keep.spec.ts'), spec('landing-first-screen.spec.ts')]);
  assert.deepEqual(urlPorts(serversFor(suiteServers({}), named)), [3456, 3464, 3490]);
});

test('a name that matches several spec files picks each of them, as Playwright does', () => {
  const named = namedSpecs([...cli, 'test', 'chat-'], files);
  const chats = files.filter(file => basename(file).includes('chat-'));
  assert.ok(chats.length > 10);
  assert.deepEqual(named, chats);
});

test('a run with no spec named, or one Playwright picks files for, starts every server', () => {
  const every = suiteServers({}).filter(({ on }) => on);
  for (const args of [[], ['--project=chromium-desktop'], ['--last-failed'], ['--only-changed'], ['no-such-spec-name'], ['--ui']]) {
    const named = namedSpecs([...cli, 'test', ...args], files);
    assert.equal(named, undefined, args.join(' '));
    assert.deepEqual(serversFor(suiteServers({}), named), every);
  }
  assert.equal(namedSpecs(['/usr/bin/node', resolve(root, 'node_modules/playwright/lib/worker.js')], files), undefined);
  assert.ok(every.length > 20);
});

test('a server behind a flag or a build starts only when the step gives it and names its spec', () => {
  const trace = [spec('watch-trace-and-cards.spec.ts')];
  assert.deepEqual(urlPorts(serversFor(suiteServers({}), trace)), [3456]);
  assert.deepEqual(urlPorts(serversFor(suiteServers({ RUN_VIEW_FIXTURE: '1' }), trace)), [3456, 3507]);
  assert.deepEqual(urlPorts(serversFor(suiteServers({ RUN_VIEW_FIXTURE: '1' }), [spec('chat-keep.spec.ts')])), [3456, 3490]);

  const screen = [spec('run-screen.spec.ts')];
  assert.deepEqual(urlPorts(serversFor(suiteServers({}), screen)), [3456, 3461, 3462, 3464, 3470, 3476, 3477]);
  assert.deepEqual(urlPorts(serversFor(suiteServers({ WATCH_BASE_DIST: '/tmp/base' }), screen)), [3456, 3461, 3462, 3464, 3470, 3476, 3477, 3478, 3479]);
});

/* The check that keeps the list whole: every port a spec's code names is
 * served by a server that lists the spec. */

const FIXTURE_PORT = /(?<![\w.])(3[45]\d\d)(?!\w)/g;
const RELATIVE_IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*)['"](\.{1,2}\/[^'"]+)['"]/g;

function importedFile(from: string, path: string): string | undefined {
  const target = resolve(dirname(from), path);
  const inside = relative(root, target);
  if (!inside.startsWith('tests-e2e/') && !inside.startsWith('tests/')) return undefined;
  return [target, target.replace(/\.js$/, '.ts'), `${target}.ts`].find(file => existsSync(file) && statSync(file).isFile());
}

/** Each fixture port the file names, and the files it imports name, with the first file that names it. */
function reachedPorts(file: string, found = new Map<number, string>(), seen = new Set<string>()): Map<number, string> {
  if (seen.has(file)) return found;
  seen.add(file);
  const source = readFileSync(file, 'utf8');
  for (const [, digits] of source.matchAll(FIXTURE_PORT)) {
    const port = Number(digits);
    if (port >= 3456 && port <= 3599 && !found.has(port)) found.set(port, relative(root, file));
  }
  for (const [, path] of source.matchAll(RELATIVE_IMPORT)) {
    const imported = importedFile(file, path);
    if (imported) reachedPorts(imported, found, seen);
  }
  return found;
}

function sourceOf(server: SuiteServer): string | undefined {
  const match = /tests-e2e\/support\/[\w-]+\.ts/.exec(server.webServer.command);
  return match ? resolve(root, match[0]) : undefined;
}

const servers = suiteServers({});

test('every spec file names a port only a server listing that spec serves', () => {
  const problems: string[] = [];
  for (const file of files) {
    const name = basename(file);
    const serving = servers.filter(({ specs }) => specs === 'every' || specs.includes(name));
    const covered = new Set(serving.flatMap(({ ports }) => ports));
    const needed = reachedPorts(file);
    // A server a spec starts may call another: the consent server's sink
    // takes the count events the hosted servers send.
    for (const server of serving) {
      const source = sourceOf(server);
      if (!source) continue;
      const sameFile = new Set(servers.filter(other => sourceOf(other) === source).flatMap(({ ports }) => ports));
      for (const [port, where] of reachedPorts(source)) {
        if (!sameFile.has(port) && !needed.has(port)) needed.set(port, `${where}, which ${name} starts`);
      }
    }
    for (const [port, where] of needed) {
      if (!covered.has(port)) problems.push(`${name} reaches port ${port} (${where}), and no server in tests-e2e/web-servers.ts on that port lists ${name}`);
    }
  }
  assert.deepEqual(problems, []);
});

test('every server lists the specs it serves, by the name of a spec file that exists', () => {
  const names = new Set(files.map(file => basename(file)));
  assert.ok(names.size > 50);
  const problems: string[] = [];
  const ports = new Map<number, string>();
  for (const server of servers) {
    if (server.specs !== 'every') {
      if (server.specs.length === 0) problems.push(`${server.name} lists no spec, so it would never start for one`);
      for (const name of server.specs) {
        if (!names.has(name)) problems.push(`${server.name} lists ${name}, which is not a file in tests-e2e/specs`);
      }
      if (new Set(server.specs).size !== server.specs.length) problems.push(`${server.name} lists a spec twice`);
    }
    for (const port of server.ports) {
      if (ports.has(port)) problems.push(`${server.name} and ${ports.get(port)} both answer on ${port}`);
      ports.set(port, server.name);
    }
    if (server.webServer.url && Number(new URL(server.webServer.url).port) !== server.ports[0]) {
      problems.push(`${server.name}'s url is not on its first port, ${server.ports[0]}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.deepEqual(servers.filter(({ specs }) => specs === 'every').map(({ name }) => name), ['dashboard']);
});
