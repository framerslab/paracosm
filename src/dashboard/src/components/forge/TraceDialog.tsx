import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { getActorColorVar, type ProcessedEvent } from '../../hooks/useGameState';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useShareLink } from '../../hooks/useShareLink';
import { sendForgeEvent } from '../../analytics/forgeEvents';
import { useToolContext, type RecordOutcome, type ToolEntry } from '../../hooks/useToolRegistry';
import { ActorTile } from './ActorTile';
import { STATIONS, attemptGlyph, attemptNumber, forgeLineModel, glyphFor, lineColour, usesOf, type StationId } from './forgeLine';
import { ForgeLine } from './ForgeLine.tsx';
import type { ForgeTraceView } from './forgeTrace';
import {
  ATTEMPT_WORDS,
  CLOSE_TRACE,
  COPY_LINK,
  JUDGE_NO_VERDICT,
  NOT_KEPT,
  NOT_RECORDED,
  OPEN_ALL,
  RECORD_OUTCOME_SENTENCES,
  RECORD_WORDS,
  UNFORGED,
  actorLabel,
  attemptCount,
  attemptOfTotal,
  chainLine,
  codeLine,
  forgedToolLabel,
  judgeApprovedLine,
  judgeOverruledLine,
  judgeRejectedLine,
  stageSentence,
  testsSentence,
  traceDialogName,
  traceNotKept,
  traceOutcomeSentence,
  usedTimes,
} from './forgeWords';
import { LookKey } from './LookKey';
import { linkTab, toolLink } from './forgeUrl';
import { evidenceOf, initialOpen, keepStations, opensKept, readKeptStations, runKeyOf } from './openStations';
import { OutcomeGlyph } from './OutcomeGlyph';
import { RecordPanel, recordFrames } from './RecordPanel';
import { AddedStation } from './stations/AddedStation';
import { CodeStation } from './stations/CodeStation';
import { JudgeStation } from './stations/JudgeStation';
import { NoTrace } from './stations/NoTrace';
import { RecordedReason } from './stations/RecordedReason';
import { RequestDescription, RequestStation } from './stations/RequestStation';
import { StopReason } from './stations/StopReason';
import { TestsStation } from './stations/TestsStation';
import styles from './TraceDialog.module.scss';

/** What the trace shows, for the page's address: its attempt (0 with none) and its open stations, in the line's order. */
export interface TraceShown {
  attempt: number;
  open: StationId[];
}

/** How long Copy link to this tool says the link was copied. */
const LINK_COPIED_FOR_MS = 5_000;

