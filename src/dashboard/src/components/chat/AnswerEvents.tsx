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
import { useEffect, useId, useState, type MouseEvent } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { turnTag, type ChatPerson } from './chatRun';
import {
  answeredBy, copyText, drewOn, eventsOf, givenLine, moreGiven, recordLabel, recordsGiven,
  type AnswerEvent, type AnswerSource,
} from './answerEvents';
import { openOnWatch } from './chatWords';
import styles from './ChatPanel.module.scss';

interface AnswerEventsProps {
  person: ChatPerson;
  question: string;
  answer: string;
  /** The records the model was given, or null where the server sent none with the answer. */
  sources: AnswerSource[] | null;
  model?: string;
  seconds?: number;
  tokens?: number;
  /** Whether the events are unfolded. */
  open: boolean;
  onToggle: () => void;
  /** Whether the named turns stand here (below 1,100 px) or on the person's line of turns beside the messages. */
  turnsHere: boolean;
  /** The first line of the copied text: it says the answer is a simulated person's, and whose. */
  copyHead: string;
  /** The address that opens a turn on Watch, or null where the run cannot be opened there. */
  watchHref: ((turn: number) => string) | null;
  onOpenWatch?: (turn: number) => void;
  /** Marks the row of keys, so the hairlines know where the answer's row is. */
  rowMark: string;
}

/** Shown in the Copy key for two seconds after a copy, and announced. */
const COPIED_MS = 2_000;

export function AnswerEvents({
  person, question, answer, sources, model, seconds, tokens, open, onToggle, turnsHere, copyHead, watchHref, onOpenWatch, rowMark,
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
      await navigator.clipboard.writeText(copyText(copyHead, question, answer, events));
      setCopied('yes');
    } catch {
      setCopied('refused');
    }
  };

  const followWatch = (event: MouseEvent<HTMLAnchorElement>, turn: number) => {
    if (!onOpenWatch || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenWatch(turn);
  };

  const turnRows = (list: readonly AnswerEvent[], lit: boolean) => (
    <ol className={styles.answerTurns}>
      {list.map(event => (
        <li key={event.turn} className={styles.answerTurn} data-unlit={lit ? undefined : true}>
          <span className={styles.turnMark} aria-hidden="true" />
          <span className={styles.turnTag}>{turnTag({ turn: event.turn, time: event.year })}</span>
          {event.title && <span className={styles.turnTitle} translate="no">{event.title}</span>}
          {event.records.map(record => (
            <span key={record.id} className={styles.answerRecord}>
              <span className={styles.quiet}>{recordLabel(person, record)}</span>
              <AiWritten as="span" className={lit ? styles.spineQuote : styles.quiet} authored={record.kind === 'reaction'}>{record.words}</AiWritten>
            </span>
          ))}
          {watchHref && (
            <a className={styles.link} href={watchHref(event.turn)} onClick={click => followWatch(click, event.turn)}>
              {openOnWatch(event.turn)}
            </a>
          )}
        </li>
      ))}
    </ol>
  );

  return (
    <div className={styles.answerFoot}>
      <p className={styles.answerKeys} data-answer-keys={rowMark}>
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
      </p>
      <p className={styles.answerMeta}>{answeredBy(model, seconds, tokens)}</p>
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
