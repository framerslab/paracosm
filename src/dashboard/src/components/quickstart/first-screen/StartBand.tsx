/**
 * Start, the run line and the notice: the one filled key of the Run tab's
 * first screen, what the run it starts is, and who pays for it.
 *
 * The key says the run's length on its second line (and from 3 leaders its
 * size): about how many minutes on the host's keys, or whose keys on the
 * visitor's own key or a self-hosted server. Beside it the run line draws
 * the run's turns to its end word, Verdict for a pair and Report for 3 to
 * 300 leaders. The notice before a run on the host's keys says how many of
 * the day's free runs are left and when they reset, then what comes after
 * in one line; before a run on the visitor's key or a self-hosted server it
 * says whose keys the run uses, and from 3 leaders up the estimate of what
 * the run costs.
 *
 * One press starts the run. On the host's keys it reads the day's count
 * again first and posts nothing when none is left. The key is inactive from
 * the press until the page opens the run, saying each stage in words:
 * checking, writing the leaders a larger run needs, starting. An inactive
 * key has no fill, and its reason is written in or beside it. A request
 * that fails is said above the key in one sentence beside its mark (no
 * connection, a busy server, every run slot in use, or any other refusal),
 * and the key can then be pressed again. A visitor with a saved run of
 * their own has a link beside Start that replays it.
 *
 * With no free run left on the host's keys, as the count says or as a
 * refused press finds, two paragraphs take the notice's place: the reset
 * time with its zone beside a clock face whose hands show it, then what
 * the visitor can do. A filled key in Start's place replays the visitor's
 * last run, or the team's run of a pair when this browser has none, or
 * else the server's example run of the scenario (or of Mars Genesis), and
 * calls no model; with none of them, no filled key stands there. The link
 * to Settings' API key field is under it.
 *
 * A page a run key opened (`start=1`, onePress.ts) presses Start itself once
 * the band can act, whatever draft the brief keeps, and with no free run
 * left plays the scenario's saved run in Start's place; a run that does not
 * start is said on Watch, where the page shows. A run on the visitor's own
 * key or this server's keys waits for a yes on Watch unless the run key was
 * pressed in this tab, and a link whose scenario did not load starts none.
 *
 * A saved-run list that did not load is said in the key's place with a Try
 * again key.
 *
 * Before a pair, one optional question stands over the bar: who the visitor
 * thinks will win (WinnerPick.tsx). It is absent from three leaders up and
 * while no free run is left, and unseen until the page knows a run can start.
 *
 * The key's bar stays at the bottom edge of the view while its place in
 * the page is below the visible area, above the consent bar when that
 * shows. On the host's keys it carries the whole notice beside Start while
 * held (the day's count with its reset time, then what comes after), and
 * the notice in the page keeps its room unseen, so the count shows once; on
 * the visitor's key or a self-hosted server it carries the notice's first
 * sentence (whose keys the run uses). Once its place is reached it rests
 * there, beside the notice in the page; from the tablet width the resting
 * bar keeps the room those lines took, unseen, so the bar is the same
 * height held or resting and nothing after it moves. Neither state moves
 * the bar's place, so the two never trade places back and forth.
 *
 * This is Simulation's band. Its parts (the key, the run line, the bar that
 * is held, the notice and the at-limit view) are the Digital twin tab's as
 * well (digital-twin/TwinStartBand.tsx), so one key stands in one place on
 * both. Only the tab that shows holds its bar and counts its view.
 *
 * @module paracosm/dashboard/quickstart/first-screen/StartBand
 */
import type { BriefNext } from '../BriefCompiler';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react';
import { sizeBucket } from '../../../../../analytics/first-screen-events.js';
import { sendEvent, sendRunEvent } from '../../../analytics/send';
import { useScenarioContext, useScenarioLoad, useScenarioReady } from '../../../App';
import { studioRunAccepted } from '../../../analytics/studioRun';
import { createSettingsKeyHref } from '../../../tab-routing';
import { buildReplayHref } from '../../layout/LoadMenu.helpers';
import { estimateQuickstartCostUSD } from '../SeedInput.helpers';
import { useMediaQuery } from '../../viz/grid/useMediaQuery';
import { WordShape } from '../../shared/WordShape';
import {
  chosenLeaders,
  effectiveLaunch,
  effectiveTurns,
  keyProviderName,
  minutesForTurns,
  modelNames,
  payer,
  providerName,
  readLaunchSettings,
  safeLocalStorage,
  type EffectiveLaunch,
  type LaunchFailureInput,
  type LoadedRunOptions,
  type Payer,
} from './effectiveLaunch';
import {
  FAILURE_WORDS,
  atLimitChoice,
  classifyLaunchFailure,
  clockHands,
  formatResetTime,
  resetClockTime,
  type ClockTime,
  type LaunchFailureKind,
  type VisibleFailure,
} from './launchFailure';
import { BrokenLinkMark, WarningGlyph } from './marks';
import { pickNames, readPendingPick } from './runPick';
import { useOnline } from './useOnline';
import { limitScope, noFreeRunLeft, readLimitScope, useServerFacts, type LimitScope, type RateLimitState, type ServerFacts, type SessionRow } from './useServerFacts';
import {
  LINK_SCENARIO_MISSING,
  askOnePressConfirm,
  failOnePress,
  forgetOnePressAddress,
  forgetPressTime,
  onePressPick,
  playSavedRunInstead,
  pressedInThisTab,
  takeOnePress,
  takeOnePressConfirm,
  useOnePressStage,
  useSavedRun,
  type SavedRun,
} from './onePress';
import {
  ADD_KEY_IN_SETTINGS,
  CLEAR_DRAFT,
  COMPILE,
  COMPILING,
  GO_TO_BRIEF,
  GO_TO_DRAFT,
  HELD_LOADING,
  HELD_READING,
  LOAD,
  LOADING_IT,
  READING,
  YOUR_BRIEF,
  backTo,
  compilingExample,
  heldExample,
  heldNoCompile,
  heldReady,
  CHECKING_FREE_RUNS,
  NOTICE_COUNT_LOADING,
  NOTICE_COUNT_UNLIMITED,
  NOTICE_COUNT_UNAVAILABLE,
  NOTICE_SERVER,
  RUN_DID_NOT_START,
  RUN_END,
  SAVED_RUNS_NOT_LOADED,
  START,
  STARTING,
  START_WHEN_ONLINE,
  TRY_AGAIN,
  WATCH_LAST_RUN,
  WATCH_TEAM_RUN,
  YOU_ARE_OFFLINE,
  atLimitAfter,
  atLimitReset,
  estimateLine,
  heldDraft,
  noRunLeftWords,
  noticeAfter,
  noticeCount,
  noticeOwnKey,
  ownKeyPays,
  startSecondLine,
  startSpoken,
  teamRunLine,
  teamRunSpoken,
  trying as TRYING,
  writingLeaders,
} from './words';
import { RunLine } from './RunLine';
import { StartWords, WAITING_COUNT } from './StartWaiting';
import { WinnerPick } from './WinnerPick';
import styles from './StartBand.module.scss';

