/**
 * The saved run as it plays on the home page's first screen: both leaders'
 * colonies side by side, each a field of Game of Life tiles with its people
 * standing on it, the turn's crisis, four figures with their change, the
 * leader's decision, and one trace of every source cited and tool forged.
 *
 * The dashboard's build writes this file to `assets/landing-run.js`
 * (vite.config.ts), and the page's own script, assets/landing-replay.js,
 * loads it beside the run's digest. That script holds the clock, the keys,
 * the run line and the table of measures; this one draws a moment of the run:
 * a frame, and how far into its hold the replay is. Every moment draws the
 * same whatever came before it, so a pause, a step and a replay agree.
 *
 * The tiles are the dashboard's: the same rule, the same patterns and the
 * same ages (components/viz/grid/golAges.ts), grown from each person's mood
 * at their place among their department (gridPositions.ts).
 *
 * @module paracosm/dashboard/landing/homeRun
 */
import type { CellSnapshot } from '../components/viz/viz-types';
import { GENERATIONS_PER_TURN, NEWEST_STRENGTH, tileFieldAt, tileGridFor, type TileField, type TileTurn } from '../components/viz/grid/golAges';
import { computeGridPositions } from '../components/viz/grid/gridPositions';
import { outcomeWords } from '../components/shared/outcomeWords';
import type { LandingReplay, ReplayMeasure, ReplayPerson, ReplaySide, ReplayTraceItem } from './replayDigest';

// A static page that loads this module draws a field of its own with these and `paintTiles`.
export { GENERATIONS_PER_TURN, tileFieldAt, tileGridFor };
// The page's script says an outcome in the same words.
export { outcomeWords };

/** How long a turn holds while the run plays: its sources and tools arrive in the first part, and the rest is for reading. */
export const TURN_MS = 9_000;
/** How long turn 0, the colony both leaders start with, holds. */
export const START_MS = 1_800;
/** One generation of tiles. */
const GENERATION_MS = TURN_MS / GENERATIONS_PER_TURN;
/** How long a tile takes to change strength, inside its generation. */
const TILE_FADE_MS = 320;
/** The first arrival in a turn, and the last. */
const FIRST_ARRIVAL_MS = 350;
const LAST_ARRIVAL_MS = 5_600;
/** How long a figure takes to count from the turn before's value to its own. */
const COUNT_MS = 900;
/** The opacity of a tile by its strength, 0 (empty) to NEWEST_STRENGTH (born this turn). Watch draws the same. */
const TILE_OPACITY = [0, 0.18, 0.32, 0.5, 1] as const;
/** The gap between two tiles, in pixels. */
const TILE_GAP = 2;
/** A name on the field: what a letter takes, the room round its words, and how far it stands from its person. */
const NAME_LETTER_PX = 7.6;
const NAME_PAD_PX = 10;
const NAME_GAP_PX = 12;
/** How many of a turn's measures stand under each field. */
const GAUGES = 4;

type SideIndex = 0 | 1;
const SIDES: readonly SideIndex[] = [0, 1];

/** How the page's script writes a measure, so a figure reads alike here and in its table. */
export interface MeasureWords {
  valueAt(measure: number, turn: number, side: SideIndex): number | null;
  cellText(value: number | null, measure: ReplayMeasure): string;
  unitOf(measure: ReplayMeasure): string;
  gapText(a: number, b: number, measure: ReplayMeasure): string;
  aheadOf(a: number | null, b: number | null, measure: ReplayMeasure): -1 | SideIndex;
}

export interface HomeRunOptions {
  /** The replay's region on the page. */
  root: HTMLElement;
  digest: LandingReplay;
  words: MeasureWords;
  /** The measures where the colonies end furthest apart, most first. */
  splits: ReadonlyArray<{ measure: ReplayMeasure; a: number; b: number; ahead: SideIndex }>;
  /** The verdict in words. */
  verdict: string;
  /** The whole run's address on Watch, when this server holds it; null otherwise. */
  watchHref: string | null;
  /** Called as a card opens (true) and closes (false): the clock waits while one is read. */
  onHold(held: boolean): void;
  /** Called when a visitor presses a person, a tool, a source or its link. */
  onOpen(kind: 'person' | 'tool' | 'source' | 'link'): void;
}

export interface HomeRun {
  /**
   * Draws frame `index` (0 the start, then each turn, then the verdict),
   * `elapsed` ms into its hold. A still frame shows the turn as it ends, with
   * nothing moving.
   */
  show(index: number, elapsed: number, still: boolean): void;
  /** How long a frame holds. */
  holdOf(index: number): number;
}

interface Place { x: number; y: number }
interface Layout {
  w: number;
  h: number;
  cols: number;
  rows: number;
  /** Where each person stands in each department they serve in, by `personKey`. */
  places: Map<string, Place>;
  /** The tiles set aside for each named person's name, beside them in their own row, and which way it reads. */
  names: Map<string, { way: -1 | 1; tiles: number[] }>;
  /** The field's tiles, by side, frame and generation. */
  fields: Map<string, TileField>;
}

/** What a trace line or a field's mark stands for. */
type RunItem =
  | { id: string; side: SideIndex; turn: number; at: number; kind: 'crisis' }
  | (ReplayTraceItem & { id: string; turn: number; at: number });

/** What a card is opened for. */
type Target =
  | { kind: 'person'; side: SideIndex; person: number }
  | { kind: 'item'; item: RunItem }
  | { kind: 'tile'; side: SideIndex; at: number };

/** A person at one department: they stand elsewhere once they change it. */
const personKey = (person: ReplayPerson): string => `${person[0]}:${person[1]}`;

/** A department's name as a line reads it: `life-support` reads Life support. */
function departmentName(name: string): string {
  const words = name.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The site an address is on, as a link names it. */
function siteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Which way each arrow key points. */
const ARROWS: Readonly<Record<string, readonly [number, number] | undefined>> = {
  ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
};

const easeOut = (t: number): number => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/** A name in code, with a place to break after each of its underscores. */
function codeName(text: string, className = ''): HTMLSpanElement {
  const name = el('span', className);
  text.split(/(?<=_)/).forEach((part, order) => {
    if (order > 0) name.append(el('wbr'));
    name.append(part);
  });
  return name;
}

/** Words a screen reader reads and the page does not show. */
const unseen = (text: string): HTMLSpanElement => el('span', 'lp-sr', text);

/** The leader's colour square. */
function swatch(side: SideIndex): HTMLSpanElement {
  const mark = el('span', `lp-swatch lp-swatch-${side === 0 ? 'a' : 'b'}`);
  mark.setAttribute('aria-hidden', 'true');
  return mark;
}

/** The page a source is drawn as, on the field and in the key: the same drawing Watch's fields use. */
function pageGlyph(): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'lp-page');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [name, d] of [['plate', 'M4.5 2.5h10.5l4.5 4.5v14.5h-15z'], ['lines', 'M8 10.5h8M8 14h8M8 17.5h5']]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', `lp-page-${name}`);
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}

/** A link to a source's own page. */
function sourceLink(url: string, className: string): HTMLAnchorElement {
  const link = el('a', className, siteOf(url));
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.setAttribute('data-run-link', '');
  const arrow = el('span', '', ' ↗');
  arrow.setAttribute('aria-hidden', 'true');
  link.append(arrow, unseen(' (opens in a new tab)'));
  return link;
}

/**
 * Where everyone stands, for a field of this size: each person at each
 * department has one tile of their own for the whole run, in both colonies,
 * so a person holds their place from turn to turn and the two fields compare.
 * The place wanted is the dashboard's own (the departments on a ring), spread
 * over the field's width; the nearest free tile is taken. A field with fewer
 * tiles than that gives one to two people who are never alive together.
 *
 * The people the page names are placed first, each with the tiles beside them
 * that their name needs, which nobody alive with them is given: a name covers
 * no other person. A person always comes before a name: where a field runs out
 * of tiles, the name gives its own up and is not shown.
 */
