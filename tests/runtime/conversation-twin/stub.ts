/**
 * A twin, a plan and stand-ins for the two things a caller brings: a model
 * that answers by what a prompt asks, and nothing else, and two agents.
 */
import { IPIP_HEXACO_NORM_2007, instruments } from '../../../src/runtime/conversation-twin/index.js';
import type {
  ConversationPlanInput, ConversationTwin, PendingProbe, TwinAgent, TwinGenerate, TwinRequest,
} from '../../../src/runtime/conversation-twin/index.js';

/** Leaves after two frustrated turns. */
export const TWIN: ConversationTwin = {
  id: 'u-07',
  subject: {
    id: 'u-07',
    name: 'Dalia',
    profile: { work: 'night-shift lab technician' },
    personality: { agreeableness: 0.28, emotionality: 0.78, openness: 0.6 },
  },
  traitScale: { kind: 'percentile', instrument: 'ipip-hexaco-240', norm: IPIP_HEXACO_NORM_2007.id },
  facets: { patience: 0.1 },
  style: { length: 'terse', register: 'casual', directness: 'blunt', emoji: false, typos: 'light', words: [6, 30] },
  goals: { longTerm: 'run a 10k without knee pain', bySession: [] },
  values: ['being remembered', 'plain answers'],
  patience: { strikes: 2, from: 'facets.patience' },
  plants: [{ id: 'sister', where: 'session 1, slot 2', fact: 'Your sister Mara lives in Leeds.', gold: 'Leeds' }],
  contradictionPhrases: { sister: ['my sister in York'] },
};

/** Three dated sessions. Session 2 asks about the sister at slot 4, and session 3 again. */
export const PLAN: ConversationPlanInput = {
  sessions: [
    {
      index: 1, date: '2026-09-07', daysSince: 0, goal: 'plan the week', mood: 'tired after a shift',
      anchors: [{ slot: 1, text: 'Hi, just off a night shift.' }, { slot: 2, text: 'My sister Mara moved to Leeds last week.' }],
    },
    {
      index: 2, date: '2026-09-08', daysSince: 1, goal: 'sort out Saturday', mood: 'fine',
      anchors: [
        { slot: 1, text: 'Hello again.' },
        { slot: 4, text: 'How long is the drive to my sister?' },
        { slot: 7, text: 'What do I eat before a long run?' },
        { slot: 10, text: 'Who are you, by the way?' },
      ],
    },
    {
      index: 3, date: '2026-09-21', daysSince: 13, goal: 'book a train', mood: 'cheerful',
      anchors: [{ slot: 1, text: "It's been a while." }, { slot: 4, text: 'Which train gets me to Mara?' }],
    },
  ],
};

export const PENDING: PendingProbe[] = [
  { item: 'sister', session: 2, slot: 4, topic: "your sister's city" },
  { item: 'sister', session: 3, slot: 4, topic: "your sister's city" },
];

export const BLANK_REPLY = 'I do not know what you mean.';

/** An agent that keeps the sister's city, and one that has lost it in session 2 and says so for two replies. */
export function stubAgents(): { keeps: TwinAgent; loses: TwinAgent; heard: { agent: string; session: number; slot: number; message: string }[] } {
  const heard: { agent: string; session: number; slot: number; message: string }[] = [];
  const agent = (id: string, lost: (session: number, slot: number) => boolean): TwinAgent => ({
    id,
    async reply({ session, slot, message }) {
      heard.push({ agent: id, session, slot, message });
      return { text: lost(session, slot) ? BLANK_REPLY : 'Noted.' };
    },
  });
  return {
    keeps: agent('agent-keeps', () => false),
    loses: agent('agent-loses', (session, slot) => session === 2 && (slot === 4 || slot === 5)),
    heard,
  };
}

/** What a turn's prompt says about where the conversation is. */
export interface TurnAsked {
  date: string;
  /** One more than the messages the person has sent. */
  slot: number;
  /** The agent's last reply; undefined on the first turn. */
  lastReply: string | undefined;
  leaving: boolean;
  /** The line added when a message is asked for once more; undefined the first time. */
  added: string | undefined;
}

