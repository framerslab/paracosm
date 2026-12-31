/**
 * Replay-mode banners that sit above the TopBar when ?replay=<id> is
 * active: one when the session exists (REPLAYING SAVED DEMO) and one
 * when it's gone (REPLAY NOT FOUND). Both offer an exit back to live
 * mode.
 *
 * The active banner is INFO, not error. Earlier versions reused the
 * rust accent (`var(--accent)`) for the background, which made the
 * banner read as a warning even though it just announces "you're
 * watching a cached run". The palette here uses the elevated-surface
 * neutral background and AA-compliant token colors for muted text.
 */
import * as React from 'react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useScenarioContext, useScenarioReady } from '../../App';
import { savedSessions, type StoredSessionMeta } from '../../hooks/useSessions';
import { createSettingsKeyHref } from '../../tab-routing';
import { within } from '../../within';
import { formatResetTime } from '../quickstart/first-screen/launchFailure';
import { forgetInstead } from '../quickstart/first-screen/insteadAddress';
import { readInstead, savedRunInsteadWords } from '../quickstart/first-screen/onePress';
import type { PairResultWords } from './VerdictBanner';
import { useServerFactsIfProvided } from '../quickstart/first-screen/useServerFacts';
import { ADD_KEY_IN_SETTINGS } from '../quickstart/first-screen/words';
import { WordShape } from '../shared/WordShape';
import { twinWords } from '../digital-twin/keptTwin';
import { LEAVE_REPLAY, SAVED_RUN_INSTEAD_LIKE, SAVED_RUN_NAME_LIKE, SAVED_RUN_SCENARIO_LIKE } from './SavedRunLinePlaceholder';
import { runActionsAnchor } from './TopBar';
import styles from './ReplayBanner.module.scss';
import watchStyles from '../sim/SimView.module.scss';

void React; // dashboard SSR tests run without the automatic JSX runtime

/** How the line over a saved run stands: open, or taken away by its Minimize or its Close key. */
export type ReplayLineShown = 'open' | 'minimized' | 'closed';

interface ReplayBannerProps {
  replaySessionId: string;
  watch?: boolean;
  /**
   * How the line stands, from `useReplayLine`. Minimized and closed, the line
   * leaves nothing in its place: the header's run actions menu holds Show the
   * replay line and Leave the replay while it is away.
   */
  shown?: ReplayLineShown;
  /** Called with `minimized` or `closed` when the line's Minimize or Close key is pressed. */
  onShown?: (next: ReplayLineShown) => void;
  /**
   * On a phone the line is one row, "Saved run of <scenario>" with its keys
   * (#581, #594), and its full sentence opens from it in place.
   */
  compact?: boolean;
  /**
   * The run's result, which the one-row line names ("Saved run: Aria Chen
   * wins") and its opened part says in full, with a key to it on Watch when
   * `onSeeOnWatch` is set. The line stands in for the verdict's own line, and
   * a screen reader hears the result as it comes while the line is shown.
   */
  result?: PairResultWords & { onSeeOnWatch?: () => void } | null;
}

