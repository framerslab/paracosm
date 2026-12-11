/**
 * Keeping a conversation and taking it away.
 *
 * Conversations are kept in this browser's session storage, by run, colony
 * and person, so a reload shows them as they were; the latest 50 of a run
 * are kept and the oldest go first. A conversation leaves the page as text
 * on the clipboard or as a Markdown file, and either begins with a line
 * that says these are a simulated person's answers.
 *
 * Design: docs/design/chat-redesign-2026-12-06, FEATURES.md feature 9.
 */
import { drewOn, eventsOf, readSources, type AnswerSource } from './answerEvents';

/** One message as it is kept and taken away. */
export interface KeptMessage {
  role: 'user' | 'person';
  text: string;
  /** A question's asking, by its own id. */
  id?: string;
  model?: string;
  sources?: AnswerSource[] | null;
  seconds?: number;
  tokens?: number;
  cost?: number;
  stopped?: boolean;
  noticeBefore?: boolean;
  /** The conversation the answer's question was put to again, whose answer stands beside this one, and the asking there. */
  beside?: { thread: string; leader: string; personId: string; at?: number; asking?: string };
}

/** One conversation as session storage holds it. */
export interface KeptConversation {
  /** The conversation's key on the page: the run, the leader and the person's id. */
  key: string;
  /** When it was last added to, in Unix milliseconds: the oldest go first. */
  at: number;
  /** The id the server keys this visitor's session with the person by. */
  conversation?: string;
  /** When its first question was asked. */
  startedAt?: number;
  messages: KeptMessage[];
}

/** The most conversations of one run this browser keeps. */
export const KEPT_CONVERSATIONS = 50;

const STORE_PREFIX = 'paracosm:chat:v1:';

/** The storage key of one run's conversations. */
export function keptName(run: string): string {
  return `${STORE_PREFIX}${run}`;
}

/**
 * A kept message as the page may show it: its role and words, and of its
 * other fields only those of the kind the page reads. Storage is the page's
 * own, but an entry an older page wrote, or one changed by hand, never
 * breaks the tab: a field of the wrong kind is left out, and records that
 * are not a list read as an answer whose records could not be read.
 * Null where the value is no message.
 */
function messageOf(value: unknown): KeptMessage | null {
  const message = value as Partial<Record<keyof KeptMessage, unknown>> | null;
  if ((message?.role !== 'user' && message?.role !== 'person') || typeof message.text !== 'string') return null;
  const kept: KeptMessage = { role: message.role, text: message.text };
  if (typeof message.id === 'string') kept.id = message.id;
  const number = (field: unknown) => (typeof field === 'number' && Number.isFinite(field) ? field : undefined);
  if (typeof message.model === 'string') kept.model = message.model;
  if (message.sources !== undefined) kept.sources = readSources(message.sources);
  const seconds = number(message.seconds);
  if (seconds !== undefined) kept.seconds = seconds;
  const tokens = number(message.tokens);
  if (tokens !== undefined) kept.tokens = tokens;
  const cost = number(message.cost);
  if (cost !== undefined) kept.cost = cost;
  if (message.stopped === true) kept.stopped = true;
  if (message.noticeBefore === true) kept.noticeBefore = true;
  const beside = message.beside as Partial<Record<'thread' | 'leader' | 'personId' | 'at' | 'asking', unknown>> | null | undefined;
  if (typeof beside?.thread === 'string' && typeof beside.leader === 'string' && typeof beside.personId === 'string') {
    const at = number(beside.at);
    kept.beside = {
      thread: beside.thread, leader: beside.leader, personId: beside.personId,
      ...(at !== undefined ? { at } : {}),
      ...(typeof beside.asking === 'string' ? { asking: beside.asking } : {}),
    };
  }
  return kept;
}

/**
 * Reads the conversations kept for a run. An entry that is not a
 * conversation is left out; storage that cannot be read gives none.
 *
 * @param storage The browser's session storage.
 * @param run The run's name in storage.
 */
export function readKept(storage: Pick<Storage, 'getItem'>, run: string): KeptConversation[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(storage.getItem(keptName(run)) ?? 'null');
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const kept: KeptConversation[] = [];
  for (const entry of parsed as Array<Partial<KeptConversation> | null>) {
    if (typeof entry?.key !== 'string' || !Array.isArray(entry.messages)) continue;
    kept.push({
      key: entry.key,
      at: typeof entry.at === 'number' ? entry.at : 0,
      ...(typeof entry.conversation === 'string' ? { conversation: entry.conversation } : {}),
      ...(typeof entry.startedAt === 'number' ? { startedAt: entry.startedAt } : {}),
      messages: entry.messages.map(messageOf).filter((message): message is KeptMessage => message !== null),
    });
  }
  return kept;
}

