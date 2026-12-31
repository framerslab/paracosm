import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';
import { namedSpecs, serversFor, specFiles, suiteServers } from './tests-e2e/web-servers.js';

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
 * (the same one shipped to paracosm.agentos.sh) and the fixture servers in
 * tests-e2e/support. The dashboard's web server builds the dashboard once
 * and boots `npm run dashboard` so we exercise the served bundle, not the
 * dev-mode HMR variant.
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
    // The dashboard's page carries the answers it reads first (src/server/dashboard-page.ts).
    // Most specs lay their own answers over the routes, so they open the page without them;
    // page-opening.spec.ts and the specs of a page's first frame open it as a visitor does.
    extraHTTPHeaders: { 'x-paracosm-page-answers': 'none' },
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
    // many runs it holds, and the spec of a browser's two first tabs, which
    // is about the browser's cookies and streams, not a width.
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
    // visit spec, which sets each width and look it walks, and the spec that
    // talks with a run's people beside it. So does
    // the landing page's first screen spec, which sets each width it checks,
    // and so do its spec of the page below the first screen and its whole-page
    // pictures, the site polish spec, which sets each width it checks, and the
    // About, FAQ and Contact pages spec, and the site heads spec. So does the
    // Settings choices spec, the specs of the run's figures and leaders on Run, the
    // Settings screen spec and the spec of its
    // Stored data, which set each width they measure, the spec of a provider on a server of one's own, the
    // first run spec, which sets each width it presses a run key at, the
    // example replay copy spec, which sets each width and look it walks, the
    // Event Log spec, which sets each width it measures, and
    // the run playback motion spec and the Watch trace and cards spec, which
    // set each width and look they play, and the two leader card specs, the
    // landing page's and Watch's, which set each width and look they open.
    { name: 'chromium-tablet',  testIgnore: /page-opening|run-screen|chat-first-visit|chat-person-turns|chat-answer-events|chat-conversation|chat-questions|chat-free-messages|chat-address|chat-keep|chat-links|chat-beside|chat-events|chat-ask-same|chat-large-run|chat-look|ai-marks|digital-twin-events|run-status-events|run-per-visitor|tab-keeps-its-run|dashboard-display|toolbox-log-and-share-link|forged-tool-view|forged-tool-parts|viz-living-grid|sim-first-screen|first-screen-events|full-prompt|settings-choices-hold|run-figures|run-leaders|settings-key-field|event-log|settings-provider|settings-screen|settings-stored-data|sim-frame|mobile-responsive|phone-rows-and-grid-window|phone-rows-more|saved-run-replay|watch-reports-first-paint|loading-placeholders|library-runs-table|watch-replay-playback|run-view-toast-and-log-chip|viz-rows-type|landing-first-screen|landing-below-first-screen|landing-full-page|site-header|site-header-pictures|site-polish|builder-tabs|builder-compile|site-pages|site-heads|digital-twin-page|first-run-one-press|example-replay-copy|run-playback-motion|watch-trace-and-cards|landing-leader-card|watch-leader-card|run-result/, use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 } } },
    // Pixel 5 ships with the Chromium engine in Playwright's device
    // catalogue. iPhone 13 would force the webkit channel, which we
    // don't bundle (only chromium is installed via test:e2e:install).
    { name: 'chromium-mobile',  testIgnore: /page-opening|run-screen|chat-first-visit|chat-person-turns|chat-answer-events|chat-conversation|chat-questions|chat-free-messages|chat-address|chat-keep|chat-links|chat-beside|chat-events|chat-ask-same|chat-large-run|chat-look|ai-marks|digital-twin-events|run-status-events|run-per-visitor|tab-keeps-its-run|dashboard-display|toolbox-log-and-share-link|forged-tool-view|forged-tool-parts|viz-living-grid|sim-first-screen|first-screen-events|full-prompt|settings-choices-hold|run-figures|run-leaders|settings-key-field|event-log|settings-provider|settings-screen|settings-stored-data|sim-frame|mobile-responsive|phone-rows-and-grid-window|phone-rows-more|saved-run-replay|watch-reports-first-paint|loading-placeholders|library-runs-table|watch-replay-playback|run-view-toast-and-log-chip|viz-rows-type|landing-first-screen|landing-below-first-screen|landing-full-page|site-header|site-header-pictures|site-polish|builder-tabs|builder-compile|site-pages|site-heads|digital-twin-page|first-run-one-press|example-replay-copy|run-playback-motion|watch-trace-and-cards|landing-leader-card|watch-leader-card|run-result/, use: { ...devices['Pixel 5'] } },
  ],
  // The web servers, from tests-e2e/web-servers.ts: each one lists the
  // specs it serves. A command that names specs (`npx playwright test
  // tests-e2e/specs/chat-keep.spec.ts`, as each CI step does) starts the
  // dashboard on 3456 and the servers those specs list; a run that names
  // none (`npm run test:e2e`) starts every server. A server behind a flag
  // or a build (RUN_VIEW_FIXTURE, WATCH_BASE_DIST and the rest) starts only
  // when the step gives it. E2E_ONLY_PORTS then narrows the list further.
  webServer: process.env.PARACOSM_E2E_BASE_URL
    ? undefined
    : onlyServers(serversFor(suiteServers(), namedSpecs(process.argv, specFiles())).map(({ webServer }) => webServer)),
});
