/**
 * A run of 3 to 300 leaders on Watch: every colony as a small field beside the
 * one a reader has chosen. The small fields share one neutral colour; the
 * chosen leader's takes the amber and a second one set beside it the teal, as
 * their large fields do. Each shows one figure, and the grid sorts by it.
 *
 * Every leader has its place in the grid, and only the fields in view are
 * drawn. The grid is one Tab stop with its own arrow keys.
 *
 * Visualization sets the same leaders as a ranked list (`look="list"`): a row
 * a leader, with its rank, its name, a bar and its figure, in a column that
 * scrolls inside itself beside the two chosen leaders' fields. On a phone the
 * list folds behind a Leaders key (`folds`), and a leader picked from it folds
 * it again. The key may stand elsewhere (`LeadersKey`, in the shown field's
 * head on Visualization), its list then opened and folded by its owner.
 *
 * @module paracosm/dashboard/sim/CohortFields
 */
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { GameState } from '../../hooks/useGameState';
import type { ScenarioHeaderMetric } from '../../hooks/useScenario';
import { formatHeaderMetric } from '../layout/StatsBar.helpers';
import { AiWritten } from '../shared/AiWritten';
import { drawTileField, GENERATION_MS } from '../viz/grid/fieldTiles';
import { GENERATIONS_PER_TURN, tileFieldAt } from '../viz/grid/golAges';
import { createFieldCrowd } from '../viz/grid/fieldCrowd';
import { REDUCED_MOTION_QUERY, useMediaQuery } from '../viz/grid/useMediaQuery';
import type { TurnSnapshot } from '../viz/viz-types';
import { figureLabel } from './pair-figures';
import { useTurnClock } from './turnClock';
import styles from './CohortFields.module.scss';

/** The side of a small field's tile, in pixels, and how often the small fields step at 1x. */
const SMALL_TILE = 12;
const STEP_MS = 2 * GENERATION_MS;
/** A run of more leaders than this has a field to find one by name. */
const FIND_FROM = 12;

/** No turn drawn yet. */
const NO_TURNS: readonly TurnSnapshot[] = [];

/** The generation every small field draws, which a field reads only while it is in view. */
interface Beat {
  get: () => number;
  set: (generation: number) => void;
  subscribe: (changed: () => void) => () => void;
}

function createBeat(): Beat {
  let generation = GENERATIONS_PER_TURN;
  const fields = new Set<() => void>();
  return {
    get: () => generation,
    set: next => {
      if (next === generation) return;
      generation = next;
      for (const changed of fields) changed();
    },
    subscribe: changed => {
      fields.add(changed);
      return () => { fields.delete(changed); };
    },
  };
}
const atRest = () => GENERATIONS_PER_TURN;
const unheard = () => () => {};

