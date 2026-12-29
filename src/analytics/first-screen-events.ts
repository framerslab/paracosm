/** Fixed analytics fields shared by the dashboard and count endpoint. */
function rule(record: boolean, fields: Record<string, readonly string[]>, count = true, measure = true) {
  for (const values of Object.values(fields)) Object.freeze(values);
  return Object.freeze({ record, count, measure, fields: Object.freeze(fields) });
}

const EVENTS = Object.freeze({
  page_404: rule(false, { kind: ['page', 'docs'] }, true, false),
  qs_view: rule(true, {
    state: ['ready', 'no_run_left'],
    entry: ['direct', 'from_landing', 'from_tab'],
  }),
  qs_start: rule(true, {
    picked: ['yes', 'no'],
    key: ['host', 'own', 'server'],
    size: ['2', '3_8', '9_24', '25_100', '101_300'],
  }),
  run_started: rule(true, { key: ['host', 'own'] }),
  // A free run refused: no_run_left at the address's own limit, demo_limit at the demo's across every address.
  run_failed: rule(true, { reason: ['no_run_left', 'demo_limit', 'capacity', 'network', 'key_refused', 'other'] }),
  qs_how_open: rule(false, {}),
  qs_no_run_left_view: rule(true, {}),
  qs_no_run_left_action: rule(true, { action: ['replay_last', 'add_key'] }),
  // A run key's press, or Run this what-if, with no free run left plays a saved run on Watch in its place.
  saved_run_shown_instead: rule(true, { reason: ['no_free_run', 'demo_limit'] }),
  qs_pair_switch: rule(false, { to: ['1', '2'] }),
  // A pair's optional question on Run, "Who do you think will win?": a leader
  // picked by its place, or the pick cleared. Measured alone, and no name.
  qs_pick: rule(false, { pick: ['left', 'right', 'cleared'] }, false),
  qs_prompt_open: rule(true, { side: ['left', 'right'] }),
  watch_view: rule(true, { size: ['pair', 'cohort_small', 'cohort_large'], state: ['running', 'ended', 'saved'] }, false),
  watch_stop: rule(true, { step: ['asked', 'confirmed', 'kept_watching'] }, false),
  watch_end_seen: rule(true, { kind: ['pair', 'ranking', 'skipped', 'too_large', 'stopped'], reached: ['following', 'latest', 'key'] }, false),
  watch_play: rule(false, { key: ['back', 'play', 'pause', 'forward', 'latest', 'speed_half', 'speed_1', 'speed_2', 'speed_4'] }, false),
  watch_leader_open: rule(true, { from: ['panel', 'name'] }, false),
  watch_focus_opened: rule(false, { how: ['key', 'shortcut', 'address'] }, false),
  watch_focus_closed: rule(false, { how: ['key', 'shortcut', 'escape', 'fullscreen'] }, false),
  // A run playing on Watch, turn by turn: playback starts (by itself, from the
  // Library's Watch key, a shared link or the home page's saved run; from the
  // play key; or again from the verdict) at its speed; each turn it reaches,
  // with the seconds watched since it started, in ranges; and the verdict the
  // playback reaches.
  replay_played: rule(true, { source: ['library', 'link', 'home', 'key', 'again'], speed: ['0.5', '1', '2', '4'] }, false),
  turn_reached: rule(false, {
    turn: ['1', '2', '3', '4', '5', '6', '7_12', '13_plus'],
    seconds: ['0_15', '15_60', '60_180', '180_plus'],
  }, false),
  verdict_seen: rule(true, {}, false),
  watch_turn_pick: rule(false, {}, false),
  // Watch's fields and trace: a line of the trace opened as a card, by a press
  // or from the keyboard; the first card of each kind a pointer or focus opens
  // on a field in a visit; a card pinned from a field; and a source's link.
  trace_item_opened: rule(true, { kind: ['source', 'tool', 'decision'], how: ['press', 'key'] }, false),
  grid_item_hovered: rule(false, { kind: ['person', 'tile', 'source', 'tool'] }, false),
  grid_item_pinned: rule(true, { kind: ['person', 'source', 'tool'] }, false),
  source_opened: rule(true, {}, false),
  // A leader's card, opened from the leader's name on the home page's saved
  // run or on Watch, once a leader a page view: where, and the trait model of
  // the scores it shows (`none` for a leader with no recorded scores).
  leader_card_open: rule(false, { surface: ['home', 'watch'], trait_model: ['hexaco', 'ai_agent', 'other', 'none'] }),
  watch_fold: rule(false, { fold: ['crisis', 'reasoning', 'judge'] }, false),
  watch_copy: rule(false, { result: ['copied', 'refused'] }, false),
  // The verdict's line about the visitor's pick, shown once a run: whether
  // the judge chose the leader they picked.
  watch_pick_shown: rule(false, { matched: ['true', 'false'] }, false),
  watch_report_open: rule(true, { from: ['verdict'] }, false),
  tab_change: rule(false, { to: ['quickstart', 'sim', 'reports', 'studio', 'viz', 'chat', 'library', 'settings', 'about'] }),
  // Chat: it shows (once a page load) as its tab, or beside the run on Watch
  // or Visualization, a person is chosen, a message is sent, an answer
  // arrives, stops or fails, and a turn an answer drew on is opened on Watch.
  // Fixed values alone, and never named to a recording.
  chat_open: rule(false, { from: ['tab', 'address', 'link', 'beside'] }),
  chat_person_choose: rule(false, { from: ['list', 'grid', 'find', 'start', 'colony', 'link', 'watch', 'reports', 'viz'] }),
  chat_message_send: rule(false, { how: ['typed', 'question'], turn: ['first', 'later'] }),
  chat_answer: rule(false, { result: ['answered', 'stopped', 'failed', 'limit_visitor', 'limit_demo', 'busy'] }),
  chat_source_follow: rule(false, { where: ['spine', 'under', 'more'] }),
  // The Run screen's row of two tabs, and Start by the tab it was pressed on.
  mk_tab: rule(false, { to: ['simulation', 'twin'] }),
  mk_source: rule(false, { how: ['catalog', 'brief', 'url', 'pdf'] }),
  mk_compile: rule(false, { how: ['brief', 'url', 'pdf'], key: ['host', 'own', 'server'] }),
  mk_compiled: rule(false, { result: ['done', 'refused_limit', 'failed', 'timeout'] }),
  mk_start: rule(false, { tab: ['simulation', 'twin'], key: ['host', 'own', 'server'] }),
  // The landing page's own events, counted as the landing page's. The
  // digital twin API page sends its demo key (from twin_page), its closing
  // line's link to the same tab (twin_page_closing) and its copy keys as
  // these two events too, counted as its own (countedPageOf).
  lp_demo_open: rule(true, {
    from: ['hero', 'header', 'closing', 'replay', 'replay_scenario', 'scenario', 'size', 'whatif', 'twin_page', 'twin_page_closing'],
    state: ['run_left', 'no_run_left', 'unknown'],
  }),
  lp_copy: rule(true, { what: ['install', 'example', 'fork'], result: ['copied', 'refused'] }),
  lp_replay: rule(true, {
    action: ['auto_start', 'play', 'pause', 'step', 'end', 'again'],
    motion: ['full', 'reduced'],
  }),
  // A person, a tool or a source of the home page's saved run, opened by a
  // press on the field or the trace, or a source's own page followed.
  lp_run_open: rule(true, { kind: ['person', 'tool', 'source', 'link'] }),
  lp_look: rule(false, { to: ['light', 'dark'] }),
  // The repository, opened from the landing page: the header's GitHub key,
  // Star on GitHub on the first screen, or the trust line's link.
  lp_github_open: rule(true, { from: ['header', 'hero', 'trust'] }),
  // One of Frame.dev's social keys in the landing page's foot, by its network.
  lp_social_open: rule(true, { network: ['x', 'linkedin', 'github', 'discord'] }),
  // The header's GitHub key, pressed in the dashboard.
  github_open: rule(false, { from: ['header'] }),
  // Studio's Author tab: an arrival by any way in, a file dropped or chosen
  // on it, and a scenario opened in the creator.
  studio_arrive: rule(false, { from: ['tab', 'address', 'history', 'edit'] }),
  studio_file_open: rule(false, { kind: ['scenario', 'run', 'bundle', 'refused'] }),
  studio_create: rule(false, { from: ['blank', 'template', 'builtin', 'file', 'yours', 'watch', 'reports', 'run', 'settings'] }),
  // The creator's view switch.
  studio_view: rule(false, { to: ['form', 'both', 'json', 'preview'] }),
  // Save and Run in the creator, and the run Studio handed to the Run tab once Run accepts it.
  studio_save: rule(false, { result: ['saved', 'refused_size', 'refused_limit', 'offline', 'failed'] }),
  studio_run: rule(false, { result: ['opened', 'prepared', 'refused_limit', 'failed'], key: ['host', 'own', 'server'] }),
  studio_run_started: rule(false, { key: ['host', 'own', 'server'] }),
  // Download and Copy link in the creator.
  studio_download: rule(false, { result: ['downloaded', 'failed'] }),
  studio_copy_link: rule(false, { result: ['copied', 'refused'] }),
  // Library: the tab drawn (by a tab press or an address that opens on it),
  // a run opened in its panel, a key of the panel, the panel's Replay check
  // answered (refused: the run's file lacks what a replay needs), and a run deleted. A sort, a filter or a page change sends none.
  library_view: rule(false, { from: ['tab', 'link'] }),
  // `list` is the Library's default view; `gallery`, the view it replaced, stays readable in the counts already sent.
  library_run_open: rule(true, { kind: ['own', 'example', 'browser'], from: ['list', 'table', 'gallery', 'link'] }),
  library_panel_key: rule(false, { key: ['watch', 'reports', 'compare', 'export_json', 'export_html', 'export_pdf', 'copy_link'] }),
  library_run_check: rule(true, { result: ['same', 'differs', 'failed', 'refused'] }),
  library_run_delete: rule(true, { kept: ['server', 'browser'] }),
});

