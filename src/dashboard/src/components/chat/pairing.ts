/**
 * Two answers to one question, side by side: where the other conversation
 * holds the asking an answer stands beside.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 8.
 */

/** A message as the pairing reads it: a question carries its asking's own id. */
export interface PairedMessage {
  role: string;
  text: string;
  /** The id of the asking a question is: each time it is put is a new one. */
  id?: string;
}

/** What a pairing recorded of the asking it stands beside. */
export interface PairedAsking {
  /** The asking's own id. Absent from pairings kept before askings had ids. */
  asking?: string;
  /** The question's place in the other conversation when it was put. */
  at?: number;
}

/**
 * The place of the asking a pairing stands beside in the other conversation,
 * or -1 where that conversation no longer holds it: a refusal took the
 * question back, or a Clear took the conversation away. The same words asked
 * there again are another asking, with another id, and never stand in for
 * it. A pairing kept before askings had ids reads the question at the place
 * it recorded, or with none, the latest asking of the same words.
 *
 * @param list The other conversation's messages.
 * @param pairing What the pairing recorded.
 * @param question The question both answers answer.
 */
export function pairedAskingAt(list: readonly PairedMessage[], pairing: PairedAsking, question: string): number {
  if (pairing.asking !== undefined) return list.findIndex(message => message.role === 'user' && message.id === pairing.asking);
  if (pairing.at !== undefined) return list[pairing.at]?.role === 'user' && list[pairing.at].text === question ? pairing.at : -1;
  for (let index = list.length - 1; index >= 0; index--) {
    if (list[index].role === 'user' && list[index].text === question) return index;
  }
  return -1;
}