export { RunLine };

/** Starts the run: the launch the Run tab has always used, told to leave the first screen in view. */
export type StartRun = (size: number, opts: LoadedRunOptions) => Promise<void> | void;

/** How the visitor reached the visible Run input screen. */
export type RunEntry = 'direct' | 'from_landing' | 'from_tab';

/** The views of the first screen counted for one entry to Run. */
export interface RunImpressions {
  viewed: boolean;
  limitShown: boolean;
}

/** None counted yet: a new entry to Run. */
export function noRunImpressions(): RunImpressions {
  return { viewed: false, limitShown: false };
}

/** A brief that waits to be made a scenario, as the band shows it. */
export interface WaitingBrief {
  compiling: boolean;
  /** False while a link or PDF is read into an empty brief (or while a load clears it): there is no draft to clear. */
  hasDraft?: boolean;
  /** The picked example's name while the brief holds it untouched; null for the visitor's own draft. */
  example: string | null;
  next: BriefNext;
  onGo: () => void;
  onClear: () => void;
  /** Takes the next step: compiles the brief, or loads what it made. */
  onNext: () => void;
}

export interface StartBandProps {
  /** Null while another section is visible. */
  entry: RunEntry | null;
  /**
   * False while the Run tab shows its Digital twin tab and this screen is
   * hidden behind it: its view is counted once it shows, and once for each
   * entry to Run, not again on each return along the tab row.
   */
  shown?: boolean;
  /**
   * The views counted for this entry to Run, kept by the Run tab: the screen
   * a failed compile brings back counts none again. Without it the band
   * keeps its own, for as long as it is on the page.
   */
  impressions?: { current: RunImpressions };
  /** How many leaders the run takes. */
  size: number;
  onStart: StartRun;
  /** Told true from the press until the run opens or fails: the size is locked meanwhile. */
  onBusy?: (busy: boolean) => void;
  /**
   * A brief of 200 characters or more waits in Make or choose a scenario: the
   * visitor's draft, or an example they picked (`example`, its name). The key
   * takes the brief's next step in Start's place, with a link to the brief and
   * a key that clears it.
   */
  draft?: WaitingBrief | null;
  /**
   * A run key opened the page to start this scenario (onePress.ts): the band
   * presses Start itself once it can, held draft or not, and with no free
   * run left plays the scenario's saved run in its place.
   */
  onePress?: boolean;
}

/** What the key is doing between a press and the run's opening. */
type Stage = 'checking' | 'writing' | 'starting';
/** What the band shows; `running`, a digital twin whose answer is still out, is the Digital twin tab's alone. */
export type BandState = Stage | 'running' | 'ready' | 'waiting' | 'unloaded' | 'offline' | 'limit' | 'held';
/** The band's layout: phone from 320 px, narrow from 600, tablet from 768, desktop from 1,100, wide from 1,440. */
type Layout = 'phone' | 'narrow' | 'tablet' | 'desktop' | 'wide';

export function useLayout(): Layout {
  const narrow = useMediaQuery('(min-width: 600px)');
  const tablet = useMediaQuery('(min-width: 768px)');
  const desktop = useMediaQuery('(min-width: 1100px)');
  const wide = useMediaQuery('(min-width: 1440px)');
  return wide ? 'wide' : desktop ? 'desktop' : tablet ? 'tablet' : narrow ? 'narrow' : 'phone';
}

/** The id of the held sentence, which describes the held key. */
const HELD_WORDS_ID = 'start-held-words';

/** The key: Start over the run's length, or the words of what it waits for. */
export function StartKey({ state, launch, starts, writing = 0, waitingWords, step, describedBy = HELD_WORDS_ID, keyRef, onPress }: {
  state: BandState;
  launch: Pick<EffectiveLaunch, 'payer' | 'size' | 'turns'> | null;
  /** What it starts, as its spoken name says it: the scenario, or the digital twin of a subject. */
  starts: string;
  writing?: number;
  /** The words while the run it started is on its way, where they are not Starting, or while it waits, where a bar will not do. */
  waitingWords?: string;
  /** What a held key does in Start's place, and what it acts on; without it the key is inactive. */
  step?: { does: string; on: string } | null;
  /** The id of the sentence that says why a held key is inactive. */
  describedBy?: string;
  keyRef?: Ref<HTMLButtonElement>;
  onPress: () => void;
}) {
  if (state === 'held' && step) {
    return (
      <button ref={keyRef} type="button" className={styles.key} data-testid="start-key" data-step aria-describedby={describedBy} onClick={onPress}>
        <span className={styles.first} data-testid="start-first" data-read-exception="primary-key-label">{step.does}</span>{' '}
        <span className={styles.second} data-testid="start-second" data-read-exception="primary-key-label">{step.on}</span>
      </button>
    );
  }
  if (state === 'held') {
    // Held by a waiting draft, or by a twin with no names: no fill, and the sentence beside it says why.
    return (
      <button ref={keyRef} type="button" className={styles.key} data-testid="start-key" aria-disabled="true" aria-describedby={describedBy}>
        <span className={styles.words} data-testid="start-words">{waitingWords ?? START}</span>
      </button>
    );
  }
  if (state === 'ready' && launch) {
    const line = { who: launch.payer, size: launch.size, turns: launch.turns, minutes: minutesForTurns(launch.turns) };
    // The key is named from its content, so its name starts with the word it shows: one line a screen reader reads,
    // the scenario and the length in words it reads well, and the two lines drawn for the eye, hidden from it.
    return (
      <button ref={keyRef} type="button" className={styles.key} data-testid="start-key" onClick={onPress}>
        <span className="sr-only">{startSpoken({ ...line, scenario: starts })}</span>
        <span className={styles.first} data-testid="start-first" data-read-exception="primary-key-label" aria-hidden="true">{START}</span>
        <span className={styles.second} data-testid="start-second" data-read-exception="primary-key-label" aria-hidden="true">
          {startSecondLine(line)}
        </span>
      </button>
    );
  }
  if (state === 'waiting' && waitingWords === undefined) {
    // Nothing is said of the free runs before the count is in: the key's place is kept, and its name says why it is inactive.
    return (
      <button ref={keyRef} type="button" className={styles.key} data-testid="start-key" aria-disabled="true" aria-label={CHECKING_FREE_RUNS}>
        <StartWords />
      </button>
    );
  }
  const words = state === 'offline' ? YOU_ARE_OFFLINE
    : state === 'writing' ? writingLeaders(writing)
      : state === 'starting' || state === 'running' ? waitingWords ?? STARTING
        : state === 'unloaded' ? START
          : CHECKING_FREE_RUNS;
  return (
    <button ref={keyRef} type="button" className={styles.key} data-testid="start-key" aria-disabled="true">
      <span className={styles.words} data-testid="start-words">{words}</span>
    </button>
  );
}

