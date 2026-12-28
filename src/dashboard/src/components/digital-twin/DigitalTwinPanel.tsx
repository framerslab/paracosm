import { AiWritten, isAiWritten } from '../shared/AiWritten';
/**
 * DigitalTwinPanel — renders a finished `simulateIntervention` artifact
 * inline in the SIM tab. Activates when the loaded artifact has both
 * `subject` and `intervention` populated; otherwise SimView falls back
 * to the standard parallel-actor layout.
 *
 * Sections rendered:
 *  - Subject card (id, name, profile fields, signal trail)
 *  - Intervention card (name, description, duration, adherence, and the
 *    leader who decided), with one line under the Duration row that sets
 *    the change's length against the times the run's turns stood at
 *    (`changeSpanLine`). The run's file records no turn as inside or
 *    outside the change, so the panel shows none.
 *  - Final-state metrics with delta against the first kernel snapshot
 *  - Trajectory mini-chart (per-metric line for up to three key metrics)
 *  - Fingerprint summary row, and the run's cost and call figures with
 *    `showUsage`: for a run on the visitor's own key that the server
 *    acknowledged
 *
 * Designed to be self-contained: takes a single `artifact` prop and
 * renders read-only. Its last row holds two keys: "Download file" calls
 * `onDownload`, which writes the twin's run file, and "Clear · run another"
 * calls `onDismiss`, which the parent (App.tsx) uses to take the result off
 * the page. The same panel shows a twin the page just ran and one kept
 * before: a saved run's replay, or a run file opened again. A run of the
 * subject with no change says "No change" where the change stands.
 *
 * @module paracosm/dashboard/digital-twin/DigitalTwinPanel
 */
import { useMemo, useState, useEffect, useRef, type CSSProperties } from 'react';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import type { GameState } from '../../hooks/useGameState';
import styles from './DigitalTwinPanel.module.scss';
import { NO_CHANGE, NO_CHANGE_TEXT } from './keptTwin';
import { changeSpanLine } from './twin-run';

export interface DigitalTwinPanelProps {
  artifact: RunArtifact;
  /**
   * GameState built from the SSE events the server broadcast during
   * the run. When present, the panel exposes a "Playback" section
   * that lets the viewer scrub through every event the run emitted —
   * specialist analyses, forge attempts, the decision, the outcome —
   * matched to the live trail the SIM tab showed while the run was
   * in flight. Optional so a panel rendered against an artifact
   * loaded from disk (no live events) still works.
   */
  state?: GameState;
  onDismiss?: () => void;
  /** Downloads the twin's run file. Unset shows no key: the page holds none of the run's events to write. */
  onDownload?: () => void;
  /**
   * True when the run's cost and call figures may show: a run launched on
   * the visitor's own key, under the run key its answer named. Unset shows
   * none.
   */
  showUsage?: boolean;
}

const METRIC_LABELS: Record<string, string> = {
  // t2d-glp1-protocol metrics (the patient digital-twin scenario)
  hba1c: 'HbA1c',
  fastingGlucose: 'Fasting Glucose',
  weight: 'Weight (lb)',
  bmi: 'BMI',
  exerciseAdherence: 'Exercise Adherence',
  sleepHours: 'Sleep (hrs/night)',
  qualityOfLife: 'Quality of Life',
  mortalityRisk: '10-yr Mortality Risk',
  cardioFitness: 'Cardio Fitness',
  sideEffectBurden: 'Side-effect Load',
  patientMotivation: 'Motivation',
  familySupport: 'Family Support',
  // product-first-week metrics (the docs' worked example: one person's first week with a tool)
  setupDone: 'Setup Done',
  minutesToFirstResult: 'Minutes to a First Result',
  sessionsPerWeek: 'Sessions a Week',
  minutesPerSession: 'Minutes a Session',
  returnsNextDay: 'Comes Back Next Day',
  confidence: 'Confidence',
  frustration: 'Frustration',
  sessionsCutShort: 'Sessions Cut Short',
  quitRisk: 'Chance of Quitting',
  // legacy / cross-scenario metrics (kept so non-medical scenarios
  // still get readable labels)
  population: 'Population',
  morale: 'Morale',
  alignmentBench: 'AlignmentBench',
  specGamingRate: 'Spec Gaming Rate',
  capabilityIndex: 'Capability Index',
  releaseReadiness: 'Release Readiness',
  redTeamCoverage: 'Red-team Coverage',
  runwayMonths: 'Runway',
  burnRate: 'Burn',
  marketShare: 'Market Share',
  revenueArr: 'Revenue ARR',
};

