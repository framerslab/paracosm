import { AiWritten, isAiWritten } from '../shared/AiWritten';
/**
 * DigitalTwinProgress — live-streaming view rendered while a
 * simulate-intervention call is in flight. Echoes the prefilled
 * subject + intervention up top, shows turn / forge / citation
 * counters as they tick, and renders the streaming SSE event log
 * below. The run's call and cost counters show only with `showUsage`:
 * for a run on the visitor's own key that the server acknowledged.
 *
 * The Intervention card also carries what the twin's card held of the run
 * at the press (`intervention.run`): under the Duration row, the line that
 * sets the change's length against the run's turns, then the world the twin
 * runs in and who decides in it.
 *
 * Activates when App.tsx receives `interventionRunning` (the user
 * just clicked Run) and there is no `interventionArtifact` yet.
 * When the artifact lands, SimView swaps to DigitalTwinPanel.
 *
 * A run that was stopped before its last turn stays here (`stopped`):
 * the title says so and at which turn, the clock goes, the turn and the
 * counters keep what arrived, and the live log gives way to the playback
 * over the same events. No result panel follows a stopped run.
 *
 * @module paracosm/dashboard/digital-twin/DigitalTwinProgress
 */
import { useEffect, useRef, useState } from 'react';
import type { GameState } from '../../hooks/useGameState';
import { DigitalTwinPlayback } from './DigitalTwinPanel';
import styles from './DigitalTwinProgress.module.scss';
import { changeSpanLine, turnTimes, worldClock, type TwinRunFacts } from './twin-run';
import { askWorld, useAnswer } from './useAnswer';

export interface DigitalTwinProgressProps {
  state: GameState;
  subject: { id: string; name: string; profile?: Record<string, unknown> };
  /**
   * The change, and in `run` the run's world, its decider and how long the
   * change lasts against its turns, as the twin's card held them at the
   * press. The page keeps the card's object as it is, so `run` comes with it.
   * A run pressed before its world's clock was read names the world in
   * `run.unread`, and this view reads the clock.
   */
  intervention: { id: string; name: string; description: string; duration?: { value: number; unit: string }; run?: TwinRunFacts };
  /**
   * True when the run's call and cost figures may show: a run launched on
   * the visitor's own key, under the run key the server named. Unset shows
   * none.
   */
  showUsage?: boolean;
  /**
   * True once the run was stopped before its last turn: by its visitor's
   * Stop, by their next run, or by the server. The view keeps the turns and
   * events that arrived and plays them back.
   */
  stopped?: boolean;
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

function formatNumber(value: number): string {
  if (Number.isNaN(value)) return '—';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  if (Number.isInteger(value)) return String(value);
  if (Math.abs(value) < 1) return value.toFixed(3);
  return value.toFixed(2);
}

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
  return <AiWritten className={styles.eventBody} authored={authored}>{text}</AiWritten>;
}


