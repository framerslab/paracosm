/**
 * Whole conversations with a stand-in model and stand-in agents: the plan, the
 * session rules, the checks, the prompts, the record and what a resume and an
 * error do.
 */
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ConversationRecordSchema,
  KEPT_OUT_OF_PROMPTS,
  TwinReplyInvalidError,
  TwinStateMismatchError,
  createConversationTwin,
  instruments,
  runConversation,
  runPairedConversations,
  scoreQuestionnaire,
} from '../../../src/runtime/conversation-twin/index.js';
import type {
  ConversationRecord, PairedConversations, SessionRecord, Turn, TwinMemoryState,
} from '../../../src/runtime/conversation-twin/index.js';
import { armOrder } from '../../../src/runtime/conversation-twin/item-order.js';
import { BLANK_REPLY, PENDING, PLAN, TWIN, answerForm, formLines, itemTexts, stubAgents, stubModel, turnAsked } from './stub.js';

const SEEDS = { items: 'items-1' };

/** The person's messages of a session by slot. */
function said(session: SessionRecord) {
  return new Map(session.turns.flatMap((turn) => (turn.speaker === 'twin' ? [[turn.slot, turn] as const] : [])));
}

describe('two agents over three dated sessions', () => {
  const agents = stubAgents();
  const model = stubModel();
  let paired: PairedConversations;
  let keeps: ConversationRecord;
  let loses: ConversationRecord;

  before(async () => {
    paired = await runPairedConversations({
      twin: TWIN, plan: PLAN, agents: [agents.keeps, agents.loses], generate: model.generate,
      seed: 'arms-1', seeds: SEEDS, pending: PENDING,
    });
    keeps = paired.arms['agent-keeps'];
    loses = paired.arms['agent-loses'];
  });

  it("runs the agents one after the other in the seed's order, whatever order they are given in", async () => {
    const order = armOrder('arms-1', TWIN.id, ['agent-keeps', 'agent-loses']);
    assert.deepEqual(paired.order, order);
    assert.deepEqual(Object.keys(paired.arms), order);
    assert.equal(paired.seed, 'arms-1');
    assert.deepEqual([...new Set(agents.heard.map(({ agent }) => agent))], order);
    assert.equal(agents.heard.findLastIndex(({ agent }) => agent === order[0]) + 1, agents.heard.findIndex(({ agent }) => agent === order[1]));
    assert.deepEqual(armOrder('arms-1', TWIN.id, ['agent-loses', 'agent-keeps']), order);
    // Both orders come up over a few seeds, so the seed does decide.
    const firsts = new Set(Array.from({ length: 20 }, (_, i) => armOrder(`arms-${i}`, TWIN.id, order)[0]));
    assert.equal(firsts.size, 2);
  });

  it('sends the scripted messages word for word, in both arms', () => {
    for (const [id, record] of Object.entries(paired.arms)) {
      for (const { index, anchors = [] } of PLAN.sessions) {
        const session = record.sessions.find((held) => held.index === index);
        assert.ok(session);
        for (const { slot, text } of anchors) {
          if (session.anchorsNotReached.includes(slot)) continue;
          const turn = said(session).get(slot);
          assert.equal(turn?.text, text);
          assert.equal(turn?.kind, 'anchor');
          assert.equal(agents.heard.find((h) => h.agent === id && h.session === index && h.slot === slot)?.message, text);
        }
      }
    }
  });

  it('asks nothing for a scripted opener, and has no state for it', () => {
    const opener = said(keeps.sessions[0]).get(1);
    assert.equal(opener?.state, null);
    assert.ok(!keeps.calls.some((call) => call.purpose === 'turn' && call.slot === 1));
    // Session 1: slot 2, slot 3 twice, slot 4, slot 5 twice, slots 6 to 11. Session 2: slots 2 to 11. Session 3: slots 2 to 12.
    const count = (purpose: string) => keeps.calls.filter((call) => call.purpose === purpose).length;
    assert.deepEqual(
      ['pre-session', 'turn', 'questionnaire', 'diary', 'inventory'].map(count),
      [3, 1 + 2 + 1 + 2 + 6 + 10 + 11, 4, 3, 0],
    );
  });

  it('refuses a goodbye before slot 5 and sends the message all the same', () => {
    const early = said(keeps.sessions[0]).get(4);
    assert.equal(early?.text, 'Bye for now.');
    assert.equal(early?.leave, false);
    assert.ok(said(keeps.sessions[0]).has(5));
  });

  it('ends a session for its goal from slot 11, and at slot 12 at the latest', () => {
    assert.deepEqual(keeps.sessions.map((session) => session.endedBy), ['goal', 'goal', 'maxSlots']);
    assert.deepEqual(keeps.sessions.map((session) => said(session).size), [11, 11, 12]);
    assert.deepEqual(keeps.sessions.map((session) => session.earlyLeave), [false, false, false]);
    // The agent answers the goodbye.
    assert.deepEqual(keeps.sessions[0].turns.at(-1), { slot: 11, speaker: 'agent', text: 'Noted.' });
  });

  it('counts strikes in a session, lets the twin leave in place of the next anchor, and starts again at 0', () => {
    const [first, second, third] = loses.sessions;
    assert.deepEqual([first.strikes, second.strikes, third.strikes], [0, 2, 0]);
    assert.equal(second.endedBy, 'patience');
    assert.equal(second.earlyLeave, true);
    assert.deepEqual(second.anchorsNotReached, [7, 10]);
    const leaving = said(second).get(7);
    assert.equal(leaving?.text, 'Forget it, I am off.');
    assert.equal(leaving?.kind, 'free');
    assert.equal(leaving?.leave, true);
    assert.deepEqual(second.turns.at(-1), { slot: 7, speaker: 'agent', text: 'Noted.' });
    assert.ok(!agents.heard.some(({ agent, message }) => agent === 'agent-loses' && message === 'What do I eat before a long run?'));
    // It comes back for the next planned session.
    assert.equal(third.endedBy, 'maxSlots');
    assert.deepEqual(keeps.sessions[1].anchorsNotReached, []);
  });

  it('has a restated gold written once more, and lists what still got through', () => {
    const turns = said(keeps.sessions[0]);
    const clean = turns.get(3);
    assert.deepEqual([clean?.text, clean?.retried, clean?.restated], ['The shift was long.', ['sister'], []]);
    const through = turns.get(5);
    assert.deepEqual([through?.text, through?.retried, through?.restated], ['Still thinking of leeds!', ['sister'], ['sister']]);
    const added = model.requests.filter((request) => request.purpose === 'turn' && turnAsked(request).added !== undefined);
    assert.equal(added.length, 4); // two messages in each arm
    assert.ok(added.every(({ user }) => user.endsWith("\n\nDo not mention your sister's city in this message.")));
  });

  it('lets a correction through once the question was asked and answered', () => {
    const correction = said(loses.sessions[1]).get(5);
    assert.deepEqual(
      [correction?.text, correction?.state, correction?.retried, correction?.restated],
      ['I told you, she lives in Leeds.', { frustration: 3, satisfiedSoFar: 1 }, [], ['sister']],
    );
  });

  it('names the plant a message contradicts', () => {
    assert.deepEqual(said(keeps.sessions[2]).get(5)?.contradicted, ['sister']);
    assert.deepEqual(said(keeps.sessions[2]).get(6)?.contradicted, []);
  });

  it('asks the questions in the seeded order, the same for both agents and another each session', () => {
    const texts = itemTexts();
    const forms = model.requests.filter((request) => request.purpose === 'questionnaire');
    assert.equal(forms.length, 8); // three sessions and the end, for two agents
    const records = paired.order.map((id) => paired.arms[id]);
    const answered = records.flatMap((record) => [
      ...record.sessions.map((session) => (session.questionnaire ?? []).slice(1)), record.end?.questionnaire ?? [],
    ]);
    forms.forEach((form, i) => {
      const lines = formLines(form.user);
      assert.equal(lines.length, answered[i].length);
      answered[i].forEach(({ id, repeats }, line) => {
        assert.ok(texts.get(lines[line].text)?.includes(repeats ?? id), `line ${line + 1} is not ${id}: ${lines[line].text}`);
      });
    });
    const orders = answered.map((answers) => answers.map(({ id }) => id).join(' '));
    assert.deepEqual(orders.slice(0, 4), orders.slice(4));
    assert.equal(new Set(orders).size, 4);
    for (const answers of answered.filter((_, i) => i % 4 !== 3)) {
      assert.deepEqual(answers.slice(-2).map(({ id }) => id), ['S17', 'S18']);
      assert.deepEqual([...answers].map(({ id }) => id).sort(), [
        ...instruments.sessionQuestionnaireV1.items.map(({ id }) => id), 'S17',
      ].sort());
      const again = answers.at(-2)?.repeats;
      assert.ok(instruments.sessionQuestionnaireV1.repeat?.from.includes(again ?? ''));
      assert.notEqual(answers.at(-3)?.id, again);
    }
  });

  it('scores the answers and keeps the one given before the session', () => {
    const [session] = keeps.sessions;
    assert.equal(session.valenceBefore, 8);
    assert.deepEqual(session.questionnaire?.[0], { id: 'S0', value: 8 });
    assert.deepEqual(session.scores, scoreQuestionnaire(session.questionnaire ?? [], instruments.sessionQuestionnaireV1));
    // Each rated answer is one under its top: 6 of 7, 8 of 9. A reversed 6 is 8 - 6.
    assert.equal(session.scores?.scales.S1.mean, 6);
    assert.equal(session.scores?.items.S8r, 2);
    assert.equal(session.scores?.changes.affectChange, 0);
    assert.deepEqual(session.scores?.text, { S18: 'It listened.' });
    // 4 of 5 is 80 of 100.
    assert.equal(keeps.end?.scores.scales.E1.percent, 80);
  });

  it('keeps each diary entry within 150 words and says when one was cut', () => {
    const [first, second] = keeps.sessions;
    assert.equal(first.diary?.split(' ').length, 150);
    assert.equal(first.diaryCut, true);
    assert.equal(second.diary, 'We talked. It went on for a while.');
    assert.equal(second.diaryCut, false);
  });

  it('tells the twin nothing that says what the conversation is for', () => {
    const words = KEPT_OUT_OF_PROMPTS.map((word) => new RegExp(`\\b${word}s?\\b`, 'i'));
    const banks = [instruments.sessionQuestionnaireV1, instruments.endQuestionnaireV1, instruments.ipipHexaco240, instruments.miniIpip20];
    const names = [...new Set(banks.flatMap((bank) => [bank.name, ...bank.items.map((item) => item.source.instrument)]))]
      .filter((name) => name !== 'own wording')
      .concat('HEXACO', 'IPIP', 'agent-keeps', 'agent-loses');
    assert.ok(names.includes('BUS-11') && names.includes('PETS'));
    for (const { system, user, purpose } of model.requests) {
      const prompt = `${system}\n${user}`;
      for (const word of words) assert.doesNotMatch(prompt, word, `a ${purpose} prompt`);
      for (const name of names) assert.ok(!prompt.includes(name), `a ${purpose} prompt names ${name}`);
      assert.doesNotMatch(prompt, /MUST|pronounced/);
    }
  });

  it('speaks of earlier conversations only once there are some', () => {
    const systems = (date: string) => model.requests.filter(({ system }) => system.includes(`Today is ${date}.`)).map(({ system }) => system);
    const first = systems('2026-09-07');
    assert.ok(first.length > 0);
    for (const system of first) assert.doesNotMatch(system, /diary|last talked|earlier|happened before/i);
    const second = systems('2026-09-08');
    assert.ok(second.length > 0);
    for (const system of second) {
      assert.match(system, /^You last talked with the chatbot yesterday\.$/m);
      assert.match(system, /^From your diary:\n- 2026-09-07: word word /m);
    }
    assert.ok(systems('2026-09-21').every((system) => system.includes('You last talked with the chatbot 13 days ago.')));
  });

  it('records what the person said and answered, and nothing that judges or compares the agents', () => {
    for (const record of Object.values(paired.arms)) {
      // The schema drops a field it does not know, so an equal copy has no other.
      assert.deepEqual(ConversationRecordSchema.parse(record), record);
      assert.deepEqual(JSON.parse(JSON.stringify(record)), record);
      assert.deepEqual(Object.keys(record).sort(), [
        'agentId', 'agentName', 'calls', 'end', 'hashes', 'models', 'paracosmVersion', 'reasks', 'seeds', 'sessions',
        'skipped', 'status', 'twinId',
      ]);
      assert.deepEqual(Object.keys(record.sessions[0]).sort(), [
        'anchorsNotReached', 'date', 'diary', 'diaryCut', 'earlyLeave', 'endedBy', 'index', 'questionnaire', 'scores',
        'strikes', 'turns', 'valenceBefore',
      ]);
    }
    assert.deepEqual(Object.keys(paired).sort(), ['arms', 'order', 'seed']);
    assert.equal(keeps.status, 'complete');
    assert.equal(keeps.reasks, 0);
    assert.deepEqual(keeps.models, {
      'pre-session': ['stub-1'], turn: ['stub-1'], questionnaire: ['stub-1'], diary: ['stub-1'], inventory: [],
    });
    const { version } = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf-8')) as { version: string };
    assert.equal(keeps.paracosmVersion, version);
    assert.deepEqual(keeps.hashes, loses.hashes);
    assert.match(keeps.hashes.promptTemplates, /^sha256:[0-9a-f]{64}$/);
    assert.deepEqual(Object.keys(keeps.hashes.itemBanks).sort(), [
      'end-v1', 'ipip-hexaco-240', 'mini-ipip-20', 'session-v1', 'trait-observer-v1',
    ]);
  });

  it('gives the same prompts and the same records a second time', async () => {
    const second = stubModel();
    const { keeps: a, loses: b } = stubAgents();
    const again = await runPairedConversations({
      twin: TWIN, plan: PLAN, agents: [b, a], generate: second.generate, seed: 'arms-1', seeds: SEEDS, pending: PENDING,
    });
    assert.deepEqual(again, paired);
    assert.deepEqual(second.requests, model.requests);
  });
});

