/**
 * Stored data: a row for each thing this browser holds, with how much there
 * is and a way to let go of it. The runs it keeps, the run on screen and, on
 * a server that takes admin writes, the token of the person who runs it; with
 * a token saved, a last row deletes the server's own data. Whatever takes
 * something away asks in its row first, with the focus on the answer that
 * keeps it, and Escape keeps it too.
 *
 * @module paracosm/dashboard/settings/StoredData
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import {
  ADMIN_TOKEN_UNSENDABLE, adminTokenRefused, adminTokenState, clearAdminToken, saveAdminToken, subscribeAdminToken,
} from '../../admin-token';
import { useDashboardNavigation } from '../../App';
import type { UseLocalHistoryApi } from '../../hooks/useLocalHistory';
import { DEFAULT_HISTORY_CAP } from '../../hooks/useLocalHistory.helpers';
import { formatFileSize } from '../../hooks/useLoadPreview.helpers';
import type { AskToLetGo } from '../../hooks/useSSE';
import { createDashboardTabHref } from '../../tab-routing';
import { WarningGlyph } from '../quickstart/first-screen/marks';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { AskRemove, useNextFocus } from './KeyRow';
import {
  ADMIN_TOKEN, ASK_CLEAR_RUN, ASK_DELETE_SERVER_DATA, ASK_REMOVE_TOKEN, askClearKept, CLEAR, CLEARED, clearedWords, clearKept,
  DELETE_SERVER_DATA, keepKept, KEEPS_NOTHING, keptAmount, NO_TOKEN, noneKept, nothingOnScreen, OFFLINE, OLDEST_GOES, OPEN_LIBRARY,
  OUT_OF_ROOM, RUN_ON_SCREEN, runNamed, RUNS_KEPT, SERVER_DATA_IS, serverWords, STORED_DATA, TOKEN_HELD, TOKEN_REFUSED, TOKEN_SAVED,
  type ServerWords,
} from './settingsWords';
import { NothingOnScreenWaiting } from './SettingsWaiting';
import styles from './SettingsScreen.module.scss';

/** What became of a request to delete the server's data. */
export interface WipeOutcome {
  tone: 'info' | 'error';
  /** The toast's title, where a toast says it. */
  title: string;
  words: string;
  /** The server refused the token, which was dropped for it. */
  refused?: boolean;
}

/** What the rows show and what each press does, from the page that holds the runs (App.tsx) and the server's own answer. */
export interface StoredDataProps {
  /** The runs this browser keeps. */
  kept: Pick<UseLocalHistoryApi, 'entries' | 'stored' | 'outOfRoom' | 'clear'>;
  /** The run the page shows, by its name and turn, with the key that tells it from another; null for none. */
  runOnScreen: { key: string; name: string; turn: number; turns: number } | null;
  /** Empties the page's view of its run, and answers the request that lets go of the run on the server. */
  onClearRun: () => AskToLetGo;
  /** Deletes the server's data with the token saved; absent where there is none, or the server takes no admin writes. */
  onWipeServer?: () => Promise<WipeOutcome>;
  /** Told what became of a deletion once this screen was left. */
  onWipedAway: (outcome: WipeOutcome) => void;
  /** Told as the rows are drawn, so a read of the server's settings that failed is made again. */
  onOpen?: () => void;
  /** Whether the server is the hosted demo; undefined until it has said so. */
  hosted: boolean | undefined;
  /** The row on the run on screen waits for its words: the server has not said whether it is the hosted demo, or a run is on its way. */
  waiting?: boolean;
  /** The server takes admin writes, so its token has a row. */
  adminWrite: boolean;
}

