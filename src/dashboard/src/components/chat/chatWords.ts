/**
 * The words of the Chat tab, as the design round's feature list states
 * them (docs/design/chat-redesign-2026-12-06/FEATURES.md). The screen says
 * "people" and "person" for the run's population in every scenario.
 */
import { departmentName, firstName, type ChatColony, type ChatPerson } from './chatRun';

/** The heading of the people column, and the name of the key that opens the panel beside a run. */
export const HEADING = 'Talk with the people of this run';
/** The word on that key, on Watch's play bar and in Visualization's row. */
export const TALK = 'Talk';
/** The key beside a run that goes on to the Chat page, on the same person and conversation. */
export const OPEN_IN_CHAT = 'Open in Chat';
/** The name of the x that closes the panel beside a run. */
export const CLOSE_CONVERSATION = 'Close the conversation';
/**
 * The example run's sentence, shown under the run's line while Chat lists
 * the example run's people. It is one sentence in three parts:
 * {@link EXAMPLE_LINE}, then the {@link START_A_RUN} link, then
 * {@link EXAMPLE_LINE_END}.
 */
export const EXAMPLE_LINE = 'This is the example run, the one the home page plays.';
/** The words after the Start a run link in the example run's sentence; see {@link EXAMPLE_LINE}. */
export const EXAMPLE_LINE_END = 'of your own and its people answer here.';
/** The heading over the three people to start with. */
export const WHO_TO_ASK = 'Who do you want to ask?';
/** The one notice a conversation opens with, also above the people to start with. */
export const NOTICE = "You are talking with simulated people. An AI model writes each answer from this person's record in the run.";
/** The two words the conversation's head keeps in view. */
export const SIMULATED_PERSON = 'Simulated person';
/** The heading of the run's turns on the first screen, and the key that unfolds them on a phone. */
export const RUN_TURNS = 'What happened in this run';
/** Find's placeholder and its name for a screen reader. */
export const FIND_PLACEHOLDER = 'Find a person…';
/** The key under Find's no-match line that empties Find. */
export const CLEAR_SEARCH = 'Clear the search';
/** The conversation's one filled key, beside the message field. */
export const SEND = 'Send';
/** The key after a sentence that says what failed: it asks once more. */
export const TRY_AGAIN = 'Try again';
/** The people column's name, and the key at the top left of a conversation on a phone that leads back to it. */
export const PEOPLE = 'People';
/** The link to the Run tab, in the example run's sentence and after a failure that a new run mends. */
export const START_A_RUN = 'Start a run';
/** The key shown while a live run's first turn is running: it lists the example run's people until that turn ends. */
export const EXAMPLE_MEANWHILE = "Talk with the example run's people meanwhile";
/** What the people column says while a live run's first turn is running. */
export const BEFORE_TURN_ONE = "Turn 1 is running. This run's people answer here when it ends.";
/** What the people column says, over outlined rows, while a saved run's events are read. */
export const READING_PEOPLE = "Reading this run's people…";
/** What the people column says when the example run's record did not load, beside Try again and Start a run. */
export const EXAMPLE_FAILED = 'The example run could not be loaded.';
/** The same while that record is taking longer than usual. */
export const EXAMPLE_STALLED = 'The example run is taking longer than usual.';
/** The line under the message field while the visitor's own provider key is in use. */
export const OWN_KEY_LINE = 'On your own key. No hourly limit.';
/** What the conversation says when the server holds no run to answer from: a run it let go, or one loaded into this browser alone. */
export const RUN_LET_GO = "The server has let this run go, so its people cannot answer. Start a new run, or talk with the example run's people.";
/** What the conversation says when the saved run on screen is no longer on the server. */
export const SAVED_RUN_GONE = 'This saved run is gone from the server, so its people cannot answer here.';

/** The run's line: its scenario, whether it is the example, and its span. */
export function runLine(scenario: string, example: boolean, span: string): string {
  const name = example ? `${scenario}, the example run.` : `${scenario}.`;
  return span ? `${name} ${span.charAt(0).toUpperCase()}${span.slice(1)}` : name;
}

/** A count of people: "53 people", "1 person". */
export function peopleCount(count: number): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? 'person' : 'people'}`;
}

/** A leader's colony in the scenario's word for it: "Aria Chen's colony". */
export function colonyName(leader: string, settlement: string): string {
  return `${leader}'s ${settlement}`;
}

