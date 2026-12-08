/**
 * What stands under a finished answer: one row of keys whose first says
 * what the answer drew on, a quiet line with the model, the seconds and
 * the tokens, and, opened, the turns the answer drew on with their records.
 *
 * The events are the records the model named among the ones the server
 * gave it for the question; a record the server did not give is never
 * here. An answer that named none says so in words. The opened events end
 * on a line that says how many records the model was given and how many it
 * named, and the ones it did not name open under that line, unlit.
 *
 * From 1,100 px the named turns are lit and opened on the person's line of
 * turns beside the messages, so only the closing line stands here; below
 * that they stand here as a short line of their own.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 7.
 */
import { useEffect, useId, useState, type MouseEvent, type ReactNode } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { recordLine, turnTag, type ChatColony, type ChatPerson } from './chatRun';
import {
  DEPARTMENT_REPORT, EVENTS_UNREAD, FROM_COLONY_RECORD, answeredBy, copyText, drewOn, eventsOf, givenLine, moreGiven, ownWordsAt, recordsGiven,
  type AnswerEvent, type AnswerSource,
} from './answerEvents';
import { WarningGlyph } from './WarningGlyph';
import { sendSourceFollow } from './chatEvents';
import { openOnWatch, wordsThatTurn } from './chatWords';
import styles from './ChatPanel.module.scss';

interface AnswerEventsProps {
  /** The colony the person lives in: a turn's record is read from its turns. */
  colony: ChatColony;
  person: ChatPerson;
  question: string;
  answer: string;
  /** The records the model was given, or null where the server sent none with the answer. */
  sources: AnswerSource[] | null;
  model?: string;
  seconds?: number;
  tokens?: number;
  /** What the answer cost in dollars, where it was written on the visitor's own key. */
  cost?: number;
  /** Whether the events are unfolded. */
  open: boolean;
  onToggle: () => void;
  /** Whether the named turns stand here (below 1,100 px) or on the person's line of turns beside the messages. */
  turnsHere: boolean;
  /** The first line of the copied text: it says the answer is a simulated person's, and whose. */
  copyHead: string;
  /** The address that opens a turn on Watch, or null where no address opens this run there. */
  watchHref: ((turn: number) => string) | null;
  /** Opens a turn on Watch inside the page; with no address it is a key. */
  onOpenWatch?: (turn: number) => void;
  /** Marks the row of keys, so the hairlines know where the answer's row is. */
  rowMark: string;
  /** The row's further keys, after Copy answer: Ask the same…, or Back to one answer. */
  children?: ReactNode;
}

/** Shown in the Copy key for two seconds after a copy, and announced. */
const COPIED_MS = 2_000;

/**
 * The row of keys under a finished answer and, opened, the events it drew
 * on. The panel says whether they are open (`open`, `onToggle`), whether
 * the named turns stand here or on the person's line of turns beside the
 * messages (`turnsHere`), and how a turn opens on Watch (`watchHref`,
 * `onOpenWatch`). `copyHead` is the first line of a copied answer, and
 * `rowMark` names the row for the hairlines that end on it.
 */
