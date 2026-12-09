/**
 * Chat's reading of a run: its colonies, each with its people and its
 * turns, built from the run's own events. The same reading serves a run on
 * screen (the events `useGameState` holds for each leader) and the example
 * run (the record the build ships as `chat-example-run.json`).
 *
 * Everything here is built by rule from the run's data. No model writes a
 * line of it, so it names only people and events the run holds.
 */

/** One event of a run, as Chat reads it. */
export interface ChatSourceEvent {
  type: string;
  data: Record<string, unknown>;
}

/** A person of a colony. Told apart by `id`, never by name. */
export interface ChatPerson {
  id: string;
  name: string;
  /** The department's id as the run holds it (`engineering`). */
  department: string;
  role: string;
  alive: boolean;
  /** The first turn a snapshot holds the person. */
  joinedTurn: number;
  /** False when the run's events do not say when the person joined. */
  joinedKnown: boolean;
  /** Born in the run: first listed after its first turn, and native-born. */
  born: boolean;
  /**
   * The first turn a snapshot holds the person as dead, where the events
   * say. A run takes a turn's deaths as the turn begins, before its event,
   * so the last turn the person lived is the one before.
   */
  diedTurn?: number;
  age?: number;
  /** The turns at which the run holds the person's own words. */
  wordTurns: number[];
}

/** One turn of a colony. */
export interface ChatTurn {
  turn: number;
  /** The turn's time as the run counts it: a year in most scenarios. */
  time: number;
  title: string;
  /** The leader's decision at the turn, or '' where the events hold none. */
  decision: string;
  /** The outcome class (`risky_failure`), or '' where the events hold none. */
  outcome: string;
  births: number;
  deaths: number;
  /** Whether the run says a model wrote the title, so the page marks it for machines. */
  titleAuthored: boolean;
  /** Whether the run says a model wrote the decision. */
  decisionAuthored: boolean;
}

/** One colony of a run: a leader, the people under them and the turns they played. */
export interface ChatColony {
  leader: string;
  archetype: string;
  people: ChatPerson[];
  /** How many of `people` are alive at the latest turn. */
  living: number;
  turns: ChatTurn[];
}

/** A department of a colony with its people, in the run's own order. */
export interface ChatDepartment {
  id: string;
  name: string;
  people: ChatPerson[];
}

/** A person to start with on the first screen, with one question from their turns. */
export interface ChatStarter {
  person: ChatPerson;
  question: ChatQuestion;
}

/** A question built from a person's turns. */
export interface ChatQuestion {
  /** The question as the key shows it. */
  text: string;
  /** The event it is about, shown under it; '' for none. */
  event: string;
  /** Whether the run says a model wrote that event's words. */
  eventAuthored: boolean;
  /** The question as it is sent, with the event named so the answer knows what is meant. */
  sent: string;
}

const PENDING_TITLE = 'Director generating...';
/** The number of a run's first turn. */
const FIRST_RUN_TURN = 1;

const numberOf = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);
/** Whether an event's data lists a field among those a model wrote (`aiWrittenFields`). */
const wrote = (data: Record<string, unknown>, field: string): boolean =>
  Array.isArray(data.aiWrittenFields) && data.aiWrittenFields.includes(field);
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

/**
 * Builds one colony from its leader's events.
 *
 * The people are everyone in the latest `systems_snapshot`, in its order;
 * a run that holds no snapshot lists the people who reacted. The turn a
 * person joined is the first snapshot that holds them, and the turn they
 * died the first that holds them as dead. Where the run's snapshots begin
 * after its first turn, what the earliest one held says nothing of when
 * its people joined or died, and neither is stated.
 *
 * @param leader The leader's name.
 * @param archetype The leader's archetype, or ''.
 * @param events The leader's events, in order.
 */