export function placePeople(digest: LandingReplay, w: number, h: number): Omit<Layout, 'fields'> {
  const { cols, rows } = tileGridFor(w, h);
  const people: ReplayPerson[] = [];
  /** The moments each person is drawn at each department: two people may share a tile when no moment holds both. */
  const moments = new Map<string, Set<number>>();
  // Someone dead in one colony and alive in the other is drawn in both, so they count in both.
  const drawn = [digest.start.people, ...digest.frames.flatMap(({ sides }) => {
    const living = new Set(sides.flatMap(side => side.people.filter(person => person[2] === 1).map(person => person[0])));
    return sides.map(side => side.people.filter(person => living.has(person[0])));
  })];
  drawn.forEach((list, moment) => {
    for (const person of list) {
      const key = personKey(person);
      const seen = moments.get(key);
      if (seen) seen.add(moment);
      else {
        moments.set(key, new Set([moment]));
        people.push(person);
      }
    }
  });
  const wanted = computeGridPositions(
    people.map(person => ({ agentId: personKey(person), department: digest.departments[person[1]] }) as CellSnapshot),
    'departments', h, h,
  );
  /** Who stands on each tile over the run, and whose name each is set aside for. */
  const holders: string[][] = Array.from({ length: cols * rows }, () => []);
  const kept: string[][] = Array.from({ length: cols * rows }, () => []);
  const meets = (key: string, other: string): boolean => [...moments.get(key)!].some(moment => moments.get(other)!.has(moment));
  const places = new Map<string, Place>();
  const names = new Map<string, { way: -1 | 1; tiles: number[] }>();
  const wantedAt = (key: string): { x: number; y: number } => ({ x: (wanted.get(key)!.x / h) * cols - 0.5, y: (wanted.get(key)!.y / h) * rows - 0.5 });
  const free = (key: string, at: number): boolean => ![...holders[at], ...kept[at]].some(other => meets(key, other));
  const namedIds = [...new Set(people.filter(person => person[3] === 1).map(person => person[0]))].slice(0, cols * rows >= 120 ? Infinity : 3);
  for (const person of people) {
    if (!namedIds.includes(person[0])) continue;
    const key = personKey(person);
    const { x, y } = wantedAt(key);
    const width = digest.names[person[0]].length * NAME_LETTER_PX + NAME_PAD_PX + NAME_GAP_PX;
    const beside = Math.ceil((width - w / cols / 2) / (w / cols));
    let best: { at: number; way: -1 | 1; tiles: number[] } | null = null;
    let least = Infinity;
    for (let at = 0; at < holders.length; at += 1) {
      if (!free(key, at)) continue;
      for (const way of [1, -1] as const) {
        const col = at % cols;
        if (col + way * beside < 0 || col + way * beside >= cols) continue;
        const tiles = Array.from({ length: beside }, (_, step) => at + way * (step + 1));
        if (!tiles.every(tile => free(key, tile))) continue;
        const away = (col - x) ** 2 + (Math.floor(at / cols) - y) ** 2;
        if (away < least) {
          least = away;
          best = { at, way, tiles };
        }
      }
    }
    if (!best) continue;
    holders[best.at].push(key);
    for (const tile of best.tiles) kept[tile].push(key);
    names.set(key, { way: best.way, tiles: best.tiles });
    places.set(key, { x: (best.at % cols + 0.5) * (w / cols), y: (Math.floor(best.at / cols) + 0.5) * (h / rows) });
  }
  for (const person of people) {
    const key = personKey(person);
    if (places.has(key)) continue;
    const { x, y } = wantedAt(key);
    let best = 0;
    let least = Infinity;
    for (let at = 0; at < holders.length; at += 1) {
      // An empty tile first, then one only ever used while this person is off the field, then one a name
      // would have to give up, and last one shared with somebody.
      const taken = holders[at].some(other => meets(key, other)) ? 3
        : kept[at].some(other => meets(key, other)) ? 2 : holders[at].length + kept[at].length > 0 ? 1 : 0;
      const away = (at % cols - x) ** 2 + (Math.floor(at / cols) - y) ** 2 + taken * (cols + rows) ** 2;
      if (away < least) {
        least = away;
        best = at;
      }
    }
    const beside = holders[best].filter(other => meets(key, other)).length;
    holders[best].push(key);
    for (const name of kept[best].filter(other => meets(key, other))) {
      names.delete(name);
      for (const tile of kept) if (tile.includes(name)) tile.splice(tile.indexOf(name), 1);
    }
    const lean = ((person[0] * 37 + person[1] * 11) % 7 - 3) / 3;
    places.set(key, {
      x: (best % cols + 0.5 + (beside ? (beside % 2 ? 0.28 : -0.28) : lean * 0.12)) * (w / cols),
      y: (Math.floor(best / cols) + 0.5 + (beside ? 0.28 : lean * 0.05)) * (h / rows),
    });
  }
  return { w, h, cols, rows, places, names };
}

/** A run's frames as the tile rule reads turns, for one side: turn 0 is the colony both start with. */
export function tileTurns(digest: LandingReplay, side: SideIndex): TileTurn[] {
  const turnOf = (turn: number, people: readonly ReplayPerson[]): TileTurn => ({
    turn,
    cells: people.map(person => ({ agentId: personKey(person), alive: person[2] === 1, mood: digest.moods[person[4]] ?? '' })),
  });
  return [turnOf(0, digest.start.people), ...digest.frames.map(frame => turnOf(frame.turn, frame.sides[side].people))];
}

/** A turn's items with the moment each arrives: its crises from the start, then its trace spread over the turn's first part. */
export function itemsOf(digest: LandingReplay, index: number): RunItem[] {
  const frame = digest.frames[index - 1];
  if (!frame) return [];
  const crises: RunItem[] = SIDES.map(side => ({ id: `${frame.turn}-c${side}`, side, turn: frame.turn, at: 0, kind: 'crisis' }));
  const gap = frame.trace.length > 1 ? (LAST_ARRIVAL_MS - FIRST_ARRIVAL_MS) / (frame.trace.length - 1) : 0;
  return [...crises, ...frame.trace.map((item, order) => ({
    ...item, id: `${frame.turn}-${order}`, turn: frame.turn, at: Math.round(FIRST_ARRIVAL_MS + order * gap),
  }))];
}

/**
 * Paints a field's tiles on a canvas of `size`, in one colour at the strength
 * each tile's age gives it. `part` (0 to 1) is how far the tiles are on their
 * way from `before`, the field a moment earlier. It needs nothing of the home
 * page, so any static page that loads this module can draw a field with it.
 */
export function paintTiles(
  ctx: CanvasRenderingContext2D, now: TileField, size: { w: number; h: number }, colour: string, before: TileField | null = null, part = 1,
): void {
  const { w, h } = size;
  const { cols, rows } = now;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = colour;
  for (let at = 0; at < now.strength.length; at += 1) {
    const to = TILE_OPACITY[now.strength[at]];
    const from = before ? TILE_OPACITY[before.strength[at]] : to;
    const opacity = from + (to - from) * part;
    if (opacity <= 0.005) continue;
    const col = at % cols;
    const row = Math.floor(at / cols);
    const left = Math.round((col * w) / cols);
    const top = Math.round((row * h) / rows);
    ctx.globalAlpha = opacity;
    ctx.fillRect(left + TILE_GAP / 2, top + TILE_GAP / 2, Math.round(((col + 1) * w) / cols) - left - TILE_GAP, Math.round(((row + 1) * h) / rows) - top - TILE_GAP);
  }
  ctx.globalAlpha = 1;
}