/**
 * A small clock face with its hands set to the time the day's free runs
 * reset, in the visitor's own zone. It does not move. Hidden from a screen
 * reader: the sentence beside it says the time in words.
 */
export function ClockFace({ time }: { time: ClockTime }) {
  const hands = clockHands(time);
  const shown = `${String(time.hour).padStart(2, '0')}:${String(time.minute).padStart(2, '0')}`;
  return (
    <svg
      className={styles.clock}
      style={{ color: 'var(--text-1)' }}
      width="40"
      height="40"
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-glyph="clock"
      data-testid="reset-clock"
      data-time={shown}
    >
      <circle cx="20" cy="20" r="18" stroke="currentColor" strokeWidth="2" />
      {[0, 90, 180, 270].map((angle) => (
        <line key={angle} x1="20" y1="4" x2="20" y2="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" transform={`rotate(${angle} 20 20)`} />
      ))}
      <line data-hand="hour" x1="20" y1="20" x2="20" y2="11" stroke="currentColor" strokeWidth="3" strokeLinecap="round" transform={`rotate(${hands.hour} 20 20)`} />
      <line data-hand="minute" x1="20" y1="20" x2="20" y2="7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" transform={`rotate(${hands.minute} 20 20)`} />
      <circle cx="20" cy="20" r="2" fill="currentColor" />
    </svg>
  );
}

/** The address that replays a saved run on the Watch tab. */
const replayHref = (id: string): string => buildReplayHref(window.location.href, id);

/**
 * The filled key in Start's place at the limit: a link, since it opens the
 * run's replay, which calls no model. The visitor's own last run, or the
 * team's run over its scenario and turn count, named from its content.
 */
function ReplayKey({ choice }: { choice: { kind: 'own' | 'team'; row: SessionRow } }) {
  const countReplay = () => sendEvent('qs_no_run_left_action', { action: 'replay_last' });
  if (choice.kind === 'own') {
    return (
      <a className={`${styles.key} ${styles.replay}`} data-testid="replay-key" href={replayHref(choice.row.id)} onClick={countReplay}>
        <span className={styles.replayFirst} data-testid="replay-first" data-read-exception="primary-key-label">{WATCH_LAST_RUN}</span>
      </a>
    );
  }
  const about = { scenario: choice.row.scenarioName, turns: choice.row.turnCount };
  const second = teamRunLine(about);
  return (
    <a className={`${styles.key} ${styles.replay}`} data-testid="replay-key" href={replayHref(choice.row.id)} onClick={countReplay}>
      <span className="sr-only">{teamRunSpoken(about)}</span>
      <span className={styles.replayFirst} data-testid="replay-first" data-read-exception="primary-key-label" aria-hidden="true">{WATCH_TEAM_RUN}</span>
      {second && (
        <span className={styles.second} data-testid="replay-second" data-read-exception="primary-key-label" aria-hidden="true">{second}</span>
      )}
    </a>
  );
}

/** The host's count sentence, with the reset time when the server gave one. */
export function hostCountLine(rateLimit: RateLimitState): string {
  const { status, answer } = rateLimit;
  if (status === 'loading') return NOTICE_COUNT_LOADING;
  if (status === 'unlimited') return NOTICE_COUNT_UNLIMITED;
  if (status !== 'ready' || !answer) return NOTICE_COUNT_UNAVAILABLE;
  if (answer.scope === 'demo') return atLimitReset(formatResetTime(answer.resetAt) || undefined, answer.scope);
  return noticeCount({
    remaining: answer.remaining,
    limit: answer.limit,
    resetTime: formatResetTime(answer.resetAt) || undefined,
  });
}

/** What a tab's band says comes after the day's free runs, by whether a saved run is listed; null for nothing. */
type AfterWords = (hasSavedRun: boolean) => string | null;

/**
 * The notice on the host's keys, as its lines: the day's count with its
 * reset time when the server gave one, then what comes after the limit when
 * there is a limit or the count is unread. A line the server has not
 * answered for yet (`waits`, for both) is a bar as long as its words, so the
 * bar and the notice keep their height when they come.
 */
function hostNoticeLines(facts: ServerFacts, afterWords: AfterWords, waits = false): { count: ReactNode; after: ReactNode } {
  const { rateLimit, sessions } = facts;
  const countWaits = waits || rateLimit.status === 'loading';
  const listWaits = sessions.status === 'loading';
  const after = countWaits || rateLimit.status === 'ready' || rateLimit.status === 'error'
    ? afterWords(listWaits || sessions.rows.length > 0) : null;
  return {
    count: countWaits ? <WordShape words={WAITING_COUNT} /> : hostCountLine(rateLimit),
    after: after !== null && (countWaits || listWaits) ? <WordShape words={after} /> : after,
  };
}

