import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { sendEvent } from '../../analytics/send';
import { RUN_SPEEDS, type RunPlayhead, type RunSpeed } from '../../hooks/useRunPlayhead';
import type { WatchTurn } from '../../tab-routing';
import { HEADING as TALK_NAME, TALK } from '../chat/chatWords';
import { TalkGlyph } from '../chat/TalkGlyph';
import type { TalkKey } from '../chat/useTalkBeside';
import { heldAnnouncement } from './runLine';
import styles from './RunPlayBar.module.scss';

interface RunPlayBarProps {
  playhead: RunPlayhead;
  arrivedTurns: readonly number[];
  maxTurns: number;
  stopped: boolean;
  /** The run stopped before its end: its last turn's mark says so. False for a run that is over with no end of its own to open. */
  interrupted?: boolean;
  /** The run is live, so a reader holding a turn is told when its end comes. A saved run's end was there from the start. */
  announces?: boolean;
  /** The run sent a verdict: its end holds one. */
  verdict?: boolean;
  /** What the run's end is called on the line: a pair's Verdict, a digital twin's Result. */
  endName?: string;
  turnTitle: (turn: number) => { label: string; authored: boolean };
  focusTurn: () => void;
  focusVerdict: () => void;
  /** Playback starts: Watch shows one turn at a time, and focus stays on the key. */
  onPlay: () => void;
  /**
   * Watch's focus view (watchFocus.ts): the bar carries its Focus key, Exit
   * focus while it is on, and then fades after a while with no pointer move.
   */
  focus?: { on: boolean; toggle: () => void };
  /** The conversation beside the run (chat/useTalkBeside.ts): the bar carries its Talk key where the run has people. */
  talk?: TalkKey;
  /**
   * The bar at the foot of a run's report: its play key is the filled one, and
   * at the run's end it says `startLabel`, how long the whole run plays. The
   * turn where the run turned is named under its number.
   */
  report?: { startLabel: string; note?: { turn: number; words: string } };
}

/** How long the bar stays in the focus view with no move, touch or key, in milliseconds. */
export const FOCUS_BAR_IDLE_MS = 3_000;

/** The focus view's bar: shown, faded, or coming back under a press that woke it, which presses none of its keys. */
type BarSight = 'shown' | 'faded' | 'waking';

/**
 * Whether the bar shows while `on`. After {@link FOCUS_BAR_IDLE_MS} with no
 * pointer move, touch or key it fades; any of them brings it back. A press
 * that brings it back ends on nothing: a finger moves no pointer first, so
 * its tap would land on a key that was not there to see.
 */
function useBarSight(on: boolean): BarSight {
  const [sight, setSight] = useState<BarSight>('shown');
  const now = useRef<BarSight>('shown');
  useEffect(() => {
    const show = (next: BarSight) => { now.current = next; setSight(next); };
    show('shown');
    if (!on) return;
    let fade = window.setTimeout(() => show('faded'), FOCUS_BAR_IDLE_MS);
    let woken = 0;
    const wake = (event: Event) => {
      window.clearTimeout(fade);
      fade = window.setTimeout(() => show('faded'), FOCUS_BAR_IDLE_MS);
      if (now.current === 'shown' || now.current === 'waking') return;
      if (event.type === 'pointerdown' || event.type === 'touchstart') {
        show('waking');
        // The press's own click comes after it, at once; a press that makes none (a drag) ends by the clock.
        woken = window.setTimeout(() => show('shown'), 500);
      } else {
        show('shown');
      }
    };
    const pressed = () => {
      if (now.current !== 'waking') return;
      window.clearTimeout(woken);
      woken = window.setTimeout(() => show('shown'), 0);
    };
    const kinds = ['pointermove', 'pointerdown', 'keydown', 'touchstart', 'wheel'] as const;
    for (const kind of kinds) window.addEventListener(kind, wake, { passive: true, capture: true });
    window.addEventListener('click', pressed, true);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(woken);
      for (const kind of kinds) window.removeEventListener(kind, wake, { capture: true });
      window.removeEventListener('click', pressed, true);
    };
  }, [on]);
  return sight;
}

const SPEED_KEYS: Record<RunSpeed, string> = { 0.5: 'speed_half', 1: 'speed_1', 2: 'speed_2', 4: 'speed_4' };
const INTERACTIVE = [
  'a[href]', 'button', 'input', 'textarea', 'select', 'summary', '[contenteditable]',
  '[role="button"]', '[role="link"]', '[role="dialog"]', '[role="menu"]', '[role="slider"]',
  '[role="tablist"]', '[role="radio"]', '[role="checkbox"]', '[role="switch"]', '[role="grid"]',
  '[data-testid^="living-colony-grid"]',
].join(',');

