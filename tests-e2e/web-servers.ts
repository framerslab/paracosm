import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PlaywrightTestConfig } from '@playwright/test';

/**
 * The web servers the end-to-end suite runs against, and which specs each
 * one serves.
 *
 * Playwright starts a config's web servers one after another, each 2 to 3
 * seconds, before a single test runs. A step that runs one spec therefore
 * starts only the dashboard, which every spec gets and whose command builds
 * the dashboard bundle, and the servers that list that spec; a run that
 * names no spec starts every server.
 *
 * A new server lists, in `specs`, the spec files it serves by file name. A
 * new spec that reaches a server adds its file name to that server's list.
 * tests/scripts/e2e-web-servers.test.ts fails when a spec's code, or the
 * part of a support module it uses, names a port (3456 to 3599) that no
 * server listing the spec answers on. A support module's exported constant
 * counts for the specs that import it by name; the rest of the module
 * counts for every spec that imports it.
 */

type WebServer = Extract<NonNullable<PlaywrightTestConfig['webServer']>, unknown[]>[number];

/** One web server of the suite: its ports, the specs it serves, and whether this step may start it. */
export interface SuiteServer {
  /** A short name for messages. */
  name: string;
  /** The ports it answers on: the one its url names first, then any second port it opens. */
  ports: readonly number[];
  /** The spec files it serves, by file name; 'every' for the dashboard alone. */
  specs: 'every' | readonly string[];
  /** False when the step has not set the flag or given the build this server needs. */
  on: boolean;
  webServer: WebServer;
}

/** The absolute path of tests-e2e/specs/, where Playwright finds the spec files. */
export const SPECS_DIR = fileURLToPath(new URL('./specs/', import.meta.url));

/** Every spec file Playwright runs, as absolute paths, in name order. */
export function specFiles(): string[] {
  return readdirSync(SPECS_DIR)
    .filter(name => name.endsWith('.spec.ts'))
    .sort()
    .map(name => resolve(SPECS_DIR, name));
}

// Options of `playwright test` that take the next word as their value, so
// that word is not a spec name. --project takes every word up to the next
// option. A word after an option whose value is optional (--debug,
// --shuffle, --update-snapshots) counts as a spec name: if it is the
// option's value instead, its servers start for nothing, and none is missed.
const VALUE_OPTIONS = new Set([
  '-c', '--config', '--add-reporter', '--browser', '--global-timeout', '-g', '--grep', '-G', '--grep-invert',
  '--last-failed-file', '--max-failures', '--output', '--repeat-each', '--reporter', '--retries', '--run-agents',
  '--shard', '--timeout', '--trace', '--tsconfig', '--ui-host', '--ui-port', '--update-source-method',
  '-j', '--workers',
]);
// Options with which Playwright picks the files itself.
const PICKING_OPTIONS = /^--(?:last-failed|only-changed|test-list|test-list-invert)(?:=|$)/;

/**
 * A test for the files a word picks. Playwright reads the word as a regular
 * expression, any case, tried on the file's absolute path. This reads a word
 * of plain characters and dots, a dot standing for any one character, which
 * is every spec path; for a word with any other pattern character, or a
 * `/pattern/`, it gives no test, and every server starts.
 */
function fileMatcher(pattern: string): ((file: string) => boolean) | undefined {
  if (/[*+?^$|()[\]{}\\]/.test(pattern) || /^\/.*\/[gi]*$/.test(pattern)) return undefined;
  const word = pattern.toLowerCase();
  return file => {
    const path = file.toLowerCase();
    for (let at = 0; at + word.length <= path.length; at++) {
      let k = 0;
      while (k < word.length && (word[k] === '.' || word[k] === path[at + k])) k++;
      if (k === word.length) return true;
    }
    return false;
  };
}

/**
 * The spec files a `playwright test` command line names, matched the way
 * Playwright matches them (each word a pattern tried on the file's absolute
 * path, any `:line:column` dropped). Undefined when it names none, when
 * Playwright picks the files, or when a word matches no spec file or is a
 * pattern fileMatcher does not read: every server starts then.
 */
