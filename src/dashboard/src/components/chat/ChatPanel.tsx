/**
 * Talking with the people of a run: the Chat tab, and the same panel beside
 * the run on Watch and Visualization.
 *
 * Two columns. At the left the people of one colony, under a small map of
 * it; at the right the conversation with the chosen person, or, before
 * anyone is chosen, three people to start with beside the run's turns. With
 * a run on screen, live or saved, the people are that run's. With none they
 * are the example run's, the run the home page plays, whose record the
 * build ships, so there is always someone to talk with. On a phone the
 * people are the first screen and a conversation is the whole screen.
 *
 * Beside a run (App.tsx, useTalkBeside.ts) the one mounted panel is a phone's
 * column at any width, with two keys more: Open in Chat, which goes on to the
 * tab with the same person and conversation, and the x that closes it. The
 * address, the page's title and the / key stay the open tab's.
 *
 * A person is their id: the list is everyone in the colony's latest
 * snapshot, and the panel sends `/chat` the id, the leader and the run.
 *
 * Design: docs/design/chat-redesign-2026-12-06 (FEATURES.md features 1, 2,
 * 3, 5 and 10; DECISIONS.md, "Build rules for the look").
 */
import {
  useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode,
} from 'react';
import { AiWritten } from '../shared/AiWritten';
import { readTabKeyOverrides } from '../../hooks/useLastLaunchConfig';
import { tabRunHeader } from '../../tab-run';
import { hasSessionProviderKey, sessionProviderKeys, visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { useScenarioContext } from '../../App';
import { bootAnswer } from '../../earlyAnswers';
import { getActorColorVar, type GameState } from '../../hooks/useGameState';
import {
  createChatPlaceHref, createDashboardTabHref, createSettingsKeyHref, createWatchPlaceHref, createWatchTurnHref,
  getDashboardTabFromHref, readChatPlace, withoutWatchTurn,
  type ChatPlace,
} from '../../tab-routing';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import { PlaceholderFrame, useLoadingPhase, useRetry } from '../shared/Loading';
import { AllowanceWaiting, ConversationWaiting, FirstWaiting, PeopleWaiting } from './ChatPlaceholder';
import { ColonyMap, MAP_RING_LIMIT } from './ColonyMap';
import { PersonTurns } from './PersonTurns';
import { AnswerEvents } from './AnswerEvents';
import { AskSame } from './AskSame';
import { ColonyPicker, type PickerColony } from './ColonyPicker';
import { ROWS_DRAWN, scrollToRow } from './rowWindow';
import { FoldRows } from './FoldRows';
import { WarningGlyph } from './WarningGlyph';
import { copyHead, readSources, reportsNamed, type AnswerSource } from './answerEvents';
import { pairedAskingAt } from './pairing';
import { markKeyRefused } from '../settings/refusedKeys';
import { useConsentCover } from '../settings/useConsentCover';
import { readAnswerStream } from './answerStream';
import {
  hasLinkOrigin, sendAnswer, sendChatOpen, sendMessageSend, sendPersonChoose, takeLinkOrigin,
  type AnswerResult, type ChooseFrom,
} from './chatEvents';
import {
  conversationFileName, conversationFirstLine, conversationMarkdown, conversationText, readKept, writeKept,
  type ConversationHead, type KeptConversation,
} from './conversationKeep';
import {
  buildChatColony, departmentsOf, findPeople, livedLine, questionsFor, runSpan, startersOf, turnTag,
  type ChatColony, type ChatPerson, type ChatQuestion, type ChatStarter,
} from './chatRun';
import { readAllowance, useChatAllowance, useChatExampleRun, useSavedRunHeld } from './useChatSources';
import type { ChatAsk } from './useTalkBeside';
import * as words from './chatWords';
import styles from './ChatPanel.module.scss';
import ownStyles from './ChatPlaceholder.module.scss';

/** One message of a conversation: the visitor's question, or the person's answer. */
interface ChatMessage {
  role: 'user' | 'person';
  text: string;
  /** A question's asking, by its own id: each time a question is put is a new one. */
  id?: string;
  /** The model the server names for an answer. */
  model?: string;
  /** The records the model was given for an answer, each marked named or not; null where the server sent none. */
  sources?: AnswerSource[] | null;
  /** How long an answer took, in seconds, and the tokens it used, as the server reports them. */
  seconds?: number;
  tokens?: number;
  /** What an answer cost in dollars, where it was written on the visitor's own key. */
  cost?: number;
  /** An answer the visitor stopped: the part that arrived. */
  stopped?: boolean;
  /** A question asked more than three hours into a conversation, once: the notice stands above it again. */
  noticeBefore?: boolean;
  /**
   * The conversation an answer's question was put to again: that answer
   * stands beside this one. `asking` is the id of that asking: a refusal or
   * a Clear takes it away, and the same words asked there again are another
   * asking, so the pairing ends.
   */
  beside?: { thread: string; leader: string; personId: string; at?: number; asking?: string };
}

/** What stands in a conversation after a question that got no answer. */
interface ThreadNote {
  /** `limit`: the hour's free messages are spent; the sentence for it stands over the field of every conversation. */
  kind: 'failed' | 'let-go' | 'gone' | 'limit' | 'busy' | 'stopped' | 'offline' | 'host-closed';
  /** The asking the note is about: two answers side by side show a refusal of their own asking alone. */
  asking?: string;
}

interface ChatPanelProps {
  state: GameState;
  /** Whether Chat is the open tab: the panel stays mounted behind the others. */
  active: boolean;
  /** Whether the panel stands beside the run on Watch or Visualization, never while Chat is the open tab. */
  beside: boolean;
  /** Counts the presses that opened it beside the run; each new one moves focus into the panel. 0 while it does not stand there. */
  opened: number;
  /** A person chosen from outside the panel, by their card or their name on the open tab; null for none. */
  ask: ChatAsk | null;
  /** Closes the panel beside the run. */
  onClose: () => void;
  /** Opens the Chat tab on who is on screen here: the person, or null for a colony's list. */
  onOpenPage: (agentId: string | null, colony: number) => void;
  /** The saved run on screen, by its session id; null for a live run or none. */
  savedRun: string | null;
  /**
   * The key of the run on screen where the server holds it as this
   * visitor's live run; null for a run loaded from a file or restored from
   * this browser's history, which the server holds under no name.
   */
  liveRunKey: string | null;
  /** Whether the saved run the address names is not on the server. */
  savedRunMissing?: boolean;
  /** Whether the saved run has been read in whole: one that holds nobody then gives way to the example run. */
  savedRunRead?: boolean;
  /** Whether reading the saved run failed: the people column says so, beside Try again. */
  savedRunFailed?: boolean;
  /** Reads the saved run once more. */
  onRetrySavedRun?: () => void;
  /** Whether the page has read its feed: until then it cannot say that this browser holds no live run. */
  feedRead?: boolean;
  /**
   * Fires after every /chat response with the per-turn usage payload
   * the server surfaced. Lifted so App can accumulate chat spend into
   * the global footer readout.
   */
  onChatUsage?: (usage: { totalTokens: number; costUSD: number }) => void;
  /** Opens the Run tab. */
  onStartRun: () => void;
  /** Opens Watch at one turn of the run on screen, on the colony at `place` (0 or 1). */
  onOpenWatchTurn: (turn: number, place: number) => void;
  /** Opens Settings on the provider key field. */
  onAddKey: () => void;
}

const EXAMPLE_RUN = 'example';
const LIVE_RUN = 'live';
/** A run on screen the server holds under no name: its people are listed and cannot answer. */
const DETACHED_RUN = 'detached';
const NO_COLONIES: ChatColony[] = [];
const NO_PEOPLE: ChatPerson[] = [];
/** From this many people a colony, Living and Died switch the list and its departments stand folded. */
const LARGE_COLONY = 200;
/** The height of a row in a window of rows, in px: a living person's two lines, and a dead person's three. */
const LIVING_ROW = 56;
const DIED_ROW = 76;
/** The most of an open department in view, in px: six rows of the living. */
const FOLD_VIEW = 336;
/** Whether no panel of this page load has shown yet: the first to show while it mounts was opened by the address. */
let firstMount = true;
/** A place the address names, as one string: two addresses that name the same place read the same. */
const placeMark = (place: ChatPlace): string => `${place.run ?? ''}|${place.colony ?? ''}|${place.agent ?? ''}`;
/** A conversation with nothing asked: one array, so what is read from it stays the same between renders. */
const NO_MESSAGES: ChatMessage[] = [];
/**
 * How long the example run's people wait, once their record is in, for the
 * reads that change the screen they land on: the hour's free messages, and
 * the feed, which can bring a run of the visitor's own. Past it they show,
 * and a line still out keeps its place.
 */
const TOGETHER_MS = 1_000;

/**
 * The address as a panel of this page last wrote it, and the run that panel
 * showed. A new run mounts a new panel. Where the address is still the one
 * the panel of another run wrote, the person it names is that run's, and
 * the new panel takes its own place rather than read that one. A reload, a
 * link and the back key bring an address no panel of this page wrote, and
 * that address is read. Watch's turn is left out of the comparison
 * (`addressStill`): the run's playhead moves it as a run plays, on any tab.
 *
 * `standIn` says the address names the example run only because it stood in
 * for a run the page had not heard of yet: nobody asked for it, and nobody in
 * it was chosen. A new panel does not take such an address as a request for
 * the example run, so the visitor's own run takes its place when it arrives.
 */
let addressLeft: { href: string; run: string; standIn: boolean } | null = null;

/** Whether the address is still the one a panel left, whatever turn Watch's playhead has written into it since. */
const addressStill = (left: { href: string }): boolean => withoutWatchTurn(left.href) === withoutWatchTurn(window.location.href);

/** The most earlier messages, and the most bytes of them, `/chat` takes as history (MAX_HISTORY_TURNS and MAX_HISTORY_BYTES in src/server/server-app.ts). */
const HISTORY_MESSAGES = 32;
const HISTORY_BYTES = 32_768;
/** A conversation open this long shows the notice once more, above the next question. */
const NOTICE_AGAIN_MS = 3 * 60 * 60 * 1000;

/**
 * The history a request carries: the conversation's latest messages that
 * fit the route's limits, with the new message last. The server holds the
 * whole conversation while its agent is in the pool; the history is what a
 * rebuilt agent is told, so a long conversation goes on, with its oldest
 * messages left out of what a rebuilt agent would know.
 */
function historyWithin(earlier: readonly ChatMessage[], message: string): Array<{ role: 'user' | 'assistant'; content: string }> {
  const encoder = new TextEncoder();
  const history: Array<{ role: 'user' | 'assistant'; content: string }> = [{ role: 'user', content: message }];
  let bytes = encoder.encode(message).length;
  for (let index = earlier.length - 1; index >= 0 && history.length < HISTORY_MESSAGES; index--) {
    const size = encoder.encode(earlier[index].text).length;
    if (bytes + size > HISTORY_BYTES) break;
    bytes += size;
    history.unshift({ role: earlier[index].role === 'user' ? 'user' : 'assistant', content: earlier[index].text });
  }
  // A history opens on a question: an answer whose question was left out says nothing a rebuilt agent can use.
  while (history.length > 1 && history[0].role === 'assistant') history.shift();
  return history;
}

/**
 * Whether a conversation holds as much as the route takes as history, with
 * the message about to be sent: 32 earlier messages, or 32,768 bytes of
 * them and it.
 *
 * @param earlier The conversation so far.
 * @param message The message that would be sent next.
 */
function conversationFull(earlier: readonly ChatMessage[], message: string): boolean {
  if (earlier.length >= HISTORY_MESSAGES) return true;
  const encoder = new TextEncoder();
  const bytes = earlier.reduce((sum, said) => sum + encoder.encode(said.text).length, 0);
  return bytes + Math.max(1, encoder.encode(message).length) > HISTORY_BYTES;
}

/** A conversation's id, made in this browser: what the server keys the visitor's session with a person by. */
function newConversationId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

/**
 * The Chat tab's panel, which also stands beside the run on Watch and
 * Visualization. It stays mounted behind the other tabs, keyed by the run on
 * screen, so both places hold the same conversations, one survives a look at
 * another tab, and a new run starts with none.
 */
export function ChatPanel({ state, active, beside, opened, ask: askedFor, onClose, onOpenPage, savedRun, liveRunKey, savedRunMissing = false, savedRunRead = false, savedRunFailed = false, onRetrySavedRun, feedRead = true, onChatUsage, onStartRun, onOpenWatchTurn, onAddKey }: ChatPanelProps) {
  const scenario = useScenarioContext();
  /** Whether the panel is on screen: it reads the run, the hour's messages and the keys, and draws, in either place. */
  const shows = active || beside;
  const phoneWindow = useMediaQuery('(max-width: 599.98px)');
  // Beside a run the panel is a phone's one column, whatever the window's width (ChatPanel.module.scss).
  const phone = phoneWindow || beside;
  // From 1,100 px the person's turns stand at the left of the messages; below, behind a disclosure of the head.
  const roomForTurns = useMediaQuery('(min-width: 1100px)');
  const besideMessages = roomForTurns && !beside;
  const noticeId = useId();
  const turnsId = useId();
  const listId = useId();
  // How much of the panel the consent bar covers: beside a run it keeps that much room at its foot, as the play bar does.
  const layoutRef = useRef<HTMLDivElement>(null);
  useConsentCover(layoutRef);

  // The run on screen. The panel stays mounted behind the other tabs, so
  // while it is hidden it keeps the reading it had rather than building a
  // new one for every event of a run in flight.
  const heldScreenColonies = useRef<ChatColony[]>(NO_COLONIES);
  const screenColonies = useMemo(() => {
    if (shows) {
      heldScreenColonies.current = state.actorIds.map(id => buildChatColony(
        id,
        state.actors[id]?.leader?.archetype ?? '',
        state.actors[id]?.events ?? [],
      ));
    }
    return heldScreenColonies.current;
  }, [state, shows]);
  const screenHasPeople = screenColonies.some(colony => colony.people.length > 0);
  const readingSaved = savedRun !== null && !savedRunMissing && !savedRunRead && !screenHasPeople;
  // A live run whose first turn has not ended: its people are not here yet.
  const waitingForRun = savedRun === null && !screenHasPeople && state.actorIds.length > 0 && !state.isComplete;
  const [exampleMeanwhile, setExampleMeanwhile] = useState(false);
  /** Whether the address, as this panel mounts, is the example run's as the panel before it left it for a stand-in. */
  const [leftStandIn] = useState(() => addressLeft !== null && addressLeft.standIn && addressStill(addressLeft));
  // An address that names the example run shows its people whatever run is
  // on screen, so a shared link opens the same person for anyone.
  const [exampleAsked, setExampleAsked] = useState(() => active && !leftStandIn && readChatPlace(window.location.href).run === EXAMPLE_RUN);
  /** Whether the people listed are the run on screen's. */
  const listsScreen = screenHasPeople && !exampleAsked;
  const showsExample = exampleAsked || (!screenHasPeople && !readingSaved && (!waitingForRun || exampleMeanwhile));

  // The hour's free messages, the server's figures.
  const { allowance, asked: allowanceAsked, setAllowance } = useChatAllowance(shows);
  const ownKey = shows && hasSessionProviderKey(readTabKeyOverrides());
  /** Whether the free messages' line waits for the server: its place is kept until then. */
  const allowanceWaits = allowanceAsked && !ownKey;

  const { state: example, retry: retryExample } = useChatExampleRun(shows && showsExample);
  const exampleIn = example.status === 'ready';
  const [waitedEnough, setWaitedEnough] = useState(false);
  // The server can have written into the page that this visitor has no run.
  const [noRunWritten] = useState(() => bootAnswer('run') === false);
  const landsLater = exampleIn && !waitedEnough && (allowanceWaits || (!feedRead && !noRunWritten));
  useEffect(() => {
    if (!shows || !exampleIn || waitedEnough) return undefined;
    const timer = window.setTimeout(() => setWaitedEnough(true), TOGETHER_MS);
    return () => window.clearTimeout(timer);
  }, [shows, exampleIn, waitedEnough]);
  const exampleColonies = useMemo(() => (example.status === 'ready' && !landsLater
    ? example.record.leaders.map(leader => buildChatColony(
      leader.name,
      leader.archetype ?? '',
      example.record.events.filter(event => event.leader === leader.name),
    ))
    : NO_COLONIES), [example, landsLater]);

  const colonies = listsScreen ? screenColonies : showsExample ? exampleColonies : NO_COLONIES;
  /**
   * What `/chat` is told the run is: the example, a saved run's id, or the
   * visitor's live run by its key. A run on screen the server holds under
   * no name is asked nothing.
   */
  const runId = listsScreen ? savedRun ?? (liveRunKey ? LIVE_RUN : DETACHED_RUN) : EXAMPLE_RUN;
  const isExample = !listsScreen && showsExample;
  const settlement = (listsScreen
    ? scenario.labels.settlementNoun
    : example.status === 'ready' ? example.record.settlementNoun : undefined) || 'colony';
  const scenarioName = listsScreen ? scenario.labels.name : example.status === 'ready' ? example.record.scenario : '';
  /**
   * The run as the address names it: the example, or the visitor's own
   * live run. A saved run is named by the address it was opened from, and
   * a run this browser alone holds has no name.
   */
  const runInAddress = runId === EXAMPLE_RUN ? EXAMPLE_RUN : runId === LIVE_RUN ? LIVE_RUN : null;

  // The example run opens on Watch only where this server holds its saved session.
  const exampleSession = example.status === 'ready' ? example.record.session ?? null : null;
  const exampleOnWatch = useSavedRunHeld(shows && isExample ? exampleSession : null);

  const [colonyPick, setColonyPick] = useState(0);
  const colonyIndex = colonies[colonyPick]?.people.length
    ? colonyPick
    : Math.max(0, colonies.findIndex(candidate => candidate.people.length > 0));
  const colony: ChatColony | undefined = colonies[colonyIndex];
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = colony?.people.find(person => person.id === selectedId) ?? null;
  const [aloneNote, setAloneNote] = useState<string | null>(null);
  const [phoneView, setPhoneView] = useState<'people' | 'conversation'>('people');
  const inConversation = selected !== null && (!phone || phoneView === 'conversation');

  // Find
  const [query, setQuery] = useState('');
  const findRef = useRef<HTMLInputElement>(null);
  const found = useMemo(() => (colony ? findPeople(colony.people, query) : []), [colony, query]);
  const finding = query.trim() !== '';
  const foundIds = useMemo(() => (finding ? new Set(found.map(person => person.id)) : null), [finding, found]);
  // A colony of 200 people or more: Living and Died switch the list, and
  // its departments stand folded, one open at a time, the open one's rows
  // drawn 40 at a time inside a scroller of their own.
  const large = (colony?.people.length ?? 0) >= LARGE_COLONY;
  /** The side chosen: by Living and Died, or by the choice of a person. */
  const [lifeShown, setLifeShown] = useState<'living' | 'died'>('living');
  const [openDepartment, setOpenDepartment] = useState<string | null>(null);
  const foldScroller = useRef<HTMLDivElement>(null);
  /** Set while the open department is still to scroll to the chosen person. */
  const showChosen = useRef(false);
  const foundLiving = useMemo(() => found.filter(person => person.alive).length, [found]);
  /**
   * The side the list shows: the side chosen, unless Find leaves nobody
   * there and somebody on the other. Find never changes the side chosen,
   * so emptying it shows that side again, with the chosen person in it.
   */
  const side: 'living' | 'died' =
    large && found.length > 0 && (lifeShown === 'living' ? foundLiving : found.length - foundLiving) === 0
      ? (lifeShown === 'living' ? 'died' : 'living')
      : lifeShown;
  const shown = useMemo(
    () => (large ? found.filter(person => person.alive === (side === 'living')) : found),
    [large, found, side],
  );
  const departments = useMemo(() => departmentsOf(shown), [shown]);
  /** Folded where there are more rows than are drawn at a time; a find that leaves 40 or fewer stands open, as in a small colony. */
  const folded = large && shown.length > ROWS_DRAWN;
  const openPeople = folded ? departments.find(department => department.id === openDepartment)?.people ?? NO_PEOPLE : NO_PEOPLE;
  const rowSize = side === 'died' ? DIED_ROW : LIVING_ROW;

  /** Counts each choice of a person, also of the one already chosen: their row is shown again. */
  const [chosenAgain, setChosenAgain] = useState(0);
  // The chosen person's side and department stand open: when they are
  // chosen, chosen again, and when a live run moves them (a death, another
  // department).
  const chosenAlive = selected?.alive;
  const chosenDepartment = selected?.department;
  useEffect(() => {
    if (!large || chosenAlive === undefined || chosenDepartment === undefined) return;
    setLifeShown(chosenAlive ? 'living' : 'died');
    setOpenDepartment(chosenDepartment);
    showChosen.current = true;
  }, [large, selectedId, colonyIndex, chosenAlive, chosenDepartment, chosenAgain]);
  // A department's scroller that opens anew starts at its head: as Find
  // empties and the list folds again, as a search that left the department
  // out empties, on the other side and back, or as the department is opened
  // again. Where the chosen person is in it, it opens on them as well. The
  // scroller stands while its department does, so a search that narrows the
  // department moves nothing. (Declared before the scroll below, which reads
  // it in the same commit.)
  const openScroller = folded && openPeople !== NO_PEOPLE ? `${openDepartment}|${side}` : null;
  useEffect(() => {
    if (openScroller !== null && selectedId !== null) showChosen.current = true;
  }, [openScroller, selectedId]);
  // And the open department scrolls to them, once its rows are there.
  useEffect(() => {
    const scroller = foldScroller.current;
    // Not while the list is off screen, as on a phone behind the conversation: it has no height to scroll by.
    if (!showChosen.current || !folded || !scroller || scroller.clientHeight === 0) return;
    const at = openPeople.findIndex(person => person.id === selectedId);
    if (at < 0) return;
    showChosen.current = false;
    // A row out of view comes to the head of the department's view, not its foot: while Find
    // holds focus the column keeps the field in view as it is typed in, and where the column
    // cannot show the field and the whole department, the department's head is what shows.
    const top = at * rowSize;
    if (top < scroller.scrollTop || top + rowSize > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = top;
    scroller.scrollIntoView({ block: 'nearest' });
  });
  const starters = useMemo<ChatStarter[]>(() => (colony ? startersOf(colony) : []), [colony]);

  // Conversations, one a person a leader a run, kept while the page is open.
  const [threads, setThreads] = useState<Map<string, ChatMessage[]>>(() => new Map());
  const [notes, setNotes] = useState<Map<string, ThreadNote>>(() => new Map());
  const [pending, setPending] = useState<ReadonlySet<string>>(() => new Set());
  // An answer being written: its words so far, by conversation, and the way to stop it.
  const [writing, setWriting] = useState<ReadonlyMap<string, string>>(() => new Map());
  const stops = useRef(new Map<string, AbortController>());
  // Under reduced motion an answer appears whole: its words are not drawn as they arrive.
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const reducedMotionNow = useRef(reducedMotion);
  reducedMotionNow.current = reducedMotion;
  // When each conversation's first question was asked, and the ones that have shown the notice a second time.
  const startedAt = useRef(new Map<string, number>());
  const noticedAgain = useRef(new Set<string>());
  // Whether the browser has a connection, and the conversations whose question waits for one.
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const waiting = useRef(new Map<string, { leader: string; personId: string; how: 'typed' | 'question'; text: string; fromField: boolean; asking?: string }>());
  const conversationIds = useRef(new Map<string, string>());
  // What is typed belongs to the conversation it was typed in.
  const [drafts, setDrafts] = useState<Map<string, string>>(() => new Map());
  const [transportNotice, setTransportNotice] = useState<string>();
  const threadKey = (leader: string, personId: string) => `${runId}\u0000${leader}\u0000${personId}`;
  const selectedKey = colony && selected ? threadKey(colony.leader, selected.id) : null;
  const draft = selectedKey ? drafts.get(selectedKey) ?? '' : '';
  /** Takes away a conversation's sentence that its question waits for a connection. */
  const dropOfflineNote = (key: string) => {
    setNotes(previous => {
      if (previous.get(key)?.kind !== 'offline') return previous;
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
  };
  const setDraftOf = (key: string, next: string | ((current: string) => string)) => {
    setDrafts(previous => {
      const current = previous.get(key) ?? '';
      const value = typeof next === 'function' ? next(current) : next;
      return value === current ? previous : new Map(previous).set(key, value);
    });
  };
  const messages = (selectedKey ? threads.get(selectedKey) : undefined) ?? NO_MESSAGES;
  const note = selectedKey ? notes.get(selectedKey) : undefined;
  const answering = selectedKey !== null && pending.has(selectedKey);
  const written = selectedKey ? writing.get(selectedKey) ?? '' : '';

  // Conversations are kept in this browser, by run: a reload shows them as
  // they were. A run this browser alone holds has no name to keep them under.
  const keptUnder = runId === DETACHED_RUN ? null : runId === LIVE_RUN ? `live:${liveRunKey}` : runId === EXAMPLE_RUN ? EXAMPLE_RUN : `saved:${runId}`;
  /** When each conversation was last added to: the oldest leave storage first. */
  const touched = useRef(new Map<string, number>());
  /** The run whose kept conversations have been read into the page. */
  const [restored, setRestored] = useState<string | null>(null);
  /**
   * The runs this panel has shown and read back, by the run's own word in a
   * conversation's key, each with the name it is kept under. The example
   * run and the run on screen can both be shown by one panel, and an answer
   * can arrive for one while the other is on screen.
   */
  const keptRuns = useRef(new Map<string, string>());
  /**
   * The names whose kept conversations are on the page: a run is written
   * only once the conversations read back for it have been drawn, so
   * reading them never removes the stored copy first.
   */
  const keptDrawn = useRef(new Set<string>());
  const [storageOff, setStorageOff] = useState(false);
  useEffect(() => {
    if (!keptUnder || !colony || restored === keptUnder) return;
    let kept: KeptConversation[] = [];
    try {
      kept = readKept(window.sessionStorage, keptUnder);
    } catch {
      // Storage is off: nothing was kept.
    }
    for (const entry of kept) {
      touched.current.set(entry.key, entry.at);
      if (entry.conversation && !conversationIds.current.has(entry.key)) conversationIds.current.set(entry.key, entry.conversation);
      if (entry.startedAt !== undefined && !startedAt.current.has(entry.key)) startedAt.current.set(entry.key, entry.startedAt);
    }
    if (kept.length > 0) {
      setThreads(previous => {
        const next = new Map(previous);
        for (const entry of kept) if (!next.has(entry.key) && entry.messages.length > 0) next.set(entry.key, entry.messages);
        return next;
      });
    }
    keptRuns.current.set(runId, keptUnder);
    setRestored(keptUnder);
    // Read once a run, when its people are here.
  }, [keptUnder, colony !== undefined, restored]);
  useEffect(() => {
    // `restored` names the run read back last, and it changed in the same
    // update as the threads read for it: with it, those threads are here.
    if (restored !== null) keptDrawn.current.add(restored);
    let refused = false;
    // Each run this panel has read back, so an answer that arrives for the
    // example run after the page moved to the run on screen is kept too.
    for (const [run, name] of keptRuns.current) {
      if (!keptDrawn.current.has(name)) continue;
      const ofThisRun = `${run}\u0000`;
      const conversations: KeptConversation[] = [];
      for (const [key, list] of threads) {
        if (!key.startsWith(ofThisRun)) continue;
        // A question still waiting for its answer is not kept: a reload would show it unanswered.
        const settled = list[list.length - 1]?.role === 'user' ? list.slice(0, -1) : list;
        if (settled.length === 0) continue;
        conversations.push({
          key,
          at: touched.current.get(key) ?? 0,
          conversation: conversationIds.current.get(key),
          startedAt: startedAt.current.get(key),
          messages: settled,
        });
      }
      let took = false;
      try {
        took = writeKept(window.sessionStorage, name, conversations);
      } catch {
        // Storage is off.
      }
      if (!took && conversations.length > 0) refused = true;
    }
    if (keptRuns.current.size > 0) setStorageOff(refused);
    // Written whenever a conversation changes, and when a run has been read back.
  }, [threads, restored]);
  // Questions built by rule from the chosen person's own turns. One that
  // was asked leaves the three; the rest stand again whenever the field is
  // empty and no answer is being written.
  const personQuestions = useMemo<ChatQuestion[]>(() => (colony && selected ? questionsFor(colony, selected) : []), [colony, selected]);
  const questionsLeft = useMemo(
    () => personQuestions.filter(question => {
      // Compared as ask keeps a question: trimmed and cut to the bytes the
      // route takes, so a question built from a very long title still leaves.
      const sent = words.withinBytes(question.sent.trim());
      return !messages.some(message => message.role === 'user' && message.text === sent);
    }),
    [personQuestions, messages],
  );
  const questionsShown = !answering && draft.trim() === '' ? questionsLeft : [];

  // The hour's free messages are spent: this address's, or the whole
  // demo's. Until the hour ends nothing is sent on the host's key, from any
  // conversation; a visitor on their own key has no hourly limit.
  let spent: 'address' | 'demo' | null = null;
  let limitSentence = '';
  let sendOff = '';
  // The visitor's own live run can be answered on the keys it was started
  // with, which this tab may not hold: the server alone knows. Its people
  // are asked until the server shows it counts them against the hour (an
  // answer that carries the hour's figures, or a refusal), and that holds
  // for its hour.
  const [liveCounted, setLiveCounted] = useState<number | null>(null);
  const onHostsCount = runId !== LIVE_RUN || (allowance !== null && liveCounted === allowance.resetAt);
  if (!ownKey && onHostsCount && allowance && allowance.remaining <= 0) {
    spent = allowance.scope ?? 'address';
    limitSentence = spent === 'demo' ? words.demoBusy(allowance.resetAt) : words.limitReached(allowance.limit, allowance.resetAt);
    sendOff = words.offUntil(allowance.resetAt);
  }
  const allowanceLine = ownKey
    ? words.OWN_KEY_LINE
    : allowance && !spent
      ? allowance.remaining > 5 ? words.freeMessages(allowance.limit) : words.freeMessagesLeft(allowance.remaining)
      : '';

  // Chat shows: counted once a page load, with how it came to show. The
  // panel is mounted with the page, so one that is the open tab as it
  // mounts for the first time was opened by the page's address.
  const openAsMounted = useRef(active);
  useEffect(() => {
    if (!active) openAsMounted.current = false;
    if (!shows) return;
    sendChatOpen(beside ? 'beside' : openAsMounted.current && firstMount ? 'address' : hasLinkOrigin() ? 'link' : 'tab');
    firstMount = false;
  }, [active, beside]);

  // The panel is mounted anew for each run on screen. An answer that
  // arrives after it has gone belongs to the run it was asked of: its usage
  // is not added to the run now on screen.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // The run left the screen: an answer still being written for it is stopped.
      for (const stop of stops.current.values()) stop.abort();
    };
  }, []);

  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  /** Where focus goes once the chosen person's conversation is drawn. */
  const focusNext = useRef<'field' | 'log' | 'row' | 'list' | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const rowDomId = (id: string) => `${listId}-row-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`;

  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === 'field') fieldRef.current?.focus();
    else if (target === 'log') logRef.current?.focus();
    // The list, or Find where Find's words match nobody and no list is drawn. A panel that opens on its
    // people opens at its head: the list takes the keys from there, and the arrow keys bring its rows into view.
    else (listRef.current ?? findRef.current)?.focus({ preventScroll: target === 'list' });
  }, [focusTick, selectedId, phoneView, colonyIndex]);

  // A phone turned upright beside the run: the panel covers the run now, and what had focus there is out of reach.
  // Focus comes to the conversation or to the list, never to the field, whose keyboard nobody asked for.
  const stood = useRef({ beside, phoneWindow });
  useEffect(() => {
    const turned = beside && phoneWindow && stood.current.beside && !stood.current.phoneWindow;
    stood.current = { beside, phoneWindow };
    const at = document.activeElement;
    if (!turned || (at !== null && at !== document.body && at.closest('[inert]') === null)) return;
    focusNext.current = selectedId !== null && phoneView === 'conversation' ? 'log' : 'list';
    setFocusTick(tick => tick + 1);
    // The turn alone moves focus, whoever is on screen then.
  }, [beside, phoneWindow]);

  // The messages follow the newest one unless the visitor scrolled up to read.
  const pinned = useRef(true);
  /** The question whose answer the view beside the run was last brought to the head of, by its conversation and its place in it. */
  const headed = useRef<string | null>(null);
  /** Where the view was brought to for it: a scroll that ends there is the panel's own and follows nothing. */
  const headedTop = useRef<number | null>(null);
  useEffect(() => {
    // A conversation cleared begins again: its next first question is another one.
    if (!messages.some(message => message.role === 'user')) headed.current = null;
    const scroller = scrollerRef.current;
    if (!scroller || !pinned.current) return;
    // Beside the run the view is short. A conversation with nothing asked opens at its head, on the notice and the
    // questions, and the events that open under an answer would take its words out of the view: once an answer outgrows
    // it, its question stands at the view's head, with the words under it, and the reader scrolls on. From there the
    // view follows the newest words again once the reader has scrolled to them.
    const at = messages.findLastIndex(message => message.role === 'user');
    scroller.scrollTop = beside && at < 0 ? 0 : scroller.scrollHeight;
    if (!beside) return;
    const question = `${selectedKey}#${at}`;
    const over = logRef.current?.children[at]?.getBoundingClientRect().top;
    if (over === undefined || headed.current === question) return;
    const above = scroller.getBoundingClientRect().top + 12 - over;
    if (above <= 0) return;
    headed.current = question;
    scroller.scrollTop -= above;
    headedTop.current = scroller.scrollTop;
    pinned.current = false;
    // An answer being written grows without a new message: its words keep the end in view too. Beside the run
    // the messages are another width, so their place is found again as the panel comes and goes there.
  }, [messages.length, answering, note, selectedKey, written, beside]);

  // The chosen row stays in view, also when a ring or a link chose it.
  useEffect(() => {
    if (!selectedId || !shows) return;
    document.getElementById(rowDomId(selectedId))?.scrollIntoView({ block: 'nearest' });
    // rowDomId is stable for one mount.
  }, [selectedId, colonyIndex, shows]);

  // The address names who is on screen: run, colony and agent. A choice
  // made on the page is written to it, a new entry for a person so the back
  // key returns to the one chosen before; an address opened, reloaded or
  // reached by the back key is read from it.
  /** The place last read from, or written to, the address: null until the people are here. */
  const placeInAddress = useRef<string | null>(null);
  const [personMissing, setPersonMissing] = useState(false);
  const [otherBrowser, setOtherBrowser] = useState(false);
  /** The run this panel shows, told apart from every other run this page has shown. */
  const runShown = runId === LIVE_RUN ? `${LIVE_RUN}:${liveRunKey ?? ''}` : runId;
  /** Whether this panel has looked at the address yet. */
  const addressSeen = useRef(false);
  /** The same, for what is drawn until then. */
  const [addressRead, setAddressRead] = useState(false);
  /**
   * The run the address named when this panel last wrote it, or the example
   * run where the panel before it left the address for a stand-in; undefined
   * before it wrote any.
   */
  const wroteRun = useRef<string | null | undefined>(leftStandIn ? EXAMPLE_RUN : undefined);
  /** The Chat tab's address with a place of this run in it, noted as the panel's own: it is not read back as a choice. */
  const placeHref = (colonyAt: number, agent: string | null): string => {
    const href = createChatPlaceHref(window.location.href, { run: runInAddress, colony: colonyAt, agent });
    placeInAddress.current = placeMark(readChatPlace(href));
    wroteRun.current = runInAddress;
    addressLeft = { href, run: runShown, standIn: isExample && !exampleAsked && agent === null };
    return href;
  };
  const writePlace = (colonyAt: number, agent: string | null, how: 'push' | 'replace') => {
    if (!active) {
      // Beside the run the address is the open tab's. An address of Chat's that comes back later (the back key) no
      // longer says who is on screen here, so it is read anew.
      if (beside) placeInAddress.current = null;
      return;
    }
    const href = placeHref(colonyAt, agent);
    if (href === window.location.href) return;
    if (how === 'push') window.history.pushState(window.history.state, '', href);
    else window.history.replaceState(window.history.state, '', href);
  };

  /** The latest press that asked for a person here and was answered. */
  const askedPress = useRef(0);
  /** A person asked for who is not here yet is waited for until somebody is chosen in the panel, which is the later choice. */
  const dropAsk = () => {
    if (askedFor === null || askedFor.press === askedPress.current) return;
    askedPress.current = askedFor.press;
    takeLinkOrigin();
  };

  const choose = (person: ChatPerson, focus: 'field' | 'log' = 'field', at: { colony?: number; write?: boolean; from?: ChooseFrom | null } = {}) => {
    dropAsk();
    // Where the choice was made, as a fixed word; null for a choice that is no visitor's (the back key).
    if (at.from !== null) sendPersonChoose(at.from ?? (finding ? 'find' : 'list'));
    focusNext.current = focus;
    setFocusTick(tick => tick + 1);
    setSelectedId(person.id);
    setChosenAgain(count => count + 1);
    setAloneNote(null);
    setPersonMissing(false);
    setOtherBrowser(false);
    setPhoneView('conversation');
    setActiveRowId(person.id);
    // Someone chosen while the example run stands in, or meanwhile while
    // turn 1 runs, asks for that run: when the run's own people arrive, the
    // conversation in view stays, with the key to them over the list. This
    // holds in this panel and in one mounted for the run alike.
    if (isExample && !exampleAsked) setExampleAsked(true);
    pinned.current = true;
    headed.current = null;
    if (at.write !== false) writePlace(at.colony ?? colonyIndex, person.id, 'push');
  };

  const chooseColony = (index: number) => {
    if (index === colonyIndex || !colonies[index]) return;
    dropAsk();
    // The same person stays chosen where they live in that colony too. Two
    // colonies can give one id to two children born in the same year, so
    // the same person is the same id under the same name.
    const stays = selected !== null && colonies[index].people.some(person => person.id === selected.id && person.name === selected.name);
    if (selected && colony && !stays) {
      setAloneNote(words.bornAlone(selected, colony.leader, settlement));
      setSelectedId(null);
      setPhoneView('people');
    } else {
      setAloneNote(null);
    }
    setColonyPick(index);
    setActiveRowId(null);
    setAskingElse(null);
    writePlace(index, stays && selected ? selected.id : null, 'replace');
    if (stays) sendPersonChoose('colony');
  };

  // Reads the address: when Chat opens, when the run's people arrive, and
  // when the back or forward key changes it.
  const selectedIdNow = useRef(selectedId);
  selectedIdNow.current = selectedId;
  const hasPeople = colony !== undefined;
  // A back or forward step that brought a Chat address while another tab
  // was open: the page turns to Chat, and the address it opens on is read as
  // that step, choosing nobody anew.
  const activeNow = useRef(active);
  activeNow.current = active;
  const historyBrought = useRef(false);
  useEffect(() => {
    const onHistory = (event: PopStateEvent) => {
      if (event.isTrusted && !activeNow.current) historyBrought.current = getDashboardTabFromHref(window.location.href) === 'chat';
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
  }, []);
  // Whether a colony of the run on screen that has nobody yet may still get
  // its people: a live run not yet ended, or a saved run still being read.
  const peopleMayArrive = listsScreen && (savedRun !== null ? !savedRunRead : !state.isComplete);

  // The panel opens beside the run, or is asked for a person there. It lists
  // the people of the run on screen, so the example run, asked for on the tab
  // before, gives way to them. Focus goes to the question field of a
  // conversation, else to the list, whose head the panel opens at. A panel
  // that only shows again, as its tab comes back, moves no focus.
  const openedBefore = useRef(0);
  useEffect(() => {
    if (!beside) return;
    if (exampleAsked && screenHasPeople) {
      setSelectedId(null);
      setPhoneView('people');
      setExampleAsked(false);
      return;
    }
    const pressed = opened !== openedBefore.current;
    openedBefore.current = opened;
    if (pressed) {
      // What was said over the list of an address read on the tab.
      setPersonMissing(false);
      setOtherBrowser(false);
    }
    let toList = !inConversation;
    if (askedFor !== null && askedFor.press !== askedPress.current) {
      const theirs = colonies[askedFor.colony]?.people ?? [];
      const person = theirs.find(candidate => candidate.id === askedFor.agentId);
      // A colony with people already here lists everyone in its latest roster: whoever is not in it is not waited for.
      if (person || theirs.length > 0 || !peopleMayArrive) {
        askedPress.current = askedFor.press;
        // Spent, also where nobody is found: a later choice is not counted as this press's own.
        const from = takeLinkOrigin() ?? 'link';
        setAskingElse(null);
        placeInAddress.current = null;
        if (person) {
          if (askedFor.colony !== colonyIndex) setColonyPick(askedFor.colony);
          choose(person, 'field', { write: false, from });
          return;
        }
        setSelectedId(null);
        setPhoneView('people');
        setPersonMissing(true);
        toList = true;
      }
    }
    if (!pressed) return;
    focusNext.current = toList ? 'list' : 'field';
    setFocusTick(tick => tick + 1);
    // `choose` only sets state; the effect follows the presses and the people on screen.
  }, [beside, opened, askedFor, exampleAsked, screenHasPeople, colonies, peopleMayArrive]);

  /**
   * Goes on from beside the run to the Chat tab, on who is on screen here.
   * The tab's address names them, noted as the panel's own, so nobody is
   * chosen anew, and focus stays in the conversation.
   */
  const openPage = () => {
    const agent = selected?.id ?? null;
    placeHref(colonyIndex, agent);
    addressSeen.current = true;
    setMoreOpen(false);
    focusNext.current = selected && (!phoneWindow || phoneView === 'conversation') ? 'field' : 'list';
    setFocusTick(tick => tick + 1);
    onOpenPage(agent, colonyIndex);
  };
  useEffect(() => {
    if (!active || !hasPeople) return undefined;
    const read = (fromHistory = false) => {
      const place = readChatPlace(window.location.href);
      const mark = placeMark(place);
      if (!addressSeen.current) {
        addressSeen.current = true;
        // The address as another run's panel left it names that run's person: nobody is chosen for this run.
        // A name pressed on another tab since wrote this run's person there, whatever the address held before.
        if (addressLeft !== null && addressStill(addressLeft) && addressLeft.run !== runShown && !hasLinkOrigin()) {
          writePlace(colonyIndex, null, 'replace');
          return;
        }
      }
      // This panel wrote the address for the run it then showed, and shows
      // another now: the example run stood in until the run's own people
      // arrived. The address follows the people on screen, so a reload
      // opens them and not the stand-in.
      if (placeInAddress.current === mark && wroteRun.current !== undefined && wroteRun.current !== runInAddress && !exampleAsked) {
        const still = colonies[colonyIndex]?.people.some(person => person.id === selectedIdNow.current) ? selectedIdNow.current : null;
        writePlace(colonyIndex, still, 'replace');
        return;
      }
      // A link pressed for the person already chosen still opens their conversation: the address is
      // the same, and the press is new.
      if (placeInAddress.current === mark && (fromHistory || !hasLinkOrigin())) return;
      // An address that names no place takes the one on screen. One that
      // carries the old link to a person by name is left to that link's own reader.
      if (place.run === null && place.colony === null && place.agent === null) {
        if (!/^#chat=/.test(window.location.hash)) writePlace(colonyIndex, selectedIdNow.current, 'replace');
        return;
      }
      // The example run, asked for by name while another run is on screen, or left for it.
      if (screenHasPeople && (place.run === EXAMPLE_RUN) !== exampleAsked) {
        setExampleAsked(place.run === EXAMPLE_RUN);
        // The person is read once the other run's people are drawn; a back or forward step stays one then.
        if (fromHistory) historyBrought.current = true;
        return;
      }
      // A run that was another browser's own live run: the example run's people stand in, and the address says so.
      if (isExample && place.run !== null && place.run !== EXAMPLE_RUN) {
        // Until the page has read its feed it cannot tell: the visitor's own live run may be on its way, and
        // the address is left as it is for that run's people to read.
        if (!feedRead) return;
        // This browser's own live run, whose people have not arrived: the address waits for them.
        if (place.run === LIVE_RUN && liveRunKey && !screenHasPeople && !state.isComplete) return;
        setOtherBrowser(true);
        setPersonMissing(false);
        setSelectedId(null);
        setPhoneView('people');
        writePlace(colonyIndex, null, 'replace');
        return;
      }
      // A person in a colony of this run whose people have not arrived yet:
      // the address waits, unread, and is read again when they come. Once
      // the run has ended, someone not there is missing.
      if (place.agent !== null && place.colony !== null && colonies[place.colony]?.people.length === 0 && peopleMayArrive
        && (place.run === null || place.run === runInAddress)) return;
      placeInAddress.current = mark;
      const named = place.colony !== null && colonies[place.colony]?.people.length ? place.colony : null;
      // A person named in a run that is not the one shown, or in a colony this run does not
      // hold, is not looked for elsewhere: someone else of the same id could answer to the name.
      if (place.agent !== null && ((place.colony !== null && named === null) || place.badColony === true || (place.run !== null && place.run !== runInAddress))) {
        // A link that found nobody is spent: a later choice is not counted as its own.
        if (!fromHistory) takeLinkOrigin();
        setSelectedId(null);
        setPhoneView('people');
        setPersonMissing(true);
        return;
      }
      // The colony the address names is the one on screen, whoever it names there.
      if (named !== null && named !== colonyIndex) setColonyPick(named);
      if (place.agent === null) {
        setSelectedId(null);
        setPhoneView('people');
        setPersonMissing(false);
        return;
      }
      // In the colony the address names; with none named, the colony on screen first.
      const order = named !== null ? [named] : [colonyIndex, ...colonies.map((_, index) => index).filter(index => index !== colonyIndex)];
      for (const index of order) {
        const person = colonies[index]?.people.find(candidate => candidate.id === place.agent);
        if (!person) continue;
        if (index !== colonyIndex && index !== named) setColonyPick(index);
        // A link pressed on Watch, in Reports or on Visualization says so; the back and forward keys choose nobody anew.
        choose(person, 'field', { write: false, from: fromHistory ? null : takeLinkOrigin() ?? 'link' });
        return;
      }
      // Not there yet while the run's people may still arrive: until its
      // first snapshot a live run lists only those who have spoken. The
      // address waits, unread, and is read again as people arrive.
      if (peopleMayArrive) {
        placeInAddress.current = null;
        return;
      }
      if (!fromHistory) takeLinkOrigin();
      setSelectedId(null);
      setPhoneView('people');
      setPersonMissing(true);
    };
    // Taken before the read, which can keep it for the next one.
    const brought = historyBrought.current;
    historyBrought.current = false;
    read(brought);
    setAddressRead(true);
    // The back key can bring another tab's address before the page has changed tabs: it is that tab's, and is left as it is.
    const onHistory = () => {
      if (getDashboardTabFromHref(window.location.href) === 'chat') read(true);
    };
    window.addEventListener('popstate', onHistory);
    return () => window.removeEventListener('popstate', onHistory);
    // `choose` and `writePlace` only set state and the address; the effect follows the people on screen.
  }, [active, hasPeople, colonies, colonyIndex, exampleAsked, isExample, screenHasPeople, feedRead, peopleMayArrive]);

  // The page's title names the person while they are chosen.
  const selectedName = active && selected ? selected.name : null;
  useEffect(() => {
    if (selectedName === null || !selected) return undefined;
    const before = document.title;
    document.title = words.pageTitle(selected);
    return () => {
      document.title = before;
    };
    // The title follows the name alone.
  }, [selectedName]);

  // A link that names a person (`#chat=Name`, written by Visualization's
  // person card) chooses them once the run's people are here. Each hash is
  // acted on once, so a later choice in the list is not undone.
  const handledHash = useRef<string | null>(null);
  useEffect(() => {
    const readHash = () => {
      const hash = window.location.hash;
      const match = hash.match(/^#chat=([^&]+)/);
      if (!match || handledHash.current === hash) return;
      let name: string;
      try {
        name = decodeURIComponent(match[1]);
      } catch {
        return;
      }
      const order = [colonyIndex, ...colonies.map((_, index) => index).filter(index => index !== colonyIndex)];
      for (const index of order) {
        const person = colonies[index]?.people.find(candidate => candidate.name === name);
        if (!person) continue;
        handledHash.current = hash;
        setColonyPick(index);
        choose(person, 'field', { colony: index, from: takeLinkOrigin() ?? 'link' });
        return;
      }
    };
    readHash();
    window.addEventListener('hashchange', readHash);
    return () => window.removeEventListener('hashchange', readHash);
    // `choose` only sets state; the effect follows the people on screen.
  }, [colonies, colonyIndex]);

  // The / key puts the cursor in Find, from anywhere on the tab but a field.
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      if (!findRef.current || findRef.current.offsetParent === null) return;
      event.preventDefault();
      findRef.current.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  /**
   * Whether the page may send now. A visitor's own key is never sent over
   * plain HTTP from a network address; the conversation says so and keeps
   * what was typed.
   */
  const maySend = (): boolean => {
    const transportError = visitorKeyTransportError(sessionProviderKeys(readTabKeyOverrides()));
    setTransportNotice(transportError);
    return !transportError;
  };

  /**
   * Puts a question to a person. `paired` is the asking of a question put
   * again beside another answer (Ask the same…): it waits for a connection
   * as itself, apart from that conversation's field, and keeps its id.
   */
  const ask = async (question: string, toColony: ChatColony, person: ChatPerson, how: 'typed' | 'question' = 'typed', paired?: string) => {
    // No message passes what the route takes, whoever wrote it: the field, or a question built from the run's own words.
    const message = words.withinBytes(question.trim());
    const key = threadKey(toColony.leader, person.id);
    if (!message || pending.has(key)) return;
    // Each asking has an id of its own; a question put beside another answer keeps the one its pairing holds.
    const asking = paired ?? newConversationId();
    // A run loaded from a file or restored from this browser's history is
    // on no server: nothing is sent, least of all to another run the server
    // holds for this visitor. The question is kept.
    if (runId === DETACHED_RUN) {
      setNotes(previous => new Map(previous).set(key, { kind: 'let-go', asking }));
      setDraftOf(key, current => current || message);
      return;
    }
    // The hour's free messages are spent: the question stays in its field until sending opens again.
    // The tab's own key is read now, not as the screen last drew it: it lifts the limit also for a
    // question sent while Chat is behind another tab.
    if (spent && !hasSessionProviderKey(readTabKeyOverrides())) {
      setDraftOf(key, current => current || message);
      return;
    }
    // With no connection the question is kept in the field and sent when the connection is back.
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      // A question asked for a conversation whose field already holds other words waits as itself:
      // those words are a draft nobody chose to send.
      // So does a question put beside another answer, which is not that conversation's to edit: it keeps its asking.
      const held = (drafts.get(key) ?? '').trim();
      waiting.current.set(key, {
        leader: toColony.leader, personId: person.id, how, text: message,
        fromField: paired === undefined && (held === '' || held === message),
        ...(paired !== undefined ? { asking: paired } : {}),
      });
      setNotes(previous => new Map(previous).set(key, { kind: 'offline', asking }));
      if (paired === undefined) setDraftOf(key, current => current || message);
      return;
    }
    // A conversation that holds as much as the route takes is cleared to go on, whoever asks: the
    // field, a starting row, a question built from the person's turns, one that waited for a connection.
    if (conversationFull(threads.get(key) ?? [], message)) {
      setDraftOf(key, current => current || message);
      return;
    }
    if (!maySend()) {
      // The page refuses the send (a visitor's own key over plain HTTP): the
      // question goes back to its field, as Send keeps it there, and nothing
      // waits for a connection any more.
      setDraftOf(key, current => current || message);
      dropOfflineNote(key);
      return;
    }
    const providerKeys = sessionProviderKeys(readTabKeyOverrides());
    const sentTo = runId;
    const history = historyWithin(threads.get(key) ?? [], message);
    sendMessageSend(how, (threads.get(key) ?? []).length === 0);
    /** How the answer ended, as a fixed word. */
    let result: AnswerResult = 'answered';
    /** Whether the answer's words arrived without the event that ends it. */
    let cutShort = false;
    const now = Date.now();
    touched.current.set(key, now);
    const started = startedAt.current.get(key);
    if (started === undefined) startedAt.current.set(key, now);
    const noticeAgain = started !== undefined && now - started > NOTICE_AGAIN_MS && !noticedAgain.current.has(key);
    if (noticeAgain) noticedAgain.current.add(key);
    let conversation = conversationIds.current.get(key);
    if (!conversation) {
      conversation = newConversationId();
      conversationIds.current.set(key, conversation);
    }
    // Clear gives the conversation a new id: what this request brings back
    // belongs to the conversation that asked, and is dropped once that one is cleared.
    const asked = conversation;
    const stillThis = () => conversationIds.current.get(key) === asked;
    pinned.current = true;
    setThreads(previous => new Map(previous).set(key, [
      ...(previous.get(key) ?? []),
      { role: 'user', text: message, id: asking, ...(noticeAgain ? { noticeBefore: true } : {}) },
    ]));
    setNotes(previous => {
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
    setPending(previous => new Set(previous).add(key));
    const stop = new AbortController();
    stops.current.set(key, stop);

    let unanswered: ThreadNote | null = null;
    /** The words of the answer that have arrived so far, drawn at most once a frame. */
    let arrived = '';
    let frame = 0;
    const drawArrived = () => {
      frame = 0;
      setWriting(previous => new Map(previous).set(key, arrived));
    };
    try {
      const response = await fetch('/chat', {
        method: 'POST',
        // The run this tab started answers it whichever visitor id the browser holds now.
        headers: { 'Content-Type': 'application/json', ...(sentTo === LIVE_RUN ? tabRunHeader(liveRunKey) : {}) },
        signal: stop.signal,
        body: JSON.stringify({
          agentId: person.id,
          leader: toColony.leader,
          message,
          history,
          conversation,
          // The answer comes as it is written, and whole in its last event.
          stream: true,
          // A live run is named by its key, so a page that shows one run is
          // never answered from another; any other run by its name.
          ...(sentTo === LIVE_RUN ? { runKey: liveRunKey } : { run: sentTo }),
          ...providerKeys,
        }),
      });
      type Answer = {
        reply?: unknown; code?: unknown; provider?: unknown; aiAuthorship?: { model?: unknown };
        usage?: { totalTokens?: number; costUSD?: number }; limit?: number; resetAt?: number;
        sources?: unknown; seconds?: unknown;
      };
      let data: Answer;
      if (response.ok && response.body && (response.headers.get('content-type') ?? '').includes('text/event-stream')) {
        const streamed = await readAnswerStream(response.body, soFar => {
          arrived = soFar;
          if (!reducedMotionNow.current && !frame) frame = requestAnimationFrame(drawArrived);
        });
        // The words arrived and the event that ends the answer did not: the
        // answer stands as it arrived, without the records it drew on.
        data = (streamed.answer as Answer | null)
          ?? (streamed.failed ? { code: streamed.failed.code, provider: streamed.failed.provider } : streamed.words ? { reply: streamed.words } : {});
        // Its words stand as the answer, and it is counted as one that did not finish.
        if (!streamed.answer) cutShort = true;
      } else {
        // A request refused before the model was asked, and a server that does not stream, answer in JSON.
        data = await response.json().catch(() => ({})) as Answer;
      }
      if (data.code === 'key_refused') markKeyRefused(typeof data.provider === 'string' ? data.provider : undefined);
      const figures = readAllowance(data);
      if (figures) {
        // A refusal says whose hour is spent: this address's, or the whole demo's.
        if (data.code === 'limit_demo') setAllowance({ ...figures, scope: 'demo' }, true);
        else if (data.code === 'limit_visitor') setAllowance({ ...figures, scope: 'address' }, true);
        else setAllowance(figures);
        // The server counted a chat with the live run against the hour: an
        // answer carries the hour's figures only where it ran on the host's
        // key, and a refusal says so. Its people wait with everyone's once
        // the hour is spent, from the answer that spent it.
        // An answer of an hour before that arrives late never takes the mark back to that hour.
        if (sentTo === LIVE_RUN && (response.ok || data.code === 'limit_demo' || data.code === 'limit_visitor')) {
          setLiveCounted(current => (current !== null && current > figures.resetAt ? current : figures.resetAt));
        }
      }
      if (response.ok && typeof data.reply === 'string' && data.reply) {
        const reply = data.reply;
        const model = typeof data.aiAuthorship?.model === 'string' ? data.aiAuthorship.model : undefined;
        const answered: ChatMessage = {
          role: 'person',
          text: reply,
          model,
          sources: readSources(data.sources),
          ...(typeof data.seconds === 'number' ? { seconds: data.seconds } : {}),
          ...(data.usage?.totalTokens ? { tokens: data.usage.totalTokens } : {}),
          // The cost is the visitor's to know where the answer ran on their own key.
          ...(Object.keys(providerKeys).length > 0 && data.usage?.costUSD ? { cost: data.usage.costUSD } : {}),
        };
        if (stillThis()) setThreads(previous => new Map(previous).set(key, [...(previous.get(key) ?? []), answered]));
        // Bubble the chat turn's token/cost usage up so the footer can
        // add it to the simulation-cost total: the run on screen's alone,
        // never a chat with the example run's people.
        if (data.usage && onChatUsage && sentTo !== EXAMPLE_RUN && mounted.current) {
          onChatUsage({ totalTokens: data.usage.totalTokens ?? 0, costUSD: data.usage.costUSD ?? 0 });
        }
      } else if (data.code === 'no_run' || data.code === 'run_cleared' || data.code === 'not_your_run') {
        unanswered = { kind: 'let-go' };
      } else if (data.code === 'run_gone') {
        unanswered = { kind: 'gone' };
      } else if (data.code === 'limit_visitor' || data.code === 'limit_demo') {
        unanswered = { kind: 'limit' };
        result = data.code;
      } else if (data.code === 'host_closed') {
        unanswered = { kind: 'host-closed' };
      } else if (data.code === 'busy') {
        unanswered = { kind: 'busy' };
        result = 'busy';
      } else {
        unanswered = { kind: 'failed' };
      }
    } catch {
      if (!stop.signal.aborted && arrived) {
        // The connection dropped after words had arrived: they stand as the
        // answer, without the records it drew on, as when the stream ends
        // before its last event.
        const part = arrived;
        if (stillThis()) setThreads(previous => new Map(previous).set(key, [...(previous.get(key) ?? []), { role: 'person', text: part, sources: null }]));
        cutShort = true;
      } else if (!stop.signal.aborted) {
        unanswered = { kind: 'failed' };
      } else if (arrived) {
        // Stopped: the part that arrived is kept as the answer it is.
        const part = arrived;
        if (stillThis()) setThreads(previous => new Map(previous).set(key, [...(previous.get(key) ?? []), { role: 'person', text: part, stopped: true }]));
        result = 'stopped';
      } else {
        unanswered = { kind: 'stopped' };
        result = 'stopped';
      }
    }
    // Every refusal that is no limit, no stop and no busy server is a failed answer.
    sendAnswer((unanswered || cutShort) && result === 'answered' ? 'failed' : result);
    stops.current.delete(key);
    if (frame) cancelAnimationFrame(frame);
    setWriting(previous => {
      if (!previous.has(key)) return previous;
      const next = new Map(previous);
      next.delete(key);
      return next;
    });

    if (unanswered && stillThis()) {
      if (noticeAgain) noticedAgain.current.delete(key);
      // The question is kept: it leaves the log and goes back to the field,
      // where Try again, or Send, sends it once more.
      const kept = unanswered;
      setThreads(previous => {
        const list = [...(previous.get(key) ?? [])];
        for (let index = list.length - 1; index >= 0; index--) {
          if (list[index].role === 'user' && list[index].id === asking) {
            list.splice(index, 1);
            break;
          }
        }
        return new Map(previous).set(key, list);
      });
      // A spent hour is said once, over the field of every conversation, from the server's figures.
      if (kept.kind !== 'limit') setNotes(previous => new Map(previous).set(key, { ...kept, asking }));
      setDraftOf(key, current => current || message);
    }
    setPending(previous => {
      const next = new Set(previous);
      next.delete(key);
      return next;
    });
  };

  // A conversation holds at most what the route takes as history: 32
  // earlier messages, or 32,768 bytes of them with the next one. One that
  // has reached either is full, and is cleared to go on.
  const earlierBytes = useMemo(() => {
    const encoder = new TextEncoder();
    return messages.reduce((sum, message) => sum + encoder.encode(message.text).length, 0);
  }, [messages]);
  // The draft is measured as `ask` sends it, trimmed and cut to the route's
  // bytes, so spaces around a question never make it seem not to fit.
  const full = messages.length >= HISTORY_MESSAGES
    || earlierBytes + Math.max(1, new TextEncoder().encode(words.withinBytes(draft.trim())).length) > HISTORY_BYTES;

  const sendDraft = () => {
    if (!colony || !selected || !selectedKey || !draft.trim() || answering || spent || full) return;
    if (runId !== DETACHED_RUN && !maySend()) return;
    const question = draft;
    setDraftOf(selectedKey, '');
    void ask(question, colony, selected);
  };

  // Take a conversation away, or clear it.
  const [clearAsked, setClearAsked] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [copiedAll, setCopiedAll] = useState<'no' | 'yes' | 'refused'>('no');
  const [said, setSaid] = useState('');
  const clearKey = useRef<HTMLButtonElement>(null);
  const keepKey = useRef<HTMLButtonElement>(null);
  const moreKey = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  /** Where focus returns once Clear's question or the sheet has gone. */
  const focusBack = useRef(false);
  /** The conversation a copy still on its way was asked from: another one chosen, or a Clear, lets its result go. */
  const copyingFor = useRef<string | null>(null);
  useEffect(() => {
    setClearAsked(false);
    setMoreOpen(false);
    setCopiedAll('no');
    setSaid('');
    copyingFor.current = null;
  }, [selectedKey]);
  useEffect(() => {
    if (clearAsked) keepKey.current?.focus();
    else if (moreOpen) sheet.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    else if (focusBack.current) {
      focusBack.current = false;
      // Clear where the three keys stand; More where the head is narrow.
      const clear = clearKey.current;
      (clear && clear.offsetParent !== null && !clear.disabled ? clear : moreKey.current)?.focus();
    }
  }, [clearAsked, moreOpen]);
  useEffect(() => {
    if (copiedAll !== 'yes') return undefined;
    const timer = window.setTimeout(() => setCopiedAll('no'), 2_000);
    return () => window.clearTimeout(timer);
  }, [copiedAll]);

  const leaderShown = colony ? state.actors[colony.leader]?.leader?.name || colony.leader : '';
  const takeAwayHead = (): ConversationHead | null => (colony && selected ? {
    first: conversationFirstLine(selected.name, leaderShown, scenarioName),
    run: words.runLine(scenarioName, isExample, runSpan(colony)),
    name: selected.name,
    who: words.headLine(selected, leaderShown, settlement),
    notice: words.NOTICE,
  } : null);
  const copyConversation = async () => {
    const head = takeAwayHead();
    if (!head || !selectedKey) return;
    const from = selectedKey;
    copyingFor.current = from;
    try {
      await navigator.clipboard.writeText(conversationText(head, messages));
      // Said only where the conversation it was asked from is still the one shown.
      if (copyingFor.current !== from) return;
      setCopiedAll('yes');
      setSaid(words.COPIED);
    } catch {
      if (copyingFor.current !== from) return;
      setCopiedAll('refused');
    }
  };
  const downloadConversation = () => {
    const head = takeAwayHead();
    if (!head || !selected) return;
    const url = URL.createObjectURL(new Blob([conversationMarkdown(head, messages)], { type: 'text/markdown;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = conversationFileName(selected.name, scenarioName);
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
  };
  const closeMore = () => {
    focusBack.current = true;
    setMoreOpen(false);
  };
  const askToClear = () => {
    setMoreOpen(false);
    setClearAsked(true);
  };
  const keepConversation = () => {
    focusBack.current = true;
    setClearAsked(false);
  };
  const clearConversation = () => {
    if (!selectedKey) return;
    const key = selectedKey;
    const cleared = conversationIds.current.get(key);
    // A new id at once, with or without a connection: no later question reaches the cleared session.
    conversationIds.current.set(key, newConversationId());
    stops.current.get(key)?.abort();
    startedAt.current.delete(key);
    noticedAgain.current.delete(key);
    touched.current.delete(key);
    waiting.current.delete(key);
    setThreads(previous => {
      if (!previous.has(key)) return previous;
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
    setNotes(previous => {
      if (!previous.has(key)) return previous;
      const next = new Map(previous);
      next.delete(key);
      return next;
    });
    setEventsToggled(previous => new Map([...previous].filter(([at]) => !at.startsWith(`${key}#`))));
    setClearAsked(false);
    setCopiedAll('no');
    copyingFor.current = null;
    setSaid(words.CLEARED);
    focusNext.current = 'field';
    setFocusTick(tick => tick + 1);
    // The server lets go of the agent that holds what was said; without a connection its pool does in time.
    if (cleared && (typeof navigator === 'undefined' || navigator.onLine)) {
      void fetch('/chat/forget', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(runId === LIVE_RUN ? tabRunHeader(liveRunKey) : {}) },
        body: JSON.stringify({ conversation: cleared }),
      }).catch(() => undefined);
    }
  };
  const nothingAsked = messages.length === 0;
  /** One of the three keys, as a key of the head's row or a row of the sheet. */
  const takeAwayKey = (which: 'copy' | 'download' | 'clear', row: boolean) => {
    const label = which === 'copy' ? (copiedAll === 'yes' && !row ? words.COPIED : words.COPY) : which === 'download' ? words.DOWNLOAD : words.CLEAR;
    const inactive = nothingAsked || (which === 'clear' && answering);
    return (
      <button
        key={which}
        ref={which === 'clear' && !row ? clearKey : undefined}
        type="button"
        className={row ? styles.sheetRow : styles.textKey}
        disabled={inactive}
        aria-label={nothingAsked ? `${label}. ${words.NOTHING_TO[which]}` : undefined}
        onClick={() => {
          if (which === 'clear') {
            askToClear();
            return;
          }
          if (row) closeMore();
          if (which === 'copy') void copyConversation();
          else downloadConversation();
        }}
      >
        {label}
      </button>
    );
  };

  /** Ends the answer being written where it is. */
  const stopAnswer = () => {
    if (selectedKey) stops.current.get(selectedKey)?.abort();
  };
  /** Whether Send has nothing to send, or may not send: said in its name, and it takes no press. */
  const sendInactive = !answering && (!draft.trim() || spent !== null || full);

  // The connection: a question sent without one waits in its field and is
  // sent when the connection is back.
  const sendWaiting = useRef<() => void>(() => undefined);
  sendWaiting.current = () => {
    for (const [key, kept] of [...waiting.current]) {
      waiting.current.delete(key);
      // A conversation's key begins with its run: a question typed to a
      // person of the example run is never sent to the run that came on
      // screen since, whoever of that run shares the id.
      const ofThisRun = key.startsWith(`${runId}\u0000`);
      const toColony = ofThisRun ? colonies.find(candidate => candidate.leader === kept.leader) : undefined;
      const person = toColony?.people.find(candidate => candidate.id === kept.personId);
      const question = kept.fromField ? drafts.get(key) ?? '' : kept.text;
      // Nothing waits any more: the sentence that says a question does goes
      // with it, and what the send then meets (a limit, a full conversation,
      // a failure) says so in its own words.
      dropOfflineNote(key);
      if (!toColony || !person || !question.trim()) continue;
      if (kept.fromField) setDraftOf(key, '');
      // A question from the person's turns that waited as it was is still that question; one edited meanwhile was typed.
      // A question put beside another answer goes as the same asking, so its pairing finds the answer.
      void ask(question, toColony, person, kept.how === 'question' && question.trim() === kept.text ? 'question' : 'typed', kept.asking);
    }
  };
  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      sendWaiting.current();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // What is left of the bytes one message may take, said from under 200.
  const draftBytes = useMemo(() => new TextEncoder().encode(draft).length, [draft]);
  const bytesLeft = words.MESSAGE_BYTES - draftBytes;
  const lengthLine = bytesLeft <= 0 ? words.AT_LONGEST : bytesLeft < words.BYTES_LEFT_FROM ? words.bytesLeft(bytesLeft) : '';

  const onFieldKey = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    sendDraft();
  };

  const startRunHref = createDashboardTabHref(window.location.href, 'quickstart');
  const startRun = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    onStartRun();
  };
  const startRunLink = <a className={styles.link} href={startRunHref} onClick={startRun}>{words.START_A_RUN}</a>;
  const addKeyLink = (
    <a
      className={`${styles.textKey} ${styles.keyLink}`}
      href={createSettingsKeyHref(window.location.href)}
      onClick={event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        onAddKey();
      }}
    >
      {words.ADD_A_KEY}
    </a>
  );
  /** The sentence for a spent hour, with the way on: when sending opens again, and the visitor's own key. */
  const limitBlock = limitSentence && (
    <div className={styles.limit} role="status">
      <p className={styles.problem}><WarningGlyph />{limitSentence}</p>
      <p className={styles.keys}>{addKeyLink}</p>
    </div>
  );
  /** Why a key that sends a question is inactive, for its name: '' while it is active. */
  const cannotSend = spent ? sendOff : !online ? words.OFFLINE : '';

  // The list's rows in the order they stand, for the arrow keys.
  const rows = folded ? openPeople : departments.flatMap(department => department.people);
  const onListKey = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (rows.length === 0) return;
    const at = rows.findIndex(person => person.id === (activeRowId ?? selectedId));
    let next = at;
    if (event.key === 'ArrowDown') next = at < 0 ? 0 : Math.min(rows.length - 1, at + 1);
    else if (event.key === 'ArrowUp') next = at < 0 ? 0 : Math.max(0, at - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = rows.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (at >= 0) pressPerson(rows[at]);
      return;
    } else if (event.key === 'Escape' && askingElse !== null) {
      // Escape gives the choice of someone else up.
      event.preventDefault();
      giveUpAskingElse();
      return;
    } else return;
    event.preventDefault();
    setActiveRowId(rows[next].id);
    const scroller = folded ? foldScroller.current : null;
    if (scroller) {
      // The row may not be drawn yet: the scroller is moved by the row's place.
      scroller.scrollTop = scrollToRow(next, rowSize, scroller.scrollTop, scroller.clientHeight);
    } else {
      document.getElementById(rowDomId(rows[next].id))?.scrollIntoView({ block: 'nearest' });
    }
  };

  /** One person's row of the list; in a window of rows it has one height and says its place among them all. */
  const personRow = (person: ChatPerson, windowed?: { place: number; of: number }) => {
    if (!colony) return null;
    const asked = threads.get(threadKey(colony.leader, person.id))?.length ?? 0;
    const chosen = person.id === selectedId;
    return (
      <div
        key={person.id}
        id={rowDomId(person.id)}
        role="option"
        aria-selected={chosen}
        aria-label={words.rowName(person)}
        aria-posinset={windowed?.place}
        aria-setsize={windowed?.of}
        className={[
          styles.row,
          windowed ? styles.rowFixed : '',
          chosen ? styles.rowChosen : '',
          person.id === activeRowId ? styles.rowActive : '',
        ].filter(Boolean).join(' ')}
        style={windowed ? { blockSize: rowSize } : undefined}
        data-person={person.id}
        onClick={() => pressPerson(person)}
      >
        <span className={styles.rowWords}>
          <span className={styles.name} translate="no">{person.name}</span>
          <span className={styles.quiet}>{words.rowLine(person)}</span>
          {!person.alive && (
            <span className={styles.died}>
              <svg className={styles.diedRing} viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
                <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              </svg>
              {words.diedWords(person)}
            </span>
          )}
        </span>
        {asked > 0 && !chosen && (
          <span className={styles.count}>{`${asked} ${asked === 1 ? 'message' : 'messages'}`}</span>
        )}
      </div>
    );
  };

  const [turnsOpen, setTurnsOpen] = useState(false);
  // Below 1,100 px: the two disclosures of the conversation's head.
  const [livedOpen, setLivedOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  /**
   * Opens or folds one of the two. What opens stands at the head of the
   * messages, so they scroll to it: a reader far down a long conversation
   * sees what the key they pressed opened.
   */
  const toggleHeadPart = (isOpen: boolean, set: (next: boolean) => void) => {
    set(!isOpen);
    if (isOpen) return;
    pinned.current = false;
    requestAnimationFrame(() => {
      if (scrollerRef.current) scrollerRef.current.scrollTop = 0;
    });
  };

  // The events an answer drew on. The latest answer's stand open; any
  // other answer's open and fold by its own key.
  const [eventsToggled, setEventsToggled] = useState<Map<string, boolean>>(() => new Map());
  const lastAnswer = messages.reduce((last, message, index) => (message.role === 'person' ? index : last), -1);
  const eventsOpen = (index: number) => (selectedKey ? eventsToggled.get(`${selectedKey}#${index}`) : undefined) ?? index === lastAnswer;
  const toggleEvents = (index: number) => {
    if (!selectedKey) return;
    const at = `${selectedKey}#${index}`;
    setEventsToggled(previous => new Map(previous).set(at, !eventsOpen(index)));
  };
  // The answer beside one, to the same question put again: its events fold by its own key, and stand open at first.
  const besideEventsOpen = (index: number) => (selectedKey ? eventsToggled.get(`${selectedKey}#b${index}`) : undefined) ?? true;
  const toggleBesideEvents = (index: number) => {
    if (!selectedKey) return;
    const at = `${selectedKey}#b${index}`;
    setEventsToggled(previous => new Map(previous).set(at, !besideEventsOpen(index)));
  };
  const namedTurns = (index: number) => new Set((messages[index]?.sources ?? []).filter(source => source.named).map(source => source.turn));

  /** The question an answer of the conversation on screen answers. */
  const questionAt = (index: number) => messages.slice(0, index).reverse().find(earlier => earlier.role === 'user')?.text ?? '';
  /**
   * The second answer of a pairing, as the other conversation holds it. The
   * pairing names the place its question took there, so it is the answer
   * to that asking and to no earlier or later one of the same words.
   * `gone` where that conversation no longer holds the asking and nothing
   * says why (it was cleared, or left storage): the pairing is over.
   */
  const secondOf = (beside: NonNullable<ChatMessage['beside']>, question: string):
    | { state: 'answered'; message: ChatMessage }
    | { state: 'answering' }
    | { state: 'unanswered'; kind: ThreadNote['kind'] }
    | { state: 'gone' } => {
    const list = threads.get(beside.thread) ?? [];
    // The asking itself, by its id: one refused and taken back, or cleared, is not there, and the same words asked again are another.
    const at = pairedAskingAt(list, beside, question);
    const asked = at >= 0;
    if (asked && list[at + 1]?.role === 'person') return { state: 'answered', message: list[at + 1] };
    if (asked && pending.has(beside.thread)) return { state: 'answering' };
    // A refusal stands beside the answer only where it is of the paired asking: another question's
    // refusal there, after a Clear or asked straight in that conversation, is not this pairing's.
    const why = notes.get(beside.thread);
    return why && (beside.asking === undefined || why.asking === beside.asking) ? { state: 'unanswered', kind: why.kind } : { state: 'gone' };
  };
  /**
   * Whether the conversation on screen holds two answers that stand beside
   * each other: an answer with a pairing whose other person is in the run
   * and whose second answer the other conversation still holds.
   */
  const holdsPair = messages.some((message, index) => {
    const beside = message.beside;
    if (!beside || message.role !== 'person' || message.stopped) return false;
    const otherColony = colonies.find(candidate => candidate.leader === beside.leader);
    if (!otherColony?.people.some(candidate => candidate.id === beside.personId)) return false;
    return secondOf(beside, questionAt(index)).state !== 'gone';
  });
  // Two answers stand side by side where the messages are 720 px wide or
  // more (ChatPanel.module.scss). The page frame holds the conversation to
  // 1,200 px less the people column, so beside the person's turns the
  // messages never are: while two answers stand beside each other, the
  // person's turns fold into the head and the answers, as below 1,100 px.
  const turnsBeside = besideMessages && !holdsPair;

  // The answer in view: the lowest one whose row of keys stands in the
  // messages' window, else the latest. Its turns are lit on the person's
  // line, and from 1,100 px hairlines run from its row to them, for one
  // answer at a time.
  const bodyRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(-1);
  const [drawn, setDrawn] = useState(0);
  const [hairlines, setHairlines] = useState<string[]>([]);
  const answerInView = inView >= 0 && messages[inView]?.role === 'person' ? inView : lastAnswer;
  const litTurns = useMemo(
    () => (answerInView >= 0 ? namedTurns(answerInView) : new Set<number>()),
    // The set follows the answer in view and what it named.
    [answerInView, messages],
  );
  const litOpen = answerInView >= 0 && eventsOpen(answerInView);
  const litReports = useMemo(
    () => reportsNamed(answerInView >= 0 ? messages[answerInView]?.sources ?? [] : []),
    [answerInView, messages],
  );

  useEffect(() => {
    const scroller = scrollerRef.current;
    const body = bodyRef.current;
    if (!scroller || !body || !selectedKey) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const view = scroller.getBoundingClientRect();
      let seen = -1;
      for (const row of scroller.querySelectorAll<HTMLElement>('[data-answer-keys]')) {
        const box = row.getBoundingClientRect();
        // The row of an answer beside one carries a mark that is no number: the hairlines are this conversation's own.
        const at = Number(row.dataset.answerKeys);
        if (Number.isInteger(at) && box.bottom > view.top && box.top < view.bottom) seen = at;
      }
      setInView(seen);
      setDrawn(tick => tick + 1);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    schedule();
    scroller.addEventListener('scroll', schedule, { passive: true });
    const spine = body.querySelector('[data-chat-spine]');
    spine?.addEventListener('scroll', schedule, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(body);
    // A turn that opens or folds on the line, a run of turns that opens,
    // and an answer's events that fold all move what the hairlines join
    // without a scroll: the line's own content and the messages are watched too.
    for (const moved of [spine?.firstElementChild, scroller.querySelector('[role="log"]')]) {
      if (moved) observer?.observe(moved);
    }
    return () => {
      if (frame) cancelAnimationFrame(frame);
      scroller.removeEventListener('scroll', schedule);
      spine?.removeEventListener('scroll', schedule);
      observer?.disconnect();
    };
  }, [selectedKey, messages.length, turnsBeside]);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    const scroller = scrollerRef.current;
    if (!body || !scroller || !turnsBeside || answerInView < 0) {
      setHairlines(current => (current.length ? [] : current));
      return;
    }
    const origin = body.getBoundingClientRect();
    const row = scroller.querySelector<HTMLElement>(`[data-answer-keys="${answerInView}"]`);
    const spine = body.querySelector<HTMLElement>('[data-chat-spine]');
    const rowBox = row?.getBoundingClientRect();
    const view = scroller.getBoundingClientRect();
    const paths: string[] = [];
    if (row && rowBox && spine && rowBox.bottom > view.top && rowBox.top < view.bottom) {
      const spineBox = spine.getBoundingClientRect();
      const endX = rowBox.left - origin.left - 6;
      const endY = rowBox.top + rowBox.height / 2 - origin.top;
      const bendX = spineBox.right - origin.left + 10;
      for (const tag of spine.querySelectorAll<HTMLElement>('[data-turn-tag]')) {
        const box = tag.getBoundingClientRect();
        // A turn scrolled out of the line's own window has no hairline.
        if (box.bottom < spineBox.top || box.top > spineBox.bottom) continue;
        const startX = box.right - origin.left + 6;
        const startY = box.top + box.height / 2 - origin.top;
        paths.push(`M${startX.toFixed(1)} ${startY.toFixed(1)}H${bendX.toFixed(1)}V${endY.toFixed(1)}H${endX.toFixed(1)}`);
      }
    }
    setHairlines(current => (current.length === paths.length && current.every((path, index) => path === paths[index]) ? current : paths));
  }, [drawn, answerInView, litTurns, litOpen, turnsBeside, messages.length]);

  /**
   * The address that opens a turn of a colony on Watch; null where the run
   * cannot be opened there by an address. A run loaded from a file or
   * restored from this browser's history has no address of its own (the
   * page's address can still name the saved run it replaced), so its turns
   * open on Watch inside the page alone, by a key. So do a run's of three
   * colonies or more: Watch's address names a pair's place and turn alone,
   * and the key shows the turn's row of the run's grid.
   */
  const watchHrefOf = (place: number): ((turn: number) => string) | null => (!isExample && runId !== DETACHED_RUN && colonies.length < 3
    ? turn => createWatchTurnHref(createWatchPlaceHref(createDashboardTabHref(window.location.href, 'sim'), place), turn)
    : exampleSession && exampleOnWatch
      ? turn => `/sim?replay=${encodeURIComponent(exampleSession)}&tab=sim&watchPlace=${place === 1 ? 2 : 1}&watchTurn=${turn}`
      : null);
  const watchHref = watchHrefOf(colonyIndex);

  // ---- The same question again: under another leader, or of someone else.
  const leaderNameOf = (leader: string) => state.actors[leader]?.leader?.name || leader;
  /** A colony as the picker lists it. */
  const pickerColony = (index: number): PickerColony => ({
    index,
    leader: leaderNameOf(colonies[index].leader),
    archetype: colonies[index].archetype,
    people: colonies[index].people.length,
  });
  /** The other colonies the chosen person lives in: the same id under the same name. */
  const otherHomes = selected
    ? colonies.map((_, index) => index).filter(index => index !== colonyIndex
      && colonies[index].people.some(person => person.id === selected.id && person.name === selected.name))
    : [];
  /** Said beside Ask the same… when the question could not be put: the other conversation is busy, or full. */
  const [besideNote, setBesideNote] = useState<{ at: string; text: string } | null>(null);
  /**
   * Puts an answer's question to another person, or the same one in another
   * colony, and stands the answer beside it. Returns whether it went.
   */
  const askBeside = (index: number, place: number, person: ChatPerson): boolean => {
    const toColony = colonies[place];
    const question = questionAt(index);
    if (!selectedKey || !toColony || !question) return false;
    const from = selectedKey;
    const thread = threadKey(toColony.leader, person.id);
    const there = threads.get(thread) ?? [];
    // The other conversation takes one question at a time, and no more than the route takes: the row says which.
    if (pending.has(thread) || conversationFull(there, question)) {
      setBesideNote({ at: `${from}#${index}`, text: pending.has(thread) ? words.stillAnswering(person) : words.otherFull(person) });
      return false;
    }
    // A send the page would not make now records no pairing: the hour's free
    // messages spent on the host's key, or a visitor's own key over plain
    // HTTP. The sentence that says why stands as it does for any question.
    if (spent && !hasSessionProviderKey(readTabKeyOverrides())) return false;
    if (runId !== DETACHED_RUN && !maySend()) return false;
    setBesideNote(null);
    // The pairing is bound to this asking, by its own id.
    const asking = newConversationId();
    // The question is asked again there as it is, also where it failed before and went back to that field.
    setDraftOf(thread, current => (current.trim() === question ? '' : current));
    setThreads(previous => {
      const list = previous.get(from);
      if (!list?.[index]) return previous;
      const next = [...list];
      next[index] = { ...next[index], beside: { thread, leader: toColony.leader, personId: person.id, at: there.length, asking } };
      return new Map(previous).set(from, next);
    });
    void ask(question, toColony, person, 'question', asking);
    return true;
  };
  const backToOne = (index: number) => {
    if (!selectedKey) return;
    const from = selectedKey;
    setThreads(previous => {
      const list = previous.get(from);
      if (!list?.[index]?.beside) return previous;
      const next = [...list];
      const { beside: _gone, ...alone } = next[index];
      next[index] = alone;
      return new Map(previous).set(from, next);
    });
  };
  // Which of two answers shows where they cannot stand side by side: the first, until the other is asked for.
  const [halves, setHalves] = useState<Map<string, 0 | 1>>(() => new Map());
  const halfShown = (index: number): 0 | 1 => (selectedKey ? halves.get(`${selectedKey}#${index}`) : undefined) ?? 0;
  const showHalf = (index: number, half: 0 | 1) => {
    if (selectedKey) setHalves(previous => new Map(previous).set(`${selectedKey}#${index}`, half));
  };
  /** The answer whose question is waiting for someone else to be chosen. */
  const [askingElse, setAskingElse] = useState<number | null>(null);
  useEffect(() => setAskingElse(null), [selectedKey]);
  const startAskingElse = (index: number) => {
    setAskingElse(index);
    setActiveRowId(selectedId);
    focusNext.current = 'row';
    setFocusTick(tick => tick + 1);
    // On a phone the people are a screen of their own.
    setPhoneView('people');
  };
  const giveUpAskingElse = () => {
    const index = askingElse;
    setAskingElse(null);
    setPhoneView('conversation');
    // Focus returns to the key the choice began from, once the conversation is drawn again.
    requestAnimationFrame(() => {
      const key = logRef.current?.querySelector<HTMLElement>(`[data-answer-keys="${index}"] [aria-haspopup="menu"]`);
      (key ?? logRef.current)?.focus();
    });
  };
  /** A press on a person: the one to ask the waiting question, or the one to talk with. */
  const pressPerson = (person: ChatPerson, from?: ChooseFrom) => {
    if (askingElse === null || !selected) {
      choose(person, 'field', from ? { from } : {});
      return;
    }
    // Someone else: a press on the person already in the conversation asks nobody.
    if (person.id === selected.id) return;
    if (askBeside(askingElse, colonyIndex, person)) showHalf(askingElse, 1);
    setAskingElse(null);
    setPhoneView('conversation');
    focusNext.current = 'log';
    setFocusTick(tick => tick + 1);
  };
  /** What asking again uses, said once the hour's free messages run low. */
  const askAgainNote = !ownKey && allowance && allowance.remaining > 0 && allowance.remaining <= 5 ? words.usesOne(allowance.remaining) : '';
  const personTurns = (show: { turns: boolean; about: boolean }, aboutAtFoot: boolean) => colony && selected && (
    <PersonTurns
      key={selectedKey}
      colony={colony}
      person={selected}
      settlement={settlement}
      show={show}
      aboutAtFoot={aboutAtFoot}
      watchHref={watchHref}
      onOpenWatch={isExample ? undefined : turn => onOpenWatchTurn(turn, colonyIndex)}
      onChoosePerson={other => choose(other, 'field', { from: 'link' })}
      lit={litTurns}
      litOpen={litOpen}
      litAnswer={answerInView}
      litReports={litReports}
    />
  );

  /** The free messages' line under the notice, or its place while the server has not said how many there are. */
  const freeLine = allowanceWaits ? <AllowanceWaiting /> : allowanceLine && <p className={styles.quiet} role="status">{allowanceLine}</p>;
  /** The three people to start with, under the notice and the free messages' line. */
  const firstScreen = colony && (
    <div className={styles.first}>
      <div className={styles.firstAsk}>
        <h2 className={styles.heading}>{words.WHO_TO_ASK}</h2>
        <p className={styles.notice}>{words.NOTICE}</p>
        {freeLine}
        {limitBlock}
        {aloneNote && <p className={styles.quiet} role="status">{aloneNote}</p>}
        {!online && <p className={styles.quiet} role="status">{words.OFFLINE}</p>}
        <ul className={styles.starters}>
          {starters.map(({ person, question }) => (
            <li key={person.id}>
              <button
                type="button"
                className={styles.starter}
                aria-label={cannotSend ? `${words.starterName(person, question.text)} ${cannotSend.charAt(0).toUpperCase()}${cannotSend.slice(1)}` : words.starterName(person, question.text)}
                disabled={cannotSend !== ''}
                onClick={() => {
                  choose(person, 'log', { from: 'start' });
                  void ask(question.sent, colony, person, 'question');
                }}
              >
                <span className={styles.starterWords}>
                  <span className={styles.name} translate="no">{person.name}</span>
                  <span className={styles.quiet}>{words.starterLine(person)}</span>
                  <span className={styles.question}>{question.text}</span>
                  {question.event && (
                    <AiWritten className={styles.quiet} authored={question.eventAuthored}>
                      <span translate="no">{question.event}</span>
                    </AiWritten>
                  )}
                </span>
                <svg className={styles.chevron} viewBox="0 0 12 20" width="12" height="20" aria-hidden="true" focusable="false">
                  <path d="m2 3 7 7-7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {colony.turns.length > 0 && (
        <div className={styles.firstTurns}>
          <h2 className={`${styles.heading} ${styles.turnsHeading}`}>{words.RUN_TURNS}</h2>
          <button
            type="button"
            className={`${styles.textKey} ${styles.turnsToggle}`}
            aria-expanded={turnsOpen}
            aria-controls={turnsId}
            onClick={() => setTurnsOpen(open => !open)}
          >
            {words.RUN_TURNS}
          </button>
          <ol id={turnsId} className={styles.turns} data-open={turnsOpen}>
            {colony.turns.map(turn => (
              <li key={turn.turn} className={styles.turn}>
                <span className={styles.turnMark} aria-hidden="true" />
                <span className={styles.turnTag}>{turnTag(turn)}</span>
                <AiWritten className={styles.turnTitle} authored={turn.titleAuthored}>
                  <span translate="no">{turn.title}</span>
                </AiWritten>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );

  /** Whether the panel waits for the saved run's people. An address that asks for the example run waits for that one's, whatever run is on its way. */
  const awaitsSaved = readingSaved && !exampleAsked;
  const peopleAwaited = shows && !colony && (awaitsSaved ? !savedRunFailed : showsExample && example.status !== 'failed');
  const [retries, retryPeople] = useRetry(awaitsSaved ? onRetrySavedRun : retryExample);
  // A run can take long to read on a slow line, so neither read is cut short: the wait is counted, anew for each run and for each Try again.
  const awaitedRun = awaitsSaved ? savedRun : EXAMPLE_RUN;
  const waitedTooLong = useLoadingPhase(peopleAwaited, { key: `chat-people:${awaitedRun}`, restart: `${awaitedRun}:${retries}` }) === 'stalled';
  /** Whether the read is taking too long, which is said with Try again as a failure is. An example run that is in is about to be drawn. */
  const peopleStalled = waitedTooLong && (awaitsSaved || !exampleIn);
  /** Whether the people are being read. A run whose first turn plays, and a read that failed or takes too long, say so instead. */
  const peopleOnTheWay = peopleAwaited && !peopleStalled;
  // The address names a person and has not been read yet: their conversation takes the place, not the people to start with.
  const opensOnPerson = active && !addressRead && (peopleOnTheWay || colony !== undefined) && selected === null
    && readChatPlace(window.location.href).agent !== null;
  /** What stands in the people column, or the conversation's place, while there is nobody to list. */
  const noPeople = shows && !colony && (
    awaitsSaved && !peopleOnTheWay ? (
      <div className={styles.stateBlock} role={peopleStalled ? 'status' : 'alert'}>
        <p className={styles.problem}><WarningGlyph />{peopleStalled ? words.PEOPLE_STALLED : words.PEOPLE_FAILED}</p>
        {onRetrySavedRun && (
          <p className={styles.keys}>
            <button type="button" className={styles.textKey} onClick={retryPeople}>{words.TRY_AGAIN}</button>
          </p>
        )}
      </div>
    ) : peopleOnTheWay ? (
      <PlaceholderFrame phase="placeholder">
        <PeopleWaiting example={!awaitsSaved}>{phone && <FirstWaiting line={freeLine} />}</PeopleWaiting>
      </PlaceholderFrame>
    ) : waitingForRun && !exampleMeanwhile ? (
      <div className={styles.stateBlock} role="status">
        <p className={styles.body}>{words.BEFORE_TURN_ONE}</p>
        <button type="button" className={styles.textKey} onClick={() => setExampleMeanwhile(true)}>
          {words.EXAMPLE_MEANWHILE}
        </button>
      </div>
    ) : (
      <div className={styles.stateBlock} role={peopleStalled ? 'status' : 'alert'}>
        <p className={styles.problem}><WarningGlyph />{peopleStalled ? words.EXAMPLE_STALLED : words.EXAMPLE_FAILED}</p>
        <p className={styles.keys}>
          <button type="button" className={styles.textKey} onClick={retryPeople}>{words.TRY_AGAIN}</button>
          {startRunLink}
        </p>
      </div>
    )
  );

  const ringsForAll = (colony?.living ?? 0) < MAP_RING_LIMIT;

  /** The x that closes the panel beside the run, at the end of the row over the people, and of the one over a conversation. */
  const closeKey = beside && (
    <button type="button" className={styles.closeKey} aria-label={words.CLOSE_CONVERSATION} title={words.CLOSE_CONVERSATION} onClick={() => onClose()}>×</button>
  );
  /** Escape beside the run: what is open in the panel has taken its own by now, then the choice of someone else, then the panel. */
  const onEscape = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.nativeEvent.isComposing) return;
    event.preventDefault();
    event.stopPropagation();
    if (askingElse !== null) giveUpAskingElse();
    else onClose();
  };

  return (
    <div
      ref={layoutRef}
      className={styles.layout}
      role="region"
      aria-label={words.HEADING}
      data-view={(inConversation || opensOnPerson) && phone ? 'conversation' : 'people'}
      onKeyDown={beside ? onEscape : undefined}
    >
      {/* Outside the two columns: a phone hides one of them, the people's where the address names a person. */}
      {peopleOnTheWay && <span className="sr-only" role="status">{words.READING_PEOPLE}</span>}
      <section className={styles.people} aria-label={words.PEOPLE}>
        {beside && (
          <div className={styles.titleRow}>
            <h2 className={styles.heading}>{words.HEADING}</h2>
            <button type="button" className={styles.textKey} onClick={openPage}>{words.OPEN_IN_CHAT}</button>
            {closeKey}
          </div>
        )}
        {askingElse !== null && selected && (
          <p className={styles.choosing} role="status">
            {/* On a phone the conversation is another screen: one key leads back to it. */}
            <button type="button" className={`${styles.textKey} ${styles.peopleKey}`} onClick={giveUpAskingElse}>
              <svg viewBox="0 0 12 20" width="10" height="16" aria-hidden="true" focusable="false">
                <path d="m10 3-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {words.backTo(selected)}
            </button>
            <span className={styles.name}>{words.CHOOSE_WHO_ELSE}</span>
          </p>
        )}
        {!beside && <h2 className={styles.heading}>{words.HEADING}</h2>}
        {colony && scenarioName && (
          <p className={styles.quiet}>
            {words.runLine(scenarioName, isExample, runSpan(colony))}
          </p>
        )}
        {colony && isExample && otherBrowser && (
          <p className={styles.problem} role="status"><WarningGlyph />{words.OTHER_BROWSER}</p>
        )}
        {colony && isExample && (
          <p className={styles.exampleLine} role="status">
            {words.EXAMPLE_LINE} {startRunLink} {words.EXAMPLE_LINE_END}
          </p>
        )}
        {colony && exampleAsked && screenHasPeople && (
          <p className={styles.keys}>
            <button
              type="button"
              className={styles.textKey}
              onClick={() => {
                // The address stops naming the example run, and takes the place of the run on screen.
                window.history.replaceState(window.history.state, '', createChatPlaceHref(window.location.href, { run: null, colony: null, agent: null }));
                placeInAddress.current = null;
                setSelectedId(null);
                setPhoneView('people');
                setExampleAsked(false);
              }}
            >
              {words.RUN_ON_SCREEN}
            </button>
          </p>
        )}
        {colony && personMissing && (
          <p className={styles.problem} role="status"><WarningGlyph />{words.NOT_IN_RUN}</p>
        )}
        {noPeople}
        {colony && (
          <>
            {colonies.length <= 2 ? (
              <div className={styles.tabs} role="tablist" aria-label={`${settlement.charAt(0).toUpperCase()}${settlement.slice(1)}`}>
                {colonies.map((candidate, index) => {
                  const empty = candidate.people.length === 0;
                  const leaderName = state.actors[candidate.leader]?.leader?.name || candidate.leader;
                  return (
                    <button
                      key={candidate.leader}
                      type="button"
                      role="tab"
                      className={styles.tab}
                      aria-selected={index === colonyIndex}
                      aria-label={empty
                        ? `${words.colonyName(leaderName, settlement)}, nobody until turn 1 ends`
                        : `${words.colonyName(leaderName, settlement)}, ${words.peopleCount(candidate.people.length)}`}
                      disabled={empty}
                      onClick={() => chooseColony(index)}
                    >
                      <span className={styles.tabName} translate="no">{leaderName}</span>
                      <span className={styles.tabCount}>{empty ? 'Nobody until turn 1 ends' : words.peopleCount(candidate.people.length)}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className={styles.colonyPick}>
                <ColonyPicker
                  colonies={colonies.map((_, index) => pickerColony(index))}
                  total={colonies.length}
                  chosen={colonyIndex}
                  label={words.colonyOf(leaderNameOf(colony.leader), settlement, colonyIndex + 1, colonies.length)}
                  settlement={settlement}
                  onChoose={chooseColony}
                />
              </div>
            )}

            <input
              ref={findRef}
              type="text"
              role="searchbox"
              className={styles.find}
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setActiveRowId(null);
              }}
              onKeyDown={event => {
                // Escape gives the choice of someone else up from Find too, where no list is drawn to take it.
                if (event.key !== 'Escape' || askingElse === null) return;
                event.preventDefault();
                giveUpAskingElse();
              }}
              placeholder={words.FIND_PLACEHOLDER}
              aria-label={words.FIND_PLACEHOLDER}
              autoComplete="off"
              spellCheck={false}
            />
            <p className={styles.findStatus} role="status" aria-live="polite">
              {finding && found.length > 0 ? words.matchCount(found.length) : ''}
            </p>
            {!online && <p className={styles.quiet} role="status">{words.OFFLINE_LIST}</p>}

            <ColonyMap
              colony={colony}
              colour={getActorColorVar(colonyIndex)}
              chosenId={selectedId}
              foundIds={foundIds}
              interactive={!phone}
              label={`${words.colonyName(colony.leader, settlement)}${colony.turns.length ? ` at turn ${colony.turns[colony.turns.length - 1].turn}` : ''}, ${colony.living} ${colony.living === 1 ? 'person' : 'people'} alive`}
              onChoose={person => pressPerson(person, 'grid')}
            />
            <p className={styles.mapLine}>{words.mapLine(colony, ringsForAll)}</p>

            {phone && !selected && firstScreen}

            {finding && found.length === 0 ? (
              <div className={styles.noMatch}>
                <div className={styles.outlinedRow} aria-hidden="true" />
                <p className={styles.body}>{words.noMatch(query.trim())}</p>
                <button
                  type="button"
                  className={styles.textKey}
                  onClick={() => {
                    setQuery('');
                    findRef.current?.focus();
                  }}
                >
                  {words.CLEAR_SEARCH}
                </button>
              </div>
            ) : (
              <>
                {large && (
                  <div className={styles.lifeSwitch} role="tablist" aria-label={words.LIVING_OR_DIED}>
                    {(['living', 'died'] as const).map(tab => {
                      const count = tab === 'living' ? foundLiving : found.length - foundLiving;
                      return (
                        <button
                          key={tab}
                          type="button"
                          role="tab"
                          className={styles.besideTab}
                          aria-selected={side === tab}
                          disabled={count === 0}
                          onClick={() => {
                            setLifeShown(tab);
                            setActiveRowId(null);
                          }}
                        >
                          {tab === 'living' ? words.livingCount(count) : words.diedCount(count)}
                        </button>
                      );
                    })}
                  </div>
                )}
                {folded ? (
                  <div className={styles.foldList}>
                    {departments.map(department => {
                      const open = department.id === openDepartment;
                      const panelId = `${listId}-fold-${department.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
                      return (
                        <div key={department.id} className={styles.fold}>
                          <button
                            type="button"
                            className={styles.foldKey}
                            aria-expanded={open}
                            aria-controls={open ? panelId : undefined}
                            aria-label={words.departmentCount(department.name, department.people.length)}
                            onClick={() => {
                              setOpenDepartment(open ? null : department.id);
                              setActiveRowId(null);
                            }}
                          >
                            <svg viewBox="0 0 8 12" width="8" height="12" aria-hidden="true" focusable="false">
                              <path d="m1 1 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                            <span className={styles.name}>{department.name}</span>
                            <span className={styles.count}>{department.people.length.toLocaleString('en-US')}</span>
                          </button>
                          {open && (
                            // A new side or a new department is a new scroller, at the department's head.
                            <FoldRows
                              key={`${department.id}-${side}`}
                              id={panelId}
                              people={department.people}
                              rowSize={rowSize}
                              viewHeight={FOLD_VIEW}
                              label={`${department.name}, people of ${words.colonyName(colony.leader, settlement)}`}
                              activeId={activeRowId}
                              rowDomId={rowDomId}
                              scrollerRef={foldScroller}
                              listRef={listRef}
                              onKeyDown={onListKey}
                              row={(person, place, of) => personRow(person, { place, of })}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    ref={listRef}
                    className={styles.list}
                    role="listbox"
                    tabIndex={0}
                    aria-label={`People of ${words.colonyName(colony.leader, settlement)}`}
                    aria-activedescendant={activeRowId ? rowDomId(activeRowId) : undefined}
                    onKeyDown={onListKey}
                  >
                    {departments.map(department => {
                      const groupId = `${listId}-dept-${department.id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
                      return (
                        <div key={department.id} role="group" aria-labelledby={groupId} className={styles.department}>
                          <div className={styles.departmentHead}>
                            <span id={groupId} className={styles.name}>{department.name}</span>
                            <span className={styles.count}>{department.people.length}</span>
                          </div>
                          {department.people.map(person => personRow(person))}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>

      <div className={styles.place}>
        {colony && selected ? (
          <div className={styles.conversation}>
            <header className={styles.head}>
              <div className={styles.headRow}>
                <button
                  type="button"
                  className={`${styles.textKey} ${styles.peopleKey}`}
                  onClick={() => {
                    // Focus returns to the person's row: Find is emptied where it hides that row.
                    if (!found.some(candidate => candidate.id === selected.id)) setQuery('');
                    focusNext.current = 'row';
                    setFocusTick(tick => tick + 1);
                    setActiveRowId(selected.id);
                    setPhoneView('people');
                  }}
                >
                  <svg viewBox="0 0 12 20" width="10" height="16" aria-hidden="true" focusable="false">
                    <path d="m10 3-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  {words.PEOPLE}
                </button>
                <h2 className={styles.personName} translate="no">{selected.name}</h2>
                {/* Clear's question takes a row of its own under the name, so the x stands before it. */}
                {clearAsked && closeKey}
                {clearAsked ? (
                  <div
                    className={styles.clearAsk}
                    role="group"
                    aria-label={words.clearQuestion(selected)}
                    onKeyDown={event => {
                      if (event.key !== 'Escape') return;
                      event.stopPropagation();
                      keepConversation();
                    }}
                  >
                    <span>{words.clearQuestion(selected)}</span>
                    {/* The two keys keep one row, also where they stand under the question. */}
                    <span className={styles.clearKeys}>
                      <button type="button" className={styles.textKey} onClick={clearConversation}>{words.CLEAR_IT}</button>
                      <button ref={keepKey} type="button" className={styles.textKey} onClick={keepConversation}>{words.KEEP_IT}</button>
                    </span>
                  </div>
                ) : (
                  <>
                    {/* Three keys where the conversation is 560 px wide or more; one key that holds them below that. */}
                    <div className={styles.headKeys}>
                      {takeAwayKey('copy', false)}
                      {takeAwayKey('download', false)}
                      {takeAwayKey('clear', false)}
                    </div>
                    <button
                      ref={moreKey}
                      type="button"
                      className={`${styles.textKey} ${styles.moreKey}`}
                      aria-haspopup="dialog"
                      aria-expanded={moreOpen}
                      onClick={() => setMoreOpen(true)}
                    >
                      {words.MORE}
                    </button>
                    {closeKey}
                  </>
                )}
              </div>
              <div className={styles.headLines}>
                <span className="sr-only" role="status">{said}</span>
                {copiedAll === 'refused' && <p className={styles.problem} role="alert"><WarningGlyph />{words.COPY_REFUSED}</p>}
                {storageOff && <p className={styles.problem} role="status"><WarningGlyph />{words.STORAGE_OFF}</p>}
                <p className={styles.quiet}>{words.headLine(selected, state.actors[colony.leader]?.leader?.name || colony.leader, settlement)}</p>
                {livedLine(colony, selected) && (
                  <p className={styles.quiet}>
                    {livedLine(colony, selected, colonies.length > 1 && otherHomes.length === 0 ? words.colonyName(leaderNameOf(colony.leader), settlement) : undefined)}
                  </p>
                )}
                {phone && colonies.length === 2 && otherHomes.length > 0 && (
                  <div className={styles.livedUnder}>
                    <span className={styles.quiet}>{words.LIVED_UNDER}</span>
                    <div className={styles.besideSwitch} role="tablist" aria-label={words.LIVED_UNDER}>
                      {colonies.map((candidate, index) => (
                        <button
                          key={candidate.leader}
                          type="button"
                          role="tab"
                          className={styles.besideTab}
                          aria-selected={index === colonyIndex}
                          aria-label={words.halfName(selected, leaderNameOf(candidate.leader))}
                          onClick={() => chooseColony(index)}
                        >
                          <span translate="no">{leaderNameOf(candidate.leader)}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {phone && colonies.length > 2 && otherHomes.length > 0 && (
                  <ColonyPicker
                    colonies={[colonyIndex, ...otherHomes].sort((a, b) => a - b).map(pickerColony)}
                    total={colonies.length}
                    chosen={colonyIndex}
                    label={words.underOf(leaderNameOf(colony.leader), colonyIndex + 1, colonies.length)}
                    settlement={settlement}
                    onChoose={chooseColony}
                  />
                )}
                {!turnsBeside && (
                  <p className={styles.folds}>
                    <button type="button" className={styles.textKey} aria-expanded={livedOpen} onClick={() => toggleHeadPart(livedOpen, setLivedOpen)}>
                      {words.livedThrough(selected)}
                    </button>
                    <button type="button" className={styles.textKey} aria-expanded={aboutOpen} onClick={() => toggleHeadPart(aboutOpen, setAboutOpen)}>
                      {words.aboutPerson(selected)}
                    </button>
                  </p>
                )}
              </div>
            </header>

            <div className={styles.conversationBody} ref={bodyRef}>
            {turnsBeside && (
              <aside className={styles.spineColumn} aria-label={words.livedThrough(selected)} data-chat-spine>
                {personTurns({ turns: true, about: true }, true)}
              </aside>
            )}
            <div className={styles.thread}>
            <div
              ref={scrollerRef}
              className={styles.scroller}
              onScroll={event => {
                const element = event.currentTarget;
                if (headedTop.current !== null && Math.abs(element.scrollTop - headedTop.current) < 1) return;
                headedTop.current = null;
                pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 40;
              }}
            >
              {!turnsBeside && (livedOpen || aboutOpen) && personTurns({ turns: livedOpen, about: aboutOpen }, false)}
              <p id={noticeId} className={styles.notice}>{words.NOTICE}</p>
              {/* role="log": a screen reader hears each message as it is added, once. */}
              <div
                ref={logRef}
                className={styles.log}
                role="log"
                tabIndex={-1}
                aria-live="polite"
                aria-relevant="additions"
                // An answer is heard once, when it is finished, never word by word.
                aria-busy={answering}
                aria-label={words.logName(selected, state.actors[colony.leader]?.leader?.name || colony.leader, settlement)}
              >
                {messages.map((message, index) => (message.role === 'user' ? (
                  <div key={index} className={styles.askedBlock}>
                    {message.noticeBefore && <p className={styles.notice}>{words.NOTICE}</p>}
                    <p className={styles.asked}>{message.text}</p>
                  </div>
                ) : message.stopped ? (
                  <div key={index} className={styles.answer}>
                    <p className={styles.answerName} translate="no">{selected.name}</p>
                    <AiWritten as="p" authored className={styles.answerText}>{message.text}</AiWritten>
                    <p className={styles.answerMeta}>{words.STOPPED}</p>
                  </div>
                ) : (() => {
                  // The answer's own half: under the person's name, or, beside another answer, under what tells the two apart.
                  const beside = message.beside;
                  const place = beside ? colonies.findIndex(candidate => candidate.leader === beside.leader) : -1;
                  const otherColony = place >= 0 ? colonies[place] : undefined;
                  const other = beside ? otherColony?.people.find(candidate => candidate.id === beside.personId) : undefined;
                  const own = (title: string, keys: ReactNode) => (
                    <>
                      <p className={styles.answerName} translate="no">{title}</p>
                      <AiWritten as="p" authored className={styles.answerText}>{message.text}</AiWritten>
                      <AnswerEvents
                        // One conversation's answer never keeps what was opened or copied under another's.
                        key={`${selectedKey}#${index}`}
                        colony={colony}
                        person={selected}
                        question={questionAt(index)}
                        answer={message.text}
                        sources={message.sources ?? null}
                        model={message.model}
                        seconds={message.seconds}
                        tokens={message.tokens}
                        cost={message.cost}
                        open={eventsOpen(index)}
                        onToggle={() => toggleEvents(index)}
                        turnsHere={!turnsBeside}
                        copyHead={copyHead(selected, leaderNameOf(colony.leader), scenarioName)}
                        watchHref={watchHref}
                        onOpenWatch={isExample ? undefined : turn => onOpenWatchTurn(turn, colonyIndex)}
                        rowMark={String(index)}
                      >
                        {keys}
                      </AnswerEvents>
                    </>
                  );
                  // A pairing whose second answer the other conversation no longer holds is over: the first stands alone.
                  const paired = beside && otherColony && other ? secondOf(beside, questionAt(index)) : null;
                  if (!beside || !otherColony || !other || !paired || paired.state === 'gone') {
                    return (
                      <div key={index} className={styles.answer} data-ai-model={message.model}>
                        {own(selected.name, (
                          <AskSame
                            leaders={otherHomes.map(pickerColony)}
                            total={colonies.length}
                            settlement={settlement}
                            onUnder={home => {
                              const went = askBeside(index, home, selected);
                              if (went) {
                                showHalf(index, 1);
                                // The menu's row that asked is gone: focus goes to the conversation, where the two answers stand.
                                focusNext.current = 'log';
                                setFocusTick(tick => tick + 1);
                              }
                              return went;
                            }}
                            onSomeoneElse={() => startAskingElse(index)}
                            inactive={spent ? sendOff : ''}
                            note={besideNote?.at === `${selectedKey}#${index}` ? besideNote.text : askAgainNote}
                          />
                        ))}
                      </div>
                    );
                  }
                  // Two answers to one question: the same person under two leaders, or two people of one colony.
                  const samePerson = other.id === selected.id;
                  const titles = samePerson
                    ? [words.underLeader(leaderNameOf(colony.leader)), words.underLeader(leaderNameOf(otherColony.leader))]
                    : [selected.name, other.name];
                  const regions = [words.halfName(selected, leaderNameOf(colony.leader)), words.halfName(other, leaderNameOf(otherColony.leader))];
                  const question = questionAt(index);
                  const second = paired.state === 'answered' ? paired.message : null;
                  const refusal = paired.state === 'unanswered' ? paired.kind : null;
                  const arriving = writing.get(beside.thread) ?? '';
                  const shown = halfShown(index);
                  const firstLine = (text: string) => text.split('\n')[0];
                  return (
                    <div key={index} className={styles.beside} data-shown={shown}>
                      <div className={styles.besideSwitch} role="tablist" aria-label={samePerson ? words.LIVED_UNDER : words.TWO_ANSWERS}>
                        {titles.map((title, half) => (
                          <button
                            key={half}
                            type="button"
                            role="tab"
                            className={styles.besideTab}
                            aria-selected={shown === half}
                            aria-label={regions[half]}
                            onClick={() => showHalf(index, half === 0 ? 0 : 1)}
                          >
                            <span translate="no">{title}</span>
                          </button>
                        ))}
                      </div>
                      <section className={styles.half} data-half="0" aria-label={regions[0]} data-ai-model={message.model}>
                        {own(titles[0], (
                          <button type="button" className={styles.textKey} onClick={() => backToOne(index)}>{words.BACK_TO_ONE}</button>
                        ))}
                        {second && (
                          <button type="button" className={`${styles.textKey} ${styles.peek}`} onClick={() => showHalf(index, 1)}>
                            <span translate="no">{titles[1]}</span>: {firstLine(second.text)}
                          </button>
                        )}
                      </section>
                      <section className={styles.half} data-half="1" aria-label={regions[1]} data-ai-model={second?.model}>
                        <p className={styles.answerName} translate="no">{titles[1]}</p>
                        {second ? (
                          <>
                            <AiWritten as="p" authored className={styles.answerText}>{second.text}</AiWritten>
                            {/* A stopped answer is the part that arrived: it says so, and names no record. */}
                            {second.stopped ? <p className={styles.quiet}>{words.STOPPED}</p> : (
                              <AnswerEvents
                                key={`${beside.thread}#${index}`}
                                colony={otherColony}
                                person={other}
                                question={question}
                                answer={second.text}
                                sources={second.sources ?? null}
                                model={second.model}
                                seconds={second.seconds}
                                tokens={second.tokens}
                                cost={second.cost}
                                open={besideEventsOpen(index)}
                                onToggle={() => toggleBesideEvents(index)}
                                turnsHere
                                copyHead={copyHead(other, leaderNameOf(otherColony.leader), scenarioName)}
                                watchHref={watchHrefOf(place)}
                                onOpenWatch={isExample ? undefined : turn => onOpenWatchTurn(turn, place)}
                                rowMark={`b${index}`}
                              />
                            )}
                            <button type="button" className={`${styles.textKey} ${styles.peek}`} onClick={() => showHalf(index, 0)}>
                              <span translate="no">{titles[0]}</span>: {firstLine(message.text)}
                            </button>
                          </>
                        ) : paired.state === 'answering' ? (
                          <>
                            {/* The words as they arrive in the other conversation, and the key that stops them here. */}
                            {arriving
                              ? <AiWritten as="p" authored className={styles.answerText}>{arriving}</AiWritten>
                              : <p className={styles.answering}>{words.answering(other)}</p>}
                            <p className={styles.keys}>
                              <button type="button" className={styles.textKey} onClick={() => stops.current.get(beside.thread)?.abort()}>{words.STOP}</button>
                            </p>
                          </>
                        ) : (
                          <div className={styles.stateBlock}>
                            <p className={styles.problem}>
                              <WarningGlyph />
                              {/* Each refusal in its own words, as the other conversation says it. */}
                              {refusal === 'let-go' ? words.RUN_LET_GO
                                : refusal === 'gone' ? words.SAVED_RUN_GONE
                                : refusal === 'host-closed' ? words.HOST_CLOSED
                                : refusal === 'busy' ? words.ANSWERING_MANY
                                : refusal === 'stopped' ? words.STOPPED_EARLY
                                : refusal === 'offline' ? words.OFFLINE_KEPT
                                : refusal === 'limit' ? limitSentence
                                : samePerson ? words.couldNotAnswerUnder(other, leaderNameOf(otherColony.leader)) : words.couldNotAnswer(other)}
                            </p>
                            {/* Asking again is offered where asking again can work. */}
                            {(refusal === 'failed' || refusal === 'busy' || refusal === 'stopped') && !spent && (
                              <p className={styles.keys}>
                                <button type="button" className={styles.textKey} onClick={() => askBeside(index, place, other)}>
                                  {words.TRY_AGAIN}
                                </button>
                              </p>
                            )}
                          </div>
                        )}
                      </section>
                    </div>
                  );
                })()))}
                {answering && (
                  <div className={styles.answer} data-answer-writing>
                    <p className={styles.answerName} translate="no">{selected.name}</p>
                    {/* The words as they arrive; before the first one, and for the whole answer under reduced motion, the line that says an answer is coming. */}
                    {written
                      ? <AiWritten as="p" authored className={styles.answerText}>{written}</AiWritten>
                      : <p className={styles.answering}>{words.answering(selected)}</p>}
                  </div>
                )}
                {note && (
                  <div className={styles.stateBlock}>
                    <p className={styles.problem}>
                      <WarningGlyph />
                      {note.kind === 'let-go' ? words.RUN_LET_GO
                        : note.kind === 'gone' ? words.SAVED_RUN_GONE
                        : note.kind === 'host-closed' ? words.HOST_CLOSED
                        : note.kind === 'busy' ? words.ANSWERING_MANY
                        : note.kind === 'stopped' ? words.STOPPED_EARLY
                        : note.kind === 'offline' ? words.OFFLINE_KEPT
                        : words.couldNotAnswer(selected)}
                    </p>
                    <p className={styles.keys}>
                      {/* While the hour is spent nothing is sent: the sentence over the field says when sending opens again. */}
                      {(note.kind === 'failed' || note.kind === 'busy') && !spent && (
                        <button type="button" className={styles.textKey} onClick={sendDraft} disabled={!draft.trim() || answering}>
                          {words.TRY_AGAIN}
                        </button>
                      )}
                      {(note.kind === 'let-go' || note.kind === 'gone') && startRunLink}
                      {note.kind === 'host-closed' && addKeyLink}
                    </p>
                  </div>
                )}
              </div>
              {/* Outside the log, so a question standing again is not read out as a new message. */}
              {questionsShown.length > 0 && !full && (
                <div className={styles.questions} role="group" aria-label={words.questionsName(selected)}>
                  {questionsShown.map(question => (
                    <button
                      key={question.text}
                      type="button"
                      className={styles.questionKey}
                      aria-label={[question.text, question.event, spent ? `${sendOff.charAt(0).toUpperCase()}${sendOff.slice(1)}` : ''].filter(Boolean).join(' ')}
                      disabled={spent !== null}
                      onClick={() => {
                        focusNext.current = 'log';
                        setFocusTick(tick => tick + 1);
                        void ask(question.sent, colony, selected, 'question');
                      }}
                    >
                      <span className={styles.question}>{question.text}</span>
                      {question.event && (
                        <AiWritten className={`${styles.quiet} ${styles.questionEvent}`} authored={question.eventAuthored}>
                          <span translate="no">{question.event}</span>
                        </AiWritten>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {transportNotice && <p className={styles.problem} role="alert"><WarningGlyph />{transportNotice}</p>}
            {limitBlock}
            {full && !answering && (
              <div className={styles.limit} role="status">
                <p className={styles.problem}><WarningGlyph />{words.conversationFull(selected)}</p>
                <p className={styles.keys}>
                  <button type="button" className={styles.textKey} onClick={askToClear}>{words.CLEAR}</button>
                </p>
              </div>
            )}
            <div className={styles.fieldRow}>
              <textarea
                ref={fieldRef}
                className={styles.field}
                rows={1}
                value={draft}
                // The field takes no more than the route does, counted in bytes as the route counts them.
                onChange={event => {
                  if (!selectedKey) return;
                  const value = words.withinBytes(event.target.value);
                  setDraftOf(selectedKey, value);
                  // A question that waited for a connection in the field and
                  // is wiped from it waits no more, and the sentence goes with
                  // it; one edited to another question still waits, and one
                  // that waits as itself is not the field's.
                  if (!value.trim() && waiting.current.get(selectedKey)?.fromField) {
                    waiting.current.delete(selectedKey);
                    dropOfflineNote(selectedKey);
                  }
                }}
                onKeyDown={onFieldKey}
                readOnly={answering}
                placeholder={words.askPlaceholder(selected)}
                aria-label={words.fieldName(selected)}
                aria-describedby={noticeId}
              />
              {/* One key: Send, and Stop while an answer is being written, so focus stays where the press left it. */}
              <button
                type="button"
                className={styles.send}
                // Inactive by its state and not by the browser's own switch: the key that
                // was Stop keeps focus when the answer ends and nothing is typed.
                onClick={answering ? stopAnswer : sendInactive ? undefined : sendDraft}
                aria-disabled={sendInactive || undefined}
                aria-label={answering ? words.STOP : words.sendName(spent ? sendOff : full ? words.CONVERSATION_FULL_REASON : draft.trim() ? '' : words.NOTHING_TYPED)}
              >
                {answering ? words.STOP : words.SEND}
              </button>
            </div>
            <p className={`${styles.quiet} ${styles.lengthLine}`} role="status" aria-live="polite">{lengthLine}</p>
            {allowanceWaits ? <AllowanceWaiting className={styles.allowance} />
              : allowanceLine && <p className={`${styles.quiet} ${styles.allowance}`} role="status">{allowanceLine}</p>}
            </div>
            {turnsBeside && hairlines.length > 0 && (
              <svg className={styles.hairlines} aria-hidden="true" focusable="false" data-testid="chat-hairlines">
                {hairlines.map(path => <path key={path} d={path} />)}
              </svg>
            )}
            </div>
            {moreOpen && (
              // A press outside the sheet closes it, as Escape and Close do.
              <div className={styles.sheetBack} onClick={closeMore}>
                <div
                  ref={sheet}
                  className={styles.sheet}
                  role="dialog"
                  aria-modal="true"
                  aria-label={words.moreName(selected)}
                  onClick={event => event.stopPropagation()}
                  onKeyDown={event => {
                    if (event.key === 'Tab') {
                      // The sheet is all there is to act on while it is open: Tab goes round its keys.
                      const keys = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')];
                      const at = keys.indexOf(document.activeElement as HTMLButtonElement);
                      const next = keys[(at + (event.shiftKey ? keys.length - 1 : 1)) % keys.length];
                      if (next) {
                        event.preventDefault();
                        next.focus();
                      }
                      return;
                    }
                    if (event.key !== 'Escape') return;
                    event.stopPropagation();
                    closeMore();
                  }}
                >
                  {beside && <button type="button" className={styles.sheetRow} onClick={openPage}>{words.OPEN_IN_CHAT}</button>}
                  {takeAwayKey('copy', true)}
                  {takeAwayKey('download', true)}
                  {takeAwayKey('clear', true)}
                  <button type="button" className={styles.sheetRow} onClick={closeMore}>{words.CLOSE}</button>
                </div>
              </div>
            )}
          </div>
        ) : (
          // With nobody to list, the people column says what failed or is not here yet.
          opensOnPerson || (peopleOnTheWay && !phone) ? (
            <PlaceholderFrame phase="placeholder" className={ownStyles.fill}>
              {opensOnPerson ? <ConversationWaiting /> : <FirstWaiting line={freeLine} />}
            </PlaceholderFrame>
          ) : !phone && firstScreen
        )}
      </div>
    </div>
  );
}