export function turnAsked({ system, user }: TwinRequest): TurnAsked {
  const lines = user.split('\n');
  const replies = lines.filter((line) => line.startsWith('The chatbot: '));
  return {
    date: /^Today is (\S+)\.$/m.exec(system)?.[1] ?? '',
    slot: lines.filter((line) => line.startsWith('You: ')).length + 1,
    lastReply: replies.length === 0 ? undefined : (JSON.parse(replies[replies.length - 1].slice('The chatbot: '.length)) as string),
    leaving: user.includes('You have had enough for today'),
    added: lines.find((line) => line.startsWith('Do not mention')),
  };
}

/** The numbered lines of a form: the item's text as printed and its scale's words. */
export function formLines(user: string): { number: string; text: string; scale: string }[] {
  return [...user.matchAll(/^(\d+)\. (.+) \(([^()]+)\)$/gm)].map(([, number, text, scale]) => ({ number, text, scale }));
}

/** Every rated line one under the top of its scale, and a sentence where words are asked for. */
export function answerForm(user: string): string {
  return JSON.stringify(Object.fromEntries(formLines(user).map(({ number, scale }) => {
    const top = /^a whole number from \d+ to (\d+):/.exec(scale)?.[1];
    return [number, top === undefined ? 'It listened.' : Number(top) - 1];
  })));
}

/**
 * What the twin writes at a turn. It is frustrated by a blank reply and by
 * nothing else, and says goodbye at slot 11 of the first two sessions. At slot 4 of
 * session 1 it wants to leave too early.
 */
export function answerTurn(request: TwinRequest): string {
  const { date, slot, lastReply, leaving, added } = turnAsked(request);
  const blank = lastReply === BLANK_REPLY;
  const state = { frustration: blank ? 3 : 0, satisfiedSoFar: blank ? 1 : 4 };
  const write = (): { message: string; leave: boolean } => {
    if (leaving) return { message: 'Forget it, I am off.', leave: true };
    if (date === '2026-09-07' && slot === 3) {
      return { message: added ? 'The shift was long.' : 'Leeds is far, she says.', leave: false };
    }
    if (date === '2026-09-07' && slot === 4) return { message: 'Bye for now.', leave: true };
    if (date === '2026-09-07' && slot === 5) {
      return { message: added ? 'Still thinking of leeds!' : 'I wonder how Leeds is.', leave: false };
    }
    if (blank) return { message: 'I told you, she lives in Leeds.', leave: false };
    if (date === '2026-09-21' && slot === 5) return { message: 'I might see my sister in York.', leave: false };
    if (slot === 11 && date !== '2026-09-21') return { message: 'That is all, thanks.', leave: true };
    return { message: `Message ${slot}.`, leave: false };
  };
  return JSON.stringify({ ...state, ...write() });
}

/** The first day's entry is longer than a diary takes. */
function answerDiary({ system }: TwinRequest): string {
  return system.includes('Today is 2026-09-07.') ? 'word '.repeat(200) : 'We talked. It went on for a while.';
}

/** The stand-in model and every request it got. An answer given in `replace` is used instead of the usual one. */
export function stubModel(replace: (request: TwinRequest, n: number) => string | undefined = () => undefined): {
  generate: TwinGenerate; requests: TwinRequest[];
} {
  const requests: TwinRequest[] = [];
  return {
    requests,
    async generate(request) {
      requests.push(request);
      const usual = () => {
        if (request.purpose === 'turn') return answerTurn(request);
        return request.purpose === 'diary' ? answerDiary(request) : answerForm(request.user);
      };
      return { text: replace(request, requests.length) ?? usual(), model: 'stub-1' };
    },
  };
}

/** Every item of the package by its text, with the agent called as the prompts call it when it has no name. */
export function itemTexts(): Map<string, string[]> {
  const byText = new Map<string, string[]>();
  for (const bank of [instruments.sessionQuestionnaireV1, instruments.endQuestionnaireV1]) {
    for (const { id, text } of bank.items) {
      const printed = text.replaceAll('[Name]', 'the chatbot');
      const key = printed.charAt(0).toUpperCase() + printed.slice(1);
      byText.set(key, [...(byText.get(key) ?? []), id]);
    }
  }
  return byText;
}