export function namedSpecs(argv: readonly string[], files: readonly string[]): string[] | undefined {
  const at = argv.indexOf('test', 2);
  if (at < 0) return undefined;
  const words: string[] = [];
  for (let i = at + 1; i < argv.length; i++) {
    const word = argv[i];
    // Playwright passes the words after -- on to the tests, not to its file filter.
    if (word === '--') break;
    if (PICKING_OPTIONS.test(word)) return undefined;
    if (word.startsWith('-')) {
      if (word === '--project') {
        while (i + 1 < argv.length && !argv[i + 1].startsWith('-')) i++;
      } else if (VALUE_OPTIONS.has(word) && i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        i++;
      }
      continue;
    }
    words.push(word);
  }
  if (words.length === 0) return undefined;
  const named = new Set<string>();
  for (const word of words) {
    const pattern = /^(.*?):(\d+):?(\d+)?$/.exec(word)?.[1] ?? word;
    const matches = fileMatcher(pattern);
    if (!matches) return undefined;
    const matched = files.filter(matches);
    if (matched.length === 0) return undefined;
    for (const file of matched) named.add(file);
  }
  return files.filter(file => named.has(file));
}

/** The servers to start: the ones that are on and serve a named spec, or every one that is on. */
export function serversFor(servers: readonly SuiteServer[], specs: readonly string[] | undefined): SuiteServer[] {
  const names = specs?.map(file => file.split(/[\\/]/).pop()!);
  return servers.filter(({ on, specs: serves }) => on && (!names || serves === 'every' || names.some(name => serves.includes(name))));
}

// The specs that use SERVERS from tests-e2e/support/frame.ts: it names the
// dashboard, the admin server (3461), the shared run server (3462), the
// consent server (3464) and the hosted demo's first screen server (3470).
const FRAME_SERVERS_SPECS = [
  'first-screen-events.spec.ts', 'full-prompt.spec.ts', 'quickstart-leaders.spec.ts', 'reports-layout.spec.ts',
  'settings-key-field.spec.ts', 'settings-provider.spec.ts', 'settings-screen.spec.ts', 'settings-stored-data.spec.ts',
  'sim-frame.spec.ts', 'sim-polish.spec.ts',
  'site-header.spec.ts', 'site-pages.spec.ts', 'site-polish.spec.ts', 'studio-author.spec.ts',
];

const CHAT_SPECS = [
  'chat-address.spec.ts', 'chat-answer-events.spec.ts', 'chat-ask-same.spec.ts', 'chat-beside.spec.ts', 'chat-conversation.spec.ts',
  'chat-events.spec.ts', 'chat-first-visit.spec.ts', 'chat-free-messages.spec.ts', 'chat-keep.spec.ts',
  'chat-links.spec.ts', 'chat-look.spec.ts', 'chat-person-turns.spec.ts', 'chat-questions.spec.ts',
];

interface Entry {
  name: string;
  /** The command, run with the port's PORT set first. */
  command: string;
  ports: readonly number[];
  specs: 'every' | readonly string[];
  /** The url's path after the port; '' or '/health'. */
  health?: '' | '/health';
  on?: boolean;
  env?: Record<string, string>;
  /** Start afresh each run, even outside CI. */
  fresh?: boolean;
}

function server({ name, command, ports, specs, health = '/health', on = true, env, fresh }: Entry): SuiteServer {
  return {
    name,
    ports,
    specs,
    on,
    webServer: {
      command,
      ...(env ? { env } : {}),
      url: `http://127.0.0.1:${ports[0]}${health}`,
      timeout: 180_000,
      reuseExistingServer: fresh ? false : !process.env.CI,
      stdout: 'pipe',
      stderr: 'pipe',
    },
  };
}