/** One leader's reading of a figure at a turn, or at its latest turn before it. */
function readingAt(state: GameState, id: string, metric: string, turn: number): number | undefined {
  const done = state.actors[id]?.events.findLast(event => event.type === 'turn_done' && event.turn !== undefined && event.turn <= turn);
  const value = (done?.data.metrics as Record<string, unknown> | undefined)?.[metric];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

interface CellProps {
  slot: number;
  name: string;
  authored: boolean;
  history: readonly TurnSnapshot[];
  /** Every turn the leader has recorded, which lays the colony's people out. */
  recorded: readonly TurnSnapshot[];
  beat: Beat;
  figure: string;
  figureName: string;
  /** Chosen, set beside the chosen one, or neither. */
  tone: 'a' | 'b' | 'n';
  stop: boolean;
  scroller: RefObject<HTMLElement | null>;
  look: number;
  onChoose: (slot: number) => void;
  onBeside: (slot: number) => void;
  onStop: (slot: number) => void;
}

const CohortField = memo(function CohortField({ slot, name, authored, history, recorded, beat, figure, figureName, tone, stop, scroller, look, onChoose, onBeside, onStop }: CellProps) {
  const cell = useRef<HTMLLIElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const generation = useSyncExternalStore(near ? beat.subscribe : unheard, near ? beat.get : atRest, atRest);
  useEffect(() => {
    if (!cell.current) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(entries => { for (const entry of entries) setNear(entry.isIntersecting); },
      { root: scroller.current, rootMargin: '120px' });
    observer.observe(cell.current);
    return () => observer.disconnect();
  }, [scroller]);

  const crowd = useMemo(() => near ? createFieldCrowd([recorded])[0] : null, [near, recorded]);
  useLayoutEffect(() => {
    const layer = canvas.current;
    const ctx = layer?.getContext('2d');
    if (!crowd || !layer || !ctx) return;
    const [w, h] = [layer.clientWidth, layer.clientHeight];
    if (w === 0 || h === 0) return;
    const density = Math.min(2, window.devicePixelRatio || 1);
    if (layer.width !== Math.round(w * density) || layer.height !== Math.round(h * density)) {
      layer.width = Math.round(w * density);
      layer.height = Math.round(h * density);
    }
    ctx.setTransform(density, 0, 0, density, 0, 0);
    const style = getComputedStyle(layer);
    const size = { w, h };
    const grid = { cols: Math.max(6, Math.round(w / SMALL_TILE)), rows: Math.max(4, Math.round(h / SMALL_TILE)) };
    const field = tileFieldAt(history, turn => crowd.placesAt(turn, size, grid), size, grid, generation);
    drawTileField(ctx, field, size, { tile: style.getPropertyValue('--field-tile').trim(), ground: style.getPropertyValue('--field-ground').trim() });
    // The people as points: too small a field for rings.
    const shown = history.at(-1);
    const places = shown && crowd.placesAt(shown, size, grid);
    ctx.fillStyle = style.getPropertyValue('--field-ink').trim();
    for (const { x, y } of shown?.cells.flatMap(person => person.alive ? places?.get(person.agentId) ?? [] : []) ?? []) {
      ctx.beginPath();
      ctx.arc(x, y, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, [crowd, history, generation, tone, look]);

  return (
    <li ref={cell} className={styles.cell} data-tone={tone} aria-label={`Living swarm grid for actor ${slot + 1}: ${name}`}>
      <button type="button" className={styles.choose} data-cohort-key={slot} tabIndex={stop ? 0 : -1} aria-pressed={tone === 'a'}
        onFocus={() => onStop(slot)} onClick={() => onChoose(slot)}>
        <span className={styles.field}>{near && <canvas ref={canvas} aria-hidden="true" />}</span>
        <span className={styles.name}><AiWritten authored={authored}>{name}</AiWritten></span>
        <span className={styles.figure}><span className="sr-only">{figureName} </span>{figure}</span>
      </button>
      {tone !== 'a' && near && <button type="button" className={styles.beside} tabIndex={stop ? 0 : -1} aria-pressed={tone === 'b'}
        title={tone === 'b' ? 'Take away' : 'Set beside the chosen leader'} aria-label={tone === 'b' ? `Take ${name} away` : `Set ${name} beside the chosen leader`}
        onClick={() => onBeside(slot)}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d={tone === 'b' ? 'M2 7h10' : 'M2 7h10M7 2v10'} /></svg>
      </button>}
    </li>
  );
});

/** How a phone's Leaders list opens when its key stands outside the list (`LeadersKey`). */
export interface LeadersFold {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The list's id, which the key names as what it opens. */
  id: string;
}

/** The key a phone's Leaders list folds behind: "Leaders", how many, the chosen one's name, and open or shut. */
export function LeadersKey({ count, chosen, open, controls, onToggle }: {
  count: number;
  chosen: string;
  open: boolean;
  /** The list's id. */
  controls: string;
  onToggle: () => void;
}) {
  return (
    <button type="button" className={styles.fold} aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      <span>Leaders</span>
      <span className={styles.foldChosen}>{count} · {chosen}</span>
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d={open ? 'M3 9l4-4 4 4' : 'M3 5l4 4 4-4'} /></svg>
    </button>
  );
}

/** One leader's row of Visualization's ranked list. */
const LeaderRow = memo(function LeaderRow({ slot, rank, name, authored, figure, figureName, share, tone, pin, stop, onChoose, onBeside, onStop }: {
  slot: number;
  rank: number;
  name: string;
  authored: boolean;
  figure: string;
  figureName: string;
  /** The figure's share of the largest one shown, from 0 to 1, for its bar. */
  share: number;
  tone: 'a' | 'b' | 'n';
  /** A leader on screen held in the list's view: the one higher in the list holds above the other. */
  pin?: 'first' | 'second';
  stop: boolean;
  onChoose: (slot: number) => void;
  onBeside: (slot: number) => void;
  onStop: (slot: number) => void;
}) {
  return (
    <li className={styles.row} data-leader={slot + 1} data-tone={tone} data-pin={pin} aria-label={`Leader ${slot + 1}: ${name}`}>
      {/* Word spaces between the parts, which the grid leaves out, so the row's words read apart. */}
      <span className={styles.rank} aria-hidden="true">{rank}</span>{' '}
      <button type="button" className={styles.rowChoose} data-cohort-key={slot} tabIndex={stop ? 0 : -1} aria-pressed={tone === 'a'}
        onFocus={() => onStop(slot)} onClick={() => onChoose(slot)}>
        <span className={styles.name}><AiWritten authored={authored}>{name}</AiWritten></span>{' '}
        <span className={styles.bar} aria-hidden="true"><span style={{ inlineSize: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }} /></span>{' '}
        <span className={styles.figure}><span className="sr-only">{figureName} </span><span data-figure-value="">{figure}</span></span>
      </button>{' '}
      {tone !== 'a' && <button type="button" className={styles.rowBeside} tabIndex={stop ? 0 : -1} aria-pressed={tone === 'b'}
        title={tone === 'b' ? 'Take away' : 'Set beside the chosen leader'} aria-label={tone === 'b' ? `Take ${name} away` : `Set ${name} beside the chosen leader`}
        onClick={() => onBeside(slot)}>
        <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" focusable="false"><path d={tone === 'b' ? 'M2 7h10' : 'M2 7h10M7 2v10'} /></svg>
      </button>}
    </li>
  );
});

export function CohortFields({ state, snapshots, turn, slots, metrics, running, speed, onChoose, onBeside, children, look = 'fields', folds = false }: {
  state: GameState;
  snapshots: Record<string, TurnSnapshot[]>;
  turn: number;
  /** The chosen leader's place in launch order, then the second one's when there is one. */
  slots: readonly number[];
  /** The figures the run's scenario names. */
  metrics: readonly ScenarioHeaderMetric[];
  running: boolean;
  speed: number;
  onChoose: (slot: number) => void;
  /** Sets a leader beside the chosen one, or takes the one that is there away. */
  onBeside: (slot: number) => void;
  /** The chosen leaders' own stage. */
  children: ReactNode;
  /** Small fields (Watch), or a ranked list of rows (Visualization). */
  look?: 'fields' | 'list';
  /**
   * The list folds behind a Leaders key, as on a phone: the list's own key, or
   * one its owner sets elsewhere with the list's open state.
   */
  folds?: boolean | LeadersFold;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const id = useId();
  const outside = typeof folds === 'object' ? folds : null;
  const open = outside ? outside.open : ownOpen;
  const setOpen = outside ? outside.onOpenChange : setOwnOpen;
  const listId = outside ? outside.id : `${id}-leaders`;
  const list = useRef<HTMLUListElement>(null);
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  const [metricId, setMetricId] = useState<string>();
  const [highestFirst, setHighestFirst] = useState(true);
  const [find, setFind] = useState('');
  const [stop, setStop] = useState<number | null>(null);
  const metric = metrics.find(one => one.id === metricId) ?? metrics.find(one => one.id === 'morale') ?? metrics[0];

  // Every small field steps on one beat: the turn as it ends where nothing plays.
  const clock = useTurnClock(`fields:${turn}`, running && !reduced, speed);
  const [beat] = useState(createBeat);
  useLayoutEffect(() => {
    // A turn held on screen, as while a live run works on the next, plays on for one turn's length more.
    const read = () => beat.set(clock.hasRun() && !reduced
      ? Math.min(2 * GENERATIONS_PER_TURN, Math.floor(clock.elapsed() / GENERATION_MS)) : GENERATIONS_PER_TURN);
    read();
    if (!clock.running) return;
    const timer = window.setInterval(() => { if (!document.hidden) read(); }, STEP_MS / clock.speed);
    return () => window.clearInterval(timer);
  }, [beat, clock, reduced]);

  const [lookTick, setLookTick] = useState(0);
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => setLookTick(n => n + 1));
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  // A leader's turns up to the one on screen, the same list until that leader records more or the turn changes.
  const historyOf = useMemo(() => {
    const held = new WeakMap<readonly TurnSnapshot[], readonly TurnSnapshot[]>();
    return (recorded: readonly TurnSnapshot[] | undefined): readonly TurnSnapshot[] => {
      if (!recorded) return NO_TURNS;
      const known = held.get(recorded) ?? recorded.filter(snapshot => snapshot.turn <= turn);
      held.set(recorded, known);
      return known;
    };
  }, [turn]);
  const readings = useMemo(() => state.actorIds.map((actor, slot) => ({
    actor, slot,
    name: state.actors[actor]?.leader?.name ?? actor,
    authored: state.actors[actor]?.leader?.aiAuthorship?.fields.includes('name') === true,
    value: metric ? readingAt(state, actor, metric.id, turn) : undefined,
  })), [state, metric, turn]);
  const shown = useMemo(() => {
    const wanted = find.trim().toLowerCase();
    const sign = highestFirst ? -1 : 1;
    return readings.filter(one => !wanted || one.name.toLowerCase().includes(wanted)).sort((a, b) => {
      if (a.value === undefined || b.value === undefined) return Number(a.value === undefined) - Number(b.value === undefined) || a.slot - b.slot;
      return sign * (a.value - b.value) || a.slot - b.slot;
    });
  }, [readings, find, highestFirst]);
  const at = shown.some(one => one.slot === stop) ? stop : shown.some(one => one.slot === slots[0]) ? slots[0] : shown[0]?.slot;
  const largest = Math.max(0, ...shown.map(one => Math.abs(one.value ?? 0)));
  const chosenName = readings.find(one => one.slot === slots[0])?.name ?? '';
  // The leaders on screen as the list orders them: the higher of the two holds above the other at either end of its view.
  const pinnedFirst = shown.findIndex(one => one.slot === slots[0] || one.slot === slots[1]);

  function move(event: KeyboardEvent<HTMLUListElement>) {
    const keys = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-cohort-key]') ?? []);
    const from = keys.findIndex(key => key.contains(document.activeElement));
    if (from < 0) return;
    const top = keys[0].getBoundingClientRect().top;
    const across = Math.max(1, keys.findIndex(key => Math.abs(key.getBoundingClientRect().top - top) > 4));
    const to = event.key === 'ArrowRight' ? from + 1 : event.key === 'ArrowLeft' ? from - 1
      : event.key === 'ArrowDown' ? from + across : event.key === 'ArrowUp' ? from - across
        : event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : NaN;
    if (Number.isNaN(to)) return;
    event.preventDefault();
    keys[Math.max(0, Math.min(keys.length - 1, to))].focus();
  }

  return (
    <div className={styles.cohort} data-beside={slots.length > 1 || undefined} data-look={look} data-folds={folds ? '' : undefined}>
      {folds && !outside && <LeadersKey count={state.actorIds.length} chosen={chosenName} open={open} controls={listId} onToggle={() => setOpen(!open)} />}
      <section id={listId} className={styles.fields} aria-label={`${state.actorIds.length} leaders`} hidden={Boolean(folds) && !open}>
        <div className={styles.tools}>
          {metric && <span className={styles.show}>
            <label htmlFor={`${id}-figure`}>Show</label>
            <select id={`${id}-figure`} value={metric.id} onChange={event => setMetricId(event.target.value)}>
              {metrics.map(one => <option key={one.id} value={one.id}>{figureLabel(one)}</option>)}
            </select>
          </span>}
          <button type="button" className={styles.order} onClick={() => setHighestFirst(!highestFirst)}>
            <span className={styles.orderWords}>{highestFirst ? 'Highest first' : 'Lowest first'}</span><span aria-hidden="true">{highestFirst ? ' ↓' : ' ↑'}</span>
          </button>
          {state.actorIds.length > FIND_FROM && <input type="search" className={styles.find} value={find} placeholder="Find a leader"
            aria-label="Find a leader" onChange={event => setFind(event.target.value)} />}
        </div>
        {look === 'list' ? <ul ref={list} className={styles.rows} data-testid="leader-list" onKeyDown={move}>
          {shown.map((one, index) => <LeaderRow key={one.actor} slot={one.slot} rank={index + 1} name={one.name} authored={one.authored}
            pin={one.slot === slots[0] || one.slot === slots[1] ? (index === pinnedFirst ? 'first' : 'second') : undefined}
            figure={metric ? one.value === undefined ? 'n/a' : `${formatHeaderMetric(one.value, metric)}` : ''}
            figureName={metric ? figureLabel(metric) : ''} share={largest > 0 ? Math.abs(one.value ?? 0) / largest : 0}
            tone={one.slot === slots[0] ? 'a' : one.slot === slots[1] ? 'b' : 'n'} stop={one.slot === at}
            onChoose={slot => { onChoose(slot); setOpen(false); }} onBeside={onBeside} onStop={setStop} />)}
          {shown.length === 0 && <li className={styles.none}>No leader of this run has that name.</li>}
        </ul> : <ul ref={list} className={styles.list} data-testid="watch-grid-track" onKeyDown={move}>
          {shown.map(one => <CohortField key={one.actor} slot={one.slot} name={one.name} authored={one.authored}
            history={historyOf(snapshots[one.actor])} recorded={snapshots[one.actor] ?? NO_TURNS} beat={beat}
            figure={metric ? one.value === undefined ? 'n/a' : `${formatHeaderMetric(one.value, metric)}` : ''}
            figureName={metric ? figureLabel(metric) : ''}
            tone={one.slot === slots[0] ? 'a' : one.slot === slots[1] ? 'b' : 'n'} stop={one.slot === at} scroller={list} look={lookTick}
            onChoose={onChoose} onBeside={onBeside} onStop={setStop} />)}
          {shown.length === 0 && <li className={styles.none}>No leader of this run has that name.</li>}
        </ul>}
      </section>
      {children}
    </div>
  );
}