/**
 * The notice in the page. On the host's keys: the day's count with its reset
 * time, then what comes after when there is a limit or the count is unread;
 * while the bar is held and carries the same lines beside Start, it keeps its
 * room unseen, so the count shows once. On the visitor's key or a
 * self-hosted server: whose keys the run uses, and the estimate where one is
 * owed.
 */
function StartNotice({ who, waits, estimate, facts, afterWords, keyProvider, inBar = false }: {
  who: Payer;
  /** True while the run, or whose keys it uses, is not known: the notice is drawn as bars. */
  waits: boolean;
  /** What the run is estimated to cost, off the host's keys; null where no figure is known. */
  estimate: string | null;
  facts: ServerFacts;
  afterWords: AfterWords;
  keyProvider?: string;
  /** True while the held bar carries the host's notice beside Start. */
  inBar?: boolean;
}) {
  const paragraph = (testId: string, words: ReactNode, status = false) => (
    <p className={styles.sentence} data-text="body" data-testid={testId} role={status ? 'status' : undefined}>{words}</p>
  );
  if (who === 'host') {
    const { count, after } = hostNoticeLines(facts, afterWords, waits);
    return (
      <div
        className={inBar ? `${styles.notice} ${styles.noticeInBar}` : styles.notice}
        data-testid="start-notice"
        data-in-bar={inBar ? 'true' : undefined}
      >
        {paragraph('notice-count', count, true)}
        {after && paragraph('notice-after', after)}
      </div>
    );
  }
  return (
    <div className={styles.notice} data-testid="start-notice">
      {paragraph('notice-pays', who === 'own' ? noticeOwnKey(keyProvider) : NOTICE_SERVER)}
      {estimate && paragraph('start-estimate', estimate)}
    </div>
  );
}

/** The nearest part above that scrolls its content up and down. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let above = el.parentElement; above; above = above.parentElement) {
    const flow = getComputedStyle(above).overflowY;
    if (flow === 'auto' || flow === 'scroll') return above;
  }
  return null;
}

/**
 * Whether the bar is held at the view's bottom edge (its place in the page
 * is below the visible area) or rests in its place. Also keeps the bar
 * above the consent bar while that shows, and the view's bottom scroll
 * padding equal to what the bars cover, so no control reached by keyboard
 * is under either. Run's two tabs share the view that scrolls: the band of the
 * tab that is hidden measures nothing and sets nothing on it.
 */
export function useHeldBar(layout: Layout, limited: boolean, shown = true) {
  const bar = useRef<HTMLDivElement | null>(null);
  const place = useRef<HTMLSpanElement | null>(null);
  const lines = useRef<HTMLDivElement | null>(null);
  const [held, setHeld] = useState(true);
  const measure = useRef<() => void>(() => {});

  useLayoutEffect(() => {
    const barEl = bar.current;
    const placeEl = place.current;
    if (!shown || !barEl || !placeEl) return undefined;
    const scroller = scrollerOf(barEl);
    const screen = barEl.closest<HTMLElement>('[data-run-screen]');
    let frame = 0;
    let consentWatched: Element | null = null;
    const sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => schedule());

    const run = () => {
      frame = 0;
      const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
      const foot = view.bottom;
      const consent = document.getElementById('pcc');
      if (consent && consent !== consentWatched) {
        consentWatched = consent;
        sizes?.observe(consent);
      }
      const consentBox = consent ? consent.getBoundingClientRect() : null;
      const covered = consentBox && consentBox.height > 0 ? Math.max(0, Math.round(foot - consentBox.top)) : 0;
      // A consent bar that covers more than half the view leaves no room to stand above it: the bar keeps its place.
      const lift = covered > (foot - view.top) / 2 ? 0 : covered;
      // A held part stops at the view's own bottom padding: taken back, so no strip of the page passes under the bar.
      const padding = scroller ? parseFloat(getComputedStyle(scroller).paddingBottom) || 0 : 0;
      barEl.style.setProperty('--start-lift', `${lift - padding}px`);
      const height = barEl.offsetHeight;
      setHeld(placeEl.getBoundingClientRect().top + height > foot - lift + 1);
      // The two lines over the key on a phone stand above the bar's own box.
      const over = lines.current && getComputedStyle(lines.current).position === 'absolute' ? lines.current.offsetHeight : 0;
      if (scroller) scroller.style.scrollPaddingBottom = `${height + over + lift}px`;
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(run);
    }
    measure.current = run;
    run();

    scroller?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    sizes?.observe(barEl);
    if (screen) sizes?.observe(screen);
    if (scroller) sizes?.observe(scroller);
    // The consent bar is added to the page a moment after it loads.
    const added = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => schedule());
    added?.observe(document.body, { childList: true });

    return () => {
      if (frame) cancelAnimationFrame(frame);
      scroller?.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      sizes?.disconnect();
      added?.disconnect();
      if (scroller) scroller.style.scrollPaddingBottom = '';
      measure.current = () => {};
    };
    // The bar is another part of the page at each layout, and while no free run is left.
  }, [layout, limited, shown]);

  // The lines show and go with the bar's state; what they cover is measured again.
  useLayoutEffect(() => {
    measure.current();
  }, [held]);

  return { bar, place, lines, held };
}

