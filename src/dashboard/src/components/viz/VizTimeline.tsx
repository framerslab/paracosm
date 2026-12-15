/**
 * Visualization's timeline, under the fields: Previous, Play or Pause and
 * Next, the turn line with every turn's number and the turn on screen ringed,
 * the scrubber along it, each turn's events under it, the speed and Latest,
 * and the key of the events' marks.
 *
 * A turn's events stand as one mark a kind, its shape and its count ("□ 7"),
 * told apart by shape in the ink: a plus for births, a cross for deaths, a
 * square for forged tools and a triangle for crises. A press on a mark shows
 * its turn, a forge mark in the Forge view where each tool has its own mark
 * and card, and Shift with a press opens the turn in Reports.
 *
 * Below 900 px (a phone or a tablet) the row keeps Previous, Play, Next, the
 * line and Latest; the speed stands in the tab's More panel, and the line
 * carries no marks: each turn's number names its events.
 *
 * @module paracosm/dashboard/viz/VizTimeline
 */
import type { CSSProperties, MouseEvent, ReactNode } from 'react';
import { KIND_GLYPHS, type ChronicleEvent } from './grid/eventChronicle';
import styles from './VizTimeline.module.scss';

/** The playback speeds, slowest first. */
export const SPEEDS = [0.5, 1, 2, 4] as const;

const KIND_ORDER: readonly ChronicleEvent['kind'][] = ['birth', 'death', 'forge', 'crisis'];

/** A kind's count in words: "2 births", "1 tool forged". */
function countWords(kind: ChronicleEvent['kind'], n: number): string {
  if (kind === 'birth') return `${n} ${n === 1 ? 'birth' : 'births'}`;
  if (kind === 'death') return `${n} ${n === 1 ? 'death' : 'deaths'}`;
  if (kind === 'forge') return `${n} ${n === 1 ? 'tool forged' : 'tools forged'}`;
  return `${n} ${n === 1 ? 'crisis' : 'crises'}`;
}

/** The key of the events' marks, in their order. */
export function EventKey({ className }: { className?: string }) {
  return (
    <p className={[styles.eventKey, className].filter(Boolean).join(' ')}>
      <span><span className={styles.glyph} aria-hidden="true">{KIND_GLYPHS.birth}</span>Births</span>
      <span><span className={styles.glyph} aria-hidden="true">{KIND_GLYPHS.death}</span>Deaths</span>
      <span><span className={styles.glyph} aria-hidden="true">{KIND_GLYPHS.forge}</span>Forges</span>
      <span><span className={styles.glyph} aria-hidden="true">{KIND_GLYPHS.crisis}</span>Crises</span>
    </p>
  );
}

interface VizTimelineProps {
  /** The turn on screen, by its place among the turns (from 0). */
  currentTurn: number;
  /** Each turn's number, by its place. */
  turns: readonly number[];
  /** The year of the turn on screen. */
  time?: number;
  playing: boolean;
  speed: number;
  onTurnChange: (index: number) => void;
  onPlayPause: () => void;
  onStepBack: () => void;
  onStepForward: () => void;
  onSpeedChange: (speed: number) => void;
  /** The events the events menu lets through. */
  events: readonly ChronicleEvent[];
  /** A press on a turn's mark of a kind. */
  onMark: (turn: number, kind: ChronicleEvent['kind'], event: MouseEvent<HTMLButtonElement>) => void;
  /** A turn's mark under a pointer or focus, for its colony's field to show. */
  onMarkHover?: (mark: { kind: ChronicleEvent['kind']; side: 'a' | 'b'; turn: number } | null) => void;
  /** The Latest key, while the turn on screen is not the newest. */
  latest?: ReactNode;
  /** Below 900 px (a phone or a tablet, where keys are 44 px targets): the speed stands in More, and the line carries its turn numbers alone, each naming its events. */
  compact: boolean;
}

/**
 * Visualization's timeline under the fields: Previous, Play and Next, the
 * line of turns with the current one ringed and a scrubber on it, each turn's
 * events as marks with their counts (a press shows the turn, a forge mark in
 * Forge; Shift and a press opens the turn in Reports; a pointer or focus on a
 * mark shows it on its colony's field through `onMarkHover`), the speed, and
 * the Latest key while a turn before the newest is on screen. Below 900 px
 * (`compact`) the line keeps its numbers alone and the speed moves to More.
 */
