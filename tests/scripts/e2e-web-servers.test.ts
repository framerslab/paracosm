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
  const debug = namedSpecs([...cli, 'test', '--debug', 'tests-e2e/specs/chat-keep.spec.ts', 'tests-e2e/specs/run-screen.spec.ts'], files);
  assert.deepEqual(debug, [spec('chat-keep.spec.ts'), spec('run-screen.spec.ts')]);
});

test('words after -- are not spec names, as Playwright passes them to the tests', () => {
  assert.deepEqual(namedSpecs([...cli, 'test', 'tests-e2e/specs/chat-keep.spec.ts', '--', 'run-screen'], files), [spec('chat-keep.spec.ts')]);
  assert.equal(namedSpecs([...cli, 'test', '--', 'tests-e2e/specs/chat-keep.spec.ts'], files), undefined);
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
  assert.deepEqual(namedSpecs([...cli, 'test', 'CHAT.KEEP'], files), [spec('chat-keep.spec.ts')]);
  for (const pattern of ['chat-(keep|look)', '/chat-keep/', 'chat-ke*p', 'tests-e2e\\specs']) {
    assert.equal(namedSpecs([...cli, 'test', pattern], files), undefined, pattern);
  }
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
  assert.deepEqual(urlPorts(serversFor(suiteServers({}), screen)), [3456, 3476, 3477]);
  assert.deepEqual(urlPorts(serversFor(suiteServers({ WATCH_BASE_DIST: '/tmp/base' }), screen)), [3456, 3476, 3477, 3478, 3479]);
});

/* The check that keeps the list whole: every port a spec's code names is
 * served by a server that lists the spec. */

const FIXTURE_PORT = /(?<![\w.])(3[45]\d\d)(?!\w)/g;
const STATIC_IMPORT = /(?:^|[;\n])\s*(import|export)\s+(?:type\s+)?([^'";]*?)\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/g;
const BARE_IMPORT = /(?:\bimport\s*\(\s*|^\s*import\s+)['"](\.{1,2}\/[^'"]+)['"]/gm;

function fixturePorts(text: string): number[] {
  return [...text.matchAll(FIXTURE_PORT)].map(([, digits]) => Number(digits)).filter(port => port >= 3456 && port <= 3599);
}

function importedFile(from: string, path: string): string | undefined {
  const target = resolve(dirname(from), path);
  const inside = relative(root, target);
  if (!inside.startsWith('tests-e2e/') && !inside.startsWith('tests/')) return undefined;
  return [target, target.replace(/\.js$/, '.ts'), `${target}.ts`].find(file => existsSync(file) && statSync(file).isFile());
}

/**
 * The ports a module names, split in two: those of each exported constant
 * the rest of the module never uses (`export const SERVERS = {...}`), which
 * count only for a module that imports that name, and all the others.
 */
function modulePorts(source: string): { always: number[]; byExport: Map<string, number[]> } {
  const lines = source.split('\n');
  const blocks: { name: string; from: number; to: number }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const name = /^export const (\w+)/.exec(lines[i])?.[1];
    if (!name) continue;
    let depth = 0;
    for (let j = i; j < lines.length; j++) {
      depth += (lines[j].match(/[({[]/g)?.length ?? 0) - (lines[j].match(/[)}\]]/g)?.length ?? 0);
      if (depth <= 0 && /;\s*$/.test(lines[j])) {
        blocks.push({ name, from: i, to: j });
        i = j;
        break;
      }
    }
  }
  const inBlock = (k: number) => blocks.some(({ from, to }) => k >= from && k <= to);
  const always = fixturePorts(lines.filter((_, k) => !inBlock(k)).join('\n'));
  const byExport = new Map<string, number[]>();
  for (const { name, from, to } of blocks) {
    const ports = fixturePorts(lines.slice(from, to + 1).join('\n'));
    const elsewhere = lines.filter((_, k) => k < from || k > to).join('\n');
    if (new RegExp(`\\b${name}\\b`).test(elsewhere)) always.push(...ports);
    else byExport.set(name, ports);
  }
  return { always, byExport };
}

/** The names an import clause brings in, or 'all' for a namespace, a default import or a re-export. */
function importedNames(kind: string, clause: string): Set<string> | 'all' {
  if (kind === 'export' || clause.includes('*')) return 'all';
  if (clause.split('{')[0].trim().replace(/,$/, '').trim()) return 'all';
  const braces = /\{([^}]*)\}/.exec(clause)?.[1] ?? '';
  return new Set(braces.split(',').map(part => part.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim()).filter(Boolean));
}

/**
 * Each fixture port a file names, and the parts of the modules it imports
 * from tests-e2e/ and tests/ name, with the first file that names it.
 */
function reachedPorts(
  file: string,
  names: Set<string> | 'all' = 'all',
  found = new Map<number, string>(),
  seen = new Map<string, Set<string> | 'all'>(),
): Map<number, string> {
  const source = readFileSync(file, 'utf8');
  const { always, byExport } = modulePorts(source);
  const where = relative(root, file);
  let done = seen.get(file);
  if (!done) {
    done = new Set();
    seen.set(file, done);
    for (const port of always) if (!found.has(port)) found.set(port, where);
    for (const [, kind, clause, path] of source.matchAll(STATIC_IMPORT)) {
      const imported = importedFile(file, path);
      if (imported) reachedPorts(imported, importedNames(kind, clause), found, seen);
    }
    for (const [, path] of source.matchAll(BARE_IMPORT)) {
      const imported = importedFile(file, path);
      if (imported) reachedPorts(imported, 'all', found, seen);
    }
  }
  if (done === 'all') return found;
  for (const name of names === 'all' ? byExport.keys() : names) {
    if (done.has(name)) continue;
    done.add(name);
    for (const port of byExport.get(name) ?? []) if (!found.has(port)) found.set(port, `${where} (${name})`);
  }
  if (names === 'all') seen.set(file, 'all');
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

test('an exported constant\'s ports count only for a module that imports it by name', () => {
  const { always, byExport } = modulePorts([
    "export const SERVERS = {",
    "  admin: 'http://127.0.0.1:3461',",
    "} as const;",
    "export const USED = 'http://127.0.0.1:3462';",
    "export const open = () => fetch(USED);",
    "const OWN = 3470;",
  ].join('\n'));
  assert.deepEqual(always.sort(), [3462, 3470]);
  assert.deepEqual([...byExport], [['SERVERS', [3461]], ['open', []]]);
  assert.deepEqual(importedNames('import', '{ SERVERS, type Page, open as go }'), new Set(['SERVERS', 'Page', 'open']));
  assert.equal(importedNames('import', '* as frame'), 'all');
  assert.equal(importedNames('import', 'frame, { SERVERS }'), 'all');
  assert.equal(importedNames('export', '{ SERVERS }'), 'all');
});
