import type { RunFacts } from '../../hooks/useSSE';
import { watchPlaceFromHref } from '../../tab-routing';
import { aliveOnlyHere, colonyHistory } from '../sim/watch-grid.helpers';
import { RUN_SPEEDS, TURN_STEP_MS, type RunPlayhead, type RunSpeed } from '../../hooks/useRunPlayhead';
import { useRunExportProvenance } from '../shared/RunReportDownloads';
import { markRunPng } from '../../exports/media-metadata';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { downloadBlob, downloadJson } from '../../download';
import { bootAnswer } from '../../earlyAnswers';
import type { GameState, LeaderInfo } from '../../hooks/useGameState.js';
import styles from './SwarmViz.module.scss';
import { useScenarioContext, useDashboardNavigation } from '../../App';
import { leaderUnit } from '../../hooks/useScenarioLabels.helpers';
import { startingColonySnapshot, useVizSnapshots } from './useVizSnapshots.js';
import { TurnBanner } from './TurnBanner.js';
import { KeyLegend, type KeyHint } from './KeyLegend.js';
import { LivingSwarmGrid, type RunField, type RunFieldLink } from './grid/LivingSwarmGrid.js';
import { GridModePills, type GridMode } from './grid/GridModePills.js';
import { GridHelpOverlay } from './grid/GridHelpOverlay.js';
import { useMediaQuery, TOUCH_KEYS_QUERY } from './grid/useMediaQuery.js';
import { TimelineSparkline } from './grid/TimelineSparkline.js';
import { CHRONICLE_FILTERS, chronicleOf, type ChronicleFilter, type ChronicleEvent } from './grid/eventChronicle.js';
import { TurnProgress } from './grid/TurnProgress.js';
import { ColonistSearch, type SearchMatch } from './grid/ColonistSearch.js';
import {
  GridSettingsDrawer,
  DEFAULT_GRID_SETTINGS,
  storedGridSettings,
  type GridSettings,
} from './grid/GridSettingsDrawer.js';
import { useSoundCues } from './grid/useSoundCues.js';
import { RunSummaryDrawer } from './grid/RunSummaryDrawer.js';
import { useForgeView } from '../forge/ForgeViewProvider';
import { vizToolboxKey } from '../forge/forgeWords';
import { useToolContext } from '../../hooks/useToolRegistry';
import { ExportMenu } from './grid/ExportMenu.js';
import { OneRowScroller } from '../shared/OneRowScroller';
import { useScenarioLabels } from '../../hooks/useScenarioLabels.js';
import { HighlightStrip } from './HighlightStrip';
import { DivergenceDetail } from './DivergenceDetail';
import { computeTurnHighlight, snapToHighlight } from './viz-highlights';
import { computeCellDiff, type DiffCell } from './viz-diff';
import { TileKey, type MoodSwatch } from './grid/TileKey';
import type { FieldMark } from './grid/fieldMarks';
import { CohortFields, LeadersKey, type LeadersFold } from '../sim/CohortFields';
import { useRunView } from '../sim/useRunView';
import { departmentName, verdictWords, type ToolLine } from '../sim/trace';
import { VizField } from './VizField';
import { SPEEDS, VizTimeline } from './VizTimeline';
import { HEADING as TALK_NAME, TALK } from '../chat/chatWords';
import { TalkGlyph } from '../chat/TalkGlyph';
import type { TalkKey } from '../chat/useTalkBeside';
import { EmptyTab } from '../layout/EmptyTab';
import { TabLoading } from '../layout/lazyTab';
import type { LogFeed } from '../log/EventLogPanel';
import { VizEmpty, VizWords } from './VizPlaceholder';
import {
  computeDivergence,
  type CellSnapshot,
  type TurnSnapshot,
} from './viz-types.js';

/**
 * Aggregate alive cells of a TurnSnapshot into per-department DiffCell
 * entries: one row per department label, with the agent count and the
 * dominant mood across that department's alive members. Returns []
 * when the snapshot is missing (lagging side at the playhead edge).
 */
function aggregateByDept(snap: TurnSnapshot | undefined): DiffCell[] {
  if (!snap) return [];
  const byDept = new Map<string, { count: number; moods: Record<string, number> }>();
  for (const c of snap.cells) {
    if (!c.alive) continue;
    const dept = c.department || 'unknown';
    let entry = byDept.get(dept);
    if (!entry) {
      entry = { count: 0, moods: {} };
      byDept.set(dept, entry);
    }
    entry.count += 1;
    const m = c.mood || 'neutral';
    entry.moods[m] = (entry.moods[m] ?? 0) + 1;
  }
  const out: DiffCell[] = [];
  for (const [dept, agg] of byDept) {
    const dominantMood =
      Object.entries(agg.moods).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'neutral';
    out.push({ cellKey: dept, department: dept, agentCount: agg.count, dominantMood });
  }
  return out;
}

interface HexacoShape { O: number; C: number; E: number; A: number; Em: number; HH: number }

interface SwarmVizProps {
  startingColony?: RunFacts['startingColony'];
  isReplay: boolean;
  /** What the page knows of the feed the run comes from; without it a saved run counts as on its way until its first turn. */
  feed?: LogFeed;
  playhead?: RunPlayhead;
  stoppedPair?: boolean;
  state: GameState;
  /** Opens the conversation with a person: by id and colony (their place among the run's, from 0) where the card knows them. */
  onNavigateToChat?: (colonistName: string, agentId?: string, colony?: number) => void;
  /** The conversation beside the run (chat/useTalkBeside.ts), for the row's Talk key; undefined for a run with nobody to talk with. */
  talk?: TalkKey;
}

/** True when a snapshot carries any of the four readings ECOLOGY draws. */
function hasEcologyReadings(snap: TurnSnapshot | undefined): boolean {
  if (!snap) return false;
  return [snap.foodReserve, snap.waterLitersPerDay, snap.powerKw, snap.pressurizedVolumeM3].some(v => typeof v === 'number');
}

/** A leader's six scores as the grid reads them; a score the run did not send reads as the middle. */
function hexacoOf(leader: LeaderInfo | null | undefined): HexacoShape | undefined {
  const h = leader?.hexaco;
  if (!h) return undefined;
  return {
    O: h.O ?? h.openness ?? 0.5,
    C: h.C ?? h.conscientiousness ?? 0.5,
    E: h.E ?? h.extraversion ?? 0.5,
    A: h.A ?? h.agreeableness ?? 0.5,
    Em: h.Em ?? h.emotionality ?? 0.5,
    HH: h.HH ?? h.honestyHumility ?? 0.5,
  };
}

/** The moods Mood's key names, in the order the colony's mood mix reads them. */
const MOOD_ORDER = ['positive', 'hopeful', 'neutral', 'anxious', 'negative', 'defiant', 'resigned'];

/** A control Space presses: the tab's playback shortcut leaves Space to it. */
const PRESSABLE = 'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"]';

/** The conversation beside the run: a key pressed in it is the conversation's, and moves nothing here. */
const IN_CONVERSATION = '[data-chat-place]';

/** The tab's own panel: a phone's pinned card is a sheet at its foot. */
const TAB_PANEL = 'tabpanel-viz';

/**
 * The Viz panel as a picture holds it, for the PNG export and the timelapse:
 * the panel's box, each canvas placed where it stands in it, the part the
 * panel's scroll has moved up included.
 */
function panelLaidOut(root: HTMLElement, body: HTMLElement | null) {
  const view = root.getBoundingClientRect();
  const scrolled = body ? body.scrollTop : 0;
  const height = view.height + (body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0);
  return {
    width: view.width,
    height,
    /** Where a canvas stands in the picture, in CSS px; null for one that is not shown. */
    place(canvas: HTMLCanvasElement): { x: number; y: number; width: number; height: number } | null {
      const r = canvas.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      const inScroll = !!body && body.contains(canvas);
      return { x: r.left - view.left, y: r.top - view.top + (inScroll ? scrolled : 0), width: r.width, height: r.height };
    },
  };
}

/**
 * The Visualization tab (issue #449): the fields take the screen.
 *
 * One row of views, Find, the events menu and the tab's keys stands over the
 * fields; each field has its leader's line above it and four figures under
 * it; the timeline, the key line and the keyboard list stand under them. The
 * fields are the run view's own (useRunView.ts): its tiles, rings, marks,
 * cards and key line. A run of three or more leaders sets its ranked list
 * beside the chosen leader's field and a second one set beside it
 * (CohortFields.tsx). The turn's story, the comparison of the two colonies,
 * the divergence panel and the tools stand one press away.
 *
 * Playback is the pair's shared playhead (or a larger run's), so a turn
 * chosen here is the turn Watch shows; a run with neither plays on its own.
 */
