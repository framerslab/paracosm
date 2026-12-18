/**
 * A leader's card on Watch: hovering or focusing a leader's name shows the
 * leader's name and archetype, the trait scores (HEXACO's six, or the axes of
 * the leader's own trait model), each a bar with its score, and the orders
 * the leader runs on, in full (issue #651). The home page's saved run shows
 * the same card (landing/homeRun.ts).
 *
 * The card stands over the page, under its name or over it where the window
 * has more room there, and takes no room of its own; it fills its width and
 * scrolls inside itself when the orders are long: with the name focused, the
 * arrow, page, Home and End keys scroll it. It is text, not a dialog:
 * each name names its card with aria-describedby. It closes when the pointer
 * leaves both the name and the card, on Escape, and on a press outside. A
 * press on a name that has no press of its own keeps its card open until a
 * second press; on a touch screen a press on a colony's tab opens it too. A
 * name whose press opens something else (the leader's report) keeps that
 * press, and the card goes as it opens.
 *
 * The cards are kept by the component that holds the names (`useLeaderCards`),
 * so a card stays open while the run plays and the turn's fields are drawn
 * again under it.
 *
 * @module paracosm/dashboard/shared/LeaderCard
 */
import * as React from 'react';
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent as NameKeyEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ScenarioContext } from '../../App';
import { sendEvent } from '../../analytics/send';
import type { LeaderInfo } from '../../hooks/useGameState';
import { AiWritten } from './AiWritten';
import { leaderOrders, ORDERS_LABEL, presetLeadersOf } from './leaderOrders';
import { scrollCard } from './scrollCard';
import { barShare, leaderTraits, scoreText, traitModelField } from './leaderTraits';
import styles from './LeaderCard.module.scss';

void React;

/** The leaders whose card has opened on this page: each counts once a page view. */
const counted = new Set<string>();

/** How long the pointer rests on a name before its card opens, and how long the card waits for the pointer to come back. */
const OPEN_MS = 120;
const LEAVE_MS = 140;
/** The card's widest, and its room from the window's edges. */
const CARD_WIDTH = 440;
const EDGE = 8;

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/** One leader a component's names open a card for. */
export interface CardLeader {
  /** The card's key among the component's cards: each name of this leader opens it. */
  key: string;
  leader: LeaderInfo | null | undefined;
  /** The name the page shows for the leader, where the run's roster has not named it yet. */
  name: string;
  /** The leader's colour on the page, for the bars. */
  color: string;
}

/**
 * What a name's press does beside the card: `card`, nothing of its own (a
 * press keeps the card open); `shared`, something the card can stand beside
 * (a colony's tab, which a touch also opens the card for); `own`, something
 * that takes the screen (the leader's report), so the card goes.
 */
export type NamePress = 'card' | 'shared' | 'own';

/** The props a name takes to open its card. */
export interface NameProps {
  'data-leader-card': string;
  'aria-describedby': string;
  onPointerEnter(event: PointerEvent<HTMLElement>): void;
  onPointerLeave(event: PointerEvent<HTMLElement>): void;
  onPointerDown(event: PointerEvent<HTMLElement>): void;
  onFocus(event: FocusEvent<HTMLElement>): void;
  onBlur(event: FocusEvent<HTMLElement>): void;
  onClick(event: MouseEvent<HTMLElement>): void;
  /** With the name focused and its card open, the arrow, page, Home and End keys scroll the card's long orders. */
  onKeyDown(event: NameKeyEvent<HTMLElement>): void;
}

interface Opened {
  key: string;
  /** The name it stands by: its `data-leader-card` value, found again when the name is drawn again. */
  anchor: string;
  pinned: boolean;
}

/**
 * The cards of a component's leaders: `nameProps` for each name that opens
 * one, and `cards`, the cards themselves, which the component renders once.
 */
