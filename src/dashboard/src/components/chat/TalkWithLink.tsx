/**
 * A person's name as a link that opens Chat with that person chosen, from
 * wherever the product names a person of the run: Watch's event cards,
 * Reports and Visualization's person card.
 *
 * The link's address names the colony and the person (`colony`, `agent`),
 * as choosing them in Chat does, so it opens the same person in a new tab
 * too. Where the run records no id for the person, or the page gives no
 * way to Chat, the name stands as plain words.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 11.
 */
import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import styles from './TalkWithLink.module.scss';

/** How the page opens Chat on one person of the run on screen. */
export interface ChatLinks {
  /** The address of Chat with the person chosen in the colony at `colony` (from 0). */
  hrefFor(agentId: string, colony: number): string;
  /** Opens Chat there, in the page. */
  open(agentId: string, colony: number): void;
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
  className?: string;
  style?: CSSProperties;
  /** What the link shows; the person's name where none is given. */
  children?: ReactNode;
}

/** The link's name for a screen reader: "Talk with Erik Lindqvist in Aria Chen's colony". */
export function talkWithName(name: string, leader?: string, settlement = 'colony'): string {
  return leader ? `Talk with ${name} in ${leader}'s ${settlement}` : `Talk with ${name}`;
}

export function TalkWithLink({ agentId, name, colony, className, style, children }: TalkWithLinkProps) {
  const links = useContext(ChatLinksContext);
  if (!links || !agentId) {
    return <span className={className} style={style} translate="no">{children ?? name}</span>;
  }
  return (
    <a
      className={[styles.talkWith, className].filter(Boolean).join(' ')}
      style={style}
      href={links.hrefFor(agentId, colony)}
      aria-label={talkWithName(name, links.leaderOf(colony), links.settlement)}
      translate="no"
      onClick={event => {
        // A press with a modifier opens the address as the browser would: a new tab, a new window.
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        links.open(agentId, colony);
      }}
    >
      {children ?? name}
    </a>
  );
}
