/**
 * What Watch's fields and trace share: the run's lines as they come through
 * the turn on screen, the marks they leave on each field, what a person points
 * at, and the card they pin. The fields (WatchGridPanels.tsx) and the trace
 * (TracePanel.tsx) draw it; the Watch page holds it, so a turn that comes on
 * keeps the trace, its place and the pinned card.
 *
 * @module paracosm/dashboard/sim/useRunView
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { sendEvent } from '../../analytics/send';
import type { GameState } from '../../hooks/useGameState';
import type { RunPlayhead } from '../../hooks/useRunPlayhead';
import { createWatchPinHref, watchPinFromHref } from '../../tab-routing';
import { ChatLinksContext, TalkWithLink } from '../chat/TalkWithLink';
import type { LinkOrigin } from '../chat/chatEvents';
import { ClickPopover } from '../viz/grid/ClickPopover';
import type { FieldMark } from '../viz/grid/fieldMarks';
import { createFieldCrowd, type ColonyCrowd } from '../viz/grid/fieldCrowd';
import type { RunField, RunFieldCard } from '../viz/grid/LivingSwarmGrid';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import type { CellSnapshot, TurnSnapshot } from '../viz/viz-types';
import { departmentName, sourceHost, traceLines, verdictWords, type SourceLine, type TraceLine } from './trace';
import { TraceCard } from './TraceCard';
import { useArrivals, useStripLine, useTurnClock } from './turnClock';
import { colonyHistory } from './watch-grid.helpers';
import styles from './Trace.module.scss';

/** The kinds of card a pointer has opened this visit: each is counted once. */
const hoveredKinds = new Set<string>();

interface Pin { id: string; focus: boolean }

export interface RunView {
  /** The lines that have come, oldest first. */
  lines: readonly TraceLine[];
  /** The turn on screen plays, so new lines are arriving. */
  arriving: boolean;
  /** How many lines the turn on screen has in all, those still to come included. */
  ofTurn: number;
  /** How many lines the whole run has, every turn's included. */
  ofRun: number;
  /** The line a phone's strip shows while the turn plays; undefined without the strip, and on a turn with no lines. */
  stripLine: TraceLine | undefined;
  lit: ReadonlySet<string>;
  point: (id: string | null) => void;
  /** Pins a line's card from the trace. */
  pinLine: (id: string, opener: HTMLElement, byKeyboard: boolean) => void;
  /** One colony's field: its marks, its cards and its tiles' pace. */
  fieldOf: (place: number) => RunField;
  /** Where each colony's people stand, and who is named. */
  crowd: readonly ColonyCrowd[];
  /** The judge turned down one of the run's tools. */
  anyRejected: boolean;
  /** The pinned card, for the trace's head. */
  card: ReactNode;
}

/** What a pin's id names: "tool:1:2:0:medical:…" names a tool. */
const kindOf = (id: string): string => id.slice(0, id.indexOf(':'));
const personPin = (slot: number, agentId: string) => `person:${slot + 1}:${agentId}`;

/** A person a pin names: the colony's place in launch order and the person's id. */
function personOf(pin: string): { slot: number; agentId: string } | null {
  const match = /^person:(\d+):(.+)$/.exec(pin);
  return match ? { slot: Number(match[1]) - 1, agentId: match[2] } : null;
}

/** The leader a pin belongs to, by its place in launch order; null for no pin. */
export function slotOfPin(pin: string | null): number | null {
  const match = pin && /^[a-z]+:(\d+):/.exec(pin);
  return match ? Number(match[1]) - 1 : null;
}

/** What each person said, by leader, turn and person: the quotes of the run's agent_reactions events. */
function quotesOf(state: GameState): Map<string, Map<number, Map<string, string>>> {
  const quotes = new Map<string, Map<number, Map<string, string>>>();
  for (const leader of state.actorIds) {
    const turns = new Map<number, Map<string, string>>();
    for (const event of state.actors[leader]?.events ?? []) {
      if (event.type !== 'agent_reactions' || typeof event.turn !== 'number' || !Array.isArray(event.data.reactions)) continue;
      const said = turns.get(event.turn) ?? new Map<string, string>();
      for (const reaction of event.data.reactions as Array<{ agentId?: unknown; name?: unknown; quote?: unknown }>) {
        const person = typeof reaction.agentId === 'string' ? reaction.agentId : typeof reaction.name === 'string' ? reaction.name : '';
        if (person && typeof reaction.quote === 'string' && reaction.quote.trim()) said.set(person, reaction.quote.trim());
      }
      turns.set(event.turn, said);
    }
    quotes.set(leader, turns);
  }
  return quotes;
}