const RUN_EVENTS = [
  'simulation_started', 'simulation_finished', 'simulation_failed',
  'simulation_forked', 'simulation_saved', 'simulation_replayed',
  'scenario_compiled', 'daily_limit_reached', 'keys_added',
  // Turn 1 of a run a landing page key started reached Watch: its time from the press.
  'first_turn_seen',
] as const;

/** The dashboard's numeric events. */
export type RunEventName = (typeof RUN_EVENTS)[number];

/** The only properties the dashboard can attach to a numeric event. */
export interface RunEventMetrics {
  count: number;
  duration_ms: number;
  cost_usd?: number;
  tokens?: number;
}

/**
 * The largest value each metric of a run event takes: a day, 1,000 USD and a
 * billion tokens, past any one run the demo or a visitor's own keys can make.
 * The count route is public, so an event past them is not a run's, and is
 * dropped whole.
 */
export const RUN_EVENT_LIMITS = { duration_ms: 86_400_000, cost_usd: 1_000, tokens: 1_000_000_000 } as const;

/** Validates the public count contract and copies only the allowed fields. */
export function checkedRunEvent(name: unknown, fields: unknown): {
  name: RunEventName;
  fields: Record<string, number>;
  record: true;
  count: true;
} | null {
  if (typeof name !== 'string' || !RUN_EVENTS.some(event => event === name)
    || typeof fields !== 'object' || fields === null || Array.isArray(fields)) return null;
  const metrics: Record<string, number> = {};
  for (const key of Reflect.ownKeys(fields)) {
    if (key !== 'count' && key !== 'duration_ms' && key !== 'cost_usd' && key !== 'tokens') return null;
    const value: unknown = Object.getOwnPropertyDescriptor(fields, key)?.value;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0
      || (key !== 'cost_usd' && !Number.isSafeInteger(value))
      || (key !== 'count' && value > RUN_EVENT_LIMITS[key])) return null;
    metrics[key] = value;
  }
  if (metrics.count !== 1 || metrics.duration_ms === undefined) return null;
  return { name: name as RunEventName, fields: metrics, record: true, count: true };
}