/** Counts the band's view once for an entry to Run, whichever of its tabs shows first: both bands share `kept`. */
export function useRunImpressions(entry: RunEntry | null, state: BandState, shown: boolean, kept?: { current: RunImpressions }) {
  const own = useRef<RunImpressions>(noRunImpressions());
  const counted = kept ?? own;

  useLayoutEffect(() => {
    if (entry === null) {
      counted.current = noRunImpressions();
      return;
    }
    // A screen the visitor cannot see is not a view: it counts once it shows.
    if (!shown) return;
    if (state !== 'ready' && state !== 'held' && state !== 'limit') return;
    if (state !== 'limit') counted.current.limitShown = false;

    const observe = () => {
      const page: Window & { paracosmConsent?: { ready?: boolean } } = window;
      if (page.paracosmConsent?.ready !== true) return;
      if (!counted.current.viewed) {
        counted.current.viewed = true;
        sendEvent('qs_view', { state: state === 'limit' ? 'no_run_left' : 'ready', entry });
      }
      if (state === 'limit' && !counted.current.limitShown) {
        counted.current.limitShown = true;
        sendEvent('qs_no_run_left_view', {});
        sendRunEvent('daily_limit_reached', 0);
      }
    };
    window.addEventListener('paracosm:consent-ready', observe);
    observe();
    return () => window.removeEventListener('paracosm:consent-ready', observe);
  }, [entry, state, shown, counted]);
}

function launchFailureReason(failure: LaunchFailureInput, kind: LaunchFailureKind, who: Payer) {
  if (kind === 'limit' && who === 'host') return readLimitScope(failure.body?.scope) === 'demo' ? 'demo_limit' : 'no_run_left';
  if (kind === 'busy' || kind === 'slots') return 'capacity';
  if (kind === 'offline') return 'network';
  if (who === 'own' && (failure.status === 401 || failure.status === 403)) return 'key_refused';
  return 'other';
}

/** A saved run the server offers, as the team's run key names it. */
function savedRunRow(run: SavedRun): SessionRow {
  return { id: run.id, createdAt: run.createdAt ?? 0, eventCount: 0, scenarioId: run.scenarioId, scenarioName: run.scenarioName, turnCount: run.turns };
}

/** Said above the inactive key while the page is offline. */
export function OfflineLine() {
  return (
    <p className={styles.problem} data-testid="start-offline" aria-live="polite" data-text="body">
      <BrokenLinkMark className={styles.problemMark} />
      <span>{START_WHEN_ONLINE}</span>
    </p>
  );
}

/** Said above Start when a run did not start, in one sentence beside its mark. */
export function FailureLine({ offline, words }: { offline: boolean; words: string }) {
  return (
    <p className={styles.problem} data-testid="start-failure" role="alert" data-text="body">
      {offline ? <BrokenLinkMark className={styles.problemMark} /> : <WarningGlyph className={styles.problemMark} />}
      <span>{words}</span>
    </p>
  );
}

/** The refs and the state of a band's bar, as {@link useHeldBar} gives them. */
export type HeldBar = ReturnType<typeof useHeldBar>;

/**
 * The band while no free run is left: when the runs come back beside a clock
 * face, what can be done until then, and in Start's place the saved run that
 * plays with no model call. `idleKeys`, a tab's own inactive Start and the key
 * beside it, stand there where no saved run does; `wordsId` is the id of the
 * sentence that says none is left, which describes that Start.
 */
export function LimitBand({ layout, hold, afterWords, link, idleKeys, wordsId }: {
  layout: Layout;
  hold: HeldBar;
  /** The second paragraph, by whether a saved run can be replayed; null leaves it out. */
  afterWords: AfterWords;
  /** The link under the replay key. */
  link: { href: string; words: string; testId: string; onClick?: () => void };
  idleKeys?: ReactNode;
  wordsId?: string;
}) {
  const scenario = useScenarioContext();
  const facts = useServerFacts();
  const { rateLimit, sessions } = facts;
  const { bar, place, lines, held } = hold;
  const [trying, setTrying] = useState(false);
  const choice = sessions.status === 'ready' ? atLimitChoice(sessions.rows) : { kind: 'neither' as const };
  // With neither a run of this browser's nor the team's: the server's example run of the scenario, or of Mars Genesis.
  const example = useSavedRun(scenario.id, sessions.status === 'ready' && choice.kind === 'neither');
  const limitChoice = choice.kind !== 'neither' ? choice : example.chosen ? { kind: 'team' as const, row: savedRunRow(example.chosen.run) } : null;
  // The saved-run list, or the server's example runs it falls back to, did not load: said with Try again.
  const savedRunsFailed = sessions.status === 'error' || (sessions.status === 'ready' && choice.kind === 'neither' && example.failed);
  // The reset time as the server last said it; none when the count could not be read again.
  const resetAt = rateLimit.status === 'ready' ? rateLimit.answer?.resetAt : undefined;
  const time = resetAt === undefined ? undefined : formatResetTime(resetAt) || undefined;
  const clock = resetAt !== undefined && time ? resetClockTime(resetAt) : null;
  const reset = atLimitReset(time, limitScope(facts));
  const after = afterWords(sessions.status === 'ready' && (sessions.rows.length > 0 || limitChoice !== null));
  const retry = () => {
    if (trying) return;
    if (sessions.status !== 'error') {
      example.retry();
      return;
    }
    setTrying(true);
    void sessions.refresh().finally(() => setTrying(false));
  };
  return (
    <div className={idleKeys ? `${styles.band} ${styles.twoKeys}` : styles.band} data-testid="start-band" data-state="limit" data-layout={layout}>
      <div className={styles.limit} data-testid="at-limit">
        <div className={styles.resetRow}>
          {clock && <ClockFace time={clock} />}
          <p id={wordsId} className={styles.sentence} data-text="body" data-testid="at-limit-reset" role="status">{reset}</p>
        </div>
        {after && <p className={styles.sentence} data-text="body" data-testid="at-limit-after">{after}</p>}
      </div>
      <span ref={place} className={styles.place} aria-hidden="true" data-testid="start-band-place" />
      <div ref={bar} className={styles.bar} data-testid="start-bar" data-stuck={held ? 'true' : 'false'}>
        {held && (
          <div ref={lines} className={`${styles.lines} ${styles.over}`} data-testid="start-bar-lines">
            <p>{reset}</p>
          </div>
        )}
        <div className={styles.limitKeys}>
          {savedRunsFailed
            ? (
              <div className={styles.problem} data-testid="sessions-failed">
                <BrokenLinkMark className={styles.problemMark} />
                <span className={styles.problemWords} role="status">{SAVED_RUNS_NOT_LOADED}</span>
                <button
                  type="button"
                  className={styles.tryAgain}
                  onClick={retry}
                  aria-disabled={trying ? 'true' : undefined}
                >
                  {trying ? TRYING : TRY_AGAIN}
                </button>
              </div>
            )
            : limitChoice ? <ReplayKey choice={limitChoice} />
              : idleKeys && <div className={styles.row} data-row="start row">{idleKeys}</div>}
          <a className={styles.textLink} data-testid={link.testId} href={link.href} onClick={link.onClick}>
            {link.words}
          </a>
        </div>
      </div>
    </div>
  );
}