export function buildChatColony(leader: string, archetype: string, events: readonly ChatSourceEvent[]): ChatColony {
  const turnsByNumber = new Map<number, ChatTurn>();
  const turnOf = (turn: number, time: number): ChatTurn => {
    let held = turnsByNumber.get(turn);
    if (!held) {
      held = { turn, time, title: '', decision: '', outcome: '', births: 0, deaths: 0, titleAuthored: false, decisionAuthored: false };
      turnsByNumber.set(turn, held);
    }
    return held;
  };
  const snapshots: Array<{ turn: number; agents: Array<Record<string, unknown>> }> = [];
  const wordTurns = new Map<string, number[]>();
  const reacted = new Map<string, Record<string, unknown>>();

  for (const event of events) {
    const data = event.data ?? {};
    const turn = numberOf(data.turn);
    if (turn === undefined) continue;
    const time = numberOf(data.time) ?? 0;
    if (event.type === 'turn_start') {
      const title = textOf(data.title);
      if (!title || title === PENDING_TITLE) continue;
      const held = turnOf(turn, time);
      held.title = title;
      held.titleAuthored = wrote(data, 'title');
      held.time = time;
      held.births = numberOf(data.births) ?? held.births;
      held.deaths = numberOf(data.deaths) ?? held.deaths;
    } else if (event.type === 'decision_made') {
      const held = turnOf(turn, time);
      if (!held.decision) {
        held.decision = textOf(data.decision);
        held.decisionAuthored = wrote(data, 'decision');
      }
    } else if (event.type === 'outcome') {
      const held = turnOf(turn, time);
      if (!held.outcome) held.outcome = textOf(data.outcome);
      // A run on screen folds each decision into its outcome as `_decision`,
      // with the decision's own list of the fields a model wrote.
      if (!held.decision && textOf(data._decision)) {
        held.decision = textOf(data._decision);
        held.decisionAuthored = wrote(data, 'decision');
      }
    } else if (event.type === 'systems_snapshot' && Array.isArray(data.agents)) {
      // A roster entry that is no object names nobody.
      const agents = (data.agents as unknown[]).filter((agent): agent is Record<string, unknown> => typeof agent === 'object' && agent !== null);
      snapshots.push({ turn, agents });
    } else if (event.type === 'agent_reactions' && Array.isArray(data.reactions)) {
      for (const reaction of data.reactions as Array<Record<string, unknown> | null>) {
        if (typeof reaction !== 'object' || reaction === null) continue;
        const id = textOf(reaction.agentId) || textOf(reaction.name);
        if (!id) continue;
        if (!reacted.has(id)) reacted.set(id, reaction);
        const turns = wordTurns.get(id) ?? [];
        if (!turns.includes(turn)) turns.push(turn);
        wordTurns.set(id, turns);
      }
    }
  }

  const turns = [...turnsByNumber.values()].filter(turn => turn.title).sort((a, b) => a.turn - b.turn);
  snapshots.sort((a, b) => a.turn - b.turn);
  const firstRunTurn = turns[0]?.turn;
  const earliestSnapshot = snapshots[0]?.turn;
  const firstTurn = Math.min(firstRunTurn ?? earliestSnapshot ?? 1, earliestSnapshot ?? firstRunTurn ?? 1);
  /**
   * Whether a fact first seen at `turn` is that turn's own, and not only
   * the oldest the events hold. What the earliest snapshot holds is its
   * turn's own where that snapshot is of the run's first turn, turn 1.
   * Events that begin later (a feed that dropped its oldest frames, a fork
   * that starts at its parent's turn) say who was there and who was dead by
   * then, never when.
   */
  const known = (turn: number) => earliestSnapshot !== undefined && (turn > earliestSnapshot || earliestSnapshot <= FIRST_RUN_TURN);

  const joined = new Map<string, number>();
  const died = new Map<string, number>();
  for (const snapshot of snapshots) {
    for (const agent of snapshot.agents) {
      const id = textOf(agent.agentId);
      if (!id) continue;
      if (!joined.has(id)) joined.set(id, snapshot.turn);
      if (agent.alive === false && !died.has(id)) died.set(id, snapshot.turn);
    }
  }

  const latest = snapshots[snapshots.length - 1];
  const listed: Array<Record<string, unknown>> = latest
    ? latest.agents.filter(agent => textOf(agent.agentId))
    : [...reacted].map(([id, reaction]) => ({ ...reaction, agentId: id }));

  const people = listed.map((agent): ChatPerson => {
    const id = textOf(agent.agentId);
    const joinedAt = joined.get(id);
    const joinedKnown = joinedAt !== undefined && known(joinedAt);
    const joinedTurn = joinedAt !== undefined && joinedKnown ? joinedAt : firstTurn;
    const diedAt = died.get(id);
    const age = numberOf(agent.age);
    return {
      id,
      name: textOf(agent.name) || id,
      department: textOf(agent.department),
      role: textOf(agent.role),
      alive: agent.alive !== false,
      joinedTurn,
      joinedKnown,
      born: joinedKnown && joinedTurn > firstTurn && agent.marsborn === true,
      ...(diedAt !== undefined && known(diedAt) ? { diedTurn: diedAt } : {}),
      ...(age !== undefined ? { age } : {}),
      wordTurns: [...(wordTurns.get(id) ?? [])].sort((a, b) => a - b),
    };
  });

  return { leader, archetype, people, living: people.filter(person => person.alive).length, turns };
}

