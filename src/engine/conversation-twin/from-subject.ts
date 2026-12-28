/**
 * A twin made from a subject that already exists.
 *
 * @module paracosm/engine/conversation-twin/from-subject
 */

import type { SubjectConfig } from '../schema/types.js';
import { DEFAULT_PATIENCE, isPercentile, strikesFromPatience } from './patience.js';
import { ConversationTwinSchema, type ConversationTwin } from './twin-schema.js';

/** What a subject lacks to be a twin, and what may be left out. */
export type ConversationTwinExtras =
  & Pick<ConversationTwin, 'traitScale' | 'style' | 'goals' | 'values'>
  & Partial<Pick<ConversationTwin, 'id' | 'facets' | 'plants' | 'contradictionPhrases'>>;

/**
 * Turn a `SubjectConfig`, such as a digital twin's, into a conversation
 * twin. The subject goes in unchanged, a field its schema does not know
 * included, so that a run can name that field in `skipped`. The id is the
 * subject's unless one is given, facts and phrases start empty, and the
 * strike count is read from `facets.patience`.
 *
 * @throws ZodError when a field a twin needs is missing or wrong, with the
 * field's path.
 */
export function conversationTwinFromSubject(subject: SubjectConfig, extras: ConversationTwinExtras): ConversationTwin {
  const facets = extras.facets ?? {};
  const patience = facets.patience ?? DEFAULT_PATIENCE;
  const twin = ConversationTwinSchema.parse({
    id: extras.id ?? subject.id,
    subject,
    traitScale: extras.traitScale,
    facets,
    style: extras.style,
    goals: extras.goals,
    values: extras.values,
    // Any count does for a percentile off the scale: the schema refuses the percentile.
    patience: { strikes: isPercentile(patience) ? strikesFromPatience(patience) : 2, from: 'facets.patience' },
    plants: extras.plants ?? [],
    contradictionPhrases: extras.contradictionPhrases ?? {},
  });
  return { ...twin, subject };
}
