/**
 * The events of a run's two shown colonies, as Visualization's timeline marks
 * them under their turns (VizTimeline.tsx): each birth, death, forged tool and
 * crisis, with the side it happened on and the words a mark's key reads.
 *
 * Pure: the same events give the same list.
 *
 * @module paracosm/dashboard/viz/grid/EventChronicle
 */

interface ChronicleEvent {
  turn: number;
  kind: 'birth' | 'death' | 'forge' | 'crisis';
  side: 'a' | 'b';
  label: string;
  toolName?: string;
  /** The id of a forge mark's own forge_attempt frame, which names its attempt of the tool. */
  eventId?: string;
}

type ChronicleFilter = 'all' | 'birth' | 'death' | 'forge' | 'crisis';

export type { ChronicleFilter, ChronicleEvent };

/** A frame of a leader's event stream, as far as the chronicle reads it. */
export interface ChronicleFrame {
  id?: string;
  type: string;
  turn?: number;
  data?: Record<string, unknown>;
}

/** The events menu's choices, in its order, with each kind's word. */
export const CHRONICLE_FILTERS: ReadonlyArray<{ key: ChronicleFilter; label: string }> = [
  { key: 'all', label: 'All events' },
  { key: 'birth', label: 'Births' },
  { key: 'death', label: 'Deaths' },
  { key: 'forge', label: 'Forges' },
  { key: 'crisis', label: 'Crises' },
];

/** Each kind told apart by its shape, drawn in the ink: a plus, a cross, a square and a triangle. */
export const KIND_GLYPHS: Record<ChronicleEvent['kind'], string> = {
  birth: '+',
  death: '×',
  forge: '□',
  crisis: '△',
};

/** The crisis kinds the director names, which a crisis mark stands for. */
const CRISIS_KINDS = new Set(['political', 'social', 'infrastructure', 'medical', 'resource', 'environmental']);

/** The shown colonies' events in turn order, side a's before side b's within a turn as they came. */
export function chronicleOf(eventsA: readonly ChronicleFrame[], eventsB: readonly ChronicleFrame[]): ChronicleEvent[] {
  const out: ChronicleEvent[] = [];
  const collect = (events: readonly ChronicleFrame[], side: 'a' | 'b') => {
    for (const e of events) {
      const turn = Number(e.turn ?? e.data?.turn ?? 0);
      if (turn <= 0) continue;
      if (e.type === 'birth') {
        out.push({ turn, kind: 'birth', side, label: `T${turn}: birth (${side.toUpperCase()})` });
      } else if (e.type === 'death') {
        const name = typeof e.data?.name === 'string' ? e.data.name : '';
        out.push({ turn, kind: 'death', side, label: `T${turn}: ${name ? `${name} died` : 'death'} (${side.toUpperCase()})` });
      } else if (e.type === 'forge_attempt') {
        const name = typeof e.data?.name === 'string' ? e.data.name : 'tool';
        const approved = e.data?.approved === true;
        out.push({
          turn, kind: 'forge', side,
          label: `T${turn}: ${approved ? 'forged' : 'rejected'} ${name} (${side.toUpperCase()})`,
          toolName: name,
          eventId: e.id,
        });
      } else if (e.type === 'event_start' || e.type === 'director_crisis') {
        const category = typeof e.data?.category === 'string' ? e.data.category : '';
        if (CRISIS_KINDS.has(category)) out.push({ turn, kind: 'crisis', side, label: `T${turn}: ${category} crisis (${side.toUpperCase()})` });
      }
    }
  };
  collect(eventsA, 'a');
  collect(eventsB, 'b');
  // A stable sort: within a turn the events keep the order they came in.
  return out.sort((a, b) => a.turn - b.turn);
}