/** The group Stored data: the rows of what this browser keeps, and of the server's token and data where it takes admin writes. */
export function StoredData({ kept, runOnScreen, onClearRun, onWipeServer, onWipedAway, onOpen, hosted, waiting = false, adminWrite }: StoredDataProps) {
  const root = useRef<HTMLElement>(null);
  const headingId = useId();
  const focusOn = useNextFocus(root);
  useEffect(() => onOpen?.(), [onOpen]);

  // A deletion outlives its row: a refused token takes the row away, and a visitor can leave the screen first.
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => { shown.current = false; };
  }, []);
  const deleting = useRef(false);
  const [wiped, setWiped] = useState<WipeOutcome | null>(null);
  const wipe = async () => {
    if (!onWipeServer || deleting.current) return;
    deleting.current = true;
    const outcome = await onWipeServer();
    deleting.current = false;
    if (!shown.current) {
      onWipedAway(outcome);
      return;
    }
    // The token's row says a refusal, in place of the words a toast would.
    setWiped(outcome.refused ? null : outcome);
    // The token went, and this row with it: the focus it held goes to the row that takes a new one.
    const row = root.current?.querySelector('[data-stored="server-data"]');
    const held = document.activeElement === document.body || !!row?.contains(document.activeElement);
    if (held && adminTokenState() === 'none') focusOn('[data-stored="admin-token"] [data-part="open"]');
  };

  const server = serverWords(hosted);
  return (
    <section ref={root} role="group" aria-labelledby={headingId} className={`${styles.keys} ${styles.stored}`} data-testid="settings-stored-data">
      <h2 id={headingId} className={styles.heading} data-text="heading">{STORED_DATA}</h2>
      <div className={styles.rows}>
        <RunsKept kept={kept} server={server} />
        <RunOnScreen run={runOnScreen} server={server} waiting={waiting} onClear={onClearRun} />
        {adminWrite && <AdminToken said={onWipeServer ? undefined : wiped?.words} />}
        {onWipeServer && <ServerData said={wiped} onAsk={() => setWiped(null)} onDelete={() => void wipe()} />}
      </div>
    </section>
  );
}

/** What a row asks before it lets go of what it holds. */
interface Question {
  words: { what: string; stops: string };
  yes: string;
  keep: string;
  onYes: () => void;
  onKeep: () => void;
}

/** One row: the thing by its name over a line on it, what can be done with it at the row's end, and its question in their place. */
function StoredRow({ rowRef, id, name, question, line, link, controls, children, note }: {
  rowRef: { current: HTMLDivElement | null };
  id: 'runs' | 'run-on-screen' | 'server-data';
  name: string;
  question?: Question;
  line: ReactNode;
  link?: ReactNode;
  controls?: ReactNode;
  children?: ReactNode;
  note?: ReactNode;
}) {
  const nameId = useId();
  const lineId = useId();
  return (
    <div
      ref={rowRef}
      role="group"
      aria-labelledby={nameId}
      aria-describedby={question ? undefined : lineId}
      className={styles.row}
      data-stored={id}
      data-state={question ? 'asking' : 'none'}
    >
      <div className={question ? 'sr-only' : styles.head}>
        <h3 id={nameId} className={styles.name} data-part="name" tabIndex={-1}>{name}</h3>
      </div>
      {question ? (
        <AskRemove question={question.words} remove={question.yes} keep={question.keep} onRemove={question.onYes} onKeep={question.onKeep} />
      ) : (
        <>
          <p id={lineId} className={styles.none} data-part="line">{line}</p>
          {link}
          {controls && <div className={styles.controls}>{controls}</div>}
          {children}
        </>
      )}
      <div role="status" className={styles.note}>{question ? null : note}</div>
    </div>
  );
}

const CLEAR_KEY = '[data-part="ask"]';
/**
 * Whether the focus went to the page itself, as it does when the control that
 * held it is taken away. A visitor who moved it to another control keeps it there.
 */
const lostFocus = (): boolean => document.activeElement === null || document.activeElement === document.body;
const KEEP_KEY = '[data-part="keep"]';