export function mountHomeRun(options: HomeRunOptions): HomeRun {
  const { root, digest, words } = options;
  const last = digest.turns + 1;
  const gauges = digest.measures.slice(0, GAUGES);
  const turns = SIDES.map(side => tileTurns(digest, side));
  const items = Array.from({ length: last }, (_, index) => itemsOf(digest, index));

  const stage = root.querySelector<HTMLElement>('.lp-stage')!;
  const switchRow = root.querySelector<HTMLElement>('.lp-leader-switch')!;
  const trace = root.querySelector<HTMLElement>('.lp-trace')!;
  const traceList = root.querySelector<HTMLElement>('.lp-trace-list')!;
  const traceTotals = root.querySelector<HTMLElement>('.lp-trace-totals')!;

  let layout: Layout | null = null;
  /** The moment on screen. */
  let shown = { index: 0, elapsed: 0, still: true };
  /** What the last draw drew, so a moment that changes nothing costs nothing. */
  let drawnFrame = -1;
  let drawnTrace = '';
  let drawnTiles = '';
  let counting = true;

  const sideOf = (index: number, side: SideIndex): ReplaySide | null => digest.frames[Math.min(index, digest.turns) - 1]?.sides[side] ?? null;
  const peopleOf = (index: number, side: SideIndex): readonly ReplayPerson[] => sideOf(index, side)?.people ?? digest.start.people;
  const leaderOf = (side: SideIndex) => digest.leaders[side];

  // ------------------------------------------------------------ the two sides

  interface SideView {
    card: HTMLElement;
    figures: HTMLElement;
    event: HTMLElement;
    field: HTMLElement;
    canvas: HTMLCanvasElement;
    names: HTMLElement;
    marks: HTMLElement;
    people: Map<number, HTMLButtonElement>;
    items: Map<string, HTMLButtonElement>;
    gauges: Array<{ box: HTMLElement; value: HTMLElement; change: HTMLElement }>;
    act: HTMLElement;
    /** The mark Tab lands on: one stop for the whole field. */
    stop: HTMLButtonElement | null;
  }

  function buildSide(side: SideIndex): SideView {
    const leader = leaderOf(side);
    const letter = side === 0 ? 'a' : 'b';
    const card = el('article', `lp-side lp-side-${letter}`);
    const head = el('div', 'lp-side-head');
    const name = el('p', 'lp-name');
    name.setAttribute('data-text', 'body');
    const archetype = el('span', 'lp-archetype', leader.archetype);
    archetype.setAttribute('data-text', 'other');
    name.append(swatch(side), el('span', 'lp-name-words', `${side + 1} ${leader.name}`), archetype);
    const figures = el('p', 'lp-figures');
    head.append(name, figures);
    const event = el('p', 'lp-event');
    const field = el('div', `lp-colony lp-colony-${letter}`);
    field.setAttribute('role', 'group');
    const canvas = el('canvas', 'lp-tiles');
    canvas.setAttribute('aria-hidden', 'true');
    const marks = el('div', 'lp-marks');
    const names = el('div', 'lp-names');
    names.setAttribute('aria-hidden', 'true');
    field.append(canvas, marks, names);
    const list = el('dl', 'lp-gauges');
    const gaugeViews = gauges.map(measure => {
      const box = el('div', 'lp-gauge');
      box.setAttribute('data-measure', measure.id);
      const value = el('span', 'lp-gauge-value');
      const unit = words.unitOf(measure);
      const reading = el('dd', 'lp-gauge-reading');
      reading.append(value);
      // A per cent sits against its figure; a unit in words stands after it.
      if (unit) reading.append(el('span', 'lp-gauge-unit', unit === '%' ? '%' : ` ${unit}`));
      // The better of the two colonies' figures carries Watch's own mark for it.
      const ahead = el('span', 'lp-gauge-ahead', '▴');
      ahead.setAttribute('aria-hidden', 'true');
      reading.append(ahead);
      const change = el('dd', 'lp-gauge-change');
      box.append(el('dt', 'lp-gauge-name', measure.label), reading, change);
      list.append(box);
      return { box, value, change };
    });
    const act = el('div', 'lp-act');
    card.append(head, event, act, field, list);
    return { card, figures, event, field, canvas, names, marks, people: new Map(), items: new Map(), gauges: gaugeViews, act, stop: null };
  }

  const views = SIDES.map(buildSide);
  const sides = el('div', 'lp-sides');
  sides.setAttribute('data-shown', '0');
  sides.append(...views.map(view => view.card));
  stage.replaceChildren(sides);

  // On a phone one colony shows at a time; the switch names both.
  const switchKeys = SIDES.map(side => {
    const key = el('button', 'lp-leader-key');
    key.type = 'button';
    key.append(swatch(side), el('span', '', `${side + 1} ${leaderOf(side).name}`));
    key.addEventListener('click', () => showSide(side));
    return key;
  });
  switchRow.replaceChildren(...switchKeys);
  function showSide(side: SideIndex): void {
    closeCard(false);
    sides.setAttribute('data-shown', String(side));
    switchKeys.forEach((key, index) => key.setAttribute('aria-pressed', String(index === side)));
    draw(true);
  }
  switchKeys.forEach((key, index) => key.setAttribute('aria-pressed', String(index === 0)));

  // -------------------------------------------------------------- the layout

  /** The size of the field on screen; both are one size, and a phone shows one. */
  function measure(): { w: number; h: number } {
    for (const view of views) {
      const { clientWidth: w, clientHeight: h } = view.field;
      if (w > 0 && h > 0) return { w, h };
    }
    return { w: 0, h: 0 };
  }

  function relayout(): void {
    const { w, h } = measure();
    if (w === 0 || h === 0 || (layout && layout.w === w && layout.h === h)) return;
    layout = { ...placePeople(digest, w, h), fields: new Map() };
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    for (const view of views) {
      view.canvas.width = Math.round(w * ratio);
      view.canvas.height = Math.round(h * ratio);
      view.canvas.getContext('2d')?.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
    closeCard(false);
    draw(true);
  }

  function tilesAt(side: SideIndex, index: number, generation: number): TileField | null {
    if (!layout) return null;
    const turn = Math.min(index, digest.turns);
    const key = `${side}|${turn}|${generation}`;
    const { w, h, cols, rows, places, fields } = layout;
    let field = fields.get(key);
    if (!field) {
      field = tileFieldAt(turns[side].slice(0, turn + 1), () => places, { w, h }, { cols, rows }, generation);
      fields.set(key, field);
    }
    return field;
  }

  /**
   * The generation a moment shows. Turn 0 opens grown, on the last of its
   * generations, so the first thing on screen is a whole field.
   */
  function generationAt(index: number, elapsed: number, still: boolean): number {
    if (still || index === last) return GENERATIONS_PER_TURN;
    const first = index === 0 ? GENERATIONS_PER_TURN - Math.ceil(START_MS / GENERATION_MS) + 1 : 0;
    return Math.min(GENERATIONS_PER_TURN, first + Math.floor(elapsed / GENERATION_MS));
  }

  // --------------------------------------------------------------- the tiles

  function drawTiles(side: SideIndex, now: TileField, before: TileField | null, part: number): void {
    const { field, canvas } = views[side];
    const ctx = canvas.getContext('2d');
    if (!ctx || !layout) return;
    paintTiles(ctx, now, layout, getComputedStyle(field).getPropertyValue('--lp-tile').trim() || '#e8b44a', before, part);
  }

  // --------------------------------------------------------------- the marks

  /** The people drawn on a side: everyone alive, and everyone dead here who lives in the other colony. */
  function standing(index: number, side: SideIndex): Array<{ person: ReplayPerson; state: 'alive' | 'alone' | 'lost' }> {
    const other = new Map(peopleOf(index, side === 0 ? 1 : 0).map(person => [person[0], person[2]]));
    const found: Array<{ person: ReplayPerson; state: 'alive' | 'alone' | 'lost' }> = [];
    for (const person of peopleOf(index, side)) {
      const there = index === 0 ? person[2] : other.get(person[0]);
      if (person[2] === 1) found.push({ person, state: there === 0 ? 'alone' : 'alive' });
      else if (there === 1) found.push({ person, state: 'lost' });
    }
    return found;
  }

  /** A person's place. One who died in a department nobody living of them served in stands at another of their places. */
  function placeOf(person: ReplayPerson): Place | null {
    if (!layout) return null;
    const exact = layout.places.get(personKey(person));
    if (exact) return exact;
    for (const [key, place] of layout.places) if (key.startsWith(`${person[0]}:`)) return place;
    return null;
  }

  function personName(index: number, side: SideIndex, number: number): string {
    const found = standing(index, side).find(({ person }) => person[0] === number);
    if (!found) return digest.names[number];
    const { person, state } = found;
    const mood = digest.moods[person[4]];
    return [
      digest.names[number], departmentName(digest.departments[person[1]]),
      state === 'lost' ? `died here, alive in ${leaderOf(side === 0 ? 1 : 0).name}’s colony` : mood,
      state === 'alone' ? `died in ${leaderOf(side === 0 ? 1 : 0).name}’s colony` : undefined,
    ].filter(Boolean).join(', ');
  }

  function drawPeople(index: number, side: SideIndex, still: boolean): void {
    const view = views[side];
    const here = new Set<number>();
    for (const { person, state } of standing(index, side)) {
      const place = placeOf(person);
      if (!place) continue;
      here.add(person[0]);
      let mark = view.people.get(person[0]);
      if (!mark) {
        mark = el('button', 'lp-mark lp-person');
        mark.type = 'button';
        mark.setAttribute('aria-haspopup', 'dialog');
        mark.tabIndex = -1;
        mark.setAttribute('data-person', String(person[0]));
        // Someone new to the field grows in; on a still frame and on the first they are simply there.
        if (!still && drawnFrame !== -1) mark.setAttribute('data-new', '1');
        view.people.set(person[0], mark);
        view.marks.append(mark);
      }
      mark.setAttribute('data-state', state);
      // A double ring says the person is named here.
      mark.toggleAttribute('data-named', state !== 'lost' && Boolean(layout?.names.has(personKey(person))));
      mark.setAttribute('aria-label', personName(index, side, person[0]));
      mark.style.setProperty('--x', `${place.x.toFixed(1)}px`);
      mark.style.setProperty('--y', `${place.y.toFixed(1)}px`);
    }
    for (const [number, mark] of view.people) {
      if (here.has(number)) continue;
      mark.remove();
      view.people.delete(number);
    }
  }

  const reportSources = (item: RunItem) => item.kind === 'report' ? item.sources.map(source => digest.sources[source]) : [];
  const toolOf = (item: RunItem) => item.kind === 'tool' ? digest.frames[item.turn - 1].sides[item.side].tools[item.tool] : null;
  const departmentOf = (item: RunItem): string =>
    item.kind === 'report' ? departmentName(digest.departments[item.department]) : departmentName(toolOf(item)?.department ?? '');
  const citedWords = (item: RunItem): string => {
    const count = reportSources(item).length;
    return `${departmentOf(item)} cited ${count} source${count === 1 ? '' : 's'}`;
  };

  function itemName(item: RunItem): string {
    const tool = toolOf(item);
    if (tool) return `Tool ${tool.name}, ${departmentOf(item)}, ${tool.passed ? 'approved' : 'rejected'} by the judge, ${tool.score.toFixed(2)}`;
    return citedWords(item);
  }

  /** Puts a turn's tools and reports on the field, each on the free tile nearest the middle of its department. */
  function drawItems(index: number, side: SideIndex): void {
    const view = views[side];
    for (const mark of view.items.values()) mark.remove();
    view.items.clear();
    if (!layout) return;
    const { w, h, cols, rows } = layout;
    const taken = new Set<number>();
    const middles = new Map<string, { x: number; y: number; n: number }>();
    for (const { room } of namedOn(index, side)) room.tiles.forEach(tile => taken.add(tile));
    for (const { person } of standing(index, side)) {
      const place = placeOf(person);
      if (!place) continue;
      const col = Math.floor((place.x / w) * cols);
      const row = Math.floor((place.y / h) * rows);
      taken.add(row * cols + col);
      const name = digest.departments[person[1]];
      const middle = middles.get(name) ?? { x: 0, y: 0, n: 0 };
      middles.set(name, { x: middle.x + col, y: middle.y + row, n: middle.n + 1 });
    }
    for (const item of items[Math.min(index, digest.turns)] ?? []) {
      if (item.side !== side || (item.kind !== 'tool' && item.kind !== 'report')) continue;
      const name = item.kind === 'tool' ? toolOf(item)!.department : digest.departments[item.department];
      const middle = middles.get(name);
      const x = middle ? middle.x / middle.n : cols / 2;
      const y = middle ? middle.y / middle.n : rows / 2;
      let best = -1;
      let least = Infinity;
      for (let at = 0; at < cols * rows; at += 1) {
        if (taken.has(at)) continue;
        const away = (at % cols - x) ** 2 + (Math.floor(at / cols) - y) ** 2;
        if (away < least) {
          least = away;
          best = at;
        }
      }
      if (best === -1) continue;
      taken.add(best);
      const mark = el('button', `lp-mark lp-${item.kind === 'tool' ? 'forge' : 'report'}`);
      mark.type = 'button';
      mark.setAttribute('aria-haspopup', 'dialog');
      mark.tabIndex = -1;
      mark.hidden = true;
      mark.setAttribute('data-item', item.id);
      if (item.kind === 'tool' && !toolOf(item)!.passed) mark.setAttribute('data-rejected', '1');
      mark.setAttribute('aria-label', itemName(item));
      if (item.kind === 'report') mark.append(pageGlyph());
      mark.style.setProperty('--x', `${((best % cols + 0.5) * w / cols).toFixed(1)}px`);
      mark.style.setProperty('--y', `${((Math.floor(best / cols) + 0.5) * h / rows).toFixed(1)}px`);
      view.items.set(item.id, mark);
      view.marks.append(mark);
    }
  }

  /** Each person a name is shown for on a side, with the tiles set aside for it. */
  function namedOn(index: number, side: SideIndex) {
    if (!layout) return [];
    const { names } = layout;
    return standing(index, side).flatMap(({ person, state }) => {
      const room = state === 'lost' ? undefined : names.get(personKey(person));
      return room ? [{ person, room }] : [];
    });
  }

  /** The named people's names, each beside its person on the tiles set aside for it: over nobody, and over no mark. */
  function drawNames(index: number, side: SideIndex): void {
    const view = views[side];
    view.names.replaceChildren();
    if (view.field.clientWidth === 0) return;
    for (const { person, room } of namedOn(index, side)) {
      const place = placeOf(person)!;
      const label = el('span', 'lp-named-name', digest.names[person[0]]);
      label.setAttribute('data-name', String(person[0]));
      view.names.append(label);
      const left = room.way === 1 ? place.x + NAME_GAP_PX : place.x - NAME_GAP_PX - label.offsetWidth;
      label.style.transform = `translate(${Math.round(left)}px, ${Math.round(place.y - label.offsetHeight / 2)}px)`;
    }
  }

  /** The marks a person can reach on a side now. */
  const reachable = (view: SideView): HTMLButtonElement[] => [...view.people.values(), ...view.items.values()].filter(mark => !mark.hidden);

  /** Keeps one Tab stop on the field: the mark last reached while it stands, else the first named person. */
  function keepStop(view: SideView): void {
    const marks = reachable(view);
    if (!view.stop || !marks.includes(view.stop)) view.stop = marks.find(mark => mark.hasAttribute('data-named')) ?? marks[0] ?? null;
    for (const mark of marks) mark.tabIndex = mark === view.stop ? 0 : -1;
  }

  // ------------------------------------------------------------- a frame

  function drawEvent(view: SideView, index: number, side: SideIndex): void {
    const now = sideOf(index, side);
    const alive = peopleOf(index, side).filter(person => person[2] === 1).length;
    const born = peopleOf(index, side).length - digest.start.people.length;
    view.figures.textContent = `${alive} alive · ${born} born · ${peopleOf(index, side).length - alive} died`;
    const text = index === 0 ? `Starts with the same ${alive} people`
      : index === last ? `${digest.verdict.winnerCode === (side === 0 ? 'A' : 'B') ? 'Wins, and ends' : 'Ends'} with ${alive} people`
        : now!.event;
    const turnItems = items[index] ?? [];
    /** A line of the turn's words, cut to its room: a press, or a pointer that rests on it, opens the whole. */
    const wordsKey = (kind: 'crisis' | 'decision', ...parts: Array<Node | string>): HTMLElement => {
      const item = turnItems.find(candidate => candidate.kind === kind && candidate.side === side);
      const key = el(item ? 'button' : 'span', 'lp-words-key');
      const cutTo = el('span', 'lp-words-cut');
      cutTo.append(...parts);
      key.append(cutTo);
      if (item && key instanceof HTMLButtonElement) {
        key.type = 'button';
        // From the keyboard the same words open from the trace, which is one stop.
        key.tabIndex = -1;
        key.setAttribute('data-item', item.id);
        key.setAttribute('aria-haspopup', 'dialog');
      }
      return key;
    };
    view.event.replaceChildren(wordsKey('crisis', text));
    view.event.title = text;
    view.field.setAttribute('aria-label', `${leaderOf(side).name}’s colony, ${index === 0 ? 'at the start' : index === last ? 'at the end' : `turn ${index}`}: ${alive} people alive. Arrow keys move between people, tools and sources, and Enter opens one.`);

    view.act.replaceChildren();
    if (index === last) {
      const ahead = options.splits.filter(split => split.ahead === side);
      if (ahead.length) {
        const list = el('ul', 'lp-splits');
        for (const split of ahead) {
          const unit = split.measure.format === 'percent' ? '%' : split.measure.unit ? ` ${split.measure.unit}` : '';
          // The colony's own value first, then the other's.
          const [own, other] = side === 0 ? [split.a, split.b] : [split.b, split.a];
          list.append(el('li', 'lp-split', `${split.measure.label} ${words.cellText(own, split.measure)} vs ${words.cellText(other, split.measure)}${unit}`));
        }
        view.act.append(wordsKey('decision', 'Furthest ahead on ', list));
      }
    } else if (now && index > 0) {
      const decision = el('span', 'lp-decision', now.decision);
      decision.setAttribute('data-text', 'body');
      decision.title = now.decision;
      view.act.append(wordsKey('decision', el('span', 'lp-outcome', outcomeWords(now.outcome)), ' ', decision));
    } else {
      view.act.append(wordsKey('decision', 'From turn 1 on, each decision changes this colony alone.'));
    }
  }

  /** The four figures, counting from the turn before's values as a turn opens; `fresh` writes their change and their lead. */
  function drawGauges(index: number, side: SideIndex, elapsed: number, still: boolean, fresh: boolean): void {
    const turn = Math.min(index, digest.turns);
    views[side].gauges.forEach((view, order) => {
      const measure = gauges[order];
      const value = words.valueAt(order, turn, side);
      const before = turn > 0 && index !== last ? words.valueAt(order, turn - 1, side) : null;
      const part = still || before === null || value === null ? 1 : easeOut(elapsed / COUNT_MS);
      view.value.textContent = words.cellText(value === null || part === 1 ? value : before! + (value - before!) * part, measure);
      if (!fresh) return;
      const ahead = turn > 0 && words.aheadOf(words.valueAt(order, turn, 0), words.valueAt(order, turn, 1), measure) === side;
      view.box.toggleAttribute('data-ahead', ahead);
      let change = '';
      if (index === 0) change = 'at the start';
      else if (index === last) {
        const first = words.valueAt(order, 0, side);
        change = first === null ? '' : `from ${words.cellText(first, measure)}`;
      } else if (before !== null && value !== null) {
        const points = measure.format === 'percent' ? ' points' : '';
        change = before === value ? 'no change' : `${value > before ? 'up' : 'down'} ${words.gapText(value, before, measure)}${points}`;
      }
      view.change.textContent = change;
      if (ahead) view.change.append(unseen(', ahead of the other colony'));
    });
  }

  // --------------------------------------------------------------- the trace

  /** The kind of an item as its line names it. */
  const KIND: Record<RunItem['kind'], string> = { crisis: 'Crisis', tool: 'Tool', report: 'Source', decision: 'Decision' };

  function traceLine(item: RunItem): HTMLLIElement {
    const line = el('li', 'lp-line-item');
    line.setAttribute('data-item', item.id);
    line.setAttribute('data-kind', item.kind);
    const open = el('button', 'lp-line-open');
    open.type = 'button';
    open.setAttribute('aria-haspopup', 'dialog');
    const what = el('span', 'lp-line-what');
    const frame = digest.frames[item.turn - 1];
    const tool = toolOf(item);
    const cited = reportSources(item);
    const tail = el('span', 'lp-line-tail');
    if (tool) {
      what.append(codeName(tool.name, 'lp-line-tool'));
      tail.append(...judged(tool.passed, tool.score));
      if (!tool.passed) line.setAttribute('data-rejected', '1');
    } else if (item.kind === 'report') {
      what.textContent = cited[0].text;
      if (cited[0].url) tail.append(sourceLink(cited[0].url, 'lp-line-link'));
      if (cited.length > 1) tail.append(el('span', 'lp-line-more', `${cited.length - 1} more`));
    } else if (item.kind === 'decision') {
      what.textContent = frame.sides[item.side].decision;
      tail.append(el('span', 'lp-line-outcome', outcomeWords(frame.sides[item.side].outcome)));
    } else {
      what.textContent = frame.sides[item.side].event;
      tail.append(el('span', 'lp-tag', frame.sides[item.side].emergent ? 'Event director' : 'Scenario'));
    }
    const who = el('span', 'lp-line-who');
    who.append(swatch(item.side), el('span', '', leaderOf(item.side).name));
    open.append(
      el('span', 'lp-line-turn', `Turn ${item.turn}`), el('span', 'lp-line-kind', KIND[item.kind]), who,
      el('span', 'lp-line-dept', tool || item.kind === 'report' ? departmentOf(item) : ''), what,
    );
    line.append(open, tail);
    return line;
  }

  /** The judge's answer on a tool, in words, with its confidence. */
  function judged(passed: boolean, score: number): HTMLElement[] {
    return [el('span', passed ? 'lp-judged' : 'lp-judged lp-refused-tool', passed ? 'Judge approved' : 'Rejected'), el('span', 'lp-judged-score', score.toFixed(2))];
  }

  /** Everything the run has recorded by a moment, newest first. */
  function recordedBy(index: number, elapsed: number): RunItem[] {
    const until = Math.min(index, digest.turns);
    const found: RunItem[] = [];
    for (let turn = 1; turn <= until; turn += 1) found.push(...items[turn].filter(item => turn < index || item.at <= elapsed));
    return found.reverse();
  }

  /**
   * The trace: the newest source and the newest tool stand first, so both are
   * on screen however many lines came after them; every other line follows,
   * newest first. At the verdict its words stand over them.
   */
  function drawTrace(index: number, elapsed: number): void {
    const recorded = recordedBy(index, elapsed);
    const key = `${index === 0 ? 'start' : index === last ? 'end' : 'turn'}|${recorded.length}`;
    if (key === drawnTrace) return;
    drawnTrace = key;
    const first: RunItem[] = [];
    for (const kind of ['report', 'tool'] as const) {
      const newest = recorded.find(item => item.kind === kind);
      if (newest) first.push(newest);
    }
    const focused = traceList.contains(document.activeElement) ? document.activeElement?.closest<HTMLElement>('.lp-line-item')?.dataset.item : undefined;
    const lines: HTMLLIElement[] = [];
    if (index === 0) {
      const line = el('li', 'lp-start');
      const said = el('p', 'lp-start-line', `Both colonies start with the same ${digest.start.people.length} people. Each leader’s decisions make them diverge. The sources and tools they use arrive here.`);
      said.setAttribute('data-text', 'body');
      line.append(said);
      lines.push(line);
    } else if (index === last) {
      const line = el('li', 'lp-end');
      const said = el('p', 'lp-verdict', options.verdict);
      said.setAttribute('data-text', 'body');
      if (options.watchHref) {
        const watch = el('a', 'lp-watch', 'Watch the whole run');
        watch.href = options.watchHref;
        watch.setAttribute('data-lp-demo', 'replay');
        said.append(' ', watch);
      }
      line.append(said);
      lines.push(line);
    }
    lines.push(...[...first, ...recorded.filter(item => !first.includes(item))].map(traceLine));
    const before = new Set(Array.from(traceList.querySelectorAll<HTMLElement>('[data-item]'), line => line.dataset.item));
    const scrolled = traceList.scrollTop;
    traceList.replaceChildren(...lines);
    traceList.scrollTop = scrolled;
    if (!shown.still && before.size) {
      for (const line of lines) if (line.dataset.item && !before.has(line.dataset.item)) line.setAttribute('data-new', '1');
    }
    keepLine(focused ?? lineStop);
    if (focused) traceList.querySelector<HTMLElement>(`[data-item="${focused}"] .lp-line-open`)?.focus({ preventScroll: true });
    for (const view of views) for (const [id, mark] of view.items) mark.hidden = !recorded.some(item => item.id === id);
    views.forEach(keepStop);
  }

  /** The trace is one Tab stop: the line last reached, with its link after it. The arrow keys move between lines. */
  let lineStop = '';
  function keepLine(id: string): void {
    const lines = Array.from(traceList.querySelectorAll<HTMLElement>('.lp-line-item'));
    const stop = lines.find(line => line.dataset.item === id) ?? lines[0];
    lineStop = stop?.dataset.item ?? '';
    for (const line of lines) {
      for (const key of line.querySelectorAll<HTMLElement>('button, a')) key.tabIndex = line === stop ? 0 : -1;
    }
  }
  traceList.addEventListener('keydown', event => {
    const lines = Array.from(traceList.querySelectorAll<HTMLElement>('.lp-line-item'));
    const at = lines.findIndex(line => line.contains(event.target as Node));
    const places: Record<string, number | undefined> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: lines.length - 1 };
    const to = places[event.key];
    if (at === -1 || to === undefined) return;
    event.preventDefault();
    const next = lines[Math.max(0, Math.min(lines.length - 1, to))];
    keepLine(next.dataset.item!);
    next.querySelector<HTMLElement>('.lp-line-open')!.focus({ preventScroll: true });
    // The panel scrolls to the line; the page stays where it is.
    const top = next.offsetTop - traceList.offsetTop;
    if (top < traceList.scrollTop) traceList.scrollTop = top;
    else if (top + next.offsetHeight > traceList.scrollTop + traceList.clientHeight) traceList.scrollTop = top + next.offsetHeight - traceList.clientHeight;
  });
  traceList.addEventListener('focusin', event => {
    const line = (event.target as Element).closest<HTMLElement>('.lp-line-item');
    if (line && line.dataset.item !== lineStop) keepLine(line.dataset.item!);
  });

  // Watch counts the same: a leader's tool by its name however often a department forges it, and a source by its address.
  const toolCount = new Set(digest.frames.flatMap(frame => frame.sides.flatMap((side, index) => side.tools.map(tool => `${index}|${tool.name}`)))).size;
  const sourceCount = new Set(digest.sources.map(source => source.url || source.text)).size;
  // A run with a tool the judge rejected has one more mark to explain.
  if (digest.frames.some(frame => frame.sides.some(side => side.tools.some(tool => !tool.passed)))) {
    const entry = el('span');
    const mark = el('i', 'lp-mark lp-forge');
    mark.setAttribute('data-rejected', '1');
    mark.setAttribute('aria-hidden', 'true');
    entry.append(mark, 'Rejected tool');
    root.querySelector('.lp-key-source')?.before(entry, ' ');
  }

  traceTotals.append(`${toolCount} tools forged · ${sourceCount} sources cited`, el('span', 'lp-trace-size', ` · ${digest.turns} turns · 2 leaders`));

  // --------------------------------------------------------------- the cards

  const card = el('div', 'lp-peek');
  card.hidden = true;
  root.append(card);
  let open: { target: Target; from: HTMLElement | null; pinned: boolean; key: string } | null = null;
  let leaving = 0;
  /** A card about to open under a pointer that rests, and where the pointer was last. */
  let coming = 0;
  let comingKey = '';
  const pointer = { x: -1, y: -1 };
  /** Focus is going back to what a card was opened from: it opens no card again. */
  let returning = false;

  const targetKey = (target: Target): string =>
    target.kind === 'person' ? `p${target.side}-${target.person}` : target.kind === 'tile' ? `t${target.side}-${target.at}` : `i${target.item.id}`;

  const line = (className: string, text: string): HTMLParagraphElement => el('p', className, text);

  /** A card's words for what it is opened on: null once nothing stands there. */
  function cardWords(target: Target): { name: string; parts: HTMLElement[] } | null {
    const { index } = shown;
    if (target.kind === 'person') {
      const found = standing(index, target.side).find(({ person }) => person[0] === target.person);
      if (!found) return null;
      const { person, state } = found;
      const other = leaderOf(target.side === 0 ? 1 : 0).name;
      const mood = digest.moods[person[4]];
      const about = state === 'lost' ? `${departmentName(digest.departments[person[1]])} · died here`
        : [departmentName(digest.departments[person[1]]), mood].filter(Boolean).join(' · ');
      const parts = [line('lp-peek-about', about)];
      const said = index > 0 ? sideOf(index, target.side)?.words.find(([who]) => who === person[0])?.[1] : undefined;
      if (said && state !== 'lost') parts.push(line('lp-peek-words', `“${said}”`));
      if (state === 'alone') parts.push(line('lp-peek-gap', `Alive here, dead in ${other}’s colony`));
      if (state === 'lost') parts.push(line('lp-peek-gap', `Alive in ${other}’s colony`));
      return { name: digest.names[person[0]], parts };
    }
    if (target.kind === 'tile') {
      const field = tilesAt(target.side, index, generationAt(index, shown.elapsed, shown.still));
      const owner = field?.owner[target.at];
      if (!field || !owner) return null;
      const [person, department] = owner.split(':').map(Number);
      const age = Math.min(index, digest.turns) - field.bornTurn[target.at];
      return {
        name: digest.names[person],
        parts: [
          line('lp-peek-about', departmentName(digest.departments[department])),
          line('lp-peek-words', `This tile grew from their mood. ${field.strength[target.at] === NEWEST_STRENGTH ? 'It was born this turn.' : `It is ${age} turn${age === 1 ? '' : 's'} old.`}`),
        ],
      };
    }
    const { item } = target;
    const where = `${leaderOf(item.side).name} · turn ${item.turn}`;
    const tool = toolOf(item);
    if (tool) {
      const verdict = el('p', 'lp-peek-judge');
      verdict.append(...judged(tool.passed, tool.score));
      const parts: HTMLElement[] = [line('lp-peek-about', `${departmentOf(item)} · ${where}`), verdict];
      if (tool.reason) parts.push(line('lp-peek-words', tool.reason));
      if (tool.about) parts.push(line('lp-peek-words', tool.about));
      const fields = el('div', 'lp-peek-fields');
      for (const [name, list] of [['Takes', tool.inputs], ['Gives', tool.outputs]] as const) {
        if (!list.length) continue;
        const column = el('div');
        const named = el('ul');
        named.append(...list.map(field => el('li', '', field)));
        column.append(line('lp-peek-about', name), named);
        fields.append(column);
      }
      if (fields.children.length) parts.push(fields);
      return { name: tool.name, parts };
    }
    if (item.kind === 'report') {
      const list = el('ul', 'lp-peek-sources');
      for (const source of reportSources(item)) {
        const entry = el('li');
        entry.append(el('span', '', `${source.text} `));
        if (source.url) entry.append(sourceLink(source.url, 'lp-peek-link'));
        list.append(entry);
      }
      return { name: citedWords(item), parts: [line('lp-peek-about', where), list] };
    }
    const now = digest.frames[item.turn - 1].sides[item.side];
    return item.kind === 'decision'
      ? { name: `${leaderOf(item.side).name} decided`, parts: [line('lp-peek-about', `${outcomeWords(now.outcome)} Turn ${item.turn}`), line('lp-peek-words', now.decision)] }
      : { name: now.event, parts: [line('lp-peek-about', `${where} · ${now.emergent ? 'written by the event director' : 'from the scenario'}`)] };
  }

  /** Marks what a card is about, on the field and in the trace alike. */
  function light(id: string | null): void {
    for (const lit of root.querySelectorAll('[data-lit]')) lit.removeAttribute('data-lit');
    if (id) for (const twin of root.querySelectorAll(`[data-item="${id}"]`)) twin.setAttribute('data-lit', '1');
  }

  /**
   * Stands the card on its own colony's field, so it never covers the other
   * colony, the figures or the words over the field: beside what it was opened
   * on where the column has room, else over it or under it, else at the end of
   * the field further from it. A trace line's card stands by the mark the line
   * lights. A card that the window would cut there (a short window scrolled to
   * the trace), and every card on a phone, stands over or under what it was
   * opened on.
   */
  function placeCard(target: Target, from: HTMLElement | null, anchor: DOMRect): void {
    const frame = root.getBoundingClientRect();
    const header = document.querySelector('.sh-bar')?.getBoundingClientRect().bottom ?? 0;
    const side = target.kind === 'item' ? target.item.side : target.side;
    const column = views[side].card.getBoundingClientRect();
    const field = views[side].field.getBoundingClientRect();
    const columns = views.every(view => view.card.getClientRects().length > 0);
    const room = columns ? column.width : frame.width;
    card.style.width = `${Math.min(target.kind === 'item' ? 588 : 360, room)}px`;
    card.style.maxHeight = columns ? `${Math.round(Math.max(field.height, 200))}px` : '';
    const { offsetWidth: w, offsetHeight: h } = card;
    const put = (left: number, top: number): void => {
      card.style.transform = `translate(${Math.round(left - frame.left)}px, ${Math.round(top - frame.top)}px)`;
    };
    if (columns) {
      const mark = target.kind === 'item' ? views[side].items.get(target.item.id) : undefined;
      const at = mark && !mark.hidden ? mark.getBoundingClientRect() : anchor;
      const middle = at.top + at.height / 2;
      const level = Math.max(field.top, Math.min(field.bottom - h, middle - h / 2));
      const across = Math.max(column.left, Math.min(column.right - w, at.left + at.width / 2 - w / 2));
      const spots: Array<[fits: boolean, left: number, top: number]> = [
        [at.right + 10 + w <= column.right, at.right + 10, level],
        [at.left - 10 - w >= column.left, at.left - 10 - w, level],
        [at.top - 8 - h >= field.top, across, at.top - 8 - h],
        [at.bottom + 8 >= field.top && at.bottom + 8 + h <= field.bottom, across, at.bottom + 8],
        [true, across, middle < field.top + field.height / 2 ? Math.max(field.top, field.bottom - h) : field.top],
      ];
      const [, left, top] = spots.find(([fits]) => fits)!;
      if (top >= header && top + h <= window.innerHeight) return put(left, top);
    }
    const left = Math.max(frame.left, Math.min(frame.right - w, anchor.left + Math.min(anchor.width, w) / 2 - w / 2));
    const over = anchor.top - h - 8;
    const under = anchor.bottom + 8;
    put(left, over >= header + 4 || under + h > window.innerHeight ? Math.max(over, header + 4) : under);
  }

  /** The box a card stands beside: the mark, the line, or a tile's own square. */
  function anchorOf(target: Target, from: HTMLElement | null): DOMRect | null {
    if (target.kind !== 'tile') return from?.isConnected && from.getClientRects().length ? from.getBoundingClientRect() : null;
    if (!layout) return null;
    const box = views[target.side].field.getBoundingClientRect();
    const { w, h, cols, rows } = layout;
    return new DOMRect(box.left + ((target.at % cols) * w) / cols, box.top + (Math.floor(target.at / cols) * h) / rows, w / cols, h / rows);
  }

  function openCard(target: Target, from: HTMLElement | null, pinned: boolean): void {
    window.clearTimeout(leaving);
    window.clearTimeout(coming);
    comingKey = '';
    const key = targetKey(target);
    const said = cardWords(target);
    const anchor = anchorOf(target, from);
    if (!said || !anchor) return closeCard(false);
    const wasHeld = open !== null && (open.pinned || open.target.kind !== 'tile');
    open = { target, from, pinned, key };
    const isTool = target.kind === 'item' && target.item.kind === 'tool';
    const name = el('p', isTool ? 'lp-peek-name lp-peek-tool' : 'lp-peek-name');
    name.append(isTool ? codeName(said.name) : said.name);
    name.id = 'lp-peek-name';
    card.replaceChildren(name, ...said.parts);
    card.toggleAttribute('data-pinned', pinned);
    if (pinned) {
      card.setAttribute('role', 'dialog');
      card.setAttribute('aria-labelledby', 'lp-peek-name');
      const close = el('button', 'lp-peek-close');
      close.type = 'button';
      close.setAttribute('aria-label', 'Close');
      close.append(el('span', '', '×'));
      close.addEventListener('click', () => closeCard(true));
      card.append(close);
    } else {
      card.removeAttribute('role');
      card.removeAttribute('aria-labelledby');
    }
    card.hidden = false;
    placeCard(target, from, anchor);
    light(target.kind === 'item' ? target.item.id : null);
    // A tile's card follows the pointer over a field that goes on playing; every other card is read with the run held.
    const holds = pinned || target.kind !== 'tile';
    if (holds !== wasHeld) options.onHold(holds);
  }

  /** Closes the card. One that goes because the pointer left leaves the card the pointer is coming to on its way. */
  function closeCard(returnFocus: boolean, left = false): void {
    window.clearTimeout(leaving);
    if (!left) {
      window.clearTimeout(coming);
      comingKey = '';
    }
    if (!open) return;
    const { from, pinned, target } = open;
    open = null;
    card.hidden = true;
    light(null);
    if (returnFocus && pinned && from?.isConnected) {
      returning = true;
      from.focus({ preventScroll: true });
      returning = false;
    }
    if (pinned || target.kind !== 'tile') options.onHold(false);
  }

  function pin(target: Target, from: HTMLElement | null): void {
    if (open?.pinned && open.key === targetKey(target)) return closeCard(true);
    openCard(target, from, true);
    if (!open) return;
    // The card's links and its close key come next from the keyboard.
    if (target.kind !== 'tile') card.querySelector<HTMLElement>('.lp-peek-close')?.focus({ preventScroll: true });
    if (target.kind === 'person') options.onOpen('person');
    else if (target.kind === 'item' && target.item.kind === 'tool') options.onOpen('tool');
    else if (target.kind === 'item' && target.item.kind === 'report') options.onOpen('source');
  }

  /** What a mark or a trace line stands for. */
  function targetOf(node: Element | null): { target: Target; from: HTMLElement } | null {
    const mark = node?.closest<HTMLElement>('.lp-person');
    if (mark) {
      const side = views[0].marks.contains(mark) ? 0 : 1;
      return { target: { kind: 'person', side, person: Number(mark.dataset.person) }, from: mark };
    }
    const holder = node?.closest<HTMLElement>('[data-item]');
    if (!holder || node?.closest('[data-run-link]')) return null;
    const item = items.flat().find(candidate => candidate.id === holder.dataset.item);
    const from = holder.matches('button') ? holder : holder.querySelector<HTMLElement>('.lp-line-open');
    return item && from ? { target: { kind: 'item', item }, from } : null;
  }

  /** The lit tile under a pointer on the field, where no mark stands. */
  function tileUnder(event: MouseEvent): Target | null {
    const field = (event.target as Element | null)?.closest<HTMLElement>('.lp-colony');
    if (!field || !layout) return null;
    const side = views[0].field === field ? 0 : 1;
    const box = field.getBoundingClientRect();
    const col = Math.floor(((event.clientX - box.left) / box.width) * layout.cols);
    const row = Math.floor(((event.clientY - box.top) / box.height) * layout.rows);
    if (col < 0 || row < 0 || col >= layout.cols || row >= layout.rows) return null;
    const at = row * layout.cols + col;
    const lit = tilesAt(side, shown.index, generationAt(shown.index, shown.elapsed, shown.still))?.strength[at];
    return lit ? { kind: 'tile', side, at } : null;
  }

  const leaveSoon = (): void => {
    window.clearTimeout(coming);
    comingKey = '';
    window.clearTimeout(leaving);
    if (open && !open.pinned) leaving = window.setTimeout(() => closeCard(false, true), 140);
  };

  root.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || open?.pinned) return;
    // A page that moves under a resting pointer is no one pointing.
    if (event.clientX === pointer.x && event.clientY === pointer.y) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    const node = event.target as Element | null;
    if (card.contains(node)) return window.clearTimeout(leaving);
    const found = targetOf(node);
    const target = found?.target ?? tileUnder(event);
    if (!target) return leaveSoon();
    const key = targetKey(target);
    if (open?.key === key) return window.clearTimeout(leaving);
    if (comingKey === key) return;
    leaveSoon();
    // A mark opens at once; a line of words and a tile once the pointer rests on them.
    comingKey = key;
    coming = window.setTimeout(() => openCard(target, found?.from ?? null, false), target.kind === 'tile' ? 260 : found!.from.matches('.lp-mark') ? 40 : 160);
  });
  root.addEventListener('pointerleave', leaveSoon);
  root.addEventListener('focusin', event => {
    const node = event.target as HTMLElement;
    if (returning || open?.pinned || !node.matches(':focus-visible')) return;
    const found = targetOf(node);
    if (found) openCard(found.target, found.from, false);
    else if (!card.contains(node)) closeCard(false);
  });
  root.addEventListener('focusout', event => {
    if (open && !open.pinned && !root.contains(event.relatedTarget as Node | null)) closeCard(false);
  });
  root.addEventListener('click', event => {
    const node = event.target as Element | null;
    if (node?.closest('[data-run-link]')) options.onOpen('link');
    if (card.contains(node)) return;
    const found = targetOf(node);
    if (found) return pin(found.target, found.from);
    const tile = tileUnder(event);
    if (tile) pin(tile, null);
  });
  document.addEventListener('pointerdown', event => {
    const node = event.target as Element | null;
    // A press on another mark or line moves the card there (the click above).
    if (open?.pinned && !card.contains(node) && !(node && root.contains(node) && targetOf(node))) closeCard(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !open) return;
    event.preventDefault();
    closeCard(true);
  });

  // The arrow keys move between a field's marks, to the nearest that way.
  for (const view of views) {
    view.marks.addEventListener('keydown', event => {
      const way = ARROWS[event.key];
      const from = (event.target as Element).closest<HTMLButtonElement>('.lp-mark');
      if (!way || !from) return;
      event.preventDefault();
      const spot = (mark: HTMLElement) => ({ x: parseFloat(mark.style.getPropertyValue('--x')), y: parseFloat(mark.style.getPropertyValue('--y')) });
      const here = spot(from);
      let next: HTMLButtonElement | null = null;
      let least = Infinity;
      for (const mark of reachable(view)) {
        const there = spot(mark);
        const along = (there.x - here.x) * way[0] + (there.y - here.y) * way[1];
        const aside = Math.abs((there.x - here.x) * way[1]) + Math.abs((there.y - here.y) * way[0]);
        if (mark === from || along <= 1) continue;
        const away = along + aside * 2;
        if (away < least) {
          least = away;
          next = mark;
        }
      }
      if (!next) return;
      view.stop = next;
      keepStop(view);
      next.focus({ preventScroll: true });
    });
    view.marks.addEventListener('focusin', event => {
      const mark = (event.target as Element).closest<HTMLButtonElement>('.lp-mark');
      if (!mark) return;
      view.stop = mark;
      keepStop(view);
    });
  }

  // --------------------------------------------------------------- the moment

  function draw(whole: boolean): void {
    if (!layout) {
      relayout();
      if (!layout) return;
    }
    const { index, elapsed, still } = shown;
    const moment = still ? holdOf(index) : elapsed;
    const fresh = whole || index !== drawnFrame;
    if (fresh) {
      closeCard(false);
      for (const side of SIDES) {
        drawEvent(views[side], index, side);
        drawPeople(index, side, still);
        drawItems(index, side);
        drawNames(index, side);
      }
      drawnTrace = '';
      drawnTiles = '';
      drawnFrame = index;
    }
    if (fresh || counting) for (const side of SIDES) drawGauges(index, side, elapsed, still, fresh);
    counting = !still && elapsed < COUNT_MS;
    drawTrace(index, moment);

    const generation = generationAt(index, elapsed, still);
    const since = elapsed % GENERATION_MS;
    const part = still || index === last ? 1 : easeOut(since / TILE_FADE_MS);
    const tiles = `${index}|${generation}|${part}`;
    if (tiles === drawnTiles) return;
    drawnTiles = tiles;
    for (const side of SIDES) {
      const now = tilesAt(side, index, generation)!;
      const before = generation > 0 ? tilesAt(side, index, generation - 1) : index > 0 ? tilesAt(side, index - 1, GENERATIONS_PER_TURN) : null;
      drawTiles(side, now, part < 1 ? before : null, part);
    }
    sides.setAttribute('data-generation', `${Math.min(index, digest.turns)}.${generation}`);
    // A tile's card says what its tile is now, and goes with it.
    if (open?.target.kind === 'tile') openCard(open.target, null, open.pinned);
  }

  function holdOf(index: number): number {
    return index === 0 ? START_MS : TURN_MS;
  }

  if (typeof ResizeObserver === 'function') new ResizeObserver(relayout).observe(sides);
  else window.addEventListener('resize', relayout);
  // A name's width is its own face's: the names are placed again once the fonts are in.
  if (document.fonts && document.fonts.status !== 'loaded') void document.fonts.ready.then(() => { if (layout) draw(true); });
  // A field's tiles take the look's own colour: they are painted again when the look changes.
  document.addEventListener('paracosm:look', () => {
    drawnTiles = '';
    if (layout) draw(false);
  });
  // The trace is one region of the page, named by its heading.
  trace.hidden = false;

  return {
    show(index, elapsed, still) {
      shown = { index, elapsed, still };
      const motion = still ? 'still' : 'play';
      if (stage.getAttribute('data-motion') !== motion) stage.setAttribute('data-motion', motion);
      draw(false);
    },
    holdOf,
  };
}