/** A named first-screen or dashboard frame event. */
export type FirstScreenEventName = keyof typeof EVENTS;

/**
 * Each named event's fields and the values each may hold, read-only. The
 * consent script's PostHog filter (assets/consent/consent.js, FIXED_VALUE)
 * keeps a field only in the shape these values take.
 */
export const FIRST_SCREEN_EVENT_FIELDS: Readonly<Record<FirstScreenEventName, Readonly<Record<string, readonly string[]>>>> = Object.freeze(
  Object.fromEntries(Object.entries(EVENTS).map(([name, rule]) => [name, rule.fields])) as Record<FirstScreenEventName, Readonly<Record<string, readonly string[]>>>,
);

/**
 * The pages beside the landing page that send one of its events as their
 * own, by event: the digital twin API page's demo key and copy keys.
 */
const OWN_LANDING_EVENTS: Readonly<Record<string, readonly FirstScreenEventName[]>> = Object.freeze({
  '/digital-twin': Object.freeze(['lp_demo_open', 'lp_copy'] as const),
});

/** The dashboard's events the landing page also sends, counted as the landing page's when it does. */
const SHARED_WITH_LANDING: readonly FirstScreenEventName[] = Object.freeze(['leader_card_open'] as const);

/**
 * The fixed public address attributed to each named event. `sentFrom` is the
 * page the event says it was sent from: a page that sends a landing event as
 * its own (the digital twin API page's demo and copy keys) counts it under
 * its own address; every other landing event counts as the landing page's.
 * A dashboard event the landing page also sends (a leader's card opening)
 * counts as the landing page's when the landing page sent it.
 */