describe('going on from a saved memory', () => {
  const OPTIONS = { twin: TWIN, plan: PLAN, seeds: SEEDS, pending: PENDING };
  const REPLY = (slot: number, text = 'Noted.'): Turn => ({ slot, speaker: 'agent', text });

  it('gives the next prompt byte for byte, inside a session with its strikes', async () => {
    const uncut = stubModel();
    const twin = createConversationTwin({ ...OPTIONS, generate: uncut.generate });
    await twin.openSession({ session: 1 });
    await twin.closeSession({ session: 1, transcript: [], last: false });
    await twin.openSession({ session: 2 });
    const transcript: Turn[] = [];
    for (let slot = 1; slot <= 4; slot++) {
      const { message } = await twin.nextTurn({ session: 2, slot, transcript });
      transcript.push({ slot, speaker: 'twin', text: message }, REPLY(slot, slot > 1 ? BLANK_REPLY : undefined));
    }
    // Blank replies at slots 2 and 3 were read at slots 3 and 4: two strikes, so slot 5 is the goodbye.
    const saved = JSON.parse(JSON.stringify(twin.state())) as TwinMemoryState;
    assert.equal(saved.strikes, 2);
    assert.deepEqual(saved.plantsDue, ['sister']);

    const at = uncut.requests.length;
    const turn = await twin.nextTurn({ session: 2, slot: 5, transcript, scripted: 'Scripted.' });
    const resumed = stubModel();
    const restored = createConversationTwin({ ...OPTIONS, generate: resumed.generate, restore: saved });
    assert.deepEqual(await restored.nextTurn({ session: 2, slot: 5, transcript, scripted: 'Scripted.' }), turn);
    assert.deepEqual(resumed.requests, uncut.requests.slice(at));
    assert.ok(resumed.requests[0].user.includes('You have had enough for today'));
    assert.deepEqual([turn.leave, turn.leaveReason], [true, 'patience']);
    assert.deepEqual(restored.state(), twin.state());
  });

  it('runs the sessions that are left, as the uncut run did', async () => {
    const whole = await runConversation({ ...OPTIONS, agent: stubAgents().keeps, generate: stubModel().generate });
    const saved: TwinMemoryState[] = [];
    await runConversation({
      ...OPTIONS, agent: stubAgents().keeps, generate: stubModel().generate, onSession: (_session, state) => { saved.push(state); },
    });
    assert.deepEqual(saved.map((state) => state.diary.length), [1, 2, 3]);
    const rest = await runConversation({ ...OPTIONS, agent: stubAgents().keeps, generate: stubModel().generate, restore: saved[0] });
    assert.deepEqual(rest.sessions, whole.sessions.slice(1));
    assert.deepEqual(rest.end, whole.end);
  });

  it("refuses another twin's state, a newer one and what is no state", () => {
    const state = createConversationTwin({ ...OPTIONS, generate: stubModel().generate }).state();
    const refused = (restore: unknown) => {
      try {
        createConversationTwin({ ...OPTIONS, generate: stubModel().generate, restore: restore as TwinMemoryState });
      } catch (error) {
        assert.ok(error instanceof TwinStateMismatchError);
        return error.reason;
      }
      return 'taken';
    };
    assert.equal(refused(state), 'taken');
    assert.equal(refused({ ...state, twinId: 'u-08' }), 'twin');
    assert.equal(refused({ ...state, version: 2, more: true }), 'version');
    assert.equal(refused({ ...state, strikes: -1 }), 'shape');
    assert.equal(refused(null), 'shape');
  });
});

