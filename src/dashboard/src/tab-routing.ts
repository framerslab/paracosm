import { LOG_FILTER_PARAMS } from './components/log/EventLogPanel.helpers';

export const DASHBOARD_TABS = ['quickstart', 'sim', 'viz', 'settings', 'reports', 'chat', 'library', 'studio', 'about'] as const;

export type DashboardTab = (typeof DASHBOARD_TABS)[number];

/** Sub-tab identifier within a parent tab (Studio / Settings). Threaded
 *  through getDashboardTabFromHref so deep links like ?tab=branches and
 *  ?tab=log redirect to studio + log within the parent panel. */
export type DashboardSubTab = 'author' | 'branches' | 'config' | 'log';

/** Legacy top-level tabs that are now sub-tabs of another panel. Reading
 *  one of these from a URL redirects the active tab to the parent and
 *  hands the sub-tab id back to the consumer so the parent can mount
 *  on the correct sub-panel. */
const LEGACY_REDIRECTS: Record<string, { tab: DashboardTab; sub: DashboardSubTab }> = {
  branches: { tab: 'studio', sub: 'branches' },
  log: { tab: 'settings', sub: 'log' },
};

function isDashboardTab(value: string | null | undefined): value is DashboardTab {
  return !!value && DASHBOARD_TABS.includes(value as DashboardTab);
}

export function getDashboardTabFromHref(href: string): DashboardTab {
  const { tab } = getDashboardTabAndSubFromHref(href);
  return tab;
}

