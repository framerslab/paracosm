import type { RunFacts } from '../../hooks/useSSE';
import { watchPlaceFromHref } from '../../tab-routing';
import { colonyHistory } from '../sim/watch-grid.helpers';
import { RUN_SPEEDS, TURN_STEP_MS, type RunPlayhead, type RunSpeed } from '../../hooks/useRunPlayhead';
import { useRunExportProvenance } from '../shared/RunReportDownloads';
import { markRunPng } from '../../exports/media-metadata';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { downloadBlob, downloadJson } from '../../download';
import type { GameState, LeaderInfo } from '../../hooks/useGameState.js';
import styles from './SwarmViz.module.scss';
import { useScenarioContext, useDashboardNavigation } from '../../App';
import { leaderUnit } from '../../hooks/useScenarioLabels.helpers';
import { useToast } from '../shared/Toast';
import { startingColonySnapshot, useVizSnapshots } from './useVizSnapshots.js';
import { CohortSwarmGrid } from './CohortSwarmGrid.js';
import { TurnBanner, turnHeadline } from './TurnBanner.js';
import { VizControls } from './VizControls.js';
import { KeyLegend, type KeyHint } from './KeyLegend.js';
import { LivingSwarmGrid } from './grid/LivingSwarmGrid.js';
import { GridModePills, gridModeHint, type GridMode } from './grid/GridModePills.js';
import { GridHelpOverlay } from './grid/GridHelpOverlay.js';
import { useMediaQuery, NARROW_QUERY, PHONE_QUERY, TOUCH_KEYS_QUERY } from './grid/useMediaQuery.js';
import { TimelineSparkline } from './grid/TimelineSparkline.js';
import { EventChronicle, type ChronicleFilter, type ChronicleEvent } from './grid/EventChronicle.js';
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
import { VizLegendBar } from './VizLegendBar';
import { DivergenceDetail } from './DivergenceDetail';
import { computeTurnHighlight, snapToHighlight } from './viz-highlights';
import { computeCellDiff, type DiffCell } from './viz-diff';
import { DEPARTMENT_COLORS, DEFAULT_DEPT_COLOR } from './viz-types';

/** Tiny keyboard-shortcut chip for the footer legend. Kept local since
 *  it's only used in the viz tab footer. */
/**
 * Aggregate alive cells of a TurnSnapshot into per-department DiffCell
 * entries — one row per department label, with the agent count and the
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

import {
  computeDivergence,
  type CellSnapshot,
  type TurnSnapshot,
} from './viz-types.js';

interface HexacoShape { O: number; C: number; E: number; A: number; Em: number; HH: number }

interface SwarmVizProps {
  startingColony?: RunFacts['startingColony'];
  isReplay: boolean;
  playhead?: RunPlayhead;
  stoppedPair?: boolean;
  state: GameState;
  /** Opens Chat with a person: by id and colony (their place among the run's, from 0) where the card knows them. */
  onNavigateToChat?: (colonistName: string, agentId?: string, colony?: number) => void;
}

/** True when a snapshot carries any of the four readings ECOLOGY draws. */
function hasEcologyReadings(snap: TurnSnapshot | undefined): boolean {
  if (!snap) return false;
  return [snap.foodReserve, snap.waterLitersPerDay, snap.powerKw, snap.pressurizedVolumeM3].some(v => typeof v === 'number');
}

/** A control Space presses: the tab's playback shortcut leaves Space to it. */
const PRESSABLE = 'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"], [role="tab"]';

/**
 * The Viz panel as a picture holds it, for the PNG export and the timelapse.
 *
 * Undo the body's scroll offset when placing its canvases. On compact
 * layouts the whole body scrolls, including playback. On desktop only the
 * content area scrolls, so extend the picture only if a canvas needs room.
 */
