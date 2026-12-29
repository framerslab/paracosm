/**
 * The Chat tab's named events: opening the tab, choosing a person, sending
 * a message, an answer, and a turn an answer drew on opened on Watch.
 *
 * Each goes through `sendEvent`, which checks it against the fixed list in
 * `src/analytics/first-screen-events.ts`: fixed values alone, never a
 * name, an id or a typed word. It reaches the site's count while the
 * visitor's count purpose is on and the measurement tools with their
 * permission, and is never named to a recording.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 11 and
 * research/analytics.md.
 */
import { sendEvent } from '../../analytics/send';

/** Where a person was chosen from. */
export type ChooseFrom = 'list' | 'grid' | 'find' | 'start' | 'colony' | 'link' | 'watch' | 'reports' | 'viz';
/** The tab a link to Chat was pressed on. */
export type LinkOrigin = 'watch' | 'reports' | 'viz';
/** How an answer ended. */
export type AnswerResult = 'answered' | 'stopped' | 'failed' | 'limit_visitor' | 'limit_demo' | 'busy';
/** Where a turn's link to Watch was pressed: on the person's line of turns, under an answer, or among the records the model did not name. */
export type FollowWhere = 'spine' | 'under' | 'more';

// A link to Chat is pressed on another tab; Chat reads the address a moment
// later, as it becomes the open tab, or is told the person where the panel
// opens beside the run. The tab the link was on is held here between the two.
let linkOrigin: LinkOrigin | null = null;

/** Records the tab a link to Chat was pressed on, for the choice Chat makes from the link's address. */
export function noteLinkOrigin(from: LinkOrigin): void {
  linkOrigin = from;
}

/** The tab the link that opened Chat was pressed on, read once; null where Chat was opened another way. */
export function takeLinkOrigin(): LinkOrigin | null {
  const from = linkOrigin;
  linkOrigin = null;
  return from;
}

/** Whether a link pressed on another tab is waiting to be read. */
export function hasLinkOrigin(): boolean {
  return linkOrigin !== null;
}

// Chat's opening is counted once a page load, the first time it shows.
let opened = false;

/**
 * Chat shows: counted the first time in a page load, with how it came to
 * show (the address the page was loaded on, a link from another tab, a
 * change of tab, or `beside` the run on Watch or Visualization).
 */
export function sendChatOpen(from: 'tab' | 'address' | 'link' | 'beside'): void {
  if (opened) return;
  opened = true;
  sendEvent('chat_open', { from });
}

/** A person is chosen. */
export function sendPersonChoose(from: ChooseFrom): void {
  sendEvent('chat_person_choose', { from });
}

/** A message is sent: typed, or a pressed question; the conversation's first, or a later one. */
export function sendMessageSend(how: 'typed' | 'question', first: boolean): void {
  sendEvent('chat_message_send', { how, turn: first ? 'first' : 'later' });
}

/** An answer arrives, is stopped or fails. */
export function sendAnswer(result: AnswerResult): void {
  sendEvent('chat_answer', { result });
}

/** A turn's link to Watch is pressed. */
export function sendSourceFollow(where: FollowWhere): void {
  sendEvent('chat_source_follow', { where });
}