/**
 * Writes a run's conversations: the latest {@link KEPT_CONVERSATIONS}, the
 * newest first. With none to keep the run's entry is removed.
 *
 * @returns Whether storage took them. False where it is full or off: the
 * page then says a reload starts the conversations empty, and the copy
 * storage held before is removed, so a conversation cleared since never
 * comes back with a reload.
 */
export function writeKept(storage: Pick<Storage, 'setItem' | 'removeItem'>, run: string, conversations: readonly KeptConversation[]): boolean {
  const latest = [...conversations].sort((a, b) => b.at - a.at).slice(0, KEPT_CONVERSATIONS);
  try {
    if (latest.length === 0) storage.removeItem(keptName(run));
    else storage.setItem(keptName(run), JSON.stringify(latest));
    return true;
  } catch {
    try {
      storage.removeItem(keptName(run));
    } catch {
      // Storage is off altogether: it holds no older copy either.
    }
    return false;
  }
}

/** What a taken-away conversation says of itself, the run and the person. */
export interface ConversationHead {
  /** The first line: it says these are a simulated person's answers, and whose. */
  first: string;
  /** The run's line: "Mars Genesis, the example run. 6 turns, 2035 to 2075." */
  run: string;
  /** The person's name. */
  name: string;
  /** The person's line: role, department, colony, "Simulated person". */
  who: string;
  /** The notice every conversation opens with. */
  notice: string;
}

/** The first line of a copied or downloaded conversation: "A simulated person's answers, from Paracosm: Erik Lindqvist under Aria Chen, Mars Genesis." */
export function conversationFirstLine(name: string, leader: string, scenario: string): string {
  return `A simulated person's answers, from Paracosm: ${name} under ${leader}${scenario ? `, ${scenario}` : ''}.`;
}

/** The events an answer drew on, as lines: the count, then one line a turn. '' for a stopped answer, which named none. */
function drewLines(message: KeptMessage): string[] {
  if (message.stopped) return ['Stopped. The part that arrived is kept.'];
  if (!message.sources) return [];
  const events = eventsOf(message.sources.filter(source => source.named));
  return events.length === 0
    ? [`${drewOn(0)}.`]
    : [`${drewOn(events.length)}:`, ...events.map(event => `- Turn ${event.turn}, ${event.year}: ${event.title}`)];
}

/**
 * A conversation as Copy puts it on the clipboard: the line that says what
 * it is, the run, the person and colony, the notice, then each question
 * and answer with the events the answer drew on.
 */
export function conversationText(head: ConversationHead, messages: readonly KeptMessage[]): string {
  const lines = [head.first, '', head.run, `${head.name}: ${head.who}`, '', head.notice];
  for (const message of messages) {
    lines.push('');
    if (message.role === 'user') lines.push(`You: ${message.text}`);
    else lines.push(`${head.name}: ${message.text}`, ...drewLines(message));
  }
  return lines.join('\n');
}

/** The same conversation as Download writes it: a Markdown file that opens on the same first line. */
export function conversationMarkdown(head: ConversationHead, messages: readonly KeptMessage[]): string {
  const lines = [head.first, '', `# ${head.name}`, '', head.run, '', head.who, '', `> ${head.notice}`];
  for (const message of messages) {
    lines.push('');
    if (message.role === 'user') {
      lines.push(`**You:** ${message.text}`);
    } else {
      lines.push(`**${head.name}:** ${message.text}`);
      const drew = drewLines(message);
      if (drew.length > 0) lines.push('', ...drew);
    }
  }
  return `${lines.join('\n')}\n`;
}

/** A file name's part from a person's name or a run's: lower case, hyphens for everything that is no letter or digit. */
function slug(text: string): string {
  return text.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** The downloaded file's name, for the person and the run: "erik-lindqvist-mars-genesis.md". */
export function conversationFileName(name: string, scenario: string): string {
  return `${[slug(name), slug(scenario)].filter(Boolean).join('-') || 'conversation'}.md`;
}