/** A department's id as a name: `engineering` reads Engineering. */
export function departmentName(id: string): string {
  const words = id.trim().replace(/[_-]+/g, ' ');
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : 'No department';
}

/**
 * A colony's people in their departments: departments by name, and inside
 * each the people in the run's own order.
 *
 * @param people The people to group, already narrowed by Find where it is in use.
 */
export function departmentsOf(people: readonly ChatPerson[]): ChatDepartment[] {
  const byId = new Map<string, ChatPerson[]>();
  for (const person of people) {
    const held = byId.get(person.department);
    if (held) held.push(person);
    else byId.set(person.department, [person]);
  }
  return [...byId]
    .map(([id, members]) => ({ id, name: departmentName(id), people: members }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The people Find matches: every word typed is found in the person's name,
 * role or department, in any case.
 *
 * @param people The colony's people.
 * @param query What Find holds.
 */
export function findPeople(people: readonly ChatPerson[], query: string): ChatPerson[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...people];
  return people.filter(person => {
    const hay = `${person.name} ${person.role} ${departmentName(person.department)}`.toLowerCase();
    return words.every(word => hay.includes(word));
  });
}

/**
 * The turns of a colony a person lived: from the turn they joined to the
 * latest, or, for someone who died, to the turn before the one they died
 * at, since a turn's deaths come before its event.
 */
export function livedTurns(colony: ChatColony, person: ChatPerson): ChatTurn[] {
  return colony.turns.filter(turn => turn.turn >= person.joinedTurn && (person.diedTurn === undefined || turn.turn < person.diedTurn));
}

/** A title without what follows its first colon: the short name of an event. */
export function shortTitle(title: string): string {
  const cut = title.indexOf(':');
  return (cut > 0 ? title.slice(0, cut) : title).trim();
}

/** The name a person is asked by: their first name, without a title before it (Dr. Yuki Tanaka reads Yuki). */
export function firstName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(part => !/^(dr|prof|mr|mrs|ms|mx)\.?$/i.test(part));
  return parts[0] ?? name.trim();
}

/** Whether a turn's time reads as a year (2035), and not as a count of quarters or days. */
function readsAsYear(time: number): boolean {
  return Number.isInteger(time) && time >= 1000 && time <= 9999;
}

/**
 * The turn of a person's life that went worst: the first one that failed,
 * else the one with the most deaths, else the latest one they lived.
 */
function worstTurn(lived: readonly ChatTurn[]): ChatTurn | undefined {
  const failed = lived.find(turn => turn.outcome.includes('failure'));
  if (failed) return failed;
  const deadliest = [...lived].sort((a, b) => b.deaths - a.deaths)[0];
  if (deadliest && deadliest.deaths > 0) return deadliest;
  return lived[lived.length - 1];
}

/**
 * Up to three questions from a person's own turns: the turn of their colony
 * that went worst while they lived, the leader's decision at that turn, and
 * the run's last year. A person who lived one turn gets the one question
 * that turn allows; a person with no turn on record is asked what they
 * remember.
 *
 * @param colony The colony the person lives in.
 * @param person The person.
 */
export function questionsFor(colony: ChatColony, person: ChatPerson): ChatQuestion[] {
  const lived = livedTurns(colony, person);
  if (lived.length === 0) {
    const text = 'What do you remember of this run?';
    return [{ text, event: '', eventAuthored: false, sent: text }];
  }
  const last = lived[lived.length - 1];
  if (lived.length === 1) {
    const text = `What was turn ${last.turn} like for you?`;
    const event = shortTitle(last.title);
    return [{ text, event, eventAuthored: last.titleAuthored, sent: `What was turn ${last.turn}, “${event}”, like for you?` }];
  }
  const worst = worstTurn(lived) ?? last;
  const worstEvent = shortTitle(worst.title);
  const questions: ChatQuestion[] = [{
    text: `What happened to you at turn ${worst.turn}?`,
    event: worstEvent,
    eventAuthored: worst.titleAuthored,
    sent: `What happened to you at turn ${worst.turn}, “${worstEvent}”?`,
  }];
  if (worst.decision) {
    const text = `Was ${colony.leader} right at turn ${worst.turn}?`;
    questions.push({ text, event: worst.decision, eventAuthored: worst.decisionAuthored, sent: `${text} The decision then: “${worst.decision}”` });
  }
  const lookingBack = readsAsYear(last.time)
    ? `Looking back from ${last.time}, what would you change?`
    : `Looking back from turn ${last.turn}, what would you change?`;
  // Sent with its event named, as the others are, so the answer knows which turn is meant.
  const lastEvent = shortTitle(last.title);
  questions.push({
    text: lookingBack,
    event: lastEvent,
    eventAuthored: last.titleAuthored,
    sent: !lastEvent
      ? lookingBack
      : readsAsYear(last.time)
        ? `Looking back from ${last.time}, after turn ${last.turn}, “${lastEvent}”, what would you change?`
        : `Looking back from turn ${last.turn}, “${lastEvent}”, what would you change?`,
  });
  return questions;
}

/**
 * Three people of a colony to start with, each with one question from
 * their turns: two living people who were there from the first turn, from
 * two departments, and one living person born during the run, each the one
 * of their kind with the most words of their own in the run (the earliest
 * listed among equals). Where a kind has nobody, the next living person
 * fills the row. The three questions differ where the person's turns allow.
 *
 * @param colony The colony on screen.
 */
export function startersOf(colony: ChatColony): ChatStarter[] {
  const living = colony.people.filter(person => person.alive);
  const byWords = (a: ChatPerson, b: ChatPerson) => b.wordTurns.length - a.wordTurns.length;
  const founders = living.filter(person => !person.born && person.joinedTurn === (colony.turns[0]?.turn ?? person.joinedTurn)).sort(byWords);
  const born = living.filter(person => person.born).sort(byWords);
  const picked: ChatPerson[] = [];
  const take = (person: ChatPerson | undefined) => {
    if (person && !picked.includes(person)) picked.push(person);
  };
  take(founders[0]);
  take(founders.find(person => person.department !== founders[0]?.department));
  take(born[0]);
  for (const person of [...founders, ...born, ...living]) {
    if (picked.length >= 3) break;
    take(person);
  }
  return picked.slice(0, 3).map((person, index) => {
    const questions = questionsFor(colony, person);
    return { person, question: questions[Math.min(index, questions.length - 1)] };
  });
}

/** When a turn was, in words that follow a title: "in 2035", or "at turn 3" where the time is no year. */
function when(turn: ChatTurn): string {
  return readsAsYear(turn.time) ? `in ${turn.time}` : `at turn ${turn.turn}`;
}

/**
 * One line on what a person lived through, from the colony's turns: when
 * they joined or were born and the turns they lived, or, for someone who
 * died, the turn they died at and the turns before it they answer from.
 *
 * @param colony The colony the person lives in.
 * @param person The person.
 */
export function livedLine(colony: ChatColony, person: ChatPerson): string {
  const lived = livedTurns(colony, person);
  if (lived.length === 0) return person.diedTurn !== undefined ? `${person.name} died at turn ${person.diedTurn}.` : '';
  const first = lived[0];
  const last = lived[lived.length - 1];
  if (person.diedTurn !== undefined) {
    return first.turn === last.turn
      ? `${person.name} died at turn ${person.diedTurn} and answers from turn ${first.turn}.`
      : `${person.name} died at turn ${person.diedTurn} and answers from turns ${first.turn} to ${last.turn}.`;
  }
  const start = person.joinedKnown ? `${person.born ? 'Born' : 'Joined'} at turn ${person.joinedTurn}. ` : '';
  if (lived.length === 1) return `${start}Lived through 1 turn, ${first.title} ${when(first)}.`;
  const count = lived.length === colony.turns.length ? `all ${lived.length} turns` : `${lived.length} turns`;
  return `${start}Lived through ${count}, from ${shortTitle(first.title)} ${when(first)} to ${shortTitle(last.title)} ${when(last)}.`;
}

/** A turn's tag: T2 · 2043. */
export function turnTag(turn: ChatTurn): string {
  return `T${turn.turn} · ${turn.time}`;
}

/** The run's line under the heading: its turns and the years they span. */
export function runSpan(colony: ChatColony | undefined): string {
  const turns = colony?.turns ?? [];
  if (turns.length === 0) return '';
  const first = turns[0];
  const last = turns[turns.length - 1];
  const count = `${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}`;
  if (!readsAsYear(first.time)) return `${count}.`;
  return first.time === last.time ? `${count}, ${first.time}.` : `${count}, ${first.time} to ${last.time}.`;
}