export function countedPageOf(name: FirstScreenEventName | RunEventName, sentFrom?: string): '/' | '/sim' | '/404' | '/digital-twin' {
  if (name === 'page_404') return '/404';
  if (sentFrom === '/digital-twin' && OWN_LANDING_EVENTS[sentFrom].some((own) => own === name)) return sentFrom;
  if (sentFrom === '/' && SHARED_WITH_LANDING.some((shared) => shared === name)) return '/';
  return name.startsWith('lp_') ? '/' : '/sim';
}

function isEventName(name: unknown): name is FirstScreenEventName {
  return typeof name === 'string' && Object.hasOwn(EVENTS, name);
}

/** Accepts exactly the listed fields and copies their fixed string values. */
export function checkedFirstScreenEvent(name: unknown, fields: unknown): {
  name: FirstScreenEventName;
  fields: Record<string, string>;
  record: boolean;
  count: boolean;
  measure: boolean;
} | null {
  if (!isEventName(name) || typeof fields !== 'object' || fields === null || Array.isArray(fields)) return null;
  const prototype = Object.getPrototypeOf(fields);
  if (prototype !== Object.prototype && prototype !== null) return null;

  const rule = EVENTS[name];
  const entries = Object.entries(rule.fields);
  if (Reflect.ownKeys(fields).length !== entries.length) return null;

  const checked: Record<string, string> = {};
  for (const [key, allowed] of entries) {
    const value: unknown = Object.getOwnPropertyDescriptor(fields, key)?.value;
    if (typeof value !== 'string' || !allowed.includes(value)) return null;
    checked[key] = value;
  }
  return { name, fields: checked, record: rule.record, count: rule.count, measure: rule.measure };
}

/** Maps a whole leader count to its analytics bucket. */
export function sizeBucket(size: number): '2' | '3_8' | '9_24' | '25_100' | '101_300' | null {
  if (!Number.isInteger(size) || size < 2 || size > 300) return null;
  if (size === 2) return '2';
  if (size <= 8) return '3_8';
  if (size <= 24) return '9_24';
  if (size <= 100) return '25_100';
  return '101_300';
}

/** A turn's number as turn_reached's range: turns 1 to 6 by number, then 7 to 12, then 13 and later. */
export function turnBucket(turn: number): '1' | '2' | '3' | '4' | '5' | '6' | '7_12' | '13_plus' | null {
  if (!Number.isInteger(turn) || turn < 1) return null;
  if (turn <= 6) return String(turn) as '1' | '2' | '3' | '4' | '5' | '6';
  return turn <= 12 ? '7_12' : '13_plus';
}

/** Seconds watched as turn_reached's range. */
export function watchedBucket(seconds: number): '0_15' | '15_60' | '60_180' | '180_plus' | null {
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds < 15) return '0_15';
  if (seconds < 60) return '15_60';
  return seconds < 180 ? '60_180' : '180_plus';
}
