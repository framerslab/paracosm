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
import { TwinCardPlaceholder } from '../components/digital-twin/TwinCardPlaceholder';
import { EmptyTab } from '../components/layout/EmptyTab';
import { LibraryPlaceholder } from '../components/library/LibraryPlaceholder';
import { RunPlaceholder } from '../components/quickstart/first-screen/RunPlaceholder';
import { ReportsPlaceholder } from '../components/reports/ReportsPlaceholder';
import { SettingsPlaceholder } from '../components/settings/SettingsPlaceholder';
import { WatchPlaceholder } from '../components/sim/WatchPlaceholder';
import { StudioPlaceholder } from '../components/studio/StudioPlaceholder';
import { VizEmpty, VizPlaceholder } from '../components/viz/VizPlaceholder';

/** Every frame by its name: a tab's, or after a colon the page of that tab an address or having no run leads to. */
const FRAMES: Record<string, ReactElement> = {
  quickstart: <RunPlaceholder />,
  'quickstart:twin': <RunPlaceholder section="twin" />,
  sim: <WatchPlaceholder />,
  'sim:result': <WatchPlaceholder opens="result" />,
  'sim:empty': <EmptyTab kind="watch" />,
  reports: <ReportsPlaceholder />,
  'reports:empty': <EmptyTab kind="reports" />,
  viz: <VizPlaceholder />,
  'viz:empty': <VizEmpty />,
  library: <LibraryPlaceholder />,
  chat: <ChatPlaceholder />,
  settings: <SettingsPlaceholder />,
  'settings:log': <SettingsPlaceholder view="log" />,
  studio: <StudioPlaceholder />,
  'studio:scenario': <StudioPlaceholder opens="scenario" />,
  'studio:branches': <StudioPlaceholder opens="branches" />,
};

/** The frames as HTML, by name. */
export function renderFrames(): Record<string, string> {
  return Object.fromEntries(Object.entries(FRAMES).map(([name, frame]) => [name, renderToStaticMarkup(frame)]));
}