function RunsKept({ kept, server }: { kept: StoredDataProps['kept']; server: ServerWords }) {
  const root = useRef<HTMLDivElement>(null);
  const focusOn = useNextFocus(root);
  const navigate = useDashboardNavigation();
  const [asking, setAsking] = useState(false);
  const [cleared, setCleared] = useState(false);
  // What the storage holds, read again as the ring changes: a run it refused is on the page and not in it.
  const held = useMemo(() => kept.stored(), [kept.stored, kept.entries]);
  const count = held?.count ?? 0;
  // Another tab cleared them: there is nothing left to ask about.
  useEffect(() => {
    if (count > 0) return;
    // The question goes with the runs: the focus it held, which went to the page with it, goes to the row's name.
    if (asking && lostFocus()) focusOn('[data-part="name"]');
    setAsking(false);
  }, [count]);

  // Library opens in this page, where a key the browser could not store is held.
  const openLibrary = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate('library');
  };

  return (
    <StoredRow
      rowRef={root}
      id="runs"
      name={RUNS_KEPT}
      question={asking && count > 0 ? {
        words: askClearKept(count, server),
        yes: clearKept(count),
        keep: keepKept(count),
        onYes: () => {
          setAsking(false);
          setCleared(true);
          kept.clear();
          // The button that asked goes with the runs.
          focusOn('[data-part="name"]');
        },
        onKeep: () => { setAsking(false); focusOn(CLEAR_KEY); },
      } : undefined}
      line={held === null ? KEEPS_NOTHING : count === 0 ? noneKept(DEFAULT_HISTORY_CAP) : keptAmount(count, DEFAULT_HISTORY_CAP, formatFileSize(held.bytes))}
      link={count > 0 && (
        <a className={`${styles.link} ${styles.nowrap} ${styles.openLibrary}`} href={createDashboardTabHref(window.location.href, 'library')} onClick={openLibrary}>
          {OPEN_LIBRARY}
        </a>
      )}
      controls={count > 0 && (
        <button type="button" className={styles.button} data-part="ask" onClick={() => { setCleared(false); setAsking(true); focusOn(KEEP_KEY); }}>
          {CLEAR}<span className="sr-only"> runs kept in this browser</span>
        </button>
      )}
      note={cleared && count === 0 ? CLEARED : undefined}
    >
      {kept.outOfRoom && held !== null ? (
        <p className={`${styles.problem} ${styles.whole}`}><WarningGlyph className={styles.problemMark} tone="rust" /><span>{OUT_OF_ROOM}</span></p>
      ) : count >= DEFAULT_HISTORY_CAP && <p className={styles.fieldNote}>{OLDEST_GOES}</p>}
    </StoredRow>
  );
}