function panelLaidOut(root: HTMLElement, body: HTMLElement | null) {
  const view = root.getBoundingClientRect();
  const desktop = body?.classList.contains(styles.content);
  const beyondView = body && !desktop ? Math.max(0, body.scrollHeight - body.clientHeight) : 0;
  const scrolled = body ? body.scrollTop : 0;
  const height = body && desktop
    ? Array.from(body.querySelectorAll('canvas')).reduce((bottom, canvas) => {
        const rect = canvas.getBoundingClientRect();
        return rect.height > 0 ? Math.max(bottom, rect.bottom - view.top + scrolled) : bottom;
      }, view.height)
    : view.height + beyondView;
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
 * VIZ tab composition root. Uses the shared pair playhead and owns grid mode, palette,
 * chronicle filter, focused-side, and timelapse recording. Delegates
 * everything visual to LivingSwarmGrid (canvas + HUD + popovers) and
 * the strip widgets (TurnBanner, TimelineSparkline, EventChronicle).
 */
export function SwarmViz({ state, isReplay, playhead, stoppedPair = false, startingColony, onNavigateToChat }: SwarmVizProps) {
  const provenance = useRunExportProvenance();
  const snapshotMap = useVizSnapshots(state);
  const start = useMemo(() => startingColony && startingColonySnapshot(startingColony), [startingColony]);
  const selected = typeof playhead?.selected === 'number' ? playhead.selected : playhead?.newest ?? 0;
  // Cohort-aware focus-pair: SwarmViz's living-swarm grid is built for
  // exactly two side-by-side panels (side='a' + side='b' on each
  // LivingSwarmGrid prop). For cohort runs the user picks which two
  // actors land on those panels via the focus-pair selector below;
  // the rest of the cohort stays accessible by rotating the picker.
  // Default + back-compat for pair runs: actorIds[0]/[1].
  const defaultAId = state.actorIds[0];
  const defaultBId = state.actorIds[1];
  const [pickedAId, setPickedAId] = useState<string | undefined>(defaultAId);
  const [pickedBId, setPickedBId] = useState<string | undefined>(defaultBId);
  useEffect(() => {
    if (pickedAId && !state.actorIds.includes(pickedAId)) setPickedAId(defaultAId);
    if (pickedBId && !state.actorIds.includes(pickedBId)) setPickedBId(defaultBId);
  }, [state.actorIds, pickedAId, pickedBId, defaultAId, defaultBId]);
  const firstLeaderId = pickedAId ?? defaultAId;
  const secondLeaderId = pickedBId ?? defaultBId;
  const recordedA = (firstLeaderId ? snapshotMap[firstLeaderId] : undefined) ?? [];
  const recordedB = (secondLeaderId ? snapshotMap[secondLeaderId] : undefined) ?? [];
  const snapsA = start ? [start, ...recordedA] : recordedA;
  const snapsB = start ? [start, ...recordedB] : recordedB;
  const sideStateA = firstLeaderId ? state.actors[firstLeaderId] : null;
  const sideStateB = secondLeaderId ? state.actors[secondLeaderId] : null;
  const isCohort = state.actorIds.length > 2;
  // View mode: 'pair' renders the existing two-panel A/B layout with
  // the cohort focus-pair picker. 'cohort' replaces that with a
  // horizontally-scrolling CohortSwarmGrid showing every actor's
  // living-swarm panel lazy-mounted side-by-side. Pair runs always
  // stay in 'pair'; cohort runs default to 'cohort' so users land
  // on the all-actor view first and opt into pair drill-in via the
  // toggle.
  const [vizMode, setVizMode] = useState<'pair' | 'cohort'>(isCohort ? 'cohort' : 'pair');
  useEffect(() => {
    setVizMode(isCohort ? 'cohort' : 'pair');
  }, [isCohort]);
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

  // Grid mode (new living-colony grid). Shared across both leaders so
  // tabs toggle in lockstep. Persisted to localStorage so the user's
  // last-picked mode survives a page reload.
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

  const { toast } = useToast();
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
      if (stoppedPair && !playing && currentTurn === maxTurn - 1) playhead.restart();
      else playhead.toggle();
      return;
    }
    if (maxTurn <= 1) return;
    setPlaying(p => {
      if (!p && currentTurn >= maxTurn - 1) setCurrentTurn(0);
      return !p;
    });
  }, [currentTurn, maxTurn, playhead, playing, stoppedPair]);

  // Viz exposes indices to its existing controls. Shared playback uses the
  // recorded turn number, even when one side skipped a snapshot.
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

  // Cross-tab nav: switch to Reports and scroll to the given turn's
  // detail section. Fired by the chronicle strip on shift+click so
  // users can jump from "I saw this event happened" to "show me the
  // full breakdown of that turn" without manually changing tabs.
  const navigateTab = useDashboardNavigation();
  const handleJumpToReports = useCallback((turn: number) => {
    navigateTab('reports');
    // Let the Reports tab render before attempting to scroll — the
    // section element doesn't exist until ReportView mounts.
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
  // Event-kind filter shared between EventChronicle (strip above the
  // viz panels) and each LivingSwarmGrid (main canvas). Prior to
  // lifting this to SwarmViz, clicking BIRTHS / DEATHS / FORGES /
  // CRISES only hid entries in the chronicle strip — the canvas
  // flares continued to fire for every event regardless. Controlled
  // pattern keeps a single source of truth for both widgets.
  const [chronicleFilter, setChronicleFilter] = useState<ChronicleFilter>('all');
  // Hovered chronicle event — propagated to LivingSwarmGrid so the
  // matching side's panel flashes the event's category color while
  // the cursor is on the pill. Makes the chronicle row feel connected
  // to the main canvas instead of a detached dot strip.
  const [hoveredChronicleEvent, setHoveredChronicleEvent] = useState<
    { kind: ChronicleEvent['kind']; side: 'a' | 'b'; turn: number } | null
  >(null);
  const [searchQuery, setSearchQuery] = useState('');
  // Latest crisis event that hasn't been dismissed — drives the toast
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

  // gridSettings is declared here BEFORE any effect that reads it in a
  // dependency array. Previously it was declared further below, which
  // caused a TDZ "Cannot access before initialization" error in the
  // minified bundle because React dep-arrays evaluate inline during
  // render (unlike the effect bodies themselves).
  const [gridSettings, setGridSettingsState] = useState<GridSettings>(() => {
    // Schema version tagged into localStorage so default-changes
    // propagate to users with older stored settings. Bumping when a
    // default flips (v2 turned `deptLabels` off, v3 a switch since removed) forces a
    // clean reset for existing localStorage entries instead of letting
    // the stored value override the new default. Keys of switches since
    // removed are dropped on read (storedGridSettings), with no reset.
    const SETTINGS_VERSION = 3;
    try {
      const raw = localStorage.getItem('paracosm:gridSettings');
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, unknown> & { __v?: number };
        if (parsed.__v === SETTINGS_VERSION) {
          return storedGridSettings(parsed);
        }
        // Stale schema — drop the stored blob and use defaults.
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

  // Scan both event streams for the most recent un-toasted crisis.
  // Dedup across component remounts (e.g. user navigates to About tab
  // and back) via sessionStorage — keeping the Set in a local ref would
  // reset on every remount and the user would see the same crisis toast
  // replay each time they return to the Sim tab.
  //
  // Gated on `state.isRunning` so completed / historical runs don't
  // fire toasts on mount. User feedback that transient notifications
  // popping on Viz tab open "makes no sense" — a finished sim's past
  // crises aren't fresh news; the user is inspecting historical data,
  // not monitoring a live run.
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
        // Cap at 200 entries to bound session storage growth.
        const arr = [...s].slice(-200);
        sessionStorage.setItem(storageKey, JSON.stringify(arr));
      } catch {
        /* silent */
      }
    };
    const seen = readSeen();
    type Evt = { type: string; turn?: number; data?: Record<string, unknown> };
    const findLatest = () => {
      let best: { key: string; side: 'a' | 'b'; turn: number; category: string; title: string } | null = null;
      const slots: Array<{ side: 'a' | 'b'; actorName: string }> = [];
      if (firstLeaderId) slots.push({ side: 'a', actorName: firstLeaderId });
      if (secondLeaderId) slots.push({ side: 'b', actorName: secondLeaderId });
      for (const { side, actorName } of slots) {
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
  }, [state.actorIds, state.actors, gridSettings.alerts, isReplay, state.isRunning]);

  // Dismiss crisis toast after timeout.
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

  // Threshold alerts: fire when morale or food crosses a critical
  // boundary for either leader. Dedup per (side, turn, kind) so the
  // same alert isn't repeated after a render.
  type AlertKind = 'morale-crash' | 'food-low';
  const [alertToast, setAlertToast] = useState<{
    key: string;
    side: 'a' | 'b';
    turn: number;
    kind: AlertKind;
    message: string;
    expiresAt: number;
  } | null>(null);
  // Seen-alert dedup: backed by sessionStorage so the same morale/food
  // alert doesn't replay every time the user navigates away and back.
  // useRef alone resets on remount — tab switches within the SPA would
  // surface every historical threshold crossing as a fresh toast.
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
    // Same reasoning as the crisis toast above: historical threshold
    // crossings from a completed sim aren't fresh news. Only surface
    // alerts while the sim is actively running so the user isn't
    // spammed on tab open with past morale crashes and food drops.
    if (isReplay || !state.isRunning) return;
    const seen = readSeenAlerts();
    const fire = (key: string, toast: Omit<
      NonNullable<typeof alertToast>,
      'key' | 'expiresAt'
    >) => {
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

  // Palette cycler — cycles through warm amber (default), cool cyan,
  // monochrome. Persists to localStorage.
  type PaletteKey = 'amber' | 'cool' | 'mono';
  const [palette, setPaletteState] = useState<PaletteKey>(() => {
    try {
      const raw = localStorage.getItem('paracosm:gridPalette');
      if (raw === 'cool' || raw === 'mono' || raw === 'amber') return raw;
    } catch {
      /* silent */
    }
    return 'amber';
  });
  const setPalette = useCallback((p: PaletteKey) => {
    setPaletteState(p);
    try {
      localStorage.setItem('paracosm:gridPalette', p);
    } catch {
      /* silent */
    }
  }, []);
  const cyclePalette = useCallback(() => {
    setPalette(palette === 'amber' ? 'cool' : palette === 'cool' ? 'mono' : 'amber');
  }, [palette, setPalette]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryOpener = useRef<HTMLElement | null>(null);
  // Overflow reveal: collapses palette / STATS / Export / Settings
  // behind a single "⋯" toggle so the top strip defaults to
  // {mode pills + more + help}. Expanded state is not persisted —
  // the default collapsed state is the intended look; opening it
  // is a short-lived "I need a tool" gesture.
  const [overflowOpen, setOverflowOpen] = useState(false);
  // A forge mark of the event strip opens its tool's trace, and FORGE mode's
  // key the forged toolbox, each over this tab's living grid.
  const forgeView = useForgeView();
  const toolRegistry = useToolContext();
  const openForgeMark = useCallback((toolName: string, side: 'a' | 'b', eventId?: string, opener?: HTMLElement): boolean => {
    const actorName = side === 'a' ? firstLeaderId : secondLeaderId;
    const actorIndex = actorName ? state.actorIds.indexOf(actorName) : -1;
    const entry = actorIndex >= 0 ? toolRegistry.getEntryFor(actorIndex, toolName) : undefined;
    if (!entry) return false;
    // A turn alone cannot tell two attempts of one turn apart: the mark's own
    // frame names its attempt, and the trace opens at the latest when none matches.
    const attempt = entry.attempts.find(a => a.eventId === eventId)?.attempt;
    forgeView.openTrace({ actorIndex, toolName, attempt }, opener, 'viz');
    return true;
  }, [firstLeaderId, secondLeaderId, state.actorIds, toolRegistry, forgeView]);
  const [focusedSide, setFocusedSide] = useState<'a' | 'b' | null>(null);
  const addressedPlace = playhead ? watchPlaceFromHref(window.location.href) : 0;
  useEffect(() => {
    setFocusedSide(addressedPlace === 1 ? 'b' : null);
  }, [addressedPlace]);
  const toggleFocus = useCallback((side: 'a' | 'b') => {
    setFocusedSide(prev => (prev === side ? null : side));
  }, []);
  // Note: gridSettings is hoisted above (near crisisToast) so effects
  // that depend on it can register without triggering a TDZ in minified
  // production bundles.

  // useSoundCues depends on forgeFeeds which is memoized further down
  // in the hook block; the hook body is called later but its argument
  // object is evaluated inline here. The call is now hoisted AFTER
  // forgeFeeds below to avoid TDZ in minified bundles.

  // Snap + leader derivations hoisted here (pre-callback) so any hook
  // that captures them in its dependency array — handleExportJson,
  // searchMatchesMemo, useSoundCues — doesn't hit a TDZ in minified
  // production bundles. Deps evaluate inline during render, so every
  // variable referenced by any hook's deps array MUST appear above the
  // hook. React component scope is one giant `let` block after
  // minification, so forward refs are runtime errors not parse errors.
  const snapA = playhead ? colonyHistory(snapsA, recordedTurn ?? 0).at(-1) : snapsA[currentTurn] ?? snapsA.at(-1);
  const snapB = playhead ? colonyHistory(snapsB, recordedTurn ?? 0).at(-1) : snapsB[currentTurn] ?? snapsB.at(-1);
  const snapATurn = snapA?.turn ?? 0;
  const snapBTurn = snapB?.turn ?? 0;
  const defaultPreset = scenario.presets.find(p => p.id === 'default');
  // Server populates `leaders` (engine field name) post-rename; legacy
  // `actors` alias stays on older fixtures. Read leaders first so the
  // VIZ panel labels carry the loaded scenario's commander names during
  // the launch window before SSE status fires.
  const presetLeaders = defaultPreset?.leaders ?? defaultPreset?.actors;
  const presetA: LeaderInfo | null = presetLeaders?.[0]
    ? { name: presetLeaders[0].name, archetype: presetLeaders[0].archetype, unit: leaderUnit(scenario, 0), hexaco: presetLeaders[0].hexaco, instructions: presetLeaders[0].instructions, quote: '' }
    : null;
  const presetB: LeaderInfo | null = presetLeaders?.[1]
    ? { name: presetLeaders[1].name, archetype: presetLeaders[1].archetype, unit: leaderUnit(scenario, 1), hexaco: presetLeaders[1].hexaco, instructions: presetLeaders[1].instructions, quote: '' }
    : null;
  const leaderA = sideStateA?.leader ?? presetA;
  const leaderB = sideStateB?.leader ?? presetB;

  // Timelapse recording state. Uses MediaRecorder on a composite
  // canvas stream so the user can capture a short webm of the viz.
  const vizRootRef = useRef<HTMLDivElement | null>(null);
  // The panel's one scroll on a phone and on a short screen (styles.body).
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
      console.warn('MediaRecorder unavailable — timelapse skipped');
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
      const whole = panelLaidOut(r, vizBodyRef.current);
      // One scale for both axes, the panel centred in the frame. The frame's
      // size is set as the recording starts (640 x 360 at least); the panel
      // can be narrower than it, and its size can change under the recording
      // (a turn's words, the More panel), so the grids keep their proportions
      // and the frame's spare room stays the background's.
      const scale = Math.min(c.width / Math.max(1, whole.width), c.height / Math.max(1, whole.height));
      const left = (c.width - whole.width * scale) / 2;
      const top = (c.height - whole.height * scale) / 2;
      const allCanvases = Array.from(r.querySelectorAll('canvas')) as HTMLCanvasElement[];
      for (const cv of allCanvases) {
        const at = whole.place(cv);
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
      leaderA: { name: leaderA?.name ?? 'Leader A', archetype: leaderA?.archetype ?? '' },
      leaderB: { name: leaderB?.name ?? 'Leader B', archetype: leaderB?.archetype ?? '' },
      currentTurn,
      snapshots: { a: snapsA, b: snapsB },
      events: { a: sideStateA?.events ?? [], b: sideStateB?.events ?? [] },
    };
    downloadJson(
      JSON.stringify(payload, null, 2),
      `paracosm-replay-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`,
    );
  }, [provenance, currentTurn, leaderA, leaderB, snapsA, snapsB, sideStateA, sideStateB]);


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
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // A dialog over the tab keeps its own keys, the forge view's trace and
      // toolbox among them; Escape still closes the help, and from inside the
      // help, which holds focus while open, ? closes it as it says.
      const dialog = target?.closest('[role="dialog"]');
      const helpKey = e.key === '?' || (e.shiftKey && e.key === '/');
      if (e.key !== 'Escape' && dialog && !(helpKey && dialog.hasAttribute('data-viz-help'))) return;
      // While the help is open the panel behind it keeps still, wherever
      // focus has gone: only Escape and ? reach the tab, to close it.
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
      else if (e.key === '1') { e.preventDefault(); setGridMode('living'); }
      else if (e.key === '2') { e.preventDefault(); setGridMode('mood'); }
      else if (e.key === '3') { e.preventDefault(); setGridMode('forge'); }
      else if (e.key === '4') { e.preventDefault(); setGridMode('ecology'); }
      else if (e.key === '5') { e.preventDefault(); setGridMode('divergence'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleStepBack, handleStepForward, handlePlayPause, helpOpen, playhead, setGridMode, sharedPlayback]);

  // Per-side snapshot resolution with lag tolerance. Two leaders run in
  // parallel via Promise.all, but one side can lag by 10-30 seconds
  // mid-turn (LLM calls are not perfectly synchronized). When the
  // playhead auto-advances to max(snapsA.length, snapsB.length) - 1,
  // the lagging side's `snaps[currentTurn]` is undefined and the grid
  // renders the empty "No snapshot yet" state even though that leader
  // has plenty of earlier snapshots to show. Fall back to the most
  // recent snapshot that side has so both columns always render real
  // colony data. The lag indicator below the header (turn N, lagging)
  // tells the viewer when the two sides are not at the same playhead.
  // snap + leader derivations now live above the export callbacks so
  // their deps arrays can reference leaderA/leaderB without TDZ.

  // Memoize search matches: recomputes only when the query or either
  // snapshot changes. Previously re-ran on every parent re-render,
  // which fires roughly per animation frame via child tickClock bumps.
  const searchMatchesMemo = useMemo<SearchMatch[]>(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return [];
    const cellMatches = (c: CellSnapshot): boolean => {
      const hay = `${c.name} ${c.department} ${c.role} ${c.mood}`.toLowerCase();
      return tokens.every(t => hay.includes(t));
    };
    return [
      ...(snapA?.cells ?? [])
        .filter(c => c.alive && cellMatches(c))
        .map(cell => ({
          cell,
          side: 'a' as const,
          actorName: leaderA?.name ?? 'Leader A',
          sideColor: '#e8b44a',
        })),
      ...(snapB?.cells ?? [])
        .filter(c => c.alive && cellMatches(c))
        .map(cell => ({
          cell,
          side: 'b' as const,
          actorName: leaderB?.name ?? 'Leader B',
          sideColor: '#4ecdc4',
        })),
    ];
  }, [searchQuery, snapA, snapB, leaderA, leaderB]);

  const divergenceData = useMemo(() => computeDivergence(snapA, snapB), [snapA, snapB]);

  /**
   * HEXACO lookup is built from agent_reactions events, which carry a
   * full trait vector per colonist per turn. CellSnapshot does not
   * include hexaco, so we scan events on each side and capture the
   * latest HEXACO seen for each name/agentId.
   */
  /**
   * Per-side forge attempt + reuse ledger. Derived from the raw event
   * stream so the forge automaton mode sees every birth, rejection,
   * and cross-dept reuse call as particles / tracers / orbits.
   * Idempotent via the forge state's seenForgeKeys set, so this can
   * rebuild on each render without duplicate particles.
   */
  const forgeFeeds = useMemo(() => {
    type Attempt = { turn: number; eventIndex: number; department: string; name: string; approved: boolean; confidence?: number };
    type Reuse = { turn: number; originDept: string; callingDept: string; name: string };
    const feed: Record<'a' | 'b', { attempts: Attempt[]; reuses: Reuse[] }> = {
      a: { attempts: [], reuses: [] },
      b: { attempts: [], reuses: [] },
    };
    const slots: Array<{ side: 'a' | 'b'; actorName: string }> = [];
    if (firstLeaderId) slots.push({ side: 'a', actorName: firstLeaderId });
    if (secondLeaderId) slots.push({ side: 'b', actorName: secondLeaderId });
    for (const { side, actorName } of slots) {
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
            feed[side].reuses.push({
              turn: thisTurn,
              originDept: firstDept,
              callingDept: dept,
              name,
            });
          } else if (firstDept && firstDept !== dept) {
            // Cross-dept mention on same turn counts as reuse too.
            feed[side].reuses.push({
              turn: thisTurn,
              originDept: firstDept,
              callingDept: dept,
              name,
            });
          }
        }
      }
    }
    return feed;
  }, [state]);

  // Now that forgeFeeds exists, wire up sound cues. The hook internally
  // guards on `enabled` so it's cheap when sound is off.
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
    for (const actorName of state.actorIds) {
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
  }, [state]);

  /** A leader's place among the run's colonies, as Chat's address counts them; `fallback` where the leader is not known. */
  const placeOf = (leaderId: string | null | undefined, fallback: number): number => {
    const place = leaderId ? state.actorIds.indexOf(leaderId) : -1;
    return place >= 0 ? place : fallback;
  };

  const handleOpenChat = useCallback((name: string, agentId?: string, colony?: number) => {
    onNavigateToChat?.(name, agentId, colony);
  }, [onNavigateToChat]);

  // Media-query hooks MUST be called unconditionally before any
  // early return. A previous iteration had them below the
  // `maxTurn === 0` guard — that broke the Rules of Hooks whenever
  // the user switched from a running sim (hooks fire) to the empty
  // state (hooks don't fire), producing React error #310.
  const narrow = useMediaQuery(NARROW_QUERY);
  const short = useMediaQuery('(max-height: 500px)');
  const splitPlayback = !narrow && !short;
  const phone = useMediaQuery(PHONE_QUERY);
  // Below 900 px the toolbar's diff and help keys stand in its More panel.
  const touchKeys = useMediaQuery(TOUCH_KEYS_QUERY);
  // On a phone the turn lines stand below the living grid, inside the grid's
  // own scroll window, in the pair view and the cohort view alike: this is
  // where TurnBanner draws them.
  const [turnLinesSlot, setTurnLinesSlot] = useState<HTMLElement | null>(null);

  // Highlight + legend + diff-overlay hooks. Same Rules-of-Hooks
  // constraint as the media-query hooks above: must run on every render
  // including the maxTurn === 0 empty-state branch, otherwise React
  // throws #310 on the transition between empty-state and populated.
  // Highlight strip: pure derivation from the current snapshot pair.
  // Each snapshot counts its own turn's births and deaths;
  // computeTurnHighlight picks the largest divergence and returns one
  // templated sentence in the actors' names and the scenario's nouns.
  // Recomputes on turn change. Nothing async, no LLM.
  const highlightNameA = leaderA?.name ?? 'Leader A';
  const highlightNameB = leaderB?.name ?? 'Leader B';
  const highlight = useMemo(() => {
    // Shared playback can stand on a turn a colony has no snapshot for
    // yet. The highlight then compares the newest turn both colonies have
    // at or before it, so a lagging colony's older turn is never told as
    // the selected turn's.
    const selected = recordedTurn ?? 0;
    const turnsB = new Set(snapsB.map(snap => snap.turn));
    const sharedA = sharedPlayback ? snapsA.findLast(snap => snap.turn <= selected && turnsB.has(snap.turn)) : undefined;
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
        nameA: highlightNameA,
        nameB: highlightNameB,
        person: scenarioLabels.person,
        people: scenarioLabels.people,
        places: scenarioLabels.places,
      }),
    };
  }, [sharedPlayback, recordedTurn, snapsA, snapsB, currentTurn, highlightNameA, highlightNameB, scenarioLabels.person, scenarioLabels.people, scenarioLabels.places]);

  // Department list for the legend popover. Colors come from the shared
  // DEPARTMENT_COLORS table so the swatch in the legend matches the
  // tile color rendered on the grid. Memoized on scenario.id so we
  // don't rebuild the array every render.
  const legendDepartments = useMemo(
    () =>
      scenario.departments.map((d) => ({
        id: d.id,
        label: d.label,
        color: DEPARTMENT_COLORS[d.id] ?? DEFAULT_DEPT_COLOR,
      })),
    [scenario.departments],
  );

  // Department label lookup for the divergence-detail chips.
  const departmentLabels = useMemo<Record<string, string>>(
    () => Object.fromEntries(scenario.departments.map((d) => [d.id, d.label])),
    [scenario.departments],
  );

  // Diff overlay state: persisted so the toggle survives page reloads.
  // Default off — first-time viewers shouldn't be hit by the divergence
  // panel before they've understood the highlight strip + legend.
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

  // D hotkey toggle. Skipped while typing in inputs / textareas / contenteditable
  // so the user's search query doesn't get interrupted, and, like the tab's
  // other keys, while the help or another dialog is over the tab.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target && target.matches('input, textarea, [contenteditable=true]')) return;
      if (helpOpen || target?.closest('[role="dialog"]')) return;
      if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        setDiffOverlay(!diffOverlayOn);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [diffOverlayOn, helpOpen, setDiffOverlay]);

  // Per-department diff at the current turn. Computed only when the
  // overlay is on — useMemo dependency on diffOverlayOn means the heavy
  // work is skipped entirely when the user has the toggle off.
  const cellDiff = useMemo<Map<string, import('./viz-diff').CellDiff> | null>(() => {
    if (!diffOverlayOn) return null;
    // Under shared playback, the colonies the grids draw.
    const aCells = aggregateByDept(sharedPlayback ? snapA : snapsA[currentTurn]);
    const bCells = aggregateByDept(sharedPlayback ? snapB : snapsB[currentTurn]);
    return computeCellDiff(aCells, bCells);
  }, [diffOverlayOn, sharedPlayback, snapA, snapB, snapsA, snapsB, currentTurn]);

  // The keyboard legend's hints, most useful first: a narrow row keeps the
  // first ones and a key to the help overlay's full list.
  const legendHints = useMemo<KeyHint[]>(() => [
    { k: '?', v: 'help' },
    { k: '1-5', v: 'mode' },
    { k: '\u2190 \u2192', v: 'scrub turn' },
    { k: 'space', v: 'play / pause' },
    { k: 'click', v: `${scenarioLabels.person} drilldown` },
    { k: 'esc', v: 'close popover' },
  ], [scenarioLabels.person]);

  // Keep the same Viz content mounted while the first snapshots arrive.
  // The threshold region must already exist when its first alert is added.
  const waitingForReplay = isReplay && snapsA.length === 0 && snapsB.length === 0;
  const emptyState = (
    <div className={styles.empty} role={state.isRunning || waitingForReplay ? 'status' : undefined}>
      {(state.isRunning || waitingForReplay) && <span className={styles.emptySpinner} aria-hidden="true" />}
      {state.isRunning
        ? <span>Awaiting first turn snapshot — the {scenarioLabels.place} viz will populate once the kernel reports state.</span>
        : waitingForReplay
          ? <span>Loading replay — the {scenarioLabels.place} viz will populate as the cached events stream in.</span>
          : <>Run a simulation to see the {scenarioLabels.place} visualization.</>}
    </div>
  );
  const hasSnapshots = snapsA.length > 0 || snapsB.length > 0;
  const waitingForFirstTurn = start && state.isRunning && recordedA.length === 0 && recordedB.length === 0;
  const showAlert = !isReplay && hasSnapshots && alertToast;

  // Leader metadata is now resolved above so
  // dependency arrays in searchMatchesMemo / useSoundCues don't hit TDZ.
  const diffLine = snapA && snapB
    ? `A vs B: ${snapB.population - snapA.population >= 0 ? '+' : ''}${snapB.population - snapA.population} pop, ${snapB.morale - snapA.morale >= 0 ? '+' : ''}${Math.round((snapB.morale - snapA.morale) * 100)}% morale${typeof snapA.foodReserve === 'number' && typeof snapB.foodReserve === 'number' ? `, ${snapB.foodReserve - snapA.foodReserve > 0 ? '+' : ''}${(snapB.foodReserve - snapA.foodReserve).toFixed(1)}mo food` : ''}`
    : '';

  // Phone: force single-panel view. Side-by-side at 380-400px makes
  // each panel too small to read glyphs and the Conway field; stacked
  // vertically it doubles scroll length. A/B toggle above gives the
  // user deliberate control without giving up deliberate design.
  const effectiveFocusedSide: 'a' | 'b' | null = phone ? (focusedSide ?? 'a') : focusedSide;
  const prevSnapA = playhead ? snapsA.findLast(snap => snap.turn < (snapA?.turn ?? 0)) : currentTurn > 0
    ? (snapsA[currentTurn - 1] ?? snapsA[snapsA.length - 2])
    : undefined;
  const prevSnapB = playhead ? snapsB.findLast(snap => snap.turn < (snapB?.turn ?? 0)) : currentTurn > 0
    ? (snapsB[currentTurn - 1] ?? snapsB[snapsB.length - 2])
    : undefined;
  // Search matches are recomputed only when the query or snapshots
  // change, not on every parent re-render (was triggering on every
  // tickClock bump ~30x/sec before this memo).
  const searchMatches: SearchMatch[] = searchMatchesMemo;

  // The diff and help keys: in the toolbar's row from 900 px, in its More
  // panel below 900 px, where the row's keys are 44 px wide and tall.
  const diffKey = (
    <button
      type="button"
      onClick={() => setDiffOverlay(!diffOverlayOn)}
      aria-label={diffOverlayOn ? 'Hide A-vs-B diff overlay (D)' : 'Show A-vs-B diff overlay (D)'}
      aria-pressed={diffOverlayOn}
      title="Highlight where Leader A and Leader B diverged this turn (press D)"
      className={styles.helpBtn}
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
      className={styles.helpBtn}
    >
      ? Help
    </button>
  );
  const eventRow = (
    <EventChronicle
      eventsA={sideStateA?.events ?? []}
      eventsB={sideStateB?.events ?? []}
      currentTurn={currentTurn}
      onJumpToTurn={handleTurnChange}
      hoveredTurn={hoveredTurn}
      onHoverTurnChange={setHoveredTurn}
      filter={chronicleFilter}
      onFilterChange={setChronicleFilter}
      onHoverEventChange={setHoveredChronicleEvent}
      onJumpToReports={handleJumpToReports}
      onForgeSelect={openForgeMark}
    />
  );
  // On the stacked layout the grid precedes the outcomes and comparisons.
  const linesBelowGrid = narrow;
  const latestKey = maxTurn > 1 && currentTurn < maxTurn - 1 && (
    <div className={styles.jumpLatestAnchor}>
      <button
        type="button"
        onClick={() => playhead ? playhead.latest() : handleTurnChange(maxTurn - 1)}
        aria-label={`Jump to latest turn (T${maxTurn})`}
        className={styles.jumpLatest}
      >
        {'\u2193'} Latest · T{maxTurn}
        <span className={styles.jumpLatestBehind}>
          ({maxTurn - 1 - currentTurn} turn{maxTurn - 1 - currentTurn === 1 ? '' : 's'} behind)
        </span>
      </button>
    </div>
  );
  const comparison = (
    <>
      <TimelineSparkline
        snapsA={snapsA}
        snapsB={snapsB}
        currentTurn={currentTurn}
        onJumpToTurn={handleTurnChange}
        hoveredTurn={hoveredTurn}
        onHoverTurnChange={setHoveredTurn}
      />
      {vizMode === 'pair' && diffLine && <div className={styles.diffLine}>{diffLine}</div>}
    </>
  );
  // The banner names the turn and its time only on a turn with a title; on a
  // phone the play controls leave the time to it only then.
  const timeInBanner = turnHeadline(state, currentTurn) !== '';

  return (
      <div
        ref={vizRootRef}
        className={`viz-content ${styles.root}`}
        // ? opens this tab's own help (the key listener above), so the
        // page's shortcuts overlay leaves the key to it: ShortcutsOverlay.tsx.
        data-own-help-key={hasSnapshots ? '?' : undefined}
      >
        <div ref={splitPlayback ? undefined : vizBodyRef} className={styles.body} data-viz-layout="">
        <div ref={splitPlayback ? vizBodyRef : undefined} className={styles.content}>
        {waitingForFirstTurn && <p className={styles.diffLine} role="status">Awaiting first turn snapshot.</p>}
        {hasSnapshots ? (
        <div className={isReplay && vizMode === 'pair' ? styles.replayPair : styles.firstSight}>
        {isCohort && (
          <div className={styles.cohortViewBar} role="region" aria-label="Cohort view controls">
            <div className={styles.cohortViewModeToggle} role="tablist" aria-label="Swarm grid view mode">
              <button
                type="button"
                role="tab"
                aria-selected={vizMode === 'cohort'}
                onClick={() => setVizMode('cohort')}
                className={[
                  styles.cohortViewModeButton,
                  vizMode === 'cohort' ? styles.cohortViewModeButtonActive : '',
                ].filter(Boolean).join(' ')}
                title="Show every actor's living-swarm panel side-by-side with horizontal scroll"
              >
                All {state.actorIds.length} actors
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={vizMode === 'pair'}
                onClick={() => setVizMode('pair')}
                className={[
                  styles.cohortViewModeButton,
                  vizMode === 'pair' ? styles.cohortViewModeButtonActive : '',
                ].filter(Boolean).join(' ')}
                title="Focus on a 2-actor head-to-head with the original pair-mode diff overlay + sympathy hover"
              >
                Focus pair
              </button>
            </div>
            {vizMode === 'pair' && (
              <div className={styles.cohortPairPicker}>
                <select
                  aria-label="Left panel actor"
                  className={styles.cohortPairPickerSelect}
                  value={firstLeaderId ?? ''}
                  onChange={(e) => setPickedAId(e.target.value || undefined)}
                >
                  {state.actorIds.map((id) => (
                    <option key={id} value={id} disabled={id === secondLeaderId}>
                      {state.actors[id]?.leader?.name ?? id}
                    </option>
                  ))}
                </select>
                <span className={styles.cohortPairPickerVs}>vs</span>
                <select
                  aria-label="Right panel actor"
                  className={styles.cohortPairPickerSelect}
                  value={secondLeaderId ?? ''}
                  onChange={(e) => setPickedBId(e.target.value || undefined)}
                >
                  {state.actorIds.map((id) => (
                    <option key={id} value={id} disabled={id === firstLeaderId}>
                      {state.actors[id]?.leader?.name ?? id}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}
        <TurnBanner
          state={state}
          currentTurn={currentTurn}
          linesTarget={linesBelowGrid ? turnLinesSlot : null}
          cohortGridShown={vizMode === 'cohort'}
        />
        <HighlightStrip text={highlight.text} turn={highlight.turn} />
        <VizLegendBar departments={legendDepartments} />
        {diffOverlayOn && cellDiff && (
          <DivergenceDetail diff={cellDiff} departmentLabels={departmentLabels} />
        )}
        <div className={styles.toolbarStrip}>
          {/* One row at every width (OneRowScroller). Below 900 px the diff
              and help keys stand in the More panel, so the mode menu or the
              mode tabs keep their whole words beside FORGE mode's toolbox key;
              a row still wider than the window scrolls sideways with its
              Previous and Next keys. */}
          <OneRowScroller label="toolbar keys" rowClassName={styles.toolbarTopRow}>
            <div className={styles.modePillsWrap}>
              <GridModePills
                mode={gridMode}
                onChange={setGridMode}
                counts={{
                  forge:
                    forgeFeeds.a.attempts.filter(a => a.approved).length +
                    forgeFeeds.b.attempts.filter(a => a.approved).length,
                  divergence:
                    (divergenceData.aliveOnlyA?.size ?? 0) +
                    (divergenceData.aliveOnlyB?.size ?? 0),
                }}
                labels={scenarioLabels}
              />
            </div>
            {gridMode === 'forge' && (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(e) => forgeView.openToolbox(e.currentTarget, 'viz')}
                className={styles.forgeToolboxKey}
              >
                {vizToolboxKey(toolRegistry.list.length)}
              </button>
            )}
            <button
              type="button"
              onClick={() => setOverflowOpen(o => !o)}
              aria-label={overflowOpen
                ? (touchKeys ? 'Hide more tools' : 'Hide advanced tools')
                : (touchKeys ? 'Show more tools (diff, help, palette, stats, export, settings)' : 'Show advanced tools (palette, stats, export, settings)')}
              aria-expanded={overflowOpen}
              title={overflowOpen ? 'Hide tools' : touchKeys ? 'Diff · Help · Palette · Stats · Export · Settings' : 'Palette · Stats · Export · Settings'}
              className={[styles.overflowToggle, overflowOpen ? styles.overflowToggleOpen : ''].filter(Boolean).join(' ')}
            >
              {'\u22ef'}
            </button>
            {!touchKeys && diffKey}
            {!touchKeys && helpKey}
          </OneRowScroller>
          {overflowOpen && (
            <OneRowScroller label="Viz tools" role="toolbar" ariaLabel="Viz tools" rowClassName={styles.toolsRow}>
              {touchKeys && diffKey}
              {touchKeys && helpKey}
              <button
                type="button"
                onClick={cyclePalette}
                aria-label={`Palette: ${palette}. Click to cycle.`}
                title={`Palette: ${palette.toUpperCase()} (click to cycle)`}
                className={styles.paletteBtn}
                style={{
                  '--palette-bg':
                    palette === 'amber'
                      ? 'linear-gradient(135deg, #e8b44a 0 40%, #c44a1e 100%)'
                      : palette === 'cool'
                      ? 'linear-gradient(135deg, #4ecdc4 0 40%, #9b6bd8 100%)'
                      : 'linear-gradient(135deg, #f5f0e4 0 40%, #6b5f50 100%)',
                } as CSSProperties}
              >
                {palette}
              </button>
              <button
                type="button"
                onClick={event => {
                  summaryOpener.current = event.currentTarget;
                  setSummaryOpen(true);
                }}
                aria-label="Open run summary"
                title="Run summary (cumulative totals)"
                className={styles.toolBtn}
              >
                STATS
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
                className={[styles.settingsBtn, settingsOpen ? styles.settingsBtnOpen : ''].filter(Boolean).join(' ')}
              >
                {'\u2699'}
              </button>
            </OneRowScroller>
          )}
          <div className={styles.modeHint}>
            {gridModeHint(gridMode, scenarioLabels)}
          </div>
          {gridMode === 'ecology' && !state.actorIds.some(id => {
            // Every actor of the run, the pair view's two and the all-actor
            // view's rest, at the turn on screen.
            const snaps = snapshotMap[id] ?? [];
            return hasEcologyReadings(snaps[currentTurn] ?? snaps[snaps.length - 1]);
          }) && (
            <div role="status" className={styles.ecologyNone}>
              <span>ECOLOGY draws food, water, power and pressurized volume. This run holds none of them.</span>
              <button type="button" onClick={() => setGridMode('living')} className={styles.ecologyBack}>
                Back to LIVING
              </button>
            </div>
          )}
        </div>
        <ColonistSearch
          value={searchQuery}
          onChange={setSearchQuery}
          matches={searchMatches}
          onPick={m => {
            // Narrow the query to exactly this colonist so the bright
            // ring lands on a single glyph. Click the glyph for full
            // drilldown / chat.
            setSearchQuery(m.cell.name);
          }}
        />
        <TurnProgress
          eventsA={(sideStateA?.events ?? []) as Array<{ type: string; turn?: number; data?: Record<string, unknown> }>}
          eventsB={(sideStateB?.events ?? []) as Array<{ type: string; turn?: number; data?: Record<string, unknown> }>}
          totalDepartments={scenario.departments.length}
        />
        {!narrow && eventRow}
        {vizMode === 'pair' && phone && (
          <div
            role="tablist"
            aria-label="Leader panel selector"
            className={styles.phoneTabRow}
          >
            {(['a', 'b'] as const).map(s => {
              const label = s === 'a' ? (leaderA?.name ?? 'Leader A') : (leaderB?.name ?? 'Leader B');
              const color = s === 'a' ? 'var(--vis)' : 'var(--eng)';
              const active = effectiveFocusedSide === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFocusedSide(s)}
                  className={[styles.phoneTab, active ? styles.phoneTabActive : ''].filter(Boolean).join(' ')}
                  style={active ? ({ '--tab-color': color } as CSSProperties) : undefined}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
        {vizMode === 'cohort' && (
          // Wider than a phone this box lays out as if absent. On a phone it
          // is the cohort grid's scroll window: the grid keeps the window's
          // height and the turn's lines stand below it, a scroll away.
          <div
            className={[
              styles.cohortWindow,
              linesBelowGrid ? styles.cohortWindowLinesBelow : '',
            ].filter(Boolean).join(' ')}
          >
          <CohortSwarmGrid
            vizPanel
            className={linesBelowGrid ? styles.cohortTrackLinesBelow : undefined}
            state={state}
            snapshotMap={snapshotMap}
            currentTurn={currentTurn}
            gridMode={gridMode}
            palette={palette === 'cool' ? 1 : palette === 'mono' ? 2 : 0}
            gridSettings={gridSettings}
            hexacoById={hexacoById}
            searchQuery={searchQuery}
            chronicleFilter={chronicleFilter}
            chronicleHover={hoveredChronicleEvent}
            startTime={startingColony?.time ?? scenario.setup?.defaultStartTime}
            onOpenChat={handleOpenChat}
          />
          {linesBelowGrid && (
            <section ref={setTurnLinesSlot} role="status" aria-label="Turn outcomes" className={styles.turnLinesSlot} />
          )}
          </div>
        )}
        {vizMode === 'pair' && (
        <div
          className={[
            'leaders-row',
            styles.leadersRow,
            narrow ? styles.leadersRowNarrow : '',
            linesBelowGrid ? styles.leadersRowLinesBelow : '',
          ].filter(Boolean).join(' ')}
        >
          <div
            className={[
              styles.sideWrap,
              effectiveFocusedSide === 'b' ? styles.sideWrapHidden : '',
            ].filter(Boolean).join(' ')}
          >
          <LivingSwarmGrid
            // A grid a leader: a person card open on one colony never stands over another's people.
            key={`a:${firstLeaderId ?? ''}`}
            vizPanel
            snapshot={snapA}
            paused={paused}
            turnHoldMs={TURN_STEP_MS / speed}
            previousSnapshot={prevSnapA}
            snapshotHistory={snapsA}
            actorName={leaderA?.name ?? 'Leader A'}
            actorArchetype={leaderA?.archetype ?? ''}
            leaderUnit={leaderA?.unit ?? ''}
            sideColor="var(--vis)"
            side="a"
            lagTurns={snapATurn < snapBTurn ? snapBTurn - snapATurn : 0}
            mode={gridMode}
            hexacoById={hexacoById}
            leaderHexaco={leaderA?.hexaco ? {
              O: leaderA.hexaco.O ?? leaderA.hexaco.openness ?? 0.5,
              C: leaderA.hexaco.C ?? leaderA.hexaco.conscientiousness ?? 0.5,
              E: leaderA.hexaco.E ?? leaderA.hexaco.extraversion ?? 0.5,
              A: leaderA.hexaco.A ?? leaderA.hexaco.agreeableness ?? 0.5,
              Em: leaderA.hexaco.Em ?? leaderA.hexaco.emotionality ?? 0.5,
              HH: leaderA.hexaco.HH ?? leaderA.hexaco.honestyHumility ?? 0.5,
            } : undefined}
            forgeAttempts={forgeFeeds.a.attempts}
            reuseCalls={forgeFeeds.a.reuses}
            divergedIds={divergenceData.aliveOnlyA}
            siblingHoveredId={hoveredB}
            onHoverChange={setHoveredA}
            searchQuery={searchQuery}
            palette={palette === 'cool' ? 1 : palette === 'mono' ? 2 : 0}
            settings={gridSettings}
            startTime={startingColony?.time ?? scenario.setup?.defaultStartTime}
            focusedSide={effectiveFocusedSide}
            onToggleFocus={phone ? undefined : toggleFocus}
            // The colony the grid draws: with a pair picked out of more, the picked leader's own place among the run's.
            onOpenChat={(name, agentId) => handleOpenChat(name, agentId, placeOf(firstLeaderId, 0))}
            eventFilter={chronicleFilter}
            chronicleHover={hoveredChronicleEvent}
          />
          </div>
          <div
            className={[
              styles.sideWrap,
              effectiveFocusedSide === 'a' ? styles.sideWrapHidden : '',
            ].filter(Boolean).join(' ')}
          >
          <LivingSwarmGrid
            // A grid a leader: a person card open on one colony never stands over another's people.
            key={`b:${secondLeaderId ?? ''}`}
            vizPanel
            snapshot={snapB}
            paused={paused}
            turnHoldMs={TURN_STEP_MS / speed}
            previousSnapshot={prevSnapB}
            snapshotHistory={snapsB}
            actorName={leaderB?.name ?? 'Leader B'}
            actorArchetype={leaderB?.archetype ?? ''}
            leaderUnit={leaderB?.unit ?? ''}
            sideColor="var(--eng)"
            side="b"
            lagTurns={snapBTurn < snapATurn ? snapATurn - snapBTurn : 0}
            mode={gridMode}
            hexacoById={hexacoById}
            leaderHexaco={leaderB?.hexaco ? {
              O: leaderB.hexaco.O ?? leaderB.hexaco.openness ?? 0.5,
              C: leaderB.hexaco.C ?? leaderB.hexaco.conscientiousness ?? 0.5,
              E: leaderB.hexaco.E ?? leaderB.hexaco.extraversion ?? 0.5,
              A: leaderB.hexaco.A ?? leaderB.hexaco.agreeableness ?? 0.5,
              Em: leaderB.hexaco.Em ?? leaderB.hexaco.emotionality ?? 0.5,
              HH: leaderB.hexaco.HH ?? leaderB.hexaco.honestyHumility ?? 0.5,
            } : undefined}
            forgeAttempts={forgeFeeds.b.attempts}
            reuseCalls={forgeFeeds.b.reuses}
            divergedIds={divergenceData.aliveOnlyB}
            siblingHoveredId={hoveredA}
            onHoverChange={setHoveredB}
            searchQuery={searchQuery}
            palette={palette === 'cool' ? 1 : palette === 'mono' ? 2 : 0}
            settings={gridSettings}
            startTime={startingColony?.time ?? scenario.setup?.defaultStartTime}
            focusedSide={effectiveFocusedSide}
            onToggleFocus={phone ? undefined : toggleFocus}
            onOpenChat={(name, agentId) => handleOpenChat(name, agentId, placeOf(secondLeaderId, 1))}
            eventFilter={chronicleFilter}
            chronicleHover={hoveredChronicleEvent}
          />
          </div>
          {/* A status region of its own: the outcomes stand outside the
              banner's, and a screen reader reads them as the turn changes. */}
          {linesBelowGrid && (
            <section ref={setTurnLinesSlot} role="status" aria-label="Turn outcomes" className={styles.turnLinesSlot} />
          )}
        </div>
        )}
        </div>
        ) : emptyState}
        {hasSnapshots && narrow && eventRow}
        {/* Live notices come before the comparison on every layout. On
            desktop the comparison follows the fields, which keeps both whole
            fields above playback. */}
        <div className={styles.transientRow} data-live-notices={hasSnapshots ? '' : undefined}>
          <div className={styles.notices}>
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
                  <div
                    className={styles.toastKicker}
                    style={{
                      '--kicker-color': showAlert.kind === 'morale-crash' ? 'var(--rust)' : 'var(--amber)',
                    } as CSSProperties}
                  >
                    <span>{showAlert.kind === 'morale-crash' ? '\u25BC Alert' : '\u26A0 Alert'}</span>
                    <span className={styles.toastKickerMeta}>
                      {showAlert.side.toUpperCase()} · T{showAlert.turn}
                    </span>
                  </div>
                  <div className={styles.toastBody}>{showAlert.message}</div>
                </div>
              )}
            </div>
            {hasSnapshots && !isReplay && crisisToast && (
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
                  <span className={styles.toastKickerMeta}>
                    {crisisToast.side.toUpperCase()} · T{crisisToast.turn} · {crisisToast.category}
                  </span>
                </div>
                <div className={styles.toastBodyMd}>
                  {crisisToast.title || `${crisisToast.category} crisis unfolding`}
                </div>
              </div>
            )}
          </div>
          {hasSnapshots && narrow && comparison}
          {/* On a phone the Latest key stands in the flow above the play
              controls. Wider than 768 px it sits in the play row. */}
          {hasSnapshots && narrow && latestKey}
        </div>
        {hasSnapshots && !narrow && comparison}
        </div>
        {hasSnapshots && <>
        <VizControls
          currentTurn={currentTurn}
          maxTurn={maxTurn}
          time={snapA?.time ?? snapB?.time ?? 0}
          timeInBanner={timeInBanner}
          playing={playing}
          speed={speed}
          onTurnChange={handleTurnChange}
          onPlayPause={handlePlayPause}
          onStepBack={handleStepBack}
          onStepForward={handleStepForward}
          onSpeedChange={setSpeed}
          latest={narrow ? undefined : latestKey}
        />
        <KeyLegend hints={legendHints} onShowAll={showHelp} />
        {/* Off-screen aria-live region announces turn deltas to
            screen readers without visual change. Only updates when
            the turn index changes. */}
        <div
          aria-live="polite"
          aria-atomic="true"
          className={styles.srOnly}
        >
          {snapA && snapB
            ? `Turn ${Math.max(snapA.turn, snapB.turn)}. ${leaderA?.name ?? 'A'} ${scenarioLabels.place}: ${snapA.cells.filter(c => c.alive).length} alive, ${snapA.births} born, ${snapA.deaths} died, morale ${Math.round(snapA.morale * 100)}%. ${leaderB?.name ?? 'B'} ${scenarioLabels.place}: ${snapB.cells.filter(c => c.alive).length} alive, ${snapB.births} born, ${snapB.deaths} died, morale ${Math.round(snapB.morale * 100)}%.`
            : ''}
        </div>
        </>}
        </div>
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
          actorNameA={leaderA?.name ?? 'Leader A'}
          actorNameB={leaderB?.name ?? 'Leader B'}
          forgeApprovedA={forgeFeeds.a.attempts.filter(x => x.approved).length}
          forgeApprovedB={forgeFeeds.b.attempts.filter(x => x.approved).length}
          reuseCountA={forgeFeeds.a.reuses.length}
          reuseCountB={forgeFeeds.b.reuses.length}
          divergedCount={
            (divergenceData.aliveOnlyA?.size ?? 0) + (divergenceData.aliveOnlyB?.size ?? 0)
          }
        />
        <style>{`
          @keyframes paracosm-toast-in {
            0% { opacity: 0; transform: translateY(-8px); }
            100% { opacity: 1; transform: translateY(0); }
          }
          @keyframes paracosm-jump-pulse {
            0%, 100% { box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5), 0 0 0 0 rgba(232, 180, 74, 0.4); }
            50%      { box-shadow: 0 4px 16px rgba(0, 0, 0, 0.5), 0 0 0 8px rgba(232, 180, 74, 0); }
          }
          @keyframes paracosm-rec-pulse {
            0%, 100% { filter: brightness(1); }
            50%      { filter: brightness(1.2); }
          }
          @keyframes paracosm-spotlight-in {
            0%   { opacity: 0; transform: translateY(-6px); }
            100% { opacity: 1; transform: translateY(0); }
          }
        `}</style>
        </>}
      </div>
    );
}