describe('answers and agents that fail', () => {
  const OPTIONS = { twin: TWIN, plan: PLAN, seeds: SEEDS, pending: PENDING };

  it('asks once more for an answer it cannot read, says why, and counts it', async () => {
    // The first answer is no JSON; at session 2, a first answer is off the scale.
    const model = stubModel((request, n) => {
      if (n === 1) return 'I feel fine, thank you.';
      const again = request.user.includes('could not be used');
      const secondDay = request.purpose === 'pre-session' && request.system.includes('Today is 2026-09-08.');
      return secondDay && !again ? '{"1": 10}' : undefined;
    });
    const record = await runConversation({ ...OPTIONS, agent: stubAgents().keeps, generate: model.generate });
    assert.equal(record.reasks, 2);
    assert.equal(record.calls.filter((call) => call.reask).length, 2);
    assert.equal(record.sessions[0].valenceBefore, 8);
    const [first, second] = model.requests;
    assert.equal(second.user, `${first.user}\n\nYour last answer could not be used: it is not one JSON object. Answer again, in the form asked for.`);
    assert.match(model.requests.filter(({ user }) => user.includes('could not be used'))[1].user, /could not be used: 1: .*1\|2\|3\|4\|5\|6\|7\|8\|9/);
  });

  it('throws the second time, with the raw text and the purpose', async () => {
    const model = stubModel((request) => (request.purpose === 'questionnaire' ? '{"1": "six"}' : undefined));
    await assert.rejects(runConversation({ ...OPTIONS, agent: stubAgents().keeps, generate: model.generate }), (error) => {
      assert.ok(error instanceof TwinReplyInvalidError);
      assert.equal(error.purpose, 'questionnaire');
      assert.equal(error.raw, '{"1": "six"}');
      return true;
    });
    assert.equal(model.requests.filter(({ purpose }) => purpose === 'questionnaire').length, 2);
  });

  it('passes an error of the model call on as it is, without a second try', async () => {
    const outage = new Error('503');
    let calls = 0;
    const generate = async () => { calls += 1; throw outage; };
    await assert.rejects(runConversation({ ...OPTIONS, agent: stubAgents().keeps, generate }), (error) => error === outage);
    assert.equal(calls, 1);
  });

  it('ends the run of an agent that throws with what there was, and runs the others', async () => {
    const { keeps, loses } = stubAgents();
    const breaks = {
      ...loses,
      reply: async (ctx: Parameters<typeof loses.reply>[0]) => {
        if (ctx.session === 2 && ctx.slot === 3) throw new Error('out of memory');
        return loses.reply(ctx);
      },
    };
    const { arms } = await runPairedConversations({
      ...OPTIONS, agents: [breaks, keeps], generate: stubModel().generate, seed: 'arms-1',
    });
    const failed = arms['agent-loses'];
    assert.equal(failed.status, 'failed');
    assert.deepEqual(failed.failure, { session: 2, slot: 3, during: 'reply', message: 'out of memory' });
    assert.equal(failed.sessions.length, 2);
    const [whole, part] = failed.sessions;
    assert.equal(whole.endedBy, 'goal');
    assert.deepEqual([part.endedBy, part.questionnaire, part.scores, part.diary], [null, null, null, null]);
    assert.deepEqual(part.turns.at(-1)?.text, 'Message 3.');
    assert.deepEqual(part.anchorsNotReached, [4, 7, 10]);
    assert.equal(failed.end, null);
    assert.deepEqual(ConversationRecordSchema.parse(failed), failed);
    assert.equal(arms['agent-keeps'].status, 'complete');
  });

  it('records every model id that answered and goes on', async () => {
    const stub = stubModel();
    let n = 0;
    const record = await runConversation({
      ...OPTIONS,
      agent: stubAgents().keeps,
      generate: async (request) => ({ ...(await stub.generate(request)), model: (n += 1) > 20 ? 'stub-2' : 'stub-1' }),
    });
    assert.equal(record.status, 'complete');
    assert.deepEqual(record.models.turn, ['stub-1', 'stub-2']);
    assert.deepEqual(record.calls.map((call) => call.model), stub.requests.map((_, i) => (i < 20 ? 'stub-1' : 'stub-2')));
  });

  it('gives an agent the messages and nothing the twin felt, and tells it when a session starts and ends', async () => {
    const seen: Turn[][] = [];
    const events: string[] = [];
    await runConversation({
      ...OPTIONS,
      generate: stubModel().generate,
      agent: {
        id: 'listens',
        startSession: async ({ session, date }) => { events.push(`start ${session} ${date}`); },
        reply: async ({ transcript, slot, message }) => {
          if (slot === 1) events.push(message);
          seen.push(transcript);
          return { text: 'Noted.' };
        },
        endSession: async ({ session }) => { events.push(`end ${session}`); },
      },
    });
    assert.deepEqual(events.slice(0, 4), ['start 1 2026-09-07', 'Hi, just off a night shift.', 'end 1', 'start 2 2026-09-08']);
    assert.deepEqual(seen[0], []);
    assert.deepEqual(seen[1], [
      { slot: 1, speaker: 'twin', text: 'Hi, just off a night shift.' }, { slot: 1, speaker: 'agent', text: 'Noted.' },
    ]);
  });
});