/**
 * The band while a run can start, or while it waits: the notice, the run
 * line, and the bar that stays in view with the key. One layout for both of
 * Run's tabs; a tab with a second key beside Start (`besideKey`) gives the
 * run line a row of its own below the desktop's width.
 */
export function BandView({ state, layout, hold, known, who, facts, afterWords, keyProvider, estimate = null, runLine, problem, startKey, besideKey, over, below }: {
  state: BandState;
  layout: Layout;
  hold: HeldBar;
  /** False until the page knows the run and whose keys it uses: the notice is drawn as bars while the band waits for them, and not at all otherwise. */
  known: boolean;
  who: Payer;
  facts: ServerFacts;
  afterWords: AfterWords;
  keyProvider?: string;
  /** What the run is estimated to cost, off the host's keys; null where no figure is known. */
  estimate?: string | null;
  runLine: ReactNode;
  /** What is wrong, or what the key waits for, in the bar above it. */
  problem: ReactNode;
  startKey: ReactNode;
  besideKey?: ReactNode;
  /** What stands directly over the bar: a pair's optional question. */
  over?: ReactNode;
  below?: ReactNode;
}) {
  const { bar, place, lines, held } = hold;
  // Settings that did not load are asked for again by themselves, and until then no notice stands for them.
  const waits = !known && state === 'waiting' && facts.adminConfig.status !== 'error';
  // While the server has not said whose keys a run uses, the notice waits in the host's words, the longest it has.
  const payerNamed = who === 'host' || (waits && who === 'server' && facts.adminConfig.status === 'loading') ? 'host' : who;
  // The held bar's lines: on the host's keys the whole notice (the day's count with its reset time, then what
  // comes after), or whose keys the run uses.
  const hostLines = (known || waits) && payerNamed === 'host' ? hostNoticeLines(facts, afterWords, waits) : null;
  const barLines: ReactNode[] | null = !known && !waits
    ? null
    : hostLines
      ? [hostLines.count, ...(hostLines.after ? [hostLines.after] : [])]
      : [payerNamed === 'own' ? ownKeyPays(keyProvider) : NOTICE_SERVER];

  const lineInBar = (layout === 'narrow' && !besideKey) || layout === 'desktop' || layout === 'wide';
  const noticeAfterBar = layout === 'desktop' || layout === 'wide';
  const linesOver = layout === 'phone' || layout === 'narrow';
  const barWords = barLines && !problem ? barLines : null;

  // Held, the bar carries the notice beside Start before any scroll: on the host's keys the whole notice, otherwise whose keys the run uses.
  const heldLines = held && barWords
    ? (
      <div
        ref={lines}
        className={linesOver ? `${styles.lines} ${styles.over}` : styles.lines}
        data-testid="start-bar-lines"
      >
        {barWords.map((line, i) => (
          <p key={i} data-testid={hostLines ? (i === 0 ? 'bar-count' : 'bar-after') : undefined} role={hostLines && i === 0 ? 'status' : undefined}>{line}</p>
        ))}
      </div>
    )
    : null;
  // Resting, a bar whose lines stand in its row keeps their room unseen and unread, so the bar is one height held
  // or resting and nothing after it moves when it comes to rest.
  const restingRoom = !held && barWords && !linesOver
    ? (
      <div className={`${styles.lines} ${styles.room}`} aria-hidden="true" data-testid="start-bar-room">
        {barWords.map((line, i) => <p key={i}>{line}</p>)}
      </div>
    )
    : null;
  const wordsBeside = heldLines ?? restingRoom;
  // While the held bar carries the host's notice, the notice in the page keeps its room unseen: the count shows once.
  const notice = known || waits
    ? <StartNotice who={payerNamed} waits={waits} estimate={estimate} facts={facts} afterWords={afterWords} keyProvider={keyProvider} inBar={heldLines !== null && hostLines !== null} />
    : null;

  return (
    <div className={besideKey ? `${styles.band} ${styles.twoKeys}` : styles.band} data-testid="start-band" data-state={state} data-layout={layout}>
      {!noticeAfterBar && notice}
      {!lineInBar && runLine}
      {over}
      <span ref={place} className={styles.place} aria-hidden="true" data-testid="start-band-place" />
      <div ref={bar} className={styles.bar} data-testid="start-bar" data-stuck={held ? 'true' : 'false'}>
        {linesOver && heldLines}
        {problem}
        <div className={styles.row} data-row="start row">
          {startKey}
          {besideKey}
          {lineInBar && layout === 'narrow' && runLine}
          {layout === 'desktop' && (
            <div className={styles.beside}>
              {runLine}
              {wordsBeside}
            </div>
          )}
          {layout === 'wide' && runLine}
          {(layout === 'tablet' || layout === 'wide') && <div className={styles.side}>{wordsBeside}</div>}
        </div>
      </div>
      {noticeAfterBar && notice}
      {below}
    </div>
  );
}

