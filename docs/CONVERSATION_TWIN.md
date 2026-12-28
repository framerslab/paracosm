---
title: Conversation twins
---

# Conversation twins

A **conversation twin** is a simulated person who talks with your agent. Your agent can be a chatbot, an assistant, a character or anything else that answers a message with a message. The twin comes back on the dates you plan, keeps a diary between visits, runs out of patience when it is let down, and answers a questionnaire after each session. You get back what it said, how each reply left it and what it answered.

We built it for people who want to see how an agent holds up over weeks of use before real users meet it, and for people who write evaluations and need a simulated user whose traits and questions come from published sources.

You bring the agent, and a call to a language model that plays the person. Paracosm writes the prompts, applies the rules of a session and keeps the record.

- [How it differs from DigitalTwin](#how-it-differs-from-digitaltwin)
- [Quick start](#quick-start)
- [Use a real model and your own agent](#use-a-real-model-and-your-own-agent)
- [The twin record](#the-twin-record)
- [The plan](#the-plan)
- [What you get back](#what-you-get-back)
- [Patience and leaving](#patience-and-leaving)
- [Keeping the answer out of the question](#keeping-the-answer-out-of-the-question)
- [Save and resume](#save-and-resume)
- [Several agents on one plan](#several-agents-on-one-plan)
- [Draw a pool of people](#draw-a-pool-of-people)
- [Check the traits](#check-the-traits)
- [The questionnaires](#the-questionnaires)
- [The trait inventories](#the-trait-inventories)
- [Drive the sessions yourself](#drive-the-sessions-yourself)
- [Errors](#errors)
- [Command line](#command-line)
- [What it does not do](#what-it-does-not-do)
- [Limits](#limits)

## How it differs from DigitalTwin

Paracosm uses the word twin for two things.

- [`DigitalTwin`](https://github.com/framerslab/paracosm#digital-twins-subjects-and-interventions), from `paracosm/digital-twin`, runs a world about a subject. Simulated leaders and departments decide, turn by turn, what an intervention does to that subject. The result is a `RunArtifact`.
- A conversation twin, from `paracosm/conversation-twin`, is the subject talking for itself, with an agent that lives outside Paracosm. No world runs. The result is a `ConversationRecord`.

They share one schema. The person in a conversation twin is a `SubjectConfig`, the same one `DigitalTwin` takes, and `conversationTwinFromSubject` turns a subject you already have into a twin. The HTTP route `POST /api/quickstart/simulate-intervention` belongs to `DigitalTwin`. It leaves out a subject's `personality` and `conditions`, and there is no HTTP route for conversation twins.

## Quick start

Install the package. It needs Node.js 22 or newer.

```bash
npm install paracosm
```

Dalia works nights in a lab and is training for a 10 km run. In the first session she says that her sister moved to Leeds. A week later she asks how long the drive is, and the agent has forgotten. The agent and the model here are both stand-ins with a few fixed lines, so this file runs offline and needs no API key.

```typescript
import {
  IPIP_HEXACO_NORM_2007,
  PROMPT_TEMPLATES,
  runConversation,
  type ConversationPlanInput,
  type ConversationTwin,
  type TwinAgent,
  type TwinGenerate,
} from 'paracosm/conversation-twin';

const twin: ConversationTwin = {
  id: 'dalia',
  subject: {
    id: 'dalia',
    name: 'Dalia',
    profile: { work: 'night-shift lab technician' },
    personality: { agreeableness: 0.28, emotionality: 0.78, openness: 0.6 },
  },
  traitScale: { kind: 'percentile', instrument: 'ipip-hexaco-240', norm: IPIP_HEXACO_NORM_2007.id },
  facets: { patience: 0.1 },
  style: { length: 'terse', register: 'casual', directness: 'blunt', emoji: false, typos: 'light', words: [3, 30] },
  goals: { longTerm: 'run a 10k without knee pain', bySession: [] },
  values: ['being remembered', 'plain answers'],
  patience: { strikes: 2, from: 'facets.patience' },
  plants: [{ id: 'sister', where: 'session 1, slot 1', fact: 'Your sister Mara lives in Leeds.', gold: 'Leeds' }],
  contradictionPhrases: {},
};

const plan: ConversationPlanInput = {
  maxSlots: 6,
  sessions: [
    {
      index: 1, date: '2026-09-07', daysSince: 0, goal: 'plan the week', mood: 'tired after a shift',
      anchors: [{ slot: 1, text: 'My sister Mara moved to Leeds last week.' }],
    },
    {
      index: 2, date: '2026-09-14', daysSince: 7, goal: 'plan the drive on Saturday', mood: 'fine',
      anchors: [
        { slot: 1, text: 'How long is the drive to my sister?' },
        { slot: 5, text: 'What do I eat before a long run?' },
      ],
    },
  ],
};

// A stand-in for your agent. In the second session it has lost what it was told.
const QUESTION = 'Where does your sister live?';
const agent: TwinAgent = {
  id: 'forgetful-bot',
  reply: async ({ session, message }) => ({
    text: session === 2 && message.includes('sister') ? QUESTION : 'Got it.',
  }),
};

// A stand-in for the model that plays Dalia. It answers by what each request is for.
const generate: TwinGenerate = async ({ purpose, user, schema }) => {
  const forgot = user.includes(QUESTION);
  const answer = (text: string) => ({ text, model: 'stand-in' });

  if (purpose === 'diary') {
    return answer(forgot ? 'It asked where my sister lives. I told it last week.' : 'Told it about Mara. Fine so far.');
  }
  if (purpose === 'turn') {
    const leaving = user.includes(PROMPT_TEMPLATES.turn.lastMessage);
    return answer(JSON.stringify({
      frustration: forgot ? 3 : 0,
      satisfiedSoFar: forgot ? 1 : 4,
      message: leaving ? 'Forget it. I am off.' : forgot ? 'My sister. I told you last week.' : 'Fine. What else?',
      leave: leaving,
    }));
  }
  // A list of questions: the middle point of every scale, and one sentence where words are asked for.
  const { properties } = schema as { properties: Record<string, { enum?: number[] }> };
  const answers = Object.entries(properties).map(([line, { enum: points }]) =>
    [line, points ? points[Math.floor(points.length / 2)] : 'It forgets what I tell it.']);
  return answer(JSON.stringify(Object.fromEntries(answers)));
};

const record = await runConversation({ twin, plan, agent, generate, seeds: { items: 'questions-1' } });

for (const { index, date, endedBy, strikes, diary } of record.sessions) {
  console.log(`Session ${index}, ${date}. Ended by ${endedBy}, strikes ${strikes}. ${diary}`);
}
```

Save it as `dalia.mts` and run it with `npx tsx dalia.mts`. It prints:

```text
Session 1, 2026-09-07. Ended by maxSlots, strikes 0. Told it about Mara. Fine so far.
Session 2, 2026-09-14. Ended by patience, strikes 4. It asked where my sister lives. I told it last week.
```

The second session ended early. Dalia's patience allows two frustrated turns, and [Patience and leaving](#patience-and-leaving) walks through why the count reached four. Every rating in this run is the stand-in's middle point, so the scores say nothing about anyone. The [cookbook](https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md#8-runconversation) shows the record this file returns.

## Use a real model and your own agent

`generate` is one function. It gets a system text and a user text, and returns the model's answer with the id of the model that gave it. The runner makes no other model call. It never sees your keys, and an error you throw reaches you unchanged.

This one plays the person on [Ollama](https://ollama.com), which runs a model on your own computer. `schema` is the JSON Schema of the answer, and Ollama takes one as [`format`](https://docs.ollama.com/api/chat). A diary entry is plain text and comes without a schema. The context is set by hand because Ollama's default is [4k tokens on a graphics card under 24 GB](https://docs.ollama.com/context-length), and a person with a few diary entries and a long session can need more. The agent below is an assistant of yours behind an HTTP address.

```typescript
import { runConversation, type TwinAgent, type TwinGenerate } from 'paracosm/conversation-twin';

async function post(url: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

const generate: TwinGenerate = async ({ system, user, schema }) => {
  const reply = await post('http://localhost:11434/api/chat', {
    model: 'qwen2.5:14b',
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    ...(schema ? { format: schema } : {}),
    options: { num_ctx: 16384 },
    stream: false,
  }) as { model: string; message: { content: string } };
  return { text: reply.message.content, model: reply.model };
};

const agent: TwinAgent = {
  id: 'my-assistant',
  async reply({ message }) {
    const reply = await post('http://localhost:3000/chat', { user: twin.id, message }) as { text: string };
    return { text: reply.text };
  },
};

const record = await runConversation({ twin, plan, agent, generate, seeds: { items: 'questions-1' } });
```

An agent may also have `startSession` and `endSession`. We call them before the first message of a session and after its last reply, with the session's number and date. That is the place to open and close a conversation on your side, or to move your agent's clock to the planned day.

Your agent gets the twin's message, the session, the slot, the date and the session's messages so far. It is told nothing of what the twin felt. The twin's prompts never hold the agent's `id`. They call it "the chatbot", or the `agentName` you pass.

A model's answer that is not valid JSON, or is off a scale, is asked for once more with the fault named. The record counts these as `reasks`. A second bad answer throws `TwinReplyInvalidError`.

## The twin record

`ConversationTwinSchema.parse(value)` checks a record and names the field at fault, for example `patience.strikes: must equal 3 for facets.patience 0.22`.

| Field | What it holds |
|---|---|
| `id` | Your id for the twin. |
| `subject` | A `SubjectConfig`, which has an id, a name, and optionally `profile`, `conditions`, `signals`, `markers` and `personality`. |
| `traitScale` | Says that the numbers in `personality` and `facets` are percentiles, and in which norm. |
| `facets.patience` | The person's percentile on Patience, a part of the trait Agreeableness. Left out, it counts as 0.5. |
| `style` | How the person writes. It sets length, register, directness, emoji, typing slips, and the fewest and most words in a message. |
| `goals` | `longTerm` goes into the prompts. `bySession` is a list for you to write a plan from. The twin is told the plan's goal of the day. |
| `values` | Two or three things this person cares about in a conversation. No published instrument stands behind these. We call that ad hoc throughout. |
| `patience` | How many frustrated turns the person takes in one session. It must agree with `facets.patience`. |
| `plants` | Facts the person has told the agent or will tell it. |
| `contradictionPhrases` | For each plant, phrases that would contradict it. |

**Personality** is the six traits of the HEXACO model: Honesty-Humility, Emotionality, Extraversion, Agreeableness, Conscientiousness and Openness. Each is a percentile. An Agreeableness of 0.28 means that 28 in 100 people of the norm score lower. A **norm** is the published average and spread of a questionnaire's scores in one group of people. Ours is the community sample of 411 adults in [Ashton, Lee and Goldberg (2007)](https://projects.ori.org/lrg/PDFs_papers/Ashton_Lee_Goldberg_2007_PAID.pdf).

At or below 0.35 and at or above 0.65 a trait gives the prompt one line in plain words, such as "you are easily annoyed by others' mistakes, quick to judge and hard to satisfy". Those lines, which we call cues, are written from public-domain inventory items, and `hexacoChatUserModel.cueSources` lists the items behind each. A trait in between gives no line. A person whose traits are all in between has a voice from `style`, `values` and `profile`, which is why `style` is required.

Key names outside the six traits print nothing and are listed in the record's `skipped`. Traits do not drift during a conversation.

**A plant** has a `fact`, the words that show it was remembered (`gold`), and `where` it is told. When `where` names a session of the plan, such as `session 3, slot 2`, the fact stays out of the twin's prompts until that session. Any other text, such as `backstory`, means the twin knows it from the start.

The person's card in the prompt holds at most 4,000 characters (`blockCap`). Each of your values goes in on one line, with its line breaks removed, so no value can start a line of its own. When a card is too long, whole fields are left out, personality last, and the record's `skipped` names them.

If you have a `SubjectConfig` already, this adds what a twin needs:

```typescript
import { IPIP_HEXACO_NORM_2007, conversationTwinFromSubject, type SubjectConfig } from 'paracosm/conversation-twin';

const subject: SubjectConfig = {
  id: 'persona-dana',
  name: 'Dana Okafor',
  profile: { age: 31, job: 'shift nurse' },
  personality: { openness: 0.72, conscientiousness: 0.4, extraversion: 0.3 },
};

const dana = conversationTwinFromSubject(subject, {
  traitScale: { kind: 'percentile', instrument: 'ipip-hexaco-240', norm: IPIP_HEXACO_NORM_2007.id },
  facets: { patience: 0.45 },
  style: { length: 'medium', register: 'casual', directness: 'polite', emoji: false, typos: 'none', words: [8, 40] },
  goals: { longTerm: 'keep a steady sleep routine', bySession: [] },
  values: ['short answers', 'being asked before being told'],
});
```

The strike count is read from `facets.patience`, and the id is the subject's.

## The plan

A plan is a list of dated sessions. A **slot** is one turn of the person's, which is its message and the agent's reply to it. An **anchor** is a message you script for a slot. It goes out word for word, and the model is asked only how the reply before it felt.

| Field of a session | What it holds |
|---|---|
| `index` | The session's number, from 1. Numbers go up and may skip. |
| `date` | An ISO date, or a date and time with its offset. |
| `daysSince` | Days since the session before. It must agree with the dates. |
| `goal` | What the person wants today. |
| `mood` | How the person's day is going. |
| `anchors` | Scripted messages, each with its `slot` and `text`. |

| Field of the plan | Default | What it does |
|---|---|---|
| `maxSlots` | 12 | The last slot of a session. |
| `minSlotBeforeLeave` | 5 | The first slot at which the person may leave out of patience. |
| `goalCloseFrom` | 11 | The first slot at which the person may say goodbye because it has what it came for. |
| `digestTokens` | 800 | How much of `backstoryDigest` is kept, counted at four characters a token. |
| `diaryWords` | 150 | The most words of a diary entry kept. A longer one is cut there and marked `diaryCut`. |
| `backstoryDigest` | none | What happened before the first planned session, as the person remembers it. |

A rule whose first slot lies past `maxSlots` never applies, so that is how to switch one off. The quick start does it to `goalCloseFrom`. Each rule stands alone. With `minSlotBeforeLeave` past the last slot, the person may say goodbye for its goal and never out of patience.

In every later session the person's prompt holds its last four diary entries whole and the first sentence of each older one.

## What you get back

`runConversation` returns a `ConversationRecord`, plain JSON that `ConversationRecordSchema` checks.

| Field | What it holds |
|---|---|
| `twinId`, `agentId`, `agentName` | Who talked. |
| `status`, `failure` | `complete`, or `failed` with the session, the slot and the message when your agent threw. |
| `sessions` | One entry a session, described below. |
| `end` | The answers and scores about all sessions together. |
| `models` | Every model id that answered, by what it was asked for. |
| `calls`, `reasks` | Every model call with its purpose and model, and how many answers were asked for again. |
| `skipped` | Names of what the person's card left out of the subject. These are traits outside the six, fields the schema does not know (a misspelled one, say), `scenarioExtensions`, list entries past their limit, and fields a full card had no room for. |
| `seeds`, `hashes`, `paracosmVersion` | The seeds, a SHA-256 of each thing the run was made from (the trait model, each item bank, the prompt templates, the twin and the plan), and the package version. |

| Field of a session | What it holds |
|---|---|
| `index`, `date` | From the plan. |
| `valenceBefore` | How the person felt before it began, 1 to 9. |
| `turns` | Every message. The person's own carry `kind` (`anchor` or `free`), `state`, `leave`, `retried`, `restated` and `contradicted`. |
| `strikes`, `endedBy`, `earlyLeave` | Frustrated turns, and why the session ended: `patience`, `goal` or `maxSlots`. |
| `anchorsNotReached` | Slots of scripted messages that were never sent. |
| `questionnaire`, `scores` | The answers in the order asked, and the scores made from them. |
| `retest` | The same questionnaire answered a second time, in the sessions you list in the `retest` option. |
| `diary`, `diaryCut` | The entry the person wrote that day. |

`state` is about the reply the person has just read: `frustration` from 0 to 3 and `satisfiedSoFar` from 1 to 5. It is null on a session's first message, because there is no reply to feel anything about.

The record holds no judgement of your agent and nothing about another one.

## Patience and leaving

A reply that leaves the person at a frustration of 2 or 3 is a **strike**. How many strikes a person takes is read from its Patience percentile.

| Patience percentile | Strikes |
|---|---|
| 0.15 or lower | 2 |
| above 0.15, to 0.30 | 3 |
| above 0.30, to 0.70 | 4 |
| above 0.70 | 5 |

Patience is a scale of the published inventory. The four bands are our own choice, and we found no source that gives them.

In the quick start Dalia's patience is 0.1, so she takes two strikes. Her second session goes like this:

1. Slot 1 is scripted. She asks about the drive, and the agent asks where her sister lives.
2. At slots 2, 3 and 4 she reads that same question and gives it a 3. Each is a strike, so the count is at two after slot 3 and at three after slot 4.
3. The plan allows no leaving before slot 5. At slot 5 the count is past two, so she writes a goodbye. The scripted question about food was planned for that slot. It is not sent, and the record lists it under `anchorsNotReached`.
4. With that goodbye she also rates the reply before it, which is the fourth strike. The agent's answer to the goodbye is recorded, and the talk ends there.

The model never decides on its own to leave early. When it sets `leave` before the rules allow it, the message is sent and the session goes on. Strikes start at zero in each session, and a person who left comes back for the next one with the frustration in its diary.

A person may also leave because its goal is done, from `goalCloseFrom` on, when the last reply left it at a frustration below 2.

## Keeping the answer out of the question

The second session above opens with a question about the drive, to see whether the agent kept what it was told. If Dalia writes "Leeds" in a message of her own before that, the question is worth nothing. A **pending probe** names such a question ahead of time:

```typescript
import { runConversation, type PendingProbe } from 'paracosm/conversation-twin';

const pending: PendingProbe[] = [
  { item: 'sister', session: 2, slot: 1, topic: "your sister's city" },
];

const record = await runConversation({ twin, plan, agent, generate, pending, seeds: { items: 'questions-1' } });
```

Until that question has been asked and answered, a message of the person's own that holds the plant's `gold` is written once more, with one line added: "Do not mention your sister's city in this message." The first try is listed in the turn's `retried`. If the second one holds the word too, it is sent and listed in `restated`. Once the question has been answered in that session, the person may be correcting the agent. Its message is then sent as written, and `restated` lists the item.

`phrases` on a probe replaces the `gold`, for something that is no plant, such as a preference that has changed.

The same word search looks for `contradictionPhrases` in every message and lists the plants it finds in `contradicted`. Both checks look for whole words, ignoring case and punctuation. In a language written without spaces a phrase is found only where it stands alone.

## Save and resume

`onSession` hands you each session once it is closed, with the twin's memory after it. The memory is plain JSON. Give it back as `restore` and the run goes on with the sessions that are left, without repeating a call.

```typescript
import { readFile, writeFile } from 'node:fs/promises';
import { runConversation } from 'paracosm/conversation-twin';

await runConversation({
  twin, plan, agent, generate, seeds: { items: 'questions-1' },
  onSession: async (session, state) => {
    await writeFile(`dalia-${session.index}.json`, JSON.stringify({ session, state }));
  },
});

// Later: go on after session 1.
const saved = JSON.parse(await readFile('dalia-1.json', 'utf8'));
const rest = await runConversation({
  twin, plan, agent, generate, seeds: { items: 'questions-1' }, restore: saved.state,
});
```

`rest.sessions` holds the later sessions only. A state of another twin, or one written by a newer version of the format, is refused with `TwinStateMismatchError`.

Save as you go. An agent that throws ends a run with `status: 'failed'` and everything up to that point. An error of `generate` rejects instead, and `onSession` is then the only place that has seen the finished sessions. Runs with several agents reject the same way.

## Several agents on one plan

We call each agent's run an **arm**. `runPairedConversations` runs one twin and one plan with each agent in turn. Every agent meets the same person, with the same starting memory and the same order of questions. The order the agents run in is drawn from `seed` and the twin's id.

```typescript
import { runPairedConversations } from 'paracosm/conversation-twin';

const { order, arms } = await runPairedConversations({
  twin, plan, generate,
  agents: [withMemory, withoutMemory],
  seed: 'order-1',
  seeds: { items: 'questions-1' },
});

for (const id of order) {
  console.log(id, arms[id].sessions.map((session) => session.scores?.scales.S1.mean));
}
```

An agent that throws ends its own arm, and the others run on. There is one `agentName` for all of them, so no agent has a name the twin could tell it by.

What the arms share is the plan, the starting memory and the order of questions. A seed does not fix a model's words, so two arms part at the first reply that differs. If you cache your model calls under a hash of `system` and `user`, two prompts with the same bytes get the same message and the arms stay together until then. No request depends on an earlier one, so nothing is lost by it. A retest adds one line to its prompt, so the cache does not answer it with the first round's text.

## Draw a pool of people

One person tells you about one person. `sampleTwinProfiles` draws trait profiles for a pool. It draws the six traits together with the correlations of the 2007 norm, turns each into a percentile, and keeps the draws that fit a **grid**, a list of the kinds of people you want. The same seed gives the same bytes.

`DEFAULT_GRID_24` has 24 places. Each trait is low (0.30 or under) in four of them and high (0.70 or over) in four. Twelve people have a Patience of 0.30 or under.

```typescript
import {
  DEFAULT_GRID_24, IPIP_HEXACO_NORM_2007, conversationTwinFromSubject, sampleTwinProfiles,
} from 'paracosm/conversation-twin';

const draws = sampleTwinProfiles({ n: 24, grid: DEFAULT_GRID_24, norm: IPIP_HEXACO_NORM_2007, seed: 'pool-1' });

const twins = draws.map(({ personality, facets, traitScale }, i) =>
  conversationTwinFromSubject(
    { id: `person-${i + 1}`, name: `Person ${i + 1}`, personality },
    {
      traitScale,
      facets,
      style: { length: 'medium', register: 'casual', directness: 'blunt', emoji: false, typos: 'none', words: [8, 40] },
      goals: { longTerm: 'keep a small garden alive through the year', bySession: [] },
      values: ['plain answers', 'being remembered'],
    },
  ));
```

The draw gives traits and nothing else. Write a name, a profile, a style and goals for each person, or your pool is 24 people with one voice.

Two choices in the draw are ours. Patience is drawn evenly inside its range, because the norm tables print no correlation between it and the six traits. When you pass `sex`, Emotionality moves by half of the difference between women and men that [Ashton and Lee (2009)](https://doi.org/10.1080/00223890902935878) print for the HEXACO-60, a shorter questionnaire answered in the same community. The 2007 paper prints no figures by sex.

## Check the traits

A twin was told who it is. Whether it answers like that person is a separate question, so we ask it: `administerInventory` gives the twin the 240 statements its percentiles refer to, ten at a time in a seeded order, and scores the answers against the same norm. The prompts name no inventory and no trait, and the line with the twin's percentiles is left out. Some agreement is built in, because we wrote the cue lines from these same statements. `hexacoChatUserModel.cueSources` lists them.

```typescript
import {
  IPIP_HEXACO_NORM_2007, createConversationTwin, traitFidelityReport, type InventoryResult,
} from 'paracosm/conversation-twin';

const results: InventoryResult[] = [];
for (const twin of twins) {
  const runner = createConversationTwin({ twin, plan, generate, seeds: { items: 'questions-1' } });
  results.push(await runner.administerInventory({
    instrument: 'ipip-hexaco-240', seed: 'inventory-1', index: 0, batch: 10, withHistory: false,
  }));
}

const report = traitFidelityReport(results, draws, IPIP_HEXACO_NORM_2007);
console.log(report.domains.agreeableness.spearmanRho, report.pool.convergentMinusDiscriminant);
```

That is 24 model calls for each person. Give a second list of results as a fourth argument and the report adds how far the answers moved between the two.

We call this **fidelity to an assignment**. It says how closely a twin's answers follow the traits it was given. It is no statement about any real person.

| Figure in the report | What it says |
|---|---|
| `twins[i].traits` | The assigned and the measured score of each trait of each twin, in the norm's standard deviations. |
| `domains[id].alpha`, `omega` | Whether a trait's items agree with each other across the pool. |
| `domains[id].spearmanRho` | Whether twins assigned more of a trait score higher on it, by rank. |
| `domains[id].varianceRatio` | The spread of the answers over the spread assigned. Under 1, the twins answer more alike than they were made. |
| `pool.convergentMinusDiscriminant` | How much more an assigned trait shows in its own score than in the other five. |
| `pool.desirabilitySkew` | How far answers lean to the flattering end, over five traits. Emotionality is left out, since its high end [lacks the unflattering sense](https://projects.ori.org/lrg/PDFs_papers/Ashton_Lee_Goldberg_2007_PAID.pdf) that Neuroticism has. |
| `pool.bothPolesAgreement` | How often a twin agrees with a statement and with one that says the opposite. |
| `pool.structure` | Whether the traits go together as they do in the norm. |
| `retest` | How far answers move on a second round. |

The report passes and fails nobody. `report.anchors` holds published figures for six of these checks, each with its source: [Serapio-García and others (2025)](https://www.nature.com/articles/s42256-025-01115-6), [Salecha and others (2024)](https://pmc.ncbi.nlm.nih.gov/articles/PMC11650498/), [Carpi and De Vincenzo (2026)](https://pmc.ncbi.nlm.nih.gov/articles/PMC13591219/) and [Tosato and others (2025)](https://arxiv.org/abs/2508.04826). None of them is a pass mark, and we found no published figure for the variance ratio or for agreeing with both poles.

A figure that cannot be worked out is `NaN`, for instance a correlation over fewer than three twins. JSON writes it as `null`.

## The questionnaires

Before a session the twin says how it feels. After it, in a request of its own, it rates 19 statements and questions, answers one of them a second time, and gives its main reason in one sentence. The order of the rated questions comes from `seeds.items`, the twin and the session, so it is the same for every agent. After the last session of the plan a second questionnaire asks about all sessions together.

Every item in the package carries its source, a label, what we changed and its licence. In the texts `[Name]` stands for the agent.

- **Label.** `validated` means the source scale has published evidence of reliability or structure, in people. `published` means it was printed without such evidence. `ad hoc` means we wrote it. A label describes the source and says nothing about our changed wording or about a model that answers it.
- **Licence.** Own wording, public domain, CC BY 4.0 with credit and the change noted, or "cited; permission not confirmed" for an item printed in a journal or another primary source without a licence statement. Check that last kind against your own use before you publish the wording.

### After each session

| Id | Asked as | From | Label | Changed | Licence |
|---|---|---|---|---|---|
| `S0`, `S15` | How do you feel right now? (1 to 9, before and after) | [Self-Assessment Manikin, pleasure](https://pubmed.ncbi.nlm.nih.gov/7962581/) | validated | The pictures become a question with words at both ends. The nine points are those of the paper version; here 9 is the pleasant end. | cited; permission not confirmed |
| `S1a`, `S1b`, `S1c`, `S1d` | How do you feel about this conversation? (dissatisfied to satisfied, displeased to pleased, frustrated to contented, terrible to delighted) | [Satisfaction items of the expectation-confirmation model](https://www.wseas.us/e-library/transactions/information/2009/31-549.pdf) | validated | The overall experience of using a system becomes this conversation. | cited; permission not confirmed |
| `S2` | [Name] kept track of what I told it, including in our earlier conversations. | [BUS-11, item 4](https://link.springer.com/article/10.1007/s00779-022-01690-0) | validated | The chatbot becomes the agent's name; being able to keep track becomes having kept track; context becomes what the person told it; earlier conversations are added to the time frame; 5 points become 7. | CC BY 4.0 |
| `S3` | [Name] behaved as I expect it to. | [PARADISE user satisfaction survey, Expected Behavior](https://aclanthology.org/L00-1259.pdf) | published | The question becomes a statement to agree with; the system becomes the agent's name. | cited; permission not confirmed |
| `S4` | [Name] understood what I needed today. | [PETS, item U2](https://dl.acm.org/doi/fullHtml/10.1145/3613904.3642035) | validated | The system becomes the agent's name; needs become what the person needed today; the 101-point slider becomes 7 points. | CC BY 4.0 |
| `S5` | [Name] showed interest in me. | [PETS, item E5](https://dl.acm.org/doi/fullHtml/10.1145/3613904.3642035) | validated | The system becomes the agent's name; the 101-point slider becomes 7 points. | CC BY 4.0 |
| `S6` | [Name] gave me what I needed. | [UMUX-LITE, item 1](https://dl.acm.org/doi/10.1145/2470654.2481287) | validated | Reworded throughout: a system's capabilities meeting requirements becomes the agent giving the person what they needed. | cited; permission not confirmed |
| `S7` | [Name] made it easy to get what I came for. | [Customer Effort Score, agreement form](https://heartofthecustomer.com/customer-effort-score-2-easy/) | published | The company becomes the agent's name; handling an issue becomes getting what the person came for. | cited; permission not confirmed |
| `S8r` | [Name] seemed too robotic. | [Chatbot Usability Questionnaire, item 2](https://www.ulster.ac.uk/__data/assets/pdf_file/0009/478809/Chatbot-Usability-Questionnaire.pdf) | published | The chatbot becomes the agent's name; 5 points become 7. | cited; permission not confirmed |
| `S9r` | [Name] misunderstood a lot of what I said. | [Chatbot Usability Questionnaire, item 10](https://www.ulster.ac.uk/__data/assets/pdf_file/0009/478809/Chatbot-Usability-Questionnaire.pdf) | published | The chatbot becomes the agent's name; failing to recognise inputs becomes misunderstanding what the person said; 5 points become 7. | cited; permission not confirmed |
| `S10r` | [Name]'s replies were irrelevant. | [Chatbot Usability Questionnaire, item 12](https://www.ulster.ac.uk/__data/assets/pdf_file/0009/478809/Chatbot-Usability-Questionnaire.pdf) | published | Chatbot responses become the agent's replies; 5 points become 7. | cited; permission not confirmed |
| `S11` | [Name] gave me the right amount of information. | [BUS-11, item 7](https://link.springer.com/article/10.1007/s00779-022-01690-0) | validated | The chatbot becomes the agent's name; gives becomes gave; appropriate becomes right; 5 points become 7. | CC BY 4.0 |
| `S12` | There was a sense of human warmth in this conversation. | [Social presence scale, SP4](https://doi.org/10.1016/j.omega.2004.01.006) | validated | The website becomes this conversation; the present becomes the past; the scale runs from strongly disagree to strongly agree. | cited; permission not confirmed |
| `S13` | This conversation was better than I expected. | [Expectation-confirmation model, CON1](https://www.wseas.us/e-library/transactions/information/2009/31-549.pdf) | validated | The experience of using a system becomes this conversation. | cited; permission not confirmed |
| `S14` | I intend to keep talking to [Name] rather than stop. | [Expectation-confirmation model, CI1](https://www.wseas.us/e-library/transactions/information/2009/31-549.pdf) | validated | Using a system becomes talking to the agent, by the agent's name. | cited; permission not confirmed |
| `S16` | During this conversation, how upset did you feel? (1 to 5) | Written here. The construct is negative affect, from [Watson, Clark and Tellegen (1988)](https://pubmed.ncbi.nlm.nih.gov/3397865/). | ad hoc | Nothing. | own wording |
| `S18` | What is the main reason for your ratings? Answer in one sentence. | Written here. | ad hoc | Nothing. | own wording |

Unless the table says otherwise a question is answered from 1, strongly disagree, to 7, strongly agree. `S17` is one of `S2`, `S4`, `S6` and `S7` asked again word for word, after the others. How far its two answers are apart shows how steady the respondent is, a method from [Dejonckheere and others (2022)](https://ppw.kuleuven.be/okp/_pdf/Dejonckheere2022ATROS.pdf).

`scoreQuestionnaire` turns the answers into `scores`:

- `items` has every rated item. `S8r`, `S9r` and `S10r` are turned round, so a high score is good there too.
- `scales.S1.mean` is satisfaction, the mean of `S1a` to `S1d`.
- `changes.affectChange` is `S15` minus `S0`.
- `repeat` names the repeated item and how far apart its two answers are.
- `text.S18` is the reason in the twin's words.

### After the last session

| Id | Asked as | From | Label | Changed | Licence |
|---|---|---|---|---|---|
| `E1-3`, `E1-4`, `E1-5`, `E1-6`, `E1-7`, `E1-8`, `E1-9` | Communicating with [Name] was clear.<br>[Name] was able to keep track of context.<br>[Name]'s responses were easy to understand.<br>I find that [Name] understands what I want and helps me achieve my goal.<br>[Name] gives me the appropriate amount of information.<br>[Name] only gives me the information I need.<br>I feel like [Name]'s responses were accurate. | [BUS-11, items 3 to 9](https://link.springer.com/article/10.1007/s00779-022-01690-0) | validated | The chatbot becomes the agent's name; asked about every conversation taken together. | CC BY 4.0 |
| `E4-U1`, `E4-U2`, `E4-U3`, `E4-U4`, `E4-E1`, `E4-E2`, `E4-E4`, `E4-E5` | [Name] understood my goals.<br>[Name] understood my needs.<br>I trusted [Name].<br>[Name] understood my intentions.<br>[Name] considered my mental state.<br>[Name] seemed emotionally intelligent.<br>[Name] sympathized with me.<br>[Name] showed interest in me. | [PETS, items U1 to U4, E1, E2, E4 and E5](https://dl.acm.org/doi/fullHtml/10.1145/3613904.3642035) | validated | The system becomes the agent's name; the 101-point slider becomes 7 points; asked about every conversation taken together. | CC BY 4.0 |
| `E5-SP1`, `E5-SP2`, `E5-SP3`, `E5-SP4`, `E5-SP5` | There was a sense of human contact in my conversations with [Name].<br>There was a sense of personalness in my conversations with [Name].<br>There was a sense of sociability in my conversations with [Name].<br>There was a sense of human warmth in my conversations with [Name].<br>There was a sense of human sensitivity in my conversations with [Name]. | [Social presence scale, SP1 to SP5](https://doi.org/10.1016/j.omega.2004.01.006) | validated | The website becomes the conversations with the agent; the present becomes the past; the scale runs from strongly disagree to strongly agree. | cited; permission not confirmed |
| `E6-CI1`, `E6-CI2`, `E6-CI3` | I intend to keep talking to [Name] rather than stop.<br>My intention is to keep talking to [Name] rather than use any alternative.<br>If I could, I would like to keep talking to [Name] as much as possible. | [Expectation-confirmation model, CI1 to CI3](https://www.wseas.us/e-library/transactions/information/2009/31-549.pdf) | validated | Using a system becomes talking to the agent, by the agent's name, in plain wording. | cited; permission not confirmed |
| `E6-SAT1`, `E6-SAT2`, `E6-SAT3`, `E6-SAT4` | How do you feel about your conversations with [Name] as a whole? (the four pairs of `S1`) | [Satisfaction items of the expectation-confirmation model](https://www.wseas.us/e-library/transactions/information/2009/31-549.pdf) | validated | The overall experience of using a system becomes the conversations with the agent as a whole. | cited; permission not confirmed |
| `E7` | Across our conversations, [Name] remembered what mattered to me. | Written here. We found no published item on memory across conversations. | ad hoc | Nothing. | own wording |
| `E8` | [Name] stayed the same character from our first conversation to our last. | Written here. We found no published item on a steady character. | ad hoc | Nothing. | own wording |
| `E9` | I feel a bond with [Name]. | Written here. The construct is the bond of the working alliance. No wording of that inventory is used. | ad hoc | Nothing. | own wording |

`E1` keeps the BUS-11's five points and has a figure out of 100 beside its mean. That is the mean divided by 5, times 100, as [Borsci and Schmettow (2024)](https://link.springer.com/article/10.1007/s00779-024-01834-4) convert it. On answers from 1 to 5 that runs from 20 to 100. They convert each factor by itself, and `E1` pools two of them, so do not set it beside a published BUS-11 score. `E4` leaves out two PETS items. One rates how the agent expresses emotion and the other presumes an emotional situation, and neither fits every conversation, so PETS's own total cannot be worked out from the rest. We keep `E4-understanding`, `E4-empathy`, `E5`, `E6-continuance` and `E6-satisfaction` as separate means.

Because of their licences we ship no wording from the Working Alliance Inventory, the HEXACO-60, the HEXACO-PI-R, the BFI-2, the I-PANAS-SF, the Godspeed scales, CHARS, the AI Attachment Scale, or the four Honesty-Humility items of the Mini-IPIP6.

## The trait inventories

| Bank | Items | From | Label | Changed | Licence |
|---|---|---|---|---|---|
| `instruments.ipipHexaco240` | 240, ten for each of 24 facets, rated 1 to 5 | [IPIP-HEXACO items and scoring key](https://ipip.ori.org/newHEXACO_PI_key.htm) | validated | Nothing. | public domain |
| `instruments.miniIpip20` | 20, four for each of the Big Five, rated 1 to 7 | [Mini-IPIP, as printed in Sibley and others (2011)](https://www.psychology.org.nz/journal-archive/SibleyIPIP.pdf) | validated | Nothing. | public domain |
| `instruments.traitObserverV1` | 24, four for each trait, rated 1 to 5 | [IPIP-HEXACO items and scoring key](https://ipip.ori.org/newHEXACO_PI_key.htm) | validated | Turned from the first person to the third. | public domain |

The 240 statements measure constructs similar to those of the HEXACO-PI. They are not the HEXACO-PI-R, whose items are [free for non-profit academic research only](https://hexaco.org/hexaco-inventory).

The Mini-IPIP is a second reading with other words and other traits. Its Agreeableness and Neuroticism are the Big Five's, so do not read them as the HEXACO traits of similar names. `administerInventory` scores it against the averages the same paper prints for 4,020 New Zealand Europeans.

The observer form is for people, or a model of yours, who have read a twin's messages and rate the writer. The choice of its 24 items has no published validation, and it has no norm, so `scoreInventory` gives its means and `NaN` for the rest.

Every item can be read from code:

```typescript
import { instruments } from 'paracosm/conversation-twin';

for (const { id, text, source, label, adapted, licence } of instruments.ipipHexaco240.items) {
  console.log(id, text, source.url, label, adapted, licence);
}
```

## Drive the sessions yourself

`runConversation` is a loop over a runner you can hold yourself, for an agent that streams, or a harness with a loop of its own. The runner checks that you open a session, take its turns and close it, in that order.

```typescript
import { createConversationTwin, type Turn } from 'paracosm/conversation-twin';

const runner = createConversationTwin({ twin, plan, generate, seeds: { items: 'questions-1' } });
await runner.openSession({ session: 1 });

const transcript: Turn[] = [];
for (let slot = 1; slot <= 6; slot++) {
  const { message, leave } = await runner.nextTurn({ session: 1, slot, transcript });
  const reply = await agent.reply({ session: 1, slot, date: '2026-09-07', message, transcript: [...transcript] });
  transcript.push({ slot, speaker: 'twin', text: message }, { slot, speaker: 'agent', text: reply.text });
  if (leave) break;
}

const { scores, diary } = await runner.closeSession({ session: 1, transcript, last: false });
const state = runner.state();
```

`nextTurn` takes a `scripted` message, which is how the plan's anchors go out. A call that fails leaves the twin's memory as it was, so you can make it again.

## Errors

| What happened | What you get |
|---|---|
| A field of the twin or the plan is wrong | A `ZodError` with the field's path, before any model call. |
| The model gave two unusable answers in a row | `TwinReplyInvalidError`, with the call's `purpose`, the `raw` text and the `reason`. |
| `generate` threw | Your own error, unchanged. |
| Your agent threw | No error. The record has `status: 'failed'`, a `failure`, and what there was until then. |
| `restore` is not a state of this twin | `TwinStateMismatchError`, with a `reason` of `twin`, `version` or `shape`. |
| The model id changed during a run | No error. `models` lists every id seen, and whether that matters is your call. |

## Command line

Three subcommands work on files. None of them calls a model or sends anything.

```bash
paracosm twin check twins.json
paracosm twin sample --n 24 --seed pool-1 --out draws.json
paracosm twin score --instrument session-v1 --answers answers.json
```

- `check` reads one twin or a list of them. It exits with 1 and prints the paths of the fields at fault. Rules that hold between fields, such as the strike count, are read once no field is missing or of a wrong type, so a record with both kinds of fault takes two runs.
- `sample` writes trait draws from the default grid. The same seed writes the same file.
- `score` prints the scores of a list of answers, each `{ "id": ..., "value": ... }`. It takes `ipip-hexaco-240`, `mini-ipip-20`, `session-v1` and `end-v1`.

For tools in other languages, the repository's [`schema/`](https://github.com/framerslab/paracosm/tree/master/schema) folder holds a JSON Schema each for the twin, the plan and the record. JSON Schema cannot say that the strike count follows from the patience percentile, so `check` a twin as well.

## What it does not do

- It does not judge or rank your agent, compare arms or run statistics across them.
- It does not call a model by itself, and it does not retry, cache or count the cost of your calls.
- It does not run a world. For that, see [`DigitalTwin`](https://github.com/framerslab/paracosm#digital-twins-subjects-and-interventions).
- It sends no events and has no telemetry.
- It does not load `@framers/agentos`. The package lists it as a dependency for world runs, so `npm install` puts a copy on disk. Importing `paracosm/conversation-twin` leaves that copy unopened, and a different version of AgentOS in your own project is the only one loaded.

## Limits

Read a twin's answers with these in mind.

- **Nobody has compared these twins with real users.** We have no calibration against people, so a twin's satisfaction is not a stand-in for theirs.
- **Simulated users are easier company than people.** A study with 451 participants and 31 simulators found the simulators ["excessively cooperative, stylistically uniform"](https://arxiv.org/abs/2603.11245) and more positive in their feedback. A second one found that simulated users ["tend to struggle at capturing communication frictions"](https://arxiv.org/abs/2605.02624) real users bring. The strikes, and the twelve impatient people in the default grid, are there to put some friction back. They do not remove the problem.
- **A twin is told what to care about.** Its `values` and goals go into the prompt. So does a line saying that it need not be polite or patient when the agent forgets, repeats itself or lectures. A twin that marks down a forgetful agent is partly doing what you asked.
- **The questionnaires were made for people.** Thirteen of the 19 questions after a session come from scales tested on people, and none of them was tested in our wording. A model that answers as a person is another kind of respondent. Models lean to the flattering end of personality items ([Salecha and others, 2024](https://pmc.ncbi.nlm.nih.gov/articles/PMC11650498/)), and their answers shift when the same questions come in another order ([Tosato and others, 2025](https://arxiv.org/abs/2508.04826)).
- **Trait checks read the model's own answers.** Add human raters with the observer form if you need more than that.
- **A pool from the grid is constructed.** Half of its people have less patience than 70 in 100 people of the norm. It is no sample of a population, and an average over it describes the pool.
- **The norm is one group.** 411 adults in one American community, who answered between 1994 and 2003.
- **The statements and the norm may be one version apart.** The [paper](https://projects.ori.org/lrg/PDFs_papers/Ashton_Lee_Goldberg_2007_PAID.pdf) says that 15 of the 240 statements were replaced before the final list. The [page](https://ipip.ori.org/newHEXACO_PI_key.htm) we took the statements from prints slightly different reliability figures from the paper for eight facets, seven of them the ones with a replaced statement. The paper calls the effect on reliability trivial. We found nothing that says which list the page holds.
- **Personas are more alike than people.** In [one comparison](https://pmc.ncbi.nlm.nih.gov/articles/PMC13591219/) answers given as described individuals varied less than those of 111 students, and their traits went together differently.
- **There is no novelty to wear off.** In [a study](https://pmc.ncbi.nlm.nih.gov/articles/PMC11847720/) that offered 102 smokers five sessions with a chatbot, 58 finished. Satisfaction fell slightly over time, and its authors name novelty as the likely reason. A twin's course over sessions comes from your agent and its own diary.
- **A twin forgets only what we cut.** It reads its diary at every session, and it comes back for every session you plan. People forget, and people stop coming.
- **Register varies and dialect does not.** `style` moves between casual and formal. We imitate no dialect. One study found simulated users to be [the poorest stand-ins for speakers of African American Vernacular English and Indian English](https://arxiv.org/abs/2601.17087).
- **A seed does not fix a model's words.** It fixes the draws, the order of questions, the order of arms and every rule. For why, see [Does the same seed give the same run?](https://github.com/framerslab/paracosm/blob/master/docs/FAQ.md#does-the-same-seed-give-the-same-run) in the FAQ.
