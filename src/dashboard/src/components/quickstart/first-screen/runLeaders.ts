/**
 * The leaders of a run as the visitor has them: the scenario's own, each with
 * the visitor's changes, and, once they choose to write a run's leaders
 * themselves, up to eight of their own. Kept in this browser for each
 * scenario apart, by the leader's place in the run.
 *
 * @module paracosm/dashboard/quickstart/first-screen/runLeaders
 */
import type { ScenarioClientPayload } from '../../../hooks/useScenario.js';
import { profileOfPlace } from './leaderProfiles.js';
import { isRecord, scenarioStore } from './scenarioStore.js';
import { unnamedLeader } from './words.js';

/** A leader as a scenario writes one; `unit` is there only where the visitor named their colony. */
export type RunLeader = NonNullable<ScenarioClientPayload['presets'][number]['leaders']>[number];

/** What a visitor set for one scenario's leaders. */
export interface ChosenLeaders {
  /** They write the leaders of a run the scenario does not write enough for, up to {@link MOST_OWN_LEADERS}. */
  own?: boolean;
  /** Each leader of theirs, by its place in the run from 0. A place left alone is absent. */
  places?: Record<string, RunLeader>;
}

/** One leader of the run and whether it is the visitor's own version. */
export interface PlacedLeader {
  leader: RunLeader;
  changed: boolean;
}

/** The parts of a scenario its leaders come from. */
type LeadersOf = Pick<ScenarioClientPayload, 'presets'>;

/** localStorage key holding the leaders set for each scenario. */
export const RUN_LEADERS_KEY = 'paracosm:runLeaders';

/** The most leaders a visitor writes by hand; Paracosm writes a larger run's. */
export const MOST_OWN_LEADERS = 8;

const isText = (value: unknown): value is string => typeof value === 'string';
const isScore = (value: unknown): boolean => typeof value === 'number' && value >= 0 && value <= 1;

/** A stored leader a run can take: named, with scores from 0 to 1 where it has any. */
export function isLeader(value: unknown): value is RunLeader {
  return isRecord(value) && isText(value.name) && value.name.trim() !== '' && isText(value.archetype)
    && [value.unit, value.instructions, value.description].every(text => text === undefined || isText(text))
    && (value.hexaco === undefined || (isRecord(value.hexaco) && Object.values(value.hexaco).every(isScore)));
}

/** The leaders set for each scenario. */
export const { read: readRunLeaders, write: writeRunLeaders } = scenarioStore<ChosenLeaders>(RUN_LEADERS_KEY, ({ own, places }) => ({
  ...(own === true ? { own } : {}),
  ...(isRecord(places) ? { places: Object.fromEntries(Object.entries(places).filter(([at, leader]) => /^[0-7]$/.test(at) && isLeader(leader))) as Record<string, RunLeader> } : {}),
}));

/** The leaders a scenario writes: its first preset's, as the launch reads them. */
export function writtenLeaders(scenario: LeadersOf): RunLeader[] {
  return scenario.presets[0]?.leaders ?? scenario.presets[0]?.actors ?? [];
}

/**
 * The run's leaders by place: each the visitor's version, else the scenario's,
 * else one from a starting profile. Null where Paracosm writes them when the
 * run starts: the scenario writes too few and the visitor writes none. A
 * scenario's leader carries no unit, which the server gives by place.
 */
export function placedLeaders(scenario: LeadersOf, size: number, { own, places = {} }: ChosenLeaders = {}): PlacedLeader[] | null {
  const written = writtenLeaders(scenario);
  if (written.length < size && !(own && size <= MOST_OWN_LEADERS)) return null;
  const at = Array.from({ length: size }, (_, index) => index);
  const taken = new Set(at.flatMap(index => (Object.hasOwn(places, index) ? [places[index].name] : [])));
  const names = new Set(at.flatMap(index => (Object.hasOwn(places, index) ? [places[index].name] : written[index] ? [written[index].name] : [])));
  return at.map(index => {
    if (Object.hasOwn(places, index)) return { leader: places[index], changed: true };
    if (written[index]) {
      const { unit: _unit, ...leader } = written[index];
      // Once a leader before it was removed, the one here can stand in another place already.
      if (!taken.has(leader.name)) return { leader, changed: false };
      let copy = 2;
      while (names.has(`${leader.name} ${copy}`)) copy += 1;
      names.add(`${leader.name} ${copy}`);
      return { leader: { ...leader, name: `${leader.name} ${copy}` }, changed: false };
    }
    // A run tells its leaders apart by name, so a name already given is passed over.
    let number = index + 1;
    while (names.has(unnamedLeader(number))) number += 1;
    const name = unnamedLeader(number);
    names.add(name);
    const { title, hexaco } = profileOfPlace(index);
    return { leader: { name, archetype: title, hexaco: { ...hexaco } }, changed: false };
  });
}

/** The visitor's leaders with one place set, or put back with none. */
export function withPlace(chosen: ChosenLeaders, index: number, leader?: RunLeader): ChosenLeaders {
  const { [String(index)]: _was, ...others } = chosen.places ?? {};
  return { ...chosen, places: leader ? { ...others, [index]: leader } : others };
}

/** The visitor's leaders with an edit of one place; an edit that leaves the leader as it was unset is no change. */
export function withEdit(scenario: LeadersOf, size: number, chosen: ChosenLeaders, index: number, leader: RunLeader): ChosenLeaders {
  const unset = withPlace(chosen, index);
  const own = placedLeaders(scenario, size, unset)?.[index]?.leader;
  return JSON.stringify(own) === JSON.stringify(leader) ? unset : withPlace(chosen, index, leader);
}

/**
 * The visitor's leaders once the one at `index` of a run of `size` is taken
 * out: those after it move up a place and stay as they are. One still named by
 * its place takes its new place's name, unless two would then share one.
 */
export function withoutPlace(scenario: LeadersOf, size: number, chosen: ChosenLeaders, index: number): ChosenLeaders {
  const kept = (placedLeaders(scenario, size, chosen) ?? []).map((item, was) => ({ ...item, was })).filter(({ was }) => was !== index);
  const renumbered = kept.map(({ leader, was }) => (was > index && leader.name === unnamedLeader(was + 1) ? { ...leader, name: unnamedLeader(was) } : leader));
  const distinct = new Set(renumbered.map(({ name }) => name)).size === kept.length;
  // A leader before the gap that is not the visitor's own stays unset; every one after it is kept as it stood.
  const places = Object.fromEntries(kept.flatMap(({ leader, changed, was }, now) => (was > index || changed ? [[now, distinct ? renumbered[now] : leader]] : [])));
  return { ...chosen, places };
}

/** A leader with some of its parts the visitor's own: those are no longer marked as written by a model. */
export function editedLeader(leader: RunLeader, change: Partial<RunLeader>): RunLeader {
  const { aiAuthorship, ...rest } = leader;
  const fields = aiAuthorship?.fields.filter(field => !Object.hasOwn(change, field)) ?? [];
  const next = { ...rest, ...change, ...(aiAuthorship && fields.length > 0 ? { aiAuthorship: { ...aiAuthorship, fields } } : {}) } as RunLeader & { traitProfile?: unknown };
  // Scores of another trait model give way to the six the visitor set.
  if (change.hexaco) delete next.traitProfile;
  return next;
}
