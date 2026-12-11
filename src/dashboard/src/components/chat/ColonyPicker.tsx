/**
 * The colony picker: how one colony of a run of 3 to 300 is chosen.
 *
 * A key shows the chosen colony ("Aria Chen's colony, 1 of 24"). It opens a
 * popover the width of its place with a search field over every colony's
 * leader and archetype, and a list that scrolls up and down only, each row
 * the colony's place, its leader, the archetype and the count of people.
 * The list draws 40 rows at a time. The popover closes by Escape, a press
 * outside it and its close key, with focus back on the key.
 *
 * The popover alone ({@link ColonyPopover}) also stands under an answer,
 * where Ask the same… chooses another leader.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md features 1 and 8.
 */
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { focusKeyAfter } from './focusBack';
import { rowWindow, scrollToRow } from './rowWindow';
import * as words from './chatWords';
import styles from './ChatPanel.module.scss';

/** One colony as the picker lists it. */
export interface PickerColony {
  /** The colony's place among the run's colonies, from 0. */
  index: number;
  /** The leader's name. */
  leader: string;
  archetype: string;
  /** How many people the colony lists; 0 for a colony with nobody yet, which cannot be chosen. */
  people: number;
}

/** The height of one row of the list, in px. */
const ROW = 56;
/** The most of the list in view, in px: six rows. */
const VIEW = ROW * 6;

interface ColonyPopoverProps {
  /** The colonies to choose from. */
  colonies: readonly PickerColony[];
  /** How many colonies the run holds, for "1 of 24". */
  total: number;
  /** The colony marked as chosen, by its place; null where none is. */
  chosen: number | null;
  /** The scenario's word for a colony. */
  settlement: string;
  /** Where the popover stands: over what follows its key, or in the page's flow. */
  className: string;
  /** The popover's id, for the key that controls it. */
  id?: string;
  /** The key that opened it: a press on the key is not a press outside. */
  keyRef: RefObject<HTMLElement | null>;
  onChoose: (index: number) => void;
  /** Closes it: by Escape or its close key, or by a press outside. */
  onClose: (how: 'key' | 'outside') => void;
}