export function DigitalTwinProgress({ state, subject, intervention, showUsage = false, stopped = false }: DigitalTwinProgressProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const startedAtRef = useRef<number>(Date.now());
  const scrollRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(true);

  // The clock runs while the run does: a stopped run shows none.
  useEffect(() => {
    if (stopped) return;
    const id = window.setInterval(() => {
      setElapsedSec(Math.round((Date.now() - startedAtRef.current) / 1000));
    }, 500);
    return () => window.clearInterval(id);
  }, [stopped]);

  // How long the change lasts against the run's turns: the card's own line, else made here from the world's clock.
  const unread = intervention.run?.unread;
  const { answer: world } = useAnswer(unread?.worldId ?? null, askWorld);
  const clock = unread && world.status === 'ready' ? worldClock(world.value) : null;
  const lasts = intervention.run?.lasts
    ?? (unread && clock ? changeSpanLine({ times: turnTimes(clock, unread.turns), unit: clock.unit, duration: unread.duration }) : '');

  // Pull the actor side state for the (single) leader. Digital-twin runs
  // emit events under one leader name; gameState picks that up the
  // moment the first SSE event arrives.
  const leaderId = state.actorIds[0];
  const sideState = leaderId ? state.actors[leaderId] : null;

  const events = sideState?.events ?? [];
  const turn = state.turn;
  const maxTurns = state.maxTurns || 1;
  const progressPct = Math.min(100, Math.max(0, (turn / maxTurns) * 100));
  const cost = state.cost?.totalCostUSD ?? 0;
  const llmCalls = state.cost?.llmCalls ?? 0;
  const tools = sideState?.tools ?? 0;
  const citations = sideState?.citations ?? 0;

  // Auto-scroll the event log to the bottom on new events when the user
  // hasn't manually scrolled away. Same pin-to-bottom pattern the
  // standard LeaderColumn uses.
  useEffect(() => {
    if (!pinnedRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [events.length]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
  };

  const profileEntries = subject.profile ? Object.entries(subject.profile).slice(0, 4) : [];

  return (
    <div className={styles.root}>
      <div className={styles.headerRow}>
        <h2 className={styles.title}>
          {!stopped && <span className={styles.spinner} aria-hidden="true" />}
          {stopped ? 'Digital Twin · Stopped' : 'Digital Twin · Running'}
        </h2>
        {stopped ? (
          // No clock: the view counts from when it was put on the page, which a visit to another tab starts again.
          <span className={styles.timer}>
            {turn > 0
              ? leaderId !== undefined
                ? `Stopped at turn ${turn} of ${maxTurns}`
                : `Stopped at turn ${turn}`
              : 'Stopped before the first turn'}
          </span>
        ) : (
          <span className={styles.timer}>
            {elapsedSec}s elapsed · streaming live · {maxTurns} {maxTurns === 1 ? 'turn' : 'turns'} × LLM decisions
          </span>
        )}
      </div>

      <div className={styles.cardsRow}>
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardLabel}>Subject</span>
            <span className={styles.cardId}>{subject.id}</span>
          </div>
          <div className={styles.cardName}>{subject.name}</div>
          {profileEntries.length > 0 && (
            <div className={styles.kvList}>
              {profileEntries.map(([key, value]) => (
                <div key={key} className={styles.kv}>
                  <span>{key}</span>
                  <span>{typeof value === 'number' ? formatNumber(value) : String(value)}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <span className={styles.cardLabel}>Intervention</span>
            <span className={styles.cardId}>{intervention.id}</span>
          </div>
          <div className={styles.cardName}>{intervention.name}</div>
          <p className={styles.description}>{intervention.description}</p>
          {(intervention.duration || intervention.run) && (
            <div className={styles.kvList}>
              {intervention.duration && (
                <div className={styles.kv}>
                  <span>Duration</span>
                  <span>{intervention.duration.value} {intervention.duration.unit}</span>
                </div>
              )}
              {lasts && <p className={styles.lasts} data-testid="twin-watch-lasts">{lasts}</p>}
              {intervention.run && (
                <>
                  <div className={styles.kv}>
                    <span>World</span>
                    <span>{intervention.run.world}</span>
                  </div>
                  <div className={styles.kv}>
                    <span>Decider</span>
                    <span>{intervention.run.decider}</span>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={styles.statsBar}>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Turn</span>
          <span className={styles.statValue}>{turn} / {maxTurns}</span>
          <div className={styles.progressBar}>
            <div className={styles.progressFill} style={{ width: `${progressPct}%` }} />
          </div>
        </div>
        {showUsage && (
          <>
            <div className={styles.stat}>
              <span className={styles.statLabel}>LLM Calls</span>
              <span className={styles.statValue}>{llmCalls}</span>
            </div>
            <div className={styles.stat}>
              <span className={styles.statLabel}>Cost</span>
              <span className={styles.statValue}>${cost.toFixed(4)}</span>
            </div>
          </>
        )}
        <div className={styles.stat}>
          <span className={styles.statLabel}>Tools forged</span>
          <span className={styles.statValue}>{tools}</span>
        </div>
        <div className={styles.stat}>
          <span className={styles.statLabel}>Citations</span>
          <span className={styles.statValue}>{citations}</span>
        </div>
      </div>

      {/* A stopped run plays back what arrived, in place of the log that followed it live. */}
      {stopped && events.length > 0 ? <DigitalTwinPlayback state={state} /> : (
      <div className={styles.eventLog}>
        <div className={styles.eventLogHeader}>
          <span className={styles.eventLogTitle}>{stopped ? 'Event log' : 'Live event log · streaming from /events'}</span>
          <span className={styles.timer}>{events.length} events</span>
        </div>
        <div ref={scrollRef} onScroll={onScroll} className={styles.eventLogScroll}>
          {events.length === 0 ? (
            <div className={styles.eventEmpty}>
              {/* The run opens once its scenario is ready: on a dashboard on this computer the first run on a model writes it. */}
              {stopped ? 'No event had arrived when the run stopped.'
                : leaderId ? 'Waiting for the first server event…' : 'Preparing the scenario. The first run on a model writes it before Turn 1, which takes minutes on a local model.'}
            </div>
          ) : (
            events.map((event) => (
              <div key={event.id} className={styles.eventRow}>
                <span className={styles.eventTurn}>
                  {event.turn != null ? `T${event.turn}` : ''}
                </span>
                <span className={styles.eventType}>
                  {EVENT_LABELS[event.type] ?? event.type}
                </span>
                <EventExcerpt event={event} />
              </div>
            ))
          )}
        </div>
      </div>
      )}
    </div>
  );
}