function RunOnScreen({ run, server, waiting, onClear }: {
  run: StoredDataProps['runOnScreen'];
  server: ServerWords;
  waiting: boolean;
  onClear: () => AskToLetGo;
}) {
  const root = useRef<HTMLDivElement>(null);
  const focusOn = useNextFocus(root);
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<'asked' | 'done' | 'failed' | 'offline' | null>(null);
  // Each request's place, so only the last Clear's answer is said, and its request alone waits to be made again.
  const turn = useRef(0);
  const last = useRef<AskToLetGo | null>(null);

  // Another run came on screen: a question about the one before goes unanswered, and what became of that one is said
  // no more, nor asked for again.
  const shown = run && `${run.key} ${run.name}`;
  useEffect(() => {
    if (asking && root.current?.contains(document.activeElement)) focusOn(CLEAR_KEY);
    setAsking(false);
    if (shown === null) return;
    turn.current += 1;
    setAnswer(null);
  }, [shown]);

  const ask = useCallback(async (letGo: AskToLetGo): Promise<void> => {
    turn.current += 1;
    const asked = turn.current;
    last.current = letGo;
    setAnswer('asked');
    // Asked with no connection too: a server on this computer answers all the same.
    const answered = await letGo();
    if (asked !== turn.current) return;
    if (!answered && navigator.onLine === false) {
      setAnswer('offline');
      window.addEventListener('online', () => { if (asked === turn.current) void ask(letGo); }, { once: true });
      return;
    }
    setAnswer(answered ? 'done' : 'failed');
  }, []);

  return (
    <StoredRow
      rowRef={root}
      id="run-on-screen"
      name={RUN_ON_SCREEN}
      question={asking ? {
        words: ASK_CLEAR_RUN,
        yes: 'Clear it',
        keep: 'Keep it',
        onYes: () => { setAsking(false); void ask(onClear()); focusOn(CLEAR_KEY); },
        onKeep: () => { setAsking(false); focusOn(CLEAR_KEY); },
      } : undefined}
      line={run ? runNamed(run) : waiting ? <NothingOnScreenWaiting /> : nothingOnScreen(server)}
      controls={(
        <button type="button" className={styles.button} data-part="ask" onClick={() => { setAnswer(null); setAsking(true); focusOn(KEEP_KEY); }}>
          {CLEAR}<span className="sr-only"> the run on screen</span>
        </button>
      )}
      note={answer && (
        <>
          <span>{clearedWords(answer)}</span>
          {answer === 'failed' && (
            <button type="button" className={styles.button} onClick={() => { if (last.current) void ask(last.current); focusOn(CLEAR_KEY); }}>Try again</button>
          )}
        </>
      )}
    />
  );
}

/** What a session recorder reads of a token typed: nothing. */
const UNRECORDED = { 'data-clarity-mask': 'True' } as const;

/**
 * The server's admin token. It is written through admin-token.ts, which the
 * admin calls read, and never shown back: the row has no Show and no Copy.
 *
 * The input is uncontrolled: React mirrors a controlled input's value into
 * its value attribute, which would put typed text in the page markup. The row
 * keeps only whether anything is typed, for the Save button.
 */