/** Every server of the suite, each marked on or off by the flags and builds the step gives. */
export function suiteServers(env: NodeJS.ProcessEnv = process.env): SuiteServer[] {
  return [
    server({
      name: 'dashboard',
      command: 'npm run dashboard:build && PORT=3456 npx tsx src/cli/serve.ts',
      ports: [3456],
      specs: 'every',
      health: '',
    }),
    // The same server with a stub Digital Twin engine, for the spec that
    // runs one: a run replaces its server's event buffer, so it gets a
    // server of its own. The spec of a browser's two first tabs runs a twin
    // and a pair run on it, each as a visitor of its own.
    server({
      name: 'digital twin',
      command: 'PORT=3457 npx tsx tests-e2e/support/digital-twin-server.ts',
      ports: [3457],
      specs: ['digital-twin-events.spec.ts', 'tab-keeps-its-run.spec.ts', 'twin-baseline.spec.ts'],
      health: '',
    }),
    // The stub Digital Twin engine once more, as the hosted demo runs it:
    // a twin with no key is on the host's keys and is the day's one run
    // of its address, for the Run tab's two-tab spec.
    server({
      name: 'hosted digital twin',
      command: 'PORT=3482 TWIN_HOSTED=1 npx tsx tests-e2e/support/digital-twin-server.ts',
      ports: [3482],
      specs: ['builder-tabs.spec.ts'],
    }),
    // The hosted server with three runs a day: a twin and its run with no
    // change take one each, and the third is left or spent by the case.
    server({
      name: 'hosted digital twin, three runs a day',
      command: 'PORT=3509 TWIN_HOSTED=1 TWIN_RUNS_A_DAY=3 npx tsx tests-e2e/support/digital-twin-server.ts',
      ports: [3509],
      specs: ['twin-baseline.spec.ts'],
    }),
    // The same hosted server once for each build the builder spec
    // pictures, when the job has built them: the pull request's base on
    // 3483 and its head on 3484 (tests-e2e/support/builder-pictures.ts).
    ...([
      { port: 3483, dist: env.BUILDER_BASE_DIST },
      { port: 3484, dist: env.BUILDER_HEAD_DIST },
    ] as const).map(({ port, dist }) => server({
      name: `builder pictures ${port}`,
      command: `PORT=${port} TWIN_HOSTED=1 npx tsx tests-e2e/support/digital-twin-server.ts`,
      env: { BUILDER_DIST: dist ?? '' },
      ports: [port],
      specs: ['builder-tabs.spec.ts', 'builder-compile.spec.ts'],
      on: !!dist,
    })),
    // The same server with a stub pair runner, for the specs that start a
    // pair run from the page.
    server({
      name: 'pair run',
      command: 'PORT=3458 npx tsx tests-e2e/support/pair-run-server.ts',
      ports: [3458],
      specs: ['chat-large-run.spec.ts', 'chat-per-run.spec.ts', 'run-status-events.spec.ts'],
      health: '',
    }),
    // The same server as a first-time visitor meets Chat: no run live,
    // the example run's record from the dashboard's build, the hour's
    // chat messages counted, one saved run, and an agent that calls no
    // model, for the specs that walk Chat.
    server({
      name: 'chat example',
      command: 'PORT=3490 npx tsx tests-e2e/support/chat-example-server.ts',
      ports: [3490],
      specs: [...CHAT_SPECS, 'page-frame.spec.ts'],
    }),
    // The same server with admin writes on and a temporary scenarios
    // folder, for the spec that enters the admin token in Settings and
    // saves a scenario to disk.
    server({
      name: 'admin write',
      command: 'PORT=3461 npx tsx tests-e2e/support/admin-write-server.ts',
      ports: [3461],
      specs: [...FRAME_SERVERS_SPECS, 'admin-token-field.spec.ts'],
    }),
    // The same server with a scripted runner, for the spec that starts
    // real runs from several browsers at once through the real /setup.
    server({
      name: 'scripted runner',
      command: 'PORT=3459 PARACOSM_MAX_RUNS=2 npx tsx tests-e2e/support/stub-runner-server.ts',
      ports: [3459],
      specs: ['run-per-visitor.spec.ts', 'viz-rows-type.spec.ts'],
    }),
    // The scripted-runner server once more, for the visitor key spec's
    // tests that start runs from a network address and from localhost.
    // It is theirs alone, so they take no place on the capped server
    // above. Each of the three projects runs the two tests that start a
    // run, one run in flight each: six at once at most. The spec of a
    // browser's two first tabs is on it for what a tab does with a run that
    // is over, in a step of its own.
    server({
      name: 'visitor key runner',
      command: 'PORT=3475 PARACOSM_MAX_RUNS=6 npx tsx tests-e2e/support/stub-runner-server.ts',
      ports: [3475],
      specs: ['tab-keeps-its-run.spec.ts', 'visitor-keys-and-age.spec.ts'],
    }),
    // The same server with three stored Mars Genesis runs in its Library,
    // for the specs that replay them and read the replay counters.
    server({
      name: 'library replay',
      command: 'PORT=3460 npx tsx tests-e2e/support/library-replay-server.ts',
      ports: [3460],
      specs: ['dashboard-display.spec.ts', 'json-round-trip.spec.ts', 'sim-polish.spec.ts'],
    }),
    // The same server with one finished pair run stored as a session and
    // listed in its Library, for the spec that presses a forged tool's log
    // key and the run's share controls, the spec that picks the run from
    // the Run menu's saved runs, and the specs that open its forged tools.
    server({
      name: 'shared run',
      command: 'PORT=3462 npx tsx tests-e2e/support/shared-run-server.ts',
      ports: [3462],
      specs: [
        ...FRAME_SERVERS_SPECS,
        'forged-tool-parts.spec.ts', 'forged-tool-view.spec.ts', 'library-runs-table.spec.ts', 'loading-placeholders.spec.ts',
        'phone-rows-and-grid-window.spec.ts', 'phone-rows-more.spec.ts', 'saved-run-replay.spec.ts',
        'toolbox-log-and-share-link.spec.ts', 'visitor-keys-and-age.spec.ts', 'visitor-legal-pictures.spec.ts',
        'viz-rows-type.spec.ts', 'watch-reports-first-paint.spec.ts',
      ],
    }),
    // The same server with a Library to read, for the runs table spec:
    // sixteen runs of a visitor (3492), a first visit with one pinned
    // example run (3493; the page frame spec opens both), a first
    // visit with no example (3494), and 1,248 runs (3498; 3495 is Studio's
    // scripted runner), and a first visit with two examples (3499). The
    // delete spec's two servers (3496, 3497) each hold the sixteen runs in
    // a folder of their own it can look in.
    ...([[3492, 'runs'], [3493, 'examples'], [3494, 'empty'], [3498, 'many'], [3496, 'delete'], [3497, 'delete'], [3499, 'two-examples']] as const).map(([port, fixture]) => server({
      name: `library ${fixture} ${port}`,
      command: `PORT=${port} LIBRARY_FIXTURE=${fixture} npx tsx tests-e2e/support/library-runs-server.ts`,
      ports: [port],
      specs: port === 3492 || port === 3493 ? ['library-runs-table.spec.ts', 'page-frame.spec.ts'] : ['library-runs-table.spec.ts'],
      // A delete server's runs go as the spec deletes them: each run of the spec starts it afresh.
      fresh: fixture === 'delete',
    })),
    // The same server with generated runs of 24 and 300 actors stored as
    // sessions, for the specs that open forged tools at those sizes.
    server({
      name: 'cohort runs',
      command: 'PORT=3467 npx tsx tests-e2e/support/cohort-run-server.ts',
      ports: [3467],
      specs: ['forged-tool-parts.spec.ts', 'forged-tool-view.spec.ts', 'phone-rows-and-grid-window.spec.ts', 'phone-rows-more.spec.ts'],
    }),
    // The same server with one finished Mars Genesis pair run stored as a
    // session, built from the engine's kernel and the hosted demo's
    // recorded words, for the specs that open it in the Viz tab.
    server({
      name: 'viz replay',
      command: 'PORT=3466 npx tsx tests-e2e/support/viz-replay-server.ts',
      ports: [3466],
      specs: ['phone-rows-and-grid-window.spec.ts', 'sim-polish.spec.ts', 'viz-living-grid.spec.ts'],
    }),
    // The hosted demo's server, with one run a day for each internet
    // address and a stub pair runner, for the Run tab's first screen spec;
    // a second port, 3472, answers what each run's snapshots held.
    server({
      name: 'first screen',
      command: 'PORT=3470 npx tsx tests-e2e/support/first-screen-server.ts',
      ports: [3470, 3472],
      specs: [
        ...FRAME_SERVERS_SPECS, 'builder-tabs.spec.ts', 'run-figures.spec.ts', 'run-leaders.spec.ts',
        'settings-choices-hold.spec.ts', 'sim-first-screen.spec.ts',
        'site-header-pictures.spec.ts', 'visitor-keys-and-age.spec.ts',
      ],
    }),
    // The first screen server with a compile fixture and its roster on
    // 3486, and the cohort run server with the builder's cohort, for the
    // builder compile spec's step (BUILDER_COMPILE_FIXTURE=1).
    server({
      name: 'builder compile',
      command: 'PORT=3485 FIRST_SCREEN_ROSTER_PORT=3486 FIRST_SCREEN_COMPILE_FIXTURE=1 npx tsx tests-e2e/support/first-screen-server.ts',
      ports: [3485, 3486],
      specs: ['builder-compile.spec.ts'],
      on: !!env.BUILDER_COMPILE_FIXTURE,
    }),
    server({
      name: 'builder cohort',
      command: 'PORT=3487 BUILDER_COHORT_FIXTURE=1 npx tsx tests-e2e/support/cohort-run-server.ts',
      ports: [3487],
      specs: ['builder-compile.spec.ts'],
      on: !!env.BUILDER_COMPILE_FIXTURE,
    }),
    // The builder cohort once for each build the builder compile spec
    // pictures, when the job has built them: base on 3488, head on 3489.
    ...([
      { port: 3488, dist: env.BUILDER_COMPILE_BASE_DIST },
      { port: 3489, dist: env.BUILDER_COMPILE_HEAD_DIST },
    ] as const).map(({ port, dist }) => server({
      name: `builder compile pictures ${port}`,
      command: `PORT=${port} BUILDER_COHORT_FIXTURE=1 npx tsx tests-e2e/support/cohort-run-server.ts`,
      env: { BUILDER_COMPILE_DIST: dist ?? '' },
      ports: [port],
      specs: ['builder-compile.spec.ts'],
      on: !!dist,
    })),
    // The same server with stored Mars Genesis runs of 3, 24 and 300
    // leaders, one turn each from the engine's kernel, for the first
    // screen spec's cases that open a larger run on the Sim tab, the
    // Reports and site polish specs, and the spec that talks with a larger
    // run's people beside it.
    server({
      name: 'cohort replays',
      command: 'PORT=3471 npx tsx tests-e2e/support/cohort-replay-server.ts',
      ports: [3471],
      specs: ['chat-beside.spec.ts', 'reports-layout.spec.ts', 'sim-first-screen.spec.ts', 'site-polish.spec.ts'],
    }),
    // The same server with one finished Mars Genesis pair run of six turns
    // stored as a session, for the spec that reads the run view's toasts
    // and the Event Log as it opens after a forged tool's Show in Event
    // Log and after a reload, and the specs that replay that run.
    server({
      name: 'six turn run',
      command: 'PORT=3468 npx tsx tests-e2e/support/six-turn-run-server.ts',
      ports: [3468],
      specs: ['loading-placeholders.spec.ts', 'page-frame.spec.ts', 'run-view-toast-and-log-chip.spec.ts', 'watch-replay-playback.spec.ts'],
    }),
    // One finished Mars Genesis pair run of six turns stored as an example
    // run, whose people change departments, die and are born between turns,
    // for the spec that plays a saved run on Watch as motion
    // (PLAYBACK_RUN_FIXTURE=1).
    server({
      name: 'playback run',
      command: 'PORT=3501 npx tsx tests-e2e/support/playback-run-server.ts',
      ports: [3501],
      specs: ['run-playback-motion.spec.ts'],
      on: !!env.PLAYBACK_RUN_FIXTURE,
    }),
    // The hosted demo's example run, the same run with a rejected tool, and
    // runs of 24 and 300 leaders made from it, for the spec of Watch's
    // fields, trace and cards, the Event Log's, and the specs that open its
    // decided runs (RUN_VIEW_FIXTURE=1).
    server({
      name: 'run view',
      command: 'PORT=3507 npx tsx tests-e2e/support/run-view-server.ts',
      ports: [3507],
      specs: ['event-log.spec.ts', 'run-result.spec.ts', 'viz-living-grid.spec.ts', 'watch-leader-card.spec.ts', 'watch-trace-and-cards.spec.ts'],
      on: !!env.RUN_VIEW_FIXTURE,
    }),
    // The Viz tab's two stored runs with each turn's event_start frame, as
    // a live run sends it, so the Viz tab draws the event row the live
    // replays draw above the living grid, for the spec that lays out the
    // Viz tab on a phone and a short screen.
    server({
      name: 'viz replay with event starts',
      command: 'PORT=3473 VIZ_REPLAY_EVENT_STARTS=1 VIZ_REPLAY_HOSTED_CHROME=1 npx tsx tests-e2e/support/viz-replay-server.ts',
      ports: [3473],
      specs: ['sim-polish.spec.ts', 'viz-rows-type.spec.ts'],
    }),
    server({
      name: 'AI marks',
      command: 'PORT=3474 npx tsx tests-e2e/support/ai-marks-server.ts',
      ports: [3474],
      specs: ['ai-marks.spec.ts', 'simulation-provenance-pictures.spec.ts'],
    }),
    // The scripted runner with a compile that calls no model, for the
    // spec that saves, prepares and runs a scenario from Studio's creator.
    server({
      name: 'Studio runner',
      command: 'PORT=3495 STUDIO_COMPILE_STUB=1 STUB_STEP_MS=300 npx tsx tests-e2e/support/stub-runner-server.ts',
      ports: [3495],
      specs: ['studio-author.spec.ts'],
    }),
    // The pair run screen's servers, hosted and self-hosted, and the same
    // two on the pull request's base build when the job has built it.
    ...[
      { port: 3476, hosted: true, base: false },
      { port: 3477, hosted: false, base: false },
      { port: 3478, hosted: true, base: true },
      { port: 3479, hosted: false, base: true },
    ].map(({ port, hosted, base }) => server({
      name: `pair run screen ${port}`,
      command: `PORT=${port} WATCH_PAIR=1 WATCH_HOSTED=${hosted ? '1' : '0'} npx tsx tests-e2e/support/pair-run-server.ts`,
      env: { WATCH_BASE_DIST: base ? env.WATCH_BASE_DIST ?? '' : '' },
      ports: [port],
      specs: ['run-screen.spec.ts'],
      on: !base || !!env.WATCH_BASE_DIST,
    })),
    // The hosted demo's server with one run a day for each internet
    // address, a stub pair runner, a stub compile and two example runs
    // (Lunar Outpost and Mars Genesis), for the spec of a first run from
    // the landing page's run keys.
    server({
      name: 'first run',
      command: 'PORT=3500 npx tsx tests-e2e/support/first-run-server.ts',
      ports: [3500],
      specs: ['first-run-one-press.spec.ts'],
    }),
    // The same server past its ceiling on the day's free runs: one across
    // every address, which the spec spends first
    // (FREE_RUN_CEILING_FIXTURE=1).
    server({
      name: 'free run ceiling',
      command: 'PORT=3508 RATE_LIMIT_GLOBAL=1 npx tsx tests-e2e/support/first-run-server.ts',
      ports: [3508],
      specs: ['first-run-one-press.spec.ts'],
      on: !!env.FREE_RUN_CEILING_FIXTURE,
    }),
    // The same server whose runs end after turn 1, for the spec of the
    // copies a browser keeps of example runs (REPLAY_COPY_FIXTURE=1).
    server({
      name: 'replay copy',
      command: 'PORT=3506 FIRST_RUN_FINISHES=1 npx tsx tests-e2e/support/first-run-server.ts',
      ports: [3506],
      specs: ['example-replay-copy.spec.ts'],
      on: !!env.REPLAY_COPY_FIXTURE,
    }),
    // The hosted demo's server with its visitor analytics on and made-up
    // ids, for the consent bar spec; the count events it and the hosted
    // servers forward go to a sink on port 3465.
    server({
      name: 'consent',
      command: 'PORT=3464 CONSENT_SINK_PORT=3465 npx tsx tests-e2e/support/consent-server.ts',
      ports: [3464, 3465],
      specs: [
        ...FRAME_SERVERS_SPECS,
        'builder-compile.spec.ts', 'builder-tabs.spec.ts', 'consent-bar.spec.ts', 'digital-twin-events.spec.ts',
        'digital-twin-page.spec.ts', 'landing-below-first-screen.spec.ts', 'landing-first-screen.spec.ts',
        'landing-leader-card.spec.ts', 'run-figures.spec.ts', 'run-leaders.spec.ts', 'settings-choices-hold.spec.ts', 'sim-first-screen.spec.ts',
        'site-header-pictures.spec.ts', 'tab-keeps-its-run.spec.ts', 'twin-baseline.spec.ts', 'visitor-keys-and-age.spec.ts',
      ],
    }),
    // The same server for the spec of how each page opens: its dashboard page
    // carries the server's answers, as the hosted demo's does.
    server({
      name: 'page opening',
      command: 'PORT=3510 CONSENT_SINK_PORT=3511 npx tsx tests-e2e/support/consent-server.ts',
      ports: [3510, 3511],
      specs: ['page-opening.spec.ts'],
      env: { PARACOSM_PAGE_ANSWERS: 'on' },
    }),
  ];
}