/** A run's arrived turns and the controls for reading them: a pair's, a larger run's or a digital twin's. */
export function RunPlayBar({ playhead, arrivedTurns, maxTurns, stopped, interrupted: cutShort = stopped, verdict = false, endName = 'Verdict', announces = false, turnTitle, focusTurn, focusVerdict, onPlay, focus, talk, report }: RunPlayBarProps) {
  const sight = useBarSight(focus?.on === true);
  const { selected, newest, endReady, endSeen, mode, speed, hasBack, hasForward } = playhead;
  const atEnd = selected === 'end';
  const total = Math.max(maxTurns, newest ?? 1);
  const markCount = stopped ? newest ?? 1 : total;
  const onScreen = typeof selected === 'number' ? selected : newest ?? 0;
  const pending = !endReady && !stopped && (newest ?? 0) < total ? (newest ?? 0) + 1 : null;
  const showLatest = !endSeen && !stopped;
  const canLatest = showLatest && (endReady || newest !== null && selected !== newest);
  const playing = mode !== 'hold' && !atEnd && (!stopped || mode === 'replay');
  // At its end the key plays the run again from turn 1.
  const playLabel = atEnd ? report?.startLabel ?? 'Watch it again' : playing ? 'Pause' : 'Play';
  const valueText = atEnd ? endName : onScreen === 0 ? 'Waiting for turn 1'
    : `Turn ${onScreen} of ${total} on screen${cutShort && onScreen === newest ? '. The run stopped here.' : ''}`;
  const buttonLabel = newest !== null && selected !== newest && !endReady ? `Turn ${newest} is in` : 'Latest';
  // A screen reader hears each turn once, as it comes on screen, with its crisis when its title is in by then;
  // a title or a run length that arrives later changes nothing it has said.
  const announced = atEnd ? endName : onScreen > 0 ? `${turnTitle(onScreen).label}. Turn ${onScreen} of ${total}.` : '';
  const [said, setSaid] = useState(() => ({ position: (atEnd ? 'end' : onScreen) as WatchTurn | 0, text: announced }));
  const spoken = heldAnnouncement(said, atEnd ? 'end' : onScreen, announced);
  if (spoken !== said) setSaid(spoken);
  const marks: WatchTurn[] = Array.from({ length: markCount }, (_, i) => i + 1);
  if (!stopped) marks.push('end');
  const received = new Set(arrivedTurns);
  const bar = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const speedKey = useRef<HTMLButtonElement>(null);
  const speedMenu = useRef<HTMLDivElement>(null);
  const [speedOpen, setSpeedOpen] = useState(false);
  const menuId = useId();

  const pick = (position: WatchTurn, focus = true) => {
    if (position !== 'end' && !received.has(position) || position === 'end' && !endReady) return;
    sendEvent('watch_turn_pick', {});
    playhead.select(position);
    if (position === 'end') focusVerdict();
    else if (focus) focusTurn();
  };

  const step = (direction: -1 | 1, focus: boolean) => {
    if (direction === -1 ? !hasBack : !hasForward) return;
    sendEvent('watch_play', { key: direction === -1 ? 'back' : 'forward' });
    const toVerdict = direction === 1 && endReady && selected === newest;
    playhead.step(direction);
    if (toVerdict) focusVerdict();
    else if (focus) focusTurn();
  };

  const toggle = () => {
    if (atEnd && newest === null) return;
    sendEvent('watch_play', { key: playing ? 'pause' : 'play' });
    if (!playing) onPlay();
    if (stopped && !playing && !hasForward && arrivedTurns[0] !== undefined) {
      playhead.restart();
    } else {
      playhead.toggle();
    }
  };

  const latest = (focus: boolean) => {
    if (!canLatest) return;
    sendEvent('watch_play', { key: 'latest' });
    playhead.latest();
    if (focus && !endReady) focusTurn();
    if (endReady) focusVerdict();
  };

  function handleKey(event: KeyboardEvent | globalThis.KeyboardEvent, slider: boolean) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
    const focus = !slider;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowDown':
        if (slider || event.key === 'ArrowLeft') step(-1, focus);
        else return;
        break;
      case 'ArrowRight':
      case 'ArrowUp':
        if (slider || event.key === 'ArrowRight') step(1, focus);
        else return;
        break;
      case 'Home':
        if (arrivedTurns[0] !== undefined && selected !== arrivedTurns[0]) pick(arrivedTurns[0], focus);
        break;
      case 'End':
        if (stopped && newest !== null && selected !== newest) pick(newest, focus);
        else if (endReady && !atEnd && endSeen) pick('end', false);
        else latest(focus);
        break;
      case ' ':
        toggle();
        break;
      case 'Escape':
        if (!slider) return;
        (bar.current?.closest('#tabpanel-sim') as HTMLElement | null)?.focus({ preventScroll: true });
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const panel = bar.current?.closest('#tabpanel-sim');
      // Watch's keys are its own: on the report the same keys scroll the page.
      if (!target || !panel || (target !== document.body && !panel.contains(target)) || target.closest(INTERACTIVE)) return;
      if (document.querySelector('[aria-modal="true"]') || speedOpen) return;
      handleKey(event, false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useLayoutEffect(() => {
    if (!speedOpen) return;
    speedMenu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, [speedOpen]);

  useEffect(() => {
    if (!speedOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || speedMenu.current?.contains(event.target) || speedKey.current?.contains(event.target)) return;
      setSpeedOpen(false);
    };
    window.addEventListener('pointerdown', closeOutside);
    return () => window.removeEventListener('pointerdown', closeOutside);
  }, [speedOpen]);

  useLayoutEffect(() => {
    const root = bar.current;
    if (!root?.parentElement) return;
    const viewport = root.parentElement;
    const observer = new ResizeObserver(measure);
    let consent: HTMLElement | null = null;
    function measure() {
      const next = document.getElementById('pcc');
      if (next !== consent) {
        if (consent) observer.unobserve(consent);
        consent = next;
        if (consent) observer.observe(consent);
      }
      const box = consent?.getBoundingClientRect();
      const overlap = box?.height ? Math.max(0, viewport.getBoundingClientRect().bottom - box.top) : 0;
      root?.style.setProperty('--play-consent-space', `${overlap}px`);
    }
    const added = new MutationObserver(measure);
    added.observe(document.body, { childList: true });
    observer.observe(viewport);
    measure();
    return () => {
      observer.disconnect();
      added.disconnect();
    };
  }, []);

  const closeSpeed = () => {
    setSpeedOpen(false);
    speedKey.current?.focus();
  };
  const onSpeedKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSpeed();
      return;
    }
    const items = Array.from(event.currentTarget.querySelectorAll('button'));
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const offset = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (offset) items[(current + offset + items.length) % items.length]?.focus();
    else if (event.key === 'Home') items[0]?.focus();
    else if (event.key === 'End') items.at(-1)?.focus();
    else return;
    event.preventDefault();
  };

  const selectedIndex = selected === 'end' ? total : (selected ?? 0) - 1;
  const progressStyle = {
    '--play-turn-count': markCount,
    '--play-current-index': selectedIndex,
    '--play-arrived-index': endReady ? total : Math.max(0, (newest ?? 0) - 1),
  } as CSSProperties;

  return (
    <div className={styles.bar} ref={bar} data-run-bar="" data-report={report ? '' : undefined} data-focus={focus?.on || undefined} data-sight={sight === 'shown' ? undefined : sight}
      data-menu={speedOpen || undefined}>
      {/* A run that plays (a saved run from turn 1, Watch it again) reaches its verdict by itself as the reveal: the note is for a reader who holds a turn. */}
      {announces && endReady && !endSeen && newest !== null && mode !== 'replay' && <p className={styles.announcement} role="status">
        {verdict || endName !== 'Verdict'
          ? `The ${endName.toLowerCase()} is in. Press Latest to see it, or keep going and it follows turn ${newest}.`
          : `The run is over. Press Latest to see its end, or keep going and it follows turn ${newest}.`}
      </p>}
      <div className={styles.controls}>
        <div
          ref={line}
          role="slider"
          tabIndex={0}
          aria-label="Run line"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={onScreen}
          aria-valuetext={valueText}
          onKeyDown={event => handleKey(event, true)}
          className={styles.line}
          data-many={markCount > 8 || undefined}
          data-stopped={stopped || undefined}
          style={progressStyle}
        >
          <div className={styles.track} aria-hidden="true" data-arrived={newest !== null} data-end={endReady} />
          {marks.map(position => {
            const end = position === 'end';
            const arrived = end ? endReady : received.has(position);
            const interrupted = cutShort && position === newest;
            const { label, authored } = end ? { label: endName, authored: false } : turnTitle(position);
            return <span key={position}
              className={styles.mark}
              data-run-mark={position}
              data-arrived={arrived}
              data-pending={pending === position}
              data-selected={selected === position}
              data-interrupted={interrupted}
              data-ai-generated={authored ? 'true' : undefined}
              aria-hidden="true"
              title={interrupted ? `${label}. The run stopped here.` : label}
              onClick={() => pick(position)}
            >
              <span className={styles.point}>{interrupted ? '!' : ''}</span>
              {end ? <span className={styles.endLabel}>{endName}</span>
                : (markCount < 100 || position % 10 === 0) && <span className={styles.number} data-run-number>{position}</span>}
              {report?.note?.turn === position && <span className={styles.note}>{report.note.words}</span>}
            </span>;
          })}
          {selectedIndex >= 0 && <span className={styles.ring} aria-hidden="true" data-end={atEnd} />}
        </div>
        <span className={styles.compactTurn} data-many={markCount > 8 || undefined} aria-hidden="true">
          {atEnd ? endName : onScreen > 0 ? `Turn ${onScreen} of ${total}` : 'Waiting for turn 1'}
        </span>
        {/* A screen reader hears each turn once, as it comes on screen, with its crisis; then the verdict. */}
        <span className="sr-only" aria-live="polite">{spoken.text}</span>
        <div className={styles.keys} data-watch-play-keys>
          {!atEnd && <button type="button" className={`${styles.key} ${styles.back}`} aria-label="Back" title="Back" disabled={!hasBack} onClick={() => step(-1, true)}>
            <span aria-hidden="true">‹</span><span className={styles.word}>Back</span>
          </button>}
          <button type="button" className={`${styles.key} ${styles.toggle}`} aria-label={playLabel} title={playLabel} aria-pressed={playing} disabled={atEnd && newest === null} onClick={toggle}>
            <span aria-hidden="true">{playing ? 'Ⅱ' : '▶'}</span><span className={atEnd ? styles.restart : styles.word}>{playLabel}</span>
          </button>
          {!atEnd && <button type="button" className={`${styles.key} ${styles.forward}`} aria-label="Forward" title="Forward" disabled={!hasForward} onClick={() => step(1, true)}>
            <span aria-hidden="true">›</span><span className={styles.word}>Forward</span>
          </button>}
          {showLatest && <button type="button" className={`${styles.key} ${styles.latest}`} aria-label={buttonLabel} title={buttonLabel} disabled={!canLatest} onClick={() => latest(true)}>
            <span aria-hidden="true">⇥</span>{canLatest && <span className={styles.unread} aria-hidden="true" />}<span className={styles.word}>{buttonLabel}</span>
          </button>}
          <div className={styles.speed}>
            <button type="button" ref={speedKey} className={styles.key} aria-label={`Speed, ${speed}x`} title={`Speed, ${speed}x`}
              aria-haspopup="menu" aria-expanded={speedOpen} aria-controls={speedOpen ? menuId : undefined} onClick={() => setSpeedOpen(!speedOpen)}>{speed}x</button>
            {speedOpen && <div className={styles.speedMenu} role="menu" id={menuId} ref={speedMenu}
              aria-label="Pace of the turns that have arrived" onKeyDown={onSpeedKey}
              onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setSpeedOpen(false); }}>
              <p aria-hidden="true">Pace of the turns that have arrived</p>
              {RUN_SPEEDS.map(option => <button key={option} type="button" role="menuitemradio"
                aria-checked={speed === option} tabIndex={-1} className={styles.key} onClick={() => {
                  sendEvent('watch_play', { key: SPEED_KEYS[option] });
                  playhead.setSpeed(option);
                  closeSpeed();
                }}>
                <span aria-hidden="true">{speed === option ? '✓' : ''}</span>{option}x
              </button>)}
            </div>}
          </div>
          {talk && <button type="button" className={`${styles.key} ${styles.talkKey}`} data-talk-key=""
            aria-label={TALK_NAME} title={TALK_NAME} aria-expanded={talk.open} aria-controls="tabpanel-chat"
            onClick={event => talk.toggle(event.currentTarget)}>
            <TalkGlyph /><span className={styles.word}>{TALK}</span>
          </button>}
          {focus && <button type="button" className={`${styles.key} ${styles.focusKey}`} data-focus-key=""
            aria-label={focus.on ? 'Exit focus' : 'Focus'} title={focus.on ? 'Exit focus (Escape)' : 'Focus: the run alone on the screen (F). Escape leaves it.'}
            onClick={focus.toggle}>
            <svg className={styles.focusGlyph} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
              <path d={focus.on ? 'M6 2v4H2M12 2v4h4M6 16v-4H2M12 16v-4h4' : 'M2 6V2h4M16 6V2h-4M2 12v4h4M16 12v4h-4'} />
            </svg>
            <span className={styles.word}>{focus.on ? 'Exit focus' : 'Focus'}</span>
          </button>}
        </div>
      </div>
    </div>
  );
}