/** The line under the map: what it shows at the latest turn. */
export function mapLine(colony: ChatColony, ringsForAll: boolean): string {
  const latest = colony.turns[colony.turns.length - 1];
  const alive = `${colony.living.toLocaleString('en-US')} alive.`;
  const head = latest ? `Turn ${latest.turn}: ${alive}` : alive.charAt(0).toUpperCase() + alive.slice(1);
  return ringsForAll
    ? `${head} A tile is a department, a ring a person.`
    : `${head} Rings show who you chose or found.`;
}

/** How many people Find matches. */
export function matchCount(count: number): string {
  return count === 1 ? '1 person matches' : `${count.toLocaleString('en-US')} people match`;
}

/** What Find says when nobody matches. */
export function noMatch(query: string): string {
  return `Nobody matches "${query}". Try a name, a role or a department.`;
}

/** When a person joined, as a row says it: "Joined turn 1", "Born turn 2", or '' where the run does not say. */
export function joinedWords(person: ChatPerson): string {
  if (!person.joinedKnown) return '';
  return `${person.born ? 'Born' : 'Joined'} turn ${person.joinedTurn}`;
}

/** A row's second line: the role and the turn joined. */
export function rowLine(person: ChatPerson): string {
  return [person.role, joinedWords(person)].filter(Boolean).join(' · ');
}

/** A dead person's third line. */
export function diedWords(person: ChatPerson): string {
  return person.diedTurn !== undefined ? `Died turn ${person.diedTurn}` : 'Died';
}

/** A row's full name for a screen reader: name, role, department, the turn joined and the turn died. */
export function rowName(person: ChatPerson): string {
  return [
    person.name,
    person.role,
    departmentName(person.department),
    joinedWords(person).toLowerCase(),
    person.alive ? '' : diedWords(person).toLowerCase(),
  ].filter(Boolean).join(', ');
}

// ---- The large run: the colony picker, and the list of a colony of 200 people or more.

/** What a colony's row and tab say while the colony lists nobody. */
export const NOBODY_YET = 'Nobody until turn 1 ends';
/** The row of Ask the same…'s menu that opens the picker, from 3 colonies. */
export const UNDER_ANOTHER = 'Under another leader';
/** The name of the switch between the living and the dead of a colony of 200 people or more. */
export const LIVING_OR_DIED = 'Living or died';

/** "a" or "an" before a scenario's own noun. */
function article(noun: string): string {
  return /^[aeiou]/i.test(noun) ? 'an' : 'a';
}

/** The picker's search field: "Find a colony…". */
export function findColony(settlement: string): string {
  return `Find ${article(settlement)} ${settlement}…`;
}

/** What the picker says when its search matches no colony: "No colony matches". */
export function noColony(settlement: string): string {
  return `No ${settlement} matches`;
}

/** The picker's key in the people column: "Aria Chen's colony, 1 of 24". */
export function colonyOf(leader: string, settlement: string, place: number, total: number): string {
  return `${colonyName(leader, settlement)}, ${place} of ${total}`;
}

/** The picker's key in a conversation's head on a phone: "Under Aria Chen, 1 of 24". */
export function underOf(leader: string, place: number, total: number): string {
  return `Under ${leader}, ${place} of ${total}`;
}

/** A row of the picker for a screen reader: "Dietrich Voss, 2 of 24, The Engineer, 55 people". */
export function colonyRowName(leader: string, place: number, total: number, archetype: string, people: number): string {
  return [leader, `${place} of ${total}`, archetype, people === 0 ? NOBODY_YET.toLowerCase() : peopleCount(people)]
    .filter(Boolean)
    .join(', ');
}

/** One key of the switch over a large colony's list: "Living 1,640". */
export function livingCount(count: number): string {
  return `Living ${count.toLocaleString('en-US')}`;
}

/** The other key of that switch: "Died 360". */
export function diedCount(count: number): string {
  return `Died ${count.toLocaleString('en-US')}`;
}

/** A folded department's key for a screen reader: "Engineering, 412 people". */
export function departmentCount(name: string, count: number): string {
  return `${name}, ${peopleCount(count)}`;
}

/** A starting row's second line: "Engineer since turn 1", "Born at turn 2". */
export function starterLine(person: ChatPerson): string {
  if (!person.joinedKnown) return person.role;
  if (person.born) return `Born at turn ${person.joinedTurn}`;
  return person.role ? `${person.role} since turn ${person.joinedTurn}` : `Since turn ${person.joinedTurn}`;
}

/** A starting row's name for a screen reader. */
export function starterName(person: ChatPerson, question: string): string {
  const line = starterLine(person);
  return `Ask ${person.name}${line ? `, ${line.charAt(0).toLowerCase()}${line.slice(1)}` : ''}: ${question}`;
}