// Three signals that move under a 12-week GLP-1 + lifestyle protocol:
// HbA1c drops as glycemic control improves, weight drops as the drug
// + diet take effect, exercise adherence climbs as the lifestyle coach
// scaffolding holds. Together these tell the patient-twin story in one
// chart.
const CHART_METRICS = ['hba1c', 'weight', 'exerciseAdherence'];

// Three signals of one person's first week with a tool (scenarios/product-first-week.json):
// how much of setup is done, whether the person comes back the next day, and their confidence.
const FIRST_WEEK_CHART_METRICS = ['setupDone', 'returnsNextDay', 'confidence'];

const CHART_COLORS: Record<string, string> = {
  hba1c: '#ef6f5d',
  weight: '#ffd970',
  exerciseAdherence: '#34d399',
  // the first week with a tool
  setupDone: '#7cb6ff',
  returnsNextDay: '#5fd49a',
  confidence: '#ffd970',
  // alternate medical metrics
  bmi: '#a78bfa',
  qualityOfLife: '#7cb6ff',
  mortalityRisk: '#ef6f5d',
  // legacy fallbacks for non-medical artifacts
  alignmentBench: '#7cb6ff',
  specGamingRate: '#ef6f5d',
  releaseReadiness: '#ffd970',
  morale: '#ffd970',
  runwayMonths: '#5fd49a',
  marketShare: '#7cb6ff',
};

// Legacy runs may carry colony defaults beside their own scenario metrics.
const COLONY_DEFAULT_METRICS = new Set([
  'powerKw',
  'foodMonthsReserve',
  'waterLitersPerDay',
  'pressurizedVolumeM3',
  'lifeSupportCapacity',
  'infrastructureModules',
  'scienceOutput',
]);

// The medical twin shows only its patient metrics.
const DIGITAL_TWIN_METRICS = new Set([
  'hba1c',
  'fastingGlucose',
  'weight',
  'bmi',
  'exerciseAdherence',
  'sleepHours',
  'qualityOfLife',
  'mortalityRisk',
  'cardioFitness',
  'sideEffectBurden',
]);

// The worked example's twin shows only its person's measures. Its own keys mark a run of it.
const FIRST_WEEK_METRICS = new Set([
  'setupDone',
  'minutesToFirstResult',
  'sessionsPerWeek',
  'minutesPerSession',
  'returnsNextDay',
  'confidence',
  'frustration',
  'sessionsCutShort',
  'quitRisk',
]);
const FIRST_WEEK_MARKS = ['setupDone', 'minutesToFirstResult', 'returnsNextDay'];

/** A metric's name as the panel shows it: its twin scenario's label, else its key. */
export function metricLabel(key: string): string {
  return METRIC_LABELS[key] ?? key;
}

/**
 * The final-state rows a run shows, at most 12: a twin scenario's own
 * measures for a run of one (the patient's, or the first week with a tool's),
 * else every key but a colony default the scenario does not declare.
 */
export function shownMetricKeys(keys: readonly string[], declared: ReadonlySet<string>): string[] {
  const twin = keys.some(key => DIGITAL_TWIN_METRICS.has(key)) ? DIGITAL_TWIN_METRICS
    : keys.some(key => FIRST_WEEK_MARKS.includes(key)) ? FIRST_WEEK_METRICS
      : null;
  const filtered = twin
    ? keys.filter(key => twin.has(key))
    : keys.filter(key => !COLONY_DEFAULT_METRICS.has(key) || declared.has(key));
  return filtered.slice(0, 12);
}

/**
 * The leader a twin's run was decided by, as its file records it: the run's
 * leader, else the leader its first decision names. Undefined for a file
 * that names neither.
 */
export function deciderName(artifact: { scenarioExtensions?: unknown; decisions?: unknown }): string | undefined {
  const internal = (artifact.scenarioExtensions as { paracosmInternal?: { leader?: { name?: unknown } } } | null | undefined)?.paracosmInternal;
  const named = internal?.leader?.name;
  if (typeof named === 'string' && named.trim()) return named.trim();
  const first: unknown = Array.isArray(artifact.decisions) ? artifact.decisions[0] : undefined;
  const actor = first && typeof first === 'object' ? (first as { actor?: unknown }).actor : undefined;
  return typeof actor === 'string' && actor.trim() ? actor.trim() : undefined;
}