/** Whether the browser says it is online, kept as it changes. */
function useOnline(): boolean {
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

export interface TraceDialogProps {
  /** The actor's tool the trace shows. */
  entry: ToolEntry;
  /** The attempt to show, 1-based. The latest when not given. */
  attempt?: number;
  /** Stations to open beside the one that decided the outcome and the ones kept on this device. */
  open?: StationId[];
  /** How many actors the run holds: the line takes the actor's run colour on a run of two. */
  actorCount: number;
  /** The run's key: the stations a visitor opens are kept on this device for the run it names. */
  runKey: string | null;
  /** The saved session the page replays or the run last saved as: Copy link to this tool shows when there is one. */
  sessionId?: string | null;
  /** The actor's events: Record shows the ones that name the tool. */
  events: readonly ProcessedEvent[];
  onClose: () => void;
  /** Closes the trace and moves focus to an element of the run view: the event a tool was made for. */
  onGoToEvent: (target: HTMLElement) => void;
  /** Closes the trace and opens the Event Log on this actor's tool. */
  onShowInEventLog: () => void;
  /** Told the attempt on show and the open stations whenever they change, so the page's address names them. */
  onShown?: (shown: TraceShown) => void;
}

/** The device's storage, or none where the page may not use it. */
function deviceStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The code's lines, as its box counts them. */
const lineCount = (code: string): number => code.replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n').length;

/**
 * One forged tool's trace, read from the run's record: whose tool it is and
 * its number, one sentence saying what happened to it, and the forge's line
 * of five stations, each a key that opens what the run recorded in place.
 *
 * Request opens the actor's line, why the agent made the tool and its
 * fields; Code the code as it ran, or the tools it chains; Tests each test
 * with its input, the answer the agent expected and the answer the code gave;
 * Judge the judge's own words and its four checks; Added the tool's uses. A
 * forge that stopped says why at the station where it did, and the ones
 * after it read "Not reached": the code and the tests of a forge refused
 * before they ran open all the same, as they arrived.
 *
 * A forge whose trace the run did not keep still says how it ended and where,
 * and its Code, Tests and Judge say that the run kept no more.
 *
 * A run saved before traces says whether a forge was approved and no more.
 * An approved forge fills its five stations; any other fills Request alone,
 * and the reason the run recorded stands under the head with no station
 * named. Code and Tests open all the same, to say that the run was saved
 * without them and that a new run keeps them.
 *
 * The trace opens with the station that decided the outcome open: Judge on a
 * passed forge, the one that stopped any other, and Request where the record
 * does not say. The stations a visitor opens are kept on this device for the
 * run, and open beside the deciding one on the run's next tool. Open all
 * opens every station that holds evidence.
 *
 * A tool forged more than once opens at its latest attempt, so its head says
 * what its forge said last. Previous attempt and Next attempt swap the trace
 * in place, and every other attempt leaves the line where it stopped as a
 * row that links to it. Record, one key at the line's foot, opens the
 * actor's frames that name the tool.
 *
 * Copy link to this tool, in the header row when the run has a replay link,
 * copies that link with the tool's number, an earlier attempt and the open
 * stations, and says what became of the copy under the row: copied for five
 * seconds, or not copied with the link shown to select by hand. Offline, it
 * copies as usual and says the page is offline, since the link opens once
 * the connection returns.
 *
 * A dialog over the run: a full-screen sheet with its header row fixed on a
 * phone, a centred dialog from 900 px. It opens with focus on the tool's
 * name, holds focus until it closes, and Escape closes it.
 */
export function TraceDialog({
  entry, attempt, open, actorCount, runKey, sessionId = null, events, onClose, onGoToEvent, onShowInEventLog, onShown,
}: TraceDialogProps) {
  const registry = useToolContext();
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  const rowNameRef = useRef<HTMLHeadingElement | null>(null);
  const headNameRef = useRef<HTMLHeadingElement | null>(null);
  const recordId = useId();

  // The tool's name is the dialog's heading. It stands in the header row from
  // 900 px and under the row below that, so focus goes to the one on show.
  useEffect(() => {
    const shown = [rowNameRef.current, headNameRef.current].find((el) => el !== null && el.offsetParent !== null);
    shown?.focus();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The attempt on show: the one asked for, else the latest, which follows a
  // re-forge that arrives while the trace is open.
  const [chosen, setChosen] = useState<number | undefined>(attempt);
  const total = entry.attempts.length;
  const shownAt = attemptNumber(entry, chosen ?? Number.NaN);
  const shown = shownAt > 0 ? entry.attempts[shownAt - 1] : null;
  const outcome: RecordOutcome = shown ? (shown.approved ? 'passed' : 'did_not_pass') : entry.outcome;
  const passed = outcome === 'passed';
  const reason = shown ? shown.errorReason : entry.errorReason ?? null;
  const confidence = shown?.confidence ?? entry.confidence;
  /** How the forge ended and where, as its trace says; null on a run saved before traces. */
  const ended = shown?.trace ?? null;
  const leftOut = shown?.traceLeftOut ?? null;
  /** The trace's parts, for the stations; null where the run kept none of them. */
  const trace = leftOut === null ? ended : null;
  /** A tool one report names and no forge made, in a run that keeps each forge: nothing here was judged. */
  const unforged = useMemo(
    () => total === 0 && registry.list.some((one) => one.attempts.some((made) => made.trace !== null)),
    [total, registry],
  );
  /** Why this tool's parts are missing in a run that keeps them; null on a run saved before traces. */
  const missing = leftOut !== null ? traceNotKept(leftOut) : unforged ? UNFORGED.station : null;
  const model = forgeLineModel(entry, shownAt);
  const hasEvidence = useMemo(() => evidenceOf(passed, trace), [passed, trace]);
  const openable = STATIONS.filter(hasEvidence);

  // The run the open stations are kept for, and the set this trace opens with.
  const keptFor = useMemo(() => runKeyOf(window.location.href, runKey), [runKey]);
  const [openSet, setOpenSet] = useState<Set<StationId>>(() => {
    const storage = deviceStorage();
    const kept = storage ? readKeptStations(storage, keptFor) : [];
    return initialOpen(model, [...kept, ...(open ?? [])], opensKept(passed, trace));
  });

  // The stations the trace opened with beyond the one that decided the
  // outcome were kept on this device or named by a link: each counts once as
  // a station opened from the kept set. The deciding station counts as none.
  const openedWithRef = useRef(false);
  useEffect(() => {
    if (openedWithRef.current) return;
    openedWithRef.current = true;
    for (const station of STATIONS) {
      if (station !== model.deciding && openSet.has(station)) sendForgeEvent({ name: 'forge_station_open', station, via: 'kept' });
    }
  }, [model.deciding, openSet]);

  /** Opens and closes stations, and keeps the open set on this device for the run. */
  const changeOpen = (next: Set<StationId>) => {
    setOpenSet(next);
    const storage = deviceStorage();
    if (storage) keepStations(storage, keptFor, [...next]);
  };
  const toggleStation = (station: StationId) => {
    const next = new Set(openSet);
    if (next.has(station)) next.delete(station);
    else {
      next.add(station);
      sendForgeEvent({ name: 'forge_station_open', station, via: 'press' });
    }
    changeOpen(next);
  };
  // Open all opens every station with evidence; Close all leaves the one that decided the outcome.
  const allOpen = openable.every((s) => openSet.has(s));
  const toggleAll = () => {
    if (!allOpen) {
      for (const station of openable) {
        if (!openSet.has(station)) sendForgeEvent({ name: 'forge_station_open', station, via: 'open_all' });
      }
    }
    changeOpen(new Set(allOpen ? openable.filter((s) => s === model.deciding) : openable));
  };

  // Another attempt swaps the trace in place: the stations open on this one
  // stay open where that one holds evidence, beside its own deciding station.
  /**
   * After a row's link swaps the attempt, focus goes to the row now in its
   * place, the attempt just left, or to the tool's name where the attempt now
   * on show draws no row for it, so focus stays in the trace.
   */
  const focusRowRef = useRef<number | null>(null);
  const showAttempt = (n: number, fromRow: boolean) => {
    const next = attemptNumber(entry, n);
    if (next === 0 || next === shownAt) return;
    const { approved, trace: nextTrace, traceLeftOut } = entry.attempts[next - 1];
    setOpenSet(initialOpen(forgeLineModel(entry, next), [...openSet], opensKept(approved, traceLeftOut === null ? nextTrace : null)));
    focusRowRef.current = fromRow ? shownAt : null;
    setChosen(next);
  };
  // A re-forge that arrives while the trace follows the latest attempt swaps
  // it in place as a key does: the stations open stay open where the new
  // attempt holds evidence, beside its own deciding station.
  const followedRef = useRef(shownAt);
  useEffect(() => {
    if (followedRef.current === shownAt) return;
    followedRef.current = shownAt;
    if (chosen !== undefined) return;
    setOpenSet((now) => initialOpen(model, [...now], opensKept(passed, trace)));
  }, [shownAt, chosen, model, passed, trace]);
  useEffect(() => {
    const row = focusRowRef.current;
    focusRowRef.current = null;
    if (row === null) return;
    const target = dialogRef.current?.querySelector<HTMLElement>(`[data-fork-attempt="${row}"]`)
      ?? [rowNameRef.current, headNameRef.current].find((el) => el !== null && el.offsetParent !== null);
    target?.focus();
  }, [shownAt, dialogRef]);

  // The attempt on show and the open stations, for the page's address.
  useEffect(() => {
    onShown?.({ attempt: shownAt, open: STATIONS.filter((s) => openSet.has(s)) });
  }, [onShown, shownAt, openSet]);

  // Copy link to this tool: the run's replay link, naming this tool as it shows now.
  const { shared, share, clear } = useShareLink();
  const online = useOnline();
  const linkNoteId = useId();
  useEffect(() => {
    if (shared?.state !== 'copied') return;
    const timer = window.setTimeout(clear, LINK_COPIED_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [shared, clear]);
  const copyLink = () => {
    if (!sessionId) return;
    sendForgeEvent({ name: 'forge_link_copy' });
    share(toolLink(window.location.origin, sessionId, linkTab(window.location.href), {
      actorIndex: entry.actorIndex,
      toolName: entry.name,
      ...(shownAt > 0 ? { attempt: shownAt } : {}),
      open: STATIONS.filter((s) => openSet.has(s)),
    }, registry));
  };
  const copyFailed = shared?.state === 'refused' || shared?.state === 'unanswered';

  // Record: the actor's frames that name the tool, opened in place at the line's foot.
  const [recordOpen, setRecordOpen] = useState(false);
  const frames = useMemo(() => (recordOpen ? recordFrames(events, entry.name) : []), [recordOpen, events, entry.name]);
  const jumpToLog = () => {
    sendForgeEvent({ name: 'forge_log_jump' });
    onShowInEventLog();
  };

  /** A traced station's one line; null for one the forge did not reach, which keeps the line's own word for it. */
  const tracedResult = (station: StationId, of: ForgeTraceView): ReactNode => {
    if (model.stations[station] === 'notReached') return null;
    if (station === 'code') {
      if (of.mode === 'compose') return chainLine(of.steps?.length ?? null);
      return of.code ? codeLine(lineCount(of.code.text), of.codeRan ? of.runner : null) : null;
    }
    if (station === 'tests' && of.tests.some((test) => test.result !== 'notRun')) return testsSentence(of.tests);
    if (station === 'judge' && of.judge) {
      if (of.judge.error) return JUDGE_NO_VERDICT;
      if (of.judge.overruled) return judgeOverruledLine(of.judge.overruled, of.judge.confidence);
      return of.outcome === 'rejected' ? judgeRejectedLine(of.judge.confidence) : judgeApprovedLine(of.judge.confidence ?? confidence);
    }
    return model.stations[station] === 'stopped' ? stageSentence(of.stage) : null;
  };

  // Each closed station's one line. A station the record says nothing of keeps the line's own word for it.
  const stationResult = (station: StationId): ReactNode => {
    if (station === 'request') return <RequestDescription entry={entry} attempt={shown} />;
    if (station === 'added' && passed) return usedTimes(usesOf(entry));
    if (trace) return tracedResult(station, trace);
    if (!passed) return ended && model.stations[station] === 'stopped' ? stageSentence(ended.stage) : null;
    if (station === 'added') return null;
    if (unforged) return UNFORGED.line;
    return station === 'judge' ? judgeApprovedLine(confidence) : (leftOut === null ? NOT_RECORDED : NOT_KEPT)[station];
  };

  // What each station opens: the run's record of it, or nothing where the record holds none.
  const actor = registry.actors[entry.actorIndex];
  const noTrace = (station: 'code' | 'tests' | 'judge') => (
    <NoTrace station={station} passed={passed} note={missing} />
  );
  const evidence = (station: StationId): ReactNode => {
    switch (station) {
      case 'request':
        return (
          <RequestStation
            entry={entry}
            attempt={shown}
            actor={{
              label: actor?.label ?? actorLabel(entry.actorIndex),
              name: entry.actorName,
              archetype: actor?.archetype ?? '',
              colour: getActorColorVar(entry.actorIndex),
            }}
            onGoToEvent={onGoToEvent}
          />
        );
      case 'code': return trace ? <CodeStation trace={trace} tool={entry.name} /> : noTrace(station);
      case 'tests': return trace ? <TestsStation trace={trace} tool={entry.name} /> : noTrace(station);
      case 'judge':
        if (trace) return <JudgeStation confidence={trace.judge?.confidence ?? null} judge={trace.judge} />;
        return passed && !unforged ? <JudgeStation confidence={confidence} note={missing} /> : noTrace(station);
      case 'added': return passed ? <AddedStation entry={entry} /> : null;
    }
  };
  const renderEvidence = (station: StationId): ReactNode => {
    if (!hasEvidence(station)) return null;
    // Where the forge stopped, why comes first. A judge's no gives its reasons in the judge's own words.
    // One shape for every attempt, so a re-forge that arrives keeps the station's own box, and the focus in it.
    const stopped = trace !== null && model.stop?.station === station && trace.outcome !== 'rejected';
    return <>{stopped && <StopReason trace={trace} />}{evidence(station)}</>;
  };

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={traceDialogName(entry.name, entry.n)}
        tabIndex={-1}
        className={styles.dialog}
      >
        <div className={styles.header} data-forge-header>
          <button
            type="button"
            className={`${styles.key} ${styles.iconKey}`}
            onClick={() => onClose()}
            aria-label={CLOSE_TRACE}
            title={CLOSE_TRACE}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M3 3L13 13M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
          <ActorTile index={entry.actorIndex} colour={getActorColorVar(entry.actorIndex)} />
          <span className={styles.number}>{forgedToolLabel(entry.n)}</span>
          <h2 ref={rowNameRef} className={`${styles.name} ${styles.nameInRow}`} tabIndex={-1} translate="no" data-text="heading">
            {entry.name}
          </h2>
          <span className={styles.headerEnd}>
            {sessionId && (
              <button
                type="button"
                className={`${styles.key} ${styles.iconKey}`}
                onClick={copyLink}
                aria-label={COPY_LINK.key}
                aria-describedby={linkNoteId}
                title={COPY_LINK.key}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path
                    d="M6.5 9.5L9.5 6.5M7 4.5L8.5 3a2.5 2.5 0 0 1 3.5 3.5L10.5 8M9 11.5L7.5 13A2.5 2.5 0 0 1 4 9.5L5.5 8"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.75"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            )}
            <LookKey />
          </span>
        </div>

        {sessionId && (
          <div id={linkNoteId} className={styles.linkNote} role="status" aria-live="polite" data-link-note>
            {!online && <p className={styles.linkSaid}>{COPY_LINK.offline}</p>}
            {shared?.state === 'copied' && <p className={styles.linkSaid}>{COPY_LINK.copied}</p>}
            {copyFailed && shared && (
              <>
                <p className={styles.linkSaid}>{COPY_LINK.failed}</p>
                <p className={styles.linkText} data-tool-link translate="no">{shared.url}</p>
              </>
            )}
          </div>
        )}

        <div className={styles.head} data-forge-head data-attempts={total > 1 || undefined}>
          {total > 1 && (
            <div className={styles.attempts} role="group" aria-label={attemptOfTotal(shownAt, total)}>
              <button
                type="button"
                className={`${styles.key} ${styles.iconKey}`}
                aria-label={ATTEMPT_WORDS.previous}
                title={ATTEMPT_WORDS.previous}
                aria-disabled={shownAt <= 1 || undefined}
                onClick={() => { if (shownAt > 1) showAttempt(shownAt - 1, false); }}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path d="M10 3.5L5.5 8L10 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
              <span className={styles.attemptLine} data-attempt-line aria-hidden="true">
                {shownAt === total ? attemptCount(shownAt, total) : attemptOfTotal(shownAt, total)}
              </span>
              <button
                type="button"
                className={`${styles.key} ${styles.iconKey}`}
                aria-label={ATTEMPT_WORDS.next}
                title={ATTEMPT_WORDS.next}
                aria-disabled={shownAt >= total || undefined}
                onClick={() => { if (shownAt < total) showAttempt(shownAt + 1, false); }}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
                  <path d="M6 3.5L10.5 8L6 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
          )}
          <h2 ref={headNameRef} className={`${styles.name} ${styles.nameInHead}`} tabIndex={-1} translate="no" data-text="heading">
            {entry.name}
          </h2>
          <div className={styles.outcomeRow}>
            <p className={styles.outcome} data-forge-outcome data-text="heading">
              <OutcomeGlyph kind={shown ? attemptGlyph(shown) : glyphFor(outcome)} size={20} />
              <span>{ended ? traceOutcomeSentence(ended) : unforged ? `${UNFORGED[outcome]} ${UNFORGED.line}` : RECORD_OUTCOME_SENTENCES[outcome]}</span>
            </p>
            {openable.length > 1 && (
              <button
                type="button"
                className={styles.key}
                aria-label={allOpen ? OPEN_ALL.closeName : OPEN_ALL.openName}
                onClick={toggleAll}
              >
                {allOpen ? OPEN_ALL.close : OPEN_ALL.open}
              </button>
            )}
          </div>
          {!passed && !trace && <RecordedReason reason={reason} />}
        </div>

        <div className={styles.line}>
          <ForgeLine
            model={model}
            size="trace"
            colour={lineColour(entry.actorIndex, actorCount)}
            open={openSet}
            onToggle={toggleStation}
            stationResult={stationResult}
            renderEvidence={renderEvidence}
            onAttempt={(n) => showAttempt(n, true)}
          />
        </div>

        <div className={styles.recordFoot}>
          <button
            type="button"
            className={`${styles.key} ${styles.recordKey}`}
            aria-expanded={recordOpen}
            aria-controls={recordId}
            onClick={() => setRecordOpen((was) => !was)}
          >
            {RECORD_WORDS.key}
          </button>
          <div id={recordId} className={styles.recordBody} hidden={!recordOpen}>
            {recordOpen && <RecordPanel entry={entry} frames={frames} onShowInEventLog={jumpToLog} />}
          </div>
        </div>
      </div>
    </div>
  );
}