export function getDashboardTabAndSubFromHref(href: string): { tab: DashboardTab; sub?: DashboardSubTab } {
  const url = new URL(href);
  const tabParam = url.searchParams.get('tab');
  const subParam = url.searchParams.get('sub') as DashboardSubTab | null;

  if (requestsSettingsKeyFocus(href)) return { tab: 'settings', sub: 'config' };
  if (namesRunSettingsInSettings(url)) return { tab: 'quickstart' };

  if (tabParam && LEGACY_REDIRECTS[tabParam]) {
    return LEGACY_REDIRECTS[tabParam];
  }
  if (isDashboardTab(tabParam)) {
    return { tab: tabParam, sub: subParam ?? undefined };
  }

  const hash = url.hash.replace(/^#/, '');
  if (hash && LEGACY_REDIRECTS[hash]) {
    return LEGACY_REDIRECTS[hash];
  }
  if (isDashboardTab(hash)) {
    return { tab: hash, sub: subParam ?? undefined };
  }

  return { tab: 'quickstart' };
}

/** The views Studio's scenario creator names in the address (`view=`), which another tab's `view` (Library's gallery) is not. */
const STUDIO_CREATOR_VIEWS: ReadonlySet<string> = new Set(['form', 'both', 'json', 'preview']);
/** The address parameters that name who Chat shows: the run, the colony by its place, the person by their id. */
const CHAT_PLACE_PARAMS = ['run', 'colony', 'agent'] as const;

export function createDashboardTabHref(currentHref: string, tab: Exclude<DashboardTab, 'about'>): string {
  const url = new URL(currentHref);
  const from = getDashboardTabAndSubFromHref(currentHref).tab;
  url.searchParams.set('tab', tab);
  // Drop ?sub= when navigating between parent tabs — only Studio and
  // Settings consume it. Without this, leaving Studio with sub=branches
  // active leaves the param dangling on every subsequent tab change.
  url.searchParams.delete('sub');
  url.searchParams.delete('focus');
  // The Run tab's own section names no other tab's view.
  if (tab !== 'quickstart') url.searchParams.delete(RUN_SECTION_PARAM);
  // `scenario` names the scenario open in Studio's creator on the Studio
  // tab, and on every other tab what that tab reads it as (the scenario a
  // link opened Run with, the one Library lists runs of). It crosses
  // neither way between Studio and another tab, and passes between two
  // other tabs as it always has. Studio's own views leave with it.
  if ((from === 'studio') !== (tab === 'studio')) {
    url.searchParams.delete('scenario');
    if (STUDIO_CREATOR_VIEWS.has(url.searchParams.get('view') ?? '')) url.searchParams.delete('view');
  }
  // What Edit this scenario asks of Studio is Studio's alone.
  if (tab !== 'studio' && url.searchParams.has('edit')) for (const name of ['edit', 'from', 'played']) url.searchParams.delete(name);
  // Who Chat shows is Chat's alone.
  if (tab !== 'chat') for (const name of CHAT_PLACE_PARAMS) url.searchParams.delete(name);
  url.hash = '';
  return url.toString();
}

/** Who Chat shows, as the address names it. */
export interface ChatPlace {
  /** `example` for the example run, `live` for the visitor's own live run; null where the address names none. */
  run: string | null;
  /** The colony's place among the run's colonies, from 0 (`colony=1` is the first); null where the address names none. */
  colony: number | null;
  /**
   * Set where the address names a colony that is no colony (`colony=0`,
   * `colony=two`): such an address names a place no person stands in, and
   * is not read as one that names no colony.
   */
  badColony?: true;
  /** The person's id; null where nobody is chosen. */
  agent: string | null;
}

/**
 * Who the address asks Chat to show: `run`, `colony` (1 for the first
 * colony) and `agent` (the person's id). A value the address does not
 * carry, or carries empty, is null; a colony that is no whole number from
 * 1 is null.
 */
export function readChatPlace(href: string): ChatPlace {
  const params = new URL(href).searchParams;
  const colony = params.get('colony') ?? '';
  const named = /^[1-9]\d{0,3}$/.test(colony);
  return {
    run: params.get('run') || null,
    colony: named ? Number(colony) - 1 : null,
    ...(colony !== '' && !named ? { badColony: true as const } : {}),
    agent: params.get('agent') || null,
  };
}

/**
 * The address of Chat showing one place: `tab=chat` with `run`, `colony`
 * and `agent`. A null value takes its parameter out of the address, so
 * the address is never longer than the three values. The rest of the
 * address (a saved run's `replay`, the scenario) is kept.
 *
 * @param currentHref The address now.
 * @param place The run, the colony's place from 0 and the person's id.
 */
export function createChatPlaceHref(currentHref: string, place: ChatPlace): string {
  const url = new URL(createDashboardTabHref(currentHref, 'chat'));
  const values: Record<(typeof CHAT_PLACE_PARAMS)[number], string | null> = {
    run: place.run,
    colony: place.colony === null ? null : String(place.colony + 1),
    agent: place.agent,
  };
  for (const name of CHAT_PLACE_PARAMS) {
    // Set in one order, so the same place is always the same address.
    url.searchParams.delete(name);
    const value = values[name];
    if (value !== null && value !== '') url.searchParams.set(name, value);
  }
  return url.toString();
}

/** The two sections of the Run tab, chosen in its tab row: Simulation, the default, and Digital twin. */
export const RUN_SECTIONS = ['simulation', 'twin'] as const;

export type RunSection = (typeof RUN_SECTIONS)[number];

/** The address parameter that holds the Run tab's section: `make=twin` for Digital twin, none for Simulation. */
export const RUN_SECTION_PARAM = 'make';

/**
 * The Run tab's section an address opens: Digital twin for `make=twin` on
 * the Run tab, Simulation for every other address, an unknown `make` value
 * included.
 */
export function getRunSectionFromHref(href: string): RunSection {
  if (getDashboardTabFromHref(href) !== 'quickstart') return 'simulation';
  return new URL(href).searchParams.get(RUN_SECTION_PARAM) === 'twin' ? 'twin' : 'simulation';
}

/**
 * The address of one Run section: Digital twin names the Run tab and
 * `make=twin`, Simulation drops `make`. Every other part of the address
 * (a landing prompt, a replay, the scenario) stays as it is.
 */
export function createRunSectionHref(currentHref: string, section: RunSection): string {
  const url = new URL(currentHref);
  if (section === 'twin') {
    url.searchParams.set('tab', 'quickstart');
    url.searchParams.set(RUN_SECTION_PARAM, 'twin');
  } else {
    url.searchParams.delete(RUN_SECTION_PARAM);
  }
  return url.toString();
}

/**
 * The address without a `make` value that names no Run section, or a
 * `make` on another tab, keeping every other part; null when the address
 * needs no change.
 */
export function withoutUnknownRunSection(href: string): string | null {
  const url = new URL(href);
  const make = url.searchParams.get(RUN_SECTION_PARAM);
  if (make === null) return null;
  if (make === 'twin' && getDashboardTabFromHref(href) === 'quickstart') return null;
  url.searchParams.delete(RUN_SECTION_PARAM);
  return url.toString();
}

/** The value of `focus` that opens the run's figures on the Run tab: its turns, time a turn, start, people and seed. */
export const RUN_SETTINGS_FOCUS = 'run-settings';

/** The Run tab's Simulation with the figures of the next run open. */
export function createRunSettingsHref(currentHref: string): string {
  const url = new URL(createRunSectionHref(createDashboardTabHref(currentHref, 'quickstart'), 'simulation'));
  url.searchParams.set('focus', RUN_SETTINGS_FOCUS);
  return url.toString();
}

/** Whether an address opens the Run tab with the run's figures open. */
export function requestsRunSettingsFocus(href: string): boolean {
  return new URL(href).searchParams.get('focus') === RUN_SETTINGS_FOCUS && getDashboardTabFromHref(href) === 'quickstart';
}

/** Whether an address asks for the run's figures in Settings, where they stood before Run had them. */
function namesRunSettingsInSettings(url: URL): boolean {
  return url.searchParams.get('tab') === 'settings' && url.searchParams.get('focus') === RUN_SETTINGS_FOCUS;
}

/** An old address of the run's figures in Settings as the Run tab's own; null for any other address. */
export function movedRunSettingsHref(href: string): string | null {
  return namesRunSettingsInSettings(new URL(href)) ? createRunSettingsHref(href) : null;
}

/** The value of `focus` that opens the Run tab on the leaders of the next run. */
export const RUN_LEADERS_FOCUS = 'leaders';

/**
 * The window event that asks an open Run tab for the leaders of the next run,
 * in view with the focus on them: the verdict's Change one thing and run it
 * again sends it, since the Run tab stays on the page behind the others.
 */
export const RUN_LEADERS_REQUEST = 'paracosm:run-leaders';

/**
 * The address that opens Run on another scenario's leaders, for a run of as
 * many as the run watched (`size`, left out for a pair). The server makes the
 * scenario the visitor's pick, as its own link does, and answers with the Run
 * tab, the rest of the query kept. It starts no run.
 */
export function createScenarioLeadersHref(scenarioId: string, leaders = 2): string {
  return `/sim/scenario/${encodeURIComponent(scenarioId)}?focus=${RUN_LEADERS_FOCUS}${leaders > 2 ? `&size=${leaders}` : ''}`;
}

/** Whether an address opens the Run tab on the leaders of the next run. */
export function requestsRunLeadersFocus(href: string): boolean {
  return new URL(href).searchParams.get('focus') === RUN_LEADERS_FOCUS && getDashboardTabFromHref(href) === 'quickstart';
}

/** A provider key field in Settings that a link can focus. */
export type SettingsKeyField = 'openai' | 'anthropic';

/**
 * The Settings key field an address asks to focus: `focus=api-key` or the
 * `#key-openai` fragment for OpenAI's, `focus=api-key-anthropic` or the
 * `#key-anthropic` fragment for Anthropic's. Null when it asks for none.
 */
export function settingsKeyFocusField(href: string): SettingsKeyField | null {
  const url = new URL(href);
  const tab = url.searchParams.get('tab');
  if (tab === 'settings') {
    const focus = url.searchParams.get('focus');
    if (focus === 'api-key') return 'openai';
    if (focus === 'api-key-anthropic') return 'anthropic';
  }
  if (tab === 'settings' || tab === null) {
    if (url.hash === '#key-openai') return 'openai';
    if (url.hash === '#key-anthropic') return 'anthropic';
  }
  return null;
}

/** Whether an address asks Settings to focus one of its provider key fields. */
export function requestsSettingsKeyFocus(href: string): boolean {
  return settingsKeyFocusField(href) !== null;
}

/**
 * The window event that asks an open Settings tab for its key form with the
 * OpenAI key field focused: the header's status sends it, since an address
 * change alone moves nothing in a Settings tab that is already open.
 */
export const SETTINGS_KEY_REQUEST = 'paracosm:settings-key';

/**
 * The Settings tab with a key field focused: Anthropic's when `provider` is
 * `anthropic` (the provider that refused a visitor's key), else OpenAI's.
 */
export function createSettingsKeyHref(currentHref: string, provider?: string): string {
  const url = new URL(createDashboardTabHref(currentHref, 'settings'));
  // Preserve the recovery route's tab and field suffix when Watch adds a turn.
  if (url.searchParams.has('watchTurn')) {
    url.searchParams.delete('tab');
    url.searchParams.append('tab', 'settings');
  }
  url.searchParams.set('focus', provider === 'anthropic' ? 'api-key-anthropic' : 'api-key');
  return url.toString();
}

/**
 * The Settings tab's Event Log filtered to one forged tool: `sub=log`
 * opens the Event Log sub-tab and the `#log=<tool name>&logExact=1` hash
 * is the filter EventLogPanel reads when it mounts (parseFiltersFromUrl):
 * the tool's events by its whole name, so a tool whose name holds another
 * tool's name does not bring that tool's events with it. Given an actor's
 * name, the log shows that actor's events alone (`logLeader`), since two
 * actors of a run can forge tools of one name. An empty tool name writes no
 * hash, so the log shows every event of that actor.
 * Event Log filters an earlier visit left in the address are dropped,
 * so they cannot hide the tool's events; other parameters (the replay
 * session) stay.
 */
export function createToolLogHref(currentHref: string, toolName: string, actorName?: string): string {
  const url = new URL(createDashboardTabHref(currentHref, 'settings'));
  for (const key of LOG_FILTER_PARAMS) url.searchParams.delete(key);
  url.searchParams.set('sub', 'log');
  if (actorName) url.searchParams.set('logLeader', actorName);
  url.hash = toolName ? `log=${encodeURIComponent(toolName)}&logExact=1` : '';
  return url.toString();
}

/** Push the ?sub= URL param without reloading so refreshing the page
 *  (or copying the link) lands the user back on the same Studio /
 *  Settings sub-tab they had open. Pass null to drop the param when
 *  the parent tab's default sub-tab is selected so the URL doesn't
 *  carry redundant noise. */
export function setSubTabUrlParam(sub: string | null): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.hash === '#key-openai' || url.hash === '#key-anthropic') {
    // A key field address opens Settings even with no tab named: name it
    // before the fragment goes, so a reload stays in Settings.
    if (!url.searchParams.has('tab')) url.searchParams.set('tab', 'settings');
    url.hash = '';
  }
  if (sub) url.searchParams.set('sub', sub);
  else url.searchParams.delete('sub');
  url.searchParams.delete('focus');
  window.history.replaceState({}, '', url.toString());
}