export function useLeaderCards(leaders: readonly CardLeader[]): {
  nameProps(key: string, place: string, press: NamePress, onPress?: (event: MouseEvent<HTMLElement>) => void): NameProps;
  cards: ReactNode;
} {
  const baseId = useId();
  const scenario = useContext(ScenarioContext);
  const [open, setOpen] = useState<Opened | null>(null);
  const opened = useRef<Opened | null>(null);
  opened.current = open;
  const coming = useRef(0);
  const leaving = useRef(0);
  const pressedBy = useRef('');
  const boxes = useRef(new Map<string, HTMLDivElement>());

  const cardId = (key: string) => `${baseId}-leader-card-${key}`;
  const anchorOf = (key: string, place: string) => `${baseId}:${key}:${place}`;
  const presets = presetLeadersOf(scenario);
  const shown = leaders.map(entry => {
    const leader = entry.leader;
    const name = leader?.name || entry.name;
    const archetype = leader?.archetype ?? '';
    const traits = leaderTraits(leader ?? {});
    const recorded = leader?.instructions?.trim() ? leader.instructions : '';
    const { text: orders, from: ordersFrom } = leaderOrders(recorded, { name, archetype, hexaco: leader?.hexaco }, presets);
    const authored = (field: string) => leader?.aiAuthorship?.fields.includes(field) === true;
    return { ...entry, name, archetype, traits, orders, ordersFrom, authored: { name: authored('name'), archetype: authored('archetype'), orders: recorded !== '' && authored('instructions') } };
  });
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const close = useCallback(() => {
    window.clearTimeout(coming.current);
    window.clearTimeout(leaving.current);
    setOpen(null);
  }, []);

  const show = useCallback((key: string, anchor: string, pinned: boolean) => {
    window.clearTimeout(coming.current);
    window.clearTimeout(leaving.current);
    const before = opened.current;
    setOpen({ key, anchor, pinned: pinned || (before?.key === key && before.pinned) });
    const entry = shownRef.current.find(candidate => candidate.key === key);
    if (entry && !counted.has(entry.name)) {
      counted.add(entry.name);
      sendEvent('leader_card_open', { surface: 'watch', trait_model: traitModelField(entry.traits) });
    }
  }, []);

  const leaveSoon = useCallback(() => {
    window.clearTimeout(coming.current);
    window.clearTimeout(leaving.current);
    if (opened.current && !opened.current.pinned) leaving.current = window.setTimeout(() => setOpen(null), LEAVE_MS);
  }, []);

  // The open card stands by its name, found again each time the page is drawn and as it scrolls or resizes.
  const place = useCallback(() => {
    const now = opened.current;
    if (!now) return;
    const box = boxes.current.get(now.key);
    const name = document.querySelector(`[data-leader-card="${CSS.escape(now.anchor)}"]`);
    if (!box || !name || name.getClientRects().length === 0) {
      setOpen(null);
      return;
    }
    const at = name.getBoundingClientRect();
    const width = Math.min(CARD_WIDTH, window.innerWidth - 2 * EDGE);
    box.style.width = `${Math.floor(width)}px`;
    const below = window.innerHeight - at.bottom - 2 * EDGE;
    const above = at.top - 2 * EDGE;
    const under = below >= 240 || below >= above;
    box.style.maxHeight = `${Math.round(Math.max(160, Math.min(480, under ? below : above)))}px`;
    const left = Math.max(EDGE, Math.min(window.innerWidth - width - EDGE, at.left));
    const top = under ? at.bottom + EDGE : at.top - EDGE - box.offsetHeight;
    box.style.left = `${Math.round(left)}px`;
    box.style.top = `${Math.round(Math.max(EDGE, top))}px`;
  }, []);
  // A card opens at the top of its orders.
  const shownKey = useRef<string | null>(null);
  useBrowserLayoutEffect(() => {
    const key = open?.key ?? null;
    if (key !== null && key !== shownKey.current) {
      const box = boxes.current.get(key);
      if (box) box.scrollTop = 0;
    }
    shownKey.current = key;
    place();
  });

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The card closes first; whatever else Escape closes stays.
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    const onPress = (event: Event) => {
      const node = event.target instanceof Element ? event.target : null;
      if (node?.closest(`#${CSS.escape(cardId(open.key))}`)) return;
      if (node?.closest(`[data-leader-card^="${CSS.escape(`${baseId}:${open.key}:`)}"]`)) return;
      close();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [open, close, place, baseId]);

  useEffect(() => () => {
    window.clearTimeout(coming.current);
    window.clearTimeout(leaving.current);
  }, []);

  const nameProps = (key: string, where: string, press: NamePress, onPress?: (event: MouseEvent<HTMLElement>) => void): NameProps => {
    const anchor = anchorOf(key, where);
    return {
      'data-leader-card': anchor,
      'aria-describedby': cardId(key),
      onPointerEnter: event => {
        if (event.pointerType === 'touch') return;
        window.clearTimeout(leaving.current);
        if (opened.current?.key === key && opened.current.anchor === anchor) return;
        window.clearTimeout(coming.current);
        coming.current = window.setTimeout(() => show(key, anchor, false), OPEN_MS);
      },
      onPointerLeave: event => {
        if (event.pointerType !== 'touch') leaveSoon();
      },
      onPointerDown: event => { pressedBy.current = event.pointerType; },
      onFocus: event => {
        if (event.currentTarget.matches(':focus-visible')) show(key, anchor, false);
      },
      onBlur: event => {
        const now = opened.current;
        const into = event.relatedTarget instanceof Node && boxes.current.get(key)?.contains(event.relatedTarget);
        if (now?.key === key && now.anchor === anchor && !now.pinned && !into) close();
      },
      onKeyDown: event => {
        const now = opened.current;
        const box = boxes.current.get(key);
        if (now?.key !== key || now.anchor !== anchor || !box) return;
        if (scrollCard(box, event.key)) event.preventDefault();
      },
      onClick: event => {
        const touch = pressedBy.current === 'touch' || pressedBy.current === 'pen';
        pressedBy.current = '';
        if (press === 'own') {
          close();
          onPress?.(event);
          return;
        }
        onPress?.(event);
        if (press === 'card') {
          if (opened.current?.key === key && opened.current.pinned) close();
          else show(key, anchor, true);
        } else if (touch) {
          show(key, anchor, true);
        }
      },
    };
  };

  const cards = typeof document === 'undefined' ? null : createPortal(<>
    {shown.map(entry => {
      const isOpen = open?.key === entry.key;
      const { rows, modelName } = entry.traits;
      return <div key={entry.key} id={cardId(entry.key)} role="tooltip" className={styles.card} hidden={!isOpen}
        data-leader-card-for={entry.name} data-testid="leader-card" style={{ '--leader-color': entry.color } as CSSProperties}
        ref={node => { if (node) boxes.current.set(entry.key, node); else boxes.current.delete(entry.key); }}
        onPointerEnter={() => window.clearTimeout(leaving.current)}
        onPointerLeave={event => { if (event.pointerType !== 'touch') leaveSoon(); }}>
        <p className={styles.name} data-text="heading"><AiWritten authored={entry.authored.name}>{entry.name}</AiWritten></p>
        {entry.archetype && <p className={styles.quiet} data-text="other"><AiWritten authored={entry.authored.archetype}>{entry.archetype}</AiWritten></p>}
        {rows.length > 0 && <>
          <p className={styles.quiet} data-text="other">{modelName} scores, 0 to 1</p>
          <ul className={styles.traits} data-text="other">
            {rows.map(row => <li key={row.key} className={styles.trait} data-trait={row.key}>
              <span className={styles.traitName}>{row.label}</span>
              <span className={styles.bar} aria-hidden="true"><span className={styles.fill} style={{ inlineSize: `${barShare(row.value)}%` }} /></span>
              <span className={styles.score}>{scoreText(row.value)}</span>
            </li>)}
          </ul>
        </>}
        {entry.orders && <>
          {/* Orders the run did not record are the scenario's, and the card says so. */}
          <p className={styles.quiet} data-text="other">{ORDERS_LABEL[entry.ordersFrom === 'scenario' ? 'scenario' : 'run']}</p>
          <p className={styles.orders} data-text="body" data-leader-orders=""><AiWritten authored={entry.authored.orders}>{entry.orders}</AiWritten></p>
        </>}
      </div>;
    })}
  </>, document.body);

  return { nameProps, cards };
}
