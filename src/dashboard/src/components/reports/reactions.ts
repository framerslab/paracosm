/**
 * What the people of a colony said, turn by turn, as the run recorded it.
 *
 * @module paracosm/dashboard/reports/reactions
 */
import type { ProcessedEvent } from '../../hooks/useGameState';
import type { Reaction } from '../result/TurnStage';

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A department as a role's sentence names it: "in Life Support". */
const inDepartment = (value: unknown): string => {
  const name = text(value);
  return name ? ` in ${name.split(/[-_\s]+/).map(part => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')}` : '';
};

export function readReactions(events: readonly ProcessedEvent[]): Map<number, Reaction[]> {
  const byTurn = new Map<number, Reaction[]>();
  for (const event of events) {
    if (event.type !== 'agent_reactions' || typeof event.turn !== 'number' || !Array.isArray(event.data?.reactions)) continue;
    const said = byTurn.get(event.turn) ?? [];
    for (const one of event.data.reactions as Array<Record<string, unknown> | null>) {
      const quote = text(one?.quote);
      if (!one || !quote) continue;
      said.push({
        agentId: text(one.agentId) || undefined, name: text(one.name) || 'Someone', quote, mood: text(one.mood).toLowerCase(),
        role: text(one.role) && `${text(one.role)}${inDepartment(one.department)}`,
      });
    }
    byTurn.set(event.turn, said);
  }
  return byTurn;
}
