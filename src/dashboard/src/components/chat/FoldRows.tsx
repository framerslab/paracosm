/**
 * The open department of a colony of 200 people or more: its rows drawn
 * 40 at a time inside a scroller of its own.
 *
 * Where the scroller stands is this component's own state, so a scroll
 * draws these rows again and nothing else of the chat: the panel around
 * them (the conversation, its head, the map) is not drawn again for each
 * row scrolled past. Each department and each side (Living, Died) opens a
 * scroller of its own, at the department's head, and the rows it draws
 * start there with it.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 1, "at a limit".
 */
import { useState, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import type { ChatPerson } from './chatRun';
import { rowWindow } from './rowWindow';
import styles from './ChatPanel.module.scss';

interface FoldRowsProps {
  /** The scroller's id, for the department's key that controls it. */
  id: string;
  /** The department's people on the side shown, in the order they stand. */
  people: readonly ChatPerson[];
  /** The height of one row, in px. */
  rowSize: number;
  /** The most of the department in view, in px. */
  viewHeight: number;
  /** The list's name: "Engineering, people of Aria Chen's colony". */
  label: string;
  /** The person the arrow keys are on, if any; named as the active row while their row is drawn. */
  activeId: string | null;
  /** A person's row's element id. */
  rowDomId: (id: string) => string;
  /** The scroller, which the arrow keys and the choice of a person move. */
  scrollerRef: Ref<HTMLDivElement>;
  /** The list, which takes focus. */
  listRef: Ref<HTMLDivElement>;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  /** One person's row, with their place among the department's people, from 1, and how many there are. */
  row: (person: ChatPerson, place: number, of: number) => ReactNode;
}

/** The scroller of an open department and the 40 rows of it drawn. */
export function FoldRows({ id, people, rowSize, viewHeight, label, activeId, rowDomId, scrollerRef, listRef, onKeyDown, row }: FoldRowsProps) {
  // Kept by whole rows: the rows are drawn again only when the first row in view changes.
  const [top, setTop] = useState(0);
  const drawn = rowWindow(people.length, rowSize, top, viewHeight);
  const activeAt = activeId ? people.findIndex(person => person.id === activeId) : -1;

  return (
    <div
      ref={scrollerRef}
      id={id}
      className={styles.foldRows}
      onScroll={event => setTop(Math.floor(event.currentTarget.scrollTop / rowSize) * rowSize)}
    >
      <div
        ref={listRef}
        className={styles.list}
        role="listbox"
        tabIndex={0}
        aria-label={label}
        // The active row is named only while it is drawn: an id with no element names nothing.
        aria-activedescendant={activeId && activeAt >= drawn.first && activeAt < drawn.end ? rowDomId(activeId) : undefined}
        onKeyDown={onKeyDown}
        style={{ paddingBlockStart: drawn.above, paddingBlockEnd: drawn.below }}
      >
        {people.slice(drawn.first, drawn.end).map((person, offset) => row(person, drawn.first + offset + 1, people.length))}
      </div>
    </div>
  );
}