/** The conversation's head line: role and department, the colony, and what the person is. */
export function headLine(person: ChatPerson, leader: string, settlement: string): string {
  const who = [person.role, departmentName(person.department)].filter(Boolean).join(', ');
  return [who, colonyName(leader, settlement), SIMULATED_PERSON].filter(Boolean).join(' · ');
}

/** The message field's placeholder: "Ask Erik…". */
export function askPlaceholder(person: ChatPerson): string {
  return `Ask ${firstName(person.name)}…`;
}

/** The most bytes of UTF-8 the route takes in one message (MAX_MESSAGE_BYTES in src/server/server-app.ts). */
export const MESSAGE_BYTES = 4_096;

/**
 * A message cut to the bytes the route takes, never through a character:
 * a character of two to four bytes is kept whole or left out.
 *
 * @param text What was typed or pasted.
 * @param limit The most bytes of UTF-8 it may take.
 */
export function withinBytes(text: string, limit = MESSAGE_BYTES): string {
  const encoder = new TextEncoder();
  if (encoder.encode(text).length <= limit) return text;
  let kept = '';
  let bytes = 0;
  for (const character of text) {
    const size = encoder.encode(character).length;
    if (bytes + size > limit) break;
    kept += character;
    bytes += size;
  }
  return kept;
}

/** What the people column says, beside Try again, when a saved run's people could not be read. */
export const PEOPLE_FAILED = "This run's people could not be loaded.";
/** The same while a saved run is taking longer than usual to read. */
export const PEOPLE_STALLED = "This run's people are taking longer than usual.";

/** The message field's name: "Message to Erik". */
export function fieldName(person: ChatPerson): string {
  return `Message to ${firstName(person.name)}`;
}

/** What stands in an answer's place before its words arrive. */
export function answering(person: ChatPerson): string {
  return `${firstName(person.name)} is answering…`;
}

/** What a failed answer says, with the question back in the field. */
export function couldNotAnswer(person: ChatPerson): string {
  return `${firstName(person.name)} could not answer. Your question is kept.`;
}

/** The log's name for a screen reader. */
export function logName(person: ChatPerson, leader: string, settlement: string): string {
  return `Conversation with ${person.name} in ${colonyName(leader, settlement)}`;
}

/** The hour's free messages, said before they matter; the figure is the server's. */
export function freeMessages(limit: number): string {
  return `${limit.toLocaleString('en-US')} free messages an hour. No key needed.`;
}

/** The count once it runs low. */
export function freeMessagesLeft(remaining: number): string {
  return remaining === 1 ? '1 free message left this hour.' : `${remaining} free messages left this hour.`;
}

/** What the other colony's tab says of a person who lives in one colony alone. */
export function bornAlone(person: ChatPerson, leader: string, settlement: string): string {
  return `${person.name} ${person.born ? 'was born' : 'lives'} in ${colonyName(leader, settlement)} alone.`;
}

/** A time in the visitor's own zone with the zone's short name: "4:05 PM PST". */
export function timeInZone(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(at));
}

/** What the conversation says when the hour's free messages of the visitor's address are spent. */
export function limitReached(limit: number, resetAt: number): string {
  return `You have used this hour's ${limit.toLocaleString('en-US')} free messages, which everyone on your network shares. You can send again at ${timeInZone(resetAt)}, or add your own key in Settings and go on now.`;
}

/** What it says when the hour's messages across the whole demo are spent. */
export function demoBusy(resetAt: number): string {
  return `Chat is busy across the demo this hour. Try again at ${timeInZone(resetAt)}, or add your own key in Settings.`;
}

/** What it says when the server is answering as many people as it can at once. */
export const ANSWERING_MANY = 'Chat is answering as many people as it can. Try again in a moment.';

/** The heading of a person's turns: "What Erik lived through". */
export function livedThrough(person: ChatPerson): string {
  return `What ${firstName(person.name)} lived through`;
}

/** The disclosure over what else the run knows of a person: "About Erik". */
export function aboutPerson(person: ChatPerson): string {
  return `About ${firstName(person.name)}`;
}

/** The label over a person's own words at a turn. */
export function wordsThatTurn(person: ChatPerson): string {
  return `${firstName(person.name)}'s words that turn`;
}

/** What an opened turn says where the run holds no words of the person's. */
export function noWordsThatTurn(person: ChatPerson): string {
  return `No words of ${firstName(person.name)}'s from this turn.`;
}

