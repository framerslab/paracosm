/**
 * What each tab shows before the dashboard's script runs, as HTML.
 *
 * The dashboard's build renders these to strings (vite.config.ts) and writes
 * them beside its index.html; the server puts the one an address opens on
 * into the page it sends (src/server/dashboard-page.ts, whose names these
 * are). They are the same placeholders the tabs show while they load inside
 * the dashboard, and the empty pages of the tabs that show a run, so the
 * dashboard's first drawing lands on them box for box.
 *
 * Nothing here may read the browser: it runs in Node, at build time.
 *
 * @module paracosm/dashboard/shell/frames
 */
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ChatPlaceholder } from '../components/chat/ChatPlaceholder';
import { EmptyTabPage } from '../components/layout/EmptyTabPage';
import { RunStatusBarPlaceholder } from '../components/layout/RunStatusBarPlaceholder';
import { SavedRunLinePlaceholder } from '../components/layout/SavedRunLinePlaceholder';
import { LibraryPlaceholder } from '../components/library/LibraryPlaceholder';
import { RunPlaceholder } from '../components/quickstart/first-screen/RunPlaceholder';
import { ReportsPlaceholder } from '../components/reports/ReportsPlaceholder';
import { SettingsPlaceholder } from '../components/settings/SettingsPlaceholder';
import { WordShape } from '../components/shared/WordShape';
import { LaunchingRun } from '../components/sim/LaunchingRun';
import { OnePressWait } from '../components/sim/OnePressWait';
import { WatchPlaceholder } from '../components/sim/WatchPlaceholder';
import { StudioPlaceholder } from '../components/studio/StudioPlaceholder';
import { VizEmpty, VizPlaceholder } from '../components/viz/VizPlaceholder';

/** The place of a scenario's name, which comes with the script. */
const SCENARIO = <WordShape words="Mars Genesis" />;

/**
 * Every frame by its name: a tab's, or after a colon the page of that tab an
 * address or having no run leads to. The lines over and under a saved run are
 * frames of their own, which the server puts around the tab's.
 */
const FRAMES: Record<string, ReactElement> = {
  quickstart: <RunPlaceholder />,
  'quickstart:twin': <RunPlaceholder section="twin" />,
  'quickstart:twin:product-first-week': <RunPlaceholder section="twin" example="product-first-week" />,
  'quickstart:twin:t2d-glp1-protocol': <RunPlaceholder section="twin" example="t2d-glp1-protocol" />,
  sim: <WatchPlaceholder />,
  'sim:second': <WatchPlaceholder place={1} />,
  'sim:result': <WatchPlaceholder opens="result" />,
  'sim:other': <WatchPlaceholder opens="other" />,
  'sim:empty': <EmptyTabPage kind="watch" />,
  'sim:empty:last': <EmptyTabPage kind="watch" lastRunHref="/sim" />,
  'sim:starting': <OnePressWait stage="starting" scenario={SCENARIO} />,
  'sim:building': <OnePressWait stage="compiling" />,
  reports: <ReportsPlaceholder />,
  'reports:empty': <EmptyTabPage kind="reports" />,
  'reports:empty:last': <EmptyTabPage kind="reports" lastRunHref="/sim" />,
  viz: <VizPlaceholder />,
  'viz:empty': <VizEmpty />,
  library: <LibraryPlaceholder />,
  'library:run': <LibraryPlaceholder opens="run" />,
  'library:table': <LibraryPlaceholder opens="table" />,
  chat: <ChatPlaceholder />,
  'chat:person': <ChatPlaceholder view="conversation" />,
  settings: <SettingsPlaceholder />,
  'settings:log': <SettingsPlaceholder view="log" />,
  studio: <StudioPlaceholder />,
  'studio:scenario': <StudioPlaceholder opens="scenario" />,
  'studio:branches': <StudioPlaceholder opens="branches" />,
  'saved-line': <SavedRunLinePlaceholder />,
  'saved-line:instead': <SavedRunLinePlaceholder instead />,
  'run-status': <RunStatusBarPlaceholder />,
  // A launch that has just opened this page, which only the browser knows of: one of the two shows (index.html, theme/tokens.css).
  // The run's status line stands under it from the start, as it does once the dashboard draws.
  launch: (
    <>
      <div data-launch="run"><LaunchingRun /><RunStatusBarPlaceholder /></div>
      <div data-launch="press"><OnePressWait stage="starting" scenario={SCENARIO} /><RunStatusBarPlaceholder /></div>
    </>
  ),
};

/** The frames as HTML, by name. */
export function renderFrames(): Record<string, string> {
  return Object.fromEntries(Object.entries(FRAMES).map(([name, frame]) => [name, renderToStaticMarkup(frame)]));
}
