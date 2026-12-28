/**
 * The record of a conversation twin: a `SubjectConfig`, unchanged, and what
 * a person who converses needs beside it.
 *
 * @module paracosm/engine/conversation-twin/twin-schema
 */

import { z } from 'zod';
import { SubjectConfigSchema } from '../schema/primitives.js';
import { hexacoModel } from '../traits/hexaco.js';
import { DEFAULT_PATIENCE, isPercentile, strikesFromPatience } from './patience.js';

/** Where the numbers in `subject.personality` and `facets` come from. */
const TraitScaleSchema = z.strictObject({
  /** Each number is a percentile within the norm, never a position on the answer scale. */
  kind: z.literal('percentile'),
  instrument: z.literal('ipip-hexaco-240'),
  /** Id of the norm table, such as `IPIP_HEXACO_NORM_2007.id`. */
  norm: z.string().min(1),
  /** The draw the profile came from, for one the sampler made. */
  draw: z.strictObject({ seed: z.string(), index: z.number().int().min(0) }).optional(),
});

/** Facets given beside the domains, as percentiles within the same norm. */
const FacetsSchema = z.strictObject({
  /** The Agreeableness facet Patience. Without one the twin's patience is the norm's middle, 0.5. */
  patience: z.number().min(0).max(1).optional(),
});

/** How the person writes. A twin whose traits are all mid-range has its voice from here. */
const StyleSchema = z.strictObject({
  length: z.enum(['terse', 'medium', 'verbose']),
  register: z.enum(['casual', 'formal']),
  directness: z.enum(['blunt', 'polite']),
  emoji: z.boolean(),
  typos: z.enum(['none', 'light']),
  /** Fewest and most words in a message. */
  words: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
});

/** What the person wants from the conversations. */
const GoalsSchema = z.strictObject({
  longTerm: z.string().min(1),
  /** One goal a session, in session order, to write a plan from. The twin is told the plan's `goal` of the day. */
  bySession: z.array(z.string().min(1)),
});

/** A fact the person has told the agent or will tell it. */
const PlantSchema = z.strictObject({
  id: z.string().min(1),
  /**
   * Where it is told, in the caller's words. A text that names a session of
   * the plan, such as `session 3, slot 2`, keeps the fact out of the twin's
   * prompts until that session. Any other, such as `backstory`, is told
   * before the first.
   */
  where: z.string().min(1),
  fact: z.string().min(1),
  /** The words that show the fact was remembered. */
  gold: z.string().min(1).optional(),
});

const HEXACO_AXES = hexacoModel.axes.map((axis) => axis.id);

/**
 * A conversation twin's record.
 *
 * `subject.personality` holds the six HEXACO axes as percentiles within the
 * norm `traitScale` names, 0 to 1. An axis left out counts as mid-range. A
 * key outside the six is allowed and prints no trait cue.
 *
 * A refused record names the field, for example
 * `patience.strikes: must equal 3 for facets.patience 0.22`. Every field at
 * the top is required, so a misspelled one is refused as missing. A field the
 * schema does not know is left out of what it returns, so that a caller's own
 * file of people can hold more about each of them.
 */
export const ConversationTwinSchema = z
  .object({
    id: z.string().min(1),
    subject: SubjectConfigSchema,
    traitScale: TraitScaleSchema,
    facets: FacetsSchema,
    style: StyleSchema,
    goals: GoalsSchema,
    /** Two or three things this person cares about in a conversation. */
    values: z.array(z.string().min(1)).min(2).max(3),
    /** Must be the count {@link strikesFromPatience} gives for `facets.patience`. */
    patience: z.strictObject({
      strikes: z.literal([2, 3, 4, 5]),
      from: z.literal('facets.patience'),
    }),
    plants: z.array(PlantSchema),
    /** By plant id: phrases that would contradict the plant. */
    contradictionPhrases: z.record(z.string(), z.array(z.string().min(1))),
  })
  .superRefine((twin, ctx) => {
    const refuse = (path: (string | number)[], message: string) => ctx.addIssue({ code: 'custom', path, message });

    for (const axis of HEXACO_AXES) {
      const value = twin.subject.personality?.[axis];
      if (value !== undefined && !isPercentile(value)) {
        refuse(['subject', 'personality', axis], 'must be a percentile from 0 to 1');
      }
    }

    const { patience } = twin.facets;
    if (patience === undefined || isPercentile(patience)) {
      const strikes = strikesFromPatience(patience ?? DEFAULT_PATIENCE);
      if (twin.patience.strikes !== strikes) {
        const given = patience === undefined ? `facets.patience left out, which counts as ${DEFAULT_PATIENCE}` : `facets.patience ${patience}`;
        refuse(['patience', 'strikes'], `must equal ${strikes} for ${given}`);
      }
    }

    const [min, max] = twin.style.words;
    if (min > max) refuse(['style', 'words'], 'the fewest words are more than the most');

    const plants = new Set<string>();
    twin.plants.forEach((plant, index) => {
      if (plants.has(plant.id)) refuse(['plants', index, 'id'], `"${plant.id}" is the id of an earlier plant`);
      plants.add(plant.id);
    });
    for (const id of Object.keys(twin.contradictionPhrases)) {
      if (!plants.has(id)) refuse(['contradictionPhrases', id], 'names no plant');
    }
  });

/** A simulated person who talks with an outside agent. */
export type ConversationTwin = z.infer<typeof ConversationTwinSchema>;

/** A fact a twin has told the agent or will tell it. */
export type ConversationPlant = ConversationTwin['plants'][number];

/** How a twin writes. */
export type ConversationStyle = ConversationTwin['style'];