export function StartBand({ entry, shown = true, impressions, size, onStart, onBusy, draft = null, onePress = false }: StartBandProps) {
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const { failed } = useScenarioLoad();
  const facts = useServerFacts();
  const online = useOnline();
  const layout = useLayout();
  const [stage, setStage] = useState<Stage | null>(null);
  const [writing, setWriting] = useState(0);
  const [failure, setFailure] = useState<VisibleFailure | null>(null);
  const pressed = useRef(false);

  // Read on each render: the Settings tab may have saved a key since.
  const settings = readLaunchSettings(safeLocalStorage());
  const who = payer(facts, settings.overrides);
  // Whose keys a run uses is known once the visitor holds a key or the server has said whether it is the hosted demo.
  // A read of the settings that failed leaves that unknown: the band waits, as the scenario line's figures do, while
  // the page asks again, and never says a run on the host's keys is one on this server's.
  const payerKnown = who === 'own' || facts.adminConfig.status === 'ready';
  const launch = ready && payerKnown ? effectiveLaunch(facts, scenario, settings, size, who) : null;
  const { rateLimit } = facts;
  const noneLeft = who === 'host' && noFreeRunLeft(facts);
  const hold = useHeldBar(layout, stage === null && online && launch !== null && noneLeft, shown);

  const state: BandState = stage
    ?? (!online ? 'offline'
      : !launch ? (failed && !ready ? 'unloaded' : 'waiting')
        : who === 'host' && rateLimit.status === 'loading' ? 'waiting'
          : noneLeft ? 'limit'
            : draft ? 'held'
              : 'ready');

  useRunImpressions(entry, state, shown, impressions);

  // A press is over once the band can be pressed again.
  useEffect(() => {
    if (stage === null) pressed.current = false;
  }, [stage]);

  // With no free run left, a run key's press plays the scenario's saved run: none left is said only when there is none.
  // `met` is the limit a press has just been told of; without it, the one the page holds.
  const savedRunInstead = (met: { resetAt?: number; scope?: LimitScope } = { resetAt: rateLimit.status === 'ready' ? rateLimit.answer?.resetAt : undefined, scope: limitScope(facts) }) => {
    const time = met.resetAt === undefined ? undefined : formatResetTime(met.resetAt) || undefined;
    void playSavedRunInstead({ id: scenario.id, scope: met.scope }, noRunLeftWords(time, met.scope));
  };

  const press = async (forKey = false) => {
    if (pressed.current || !(state === 'ready' || forKey && state === 'held') || !launch) return;
    pressed.current = true;
    // A Start pressed on the Run tab is no home page run key's: its first turn is timed from no press.
    if (!forKey) forgetPressTime();
    const started = performance.now();
    const bucket = sizeBucket(launch.size);
    const picked = launch.size === 2 && readPendingPick(scenario.id) !== null ? 'yes' : 'no';
    if (bucket !== null) sendEvent('qs_start', { picked, key: who, size: bucket });
    // The press, by the Run tab it was made on and the payer the notice above the key names.
    sendEvent('mk_start', { tab: 'simulation', key: who });
    setFailure(null);
    const outcome: { accepted: boolean; failure: LaunchFailureInput | null } = { accepted: false, failure: null };
    // The reset time of the count this press acts on, kept with a refusal at the day's limit.
    let dayResetAt = rateLimit.status === 'ready' ? rateLimit.answer?.resetAt : undefined;
    try {
      // From here until the run opens or fails, the screen holds as it is: the body posted is this scenario at this size.
      onBusy?.(true);
      let body = launch.body;
      if (who === 'host') {
        // The count may have been spent since the page read it: read it again, and post nothing when none is left.
        setStage('checking');
        const fresh = await rateLimit.refresh();
        if (fresh.status === 'ready') dayResetAt = fresh.answer?.resetAt;
        if (fresh.status === 'ready' && fresh.answer?.remaining === 0) {
          sendEvent('run_failed', { reason: fresh.answer.scope === 'demo' ? 'demo_limit' : 'no_run_left' });
          sendRunEvent('simulation_failed', performance.now() - started);
          setStage(null);
          onBusy?.(false);
          if (forKey) savedRunInstead(fresh.answer);
          return;
        }
        if (fresh.status === 'ready') {
          const turns = effectiveTurns({ ...facts, rateLimit: { ...rateLimit, ...fresh } }, scenario, settings, who);
          body = { ...body, turns };
        }
      }
      if (!launch.body.actors) {
        setWriting(size);
        setStage('writing');
      } else {
        setStage('starting');
      }
      await onStart(size, {
        body,
        onStage: (next, count) => {
          if (next === 'writing') setWriting(count ?? size);
          setStage(next);
        },
        onFailure: (f) => { outcome.failure = f; },
        onAccepted: () => {
          if (outcome.accepted) return;
          outcome.accepted = true;
          if (who !== 'server') sendEvent('run_started', { key: who });
          sendRunEvent('simulation_started', performance.now() - started);
          studioRunAccepted(scenario.id, who);
        },
      });
    } catch {
      outcome.failure = { networkError: true };
    }
    if (outcome.failure && !outcome.accepted) {
      const { kind } = classifyLaunchFailure({ ...outcome.failure, online: navigator.onLine });
      const reason = launchFailureReason(outcome.failure, kind, who);
      sendEvent('run_failed', { reason });
      sendRunEvent('simulation_failed', performance.now() - started);
      const visible: VisibleFailure | null = kind === 'limit' && who === 'host' ? null
        : reason === 'key_refused' ? 'key_refused' : kind === 'limit' ? 'other' : kind;
      if (visible === null) {
        // The day's limit was met since the count was read: say it as the limit, with the reset time read again.
        // The refusal names when the day's count resets; a server that leaves it out leaves the count read before the press.
        const named = outcome.failure.body?.resetAt;
        const resetAt = typeof named === 'number' && Number.isInteger(named) && named > 0 ? named : dayResetAt;
        const scope = readLimitScope(outcome.failure.body?.scope);
        facts.markLimitMet(resetAt, scope);
        void rateLimit.refresh();
        if (forKey) savedRunInstead({ resetAt, scope });
      } else {
        setFailure(visible);
        if (forKey) void failOnePress(scenario.id, FAILURE_WORDS[visible]);
      }
      setStage(null);
      onBusy?.(false);
    }
    // With no failure the page is on its way to the run: the key stays as it is until the page leaves.
  };

  // A run key's press: once the band can act, it presses Start, or with no free run left plays the saved run.
  // A scenario that did not load, or a page offline, is said on Watch. A run on the visitor's own key or this
  // server's keys from an address alone waits for the visitor's yes on Watch, then starts.
  const pressStage = useOnePressStage();
  useEffect(() => {
    if (!onePress) return;
    // The visitor's yes waits until Start can act (back online, say), then starts the run once.
    if ((state === 'ready' || state === 'held') && takeOnePressConfirm('start')) {
      void press(true);
      return;
    }
    if (state === 'ready' || state === 'held') {
      if (!takeOnePress()) return;
      const picked = onePressPick();
      if (picked !== null && picked !== scenario.id) {
        void failOnePress(scenario.id, LINK_SCENARIO_MISSING);
        return;
      }
      if (who !== 'host' && !pressedInThisTab()) {
        askOnePressConfirm('start', who);
        return;
      }
      // A reload while the run opens starts no second one.
      forgetOnePressAddress();
      void press(true);
    } else if (state === 'limit') {
      if (takeOnePress()) savedRunInstead();
    } else if (state === 'unloaded' || state === 'offline') {
      if (takeOnePress()) void failOnePress(scenario.id, state === 'offline' ? START_WHEN_ONLINE : RUN_DID_NOT_START);
    }
    // Acts on the band's state alone: each press and saved run reads the render it is called from.
  }, [onePress, state, pressStage]); // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'limit') {
    return (
      <LimitBand layout={layout} hold={hold} afterWords={atLimitAfter} link={{
        href: createSettingsKeyHref(window.location.href),
        words: ADD_KEY_IN_SETTINGS,
        testId: 'add-key-link',
        onClick: () => sendEvent('qs_no_run_left_action', { action: 'add_key' }),
      }} />
    );
  }

  const waitingDrawn = state === 'waiting' || state === 'unloaded' || state === 'checking' || state === 'writing' || state === 'starting' || state === 'held';
  const { sessions } = facts;
  const choice = sessions.status === 'ready' ? atLimitChoice(sessions.rows) : { kind: 'neither' as const };

  // What is wrong, said in the bar above the key: the page is offline, or the run did not start.
  let problem: ReactNode = null;
  if (state === 'offline') {
    problem = <OfflineLine />;
  } else if (state === 'held' && draft) {
    const keys = draft;
    const hasDraft = keys.hasDraft !== false;
    problem = (
      <div className={styles.held} data-testid="start-held">
        <p className={styles.heldWords} id={HELD_WORDS_ID} role="status">{keys.compiling
          ? keys.example ? compilingExample(keys.example)
            : `Compiling your brief. Load the new scenario when it is ready, or clear the brief to start ${scenario.labels.name}.`
          : keys.next.busy === 'reading' ? HELD_READING
            : keys.next.busy === 'loading' ? HELD_LOADING
              : keys.next.does === 'load' ? heldReady(keys.next.name)
                : keys.next.does === 'none' ? heldNoCompile(scenario.labels.name)
                  : keys.example ? heldExample(keys.example, scenario.labels.name) : heldDraft(scenario.labels.name)}</p>
        <div className={styles.heldKeys}>
          <a
            className={styles.textLink}
            href="#quickstart-seed-field"
            onClick={(event) => {
              event.preventDefault();
              keys.onGo();
            }}
          >
            {keys.example || !hasDraft ? GO_TO_BRIEF : GO_TO_DRAFT}
          </a>
          {hasDraft && (
            <button type="button" className={styles.clearDraft} disabled={keys.compiling || Boolean(keys.next.busy)} onClick={keys.onClear}>{keys.example ? backTo(scenario.labels.name) : CLEAR_DRAFT}</button>
          )}
        </div>
      </div>
    );
  } else if (failure && state === 'ready') {
    problem = <FailureLine offline={failure === 'offline'} words={FAILURE_WORDS[failure]} />;
  }

  // With a free run left, a visitor with a saved run of their own can replay it from beside Start.
  const lastRun = state === 'ready' && who === 'host' && choice.kind === 'own'
    ? (
      <p className={styles.lastRun}>
        <a className={styles.textLink} data-testid="last-run-link" href={replayHref(choice.row.id)}>{WATCH_LAST_RUN}</a>
      </p>
    )
    : null;

  const estimate = launch && who !== 'host' && (launch.size > 2 || who === 'own')
    ? estimateLine({
      who,
      usd: estimateQuickstartCostUSD(launch.size).toFixed(2),
      provider: launch.provider ? providerName(launch.provider) : undefined,
      models: launch.models ? modelNames(launch.models) : undefined,
    })
    : null;

  // While a brief waits, the key takes its next step: there is always one press that goes on.
  const step = !draft || draft.compiling || draft.next.busy || draft.next.does === 'none' ? null
    : draft.next.does === 'load' ? { does: LOAD, on: draft.next.name } : { does: COMPILE, on: draft.example ?? YOUR_BRIEF };

  return (
    <BandView
      state={state}
      layout={layout}
      hold={hold}
      known={launch !== null}
      who={who}
      facts={facts}
      afterWords={noticeAfter}
      keyProvider={who === 'own' ? keyProviderName(settings) : undefined}
      estimate={estimate}
      runLine={(
        <RunLine
          turns={launch ? launch.turns : null}
          // Whose keys the run uses decides its size: a run on the host's is a pair, whatever the address asks for.
          end={!payerKnown ? null : size > 2 ? RUN_END.report : RUN_END.verdict}
          outline={waitingDrawn}
        />
      )}
      problem={problem}
      startKey={(
        <StartKey
          state={state}
          launch={launch}
          starts={scenario.labels.name}
          writing={writing}
          // Settings that did not load leave the wait long, so the key says what it waits for.
          waitingWords={state === 'waiting' && facts.adminConfig.status === 'error' ? CHECKING_FREE_RUNS
            : state !== 'held' || !draft ? undefined
            : draft.compiling ? COMPILING : draft.next.busy === 'loading' ? LOADING_IT : draft.next.busy === 'reading' ? READING : undefined}
          step={step}
          onPress={() => { if (state === 'held') draft?.onNext(); else void press(); }}
        />
      )}
      // A pair's optional question, directly over Start: it changes nothing in the run, and Start sends none of it.
      // While the band waits it keeps its room unseen: a day with no free run left asks nobody, so no key shows and then goes.
      over={(ready || state === 'waiting') && size === 2
        ? <WinnerPick key={scenario.id} waiting={state === 'waiting'} locked={stage !== null} scenarioId={scenario.id}
          names={pickNames(scenario, chosenLeaders(scenario.id, settings))} />
        : null}
      below={lastRun}
    />
  );
}
