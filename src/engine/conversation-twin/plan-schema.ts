/**
 * The plan of a conversation: its dated sessions and the limits each keeps.
 *
 * @module paracosm/engine/conversation-twin/plan-schema
 */

import { z } from 'zod';

/** A message sent word for word at a fixed slot. */
const AnchorSchema = z.strictObject({
  /** The person's turn it takes, counted from 1. */
  slot: z.number().int().min(1),
  text: z.string().min(1),
});

/** One dated session. */
const SessionSchema = z.strictObject({
  /** The session's number. */
  index: z.number().int().min(1),
  /** ISO 8601: a date, or a date and time with its offset. */
  date: z.union([z.iso.date(), z.iso.datetime({ offset: true })]),
  /** Days since the session before it; for the first, since whatever came before the plan. */
  daysSince: z.number().int().min(0),
  /** What the person wants today. */
  goal: z.string().min(1),
  /** How the person's day is going. */
  mood: z.string().min(1),
  anchors: z.array(AnchorSchema).optional(),
});

/** Whether two dates both carry a time and the second is not the later one. Two bare dates of one day say nothing of their order. */
function notAfter(from: string, to: string): boolean {
  return from.includes('T') && to.includes('T') && Date.parse(to) <= Date.parse(from);
}

/** Whole days from one session's calendar date to another's. */
function daysBetween(from: string, to: string): number {
  const day = (date: string) => Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  return Math.round((day(to) - day(from)) / 86_400_000);
}

/**
 * The plan every arm of a conversation keeps to. Sessions are in order:
 * numbers and dates go up, and `daysSince` agrees with the dates, since the
 * twin is told both. A number may be passed over, so a plan can hold a part
 * of a longer one under the numbers it has there.
 *
 * The limits have defaults and may be left out. A rule whose first slot lies
 * beyond `maxSlots` never applies, which is how to switch it off.
 */
export const ConversationPlanSchema = z
  .strictObject({
    sessions: z.array(SessionSchema).min(1),
    /** The last slot of a session. */
    maxSlots: z.number().int().min(1).default(12),
    /** The first slot at which a twin may leave because its patience is used up. */
    minSlotBeforeLeave: z.number().int().min(1).default(5),
    /** The first slot at which a twin may close because its goal is done. */
    goalCloseFrom: z.number().int().min(1).default(11),
    /** The most the twin's digest of earlier sessions may hold, in tokens. */
    digestTokens: z.number().int().min(1).default(800),
    /** The most words in a diary entry. */
    diaryWords: z.number().int().min(1).default(150),
    /** What happened before the first planned session, as the person knows it. */
    backstoryDigest: z.string().optional(),
  })
  .superRefine((plan, ctx) => {
    plan.sessions.forEach((session, i) => {
      const refuse = (path: (string | number)[], message: string) =>
        ctx.addIssue({ code: 'custom', path: ['sessions', i, ...path], message });
      const before = plan.sessions[i - 1];
      if (before) {
        if (session.index <= before.index) refuse(['index'], `must be above ${before.index}, the session before it`);
        const days = daysBetween(before.date, session.date);
        if (days < 0) refuse(['date'], `is before ${before.date}, the session before it`);
        else if (notAfter(before.date, session.date)) refuse(['date'], `is not after ${before.date}, the session before it`);
        else if (session.daysSince !== days) {
          refuse(['daysSince'], `must equal ${days}, the days from ${before.date} to ${session.date}`);
        }
      }
      const slots = new Set<number>();
      session.anchors?.forEach((anchor, j) => {
        if (anchor.slot > plan.maxSlots) refuse(['anchors', j, 'slot'], `must be at most ${plan.maxSlots}, the last slot`);
        if (slots.has(anchor.slot)) refuse(['anchors', j, 'slot'], `slot ${anchor.slot} has an anchor already`);
        slots.add(anchor.slot);
      });
    });
  });

/** A plan with its defaults filled in. */
export type ConversationPlan = z.infer<typeof ConversationPlanSchema>;

/** A plan as a caller writes it: the limits may be left out. */
export type ConversationPlanInput = z.input<typeof ConversationPlanSchema>;

/** One dated session of a plan. */
export type ConversationPlanSession = ConversationPlan['sessions'][number];