/** The link from a turn to Watch. */
export function openOnWatch(turn: number): string {
  return `Open turn ${turn} on Watch`;
}

/** A turn's name for a screen reader: "Turn 2, 2043, Perchlorate in the Water Loop". */
export function turnName(turn: { turn: number; time: number; title: string }): string {
  return `Turn ${turn.turn}, ${turn.time}, ${turn.title}`;
}

/** The list of a person's turns, named for a screen reader. */
export function turnsListName(person: ChatPerson): string {
  return `Turns ${person.name} lived through`;
}

/** A folded run of turns: "14 turns". */
export function gapWords(count: number): string {
  return `${count} turns`;
}

/** The key that shows a long line of turns whole: "All 100 turns". */
export function allTurns(count: number): string {
  return `All ${count} turns`;
}

/** What stands under the one turn of a person who joined at the latest turn. */
export function oneTurnToAsk(person: ChatPerson): string {
  return `${firstName(person.name)} joined at turn ${person.joinedTurn}. One turn to ask about.`;
}

/** The six traits by the run's keys, in the order About lists them, each named in words. */
export const TRAIT_NAMES = [
  ['HH', 'Honesty-humility'],
  ['Em', 'Emotionality'],
  ['E', 'Extraversion'],
  ['A', 'Agreeableness'],
  ['C', 'Conscientiousness'],
  ['O', 'Openness'],
] as const;

/**
 * What else the run knows of a person, as About lists it: their age, where
 * they were born, their partner and children, who they trust and distrust,
 * and the six trait scores named in words. A line the run holds nothing for
 * is left out.
 */
export function aboutLines(person: ChatPerson, settlement: string): string[] {
  const lines: string[] = [];
  if (person.age !== undefined) lines.push(`Age ${person.age}`);
  if (person.nativeBorn === true) lines.push(`Born in the ${settlement}`);
  if (person.nativeBorn === false) lines.push(`Came to the ${settlement} from outside`);
  if (person.partner) lines.push(`Partner: ${person.partner}`);
  if (person.children > 0) lines.push(`Children: ${person.children}`);
  return lines;
}

/** A trait score as About says it: "Openness 0.72". */
export function traitWords(name: string, score: number): string {
  return `${name} ${score.toFixed(2)}`;
}

/** The filled key while an answer is being written: it ends the answer where it is. */
export const STOP = 'Stop';
/** What stands under an answer the visitor stopped. */
export const STOPPED = 'Stopped. The part that arrived is kept.';
/** What stands in the conversation when the visitor stopped an answer before any of it arrived; the question is back in the field. */
export const STOPPED_EARLY = 'Stopped before any of the answer arrived. Your question is kept.';
/** What the conversation says when a question is sent with no connection. */
export const OFFLINE_KEPT = 'You are offline. Your question is kept and sends when you are back.';
/** What stands under Find while there is no connection. */
export const OFFLINE_LIST = 'You are offline. The list shows what has arrived.';
/** What stands beside the people to start with while there is no connection. */
export const OFFLINE = 'You are offline.';
/** What stands under the field when a message is as long as the route takes. */
export const AT_LONGEST = 'This message is at its longest. Send it, or cut it.';

/** Under this many bytes left the field says how many. */
export const BYTES_LEFT_FROM = 200;

/** How much room a message has left, said from under 200 bytes: "120 bytes left". */
export function bytesLeft(left: number): string {
  return left === 1 ? '1 byte left' : `${left} bytes left`;
}

/** Send's name: the key's word, and while it is inactive, why. */
export function sendName(reason: string): string {
  return reason ? `${SEND}, ${reason}` : SEND;
}

/** The name of the group of questions built from a person's own turns: "Questions from Erik's turns". */
export function questionsName(person: ChatPerson): string {
  return `Questions from ${firstName(person.name)}'s turns`;
}

/** The link in a limit's sentence that opens Settings on the key field. */
export const ADD_A_KEY = 'Add a key in Settings';
/** What the conversation says when the host's key takes no chat. */
export const HOST_CLOSED = "Chat on the host's key is closed right now. Add your own key in Settings to talk.";

/** Why Send is inactive while the hour's free messages are spent: "off until 4:05 PM PST". */
export function offUntil(resetAt: number): string {
  return `off until ${timeInZone(resetAt)}`;
}

/** What stands above the list when the address names a person the run does not hold. */
export const NOT_IN_RUN = 'That person is not in this run.';
/** What stands above the example run's people when the address names a run that was another browser's own. */
export const OTHER_BROWSER = 'That run was live in another browser and was not saved. This is the example run.';
/** The key that leaves the example run, opened by its address, for the people of the run on screen. */
export const RUN_ON_SCREEN = 'Talk with the people of the run on screen';

