/**
 * What Watch asks of the Digital twin tab's card, which stays mounted behind
 * it: to run the same twin again, and to take the fields of a twin that was
 * opened from its record. Each ask is an event on the window, so neither
 * holds the other.
 *
 * @module paracosm/dashboard/digital-twin/twinCardAsks
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { readDraftObject, writeDraft } from '../quickstart/builder-draft';
import { twinNamesOf } from './keptTwin';
import { DEFAULT_DECIDER, TWIN_TURN_BOUNDS, deciderOf } from './twin-run';
import { arrivedTurns } from './twinTurns';
import { computeGameState } from '../../hooks/useGameState';

/** The card runs the twin its fields hold. It takes the ask by calling `preventDefault`. */
export const TWIN_AGAIN = 'paracosm:twin-again';
/** The card reads its kept draft again. */
export const TWIN_DRAFT_KEPT = 'paracosm:twin-draft-kept';
/** The field of the card that names the change, by its id. */
export const TWIN_CHANGE_FIELD = 'twin-change-name';

/** Asks the card to run its twin again; false when no card took the ask, or its fields hold no twin it can run. */
export function askTwinAgain(): boolean {
  return !window.dispatchEvent(new Event(TWIN_AGAIN, { cancelable: true }));
}

const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

/** The example whose subject and change carry more than the card's fields hold (its markers and risks), by their two ids. */
const EXAMPLES: Readonly<Record<string, string>> = { 'persona-dana three-step-setup': 'person' };

/** The card's fields as a twin's record states them, in the shape the card keeps its draft. */
export function twinDraftOf(artifact: RunArtifact): Record<string, unknown> {
  const subject = (artifact.subject ?? {}) as Record<string, unknown>;
  const change = (artifact.intervention ?? {}) as Record<string, unknown>;
  const { description, ...profile } = isRecord(subject.profile) ? subject.profile : {};
  const duration = isRecord(change.duration) ? change.duration : {};
  const adherence = isRecord(change.adherenceProfile) ? change.adherenceProfile.expected : undefined;
  const scenario = artifact.metadata?.scenario as { id?: unknown; name?: unknown } | undefined;
  const internal = (artifact.scenarioExtensions as { paracosmInternal?: { leader?: unknown } } | null | undefined)?.paracosmInternal;
  const decider = deciderOf(internal?.leader);
  const turns = arrivedTurns(computeGameState([], true), artifact).length;
  return {
    subject: {
      id: text(subject.id),
      name: text(subject.name),
      description: text(description),
      profileJson: JSON.stringify(profile, null, 2),
    },
    intervention: {
      id: text(change.id),
      name: text(change.name),
      description: text(change.description),
      durationValue: text(duration.value),
      durationUnit: text(duration.unit) || 'weeks',
      adherence: text(adherence),
    },
    signalsJson: JSON.stringify(Array.isArray(subject.signals) ? subject.signals : [], null, 2),
    activePreset: EXAMPLES[`${text(subject.id)} ${text(change.id)}`] ?? null,
    run: {
      world: text(scenario?.id) ? { id: text(scenario?.id), name: text(scenario?.name) || text(scenario?.id) } : null,
      decider: decider && decider.name !== DEFAULT_DECIDER ? decider : null,
      ...(turns >= TWIN_TURN_BOUNDS.min && turns <= TWIN_TURN_BOUNDS.max ? { turns: String(turns) } : {}),
    },
  };
}

/** What became of a twin's fields when the card was opened on it. */
export type TwinFieldsOffered =
  /** The card holds the twin's fields. */
  | 'held'
  /** The card holds a twin the visitor wrote, which stays as it is. */
  | 'others';

/**
 * Gives the card the fields of the twin on Watch, for a change of one of
 * them. A card with no draft takes them from the twin's record; one that
 * holds this twin keeps the fields the visitor left there, and one that
 * holds another keeps that one: nothing a visitor wrote is replaced.
 */
export function offerTwinFields(artifact: RunArtifact): TwinFieldsOffered {
  const held = readDraftObject('twin');
  if (held) {
    const names = twinNamesOf(artifact);
    const subject = isRecord(held.subject) ? text(held.subject.name).trim() : '';
    const change = isRecord(held.intervention) ? text(held.intervention.name).trim() : '';
    // A run with no change is of the subject alone: the change is what the visitor goes back to name.
    return names !== null && names.subject === subject && (names.intervention === null || names.intervention === change) ? 'held' : 'others';
  }
  writeDraft('twin', JSON.stringify(twinDraftOf(artifact)));
  window.dispatchEvent(new Event(TWIN_DRAFT_KEPT));
  return 'held';
}
