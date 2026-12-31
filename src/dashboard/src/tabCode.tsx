/**
 * The dashboard's tabs whose code is a file of its own, and when each file is
 * asked for.
 *
 * The page's own script waits for the opening tab's file before it draws
 * (main.tsx), so the first drawing holds the tab. The others are asked for
 * once the page is up and idle, and at once for a tab whose key the pointer
 * rests on, or the keyboard or a press comes to, with the first reads that tab
 * makes, so a press finds the tab ready and shows it whole.
 *
 * @module paracosm/dashboard/tabCode
 */
import type { SettingsPanelProps } from './components/settings/SettingsPanel';
import type { StudioTabProps } from './components/studio/StudioTab';
import { EmptyTab } from './components/layout/EmptyTab';
import { lazyTab } from './components/layout/lazyTab';
import { readChatEarly } from './components/chat/readChatEarly';
import { LibraryPlaceholder } from './components/library/LibraryPlaceholder';
import { readLibraryEarly } from './components/library/readLibraryEarly';
import { ReportsPlaceholder } from './components/reports/ReportsPlaceholder';
import { SettingsPlaceholder } from './components/settings/SettingsPlaceholder';
import { StudioPlaceholder } from './components/studio/StudioPlaceholder';
import { studioOpens } from './components/studio/studioOpens';
import { VizEmpty, VizPlaceholder } from './components/viz/VizPlaceholder';
import { readEarly } from './earlyAnswers';
import type { GameState } from './hooks/useGameState';
import type { DashboardTab } from './tab-routing';

/** Whether a run's own frames have reached the page. */
const runIn = (state: GameState): boolean => Object.values(state.actors).some(actor => actor.events.length > 0);

type ReportViewProps = Parameters<typeof import('./components/reports/ReportView').ReportView>[0];
export const ReportView = lazyTab<ReportViewProps, 'ReportView'>(
  () => import('./components/reports/ReportView'), 'ReportView',
  ({ state, feedRead }) => (feedRead && !runIn(state) ? <EmptyTab kind="reports" /> : <ReportsPlaceholder />),
);
export const StudioTab = lazyTab<StudioTabProps, 'StudioTab'>(
  () => import('./components/studio/StudioTab'), 'StudioTab',
  () => <StudioPlaceholder opens={studioOpens(window.location.href)} />,
);
type SwarmVizProps = Parameters<typeof import('./components/viz/SwarmViz').SwarmViz>[0];
export const SwarmViz = lazyTab<SwarmVizProps, 'SwarmViz'>(
  () => import('./components/viz/SwarmViz'), 'SwarmViz',
  ({ state, isReplay, feed }) => (runIn(state) || isReplay || feed?.read === false ? <VizPlaceholder /> : <VizEmpty />),
);
type LibraryTabProps = NonNullable<Parameters<typeof import('./components/library/LibraryTab').LibraryTab>[0]>;
export const LibraryTab = lazyTab<LibraryTabProps, 'LibraryTab'>(
  () => import('./components/library/LibraryTab'), 'LibraryTab',
  () => <LibraryPlaceholder />,
);
export const SettingsPanel = lazyTab<SettingsPanelProps, 'SettingsPanel'>(
  () => import('./components/settings/SettingsPanel'), 'SettingsPanel',
  ({ initialSubTab }) => <SettingsPlaceholder view={initialSubTab} />,
);

/** Each tab's file; a tab not named here is in the page's own script. */
const CODE: Partial<Record<DashboardTab, { load(): Promise<void> }>> = {
  studio: StudioTab,
  library: LibraryTab,
  settings: SettingsPanel,
  reports: ReportView,
  viz: SwarmViz,
};

/** The first reads of the tabs that make some as they open. */
const FIRST_READS: Partial<Record<DashboardTab, (page: { ownRun: boolean }) => void>> = {
  library: readLibraryEarly,
  chat: readChatEarly,
  studio: () => readEarly('/scenarios/mine'),
};

/** The longest the page's first drawing waits for the opening tab's file. A tab still without it then says so itself. */
const FIRST_DRAWING_WAIT_MS = 4_000;

/** Settles once `tab`'s file is in, has failed, or has taken longer than the first drawing waits. */
export function openingTabReady(tab: DashboardTab): Promise<void> {
  const code = CODE[tab];
  if (!code) return Promise.resolve();
  return Promise.race([code.load(), new Promise<void>((done) => { setTimeout(done, FIRST_DRAWING_WAIT_MS); })]);
}

/**
 * A key that opens `tab` has the pointer resting on it, the focus or a press:
 * its file and its first reads are asked for. `ownRun` says the page holds a run
 * of the visitor's, which Chat then talks with in place of the example.
 */
export function tabNear(tab: DashboardTab, page: { ownRun: boolean }): void {
  if (navigator.onLine === false) return;
  void CODE[tab]?.load();
  FIRST_READS[tab]?.(page);
}

/** Whether the browser asks sites to spare its connection. */
function sparesData(): boolean {
  return (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
}

/**
 * Asks for every tab's file once the page has nothing better to do, one after
 * the other, and returns what calls that off. A browser that spares its
 * connection fetches a tab's file as its key is come to, and not before.
 */
export function loadTabsWhenIdle(): () => void {
  if (sparesData()) return () => {};
  let off = false;
  const loadAll = async () => {
    for (const code of Object.values(CODE)) {
      if (off || navigator.onLine === false) return;
      await code.load();
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    const idle = window.requestIdleCallback(() => { void loadAll(); }, { timeout: 3_000 });
    return () => { off = true; window.cancelIdleCallback(idle); };
  }
  const timer = setTimeout(() => { void loadAll(); }, 1_500);
  return () => { off = true; clearTimeout(timer); };
}
