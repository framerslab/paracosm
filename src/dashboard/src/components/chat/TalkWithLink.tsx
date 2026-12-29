/**
 * A person's name as a link that opens the conversation with that person,
 * from wherever the product names a person of the run. On Watch and on
 * Visualization, a name on an event card or the key of a person's card opens
 * it beside the run (useTalkBeside.ts); in Reports a name opens the Chat page.
 *
 * The link's address is the Chat page's on every tab, and names the colony
 * and the person (`colony`, `agent`), as choosing them there does, so a new
 * tab opens the same person. Where the run records no id for the person, or
 * the page gives no way to Chat, the name stands as plain words.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 11.
 */
import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { noteLinkOrigin, type LinkOrigin } from './chatEvents';
import styles from './TalkWithLink.module.scss';

/** How the page opens Chat on one person of the run on screen. */
export interface ChatLinks {
  /**
   * The address of Chat with the person chosen in the colony at `colony`
   * (from 0). Null where the run on screen has no address of its own (a run
   * loaded from a file or restored from this browser's history): the name is
   * then a key that opens Chat in the page.
   */
  hrefFor(agentId: string, colony: number): string | null;
  /** Opens the conversation in the page: beside the run on Watch and Visualization, else on the Chat page. `from` is what was pressed. */
  open(agentId: string, colony: number, from?: HTMLElement | null): void;
  /** Counts the presses that opened the conversation beside the run on screen; 0 while it does not stand there. */
  beside: number;
  /** The leader of the colony at a place, for the link's name; undefined where the run names none. */
  leaderOf(colony: number): string | undefined;
  /** The scenario's word for a colony. */
  settlement: string;
}

/** Provided by the dashboard's shell; absent where a component is drawn outside it. */
export const ChatLinksContext = createContext<ChatLinks | null>(null);

interface TalkWithLinkProps {
  /** The person's id, as the run's events carry it. */
  agentId: string | undefined;
  /** The person's name. */
  name: string;
  /** The place of the person's colony among the run's colonies, from 0. */
  colony: number;
  /** The tab the link stands on, for the count of where people are chosen from. */
  from: LinkOrigin;
  className?: string;
  style?: CSSProperties;
  /** What the link shows; the person's name where none is given. */
  children?: ReactNode;
}

/** The link's name for a screen reader: "Talk with Erik Lindqvist in Aria Chen's colony". */
export function talkWithName(name: string, leader?: string, settlement = 'colony'): string {
  return leader ? `Talk with ${name} in ${leader}'s ${settlement}` : `Talk with ${name}`;
}

/**
 * A person's name as a link that opens the conversation with them in
 * their colony, by id. It reads its addresses and what a press does from
 * {@link ChatLinksContext}; outside one, or for a person the run gives no
 * id, it is the name as plain words. A press with a modifier key follows
 * the link as the browser would, to a new tab or window.
 */
export function TalkWithLink({ agentId, name, colony, from, className, style, children }: TalkWithLinkProps) {
  const links = useContext(ChatLinksContext);
  if (!links || !agentId) {
    return <span className={className} style={style} translate="no">{children ?? name}</span>;
  }
  const href = links.hrefFor(agentId, colony);
  const label = talkWithName(name, links.leaderOf(colony), links.settlement);
  if (href === null) {
    return (
      <button
        type="button"
        className={[styles.talkWith, styles.talkWithKey, className].filter(Boolean).join(' ')}
        style={style}
        aria-label={label}
        translate="no"
        onClick={event => {
          noteLinkOrigin(from);
          links.open(agentId, colony, event.currentTarget);
        }}
      >
        <span className={styles.talkWithWords}>{children ?? name}</span>
      </button>
    );
  }
  return (
    <a
      className={[styles.talkWith, className].filter(Boolean).join(' ')}
      style={style}
      href={href}
      aria-label={label}
      translate="no"
      onClick={event => {
        // A press with a modifier opens the address as the browser would: a new tab, a new window.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        noteLinkOrigin(from);
        links.open(agentId, colony, event.currentTarget);
      }}
    >
      {/* The words stand above every link's press area, so a press on a name is that name's. */}
      <span className={styles.talkWithWords}>{children ?? name}</span>
    </a>
  );
}