/** The search field, the close key and the list of colonies, 40 rows drawn at a time. */
export function ColonyPopover({ colonies, total, chosen, settlement, className, id, keyRef, onChoose, onClose }: ColonyPopoverProps) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(() => Math.max(0, colonies.findIndex(colony => colony.index === chosen)));
  const [scrollTop, setScrollTop] = useState(0);
  const popover = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const closing = useRef(onClose);
  closing.current = onClose;

  const found = useMemo(() => {
    const asked = query.trim().toLowerCase();
    if (!asked) return colonies;
    return colonies.filter(colony => `${colony.leader} ${colony.archetype}`.toLowerCase().includes(asked));
  }, [colonies, query]);
  const drawn = rowWindow(found.length, ROW, scrollTop, VIEW);

  useEffect(() => {
    search.current?.focus();
    // Where the column it opens in is short, the column scrolls to show it whole.
    popover.current?.scrollIntoView({ block: 'nearest' });
    // It opens with the chosen colony in view.
    if (scroller.current) scroller.current.scrollTop = scrollToRow(active, ROW, 0, scroller.current.clientHeight || VIEW);
    // A press anywhere outside the key and the popover closes it.
    const onPress = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (popover.current?.contains(target) || keyRef.current?.contains(target))) return;
      closing.current('outside');
    };
    document.addEventListener('mousedown', onPress);
    return () => document.removeEventListener('mousedown', onPress);
    // Once, as it opens.
  }, []);

  const choose = (colony: PickerColony | undefined) => {
    if (!colony || colony.people === 0) return;
    onChoose(colony.index);
  };
  const move = (to: number) => {
    if (found.length === 0) return;
    const next = Math.max(0, Math.min(found.length - 1, to));
    setActive(next);
    if (scroller.current) scroller.current.scrollTop = scrollToRow(next, ROW, scroller.current.scrollTop, scroller.current.clientHeight || VIEW);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // A key that belongs to a word still being composed (an input method's Enter) is that word's.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onClose('key');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      move(active + 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      move(active - 1);
    } else if (event.key === 'Enter' && event.target === search.current) {
      event.preventDefault();
      choose(found[active]);
    }
  };
  const rowId = (index: number) => `${listId}-${index}`;
  const name = `${settlement.charAt(0).toUpperCase()}${settlement.slice(1)}`;

  return (
    // The popover is no message: under an answer it opens inside the conversation's log, which says each
    // message once as it is added, and its rows change as its list scrolls. aria-live="off" keeps them out
    // of what the log says; "No colony matches" is a status of its own and is still heard.
    <div ref={popover} id={id} className={`${styles.pickerPopover} ${className}`} data-colony-picker="" aria-live="off" onKeyDown={onKeyDown}>
      <div className={styles.pickerHead}>
        <input
          ref={search}
          type="text"
          role="combobox"
          className={styles.find}
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setActive(0);
            setScrollTop(0);
            if (scroller.current) scroller.current.scrollTop = 0;
          }}
          placeholder={words.findColony(settlement)}
          aria-label={words.findColony(settlement)}
          // The list is drawn while the search matches a colony; with none, nothing stands to point at.
          aria-expanded={found.length > 0}
          aria-controls={found.length > 0 ? listId : undefined}
          aria-activedescendant={found[active] ? rowId(found[active].index) : undefined}
          autoComplete="off"
          spellCheck={false}
        />
        <button type="button" className={styles.textKey} onClick={() => onClose('key')}>{words.CLOSE}</button>
      </div>
      {/* The status stands, empty and out of sight, from the moment the popover opens, so a screen reader
          hears "No colony matches" when a search finds none: words put into a live region are said, a
          region that arrives with its words often is not. */}
      <div className={found.length === 0 ? styles.pickerNone : 'sr-only'} role="status">
        {found.length === 0 && (
          <>
            <p className={styles.body}>{words.noColony(settlement)}</p>
            <button
              type="button"
              className={styles.textKey}
              onClick={() => {
                setQuery('');
                search.current?.focus();
              }}
            >
              {words.CLEAR_SEARCH}
            </button>
          </>
        )}
      </div>
      {found.length > 0 && (
        <div
          ref={scroller}
          className={styles.pickerList}
          onScroll={event => {
            const top = event.currentTarget.scrollTop;
            // Kept by whole rows: the rows drawn change only when the first row in view does, so a scroll within a row draws nothing again.
            setScrollTop(Math.floor(top / ROW) * ROW);
            // The row the keys are on stays among the rows in view, so Enter never chooses a row out of sight.
            const first = Math.ceil(top / ROW);
            const last = Math.max(first, Math.floor((top + event.currentTarget.clientHeight) / ROW) - 1);
            setActive(current => Math.min(found.length - 1, current < first ? first : current > last ? last : current));
          }}
        >
          <div
            id={listId}
            role="listbox"
            aria-label={name}
            style={{ paddingBlockStart: drawn.above, paddingBlockEnd: drawn.below }}
          >
            {found.slice(drawn.first, drawn.end).map((colony, offset) => {
              const at = drawn.first + offset;
              const empty = colony.people === 0;
              return (
                <div
                  key={colony.index}
                  id={rowId(colony.index)}
                  role="option"
                  aria-selected={colony.index === chosen}
                  aria-disabled={empty || undefined}
                  aria-setsize={found.length}
                  aria-posinset={at + 1}
                  aria-label={words.colonyRowName(colony.leader, colony.index + 1, total, colony.archetype, colony.people)}
                  className={[
                    styles.pickerRow,
                    colony.index === chosen ? styles.rowChosen : '',
                    at === active ? styles.pickerRowActive : '',
                  ].filter(Boolean).join(' ')}
                  data-colony={colony.index}
                  onClick={() => choose(colony)}
                >
                  <span className={styles.pickerPlace}>{colony.index + 1}</span>
                  <span className={styles.rowWords}>
                    <span className={`${styles.name} ${styles.oneLine}`} translate="no">{colony.leader}</span>
                    {/* A long archetype is cut; the count, or why the colony cannot be chosen, never is. */}
                    <span className={`${styles.quiet} ${styles.pickerFacts}`}>
                      {colony.archetype && (
                        <>
                          <span className={styles.oneLine}>{colony.archetype}</span>
                          <span aria-hidden="true">·</span>
                        </>
                      )}
                      <span className={styles.pickerCount}>{empty ? words.NOBODY_YET : words.peopleCount(colony.people)}</span>
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

interface ColonyPickerProps {
  /** The colonies to choose from. */
  colonies: readonly PickerColony[];
  /** How many colonies the run holds, for "1 of 24". */
  total: number;
  /** The colony on screen, by its place. */
  chosen: number;
  /** What the key reads: "Aria Chen's colony, 1 of 24". */
  label: string;
  /** The scenario's word for a colony. */
  settlement: string;
  onChoose: (index: number) => void;
}

/** The key that shows the chosen colony, and the popover it opens over what follows it. */
export function ColonyPicker({ colonies, total, chosen, label, settlement, onChoose }: ColonyPickerProps) {
  const [open, setOpen] = useState(false);
  const key = useRef<HTMLButtonElement>(null);
  const popoverId = useId();
  // The colony's name, then its place among the colonies, which takes a line of its own where the key is narrow.
  const cut = label.lastIndexOf(', ');

  return (
    <div className={styles.picker}>
      <button
        ref={key}
        type="button"
        className={styles.pickerKey}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        aria-label={label}
        onClick={() => setOpen(current => !current)}
        // Escape on the key closes the popover too (Shift+Tab from its search reaches the key); focus stays on the key.
        onKeyDown={event => {
          if (event.key !== 'Escape' || !open) return;
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }}
      >
        <span className={styles.pickerWords}>
          <span>{cut < 0 ? label : label.slice(0, cut + 1)}</span>
          {cut >= 0 && <>{' '}<span className={styles.pickerOf}>{label.slice(cut + 2)}</span></>}
        </span>
        <svg viewBox="0 0 12 8" width="12" height="8" aria-hidden="true" focusable="false">
          <path d="m1 1 5 5 5-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <ColonyPopover
          id={popoverId}
          colonies={colonies}
          total={total}
          chosen={chosen}
          settlement={settlement}
          className={styles.pickerOver}
          keyRef={key}
          onChoose={index => {
            setOpen(false);
            key.current?.focus();
            onChoose(index);
          }}
          onClose={how => {
            setOpen(false);
            focusKeyAfter(key.current, how);
          }}
        />
      )}
    </div>
  );
}