export function resolveSetupRedirectHref(currentHref: string, redirect: string | null | undefined): string {
  if (!redirect) {
    return createDashboardTabHref(currentHref, 'sim');
  }

  const currentUrl = new URL(currentHref);
  const targetUrl = new URL(redirect, currentUrl.origin);

  if (targetUrl.pathname === '/sim' && !targetUrl.searchParams.has('tab')) {
    targetUrl.searchParams.set('tab', 'sim');
  }

  targetUrl.hash = '';
  return targetUrl.toString();
}

/** The colony a phone shows, from the address: `watchPlace=2` is the second (1); any other value is the first (0). */
export function watchPlaceFromHref(href: string): number {
  return new URL(href).searchParams.get('watchPlace') === '2' ? 1 : 0;
}

/** The address with the shown colony: `watchPlace` reads 2 for the second colony (place 1) and 1 otherwise. */
export function createWatchPlaceHref(href: string, place: number): string {
  const url = new URL(href);
  url.searchParams.set('watchPlace', place === 1 ? '2' : '1');
  return url.toString();
}

/** The card an address opens pinned on Watch (`watchPin`): a line of the trace or a person, by its id; null for none. */
export function watchPinFromHref(href: string): string | null {
  return new URL(href).searchParams.get('watchPin') || null;
}