export function VizTimeline({
  currentTurn, turns, time, playing, speed, onTurnChange, onPlayPause, onStepBack, onStepForward, onSpeedChange,
  events, onMark, onMarkHover, latest, compact,
}: VizTimelineProps) {
  const count = Math.max(1, turns.length);
  const byTurn = new Map<number, Map<ChronicleEvent['kind'], ChronicleEvent[]>>();
  // One pass, each turn's events of a kind appended to their own list.
  for (const event of events) {
    let kinds = byTurn.get(event.turn);
    if (!kinds) {
      kinds = new Map<ChronicleEvent['kind'], ChronicleEvent[]>();
      byTurn.set(event.turn, kinds);
    }
    let these = kinds.get(event.kind);
    if (!these) {
      these = [] as ChronicleEvent[];
      kinds.set(event.kind, these);
    }
    these.push(event);
  }
  // A long run names every few turns on its line, the turn on screen and the last always.
  const every = Math.max(1, Math.ceil(count / (compact ? 6 : 12)));
  return (
    <div className={styles.timeline} data-testid="viz-timeline" data-compact={compact || undefined}
      style={{ '--turns': count } as CSSProperties}>
      <div className={styles.keys}>
        <button type="button" onClick={onStepBack} disabled={currentTurn <= 0} aria-label="Previous turn" className={styles.key}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M10 3L5 8l5 5" /></svg>
        </button>
        <button type="button" onClick={onPlayPause} disabled={turns.length <= 1} aria-label={playing ? 'Pause' : 'Play'} className={`${styles.key} ${styles.play}`}>
          {playing
            ? <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="3.5" y="3" width="3" height="10" /><rect x="9.5" y="3" width="3" height="10" /></svg>
            : <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 2.5v11l9-5.5z" /></svg>}
        </button>
        <button type="button" onClick={onStepForward} disabled={currentTurn >= turns.length - 1} aria-label="Next turn" className={styles.key}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M6 3l5 5-5 5" /></svg>
        </button>
      </div>
      <div className={styles.line}>
        <ol className={styles.turns} aria-label="Turns">
          {turns.map((turn, index) => {
            const kinds = byTurn.get(turn);
            const words = KIND_ORDER.flatMap(kind => kinds?.get(kind)?.length ? [countWords(kind, kinds.get(kind)!.length)] : []);
            return (
              <li key={turn} className={styles.turn} aria-current={index === currentTurn ? 'step' : undefined}>
                {compact
                  // A phone's line is the scrubber's: each number names its turn and its events, as words.
                  ? <span className={styles.number} data-quiet={index % every !== 0 && index !== currentTurn && index !== turns.length - 1 || undefined}
                    title={`Turn ${turn}${words.length ? `: ${words.join(', ')}` : ''}`}>{turn}</span>
                  : <button type="button" tabIndex={-1} className={styles.number} onClick={() => onTurnChange(index)}
                    data-quiet={index % every !== 0 && index !== currentTurn && index !== turns.length - 1 || undefined}
                    aria-label={`Turn ${turn}${words.length ? `: ${words.join(', ')}` : ''}`}>{turn}</button>}
                {/* A phone's line carries no marks: their counts have no room there, and each number names its turn's events. */}
                {!compact && <span className={styles.marks}>
                  {KIND_ORDER.map(kind => {
                    const these = kinds?.get(kind);
                    if (!these?.length) return null;
                    const label = `Turn ${turn}: ${countWords(kind, these.length)}`;
                    return (
                      <button key={kind} type="button" className={styles.mark} data-event-kind={kind} aria-label={label}
                        title={`${label}${kind === 'forge' ? ', in the Forge view' : ''} · Shift and press to open the turn in Reports`}
                        onClick={event => onMark(turn, kind, event)}
                        onPointerEnter={() => onMarkHover?.({ kind, side: these[0].side, turn })}
                        onPointerLeave={() => onMarkHover?.(null)}
                        onFocus={() => onMarkHover?.({ kind, side: these[0].side, turn })}
                        onBlur={() => onMarkHover?.(null)}>
                        <span aria-hidden="true">{KIND_GLYPHS[kind]}</span>{these.length}
                      </button>
                    );
                  })}
                </span>}
              </li>
            );
          })}
        </ol>
        <input
          type="range"
          min={0}
          max={Math.max(0, turns.length - 1)}
          value={currentTurn}
          onChange={event => onTurnChange(Number(event.target.value))}
          className={styles.scrub}
          aria-label="Scrub timeline"
          // The recorded turn and the run's last, as the line shows them, though a turn may be missing from the record.
          aria-valuetext={`Turn ${turns[currentTurn] ?? currentTurn + 1} of ${turns.at(-1) ?? turns.length}`}
        />
      </div>
      <div className={styles.end}>
        {latest}
        {!compact && (
          <select aria-label="Playback speed" value={speed} onChange={event => onSpeedChange(Number(event.target.value))} className={styles.speed}>
            {SPEEDS.map(s => <option key={s} value={s}>{s}x</option>)}
          </select>
        )}
        {!compact && <EventKey />}
      </div>
    </div>
  );
}