/** The page's title while a person is chosen: "Erik Lindqvist, Chat, Paracosm". */
export function pageTitle(person: ChatPerson): string {
  return `${person.name}, Chat, Paracosm`;
}

/** The three keys at the right of a conversation's head, and the key that holds them where the head is narrow. */
export const COPY = 'Copy';
export const COPIED = 'Copied';
export const DOWNLOAD = 'Download';
export const CLEAR = 'Clear';
export const MORE = 'More';
/** The key that closes the sheet More opens. */
export const CLOSE = 'Close';
/** The two keys of Clear's question. */
export const CLEAR_IT = 'Clear it';
export const KEEP_IT = 'Keep it';
/** Said once, to a screen reader too, after a conversation is cleared. */
export const CLEARED = 'Cleared.';
/** Why each of the three keys is inactive while nothing has been asked. */
export const NOTHING_TO = { copy: 'Nothing to copy', download: 'Nothing to download', clear: 'Nothing to clear' } as const;
/** What stands under the head when the clipboard refused the conversation. */
export const COPY_REFUSED = 'Could not copy. Select the text, or download it.';
/** What stands under the head, once, when this browser's storage is full or off. */
export const STORAGE_OFF = 'This browser is not keeping conversations, so a reload starts them empty. Download one to keep it.';
/** Why Send is inactive in a conversation that has reached the most the route takes. */
export const CONVERSATION_FULL_REASON = 'this conversation is full';

/** Clear's question: "Clear this conversation with Erik?" */
export function clearQuestion(person: ChatPerson): string {
  return `Clear this conversation with ${firstName(person.name)}?`;
}

/** What a conversation says when it holds as much as the route takes: "This conversation is full. Clear it to go on with Erik." */
export function conversationFull(person: ChatPerson): string {
  return `This conversation is full. Clear it to go on with ${firstName(person.name)}.`;
}

/** The name of the sheet More opens. */
export function moreName(person: ChatPerson): string {
  return `The conversation with ${person.name}`;
}

/** The key under an answer that puts its question again. */
export const ASK_THE_SAME = 'Ask the same…';
/** The menu's row that asks someone else of the colony. */
export const OF_SOMEONE_ELSE = 'Of someone else';
/** What stands over the list while someone else is being chosen for a question. */
export const CHOOSE_WHO_ELSE = 'Choose who else to ask';
/** The key that leaves two answers side by side for the one that was there first. */
export const BACK_TO_ONE = 'Back to one answer';
/** The words before the two leaders of the head's switch on a phone, and the switch's name. */
export const LIVED_UNDER = 'Lived under';
/** The name of the switch between two people's answers to one question. */
export const TWO_ANSWERS = 'Two answers';

/** A leader's row of the menu, and the name over that half of two answers: "Under Dietrich Voss". */
export function underLeader(leader: string): string {
  return `Under ${leader}`;
}

/** One half of two answers, and one tab of the head's switch, for a screen reader: "Erik under Aria Chen". */
export function halfName(person: ChatPerson, leader: string): string {
  return `${firstName(person.name)} under ${leader}`;
}

/** The key on a phone that leaves the choice of someone else for the conversation: "Back to Erik". */
export function backTo(person: ChatPerson): string {
  return `Back to ${firstName(person.name)}`;
}

/** What one half says when the same person could not answer as they lived under the other leader. */
export function couldNotAnswerUnder(person: ChatPerson, leader: string): string {
  return `${firstName(person.name)} could not answer under ${leader}.`;
}

/** Said beside Ask the same… when the person asked is still answering another question in that conversation. */
export function stillAnswering(person: ChatPerson): string {
  return `${firstName(person.name)} is answering another question there. Ask again when that answer is here.`;
}

/** Said beside Ask the same… when the conversation the question would go to holds as much as the route takes. */
export function otherFull(person: ChatPerson): string {
  return `That conversation with ${firstName(person.name)} is full. Clear it to ask there.`;
}

/** What asking again uses, said beside the key from 5 free messages left: "Uses 1 of your 5 free messages left". */
export function usesOne(remaining: number): string {
  return remaining === 1 ? 'Uses your last free message this hour' : `Uses 1 of your ${remaining} free messages left`;
}

/** Why Send is inactive while the field is empty. */
export const NOTHING_TYPED = 'nothing typed yet';