/** The address with a pinned card, or without one for null. */
export function createWatchPinHref(href: string, pin: string | null): string {
  const url = new URL(href);
  if (pin === null) url.searchParams.delete('watchPin');
  else url.searchParams.set('watchPin', pin);
  return url.toString();
}

/** The address of the Reports tab opened at one turn: `tab=reports` with the `turn-N` hash its section carries. */
export function createReportTurnHref(href: string, turn: number): string {
  const url = new URL(createDashboardTabHref(href, 'reports'));
  url.hash = `turn-${turn}`;
  return url.toString();
}

/** The address with no turn of the report in it, for a page whose run has changed under it. */
export function withoutReportTurn(href: string): string {
  const url = new URL(href);
  if (/^#turn-\d+$/.test(url.hash)) url.hash = '';
  return url.toString();
}

/** A recorded turn or the verdict at the end of the run. */
export type WatchTurn = number | 'end';

/** Reads the addressed playhead position once the matching run arrives. */
export function watchTurnFromHref(href: string): WatchTurn | null {
  const value = new URL(href).searchParams.get('watchTurn');
  if (value === 'end') return value;
  return value && /^(?:[1-9][0-9]?|100)$/.test(value) ? Number(value) : null;
}

/** Whether the address opens Watch in its focus view (`watchFocus=1`), the run alone on the screen. */
export function watchFocusFromHref(href: string): boolean {
  return new URL(href).searchParams.get('watchFocus') === '1';
}

/** The address with Watch's focus view on (`watchFocus=1`) or off. */
export function createWatchFocusHref(href: string, on: boolean): string {
  const url = new URL(href);
  if (on) url.searchParams.set('watchFocus', '1');
  else url.searchParams.delete('watchFocus');
  return url.toString();
}

/** Whether the address asks Watch to play from its turn (`watchPlay=1`) once the run is in. */
export function watchPlayFromHref(href: string): boolean {
  return new URL(href).searchParams.get('watchPlay') === '1';
}

/**
 * A saved run's address on Watch that names no turn (a shared link, the
 * Library's Watch key, the home page's saved run) as the address that opens
 * it on turn 1 and asks to play from there (`watchTurn=1&watchPlay=1`), so the
 * run plays from its start; null for any other address. A link that names a
 * turn opens on that turn and holds it.
 */
export function savedRunPlayHref(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.get('replay') || url.searchParams.has('watchTurn') || getDashboardTabFromHref(href) !== 'sim') return null;
  url.searchParams.set('watchTurn', '1');
  url.searchParams.set('watchPlay', '1');
  return url.toString();
}

/**
 * The address without Watch's turn, its ask to play and its pinned card
 * (`watchTurn`, `watchPlay`, `watchPin`). The run's playhead rewrites them as the run plays, whatever
 * tab is open, so two addresses that differ only there are one address to
 * the other tabs: Chat tells the address another run's panel left from one
 * the visitor brought by comparing them this way.
 */
export function withoutWatchTurn(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('watchTurn');
  url.searchParams.delete('watchPlay');
  url.searchParams.delete('watchPin');
  return url.toString();
}

/** Changes only the Watch position. */
export function createWatchTurnHref(href: string, turn: WatchTurn | null): string {
  const url = new URL(href);
  if (turn === null) url.searchParams.delete('watchTurn');
  else url.searchParams.set('watchTurn', String(turn));
  return url.toString();
}
