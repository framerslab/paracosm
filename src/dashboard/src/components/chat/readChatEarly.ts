import { readEarly } from '../../earlyAnswers';
import { CHAT_COUNT_ADDRESS, EXAMPLE_RUN_ADDRESS, exampleRunHeld } from './useChatSources';

/**
 * Asks for what Chat reads first, as a pointer, the keyboard or a finger
 * comes to its key: the example run's record, unless the page holds it or
 * the visitor has a run of their own to talk with (`ownRun`), and the
 * hour's free messages.
 */
export function readChatEarly({ ownRun = false }: { ownRun?: boolean } = {}): void {
  if (!ownRun && !exampleRunHeld()) readEarly(EXAMPLE_RUN_ADDRESS);
  readEarly(CHAT_COUNT_ADDRESS);
}