function AdminToken({ said }: { said?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const nameId = useId();
  const lineId = useId();
  const faultId = useId();
  const focusOn = useNextFocus(root);
  const [mode, setMode] = useState<'rest' | 'field' | 'asking'>('rest');
  const [holds, setHolds] = useState(false);
  const [fault, setFault] = useState(false);
  const read = () => ({ kept: adminTokenState(), refused: adminTokenRefused() });
  const [token, setToken] = useState(read);
  // A call the server refused drops the token; another tab can save or remove one.
  useEffect(() => subscribeAdminToken(() => setToken(read())), []);

  const saved = token.kept !== 'none';
  const asking = mode === 'asking' && saved;
  // Another tab removed the token while this one asked about it: the question goes, and its focus to the row's button.
  useEffect(() => {
    if (mode !== 'asking' || saved) return;
    if (lostFocus()) focusOn('[data-part="open"]');
    setMode('rest');
  }, [mode, saved]);
  const state = asking ? 'asking' : mode === 'field' ? 'field' : saved ? 'token' : 'none';
  const rest = () => {
    setMode('rest');
    setHolds(false);
    setFault(false);
  };
  const save = () => {
    const value = input.current?.value ?? '';
    if (!value.trim()) return;
    if (saveAdminToken(value) === 'unsendable') {
      // Kept in the field, so a mistyped character can be put right.
      setFault(true);
      return;
    }
    rest();
    focusOn('[data-part="open"]');
  };

  return (
    <div ref={root} role="group" aria-labelledby={nameId} aria-describedby={lineId} className={styles.row} data-stored="admin-token" data-state={state}>
      <div className={asking ? 'sr-only' : styles.head}>
        <h3 id={nameId} className={styles.name}>{ADMIN_TOKEN}</h3>
      </div>
      <p id={lineId} role="status" className={asking ? 'sr-only' : styles.none} data-part="line">
        {token.kept === 'held' ? TOKEN_HELD : saved ? TOKEN_SAVED : token.refused ? (
          <span className={styles.problem}><WarningGlyph className={styles.problemMark} tone="rust" /><span>{TOKEN_REFUSED}</span></span>
        ) : NO_TOKEN}
      </p>
      {asking && (
        <AskRemove
          question={ASK_REMOVE_TOKEN}
          remove="Remove token"
          keep="Keep it"
          onRemove={() => { rest(); clearAdminToken(); focusOn('[data-part="open"]'); }}
          onKeep={() => { rest(); focusOn('[data-part="remove"]'); }}
        />
      )}
      {(state === 'none' || state === 'token') && (
        <div className={styles.controls}>
          <button type="button" className={styles.button} data-part="open" onClick={() => { setMode('field'); focusOn('input'); }}>
            {saved ? <>Replace<span className="sr-only"> admin token</span></> : <>Add <span className="sr-only">admin </span>token</>}
          </button>
          {saved && (
            <button type="button" className={styles.button} data-part="remove" onClick={() => { setMode('asking'); focusOn(KEEP_KEY); }}>
              Remove<span className="sr-only"> admin token</span>
            </button>
          )}
        </div>
      )}
      {state === 'field' && (
        <div className={styles.fieldPart}>
          <div className={styles.fieldRow} data-row="admin token field">
            <input
              ref={input}
              id="admin-token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              {...UNRECORDED}
              aria-label="Admin token for this server"
              aria-invalid={fault || undefined}
              aria-describedby={fault ? faultId : lineId}
              className={`${styles.field} ph-no-capture ph-mask`}
              onChange={event => { setHolds(event.currentTarget.value.trim() !== ''); setFault(false); }}
              onKeyDown={event => {
                // An Enter that ends a composition is the composition's.
                if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  save();
                } else if (event.key === 'Escape' && !holds) {
                  rest();
                  focusOn('[data-part="open"]');
                }
              }}
            />
            <button
              type="button"
              className={styles.button}
              data-filled={holds || undefined}
              data-read-exception={holds ? 'primary-key-label' : undefined}
              onClick={save}
            >
              Save<span className="sr-only"> admin token</span>
            </button>
          </div>
          {fault && <p id={faultId} role="alert" className={styles.problem}><WarningGlyph className={styles.problemMark} tone="rust" /><span>{ADMIN_TOKEN_UNSENDABLE}</span></p>}
        </div>
      )}
      <div role="status" className={styles.note}>{saved ? null : said}</div>
    </div>
  );
}

function ServerData({ said, onAsk, onDelete }: { said: WipeOutcome | null; onAsk: () => void; onDelete: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const focusOn = useNextFocus(root);
  const online = useOnline();
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (online) return;
    // The question goes with the connection: the focus it held goes back to the button that asked.
    if (asking && lostFocus()) focusOn(CLEAR_KEY);
    setAsking(false);
  }, [online]);
  return (
    <StoredRow
      rowRef={root}
      id="server-data"
      name={DELETE_SERVER_DATA}
      question={asking && online ? {
        words: ASK_DELETE_SERVER_DATA,
        yes: 'Delete for everyone',
        keep: 'Keep it all',
        onYes: () => { setAsking(false); onDelete(); focusOn(CLEAR_KEY); },
        onKeep: () => { setAsking(false); focusOn(CLEAR_KEY); },
      } : undefined}
      line={online ? SERVER_DATA_IS : `${OFFLINE}.`}
      controls={(
        <button
          type="button"
          className={styles.button}
          data-part="ask"
          aria-disabled={!online || undefined}
          onClick={() => {
            if (!online) return;
            onAsk();
            setAsking(true);
            focusOn(KEEP_KEY);
          }}
        >
          Delete<span className="sr-only"> server data</span>
        </button>
      )}
      note={said && (said.tone === 'error'
        ? <span className={styles.problem}><WarningGlyph className={styles.problemMark} tone="rust" /><span>{said.words}</span></span>
        : <span>{said.words}</span>)}
    />
  );
}