/**
 * How long the change lasted against the run, from the run's file: the
 * times its turns stood at, the unit they are counted in and the change's
 * duration. A change with no duration says so. Empty for a run with no turn
 * and for a file that records no change.
 */
export function lastsLine(artifact: { trajectory?: unknown; intervention?: unknown }): string {
  const trajectory = artifact.trajectory as { timeUnit?: { singular?: unknown; plural?: unknown }; timepoints?: unknown } | null | undefined;
  const change = artifact.intervention as { duration?: { value?: unknown; unit?: unknown } | null } | null | undefined;
  const timepoints: unknown = trajectory ? trajectory.timepoints : undefined;
  const points: unknown[] = Array.isArray(timepoints) ? timepoints : [];
  const times = points.flatMap((point) => {
    const time = point && typeof point === 'object' ? (point as { time?: unknown }).time : undefined;
    return typeof time === 'number' && Number.isFinite(time) ? [time] : [];
  });
  if (times.length === 0 || !change) return '';
  const { value, unit } = change.duration ?? {};
  const one = trajectory?.timeUnit?.singular;
  const many = trajectory?.timeUnit?.plural;
  return changeSpanLine({
    times,
    unit: typeof one === 'string' && one.trim()
      ? { one: one.trim().toLowerCase(), many: typeof many === 'string' && many.trim() ? many.trim().toLowerCase() : `${one.trim().toLowerCase()}s` }
      : null,
    duration: typeof value === 'number' && typeof unit === 'string' ? { value, unit } : null,
  });
}

/** The three series the trajectory draws: the first week with a tool's for a run of it, else the patient's. */
export function chartMetricsFor(points: ReadonlyArray<{ worldSnapshot?: { metrics?: Record<string, number> } }>): string[] {
  const firstWeek = points.some(p => FIRST_WEEK_MARKS.some(key => typeof p.worldSnapshot?.metrics?.[key] === 'number'));
  return firstWeek ? FIRST_WEEK_CHART_METRICS : CHART_METRICS;
}

function formatNumber(value: number): string {
  if (Number.isNaN(value)) return '—';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  if (Number.isInteger(value)) return String(value);
  if (Math.abs(value) < 1) return value.toFixed(3);
  return value.toFixed(2);
}

function formatDelta(initial: number, final: number): { text: string; direction: 'up' | 'down' | 'flat' } {
  const delta = final - initial;
  if (Math.abs(delta) < 1e-6) return { text: '·', direction: 'flat' };
  const sign = delta > 0 ? '+' : '';
  return {
    text: `${sign}${formatNumber(delta)}`,
    direction: delta > 0 ? 'up' : 'down',
  };
}