/** A person's six trait scores, by id or name, as the drilldown reads them. */
type TraitsById = Map<string, { O: number; C: number; E: number; A: number; Em: number; HH: number }>;

export function useRunView({ state, slots, run, playhead, turn, paused, snapshots, start, names, strip = false, sheetIn = 'tabpanel-sim', traits, from = 'watch', embedded = false, links = !embedded }: {
  /** The run, listing the leaders on screen. */
  state: GameState;
  /** Those leaders' places in launch order: 0 and 1 for a pair. */
  slots: readonly number[];
  /** The shown run, which tells one run's pins from the next's; null until one is on the page. */
  run: string | null;
  playhead: RunPlayhead;
  /** The turn on screen; 0 before the first. */
  turn: number;
  paused: boolean;
  /** Each leader's rosters, for a pinned person. */
  snapshots: Record<string, TurnSnapshot[]>;
  /** The colony both leaders start with, where the run recorded it. */
  start?: TurnSnapshot;
  names: readonly string[];
  /** The trace is a phone's strip, which shows one line at a time. */
  strip?: boolean;
  /** The tab whose foot holds the pinned card as a sheet on a phone: Watch's, or Visualization's. */
  sheetIn?: string;
  /** Each person's trait scores, for the pinned person's card. */
  traits?: TraitsById;
  /** The tab the card's Talk with link stands on. */
  from?: LinkOrigin;
  /**
   * A run shown outside Watch and Visualization, as the Library's panel shows
   * one: its pinned card stays out of the address, on a phone it stands in
   * place under the fields rather than as a tab's sheet, and it holds no key
   * to Chat or to the forge view, which read the run on Watch.
   */
  embedded?: boolean;
  /** Its cards keep their keys to Chat and to the forge view: the run's report shows the page's own run. */
  links?: boolean;
}): RunView {
  // Only a pair on the page reads its events: a run of 300 leaders holds tens of thousands.
  const all = useMemo(() => run === null ? [] : traceLines(state, slots), [state, slots, run]);
  const atEnd = playhead.selected === 'end';
  const replaying = playhead.mode === 'replay' && !atEnd;
  // Each Play turn from a card plays its turn afresh, its lines and its tiles from the start, though the turn stays the one on screen.
  const [round, setRound] = useState(0);
  const clock = useTurnClock(`${run ?? ''}:${playhead.selected ?? 0}:${round}`, replaying, playhead.speed);
  const [before, ofTurn] = useMemo(() => {
    const until = all.filter(line => atEnd || line.turn <= turn);
    const first = until.findIndex(line => line.turn === turn);
    return first < 0 || atEnd ? [until, []] : [until.slice(0, first), until.slice(first)];
  }, [all, turn, atEnd]);
  const arrived = useArrivals(ofTurn.length, clock, !atEnd && (replaying || playhead.waitingToPlay));
  const lines = useMemo(() => [...before, ...ofTurn.slice(0, arrived)], [before, ofTurn, arrived]);
  const stripLine = useStripLine(ofTurn, clock, strip, slots.join(','));

  const [pointed, point] = useState<string | null>(null);
  const [pinned, setPinned] = useState<Pin | null>(() => {
    const id = typeof window === 'undefined' || embedded ? null : watchPinFromHref(window.location.href);
    return id ? { id, focus: false } : null;
  });
  // A pin is its run's: another run on the page starts with none. An address's pin waits for its run to come.
  const pinsRun = useRef(run);
  if (run !== null && pinsRun.current !== run) {
    if (pinsRun.current !== null && pinned) setPinned(null);
    pinsRun.current = run;
  }
  // The conversation beside the run opens (chat/useTalkBeside.ts), or is asked for another person: the card on screen,
  // the one that person was asked from included, is put away, still pinned, and is back as the conversation closes, so
  // the run keeps its room meanwhile and a phone's sheet never stands over the panel. A card pinned while it is open shows,
  // until the panel covers the run whole, as on a phone turned upright.
  const talks = useContext(ChatLinksContext)?.beside ?? 0;
  const [putAway, setPutAway] = useState<{ talks: number; pin: Pin | null }>({ talks: 0, pin: null });
  if (putAway.talks !== talks) setPutAway({ talks, pin: talks === 0 ? null : pinned });
  const phone = useMediaQuery('(width < 600px)');
  const aside = talks !== 0 && pinned !== null && (phone || putAway.pin === pinned);
  const opener = useRef<HTMLElement | null>(null);
  const show = useCallback((id: string, from: HTMLElement | null, byKeyboard: boolean) => {
    opener.current = from;
    setPinned({ id, focus: byKeyboard });
  }, []);
  const pinLine = useCallback((id: string, from: HTMLElement, byKeyboard: boolean) => {
    show(id, from, byKeyboard);
    sendEvent('trace_item_opened', { kind: kindOf(id), how: byKeyboard ? 'key' : 'press' });
  }, [show]);
  const pinMark = useCallback((id: string, from: HTMLElement | null, byKeyboard: boolean) => {
    show(id, from, byKeyboard);
    sendEvent('grid_item_pinned', { kind: kindOf(id) });
  }, [show]);
  const unpin = useCallback((restoreOpener = true) => {
    setPinned(null);
    const from = opener.current;
    opener.current = null;
    if (restoreOpener && from?.isConnected) from.focus({ preventScroll: true });
  }, []);

  const line = pinned ? all.find(one => one.id === pinned.id) : undefined;
  const who = pinned ? personOf(pinned.id) : null;
  const whoPlace = who ? slots.indexOf(who.slot) : -1;
  const colony = whoPlace < 0 ? undefined : snapshots[state.actorIds[whoPlace]];
  // The roster the field draws, the colony the run started with included before the leader's own first one comes.
  const history = useMemo(() => colonyHistory(colony ?? [], atEnd ? undefined : turn, start), [colony, turn, atEnd, start]);
  const cell = who ? history.at(-1)?.cells.find(one => one.agentId === who.agentId) : undefined;
  // A person a later turn took off the roster, or an address naming nothing this run has, holds no card once the run is in.
  // A person is looked for once the leader's own rosters have come, so an address's pin waits for them.
  const gone = pinned !== null && !line && !cell && (who ? (colony?.length ?? 0) > 0 : state.isComplete);
  useEffect(() => {
    // A reader in the conversation beside the run keeps their place there.
    if (gone) unpin(talks === 0);
  }, [gone, unpin, talks]);

  const held = pinned && !gone ? pinned.id : null;
  useEffect(() => {
    if (embedded || watchPinFromHref(window.location.href) === held) return;
    window.history.replaceState(window.history.state, '', createWatchPinHref(window.location.href, held));
  }, [held, embedded]);

  const lit = useMemo(() => new Set([pointed, line?.id].filter((id): id is string => Boolean(id))), [pointed, line?.id]);

  // A line the strip shows before its turn to arrive has its mark on the field too, so pointing at it lights one.
  const marked = useMemo(() => stripLine && !lines.includes(stripLine) ? [...lines, stripLine] : lines, [lines, stripLine]);
  const marks = useMemo(() => state.actorIds.slice(0, 2).map((_, place): FieldMark[] => marked
    .filter(one => one.kind !== 'decision' && one.place === place && one.turn === (atEnd ? lines.at(-1)?.turn : turn))
    .map(one => one.kind === 'tool' ? {
      id: one.id, kind: 'tool', department: one.department, rejected: !one.approved,
      label: `Tool ${one.name}, ${departmentName(one.department)}, ${verdictWords(one)}`,
    } : {
      id: one.id, kind: 'source', department: (one as SourceLine).departments[0] ?? '', rejected: false,
      label: `Source, ${(one as SourceLine).departments.map(departmentName).join(' and ') || 'no department'}: ${(one as SourceLine).text}`,
    })), [state.actorIds, marked, lines, turn, atEnd]);
  const cardOf = useCallback((id: string): RunFieldCard | undefined => {
    const one = all.find(candidate => candidate.id === id);
    if (one?.kind === 'tool') return {
      title: one.name, line: `${departmentName(one.department)} · ${verdictWords(one)}`,
      words: one.approved ? one.description : one.reason || one.description,
    };
    if (one?.kind === 'source') return {
      title: 'Source', line: one.departments.map(departmentName).join(' and '), words: <>{one.text}{one.url && <> ({sourceHost(one.url)})</>}</>,
    };
    return undefined;
  }, [all]);
  const quotes = useMemo(() => run === null ? new Map<string, Map<number, Map<string, string>>>() : quotesOf(state), [state, run]);
  const wordsOf = (place: number, agentId: string): string | undefined => {
    const turns = quotes.get(state.actorIds[place]);
    return (atEnd ? [...(turns?.values() ?? [])].at(-1) : turns?.get(turn))?.get(agentId);
  };

  // The whole run's rosters lay its people out, so nobody moves as a later turn comes on screen.
  const [first, second] = [snapshots[state.actorIds[0]], snapshots[state.actorIds[1]]];
  const colonies = Math.min(2, state.actorIds.length);
  const crowd = useMemo(() => createFieldCrowd([first, second].slice(0, colonies)
    .map((turns = []) => start && !turns.some(one => one.turn === start.turn) ? [start, ...turns] : turns)), [first, second, colonies, start]);
  const anyRejected = useMemo(() => all.some(one => one.kind === 'tool' && !one.approved), [all]);

  const fieldOf = (place: number): RunField => ({
    crowd: crowd[place],
    play: { running: !paused, waiting: playhead.waitingToPlay, speed: playhead.speed, round },
    marks: marks[place] ?? [],
    marksName: `${names[place] ?? ''}’s sources and tools this turn`,
    lit, cardOf,
    wordsOf: agentId => wordsOf(place, agentId),
    onPointMark: point,
    onPinMark: pinMark,
    onPinPerson: (person: CellSnapshot, from, byKeyboard) => pinMark(personPin(slots[place] ?? place, person.agentId), from, byKeyboard),
    onCard: kind => {
      if (hoveredKinds.has(kind)) return;
      hoveredKinds.add(kind);
      sendEvent('grid_item_hovered', { kind });
    },
  });

  let card: ReactNode = null;
  if (line && pinned) {
    const replays = line.turn !== turn || atEnd || paused;
    // A run shown outside Watch keeps no key to the forge view or to Chat: both read the run on Watch.
    card = <TraceCard line={line} focus={pinned.focus} onClose={unpin} forged={links} aside={aside}
      report={line.kind === 'tool' ? all.filter((one): one is SourceLine => one.kind === 'source' && one.place === line.place &&
        one.turn === line.turn && one.departments.includes(line.department)) : []}
      play={replays && playhead.turns.includes(line.turn) && <button type="button" className={styles.key} onClick={() => {
        setRound(count => count + 1);
        playhead.playFrom(line.turn);
        unpin(false);
      }}>Play turn {line.turn}</button>} />;
  } else if (who && cell && pinned) {
    card = <div className={styles.card} data-kind="person" hidden={aside}>
      <ClickPopover docked aside={aside} payload={{ cell, x: 0, y: 0, focus: pinned.focus }} containerW={0} containerH={0}
        sideColor="var(--text-1)" snapshots={history} words={wordsOf(whoPlace, who.agentId)} onClose={unpin} hexacoById={traits}
        actions={!links ? undefined : <TalkWithLink agentId={who.agentId} name={cell.name} colony={who.slot} from={from} className={styles.talk}>
          Talk with {cell.name}
        </TalkWithLink>} />
    </div>;
  }

  // On a phone the card is a sheet at the window's foot: it stands in Watch itself, outside the part that scrolls.
  const watch = phone && card && !embedded ? document.getElementById(sheetIn) : null;
  // Marked, so the focus view, which sets everything else in the tab aside, keeps it.
  if (watch) card = createPortal(<div data-trace-sheet="">{card}</div>, watch);

  return { lines, arriving: !atEnd && !paused && (replaying || state.isRunning), ofTurn: ofTurn.length, ofRun: all.length, stripLine, lit, point, pinLine, fieldOf, crowd, anyRejected, card };
}