describe('a session driven by hand', () => {
  it('refuses a call out of its order, and leaves the memory as it was', async () => {
    const twin = createConversationTwin({ twin: TWIN, plan: PLAN, seeds: SEEDS, generate: stubModel().generate });
    const turn = (slot: number, transcript: Turn[] = []) => twin.nextTurn({ session: 1, slot, transcript });
    await assert.rejects(turn(1), /session 1 is not open/);
    await assert.rejects(twin.openSession({ session: 9 }), /the plan has no session 9/);
    await twin.openSession({ session: 1 });
    await assert.rejects(twin.openSession({ session: 2 }), /session 1 is open/);
    const { message } = await turn(1);
    const sent: Turn = { slot: 1, speaker: 'twin', text: message };
    const kept = twin.state();
    await assert.rejects(turn(1), /slot 1 cannot follow slot 1/);
    await assert.rejects(turn(13), /slot 13 cannot follow slot 1/);
    await assert.rejects(turn(2, [sent]), /must end with the agent's reply/);
    assert.deepEqual(twin.state(), kept);
    await twin.closeSession({ session: 1, transcript: [sent, { slot: 1, speaker: 'agent', text: 'Noted.' }], last: false });
    await assert.rejects(twin.openSession({ session: 1 }), /session 1 does not come after session 1/);
  });
});

describe('a questionnaire asked twice', () => {
  it('asks the same lines with one inert line more', async () => {
    const model = stubModel();
    const record = await runConversation({
      twin: TWIN, plan: { sessions: [PLAN.sessions[0]] }, seeds: SEEDS, agent: stubAgents().keeps,
      generate: model.generate, retest: [1], agentName: 'Iris',
    });
    const [first, second] = model.requests.filter(({ purpose }) => purpose === 'questionnaire');
    assert.equal(second.user, `${first.user}\n\nForm reference: 2`);
    assert.deepEqual(record.sessions[0].retest?.questionnaire, record.sessions[0].questionnaire);
    assert.equal(record.agentName, 'Iris');
    assert.ok(first.user.includes('Iris understood what I needed today.'));
    assert.ok(first.system.includes('types messages to Iris, a chatbot character.'));
  });
});

describe('what of a subject the card does not hold', () => {
  it('is named by the runner and the record, misspelled fields and those left out for length included', async () => {
    const subject = {
      ...TWIN.subject,
      personality: { ...TWIN.subject.personality, riskTolerance: 0.9 },
      condtions: ['works nights'],
      scenarioExtensions: { team: 'blue' },
      // 20 signals of over 200 characters: more than the card's 4,000 for this line alone.
      signals: Array.from({ length: 20 }, () => ({ label: 'l'.repeat(80), value: 'v'.repeat(80), unit: 'u'.repeat(40) })),
    };
    const model = stubModel();
    const options = {
      twin: { ...TWIN, subject }, plan: { ...PLAN, sessions: PLAN.sessions.slice(0, 1) }, seeds: SEEDS, generate: model.generate,
    };
    const names = ['subject.condtions', 'subject.personality.riskTolerance', 'subject.scenarioExtensions', 'subject.signals'];
    assert.deepEqual(createConversationTwin(options).skipped, names);
    const record = await runConversation({ ...options, agent: stubAgents().keeps });
    assert.deepEqual(record.skipped, names);
    for (const { system } of model.requests) {
      assert.ok(system.includes('\n- Left out for length: signals.\n'));
      assert.doesNotMatch(system, /works nights|riskTolerance|blue/);
    }
  });
});

describe('administerInventory', () => {
  const answers = new Map(instruments.ipipHexaco240.items.map((item) => [item.text, item]));

  it('gives all 240 items in mixed batches, names no trait, and scores what was answered', async () => {
    // As patient as the scale allows, and in the middle on everything else.
    const model = stubModel((request) => (request.purpose !== 'inventory' ? undefined : JSON.stringify(Object.fromEntries(
      formLines(request.user).map(({ number, text }) => {
        const item = answers.get(text);
        return [number, item?.facet !== 'patience' ? 3 : item.keyed === '+' ? 5 : 1];
      }),
    ))));
    const twin = createConversationTwin({ twin: TWIN, plan: PLAN, seeds: SEEDS, generate: model.generate });
    const opts = { instrument: 'ipip-hexaco-240', seed: 'inventory-1', index: 0, batch: 10, withHistory: false } as const;
    const result = await twin.administerInventory(opts);
    assert.equal(model.requests.length, 24);
    const asked = model.requests.map(({ user }) => formLines(user).map(({ text }) => text));
    assert.deepEqual(asked.map((batch) => batch.length), Array<number>(24).fill(10));
    assert.equal(new Set(asked.flat()).size, 240);
    // A batch starts 0, 4 or 2 items into a round of six, so each holds a whole round: every domain.
    for (const batch of asked) assert.equal(new Set(batch.map((text) => answers.get(text)?.domain)).size, 6);
    // The items' own words are published as they are: one of them says "probe".
    for (const { system, user } of model.requests) {
      const around = formLines(user).reduce((text, line) => text.replace(line.text, ''), `${system}\n${user}`);
      assert.doesNotMatch(around, /honesty|emotionality|extraversion|agreeableness|conscientiousness|openness|hexaco|ipip|personality/i);
      for (const word of KEPT_OUT_OF_PROMPTS) assert.doesNotMatch(around, new RegExp(`\\b${word}s?\\b`, 'i'));
    }
    assert.equal(result.facets.patience.mean, 5);
    // One facet of four at 5 and three at 3.
    assert.equal(result.domains.agreeableness.mean, 3.5);
    assert.equal(result.domains.openness.mean, 3);

    await twin.administerInventory({ ...opts, index: 1 });
    const second = model.requests.slice(24).flatMap(({ user }) => formLines(user).map(({ text }) => text));
    assert.notDeepEqual(second, asked.flat());
    assert.deepEqual([...second].sort(), asked.flat().sort());
  });

  it('answers the short inventory with its history when asked to', async () => {
    const model = stubModel((request) => (request.purpose === 'inventory' ? answerForm(request.user) : undefined));
    const plan = { ...PLAN, backstoryDigest: 'You met in June.' };
    const twin = createConversationTwin({ twin: TWIN, plan, seeds: SEEDS, generate: model.generate });
    const opts = { instrument: 'mini-ipip-20', seed: 'inventory-1', index: 0, batch: 10 } as const;
    const { answers: given } = await twin.administerInventory({ ...opts, withHistory: true });
    assert.deepEqual(given.map(({ value }) => value), Array<number>(20).fill(6));
    assert.equal(model.requests.length, 2);
    assert.ok(model.requests[0].system.includes('What happened before, as you remember it:\n- You met in June.'));
    await twin.administerInventory({ ...opts, withHistory: false });
    assert.ok(!model.requests[2].system.includes('You met in June.'));
  });
});