function formatTimestamp(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Render the actor roster as a compact label.
 * - 3+ actors → first `headLimit` names + "+N more" (e.g. "Aria, Maria,
 *   Atlas, Reyes, +5 more"). Keeps the banner one-line on big runs.
 * - Pair runs → "Aria vs Maria" (legacy leaderA / leaderB only).
 * - Solo or unknown → empty string (caller skips the slot).
 *
 * Exported for unit tests; also used inside ReplayBanner.
 */
export function formatRoster(
  meta: Pick<StoredSessionMeta, 'leaders' | 'leaderA' | 'leaderB'> | null | undefined,
  headLimit = 4,
): string {
  if (!meta) return '';
  const roster = meta.leaders;
  if (Array.isArray(roster) && roster.length >= 3) {
    if (roster.length <= headLimit) return roster.join(', ');
    const head = roster.slice(0, headLimit).join(', ');
    const rest = roster.length - headLimit;
    return `${head}, +${rest} more`;
  }
  if (meta.leaderA && meta.leaderB) return `${meta.leaderA} vs ${meta.leaderB}`;
  if (meta.leaderA) return meta.leaderA;
  if (meta.leaderB) return meta.leaderB;
  return '';
}

function lineStorageKey(replaySessionId: string): string {
  return `paracosm:replay-banner:${replaySessionId}`;
}

function storedLineShown(replaySessionId: string | null): ReplayLineShown {
  if (replaySessionId === null || typeof window === 'undefined') return 'open';
  // A saved run played in place of a run says so: an earlier visit's closed line does not hide that line.
  if (readInstead(window.location.href)) return 'open';
  try {
    const saved = sessionStorage.getItem(lineStorageKey(replaySessionId));
    if (saved === 'closed' || saved === 'minimized') return saved;
  } catch {
    // Session storage can be unavailable.
  }
  return 'open';
}

/**
 * How the line over the replay on screen stands, and the change to it. The
 * page holds it, so the line on any tab and the header's run actions menu
 * read the same state. A line minimized or closed stays so for that replay in
 * this session (`paracosm:replay-banner:<id>` in session storage); another
 * replay opens with its line shown.
 */
export function useReplayLine(replaySessionId: string | null): { shown: ReplayLineShown; change: (next: ReplayLineShown) => void } {
  const [state, setState] = useState(() => ({ id: replaySessionId, shown: storedLineShown(replaySessionId) }));
  // Another replay takes its own stored state in this same render, as React's
  // "adjusting state when a prop changes" pattern does: an effect would paint
  // one frame of the previous replay's line first.
  let now = state;
  if (state.id !== replaySessionId) {
    now = { id: replaySessionId, shown: storedLineShown(replaySessionId) };
    setState(now);
  }
  const change = useCallback((next: ReplayLineShown) => {
    if (replaySessionId === null) return;
    setState({ id: replaySessionId, shown: next });
    try {
      if (next === 'open') sessionStorage.removeItem(lineStorageKey(replaySessionId));
      else sessionStorage.setItem(lineStorageKey(replaySessionId), next);
    } catch {
      // The current view still responds when storage is unavailable.
    }
  }, [replaySessionId]);
  return { shown: now.shown, change };
}

/** Leaves the saved run for the live dashboard: the address drops the replay and what it held. */
export function leaveReplay(): void {
  const url = forgetInstead(new URL(window.location.href));
  for (const name of ['replay', 'watchTurn', 'watchPlay', 'watchPin']) url.searchParams.delete(name);
  window.history.pushState({}, '', url.toString());
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** The run the line named last: the line stands in Watch's panel and over every other tab, and says the same on each. */
let namedLast: { id: string; meta: StoredSessionMeta } | null = null;

/** What the page knows of a saved run before the server is asked: what this line last said of it, else its row in the saved-run list. */
function knownRun(replaySessionId: string): StoredSessionMeta | null {
  if (namedLast?.id === replaySessionId) return namedLast.meta;
  return savedSessions.getSnapshot().sessions.find(row => row.id === replaySessionId) ?? null;
}

/** Shown when the replay session was resolved and the stored event
 *  stream is playing back. Fetches /sessions/:id on mount so the
 *  banner can name which run is replaying instead of just saying
 *  "REPLAYING SAVED DEMO" — viewers were ending up on a replay with
 *  no idea which scenario / leaders / date they were watching. Until
 *  the run's name is known a quiet bar stands in its place, so the
 *  line has its height from the first frame and never changes one
 *  sentence for another. */
export function ReplayBanner(props: ReplayBannerProps) {
  return <ReplayBannerContent key={props.replaySessionId} {...props} />;
}

function ReplayBannerContent({
  replaySessionId, watch = false, shown = 'open', onShown, compact = false, result = null,
}: ReplayBannerProps) {
  // The compact row's full sentence, opened from the row.
  const [sentenceOpen, setSentenceOpen] = useState(false);
  const sentenceId = useId();
  // A saved run a run key played in place of a run, as the address says, read once.
  const [instead] = useState(() => (typeof window === 'undefined' ? null : readInstead(window.location.href)));
  // Minimize and Close take the line away whole, so focus goes to the key of the menu that shows it again.
  const moveFocus = useRef(false);
  const lastShown = useRef(shown);
  useLayoutEffect(() => {
    const was = lastShown.current;
    lastShown.current = shown;
    if (moveFocus.current) {
      moveFocus.current = false;
      if (shown !== 'open') runActionsAnchor()?.focus();
      return;
    }
    if (was === 'open' || shown !== 'open') return;
    // Shown again from the run actions menu. Before the replay has a run, that
    // menu's key leaves with the line's return, and the menu hands focus back
    // to a key no longer in the page: focus goes on to the line's Leave.
    const timer = window.setTimeout(() => {
      const now = document.activeElement;
      if (now === null || now === document.body) leaveKey.current?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [shown]);

  // The run line's element that has focus, kept while focus stays in the line. The compact row and the full
  // line trade the sentence's opener and Minimize as the window widens past a phone or narrows: when the element that had focus is one of those, focus goes on to Leave and not to the page (#581).
  const leaveKey = useRef<HTMLButtonElement>(null);
  const focused = useRef<Element | null>(null);
  const noteFocus = (event: React.FocusEvent) => { focused.current = event.target; };
  const noteBlur = (event: React.FocusEvent) => {
    const left = event.target;
    // An element taken out of the page while it has focus is not left by the person: that is the case kept.
    queueMicrotask(() => {
      if (left.isConnected && focused.current === left && !left.contains(document.activeElement)) focused.current = null;
    });
  };
  useLayoutEffect(() => {
    const was = focused.current;
    if (!was || was.isConnected) return;
    focused.current = null;
    const now = document.activeElement;
    if (now === null || now === document.body) leaveKey.current?.focus({ preventScroll: true });
  }, [compact]);

  const hide = (next: 'minimized' | 'closed') => {
    // The key pressed leaves the page with the line: that is not a key to hand focus on from.
    focused.current = null;
    moveFocus.current = true;
    onShown?.(next);
  };
  const [meta, setMeta] = useState<StoredSessionMeta | null>(() => knownRun(replaySessionId));
  // The server has not said yet what the run is. A read that fails ends the wait: the line then says only that a saved run is on.
  const [asking, setAsking] = useState(true);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await within(async signal => {
          const res = await fetch(`/sessions/${encodeURIComponent(replaySessionId)}`, { signal });
          return res.ok ? await res.json() as { meta?: StoredSessionMeta } : null;
        });
        if (cancelled || !data?.meta) return;
        namedLast = { id: replaySessionId, meta: data.meta };
        setMeta(data.meta);
      } catch {
        /* A network blip, or an answer that never comes, leaves meta as it is, and the line says what it knows. */
      } finally {
        if (!cancelled) setAsking(false);
      }
    })();
    return () => { cancelled = true; };
  }, [replaySessionId]);
  const nameWaits = meta === null && asking;

  // The result is said once, as it comes: the region stands empty until then. Watch says its own verdict.
  const resultNow = result?.onSeeOnWatch ? result.sentence : '';
  const [said, setSaid] = useState('');
  useEffect(() => { setSaid(resultNow); }, [resultNow]);
  const spoken = <span className="sr-only" role="status">{said}</span>;

  const leaveLabel = watch ? LEAVE_REPLAY.whole : 'EXIT REPLAY';
  // Minimized or closed, the line leaves no row behind: Show the replay line and Leave the replay stand in the
  // header's run actions menu, and the result is on Watch's verdict and in Reports.
  if (shown !== 'open') return null;

  const actions = (leaveClass: string) => (
    <div className={styles.actions}>
      <button type="button" className={leaveClass} onClick={leaveReplay}>{leaveLabel}</button>
      <button type="button" className={styles.bannerKey} aria-label="Minimize replay banner"
        onClick={() => hide('minimized')}>−</button>
      <button type="button" className={styles.bannerKey} aria-label="Close replay banner"
        onClick={() => hide('closed')}>×</button>
    </div>
  );

  if (watch) {
    // A digital twin's saved run is named as one, by its subject and its change in place of its one leader.
    const twin = meta?.kind === 'digital-twin';
    const saved = twin ? 'saved digital twin' : 'saved run';
    const roster = twin ? twinWords(meta?.twin ?? { subject: '', intervention: '' })
      : meta?.leaderA && meta.leaderB ? `${meta.leaderA} and ${meta.leaderB}` : formatRoster(meta);
    const label = roster && meta?.scenarioName
      ? `${roster} on ${meta.scenarioName}` : meta?.title ?? meta?.scenarioName ?? roster;
    const sentence = instead
      ? <SavedRunInsteadLine waits={nameWaits} scenario={meta?.scenarioName} asked={instead.asked} whatIf={instead.whatIf} scope={instead.scope} />
      : <p role="status" aria-atomic="true">
        Watching a {saved}{nameWaits ? <WordShape words={SAVED_RUN_NAME_LIKE} />
          : <>{label ? `: ${label}` : ''}{meta?.createdAt ? `, saved ${formatTimestamp(meta.createdAt)}` : ''}. No model is called.</>}
      </p>;
    const ofScenario = meta?.scenarioName ? ` of ${meta.scenarioName}` : '';
    // The compact line leads with what a saved run played in place of a run has to say, as a phone cuts its end:
    // that the typed what-if did not run when the press carried one, else that no free run is left. Once the run's
    // result can be told, its words take the scenario's place: a phone's row has room for one of the two.
    const why = instead && (instead.whatIf ? 'Your what-if did not run' : instead.scope === 'demo' ? 'Demo’s free runs used up' : 'No free run left');
    const line = why ? `${why}: a saved run${result ? `, ${result.short}` : ofScenario}`
      : result ? `Saved run: ${result.short}` : `${twin ? 'Saved digital twin' : 'Saved run'}${ofScenario}`;
    // One section for both looks. On a phone (`compact`) the line and its keys stand on one
    // row and the full sentence opens from the line; otherwise the sentence stands beside its keys. Leave and
    // Close keep their elements across the change, so a key that has focus keeps it, and keeps its action.
    return (
      <section className={watchStyles.runHead} data-compact={compact || undefined} aria-label="Run" onFocus={noteFocus} onBlur={noteBlur}>
        {spoken}
        <div className={compact ? styles.compactRow : watchStyles.savedRun}>
          {compact
            ? <button type="button" className={styles.compactLine} aria-expanded={sentenceOpen} aria-controls={sentenceId}
              // Folded, the sentence is still read with the line; open, it is read where it stands.
              aria-describedby={sentenceOpen ? undefined : sentenceId}
              onClick={() => setSentenceOpen(open => !open)}>{line}{nameWaits && !result && <WordShape words={SAVED_RUN_SCENARIO_LIKE} className={styles.compactWaits} />}</button>
            : sentence}
          <div className={styles.actions}>
            <button key="leave" ref={leaveKey} type="button" className={watchStyles.runKey}
              aria-label={compact ? leaveLabel : undefined} onClick={leaveReplay}>{compact ? LEAVE_REPLAY.short : leaveLabel}</button>
            {!compact && <button key="minimize" type="button" className={styles.bannerKey}
              aria-label="Minimize replay banner" onClick={() => hide('minimized')}>−</button>}
            <button key="close" type="button" className={styles.bannerKey} aria-label="Close replay banner"
              onClick={() => hide('closed')}>×</button>
          </div>
        </div>
        {compact && <div id={sentenceId} className={styles.compactSentence} hidden={!sentenceOpen}>
          {sentence}
          {result && <p>
            {result.sentence}
            {result.onSeeOnWatch && <>{' '}<button type="button" className={styles.seeResult} onClick={result.onSeeOnWatch}>See it on Watch</button>.</>}
          </p>}
        </div>}
      </section>
    );
  }

  const headline = meta?.title || meta?.scenarioName || 'saved run';
  const subline: string[] = [];
  if (meta) {
    if (meta.scenarioName) subline.push(meta.scenarioName);
    // Roster slot: "Aria, Maria, Atlas, Reyes, +5 more" for n>=3,
    // "Aria vs Maria" for pair runs, nothing when neither is known.
    // The +N-more cap keeps the banner one-line on a 30-actor run.
    const rosterLabel = formatRoster(meta);
    if (rosterLabel) subline.push(rosterLabel);
    if (typeof meta.turnCount === 'number' && meta.turnCount > 0) subline.push(`${meta.turnCount} turns`);
    if (typeof meta.eventCount === 'number' && meta.eventCount > 0) subline.push(`${meta.eventCount} events`);
    if (meta.createdAt) subline.push(formatTimestamp(meta.createdAt));
  }
  // Seed prompt teaser — first ~140 chars on its own line so the user
  // can see WHAT they prompted, not just "saved run · 292 events". Only
  // populated when the run came out of compile-from-seed.
  const seedTeaser = meta?.seedText
    ? meta.seedText.length > 140
      ? `${meta.seedText.slice(0, 140).trim()}…`
      : meta.seedText.trim()
    : null;
  return (
    <div className={styles.activeBanner}>
      <span role="status">
        <strong className={styles.activeBannerHeadline}>REPLAYING</strong>
        <span className={styles.activeBannerSubline}>· {headline}</span>
        {subline.length > 0 && (
          <span className={styles.activeBannerSubline}> · {subline.join(' · ')}</span>
        )}
        <span className={styles.activeBannerCacheTag}>· cached playback (no new LLM cost)</span>
        {seedTeaser && (
          <span className={styles.activeBannerSeed}>
            “{seedTeaser}”
          </span>
        )}
      </span>
      {actions(styles.exitButton)}
    </div>
  );
}

/**
 * The line over a saved run a run key played in place of a run (onePress.ts):
 * that no free run is left, or that the demo's are used up across every
 * address (`scope`, as the address says it), that the visitor's typed what-if did not run when
 * the press carried one, the run's scenario, the scenario asked for when
 * it is another and is the one the page holds (the address names it by id,
 * so it shows no words of its own), when free runs return, and the link to
 * Settings' API key field. While the run's scenario is on its way (`waits`) a
 * quiet bar as long as the sentence stands in its place.
 */
function SavedRunInsteadLine({ waits, scenario, asked, whatIf, scope }: { waits: boolean; scenario?: string; asked: string | null; whatIf: boolean; scope?: 'demo' }) {
  const facts = useServerFactsIfProvided();
  const picked = useScenarioContext();
  const ready = useScenarioReady();
  const count = facts?.rateLimit.status === 'ready' ? facts.rateLimit.answer : undefined;
  const resetTime = count ? formatResetTime(count.resetAt) || undefined : undefined;
  const askedName = asked && ready && picked.id === asked ? picked.labels.name : null;
  return (
    <p data-testid="saved-run-instead">
      <span role="status" aria-atomic="true">
        {waits ? <WordShape words={savedRunInsteadWords({ ...SAVED_RUN_INSTEAD_LIKE, whatIf, scope })} />
          : savedRunInsteadWords({ scenario, asked: askedName, resetTime, whatIf, scope })}
      </span>{' '}
      <a href={createSettingsKeyHref(window.location.href)}>{ADD_KEY_IN_SETTINGS}</a>
    </p>
  );
}

/** Shown when the ?replay= id no longer exists in the 10-run server
 *  cache (evicted, or URL was mistyped). Clicking "Back to live mode"
 *  drops the query param and reloads into the live /events feed. */
export function ReplayNotFoundBanner({ replaySessionId }: ReplayBannerProps) {
  return (
    <div role="alert" className={styles.notFoundBanner}>
      <span>
        <strong className={styles.notFoundLabel}>REPLAY NOT FOUND</strong>{' '}
        · The saved run <code>{replaySessionId}</code> no longer exists. It may have been evicted from the 10-run cache, or the URL was mistyped.
      </span>
      <button
        type="button"
        onClick={() => {
          const url = forgetInstead(new URL(window.location.href));
          url.searchParams.delete('replay');
          window.history.replaceState({}, '', url.toString());
          window.location.reload();
        }}
        className={styles.returnButton}
      >
        ← Back to live mode
      </button>
    </div>
  );
}
