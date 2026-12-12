/**
 * Ask the same…: the key in the row under an answer that puts the answer's
 * question again, to the same person as they lived under another leader,
 * or to someone else of the colony, so the two answers stand side by side.
 *
 * The key opens a short menu: the leader the person also lives under
 * ("Under Dietrich Voss"), or "Under another leader" where there are two
 * or more, which opens the colony picker with its search; "Of someone
 * else"; and Close. The menu stands under the row at the row's width, and
 * closes by Escape, a press outside it and Close, with focus back on the
 * key; so does the picker.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 8.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ColonyPopover, type PickerColony } from './ColonyPicker';
import { focusKeyAfter } from './focusBack';
import * as words from './chatWords';
import styles from './ChatPanel.module.scss';

interface AskSameProps {
  /** The other colonies the person lives in. */
  leaders: readonly PickerColony[];
  /** How many colonies the run holds. */
  total: number;
  /** The scenario's word for a colony. */
  settlement: string;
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

export function AskSame({ leaders, total, settlement, onUnder, onSomeoneElse, inactive, note }: AskSameProps) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  /** The picker of another leader, open in the menu's place. */
  const [picking, setPicking] = useState(false);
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
  // field while the menu stood open): the menu closes, and the picker of
  // another leader with it. Focus on one of their rows would fall to the
  // page with them, and the key is off: it goes to the conversation the key
  // stands in. Focus elsewhere stays where it is.
  useEffect(() => {
    if (inactive === '') return;
    const inside = [menu.current, document.getElementById(`${menuId}-leaders`)].some(element => element?.contains(document.activeElement) ?? false);
    setOpen(false);
    setPicking(false);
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
        // What the key has open: its menu, or the picker of another leader that took the menu's place.
        aria-haspopup={picking ? 'listbox' : 'menu'}
        aria-expanded={open || picking}
        aria-controls={open ? menuId : picking ? `${menuId}-leaders` : undefined}
        aria-label={inactive ? `${words.ASK_THE_SAME}, ${inactive}` : undefined}
        disabled={inactive !== ''}
        onClick={() => {
          if (picking) setPicking(false);
          else setOpen(current => !current);
        }}
        // Escape on the key closes what it has open too, as on a row of the menu; focus stays on the key.
        onKeyDown={event => {
          if (event.key !== 'Escape' || (!open && !picking)) return;
          event.preventDefault();
          event.stopPropagation();
          setOpen(false);
          setPicking(false);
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
          // The menu is no message of the conversation's log it opens in: the log does not say it as an addition.
          aria-live="off"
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
          {leaders.length === 1 && (
            <button type="button" role="menuitem" className={styles.askRow} onClick={() => pick(() => onUnder(leaders[0].index))}>
              {words.underLeader(leaders[0].leader)}
            </button>
          )}
          {leaders.length > 1 && (
            <button type="button" role="menuitem" aria-haspopup="listbox" className={styles.askRow} onClick={() => pick(() => setPicking(true))}>
              {words.UNDER_ANOTHER}
            </button>
          )}
          <button type="button" role="menuitem" className={styles.askRow} onClick={() => pick(onSomeoneElse)}>
            {words.OF_SOMEONE_ELSE}
          </button>
          <button type="button" role="menuitem" className={styles.askRow} onClick={close}>
            {words.CLOSE}
          </button>
        </div>
      )}
      {picking && (
        <ColonyPopover
          id={`${menuId}-leaders`}
          colonies={leaders}
          total={total}
          chosen={null}
          settlement={settlement}
          className={styles.pickerFlow}
          keyRef={key}
          onChoose={index => {
            setPicking(false);
            // A colony chosen in the moment asking stopped asks nothing; where the question could not go, focus returns to the key.
            if (inactive !== '') return;
            if (!onUnder(index)) key.current?.focus();
          }}
          onClose={how => {
            setPicking(false);
            focusKeyAfter(key.current, how);
          }}
        />
      )}
    </>
  );
}
