/**
 * The conversation beside the run (issue #728): on Watch and Visualization
 * the one Chat panel opens at the side of the colonies, with the tab, the
 * address and the turn as they were.
 *
 * The page's shell holds this state, in memory alone: that the panel is open
 * for the run on screen, who was chosen for it from outside (a person's card
 * or their name), and the key that opened it, which gets focus back as it
 * closes. The panel shows while the tab in hand has room for it, so a look at
 * another tab hides it and coming back shows it again; a new run on screen
 * closes it.
 *
 * @module paracosm/dashboard/chat/useTalkBeside
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

/** A person chosen from outside the panel. Each press is a choice of its own, also of the person already chosen. */
export interface ChatAsk {
  /** The person's id. */
  agentId: string;
  /** The place of their colony among the run's colonies, from 0. */
  colony: number;
  /** Which opening of the panel asked for them. */
  press: number;
}

/** What Watch and Visualization need of the panel: each has a Talk key, in its play bar or its row of keys. */
export interface TalkKey {
  /** Whether the panel stands beside the run. */
  open: boolean;
  /** Opens the panel, or closes it. `key` is the key pressed. */
  toggle: (key: HTMLElement) => void;
  close: TalkBeside['close'];
}

export interface TalkBeside {
  /** Whether the panel stands beside the run on screen. */
  shown: boolean;
  /** How many times a press has opened the panel so far, or asked it for a person; 0 while it is not shown. */
  press: number;
  /** The person the latest press asked for; null where it asked for nobody. */
  ask: ChatAsk | null;
  /** Opens the panel, on a person where one is given. `from` is what was pressed; focus goes back to it. */
  open: (from: HTMLElement | null, person?: { agentId: string; colony: number }) => void;
  /**
   * Closes the panel. Focus goes back to what opened it, or to the Talk key
   * where that is gone; `leave` takes focus nowhere, for a close that is not
   * the reader's own.
   */
  close: (focus?: 'back' | 'leave') => void;
  /** What the Talk key's press does. */
  toggle: (key: HTMLElement) => void;
}

/** Marks the key that opens the panel, on the tab in hand. */
export const TALK_KEY = '[data-talk-key]';

/** Whether an element is on the page and drawn, so focus can go to it. */
const drawn = (element: HTMLElement | null): element is HTMLElement => element !== null && element.isConnected && element.getClientRects().length > 0;

/**
 * The panel beside the run on screen.
 *
 * @param run Names the run on screen; another run's panel is another panel.
 * @param fits Whether the tab in hand can hold the panel now: Watch or Visualization, over a run that has people.
 */
export function useTalkBeside(run: string, fits: boolean): TalkBeside {
  const [opened, setOpened] = useState<{ run: string; press: number; ask: ChatAsk | null } | null>(null);
  // Another run is on screen: its people are other people, and nobody opened the panel on them.
  if (opened !== null && opened.run !== run) setOpened(null);
  const now = opened !== null && opened.run === run ? opened : null;
  const shown = fits && now !== null;

  const presses = useRef(0);
  const opener = useRef<HTMLElement | null>(null);
  /** Set by a close that is the reader's own, until the panel has gone and focus is back. */
  const returning = useRef(false);

  const open = useCallback<TalkBeside['open']>((from, person) => {
    // Safari gives a pressed key no focus of its own, so the key says which one it is. The page's body, which holds the
    // focus nothing else has, is no place to go back to.
    const at = document.activeElement;
    opener.current = from ?? (at instanceof HTMLElement && at !== document.body ? at : null);
    returning.current = false;
    presses.current += 1;
    const press = presses.current;
    setOpened({ run, press, ask: person ? { ...person, press } : null });
  }, [run]);

  const close = useCallback<TalkBeside['close']>((focus = 'back') => {
    returning.current = focus === 'back';
    setOpened(null);
  }, []);

  const toggle = useCallback((key: HTMLElement) => {
    if (!shown) {
      open(key);
      return;
    }
    // The key pressed closes it, whatever opened it: focus stays on the key.
    opener.current = key;
    close();
  }, [shown, open, close]);

  // Once the panel has gone, and what it covered or set aside is drawn again.
  useLayoutEffect(() => {
    if (shown || !returning.current) return;
    returning.current = false;
    const from = opener.current;
    opener.current = null;
    const key = document.querySelector<HTMLElement>(TALK_KEY);
    // A tab with no Talk key (a run of one leader on Watch has no play bar) takes focus itself.
    (drawn(from) ? from : drawn(key) ? key : document.getElementById('main-content'))?.focus();
  }, [shown]);

  return { shown, press: shown ? now.press : 0, ask: now?.ask ?? null, open, close, toggle };
}