const PROFILE_NUMBER_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** Formats a subject profile value for the result card. */
export function formatProfileValue(value: unknown, key: string): string {
  if (value == null) return '—';
  if (typeof value === 'number') {
    return Number.isInteger(value) && /year$/i.test(key) ? String(value) : PROFILE_NUMBER_FORMAT.format(value);
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

const EVENT_LABELS: Record<string, string> = {
  run_started: 'Run started',
  turn_started: 'Turn started',
  event_start: 'Crisis event',
  specialist_start: 'Specialist analyzing',
  specialist_done: 'Specialist done',
  forge_attempt: 'Forge attempt',
  forge_approved: 'Tool forged',
  forge_rejected: 'Forge rejected',
  decision_pending: 'Decision pending',
  decision_made: 'Decision made',
  outcome: 'Outcome',
  bulletin: 'Bulletin',
  turn_done: 'Turn complete',
  agent_reactions: 'Agent reactions',
  promotion: 'Promotion',
  systems_snapshot: 'Snapshot',
  complete: 'Complete',
};

function eventBody(event: { data?: Record<string, unknown> }) {
  const source = event.data ?? {};
  for (const key of ['title', 'summary', 'name', 'description', 'outcome', 'toolName', 'department']) {
    const text = source[key];
    if (typeof text === 'string') return { text, authored: isAiWritten(source, key) };
  }
  return { text: '', authored: false };
}

function EventExcerpt({ event }: { event: { data?: Record<string, unknown> } }) {
  const { text, authored } = eventBody(event);
  return <AiWritten className={styles.playbackBody} authored={authored}>{text}</AiWritten>;
}


export function DigitalTwinPanel({ artifact, state, onDismiss, onDownload, showUsage = false }: DigitalTwinPanelProps) {
  const { subject, intervention, finalState, trajectory, cost, fingerprint, metadata, scenarioExtensions } = artifact;
  const declaredMetricKeys = scenarioExtensions?.declaredMetricKeys;

  const initialMetrics = useMemo(() => {
    const tj = trajectory as { sampleTimepoint?: { worldSnapshot?: { metrics?: Record<string, number> } }; timepoints?: Array<{ worldSnapshot?: { metrics?: Record<string, number> } }> } | undefined;
    if (tj?.timepoints && tj.timepoints.length > 0) {
      return tj.timepoints[0]?.worldSnapshot?.metrics ?? {};
    }
    return tj?.sampleTimepoint?.worldSnapshot?.metrics ?? {};
  }, [trajectory]);

  const finalMetrics = (finalState as { metrics?: Record<string, number> } | undefined)?.metrics ?? {};

  const profileEntries = subject?.profile
    ? Object.entries(subject.profile).slice(0, 6)
    : [];

  const chartData = useMemo(() => {
    const tj = trajectory as { timepoints?: Array<{ time?: number; label?: string; worldSnapshot?: { metrics?: Record<string, number> } }> } | undefined;
    const points = tj?.timepoints ?? [];
    if (points.length === 0) return null;
    const series = chartMetricsFor(points).map(metric => {
      const values = points.map(p => p.worldSnapshot?.metrics?.[metric] ?? null);
      const valid = values.filter((v): v is number => typeof v === 'number');
      if (valid.length < 1) return null;
      const min = Math.min(...valid);
      const max = Math.max(...valid);
      return { metric, values, min, max };
    }).filter((s): s is { metric: string; values: Array<number | null>; min: number; max: number } => s !== null);
    return { points, series };
  }, [trajectory]);

  const metricKeys = useMemo(() => {
    const keys = new Set<string>();
    Object.keys(finalMetrics).forEach(k => keys.add(k));
    Object.keys(initialMetrics).forEach(k => keys.add(k));
    return shownMetricKeys(Array.from(keys), new Set(Array.isArray(declaredMetricKeys) ? declaredMetricKeys : []));
  }, [finalMetrics, initialMetrics, declaredMetricKeys]);

  const fingerprintTop = fingerprint
    ? Object.entries(fingerprint).slice(0, 6)
    : [];

  // Who decided, and how long the change lasted against the run's turns: both read from the run's file.
  const decider = useMemo(() => deciderName(artifact), [artifact]);
  const lasts = useMemo(() => lastsLine(artifact), [artifact]);

  return (
    <div className={styles.root}>
      <div className={styles.headerRow}>
        <div>
          <h2 className={styles.title}>{intervention ? 'Digital Twin · Intervention Result' : 'Digital Twin · Result with no change'}</h2>
          <span className={styles.subTitle}>
            {metadata?.scenario?.name ?? 'scenario'} · seed {metadata?.seed ?? '?'} · {trajectory?.timepoints?.length ?? 0} turns
          </span>
        </div>
        <div className={styles.runMeta}>
          {metadata?.runId && <span>run: {metadata.runId.slice(0, 28)}</span>}
          {showUsage && cost?.totalUSD != null && <span>${cost.totalUSD.toFixed(3)}</span>}
          {showUsage && cost?.llmCalls != null && <span>{cost.llmCalls} LLM calls</span>}
        </div>
      </div>

      <div className={styles.cardsRow}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardLabel}>Subject</span>
            <span className={styles.cardId}>{subject?.id}</span>
          </div>
          <div className={styles.cardName}>{subject?.name}</div>
          {profileEntries.length > 0 && (
            <div className={styles.kvList}>
              {profileEntries.map(([key, value]) => (
                <div key={key} className={styles.kv}>
                  <span>{key}</span>
                  <span>{formatProfileValue(value, key)}</span>
                </div>
              ))}
            </div>
          )}
          {subject?.signals && subject.signals.length > 0 && (
            <div className={styles.signalList}>
              {subject.signals.slice(0, 4).map((s, i) => (
                <div key={i} className={styles.signal}>
                  <span className={styles.signalLabel}>{s.label}</span>
                  <span className={styles.signalValue}>
                    {typeof s.value === 'number' ? formatNumber(s.value) : String(s.value)}
                    {s.unit ? ` ${s.unit}` : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardLabel}>Intervention</span>
            <span className={styles.cardId}>{intervention?.id}</span>
          </div>
          {/* The run of a subject with no change says so where the change stands. */}
          <div className={styles.cardName}>{intervention ? intervention.name : NO_CHANGE}</div>
          {(!intervention || intervention.description) && (
            <p className={styles.description}>{intervention ? intervention.description : NO_CHANGE_TEXT}</p>
          )}
          <div className={styles.kvList}>
            {intervention?.duration && (
              <div className={styles.kv}>
                <span>Duration</span>
                <span>{intervention.duration.value} {intervention.duration.unit}</span>
              </div>
            )}
            {/* How long the change lasted against the run's turns, in the words the twin's card and Watch use. */}
            {lasts && <p className={styles.lasts} data-testid="twin-result-lasts">{lasts}</p>}
            {intervention?.adherenceProfile && (
              <div className={styles.kv}>
                <span>Adherence</span>
                <span>{(intervention.adherenceProfile.expected * 100).toFixed(0)}%</span>
              </div>
            )}
            {decider && (
              <div className={styles.kv}>
                <span>Decider</span>
                <span>{decider}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {metricKeys.length > 0 && (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Final state · delta vs initial</h3>
          <div className={styles.metricsGrid}>
            {metricKeys.map(key => {
              const initial = initialMetrics[key];
              const final = finalMetrics[key];
              if (typeof final !== 'number') return null;
              const delta = typeof initial === 'number' ? formatDelta(initial, final) : null;
              return (
                <div key={key} className={styles.metric}>
                  <span className={styles.metricLabel}>{metricLabel(key)}</span>
                  <span className={styles.metricValue}>{formatNumber(final)}</span>
                  {delta && (
                    <span
                      className={`${styles.metricDelta} ${delta.direction === 'up' ? styles.metricDeltaUp : delta.direction === 'down' ? styles.metricDeltaDown : ''}`}
                    >
                      {delta.text}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {chartData && chartData.series.length > 0 && (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Trajectory</h3>
          <div className={styles.chartWrap}>
            <svg className={styles.chart} viewBox="0 0 600 200" preserveAspectRatio="none">
              {chartData.series.map(series => {
                const range = Math.max(0.0001, series.max - series.min);
                const stepX = chartData.points.length > 1 ? 580 / (chartData.points.length - 1) : 0;
                let path = '';
                series.values.forEach((v, i) => {
                  if (typeof v !== 'number') return;
                  const x = 10 + i * stepX;
                  const normalized = (v - series.min) / range;
                  const y = 180 - normalized * 160;
                  path += (path ? ' L' : 'M') + ` ${x.toFixed(1)} ${y.toFixed(1)}`;
                });
                return (
                  <g key={series.metric}>
                    <path d={path} stroke={CHART_COLORS[series.metric] ?? '#ffd970'} strokeWidth={1.5} fill="none" />
                    {series.values.map((v, i) => {
                      if (typeof v !== 'number') return null;
                      const x = 10 + i * stepX;
                      const normalized = (v - series.min) / range;
                      const y = 180 - normalized * 160;
                      return <circle key={`${series.metric}-${i}`} cx={x} cy={y} r={2.5} fill={CHART_COLORS[series.metric] ?? '#ffd970'} />;
                    })}
                  </g>
                );
              })}
            </svg>
            {/* The turns' names, each under its point: text beside the drawing, which scales with its width. */}
            <div className={styles.chartTurns}>
              {chartData.points.map((p, i) => {
                const stepX = chartData.points.length > 1 ? 580 / (chartData.points.length - 1) : 0;
                return (
                  <span key={i} className={styles.chartTurn} style={{ '--at': `${(10 + i * stepX) / 6}%` } as CSSProperties}>
                    {p.label ?? `t${p.time ?? i}`}
                  </span>
                );
              })}
            </div>
            <div className={styles.chartLegend}>
              {chartData.series.map(series => (
                <span key={series.metric} className={styles.legendItem}>
                  <span
                    className={`${styles.legendSwatch} ${styles.legendSwatchInline}`}
                    style={{ '--swatch-color': CHART_COLORS[series.metric] } as CSSProperties}
                  />
                  {metricLabel(series.metric)}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      {fingerprintTop.length > 0 && (
        <div className={styles.section}>
          <h3 className={styles.sectionTitle}>Fingerprint</h3>
          <div className={styles.fingerprintList}>
            {fingerprintTop.map(([key, value]) => (
              <span key={key} className={styles.fingerprintChip}>
                {key}<b>{String(value)}</b>
              </span>
            ))}
          </div>
        </div>
      )}

      <DigitalTwinPlayback state={state} />

      {(onDownload || onDismiss) && (
        // One row of keys at every width; on a phone it scrolls sideways.
        <div className={styles.dismissBar} role="group" aria-label="Result actions">
          {onDownload && (
            <button type="button" onClick={onDownload} className={styles.dismissButton}>
              Download file
            </button>
          )}
          {onDismiss && (
            <button type="button" onClick={onDismiss} className={styles.dismissButton}>
              Clear · run another
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Scrubbable playback of the run's SSE event trail. Renders a slider
 * that walks the user through every event the run emitted (specialist
 * analyses, forge attempts, decision, outcome, completion) plus a
 * play/pause control that reveals events sequentially at ~600ms each. With
 * every event listed the control reads Replay and plays from the first.
 *
 * Reads events directly from gameState (the same stream
 * DigitalTwinProgress consumed live), so the playback timeline matches
 * the live feed exactly. The progress view shows it too, over the events
 * that arrived, once its run was stopped.
 */
export function DigitalTwinPlayback({ state }: { state?: GameState }) {
  const events = useMemo(() => {
    if (!state) return [];
    const leaderId = state.actorIds[0];
    return leaderId ? state.actors[leaderId]?.events ?? [] : [];
  }, [state]);

  const totalEvents = events.length;
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  // Park the slider at the end the first time events arrive so a
  // freshly-completed run shows the final state by default. Tracked via
  // a ref so the effect only fires once even if events grow further.
  const initializedRef = useRef(false);
  useEffect(() => {
    if (!initializedRef.current && totalEvents > 0) {
      initializedRef.current = true;
      setPosition(totalEvents);
    }
  }, [totalEvents]);

  // Auto-advance one event every 600ms while playing.
  useEffect(() => {
    if (!playing) return;
    if (position >= totalEvents) {
      setPlaying(false);
      return;
    }
    const id = window.setTimeout(() => setPosition((p) => p + 1), 600);
    return () => window.clearTimeout(id);
  }, [playing, position, totalEvents]);

  if (totalEvents === 0) return null;

  const visibleEvents = events.slice(0, position);

  return (
    <div className={styles.section}>
      <h3 className={styles.sectionTitle}>Playback · {position} / {totalEvents} events</h3>
      <div className={styles.playbackControls}>
        <button onClick={() => {
          // At the end every event is listed and the key reads Replay: it starts again from the first.
          if (!playing && position >= totalEvents) setPosition(0);
          setPlaying(!playing);
        }} className={styles.playbackPlayBtn}>
          {playing ? 'Pause' : (position >= totalEvents ? 'Replay' : 'Play')}
        </button>
        <button onClick={() => { setPosition(0); setPlaying(false); }} className={styles.playbackResetBtn}>
          Reset
        </button>
        <input
          type="range"
          min={0}
          max={totalEvents}
          value={position}
          onChange={(e) => { setPosition(Number(e.target.value)); setPlaying(false); }}
          className={styles.playbackSlider}
        />
      </div>
      <div className={styles.playbackList}>
        {visibleEvents.length === 0 ? (
          <div className={styles.playbackHint}>
            Drag the slider or press Play to step through the run.
          </div>
        ) : (
          visibleEvents.map((event) => (
            <div key={event.id} className={styles.playbackEvent}>
              <span className={styles.playbackTurn}>
                {event.turn != null ? `T${event.turn}` : ''}
              </span>
              <span className={styles.playbackType}>
                {EVENT_LABELS[event.type] ?? event.type}
              </span>
              <EventExcerpt event={event} />
            </div>
          ))
        )}
      </div>
    </div>
  );
}
