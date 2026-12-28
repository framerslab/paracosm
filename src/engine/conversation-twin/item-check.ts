/**
 * The rule every item in a bank keeps: it says where it comes from, what
 * is known of its source, what was changed and under which licence it
 * stands. The package's own banks pass it in the tests; a caller who
 * brings a bank can run it too.
 *
 * @module paracosm/engine/conversation-twin/item-check
 */

import { z } from 'zod';
import { ITEM_LABELS, ITEM_LICENCES } from './types.js';

const RatingScaleSchema = z
  .strictObject({
    kind: z.literal('rating'),
    min: z.number().int(),
    max: z.number().int(),
    anchors: z.record(z.string(), z.string().min(1)),
  })
  .superRefine((scale, ctx) => {
    if (scale.min >= scale.max) {
      ctx.addIssue({ code: 'custom', path: ['max'], message: 'must be above min' });
    }
    for (const end of [scale.min, scale.max]) {
      if (!scale.anchors[String(end)]) {
        ctx.addIssue({ code: 'custom', path: ['anchors'], message: `has no words for ${end}` });
      }
    }
  });

const TextScaleSchema = z.strictObject({
  kind: z.literal('text'),
  maxSentences: z.number().int().positive(),
});

/** An item with its credit. Fields of a trait item (domain, facet, from) pass through. */
export const ItemSchema = z
  .looseObject({
    id: z.string().min(1),
    text: z.string().min(1),
    scale: z.discriminatedUnion('kind', [RatingScaleSchema, TextScaleSchema]),
    source: z.strictObject({
      instrument: z.string().min(1),
      item: z.string().min(1).optional(),
      wording: z.string().min(1).optional(),
      citation: z.string().min(1),
      url: z.string().startsWith('https://'),
    }),
    label: z.enum(ITEM_LABELS),
    adapted: z.union([z.literal(false), z.string().min(1)]),
    licence: z.enum(ITEM_LICENCES),
    keyed: z.enum(['+', '-', 'none']),
  })
  .superRefine((item, ctx) => {
    if (item.adapted !== false && !item.source.wording) {
      ctx.addIssue({
        code: 'custom',
        path: ['source', 'wording'],
        message: 'an adapted item shows the wording it was adapted from',
      });
    }
    if ((item.label === 'ad hoc') !== (item.licence === 'own wording')) {
      ctx.addIssue({
        code: 'custom',
        path: ['label'],
        message: "'ad hoc' and the licence 'own wording' go together",
      });
    }
    if ((item.keyed === 'none') !== (item.scale.kind === 'text')) {
      ctx.addIssue({ code: 'custom', path: ['keyed'], message: "is 'none' only for an answer in words" });
    }
  });

/**
 * What is wrong with an item, one line per fault, each starting with the
 * field's path. Empty when nothing is.
 */
export function itemProblems(item: unknown): string[] {
  const parsed = ItemSchema.safeParse(item);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => `${issue.path.join('.') || 'item'}: ${issue.message}`);
}
