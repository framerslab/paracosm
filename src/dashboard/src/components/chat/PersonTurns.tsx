/**
 * The chosen person's line of turns: one mark a turn they lived, each with
 * its tag and its event's title. A turn opens in place to what the colony
 * decided and how it ended, the person's own words at that turn where the
 * run holds them, and a link to that turn on Watch. At its foot, folded,
 * About holds what else the run knows of the person.
 *
 * The line is one tab stop: the arrow keys move from turn to turn, Enter
 * opens a turn and closes it. A person who lived more than 10 turns shows
 * the first turn, the latest three and every opened turn, and each run of
 * turns between them is one row that opens in place.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 4.
 */
import { Fragment, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { AiWritten } from '../shared/AiWritten';
import {
  SPINE_WHOLE, livedTurns, recordLine, spineRows, turnTag,
  type ChatColony, type ChatPerson, type SpineRow,
} from './chatRun';
import { DEPARTMENT_REPORT } from './answerEvents';
import { sendSourceFollow } from './chatEvents';
import * as words from './chatWords';
import styles from './ChatPanel.module.scss';

interface PersonTurnsProps {
  colony: ChatColony;
  person: ChatPerson;
  settlement: string;
  /** Which part shows: the turns, About, or both. Below 1,100 px each is behind a disclosure of the conversation's head. */
  show: { turns: boolean; about: boolean };
  /** Whether About is a disclosure at the line's foot (from 1,100 px) or already opened by the head's own key. */
  aboutAtFoot: boolean;
  /** The address that opens a turn on Watch, or null where no address opens this run there. */
  watchHref: ((turn: number) => string) | null;
  /** Opens a turn on Watch inside the page, for a run on screen; without it the link is followed. With no address it is a key. */
  onOpenWatch?: (turn: number) => void;
  /** Chooses a person of the colony named under Trusts or Distrusts. */
  onChoosePerson: (person: ChatPerson) => void;
  /** The turns the answer in view drew on: their marks are lit, and they always stand as rows of their own. */
  lit?: ReadonlySet<number>;
  /** Whether the lit turns stand open: the answer in view's events are unfolded. */
  litOpen?: boolean;
  /** Which answer the lit turns are of, as its place in the conversation: two answers can name the same turns. */
  litAnswer?: number;
  /** The departments' reports the answer in view named, by turn, in their own words. */
  litReports?: ReadonlyMap<number, readonly string[]>;
}

const NO_TURNS: ReadonlySet<number> = new Set();

/**
 * The turns a person lived, as one line of marks, and what else the run
 * knows of them. A turn's head opens it in place to the colony's record of
 * the turn, the person's own words at it and a link to the turn on Watch.
 * The line is one tab stop: the arrow keys, Home and End move between the
 * turns. Past 10 turns the runs of turns between the first, the latest
 * three and the opened ones fold to one row each. The turns the answer in
 * view drew on are lit, and stand open while that answer's events are
 * unfolded. About lists the person's age, family, ties and trait scores.
 */
export function PersonTurns({ colony, person, settlement, show, aboutAtFoot, watchHref, onOpenWatch, onChoosePerson, lit = NO_TURNS, litOpen = false, litAnswer = -1, litReports }: PersonTurnsProps) {
  const id = useId();
  const lived = useMemo(() => livedTurns(colony, person), [colony, person]);
  const [open, setOpen] = useState<ReadonlySet<number>>(() => new Set());
  /** The turns of the runs of turns the reader opened: they stay rows of their own. */
  const [revealed, setRevealed] = useState<ReadonlySet<number>>(() => new Set());
  const [whole, setWhole] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [activeTurn, setActiveTurn] = useState<number | null>(null);
  const list = useRef<HTMLOListElement>(null);

  const rows = useMemo<SpineRow[]>(
    // A lit turn always stands as a row of its own, so a hairline reaches a turn that is drawn.
    () => (whole ? lived.map(turn => ({ kind: 'turn', turn })) : spineRows(lived, new Set([...open, ...lit]), revealed)),
    [lived, whole, open, lit, revealed],
  );
  const shownTurns = rows.flatMap(row => (row.kind === 'turn' ? [row.turn.turn] : []));
  /** The one turn head the Tab key reaches: the one last moved to, else the first. */
  const tabStop = activeTurn !== null && shownTurns.includes(activeTurn) ? activeTurn : shownTurns[0];
  const headId = (turn: number) => `${id}-turn-${turn}`;

  // A key that opens more of the line goes away as it does: focus moves to
  // a turn it revealed, so the arrow keys go on from there.
  const focusNext = useRef<number | null>(null);
  useEffect(() => {
    if (focusNext.current === null) return;
    const turn = focusNext.current;
    focusNext.current = null;
    list.current?.querySelector<HTMLElement>(`[data-turn-head="${turn}"]`)?.focus();
  });

  // A turn stands open because the reader opened it, or because the answer
  // in view drew on it while that answer's events are unfolded. A press on
  // an open turn closes it either way: a lit turn the reader closed stays
  // closed until another answer comes into view.
  const [closedLit, setClosedLit] = useState<ReadonlySet<number>>(() => new Set());
  // Another answer that names the same turns is another answer: what the
  // reader closed under the one before opens again under it.
  const litKey = `${litAnswer}:${[...lit].sort((a, b) => a - b).join(',')}`;
  useEffect(() => setClosedLit(current => (current.size ? new Set() : current)), [litKey]);
  const opens = (turn: number) => open.has(turn) || (lit.has(turn) && litOpen && !closedLit.has(turn));
  const toggle = (turn: number) => {
    setActiveTurn(turn);
    const closing = opens(turn);
    setOpen(current => {
      if (current.has(turn) === !closing) return current;
      const next = new Set(current);
      if (closing) next.delete(turn);
      else next.add(turn);
      return next;
    });
    if (lit.has(turn)) {
      setClosedLit(current => {
        const next = new Set(current);
        if (closing) next.add(turn);
        else next.delete(turn);
        return next;
      });
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLOListElement>) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches('[data-turn-head]')) return;
    const at = shownTurns.indexOf(Number(event.target.dataset.turnHead));
    let next = at;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = Math.min(shownTurns.length - 1, at + 1);
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = Math.max(0, at - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = shownTurns.length - 1;
    else return;
    event.preventDefault();
    const turn = shownTurns[next];
    setActiveTurn(turn);
    list.current?.querySelector<HTMLElement>(`[data-turn-head="${turn}"]`)?.focus();
  };

  const followWatch = (event: MouseEvent<HTMLAnchorElement>, turn: number) => {
    // A turn checked against the run: counted wherever the link leads.
    sendSourceFollow('spine');
    if (!onOpenWatch || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenWatch(turn);
  };

  // The run records who a person trusts by name alone. A name two people of the colony share
  // could open the wrong one of them, so it stays plain words.
  const byName = (name: string) => {
    const namesakes = colony.people.filter(candidate => candidate.name === name);
    return namesakes.length === 1 ? namesakes[0] : undefined;
  };
  const tie = (name: string) => {
    const other = byName(name);
    return other
      ? <button key={name} type="button" className={styles.textKey} onClick={() => onChoosePerson(other)} translate="no">{name}</button>
      : <span key={name} translate="no">{name}</span>;
  };
  const about = words.aboutLines(person, settlement);
  const traits = person.traits
    ? words.TRAIT_NAMES.flatMap(([key, name]) => {
      const score = person.traits?.[key];
      return typeof score === 'number' ? [words.traitWords(name, score)] : [];
    })
    : [];
  const aboutShown = show.about && (!aboutAtFoot || aboutOpen);

  return (
    <div className={styles.spine}>
      {show.turns && (
        <>
          {aboutAtFoot && <h3 className={styles.spineHeading}>{words.livedThrough(person)}</h3>}
          <ol ref={list} className={styles.spineList} aria-label={words.turnsListName(person)} onKeyDown={onKeyDown}>
            {rows.map(row => {
              if (row.kind === 'gap') {
                const first = row.turns[0].turn;
                return (
                  <li key={`gap-${first}`} className={styles.spineGap}>
                    <button
                      type="button"
                      className={styles.textKey}
                      onClick={() => {
                        focusNext.current = first;
                        setActiveTurn(first);
                        setRevealed(current => new Set([...current, ...row.turns.map(turn => turn.turn)]));
                      }}
                    >
                      {words.gapWords(row.turns.length)}
                    </button>
                  </li>
                );
              }
              const { turn } = row;
              const isLit = lit.has(turn.turn);
              const isOpen = opens(turn.turn);
              const reports = isLit ? litReports?.get(turn.turn) ?? [] : [];
              const record = recordLine(colony, turn);
              const quote = person.quotes.find(entry => entry.turn === turn.turn);
              return (
                <li key={turn.turn} className={styles.spineTurn} data-open={isOpen} data-lit={isLit || undefined}>
                  <button
                    type="button"
                    id={headId(turn.turn)}
                    className={styles.spineHead}
                    data-turn-head={turn.turn}
                    tabIndex={turn.turn === tabStop ? 0 : -1}
                    aria-expanded={isOpen}
                    aria-controls={`${headId(turn.turn)}-record`}
                    aria-label={isLit ? `${words.turnName(turn)}, in the last answer` : words.turnName(turn)}
                    onClick={() => toggle(turn.turn)}
                  >
                    <span className={styles.turnMark} data-turn-mark={turn.turn} aria-hidden="true" />
                    <span className={styles.turnTag} data-turn-tag={isLit ? turn.turn : undefined}>{turnTag(turn)}</span>
                    {isLit && <span className={styles.quiet}>In the answer in view</span>}
                    <AiWritten className={styles.turnTitle} authored={turn.titleAuthored}>
                      <span translate="no">{turn.title}</span>
                    </AiWritten>
                  </button>
                  {isOpen && (
                    <div id={`${headId(turn.turn)}-record`} className={styles.spineRecord}>
                      {record && <AiWritten as="p" className={styles.quiet} authored={turn.decisionAuthored}>{record}</AiWritten>}
                      {reports.map((report, index) => (
                        <Fragment key={index}>
                          <p className={styles.quiet}>{DEPARTMENT_REPORT}</p>
                          <AiWritten as="p" className={styles.quiet} authored>{report}</AiWritten>
                        </Fragment>
                      ))}
                      {quote ? (
                        <>
                          <p className={styles.quiet}>{words.wordsThatTurn(person)}</p>
                          <AiWritten as="p" className={styles.spineQuote} authored>{quote.quote}</AiWritten>
                        </>
                      ) : (
                        <p className={styles.quiet}>{words.noWordsThatTurn(person)}</p>
                      )}
                      {watchHref ? (
                        <a
                          className={styles.link}
                          href={watchHref(turn.turn)}
                          onClick={event => followWatch(event, turn.turn)}
                          // The middle key opens the link in a new tab without a click: that is a turn checked too.
                          onAuxClick={event => {
                            if (event.button === 1) sendSourceFollow('spine');
                          }}
                        >
                          {words.openOnWatch(turn.turn)}
                        </a>
                      ) : onOpenWatch && (
                        <button
                          type="button"
                          className={styles.link}
                          onClick={() => {
                            sendSourceFollow('spine');
                            onOpenWatch(turn.turn);
                          }}
                        >
                          {words.openOnWatch(turn.turn)}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
          {lived.length === 1 && person.joinedKnown && colony.turns.length > 1 && (
            <p className={styles.quiet}>{words.oneTurnToAsk(person)}</p>
          )}
        </>
      )}
      {(aboutAtFoot || (show.turns && lived.length > SPINE_WHOLE && !whole)) && (
        <p className={styles.spineFoot}>
          {show.turns && lived.length > SPINE_WHOLE && !whole && (
            <button
              type="button"
              className={styles.textKey}
              onClick={() => {
                focusNext.current = tabStop ?? null;
                setWhole(true);
              }}
            >
              {words.allTurns(lived.length)}
            </button>
          )}
          {aboutAtFoot && (
            <button
              type="button"
              className={styles.textKey}
              aria-expanded={aboutOpen}
              aria-controls={`${id}-about`}
              onClick={() => setAboutOpen(current => !current)}
            >
              {words.aboutPerson(person)}
            </button>
          )}
        </p>
      )}
      {aboutShown && (
        <div id={`${id}-about`} className={styles.about}>
          {about.length === 0 && traits.length === 0 && person.trusts.length === 0 && person.distrusts.length === 0
            ? <p className={styles.quiet}>The run holds nothing more about {person.name}.</p>
            : (
              <ul className={styles.aboutList}>
                {about.map(line => <li key={line}>{line}</li>)}
                {person.trusts.length > 0 && <li>Trusts: {person.trusts.map(tie).flatMap((node, index) => (index ? [', ', node] : [node]))}</li>}
                {person.distrusts.length > 0 && <li>Distrusts: {person.distrusts.map(tie).flatMap((node, index) => (index ? [', ', node] : [node]))}</li>}
                {traits.map(line => <li key={line}>{line}</li>)}
              </ul>
            )}
        </div>
      )}
    </div>
  );
}
