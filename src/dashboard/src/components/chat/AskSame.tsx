/**
 * Ask the same…: the key in the row under an answer that puts the answer's
 * question again, to the same person as they lived under another leader,
 * or to someone else of the colony, so the two answers stand side by side.
 *
 * The key opens a short menu: one row a leader the person also lives
 * under ("Under Dietrich Voss"), "Of someone else", and Close. The menu
 * stands under the row at the row's width, and closes by Escape, a press
 * outside it and Close, with focus back on the key.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 8.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { focusKeyAfter } from './focusBack';
import * as words from './chatWords';
import styles from './ChatPanel.module.scss';

interface AskSameProps {
  /** The other colonies the person lives in, by their place among the run's colonies and their leader's name. */
  leaders: ReadonlyArray<{ index: number; name: string }>;
  /**
   * Asks the same person the same question as they lived under that leader.
   * Returns whether the question went: where it did, focus goes to the
   * conversation, where the two answers stand; where it could not (that
   * conversation is answering, or full), focus returns to the key, beside
   * the words that say why.
   */
  onUnder: (colonyIndex: number) => boolean;
  /** Starts the choice of someone else of the colony to ask. */
  onSomeoneElse: () => void;
  /** Why nothing can be asked now, for the key's name; '' while it can. */
  inactive: string;
  /** What asking again uses, said beside the key once the hour's free messages run low; '' before that. */
  note: string;
}

export function AskSame({ leaders, onUnder, onSomeoneElse, inactive, note }: AskSameProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const key = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    menu.current?.querySelector<HTMLButtonElement>('button')?.focus();
    // A press anywhere outside the key and its menu closes the menu.
    const onPress = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (menu.current?.contains(target) || key.current?.contains(target))) return;
      setOpen(false);
      // Focus was on a row of the menu, which is gone: it returns to the key unless the press gave it to another control.
      focusKeyAfter(key.current, 'outside');
    };
    document.addEventListener('mousedown', onPress);
    return () => document.removeEventListener('mousedown', onPress);
  }, [open]);

  // Nothing can be asked now (the hour's last free message went from the
  // field while the menu stood open): the menu closes. Focus on one of its
  // rows would fall to the page with it, and the key is off: it goes to the
  // conversation the key stands in. Focus elsewhere stays where it is.
  useEffect(() => {
    if (inactive === '') return;
    const inside = menu.current?.contains(document.activeElement) ?? false;
    setOpen(false);
    if (inside) key.current?.closest<HTMLElement>('[role="log"]')?.focus();
  }, [inactive]);

  const close = () => {
    setOpen(false);
    key.current?.focus();
  };
  const pick = (act: () => boolean | void) => {
    setOpen(false);
    // A row pressed in the moment asking stopped does nothing.
    if (inactive !== '') return;
    // The row a key press chose is gone: where the question could not go, focus returns to the key.
    if (act() === false) key.current?.focus();
  };

  return (
    <>
      <button
        ref={key}
        type="button"
        className={styles.textKey}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={inactive ? `${words.ASK_THE_SAME}, ${inactive}` : undefined}
        disabled={inactive !== ''}
        onClick={() => setOpen(current => !current)}
        // Escape on the key closes what it has open too, as on a row of the menu; focus stays on the key.
        onKeyDown={event => {
          if (event.key !== 'Escape' || !open) return;
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
        }}
      >
        {words.ASK_THE_SAME}
      </button>
      {note && <span className={styles.quiet}>{note}</span>}
      {open && (
        <div
          ref={menu}
          id={menuId}
          className={styles.askMenu}
          role="menu"
          aria-label={words.ASK_THE_SAME}
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              close();
              return;
            }
            if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
            // The arrow keys walk the rows, as in any menu.
            event.preventDefault();
            const rows = [...(menu.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
            const at = rows.indexOf(document.activeElement as HTMLButtonElement);
            rows[(at + (event.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length]?.focus();
          }}
        >
          {leaders.map(leader => (
            <button key={leader.index} type="button" role="menuitem" className={styles.askRow} onClick={() => pick(() => onUnder(leader.index))}>
              {words.underLeader(leader.name)}
            </button>
          ))}
          <button type="button" role="menuitem" className={styles.askRow} onClick={() => pick(onSomeoneElse)}>
            {words.OF_SOMEONE_ELSE}
          </button>
          <button type="button" role="menuitem" className={styles.askRow} onClick={close}>
            {words.CLOSE}
          </button>
        </div>
      )}
    </>
  );
}
