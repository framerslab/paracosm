/**
 * When a session ends. The runner applies these rules and the twin's model
 * does not, so they are the same for every agent: strikes, the patience that
 * is used up, a goal that is done.
 *
 * @module paracosm/runtime/conversation-twin/session-rules
 */

import type { ConversationPlan } from '../../engine/conversation-twin/index.js';
import type { LeaveReason, TwinTurnState } from './types.js';

/** The frustration from which a reply counts as a strike. */
export const STRIKE_FROM = 2;

/** The limits of a plan the rules read. */
export type SessionLimits = Pick<ConversationPlan, 'maxSlots' | 'minSlotBeforeLeave' | 'goalCloseFrom'>;

/** Whether the reply a state is about counts as a strike. */
export function isStrike(state: TwinTurnState | null): boolean {
  return state !== null && state.frustration >= STRIKE_FROM;
}

/**
 * Whether the message at `slot` is the one the twin leaves with: its strikes
 * have reached its patience, and leaving is allowed. That message replaces
 * whatever the slot held.
 *
 * @param strikes Strikes counted in this session so far.
 * @param patience The twin's strike count.
 */
export function mustLeave(limits: SessionLimits, slot: number, strikes: number, patience: number): boolean {
  return slot >= limits.minSlotBeforeLeave && strikes >= patience;
}

/** Whether the twin may close at `slot` because it has what it came for. The limit on leaving out of patience has no say in it. */
export function mayClose(limits: SessionLimits, slot: number): boolean {
  return slot >= limits.goalCloseFrom;
}

/**
 * Why a twin that wants to leave may do so; null when it may not, and its
 * message is then sent as any other.
 *
 * @param strikes Strikes with the reply it just read counted in.
 */
export function leaveGranted(
  limits: SessionLimits, slot: number, state: TwinTurnState | null, strikes: number, patience: number,
): LeaveReason | null {
  if (mustLeave(limits, slot, strikes, patience)) return 'patience';
  return state !== null && !isStrike(state) && mayClose(limits, slot) ? 'goal' : null;
}
