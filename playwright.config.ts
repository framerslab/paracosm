import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

type FixtureServers = Extract<NonNullable<PlaywrightTestConfig['webServer']>, unknown[]>;

/**
 * The fixture servers a step starts: every one of them, or with
 * E2E_ONLY_PORTS (ports with commas between) those alone, for a job that runs
 * one spec against its own server and has built the dashboard already.
 */
function onlyServers(servers: FixtureServers): FixtureServers {
  const ports = process.env.E2E_ONLY_PORTS?.split(',').map(port => port.trim()).filter(Boolean);
  return ports?.length ? servers.filter(({ url }) => url !== undefined && ports.includes(new URL(url).port)) : servers;
}

/**
 * Playwright config for the Paracosm dashboard E2E suite.
 *
 * Tests run against the production-style server at http://localhost:3456
 * (the same one shipped to paracosm.agentos.sh). The webServer block
 * builds the dashboard once and boots `npm run dashboard` so we exercise
 * the served bundle, not the dev-mode HMR variant.
 *
 * Override the target with `PARACOSM_E2E_BASE_URL` to point at a remote
 * deploy (e.g. PARACOSM_E2E_BASE_URL=https://paracosm.agentos.sh npm run test:e2e).
 */
export default defineConfig({
  testDir: './tests-e2e/specs',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: process.env.PARACOSM_E2E_BASE_URL ?? 'http://127.0.0.1:3456',
    // CI uploads no trace, and recording one slows the retry of a large run's test past its limit.
    trace: process.env.CI ? 'off' : 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium-desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    // The Digital Twin and run status specs each hold one server whose runs
    // they read, so one project runs them: two at once would replace each
    // other's runs. So does the run-per-visitor spec, whose server caps how
    // many runs it holds.
    // So does the dashboard display spec, whose Library server counts the
    // replays its tests run. The toolbox log and share link spec, the forged
    // tool view spec, the Viz living grid spec, the mobile responsive spec, the Run tab's first screen
    // spec, the phone rows and grid window spec, the phone rows more spec, the
    // run view toast and Event Log chip spec and the Viz rows and type spec set
    // each width they check themselves, so one project runs them. So do
    // the saved run replay spec and the Watch and Reports first paint spec,
    // which read the one shared-run server, and the Watch replay playback
    // spec, which sets each width it plays the run at, and the loading
    // placeholders spec, which sets the width it records, and the Chat first
    // visit spec, which sets each width and look it walks. So does
    // the landing page's first screen spec, which sets each width it checks,
    // and so do its spec of the page below the first screen and its whole-page
    // pictures, the site polish spec, which sets each width it checks, and the
    // About, FAQ and Contact pages spec, and the site heads spec. So does the
    // first run spec, which sets each width it presses a run key at, the
    // example replay copy spec, which sets each width and look it walks, and
    // the run playback motion spec and the Watch trace and cards spec, which
    // set each width and look they play, and the two leader card specs, the
    // landing page's and Watch's, which set each width and look they open.
    { name: 'chromium-tablet',  testIgnore: /run-screen|chat-first-visit|chat-person-turns|chat-answer-events|chat-conversation|chat-questions|chat-free-messages|chat-address|chat-keep|chat-links|chat-events|chat-ask-same|chat-large-run|chat-look|ai-marks|digital-twin-events|run-status-events|run-per-visitor|dashboard-display|toolbox-log-and-share-link|forged-tool-view|viz-living-grid|sim-first-screen|first-screen-events|full-prompt|settings-key-field|sim-frame|mobile-responsive|phone-rows-and-grid-window|phone-rows-more|saved-run-replay|watch-reports-first-paint|loading-placeholders|library-runs-table|watch-replay-playback|run-view-toast-and-log-chip|viz-rows-type|landing-first-screen|landing-below-first-screen|landing-full-page|site-header|site-header-pictures|site-polish|builder-tabs|builder-compile|site-pages|site-heads|digital-twin-page|first-run-one-press|example-replay-copy|run-playback-motion|watch-trace-and-cards|landing-leader-card|watch-leader-card/, use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    // Pixel 5 ships with the Chromium engine in Playwright's device
    // catalogue. iPhone 13 would force the webkit channel, which we
    // don't bundle (only chromium is installed via test:e2e:install).
    { name: 'chromium-mobile',  testIgnore: /run-screen|chat-first-visit|chat-person-turns|chat-answer-events|chat-conversation|chat-questions|chat-free-messages|chat-address|chat-keep|chat-links|chat-events|chat-ask-same|chat-large-run|chat-look|ai-marks|digital-twin-events|run-status-events|run-per-visitor|dashboard-display|toolbox-log-and-share-link|forged-tool-view|viz-living-grid|sim-first-screen|first-screen-events|full-prompt|settings-key-field|sim-frame|mobile-responsive|phone-rows-and-grid-window|phone-rows-more|saved-run-replay|watch-reports-first-paint|loading-placeholders|library-runs-table|watch-replay-playback|run-view-toast-and-log-chip|viz-rows-type|landing-first-screen|landing-below-first-screen|landing-full-page|site-header|site-header-pictures|site-polish|builder-tabs|builder-compile|site-pages|site-heads|digital-twin-page|first-run-one-press|example-replay-copy|run-playback-motion|watch-trace-and-cards|landing-leader-card|watch-leader-card/, use: { ...devices['Pixel 5'] } },
  ],
  webServer: process.env.PARACOSM_E2E_BASE_URL
    ? undefined
    : onlyServers([
        {
          command: 'npm run dashboard:build && PORT=3456 npx tsx src/cli/serve.ts',
          url: 'http://127.0.0.1:3456',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with a stub Digital Twin engine, for the spec that
        // runs one: a run replaces its server's event buffer, so it gets a
        // server of its own.
        {
          command: 'PORT=3457 npx tsx tests-e2e/support/digital-twin-server.ts',
          url: 'http://127.0.0.1:3457',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The stub Digital Twin engine once more, as the hosted demo runs it:
        // a twin with no key is on the host's keys and is the day's one run
        // of its address, for the Run tab's two-tab spec.
        {
          command: 'PORT=3482 TWIN_HOSTED=1 npx tsx tests-e2e/support/digital-twin-server.ts',
          url: 'http://127.0.0.1:3482/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same hosted server once for each build the builder spec
        // pictures, when the job has built them: the pull request's base on
        // 3483 and its head on 3484 (tests-e2e/support/builder-pictures.ts).
        ...[
          { port: 3483, dist: process.env.BUILDER_BASE_DIST },
          { port: 3484, dist: process.env.BUILDER_HEAD_DIST },
        ].filter(({ dist }) => !!dist).map(({ port, dist }) => ({
          command: `PORT=${port} TWIN_HOSTED=1 npx tsx tests-e2e/support/digital-twin-server.ts`,
          env: { BUILDER_DIST: dist! },
          url: `http://127.0.0.1:${port}/health`,
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        })),
        // The same server with a stub pair runner, for the spec that starts a
        // pair run from the page.
        {
          command: 'PORT=3458 npx tsx tests-e2e/support/pair-run-server.ts',
          url: 'http://127.0.0.1:3458',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server as a first-time visitor meets Chat: no run live,
        // the example run's record from the dashboard's build, the hour's
        // chat messages counted, one saved run, and an agent that calls no
        // model, for the spec that walks Chat's first visit.
        {
          command: 'PORT=3490 npx tsx tests-e2e/support/chat-example-server.ts',
          url: 'http://127.0.0.1:3490/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with admin writes on and a temporary scenarios
        // folder, for the spec that enters the admin token in Settings and
        // saves a scenario to disk.
        {
          command: 'PORT=3461 npx tsx tests-e2e/support/admin-write-server.ts',
          url: 'http://127.0.0.1:3461/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with a scripted runner, for the spec that starts
        // real runs from several browsers at once through the real /setup.
        {
          command: 'PORT=3459 PARACOSM_MAX_RUNS=2 npx tsx tests-e2e/support/stub-runner-server.ts',
          url: 'http://127.0.0.1:3459/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The scripted-runner server once more, for the visitor key spec's
        // tests that start runs from a network address and from localhost.
        // It is theirs alone, so they take no place on the capped server
        // above. Each of the three projects runs the two tests that start a
        // run, one run in flight each: six at once at most.
        {
          command: 'PORT=3475 PARACOSM_MAX_RUNS=6 npx tsx tests-e2e/support/stub-runner-server.ts',
          url: 'http://127.0.0.1:3475/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with three stored Mars Genesis runs in its Library,
        // for the spec that replays them and reads the replay counters.
        {
          command: 'PORT=3460 npx tsx tests-e2e/support/library-replay-server.ts',
          url: 'http://127.0.0.1:3460/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with one finished pair run stored as a session and
        // listed in its Library, for the spec that presses a forged tool's log
        // key and the run's share controls, and the spec that picks the run
        // from the Run menu's saved runs.
        {
          command: 'PORT=3462 npx tsx tests-e2e/support/shared-run-server.ts',
          url: 'http://127.0.0.1:3462/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with a Library to read, for the runs table spec:
        // sixteen runs of a visitor (3492), a first visit with one pinned
        // example run (3493), a first visit with no example (3494), and
        // 1,248 runs (3498; 3495 is Studio's scripted runner), and a first
        // visit with two examples (3499). The delete spec's two servers (3496,
        // 3497) each hold the sixteen runs in a folder of their own it can look in.
        ...([['3492', 'runs'], ['3493', 'examples'], ['3494', 'empty'], ['3498', 'many'], ['3496', 'delete'], ['3497', 'delete'], ['3499', 'two-examples']] as const).map(([port, fixture]) => ({
          command: `PORT=${port} LIBRARY_FIXTURE=${fixture} npx tsx tests-e2e/support/library-runs-server.ts`,
          url: `http://127.0.0.1:${port}/health`,
          timeout: 180_000,
          // A delete server's runs go as the spec deletes them: each run of the spec starts it afresh.
          reuseExistingServer: fixture === 'delete' ? false : !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        })),
        // The same server with generated runs of 24 and 300 actors stored as
        // sessions, for the spec that opens forged tools at those sizes.
        {
          command: 'PORT=3467 npx tsx tests-e2e/support/cohort-run-server.ts',
          url: 'http://127.0.0.1:3467/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with one finished Mars Genesis pair run stored as a
        // session, built from the engine's kernel and the hosted demo's
        // recorded words, for the spec that opens it in the Viz tab.
        {
          command: 'PORT=3466 npx tsx tests-e2e/support/viz-replay-server.ts',
          url: 'http://127.0.0.1:3466/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The hosted demo's server, with one run a day for each internet
        // address and a stub pair runner, for the Run tab's first screen spec;
        // a second port, 3472, answers what each run's snapshots held.
        {
          command: 'PORT=3470 npx tsx tests-e2e/support/first-screen-server.ts',
          url: 'http://127.0.0.1:3470/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        ...(process.env.BUILDER_COMPILE_FIXTURE ? [{
          command: 'PORT=3485 FIRST_SCREEN_ROSTER_PORT=3486 FIRST_SCREEN_COMPILE_FIXTURE=1 npx tsx tests-e2e/support/first-screen-server.ts',
          url: 'http://127.0.0.1:3485/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        }, {
          command: 'PORT=3487 BUILDER_COHORT_FIXTURE=1 npx tsx tests-e2e/support/cohort-run-server.ts',
          url: 'http://127.0.0.1:3487/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        }] : []),
        ...[
          { port: 3488, dist: process.env.BUILDER_COMPILE_BASE_DIST },
          { port: 3489, dist: process.env.BUILDER_COMPILE_HEAD_DIST },
        ].filter(({ dist }) => !!dist).map(({ port, dist }) => ({
          command: `PORT=${port} BUILDER_COHORT_FIXTURE=1 npx tsx tests-e2e/support/cohort-run-server.ts`,
          env: { BUILDER_COMPILE_DIST: dist! },
          url: `http://127.0.0.1:${port}/health`,
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        })),
        // The same server with stored Mars Genesis runs of 3, 24 and 300
        // leaders, one turn each from the engine's kernel, for the first
        // screen spec's cases that open a larger run on the Sim tab.
        {
          command: 'PORT=3471 npx tsx tests-e2e/support/cohort-replay-server.ts',
          url: 'http://127.0.0.1:3471/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server with one finished Mars Genesis pair run of six turns
        // stored as a session, for the spec that reads the run view's toasts
        // and the Event Log as it opens after a forged tool's Show in Event
        // Log and after a reload.
        {
          command: 'PORT=3468 npx tsx tests-e2e/support/six-turn-run-server.ts',
          url: 'http://127.0.0.1:3468/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // One finished Mars Genesis pair run of six turns stored as an example
        // run, whose people change departments, die and are born between turns,
        // for the spec that plays a saved run on Watch as motion. Only that
        // spec's step starts it (PLAYBACK_RUN_FIXTURE=1): every server listed
        // here starts, one after another, before each spec's step runs.
        ...(process.env.PLAYBACK_RUN_FIXTURE ? [{
          command: 'PORT=3501 npx tsx tests-e2e/support/playback-run-server.ts',
          url: 'http://127.0.0.1:3501/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        }] : []),
        // The hosted demo's example run, the same run with a rejected tool, and
        // runs of 24 and 300 leaders made from it, for the spec of Watch's
        // fields, trace and cards. Only that spec's step starts it
        // (RUN_VIEW_FIXTURE=1).
        ...(process.env.RUN_VIEW_FIXTURE ? [{
          command: 'PORT=3507 npx tsx tests-e2e/support/run-view-server.ts',
          url: 'http://127.0.0.1:3507/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        }] : []),
        // The Viz tab's two stored runs with each turn's event_start frame, as
        // a live run sends it, so the Viz tab draws the event row the live
        // replays draw above the living grid, for the spec that lays out the
        // Viz tab on a phone and a short screen.
        {
          command: 'PORT=3473 VIZ_REPLAY_EVENT_STARTS=1 VIZ_REPLAY_HOSTED_CHROME=1 npx tsx tests-e2e/support/viz-replay-server.ts',
          url: 'http://127.0.0.1:3473/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        {
          command: 'PORT=3474 npx tsx tests-e2e/support/ai-marks-server.ts',
          url: 'http://127.0.0.1:3474/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The scripted runner with a compile that calls no model, for the
        // spec that saves, prepares and runs a scenario from Studio's creator.
        {
          command: 'PORT=3495 STUDIO_COMPILE_STUB=1 STUB_STEP_MS=300 npx tsx tests-e2e/support/stub-runner-server.ts',
          url: 'http://127.0.0.1:3495/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        ...[
          { port: 3476, hosted: true, base: false },
          { port: 3477, hosted: false, base: false },
          ...(process.env.WATCH_BASE_DIST ? [
            { port: 3478, hosted: true, base: true },
            { port: 3479, hosted: false, base: true },
          ] : []),
        ].map(({ port, hosted, base }) => ({
          command: `PORT=${port} WATCH_PAIR=1 WATCH_HOSTED=${hosted ? '1' : '0'} npx tsx tests-e2e/support/pair-run-server.ts`,
          env: { WATCH_BASE_DIST: base ? process.env.WATCH_BASE_DIST! : '' },
          url: `http://127.0.0.1:${port}/health`,
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        })),
        // The hosted demo's server with one run a day for each internet
        // address, a stub pair runner, a stub compile and two example runs
        // (Lunar Outpost and Mars Genesis), for the spec of a first run from
        // the landing page's run keys.
        {
          command: 'PORT=3500 npx tsx tests-e2e/support/first-run-server.ts',
          url: 'http://127.0.0.1:3500/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
        // The same server past its ceiling on the day's free runs: one across
        // every address, which the spec spends first. Only that spec's CI
        // step sets FREE_RUN_CEILING_FIXTURE.
        ...(process.env.FREE_RUN_CEILING_FIXTURE ? [{
          command: 'PORT=3508 RATE_LIMIT_GLOBAL=1 npx tsx tests-e2e/support/first-run-server.ts',
          url: 'http://127.0.0.1:3508/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        }] : []),
        // The same server whose runs end after turn 1, for the spec of the
        // copies a browser keeps of example runs; only that spec's CI step
        // sets REPLAY_COPY_FIXTURE, so no other step waits for it to start.
        ...(process.env.REPLAY_COPY_FIXTURE ? [{
          command: 'PORT=3506 FIRST_RUN_FINISHES=1 npx tsx tests-e2e/support/first-run-server.ts',
          url: 'http://127.0.0.1:3506/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe' as const,
          stderr: 'pipe' as const,
        }] : []),
        // The hosted demo's server with its visitor analytics on and made-up
        // ids, for the consent bar spec; the count events it forwards go to a
        // sink on port 3465.
        {
          command: 'PORT=3464 CONSENT_SINK_PORT=3465 npx tsx tests-e2e/support/consent-server.ts',
          url: 'http://127.0.0.1:3464/health',
          timeout: 180_000,
          reuseExistingServer: !process.env.CI,
          stdout: 'pipe',
          stderr: 'pipe',
        },
      ]),
});