export function SwarmViz({ state, isReplay, feed, playhead, stoppedPair = false, startingColony, onNavigateToChat, talk }: SwarmVizProps) {
  const provenance = useRunExportProvenance();
  const snapshotMap = useVizSnapshots(state);
  const start = useMemo(() => startingColony && startingColonySnapshot(startingColony), [startingColony]);
  const isCohort = state.actorIds.length > 2;
  const oneField = useMediaQuery('(width < 600px)');

  // The leaders on screen by their place in launch order: the pair's two, or a larger run's chosen one and the one set beside it.
  const [chosenSlots, setChosenSlots] = useState<readonly number[]>([0, 1]);
  const slots = useMemo(() => {
    if (!isCohort) return state.actorIds.length > 1 ? [0, 1] : [0];
    const there = chosenSlots.filter(slot => slot < state.actorIds.length);
    const shown = there.length > 0 ? there : [0];
    return oneField ? shown.slice(0, 1) : shown;
  }, [isCohort, chosenSlots, state.actorIds.length, oneField]);
  const chooseLeader = useCallback((slot: number) => setChosenSlots(now => [slot, ...now.slice(1).filter(other => other !== slot)]), []);
  const setBeside = useCallback((slot: number) => setChosenSlots(now => now[1] === slot ? now.slice(0, 1) : [now[0] ?? 0, slot]), []);
  const firstLeaderId = state.actorIds[slots[0]];
  const secondLeaderId = slots[1] === undefined ? undefined : state.actorIds[slots[1]];
  const shownIds = useMemo(() => [firstLeaderId, secondLeaderId].filter((id): id is string => Boolean(id)), [firstLeaderId, secondLeaderId]);

  const selected = typeof playhead?.selected === 'number' ? playhead.selected : playhead?.newest ?? 0;
  const recordedA = (firstLeaderId ? snapshotMap[firstLeaderId] : undefined) ?? [];
  const recordedB = (secondLeaderId ? snapshotMap[secondLeaderId] : undefined) ?? [];
  const snapsA = start ? [start, ...recordedA] : recordedA;
  const snapsB = start ? [start, ...recordedB] : recordedB;
  const sideStateA = firstLeaderId ? state.actors[firstLeaderId] : null;
  const sideStateB = secondLeaderId ? state.actors[secondLeaderId] : null;
  const maxTurn = playhead?.turns.length ?? Math.max(snapsA.length, snapsB.length);
  const [localTurn, setCurrentTurn] = useState(0);
  const [localPlaying, setPlaying] = useState(false);
  const [localSpeed, setLocalSpeed] = useState(1);
  const recordedTurn = playhead ? selected : undefined;
  const currentTurn = playhead && recordedTurn != null ? Math.max(0, playhead.turns.indexOf(recordedTurn)) : localTurn;
  const playing = playhead ? playhead.mode !== 'hold' && playhead.selected !== 'end' &&
    (!stoppedPair || playhead.mode === 'replay') : localPlaying;
  const speed = playhead?.speed ?? localSpeed;
  // Scrubbing in Viz retains the colony's turn transition. An explicit
  // Pause shared from either tab holds the grids on the selected frame.
  const paused = playhead?.paused || stoppedPair && !playing;
  const sharedPlayback = playhead !== undefined;
  const setSpeed = (next: number) => {
    if (playhead && (RUN_SPEEDS as readonly number[]).includes(next)) playhead.setSpeed(next as RunSpeed);
    else if (!playhead) setLocalSpeed(next);
  };

  // The view, shared by both fields and kept on the device.
  const [gridMode, setGridModeState] = useState<GridMode>(() => {
    try {
      const raw = localStorage.getItem('paracosm:gridMode');
      if (raw === 'living' || raw === 'mood' || raw === 'forge' || raw === 'ecology' || raw === 'divergence') {
        return raw;
      }
    } catch { /* silent */ }
    return 'living';
  });
  const setGridMode = useCallback((m: GridMode) => {
    setGridModeState(m);
    try { localStorage.setItem('paracosm:gridMode', m); } catch { /* silent */ }
  }, []);

  const timerRef = useRef<number>(0);
  const prevMaxTurnRef = useRef(0);

  useEffect(() => {
    const prev = prevMaxTurnRef.current;
    prevMaxTurnRef.current = maxTurn;
    if (!sharedPlayback && maxTurn > prev && !localPlaying) setCurrentTurn(maxTurn - 1);
  }, [maxTurn, localPlaying, sharedPlayback]);

  useEffect(() => {
    if (!localPlaying || sharedPlayback) return;
    const interval = TURN_STEP_MS / localSpeed;
    timerRef.current = window.setInterval(() => {
      setCurrentTurn(prev => {
        if (prev >= maxTurn - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, interval);
    return () => clearInterval(timerRef.current);
  }, [localPlaying, localSpeed, maxTurn, sharedPlayback]);

  const handlePlayPause = useCallback(() => {
    if (playhead) {
      // Play on the last turn of a run that has ended plays it again from its first turn.
      if ((stoppedPair || state.isComplete) && !playing && currentTurn === maxTurn - 1) playhead.restart();
      else playhead.toggle();
      return;
    }
    if (maxTurn <= 1) return;
    setPlaying(p => {
      if (!p && currentTurn >= maxTurn - 1) setCurrentTurn(0);
      return !p;
    });
  }, [currentTurn, maxTurn, playhead, playing, stoppedPair, state.isComplete]);

  // Viz exposes indices to its controls. Shared playback uses the recorded
  // turn number, even when one side skipped a snapshot.
  const handleTurnChange = useCallback((index: number) => {
    if (playhead) {
      const turn = playhead.turns[index];
      if (turn !== undefined) playhead.select(turn, false);
      return;
    }
    setPlaying(false);
    setCurrentTurn(index);
  }, [playhead]);
  const handleStepBack = useCallback(() => {
    if (currentTurn > 0) handleTurnChange(currentTurn - 1);
  }, [currentTurn, handleTurnChange]);
  const handleStepForward = useCallback(() => {
    if (currentTurn < maxTurn - 1) handleTurnChange(currentTurn + 1);
  }, [currentTurn, handleTurnChange, maxTurn]);

  // Shift and a press on a turn's mark opens the turn in Reports.
  const navigateTab = useDashboardNavigation();
  const handleJumpToReports = useCallback((turn: number) => {
    navigateTab('reports');
    requestAnimationFrame(() => {
      const el = document.getElementById(`turn-${turn}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [navigateTab]);

  const [helpOpen, setHelpOpen] = useState(false);
  const helpOpener = useRef<HTMLElement | null>(null);
  const showHelp = (opener: HTMLElement) => {
    helpOpener.current = opener;
    setHelpOpen(true);
  };
  const scenario = useScenarioContext();
  const scenarioLabels = useScenarioLabels();
  const [hoveredA, setHoveredA] = useState<string | null>(null);
  const [hoveredB, setHoveredB] = useState<string | null>(null);
  const [hoveredTurn, setHoveredTurn] = useState<number | null>(null);
  // The events menu's choice, shared by the timeline's marks and the fields' flares.
  const [chronicleFilter, setChronicleFilter] = useState<ChronicleFilter>('all');
  // A timeline mark under a pointer: its colony's field shows its kind.
  const [hoveredChronicleEvent, setHoveredChronicleEvent] = useState<
    { kind: ChronicleEvent['kind']; side: 'a' | 'b'; turn: number } | null
  >(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  // Find opens at the top of the tab's scroll: it comes into view, where its field takes the keys.
  useEffect(() => { if (findOpen) document.getElementById('viz-find')?.scrollIntoView({ block: 'nearest' }); }, [findOpen]);
  const [storyOpen, setStoryOpen] = useState(false);
  // A phone's key line folds behind the Key key in More, under the row.
  const [keyOpen, setKeyOpen] = useState(false);
  const keyBand = useRef<HTMLElement>(null);
  // Opened from More at the top, the key comes into view under the timeline.
  useEffect(() => { if (keyOpen) keyBand.current?.scrollIntoView({ block: 'nearest' }); }, [keyOpen]);
  // Latest crisis event that hasn't been dismissed: drives the toast
  // banner. Keyed by turn + category so the same crisis is announced
  // once per turn across both leaders.
  const [crisisToast, setCrisisToast] = useState<{
    key: string;
    side: 'a' | 'b';
    turn: number;
    category: string;
    title: string;
    expiresAt: number;
  } | null>(null);

  // gridSettings is declared BEFORE any effect that reads it in a
  // dependency array: dependency arrays evaluate inline during render.
  const [gridSettings, setGridSettingsState] = useState<GridSettings>(() => {
    // Schema version tagged into localStorage so default-changes
    // propagate to users with older stored settings. Keys of switches since
    // removed are dropped on read (storedGridSettings), with no reset.
    const SETTINGS_VERSION = 3;
    try {
      const raw = localStorage.getItem('paracosm:gridSettings');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown> & { __v?: number };
        if (parsed.__v === SETTINGS_VERSION) {
          return storedGridSettings(parsed);
        }
        localStorage.removeItem('paracosm:gridSettings');
      }
    } catch {
      /* silent */
    }
    return DEFAULT_GRID_SETTINGS;
  });
  const setGridSettings = useCallback((next: GridSettings) => {
    setGridSettingsState(next);
    try {
      localStorage.setItem('paracosm:gridSettings', JSON.stringify({ ...next, __v: 3 }));
    } catch {
      /* silent */
    }
  }, []);

  // The newest crisis not yet told, while a run is live: a finished run's
  // past crises are not news. Told once a session (sessionStorage).
  useEffect(() => {
    if (!gridSettings.alerts) return;
    if (isReplay || !state.isRunning) return;
    const crisisKinds = new Set(['event_start', 'director_crisis']);
    const storageKey = 'paracosm:seenCrisisToasts';
    const readSeen = (): Set<string> => {
      try {
        const raw = sessionStorage.getItem(storageKey);
        if (!raw) return new Set();
        return new Set(JSON.parse(raw) as string[]);
      } catch {
        return new Set();
      }
    };
    const writeSeen = (s: Set<string>) => {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify([...s].slice(-200)));
      } catch {
        /* silent */
      }
    };
    const seen = readSeen();
    type Evt = { type: string; turn?: number; data?: Record<string, unknown> };
    const findLatest = () => {
      let best: { key: string; side: 'a' | 'b'; turn: number; category: string; title: string } | null = null;
      const shown: Array<{ side: 'a' | 'b'; actorName: string }> = [];
      if (firstLeaderId) shown.push({ side: 'a', actorName: firstLeaderId });
      if (secondLeaderId) shown.push({ side: 'b', actorName: secondLeaderId });
      for (const { side, actorName } of shown) {
        const sideState = state.actors[actorName];
        if (!sideState) continue;
        const events = sideState.events as Evt[];
        for (let i = events.length - 1; i >= 0; i--) {
          const e = events[i];
          if (!crisisKinds.has(e.type)) continue;
          const turn = Number(e.turn ?? e.data?.turn ?? 0);
          const cat = typeof e.data?.category === 'string' ? e.data.category : '';
          if (!cat) continue;
          const key = `${side}:${turn}:${cat}`;
          if (seen.has(key)) continue;
          const title = typeof e.data?.title === 'string' ? e.data.title : '';
          if (!best || turn > best.turn) {
            best = { key, side, turn, category: cat, title };
          }
          break;
        }
      }
      return best;
    };
    const latest = findLatest();
    if (!latest) return;
    seen.add(latest.key);
    writeSeen(seen);
    setCrisisToast(prev => {
      if (prev && prev.key === latest.key) return prev;
      return { ...latest, expiresAt: performance.now() + 5500 };
    });
  }, [state.actorIds, state.actors, gridSettings.alerts, isReplay, state.isRunning, firstLeaderId, secondLeaderId]);

  useEffect(() => {
    if (!crisisToast) return;
    const remaining = crisisToast.expiresAt - performance.now();
    if (remaining <= 0) {
      setCrisisToast(null);
      return;
    }
    const id = setTimeout(() => setCrisisToast(null), remaining);
    return () => clearTimeout(id);
  }, [crisisToast]);

  // Threshold alerts: morale or food crossing a critical line for either
  // shown leader, while a run is live. Told once a session.
  type AlertKind = 'morale-crash' | 'food-low';
  const [alertToast, setAlertToast] = useState<{
    key: string;
    side: 'a' | 'b';
    turn: number;
    kind: AlertKind;
    message: string;
    expiresAt: number;
  } | null>(null);
  const alertStorageKey = 'paracosm:seenThresholdAlerts';
  const readSeenAlerts = useCallback((): Set<string> => {
    try {
      const raw = sessionStorage.getItem(alertStorageKey);
      if (!raw) return new Set();
      return new Set(JSON.parse(raw) as string[]);
    } catch {
      return new Set();
    }
  }, []);
  const writeSeenAlerts = useCallback((s: Set<string>) => {
    try {
      sessionStorage.setItem(alertStorageKey, JSON.stringify([...s].slice(-200)));
    } catch {
      /* silent */
    }
  }, []);
  useEffect(() => {
    if (!gridSettings.alerts) return;
    if (isReplay || !state.isRunning) return;
    const seen = readSeenAlerts();
    const fire = (key: string, toast: Omit<NonNullable<typeof alertToast>, 'key' | 'expiresAt'>) => {
      if (seen.has(key)) return;
      seen.add(key);
      setAlertToast({ key, ...toast, expiresAt: performance.now() + 5500 });
    };
    const check = (side: 'a' | 'b', snaps: TurnSnapshot[]) => {
      if (snaps.length < 2) return;
      const current = snaps[snaps.length - 1];
      const prev = snaps[snaps.length - 2];
      const moraleDrop = prev.morale - current.morale;
      if (moraleDrop >= 0.2) {
        fire(`${side}|${current.turn}|morale-crash`, {
          side,
          turn: current.turn,
          kind: 'morale-crash',
          message: `Morale crashed ${Math.round(moraleDrop * 100)}% → ${Math.round(current.morale * 100)}% this turn`,
        });
      }
      if (typeof current.foodReserve === 'number' && typeof prev.foodReserve === 'number'
        && current.foodReserve < 3 && prev.foodReserve >= 3) {
        fire(`${side}|${current.turn}|food-low`, {
          side,
          turn: current.turn,
          kind: 'food-low',
          message: `Food reserve fell below 3mo (${current.foodReserve.toFixed(1)}mo remaining)`,
        });
      }
    };
    check('a', snapsA);
    check('b', snapsB);
    writeSeenAlerts(seen);
  }, [snapsA, snapsB, gridSettings.alerts, readSeenAlerts, writeSeenAlerts, isReplay, state.isRunning]);
  useEffect(() => {
    if (!alertToast) return;
    const remaining = alertToast.expiresAt - performance.now();
    if (remaining <= 0) {
      setAlertToast(null);
      return;
    }
    const id = setTimeout(() => setAlertToast(null), remaining);
    return () => clearTimeout(id);
  }, [alertToast]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryOpener = useRef<HTMLElement | null>(null);
  // More: the tools a visitor reaches for now and then, one press away.
  const [overflowOpen, setOverflowOpen] = useState(false);
  const forgeView = useForgeView();
  const toolRegistry = useToolContext();
  const [focusedSide, setFocusedSide] = useState<'a' | 'b' | null>(null);
  const addressedPlace = playhead ? watchPlaceFromHref(window.location.href) : 0;
  useEffect(() => {
    setFocusedSide(addressedPlace === 1 && !isCohort ? 'b' : null);
  }, [addressedPlace, isCohort]);
  const toggleFocus = useCallback((side: 'a' | 'b') => {
    setFocusedSide(prev => (prev === side ? null : side));
  }, []);

  // The turn on screen, by its number: the shared playhead's, or the local playback's.
  const turnOnScreen = playhead ? recordedTurn ?? 0 : (snapsA[currentTurn] ?? snapsA.at(-1) ?? snapsB[currentTurn] ?? snapsB.at(-1))?.turn ?? 0;
  const snapA = playhead ? colonyHistory(snapsA, recordedTurn ?? 0).at(-1) : snapsA[currentTurn] ?? snapsA.at(-1);
  const snapB = playhead ? colonyHistory(snapsB, recordedTurn ?? 0).at(-1) : snapsB[currentTurn] ?? snapsB.at(-1);
  const snapATurn = snapA?.turn ?? 0;
  const snapBTurn = snapB?.turn ?? 0;
  const defaultPreset = scenario.presets.find(p => p.id === 'default');
  // Server populates `leaders` (engine field name) post-rename; legacy
  // `actors` alias stays on older fixtures.
  const presetLeaders = defaultPreset?.leaders ?? defaultPreset?.actors;
  const presetA: LeaderInfo | null = presetLeaders?.[0]
    ? { name: presetLeaders[0].name, archetype: presetLeaders[0].archetype, unit: leaderUnit(scenario, 0), hexaco: presetLeaders[0].hexaco, instructions: presetLeaders[0].instructions, quote: '' }
    : null;
  const presetB: LeaderInfo | null = presetLeaders?.[1]
    ? { name: presetLeaders[1].name, archetype: presetLeaders[1].archetype, unit: leaderUnit(scenario, 1), hexaco: presetLeaders[1].hexaco, instructions: presetLeaders[1].instructions, quote: '' }
    : null;
  const leaderA = sideStateA?.leader ?? (isCohort ? null : presetA);
  const leaderB = sideStateB?.leader ?? (isCohort ? null : presetB);
  const nameA = leaderA?.name ?? firstLeaderId ?? 'Leader A';
  const nameB = leaderB?.name ?? secondLeaderId ?? 'Leader B';

  // Timelapse recording: MediaRecorder on a composite canvas stream.
  const vizRootRef = useRef<HTMLDivElement | null>(null);
  // The panel's one scroll, which holds everything under the row.
  const vizBodyRef = useRef<HTMLDivElement | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recCompositeRef = useRef<HTMLCanvasElement | null>(null);
  const recRafRef = useRef<number>(0);

  const startTimelapse = useCallback(() => {
    const root = vizRootRef.current;
    if (!root) return;
    const whole = panelLaidOut(root, vizBodyRef.current);
    const width = Math.max(640, Math.round(whole.width));
    const height = Math.max(360, Math.round(whole.height));
    const composite = document.createElement('canvas');
    composite.width = width;
    composite.height = height;
    const ctx = composite.getContext('2d');
    if (!ctx) return;
    recCompositeRef.current = composite;
    const stream = composite.captureStream(30);
    let mimeType = 'video/webm;codecs=vp9';
    if (typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported(mimeType)) {
      mimeType = 'video/webm;codecs=vp8';
      if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm';
    }
    let rec: MediaRecorder;
    try {
      rec = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 4_000_000 });
    } catch {
      console.warn('MediaRecorder unavailable: timelapse skipped');
      return;
    }
    recChunksRef.current = [];
    rec.ondataavailable = e => {
      if (e.data && e.data.size > 0) recChunksRef.current.push(e.data);
    };
    rec.onstop = () => {
      if (recRafRef.current) cancelAnimationFrame(recRafRef.current);
      recRafRef.current = 0;
      const blob = new Blob(recChunksRef.current, { type: mimeType });
      downloadBlob(
        blob,
        `paracosm-timelapse-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.webm`,
      );
    };
    recorderRef.current = rec;
    setRecording(true);
    rec.start();

    const loop = () => {
      const c = recCompositeRef.current;
      const r = vizRootRef.current;
      if (!c || !r) return;
      const cctx = c.getContext('2d');
      if (!cctx) return;
      cctx.fillStyle = getComputedStyle(r).getPropertyValue('--bg-deep').trim() || '#0a0806';
      cctx.fillRect(0, 0, c.width, c.height);
      const laid = panelLaidOut(r, vizBodyRef.current);
      // One scale for both axes, the panel centred in the frame.
      const scale = Math.min(c.width / Math.max(1, laid.width), c.height / Math.max(1, laid.height));
      const left = (c.width - laid.width * scale) / 2;
      const top = (c.height - laid.height * scale) / 2;
      for (const cv of Array.from(r.querySelectorAll('canvas')) as HTMLCanvasElement[]) {
        const at = laid.place(cv);
        if (!at) continue;
        cctx.drawImage(cv, left + at.x * scale, top + at.y * scale, at.width * scale, at.height * scale);
      }
      recRafRef.current = requestAnimationFrame(loop);
    };
    recRafRef.current = requestAnimationFrame(loop);
  }, []);

  const stopTimelapse = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    try {
      rec.stop();
    } catch {
      /* silent */
    }
    recorderRef.current = null;
    setRecording(false);
  }, []);

  useEffect(() => {
    return () => {
      if (recorderRef.current) {
        try {
          recorderRef.current.stop();
        } catch {
          /* silent */
        }
      }
      if (recRafRef.current) cancelAnimationFrame(recRafRef.current);
    };
  }, []);

  // Export the current run state as a JSON replay file.
  const handleExportJson = useCallback(() => {
    const payload = {
      provenance,
      exportedAt: new Date().toISOString(),
      leaderA: { name: nameA, archetype: leaderA?.archetype ?? '' },
      leaderB: { name: nameB, archetype: leaderB?.archetype ?? '' },
      currentTurn,
      snapshots: { a: snapsA, b: snapsB },
      events: { a: sideStateA?.events ?? [], b: sideStateB?.events ?? [] },
    };
    downloadJson(
      JSON.stringify(payload, null, 2),
      `paracosm-replay-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`,
    );
  }, [provenance, currentTurn, nameA, nameB, leaderA, leaderB, snapsA, snapsB, sideStateA, sideStateB]);

  const handleExportPng = useCallback(() => {
    const root = vizRootRef.current;
    if (!root) return;
    const allCanvases = Array.from(root.querySelectorAll('canvas')) as HTMLCanvasElement[];
    if (allCanvases.length === 0) return;
    const whole = panelLaidOut(root, vizBodyRef.current);
    const scale = 2;
    const out = document.createElement('canvas');
    out.width = Math.round(whole.width * scale);
    out.height = Math.round(whole.height * scale);
    const ctx = out.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = getComputedStyle(root).getPropertyValue('--bg-deep').trim() || '#0a0806';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.scale(scale, scale);
    for (const c of allCanvases) {
      const at = whole.place(c);
      if (!at) continue;
      ctx.drawImage(c, at.x, at.y, at.width, at.height);
    }
    out.toBlob(
      blob => {
        if (!blob) return;
        const filename = `paracosm-viz-t${currentTurn + 1}-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`;
        void markRunPng(blob, provenance).then(marked => downloadBlob(marked, filename)).catch(error => {
          console.warn('Could not export the marked image', error);
        });
      },
      'image/png',
    );
  }, [currentTurn, provenance]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.closest(IN_CONVERSATION)) return;
      // A dialog over the tab keeps its own keys; Escape still closes the
      // help, and from inside the help, which holds focus while open, ? closes it.
      const dialog = target?.closest('[role="dialog"]');
      const helpKey = e.key === '?' || (e.shiftKey && e.key === '/');
      if (e.key !== 'Escape' && dialog && !(helpKey && dialog.hasAttribute('data-viz-help'))) return;
      if (helpOpen && e.key !== 'Escape' && !helpKey) return;
      // Space presses the control that holds focus, as it does on any page.
      if ((e.key === ' ' || e.key === 'Spacebar') && target?.closest(PRESSABLE)) return;
      if (e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey) return;
      if (sharedPlayback && ['ArrowLeft', 'ArrowRight', 'End', ' '].includes(e.key) &&
        target?.closest(PRESSABLE + ', [contenteditable], [role="tablist"], [data-testid^="living-colony-grid"]')) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); handleStepBack(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); handleStepForward(); }
      else if (e.key === 'End' && playhead) { e.preventDefault(); playhead.latest(); }
      else if (e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); handlePlayPause(); }
      else if (helpKey) {
        e.preventDefault();
        if (!helpOpen) helpOpener.current = target instanceof HTMLElement ? target : null;
        setHelpOpen(!helpOpen);
      }
      else if (e.key === 'Escape' && helpOpen) { e.preventDefault(); setHelpOpen(false); }
      // / opens Find; its field takes focus as it opens (ColonistSearch's own key).
      else if (e.key === '/' && !findOpen) { e.preventDefault(); setFindOpen(true); }
      else if (e.key === '1') { e.preventDefault(); setGridMode('living'); }
      else if (e.key === '2') { e.preventDefault(); setGridMode('mood'); }
      else if (e.key === '3') { e.preventDefault(); setGridMode('forge'); }
      else if (e.key === '4') { e.preventDefault(); setGridMode('ecology'); }
      else if (e.key === '5') { e.preventDefault(); setGridMode('divergence'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleStepBack, handleStepForward, handlePlayPause, helpOpen, findOpen, playhead, setGridMode, sharedPlayback]);

  // Find's matches, by the shown colonies' living people.
  const searchMatches = useMemo<SearchMatch[]>(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    const cellMatches = (c: CellSnapshot): boolean => {
      const hay = `${c.name} ${c.department} ${c.role} ${c.mood}`.toLowerCase();
      return tokens.every(t => hay.includes(t));
    };
    return [
      ...(snapA?.cells ?? []).filter(c => c.alive && cellMatches(c)).map(cell => ({ cell, side: 'a' as const, actorName: nameA, sideColor: '#e8b44a' })),
      ...(snapB?.cells ?? []).filter(c => c.alive && cellMatches(c)).map(cell => ({ cell, side: 'b' as const, actorName: nameB, sideColor: '#4ecdc4' })),
    ];
  }, [searchQuery, snapA, snapB, nameA, nameB]);

  const divergenceData = useMemo(() => computeDivergence(snapA, snapB), [snapA, snapB]);

  /**
   * Each shown leader's forges and the later uses of a tool, from the raw
   * event stream: the forge view's flares, the sound cues and the stats.
   */
  const forgeFeeds = useMemo(() => {
    type Attempt = { turn: number; eventIndex: number; department: string; name: string; approved: boolean; confidence?: number };
    type Reuse = { turn: number; originDept: string; callingDept: string; name: string };
    const feed: Record<'a' | 'b', { attempts: Attempt[]; reuses: Reuse[] }> = {
      a: { attempts: [], reuses: [] },
      b: { attempts: [], reuses: [] },
    };
    const shown: Array<{ side: 'a' | 'b'; actorName: string }> = [];
    if (firstLeaderId) shown.push({ side: 'a', actorName: firstLeaderId });
    if (secondLeaderId) shown.push({ side: 'b', actorName: secondLeaderId });
    for (const { side, actorName } of shown) {
      const sideState = state.actors[actorName];
      if (!sideState) continue;
      const firstByName = new Map<string, string>();
      for (const evt of sideState.events) {
        if (evt.type === 'forge_attempt') {
          const d = evt.data || {};
          feed[side].attempts.push({
            turn: Number(d.turn ?? 0),
            eventIndex: Number(d.eventIndex ?? 0),
            department: String(d.department || ''),
            name: String(d.name || ''),
            approved: d.approved === true || d.approved === 'true',
            confidence: typeof d.confidence === 'number' ? d.confidence : undefined,
          });
          if (d.name && d.department && d.approved === true && !firstByName.has(String(d.name))) {
            firstByName.set(String(d.name), String(d.department));
          }
          continue;
        }
        if (evt.type !== 'specialist_done') continue;
        const d = evt.data || {};
        const dept = String(d.department || '');
        const tools = Array.isArray(d.forgedTools) ? d.forgedTools : [];
        for (const t of tools) {
          const tt = t as Record<string, unknown>;
          const name = String(tt.name || '');
          if (!name || name === 'unnamed') continue;
          const firstDept = typeof tt.firstForgedDepartment === 'string'
            ? String(tt.firstForgedDepartment)
            : firstByName.get(name);
          const firstTurn = typeof tt.firstForgedTurn === 'number'
            ? (tt.firstForgedTurn as number)
            : undefined;
          const thisTurn = Number(evt.turn ?? d.turn ?? 0);
          if (firstDept && firstTurn !== undefined && firstTurn < thisTurn) {
            feed[side].reuses.push({ turn: thisTurn, originDept: firstDept, callingDept: dept, name });
          } else if (firstDept && firstDept !== dept) {
            // A department using another's tool in the same turn counts as a use again too.
            feed[side].reuses.push({ turn: thisTurn, originDept: firstDept, callingDept: dept, name });
          }
        }
      }
    }
    return feed;
  }, [state, firstLeaderId, secondLeaderId]);

  useSoundCues({
    enabled: gridSettings.sound,
    snapshotA: snapsA[snapsA.length - 1],
    prevSnapshotA: snapsA[snapsA.length - 2],
    snapshotB: snapsB[snapsB.length - 1],
    prevSnapshotB: snapsB[snapsB.length - 2],
    forgeAttemptsA: forgeFeeds.a.attempts,
    forgeAttemptsB: forgeFeeds.b.attempts,
  });

  const hexacoById = useMemo(() => {
    const m = new Map<string, HexacoShape>();
    for (const actorName of shownIds) {
      const sideState = state.actors[actorName];
      if (!sideState) continue;
      for (const evt of sideState.events) {
        if (evt.type !== 'agent_reactions') continue;
        const reactions = (evt.data?.reactions as Array<Record<string, unknown>>) || [];
        for (const r of reactions) {
          const h = r.hexaco as HexacoShape | undefined;
          if (!h) continue;
          const id = (r.agentId as string) || (r.name as string);
          if (id) m.set(id, h);
        }
      }
    }
    return m;
  }, [state, shownIds]);

  /** A leader's place among the run's colonies, as Chat's address counts them; `fallback` where the leader is not known. */
  const placeOf = (leaderId: string | null | undefined, fallback: number): number => {
    const place = leaderId ? state.actorIds.indexOf(leaderId) : -1;
    return place >= 0 ? place : fallback;
  };

  const handleOpenChat = useCallback((name: string, agentId?: string, colony?: number) => {
    onNavigateToChat?.(name, agentId, colony);
  }, [onNavigateToChat]);

  // Media-query hooks run on every render, the empty state's included. Under 900 px of room the row's keys fold into
  // More and the timeline keeps its turns alone: in a narrow window, and in one under 1,300 px whose side an open
  // conversation takes (400 px from 1,100 px, App.module.scss).
  const narrowWindow = useMediaQuery(TOUCH_KEYS_QUERY);
  const windowOfTwo = useMediaQuery('(min-width: 1100px) and (max-width: 1299.98px)');
  const touchKeys = narrowWindow || windowOfTwo && talk?.open === true;

  // The run view's field, lines and cards for the leaders on screen. A run of 3 or more leaders reads its own two alone.
  const watched = useMemo(() => isCohort ? { ...state, actorIds: shownIds } : state, [isCohort, state, shownIds]);
  const localHead = useMemo(() => ({
    mode: localPlaying ? 'replay' : 'hold', selected: turnOnScreen, newest: null, speed: localSpeed, waitingToPlay: false,
    turns: snapsA.map(snap => snap.turn), paused: !localPlaying,
    playFrom: (turn: number) => {
      const index = snapsA.findIndex(snap => snap.turn === turn);
      if (index >= 0) setCurrentTurn(index);
      setPlaying(true);
    },
  }) as unknown as RunPlayhead, [localPlaying, turnOnScreen, localSpeed, snapsA]);
  const leaderNames = useMemo(() => [nameA, nameB].slice(0, shownIds.length), [nameA, nameB, shownIds.length]);
  const runView = useRunView({
    state: watched, slots, run: state.actorIds.length > 0 ? 'viz' : null, playhead: playhead ?? localHead,
    turn: turnOnScreen, paused: !playing || Boolean(paused), snapshots: snapshotMap, start, names: leaderNames,
    sheetIn: TAB_PANEL, traits: hexacoById, from: 'viz',
  });

  // Each shown colony's turns up to the one on screen, its people marked as the run view names them.
  const histories = useMemo(() => [recordedA, recordedB].slice(0, shownIds.length).map((recorded, index) => {
    const history = colonyHistory(recorded, playhead ? recordedTurn ?? 0 : turnOnScreen, start);
    const crowd = runView.crowd[index];
    return crowd ? history.map(crowd.marked) : history;
  }), [recordedA, recordedB, shownIds.length, playhead, recordedTurn, turnOnScreen, start, runView.crowd]);

  // Forge: every tool forged up to the turn on screen, and a line from a tool to each department that used it again.
  const forgeMarks = useMemo(() => [0, 1].map(place => runView.lines
    .filter((line): line is ToolLine => line.kind === 'tool' && line.place === place)
    .map((line): FieldMark => ({
      id: line.id, kind: 'tool', department: line.department, rejected: !line.approved,
      label: `Tool ${line.name}, ${departmentName(line.department)}, ${verdictWords(line)}, turn ${line.turn}`,
    }))), [runView.lines]);
  const forgeLinks = useMemo(() => (['a', 'b'] as const).map((side, place): RunFieldLink[] => {
    // A line starts at the attempt that made the tool: the first the judge approved, or the first of any
    // where the record names no approval.
    const firstApproved = new Map<string, string>();
    const firstMark = new Map<string, string>();
    for (const line of runView.lines) {
      if (line.kind !== 'tool' || line.place !== place) continue;
      if (!firstMark.has(line.name)) firstMark.set(line.name, line.id);
      if (line.approved && !firstApproved.has(line.name)) firstApproved.set(line.name, line.id);
    }
    const links = new Map<string, RunFieldLink>();
    for (const reuse of forgeFeeds[side].reuses) {
      const from = firstApproved.get(reuse.name) ?? firstMark.get(reuse.name);
      if (!from || reuse.turn > turnOnScreen || !reuse.callingDept) continue;
      const id = `${from}>${reuse.callingDept.toLowerCase()}`;
      links.set(id, { id, from, department: reuse.callingDept });
    }
    return [...links.values()];
  }), [runView.lines, forgeFeeds, turnOnScreen]);
  const fieldFor = (index: number): RunField | undefined => {
    if (!runView.crowd[index]) return undefined;
    const base = runView.fieldOf(index);
    return gridMode === 'forge' ? { ...base, marks: forgeMarks[index] ?? [], links: forgeLinks[index] ?? [] } : base;
  };

  // The turn story's sentence: the larger divergence between the two colonies this turn.
  const highlight = useMemo(() => {
    const selectedTurn = recordedTurn ?? 0;
    const turnsB = new Set(snapsB.map(snap => snap.turn));
    const sharedA = sharedPlayback ? snapsA.findLast(snap => snap.turn <= selectedTurn && turnsB.has(snap.turn)) : undefined;
    const sharedTurn = sharedA?.turn;
    const sharedB = sharedTurn === undefined ? undefined : snapsB.find(snap => snap.turn === sharedTurn);
    const a = sharedPlayback
      ? (sharedA ? snapToHighlight(sharedA) : null)
      : snapsA[currentTurn] ? snapToHighlight(snapsA[currentTurn], snapsA[currentTurn - 1]) : null;
    const b = sharedPlayback
      ? (sharedB ? snapToHighlight(sharedB) : null)
      : snapsB[currentTurn] ? snapToHighlight(snapsB[currentTurn], snapsB[currentTurn - 1]) : null;
    const turn = sharedTurn ?? currentTurn + 1;
    return {
      turn,
      text: computeTurnHighlight(a, b, turn, {
        nameA,
        nameB,
        person: scenarioLabels.person,
        people: scenarioLabels.people,
        places: scenarioLabels.places,
      }),
    };
  }, [sharedPlayback, recordedTurn, snapsA, snapsB, currentTurn, nameA, nameB, scenarioLabels.person, scenarioLabels.people, scenarioLabels.places]);

  // Department label lookup for the divergence panel's chips.
  const departmentLabels = useMemo<Record<string, string>>(
    () => Object.fromEntries(scenario.departments.map((d) => [d.id, d.label])),
    [scenario.departments],
  );

  // Diff: kept on the device; off on a first visit.
  const [diffOverlayOn, setDiffOverlayOn] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem('paracosm:vizDiffOverlay') === '1';
    } catch {
      return false;
    }
  });
  const setDiffOverlay = useCallback((next: boolean) => {
    setDiffOverlayOn(next);
    try {
      window.localStorage.setItem('paracosm:vizDiffOverlay', next ? '1' : '0');
    } catch {
      /* private mode */
    }
  }, []);

  // D toggles Diff, except while typing, in the conversation beside the run, or with a dialog over the tab.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && target.matches('input, textarea, select, [contenteditable=true]')) return;
      if (helpOpen || target?.closest(`[role="dialog"], ${IN_CONVERSATION}`)) return;
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setDiffOverlay(!diffOverlayOn);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [diffOverlayOn, helpOpen, setDiffOverlay]);

  const cellDiff = useMemo<Map<string, import('./viz-diff').CellDiff> | null>(() => {
    if (!diffOverlayOn) return null;
    const aCells = aggregateByDept(sharedPlayback ? snapA : snapsA[currentTurn]);
    const bCells = aggregateByDept(sharedPlayback ? snapB : snapsB[currentTurn]);
    return computeCellDiff(aCells, bCells);
  }, [diffOverlayOn, sharedPlayback, snapA, snapB, snapsA, snapsB, currentTurn]);

  // The keyboard legend's hints, most useful first: a narrow row keeps the
  // first ones and a key to the help overlay's full list.
  const legendHints = useMemo<KeyHint[]>(() => [
    { k: '?', v: 'help' },
    { k: '1-5', v: 'mode' },
    { k: '← →', v: 'scrub turn' },
    { k: 'space', v: 'play / pause' },
    { k: 'click', v: `${scenarioLabels.person} card` },
    { k: 'esc', v: 'close popover' },
  ], [scenarioLabels.person]);

  // The shown colonies' events, all of them for the menu's counts and the chosen kind for the timeline.
  const chronicle = useMemo(() => chronicleOf(sideStateA?.events ?? [], sideStateB?.events ?? []), [sideStateA, sideStateB]);
  const shownEvents = useMemo(() => chronicleFilter === 'all' ? chronicle : chronicle.filter(event => event.kind === chronicleFilter), [chronicle, chronicleFilter]);
  const onMark = useCallback((turn: number, kind: ChronicleEvent['kind'], event: MouseEvent<HTMLButtonElement>) => {
    if (event.shiftKey) {
      event.preventDefault();
      handleJumpToReports(turn);
      return;
    }
    const index = playhead ? playhead.turns.indexOf(turn) : snapsA.findIndex(snap => snap.turn === turn);
    if (index >= 0) handleTurnChange(index);
    // A turn's tools stand each with its own mark and card in the Forge view.
    if (kind === 'forge') setGridMode('forge');
  }, [handleJumpToReports, playhead, snapsA, handleTurnChange, setGridMode]);

  // With no field to draw: the run's page as blocks while a run is on its way, and one sentence where there is none.
  // The server can have written into the page that this visitor has none. A run that plays before its first turn is in
  // says what it waits for.
  const [noRunWritten] = useState(() => bootAnswer('run') === false);
  const runRead = feed?.read ?? !isReplay;
  const emptyState = feed?.missing ? <EmptyTab kind="watch" missingReplay />
    : !runRead && (isReplay || !noRunWritten) ? <TabLoading tab="SwarmViz" failed={feed?.failed} onRetry={feed?.retry} />
      : state.isRunning ? <VizWords said>Awaiting first turn snapshot — the {scenarioLabels.place} viz will populate once the kernel reports state.</VizWords>
        : <VizEmpty place={scenarioLabels.place} />;
  const hasSnapshots = snapsA.length > 0 || snapsB.length > 0;
  const waitingForFirstTurn = start && state.isRunning && recordedA.length === 0 && recordedB.length === 0;
  const showAlert = !isReplay && hasSnapshots && alertToast;

  const diffLine = snapA && snapB
    ? `A vs B: ${snapB.population - snapA.population >= 0 ? '+' : ''}${snapB.population - snapA.population} pop, ${snapB.morale - snapA.morale >= 0 ? '+' : ''}${Math.round((snapB.morale - snapA.morale) * 100)}% morale${typeof snapA.foodReserve === 'number' && typeof snapB.foodReserve === 'number' ? `, ${snapB.foodReserve - snapA.foodReserve > 0 ? '+' : ''}${(snapB.foodReserve - snapA.foodReserve).toFixed(1)}mo food` : ''}`
    : '';

  // A phone shows one field: the pair's tab picks it, a larger run's list picks its leader.
  // Full size on a second field that is no longer shown gives way, so the first is never left hidden.
  const effectiveFocusedSide: 'a' | 'b' | null = oneField ? (isCohort ? 'a' : focusedSide ?? 'a')
    : focusedSide === 'b' && shownIds.length < 2 ? null : focusedSide;
  // A phone's leader tab stands in the shown field's head, so a pressed tab
  // moves to the other field's head: focus follows it there.
  const tabToFocus = useRef<'a' | 'b' | null>(null);
  useEffect(() => {
    const side = tabToFocus.current;
    if (!side || effectiveFocusedSide !== side) return;
    tabToFocus.current = null;
    const tabs = vizRootRef.current?.querySelectorAll<HTMLButtonElement>(`[role="tab"][data-side="${side}"]`) ?? [];
    Array.from(tabs).find(tab => tab.offsetParent !== null)?.focus({ preventScroll: true });
  }, [effectiveFocusedSide]);

  // A phone's Leaders list of a larger run opens from its key in the shown
  // field's head. A leader picked from it folds it, and focus left behind by
  // the picked row goes back to the key.
  const [leadersOpen, setLeadersOpen] = useState(false);
  const leadersId = useId();
  const leadersRefocus = useRef(false);
  const leadersFold: LeadersFold | false = oneField && isCohort ? {
    open: leadersOpen,
    onOpenChange: open => { leadersRefocus.current = !open; setLeadersOpen(open); },
    id: leadersId,
  } : false;
  useEffect(() => {
    if (!leadersRefocus.current) return;
    leadersRefocus.current = false;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    vizRootRef.current?.querySelector<HTMLButtonElement>(`button[aria-controls="${CSS.escape(leadersId)}"]`)?.focus({ preventScroll: true });
  });

  const diffKey = (
    <button
      type="button"
      onClick={() => setDiffOverlay(!diffOverlayOn)}
      aria-label={diffOverlayOn ? 'Hide A-vs-B diff overlay (D)' : 'Show A-vs-B diff overlay (D)'}
      aria-pressed={diffOverlayOn}
      title="Where the two colonies differ this turn, department by department (press D)"
      className={styles.rowKey}
    >
      Diff {diffOverlayOn ? 'on' : 'off'}
    </button>
  );
  const helpKey = (
    <button
      type="button"
      onClick={event => showHelp(event.currentTarget)}
      aria-label="Open help overlay (shortcut: ?)"
      title="What do these colors / symbols / modes mean? (press ?)"
      className={styles.rowKey}
    >
      ? Help
    </button>
  );
  const storyKey = (
    <button
      type="button"
      onClick={() => setStoryOpen(open => !open)}
      aria-expanded={storyOpen}
      aria-controls="viz-turn-story"
      className={styles.rowKey}
    >
      Turn story
    </button>
  );
  const keyKey = (
    <button
      type="button"
      onClick={() => setKeyOpen(open => !open)}
      aria-expanded={keyOpen}
      aria-controls="viz-key"
      className={styles.rowKey}
    >
      Key
    </button>
  );
  const speedMenu = (
    <select aria-label="Playback speed" value={speed} onChange={event => setSpeed(Number(event.target.value))} className={styles.rowSelect}>
      {SPEEDS.map(s => <option key={s} value={s}>{s}x</option>)}
    </select>
  );
  const latestKey = maxTurn > 1 && currentTurn < maxTurn - 1 && (
    <button
      type="button"
      onClick={() => playhead ? playhead.latest() : handleTurnChange(maxTurn - 1)}
      aria-label={`Jump to latest turn (T${maxTurn})`}
      className={styles.jumpLatest}
    >
      Latest · T{maxTurn}
      {!touchKeys && <span className={styles.jumpLatestBehind}>
        ({maxTurn - 1 - currentTurn} turn{maxTurn - 1 - currentTurn === 1 ? '' : 's'} behind)
      </span>}
    </button>
  );

  // What the key line says: the run view's marks, and what the view on screen adds.
  const anyFeatured = histories.some(history => history.at(-1)?.cells.some(cell => cell.alive && cell.featured));
  const divergedCount = (divergenceData.aliveOnlyA?.size ?? 0) + (divergenceData.aliveOnlyB?.size ?? 0);
  // Who is alive in one colony only: in Living and Divergence. Mood's rings
  // take the moods' colours, so its people carry no second colour (decision 5).
  const marksGaps = gridMode === 'living' || gridMode === 'divergence';
  const gapsShown = marksGaps && shownIds.length > 1 && divergedCount > 0;
  const moodSwatches: MoodSwatch[] | undefined = gridMode === 'mood' ? MOOD_ORDER
    .filter(mood => histories.some(history => history.at(-1)?.cells.some(cell => cell.alive && (cell.mood || 'neutral') === mood)))
    .map(mood => ({ mood, color: `var(--mood-${mood})` })) : undefined;
  const keyNote = gridMode === 'divergence'
    ? shownIds.length < 2
      // One colony on screen has nothing to differ from.
      ? (oneField ? 'Divergence compares two colonies; a phone shows one of a larger run at a time.' : 'Divergence compares two colonies: set a leader beside the chosen one in the list.')
      : `${divergedCount} ${divergedCount === 1 ? 'person is' : 'people are'} alive in one colony and not in the other.`
    : gridMode === 'ecology'
      ? 'Each quarter of a field is tinted by one reading: food, water, power and volume, stronger as it runs low.'
      : undefined;
  // The key line: the run view's marks and what the view on screen adds, with what closes it.
  const tileKey = (end?: ReactNode) => (
    <TileKey featured={anyFeatured} gap={gapsShown} lost={gapsShown} rejected={runView.anyRejected}
      sources={gridMode !== 'forge'} moods={moodSwatches} reuse={gridMode === 'forge'} note={keyNote} end={end} />
  );

  const sides = (['a', 'b'] as const).slice(0, shownIds.length);
  // On a phone the pair's two names are tabs in the shown field's head, and a
  // larger run's Leaders key stands there in their place.
  const picker = oneField && isCohort ? (
    <LeadersKey count={state.actorIds.length} chosen={nameA} open={leadersOpen} controls={leadersId}
      onToggle={() => setLeadersOpen(open => !open)} />
  ) : oneField && sides.length > 1 ? (
    <div role="tablist" aria-label="Leader panel selector" className={styles.leaderTabs}
      // The arrow keys, Home and End move between the two tabs; the tab's turn keys stay with the rest of the tab.
      onKeyDown={event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const at = Math.max(0, sides.indexOf(effectiveFocusedSide ?? 'a'));
        const to = event.key === 'Home' ? 0 : event.key === 'End' ? sides.length - 1
          : (at + (event.key === 'ArrowRight' ? 1 : sides.length - 1)) % sides.length;
        tabToFocus.current = sides[to];
        setFocusedSide(sides[to]);
      }}>
      {sides.map((side, index) => {
        const active = effectiveFocusedSide === side;
        return (
          <button key={side} type="button" role="tab" aria-selected={active} tabIndex={active ? 0 : -1} onClick={() => { tabToFocus.current = side; setFocusedSide(side); }}
            className={styles.leaderTab} data-side={side}>
            <span className={styles.leaderTabNumber}>{(slots[index] ?? index) + 1}</span> {side === 'a' ? nameA : nameB}
          </button>
        );
      })}
    </div>
  ) : undefined;
  const fields = (
    <div className={styles.fields} data-fields={sides.length}>
      <div className={styles.fieldRow}>
        {sides.map((side, index) => {
          const id = shownIds[index];
          const leader = index === 0 ? leaderA : leaderB;
          const name = index === 0 ? nameA : nameB;
          const history = histories[index] ?? [];
          const shown = history.at(-1);
          const other = histories[1 - index]?.at(-1);
          const hidden = effectiveFocusedSide !== null && effectiveFocusedSide !== side;
          const forge = index === 0 ? forgeFeeds.a : forgeFeeds.b;
          return (
            <VizField key={`${side}:${id}`} number={(slots[index] ?? index) + 1} name={name}
              nameAuthored={leader?.aiAuthorship?.fields.includes('name') === true}
              archetype={leader?.archetype ?? ''} archetypeAuthored={leader?.aiAuthorship?.fields.includes('archetype') === true}
              shown={shown} before={history.at(-2)} turns={Math.max(state.maxTurns, maxTurn - (start && !playhead ? 1 : 0), shown?.turn ?? 0)}
              side={side} hidden={hidden} picker={hidden ? undefined : picker}>
              <LivingSwarmGrid
                // A grid a leader: a card open on one colony never stands over another's people.
                key={`${side}:${id}`}
                vizPanel
                header={null}
                nameLabels="featured"
                maxAlwaysOnNames={3}
                run={fieldFor(index)}
                snapshot={shown}
                paused={Boolean(paused)}
                turnHoldMs={TURN_STEP_MS / speed}
                previousSnapshot={history.at(-2)}
                snapshotHistory={history}
                actorName={name}
                actorArchetype={leader?.archetype ?? ''}
                leaderUnit={leader?.unit ?? ''}
                sideColor={side === 'a' ? 'var(--vis)' : 'var(--eng)'}
                side={side}
                lagTurns={index === 0 ? (snapATurn < snapBTurn ? snapBTurn - snapATurn : 0) : (snapBTurn < snapATurn ? snapATurn - snapBTurn : 0)}
                mode={gridMode}
                hexacoById={hexacoById}
                leaderHexaco={hexacoOf(leader)}
                forgeAttempts={forge.attempts}
                reuseCalls={forge.reuses}
                divergedIds={marksGaps ? (index === 0 ? divergenceData.aliveOnlyA : divergenceData.aliveOnlyB) : undefined}
                lostIds={marksGaps ? aliveOnlyHere(other, shown) : undefined}
                siblingHoveredId={index === 0 ? hoveredB : hoveredA}
                onHoverChange={index === 0 ? setHoveredA : setHoveredB}
                // Find marks its matches only while it is open.
                searchQuery={findOpen ? searchQuery : ''}
                settings={gridSettings}
                startTime={startingColony?.time ?? scenario.setup?.defaultStartTime}
                focusedSide={effectiveFocusedSide}
                onToggleFocus={oneField || shownIds.length < 2 ? undefined : toggleFocus}
                // The colony the grid draws: the leader's own place among the run's.
                onOpenChat={(person, agentId) => handleOpenChat(person, agentId, placeOf(id, index))}
                eventFilter={chronicleFilter}
                chronicleHover={hoveredChronicleEvent}
              />
            </VizField>
          );
        })}
      </div>
    </div>
  );

  // The figures a larger run's list can rank its leaders by: the scenario's own.
  const leaderMetrics = scenario.ui.headerMetrics;

  return (
    <div
      ref={vizRootRef}
      className={`viz-content ${styles.root}`}
      // ? opens this tab's own help (the key listener above), so the
      // page's shortcuts overlay leaves the key to it: ShortcutsOverlay.tsx.
      data-own-help-key={hasSnapshots ? '?' : undefined}
    >
      {hasSnapshots ? <>
        <div className={styles.toolbar}>
          {/* One row at every width (OneRowScroller). Below 900 px Diff, Help
              and Turn story stand in More; a row still wider than the window
              scrolls sideways with its Previous and Next keys. */}
          <OneRowScroller label="toolbar keys" rowClassName={styles.row}>
            <div className={styles.views}>
              <GridModePills
                mode={gridMode}
                onChange={setGridMode}
                counts={{
                  forge: forgeFeeds.a.attempts.filter(a => a.approved).length + forgeFeeds.b.attempts.filter(a => a.approved).length,
                  divergence: divergedCount,
                }}
                labels={scenarioLabels}
              />
            </div>
            {talk && (
              // A phone's row has room for the mark alone.
              <button type="button" data-talk-key="" onClick={event => talk.toggle(event.currentTarget)}
                aria-label={TALK_NAME} title={TALK_NAME} aria-expanded={talk.open} aria-controls="tabpanel-chat"
                className={oneField ? `${styles.rowKey} ${styles.iconKey}` : styles.rowKey}>
                <TalkGlyph />{!oneField && TALK}
              </button>
            )}
            {gridMode === 'forge' && (
              <button type="button" aria-haspopup="dialog" onClick={(e) => forgeView.openToolbox(e.currentTarget, 'viz')} className={styles.rowKey}>
                {vizToolboxKey(toolRegistry.list.length)}
              </button>
            )}
            <button type="button" onClick={() => setFindOpen(open => !open)} aria-label="Find a person" aria-expanded={findOpen}
              aria-controls="viz-find" title={`Find a ${scenarioLabels.person} by name, department, role or mood (press /)`} className={`${styles.rowKey} ${styles.iconKey}`}>
              <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><circle cx="7.5" cy="7.5" r="5" /><path d="M11.5 11.5l4.5 4.5" /></svg>
            </button>
            <select aria-label="Events shown" value={chronicleFilter} onChange={event => setChronicleFilter(event.target.value as ChronicleFilter)} className={styles.rowSelect}>
              {CHRONICLE_FILTERS.map(filter => {
                const n = filter.key === 'all' ? chronicle.length : chronicle.filter(event => event.kind === filter.key).length;
                // The menu's own name says events: on a phone its first word is enough, and the row keeps its keys in view.
                return <option key={filter.key} value={filter.key}>{oneField && filter.key === 'all' ? 'All' : filter.label} · {n}</option>;
              })}
            </select>
            {!touchKeys && storyKey}
            <button
              type="button"
              onClick={() => setOverflowOpen(o => !o)}
              aria-label={overflowOpen
                ? (touchKeys ? 'Hide more tools' : 'Hide advanced tools')
                : (touchKeys ? `Show more tools (turn story, diff, help, ${oneField ? 'key, ' : ''}speed, stats, export, settings)` : 'Show advanced tools (stats, export, settings)')}
              aria-expanded={overflowOpen}
              title={overflowOpen ? 'Hide tools' : touchKeys ? `Turn story · Diff · Help · ${oneField ? 'Key · ' : ''}Speed · Stats · Export · Settings` : 'Stats · Export · Settings'}
              className={[styles.rowKey, styles.iconKey, overflowOpen ? styles.rowKeyOpen : ''].filter(Boolean).join(' ')}
            >
              {'⋯'}
            </button>
            {!touchKeys && diffKey}
            {!touchKeys && helpKey}
          </OneRowScroller>
          {overflowOpen && (
            <OneRowScroller label="Viz tools" role="toolbar" ariaLabel="Viz tools" rowClassName={styles.toolsRow}>
              {touchKeys && storyKey}
              {touchKeys && diffKey}
              {touchKeys && helpKey}
              {oneField && keyKey}
              {touchKeys && speedMenu}
              <button
                type="button"
                onClick={event => {
                  summaryOpener.current = event.currentTarget;
                  setSummaryOpen(true);
                }}
                aria-label="Open run summary"
                title="Run summary (cumulative totals)"
                className={styles.rowKey}
              >
                Stats
              </button>
              <ExportMenu
                recording={recording}
                onExportPng={handleExportPng}
                onExportJson={handleExportJson}
                onToggleRecording={recording ? stopTimelapse : startTimelapse}
              />
              <button
                type="button"
                onClick={() => setSettingsOpen(o => !o)}
                aria-label="Open grid settings"
                aria-expanded={settingsOpen}
                title="Viz settings"
                className={[styles.rowKey, settingsOpen ? styles.rowKeyOpen : ''].filter(Boolean).join(' ')}
              >
                {'⚙'}
              </button>
            </OneRowScroller>
          )}
        </div>
        <div ref={vizBodyRef} className={styles.body} data-viz-layout="">
          {findOpen && (
            <div id="viz-find" className={styles.band}>
              <ColonistSearch value={searchQuery} onChange={setSearchQuery} matches={searchMatches} autoFocus
                onPick={m => setSearchQuery(m.cell.name)} />
            </div>
          )}
          {storyOpen && (
            <section id="viz-turn-story" role="region" aria-label="Turn story" className={styles.story}>
              {/* The story reads the recorded turn on screen (the banner counts from 0), the leaders on screen first. */}
              <TurnBanner state={state} currentTurn={((playhead ? playhead.turns[currentTurn] : snapsA[currentTurn]?.turn) ?? currentTurn + 1) - 1}
                linesTarget={null} cohortGridShown={false} first={shownIds} />
              <HighlightStrip text={highlight.text} turn={highlight.turn} />
              <TimelineSparkline
                snapsA={snapsA}
                snapsB={snapsB}
                currentTurn={currentTurn}
                onJumpToTurn={handleTurnChange}
                hoveredTurn={hoveredTurn}
                onHoverTurnChange={setHoveredTurn}
              />
              {!isCohort && diffLine && <p className={styles.diffLine}>{diffLine}</p>}
            </section>
          )}
          {diffOverlayOn && cellDiff && (
            <div className={styles.band}><DivergenceDetail diff={cellDiff} departmentLabels={departmentLabels} /></div>
          )}
          {gridMode === 'ecology' && !state.actorIds.some(id => {
            const snaps = snapshotMap[id] ?? [];
            return hasEcologyReadings(snaps[currentTurn] ?? snaps[snaps.length - 1]);
          }) && (
            <div role="status" className={`${styles.band} ${styles.ecologyNone}`}>
              <span>Ecology draws food, water, power and pressurized volume. This run holds none of them.</span>
              <button type="button" onClick={() => setGridMode('living')} className={styles.rowKey}>
                Back to Living
              </button>
            </div>
          )}
          <TurnProgress
            eventsA={(sideStateA?.events ?? []) as Array<{ type: string; turn?: number; data?: Record<string, unknown> }>}
            eventsB={(sideStateB?.events ?? []) as Array<{ type: string; turn?: number; data?: Record<string, unknown> }>}
            totalDepartments={scenario.departments.length}
          />
          {waitingForFirstTurn && <p className={styles.diffLine} role="status">Awaiting first turn snapshot.</p>}
          <div className={styles.stage} data-one-field={oneField || undefined} data-many={isCohort || undefined}>
            {isCohort ? (
              <CohortFields look="list" folds={leadersFold} state={state} snapshots={snapshotMap} turn={turnOnScreen} slots={slots}
                metrics={leaderMetrics} running={playing} speed={speed} onChoose={chooseLeader} onBeside={setBeside}>
                {fields}
              </CohortFields>
            ) : fields}
            {runView.card && <div className={styles.cardSlot}>{runView.card}</div>}
            {/* Live notices stand over the top of the fields. */}
            <div className={styles.notices} data-live-notices="">
              <div
                role="status"
                aria-label="Viz threshold alerts"
                aria-live="assertive"
                aria-atomic="true"
                className={showAlert ? styles.alertRegion : styles.srOnly}
              >
                {showAlert && (
                  <div
                    key={showAlert.key}
                    onClick={() => setAlertToast(null)}
                    className={styles.toast}
                    style={{
                      '--side-color': showAlert.side === 'a' ? 'var(--vis)' : 'var(--eng)',
                      '--left-accent': showAlert.kind === 'morale-crash' ? 'var(--rust)' : 'var(--amber)',
                    } as CSSProperties}
                    title={`${showAlert.message} (click to dismiss)`}
                  >
                    <div className={styles.toastKicker} style={{ '--kicker-color': showAlert.kind === 'morale-crash' ? 'var(--rust)' : 'var(--amber)' } as CSSProperties}>
                      <span>{showAlert.kind === 'morale-crash' ? '▼ Alert' : '⚠ Alert'}</span>
                      <span className={styles.toastKickerMeta}>{showAlert.side.toUpperCase()} · T{showAlert.turn}</span>
                    </div>
                    <div className={styles.toastBody}>{showAlert.message}</div>
                  </div>
                )}
              </div>
              {!isReplay && crisisToast && (
                <div
                  key={crisisToast.key}
                  role="status"
                  aria-live="polite"
                  onClick={() => setCrisisToast(null)}
                  className={styles.toast}
                  style={{
                    '--side-color': crisisToast.side === 'a' ? 'var(--vis)' : 'var(--eng)',
                    '--left-accent': 'var(--rust)',
                  } as CSSProperties}
                  title={`${crisisToast.title || `${crisisToast.category} crisis unfolding`} (click to dismiss)`}
                >
                  <div className={styles.toastKicker}>
                    <span>⚡ Crisis</span>
                    <span className={styles.toastKickerMeta}>{crisisToast.side.toUpperCase()} · T{crisisToast.turn} · {crisisToast.category}</span>
                  </div>
                  <div className={styles.toastBodyMd}>{crisisToast.title || `${crisisToast.category} crisis unfolding`}</div>
                </div>
              )}
            </div>
          </div>
          <VizTimeline
            currentTurn={currentTurn}
            turns={playhead ? playhead.turns : snapsA.map(snap => snap.turn)}
            time={snapA?.time ?? snapB?.time}
            playing={playing}
            speed={speed}
            onTurnChange={handleTurnChange}
            onPlayPause={handlePlayPause}
            onStepBack={handleStepBack}
            onStepForward={handleStepForward}
            onSpeedChange={setSpeed}
            events={shownEvents}
            onMark={onMark}
            onMarkHover={setHoveredChronicleEvent}
            latest={latestKey || undefined}
            // Below 900 px, where every key is a 44 px target, the line keeps its numbers alone.
            compact={touchKeys}
          />
          {/* On a phone the key line and the keyboard list open under the timeline from More's Key key. */}
          {oneField && keyOpen && (
            <section id="viz-key" ref={keyBand} role="region" aria-label="Key" className={styles.keyBand}>
              {tileKey()}
              <KeyLegend hints={legendHints} onShowAll={showHelp} />
            </section>
          )}
          {/* From 600 px the key line stands under the timeline, the keyboard list closing its last line or taking the line under it. */}
          {!oneField && (
            <div className={styles.keyRow}>
              {tileKey(<KeyLegend inline hints={legendHints} onShowAll={showHelp} />)}
            </div>
          )}
          {/* Turn changes told to a screen reader, without a visual change. */}
          <div aria-live="polite" aria-atomic="true" className={styles.srOnly}>
            {snapA && snapB
              ? `Turn ${Math.max(snapA.turn, snapB.turn)}. ${nameA} ${scenarioLabels.place}: ${snapA.cells.filter(c => c.alive).length} alive, ${snapA.births} born, ${snapA.deaths} died, morale ${Math.round(snapA.morale * 100)}%. ${nameB} ${scenarioLabels.place}: ${snapB.cells.filter(c => c.alive).length} alive, ${snapB.births} born, ${snapB.deaths} died, morale ${Math.round(snapB.morale * 100)}%.`
              : ''}
          </div>
        </div>
      </> : emptyState}
      {hasSnapshots && <>
        <GridHelpOverlay open={helpOpen} opener={helpOpener.current} onClose={() => setHelpOpen(false)} />
        <GridSettingsDrawer
          open={settingsOpen}
          settings={gridSettings}
          onChange={setGridSettings}
          onClose={() => setSettingsOpen(false)}
        />
        <RunSummaryDrawer
          open={summaryOpen}
          opener={summaryOpener.current}
          onClose={() => setSummaryOpen(false)}
          snapsA={snapsA}
          snapsB={snapsB}
          actorNameA={nameA}
          actorNameB={nameB}
          forgeApprovedA={forgeFeeds.a.attempts.filter(x => x.approved).length}
          forgeApprovedB={forgeFeeds.b.attempts.filter(x => x.approved).length}
          reuseCountA={forgeFeeds.a.reuses.length}
          reuseCountB={forgeFeeds.b.reuses.length}
          divergedCount={divergedCount}
        />
        <style>{`
          @keyframes paracosm-toast-in {
            0% { opacity: 0; transform: translateY(-8px); }
            100% { opacity: 1; transform: translateY(0); }
          }
          @keyframes paracosm-rec-pulse {
            0%, 100% { filter: brightness(1); }
            50%      { filter: brightness(1.2); }
          }
        `}</style>
      </>}
    </div>
  );
}