export function AnswerEvents({
  colony, person, question, answer, sources, model, seconds, tokens, cost, open, onToggle, turnsHere, copyHead, watchHref, onOpenWatch, rowMark, children,
}: AnswerEventsProps) {
  const listId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const [copied, setCopied] = useState<'no' | 'yes' | 'refused'>('no');
  const named = sources?.filter(source => source.named) ?? [];
  const unnamed = sources?.filter(source => !source.named) ?? [];
  const events = eventsOf(named);

  useEffect(() => {
    if (copied !== 'yes') return;
    const timer = window.setTimeout(() => setCopied('no'), COPIED_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(copyText(copyHead, question, answer, sources ? events : null));
      setCopied('yes');
    } catch {
      setCopied('refused');
    }
  };

  const followWatch = (event: MouseEvent<HTMLAnchorElement>, turn: number, lit: boolean) => {
    // Under an answer, or among the records the model was given and did not name.
    sendSourceFollow(lit ? 'under' : 'more');
    if (!onOpenWatch || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenWatch(turn);
  };

  /**
   * The turns as a short line: one mark a turn with its tag and title. A
   * turn the answer drew on says what it drew from there, as the person's
   * line of turns does: the colony's record of the turn (what the leader
   * decided and how it ended) and the person's own words at that turn. A
   * turn the model was given and did not name is its tag, its title and
   * its link alone. Past six turns the line scrolls inside itself.
   */
  const turnRows = (list: readonly AnswerEvent[], lit: boolean) => (
    <ol className={styles.answerTurns} data-many={list.length > 6 || undefined}>
      {list.map(event => {
        const turn = colony.turns.find(candidate => candidate.turn === event.turn);
        const fromColony = event.records.some(record => record.kind !== 'reaction');
        const quotes = ownWordsAt(event, person.quotes.find(entry => entry.turn === event.turn)?.quote);
        const record = turn ? recordLine(colony, turn) : '';
        return (
          <li key={event.turn} className={styles.answerTurn} data-unlit={lit ? undefined : true}>
            <span className={styles.turnMark} aria-hidden="true" />
            <span className={styles.turnTag}>{turnTag({ turn: event.turn, time: event.year })}</span>
            {event.title && (
              <AiWritten className={styles.turnTitle} authored={turn?.titleAuthored ?? false}>
                <span translate="no">{event.title}</span>
              </AiWritten>
            )}
            {lit && fromColony && (
              <span className={styles.answerRecord}>
                <span className={styles.quiet}>{FROM_COLONY_RECORD}</span>
                {record && <AiWritten className={styles.quiet} authored={turn?.decisionAuthored ?? false}>{record}</AiWritten>}
              </span>
            )}
            {lit && event.records.filter(record => record.kind === 'department' && record.words).map(record => (
              <span key={record.id} className={styles.answerRecord}>
                <span className={styles.quiet}>{DEPARTMENT_REPORT}</span>
                <AiWritten className={styles.quiet} authored>{record.words}</AiWritten>
              </span>
            ))}
            {lit && quotes.map((quote, index) => (
              <span key={index} className={styles.answerRecord}>
                <span className={styles.quiet}>{wordsThatTurn(person)}</span>
                <AiWritten className={styles.spineQuote} authored>{quote}</AiWritten>
              </span>
            ))}
            {watchHref ? (
              <a
                className={styles.link}
                href={watchHref(event.turn)}
                onClick={click => followWatch(click, event.turn, lit)}
                // The middle key opens the link in a new tab without a click: that is a turn checked too.
                onAuxClick={click => {
                  if (click.button === 1) sendSourceFollow(lit ? 'under' : 'more');
                }}
              >
                {openOnWatch(event.turn)}
              </a>
            ) : onOpenWatch && (
              <button
                type="button"
                className={styles.link}
                onClick={() => {
                  sendSourceFollow(lit ? 'under' : 'more');
                  onOpenWatch(event.turn);
                }}
              >
                {openOnWatch(event.turn)}
              </button>
            )}
          </li>
        );
      })}
    </ol>
  );

  return (
    <div className={styles.answerFoot}>
      <div className={styles.answerKeys} data-answer-keys={rowMark}>
        {sources !== null && (named.length > 0 ? (
          <button type="button" className={styles.textKey} aria-expanded={open} aria-controls={listId} onClick={onToggle}>
            {drewOn(events.length)}
          </button>
        ) : (
          <>
            <span className={styles.quiet}>{drewOn(0)}</span>
            {unnamed.length > 0 && (
              <button type="button" className={styles.textKey} aria-expanded={open} aria-controls={listId} onClick={onToggle}>
                {recordsGiven(unnamed.length)}
              </button>
            )}
          </>
        ))}
        <button type="button" className={styles.textKey} onClick={() => void copy()}>
          {copied === 'yes' ? 'Copied' : 'Copy answer'}
        </button>
        {children}
      </div>
      {/* The line needs something to say: an answer whose last event did not arrive carries none of the three. */}
      {(model !== undefined || seconds !== undefined || tokens !== undefined) && (
        <p className={styles.answerMeta}>{answeredBy(model, seconds, tokens, cost)}</p>
      )}
      {/* The answer stands; only the records it drew on did not arrive with it. */}
      {sources === null && <p className={styles.problem}><WarningGlyph />{EVENTS_UNREAD}</p>}
      <span className="sr-only" role="status">{copied === 'yes' ? 'Copied' : ''}</span>
      {copied === 'refused' && <p className={styles.quiet} role="alert">Could not copy. Select the text instead.</p>}
      {open && sources !== null && sources.length > 0 && (
        <div id={listId} className={styles.answerEvents} role="group" aria-label="Events this answer drew on">
          {turnsHere && events.length > 0 && turnRows(events, true)}
          <p className={styles.quiet}>{givenLine(person, sources.length, named.length)}</p>
          {named.length > 0 && unnamed.length > 0 && (
            <button type="button" className={styles.textKey} aria-expanded={moreOpen} onClick={() => setMoreOpen(current => !current)}>
              {moreGiven(unnamed.length)}
            </button>
          )}
          {(named.length === 0 || moreOpen) && unnamed.length > 0 && turnRows(eventsOf(unnamed), false)}
        </div>
      )}
    </div>
  );
}
