/**
 * A `SubjectConfig` read into the lines of a persona block. Reads only the
 * schema's fields and never validates: a value of another shape is left out
 * and named.
 *
 * @module paracosm/engine/persona-block/read-subject
 */

import { traitZone } from '../traits/index.js';
import {
  KEY_MAX, clip, countNote, finite, isRecord, jsonLine, recordList, stringList, textField, twoDecimals,
  type KeptList, type SkippedNames,
} from './caller-text.js';

/**
 * A line of the block that prints while it fits.
 *
 * - `profile`, `signals`, `markers`, `conditions`: the subject's fields of
 *   those names.
 * - `personality`: the six HEXACO traits, 0 to 1, with the zone words.
 * - `otherTraits`: every other number in the subject's `personality`.
 */
export type PersonaBlockField = 'profile' | 'signals' | 'markers' | 'personality' | 'otherTraits' | 'conditions';

/** One line of a section that is dropped when the block has no room for it. */
export interface PersonaBlockLine<Field extends string = string> {
  /** The name a drop order lists it by. */
  field: Field;
  /** What the left-out line calls it. */
  words: string;
  /** The whole line, as it prints. */
  text: string;
}

/** A part of the block: a heading, lines that always print and lines that print while they fit. */
export interface PersonaBlockSection<Field extends string = string> {
  /** The section's first line, which always prints. */
  heading: string;
  /** Lines that always print after the heading. */
  fixed: readonly string[];
  /** The other lines, in the order they print. */
  lines: readonly PersonaBlockLine<Field>[];
  /** What a sentence calls the section's subject. */
  label: string;
}

/** Each caller-written piece's limit, in characters. */
const LIMIT = {
  label: 120,
  condition: 120,
  signalLabel: 80,
  signalUnit: 40,
  signalText: 80,
  signalRecordedAt: 40,
  markerId: 64,
  markerCategory: 40,
  markerValue: 80,
  markerInterpretation: 160,
  profile: 2000,
} as const;

/** How many items each list keeps. */
const LIST_MAX = { signals: 20, markers: 20, conditions: 12, otherTraits: 12 } as const;

const HEXACO_KEYS = ['openness', 'conscientiousness', 'extraversion', 'agreeableness', 'emotionality', 'honestyHumility'] as const;
const HEXACO_WORDS: Record<(typeof HEXACO_KEYS)[number], string> = {
  openness: 'openness',
  conscientiousness: 'conscientiousness',
  extraversion: 'extraversion',
  agreeableness: 'agreeableness',
  emotionality: 'emotionality',
  honestyHumility: 'honesty-humility',
};

const SUBJECT_KEYS = new Set(['id', 'name', 'profile', 'signals', 'markers', 'personality', 'conditions', 'scenarioExtensions']);
const SIGNAL_KEYS = new Set(['label', 'value', 'unit', 'recordedAt']);
const MARKER_KEYS = new Set(['id', 'category', 'value', 'interpretation']);

/** One signal, its fields in the schema's order. */
function readSignal(item: Record<string, unknown>, path: string, skipped: SkippedNames): Record<string, unknown> {
  skipped.unknownKeys(item, SIGNAL_KEYS, path);
  const out: Record<string, unknown> = {};
  const label = textField(item.label, LIMIT.signalLabel, `${path}.label`, skipped);
  if (label) out.label = label;
  if (finite(item.value)) out.value = item.value;
  else if (typeof item.value === 'string') {
    const text = clip(item.value, LIMIT.signalText);
    if (text) out.value = text;
  } else if (item.value !== undefined && item.value !== null) skipped.add(`${path}.value`);
  const unit = textField(item.unit, LIMIT.signalUnit, `${path}.unit`, skipped);
  if (unit) out.unit = unit;
  const recordedAt = textField(item.recordedAt, LIMIT.signalRecordedAt, `${path}.recordedAt`, skipped);
  if (recordedAt) out.recordedAt = recordedAt;
  return out;
}

/** One marker, its fields in the schema's order. A number or a boolean value prints as JSON writes it. */
function readMarker(item: Record<string, unknown>, path: string, skipped: SkippedNames): Record<string, unknown> {
  skipped.unknownKeys(item, MARKER_KEYS, path);
  const out: Record<string, unknown> = {};
  const id = textField(item.id, LIMIT.markerId, `${path}.id`, skipped);
  if (id) out.id = id;
  const category = textField(item.category, LIMIT.markerCategory, `${path}.category`, skipped);
  if (category) out.category = category;
  if (finite(item.value) || typeof item.value === 'boolean') out.value = item.value;
  else if (typeof item.value === 'string') {
    const text = clip(item.value, LIMIT.markerValue);
    if (text) out.value = text;
  } else if (item.value !== undefined && item.value !== null) skipped.add(`${path}.value`);
  const interpretation = textField(item.interpretation, LIMIT.markerInterpretation, `${path}.interpretation`, skipped);
  if (interpretation) out.interpretation = interpretation;
  return out;
}

/** The profile as JSON on one line, cut to its limit; undefined when it is empty or JSON cannot write it. */
function readProfile(value: unknown, skipped: SkippedNames): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (!isRecord(value)) {
    skipped.add('subject.profile');
    return undefined;
  }
  let json: unknown;
  try {
    json = JSON.stringify(value);
  } catch {
    skipped.add('subject.profile');
    return undefined;
  }
  if (typeof json !== 'string' || json === '{}') return undefined;
  return `- Profile: ${clip(json, LIMIT.profile)}`;
}

/** What a block calls the line of the six HEXACO traits when its caller gives no words. */
const PERSONALITY_WORDS = 'Personality (HEXACO, 0 to 1)';

/**
 * The personality's two lines: the six HEXACO traits in their order, and
 * any other trait as JSON sorted by key. A trait whose line the block does
 * not hold is named in `skipped`.
 */
function readPersonality(
  value: unknown, fields: ReadonlySet<string>, skipped: SkippedNames, words: string,
): { personality?: string; otherTraits?: string } {
  if (value === undefined || value === null) return {};
  if (!isRecord(value)) {
    skipped.add('subject.personality');
    return {};
  }
  const onScale = (v: number) => v >= 0 && v <= 1;
  const hexaco: string[] = [];
  if (fields.has('personality')) {
    for (const key of HEXACO_KEYS) {
      const v = value[key];
      if (!finite(v) || !onScale(v)) continue;
      const zone = traitZone(v);
      hexaco.push(`${HEXACO_WORDS[key]} ${twoDecimals(v)}${zone === 'mid' ? '' : ` (${zone})`}`);
    }
  }
  const hexacoKeys = new Set<string>(HEXACO_KEYS);
  const other: Array<[string, number]> = [];
  for (const [key, v] of Object.entries(value)) {
    const name = clip(key, KEY_MAX);
    if (!finite(v)) {
      skipped.add(`subject.personality.${name}`);
      continue;
    }
    const line = hexacoKeys.has(key) && onScale(v) ? 'personality' : 'otherTraits';
    if (!fields.has(line)) skipped.add(`subject.personality.${name}`);
    else if (line === 'otherTraits') other.push([name, v]);
  }
  other.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const traits: KeptList<[string, number]> = { items: other.slice(0, LIST_MAX.otherTraits) };
  if (other.length > LIST_MAX.otherTraits) {
    traits.of = other.length;
    skipped.add(`subject.personality beyond ${LIST_MAX.otherTraits} other traits`);
  }
  return {
    ...(hexaco.length > 0 ? { personality: `- ${words}: ${hexaco.join(', ')}` } : {}),
    // Written pair by pair so a key that reads as a number keeps its sorted place.
    ...(traits.items.length > 0
      ? { otherTraits: `- Other traits: {${traits.items.map(([k, v]) => `${jsonLine(k)}:${JSON.stringify(v)}`).join(',')}}${countNote(traits, ', by key')}` }
      : {}),
  };
}

/** The heading's label: the name, then the id when both are given. */
export function headingLabel(name: string | undefined, id: string | undefined): string {
  if (name && id) return `${name} (id ${id})`;
  return name ?? id ?? 'no name given';
}

/**
 * The subject's section, or undefined when the input is no record or holds
 * nothing to print. `fields` are the lines the block may hold: a field of
 * the subject outside them is named in `skipped`. `personalityWords` is what
 * the line of the six HEXACO traits starts with.
 */
export function readSubject(
  input: unknown, fields: ReadonlySet<string>, skipped: SkippedNames, personalityWords: string = PERSONALITY_WORDS,
): PersonaBlockSection<PersonaBlockField> | undefined {
  if (input === undefined || input === null) return undefined;
  if (!isRecord(input)) {
    skipped.add('subject');
    return undefined;
  }
  const subject: Record<string, unknown> = input;
  skipped.unknownKeys(subject, SUBJECT_KEYS, 'subject');
  const id = textField(subject.id, LIMIT.label, 'subject.id', skipped);
  const name = textField(subject.name, LIMIT.label, 'subject.name', skipped);
  const lines: PersonaBlockLine<PersonaBlockField>[] = [];
  const add = (field: PersonaBlockField, words: string, text: string | undefined) => {
    if (text !== undefined) lines.push({ field, words, text });
  };
  /** The field's value when the block may hold its line; otherwise undefined, and a value there is named. */
  const wanted = (field: 'profile' | 'signals' | 'markers' | 'conditions'): unknown => {
    const value = subject[field];
    if (fields.has(field)) return value;
    if (value !== undefined && value !== null) skipped.add(`subject.${field}`);
    return undefined;
  };

  add('profile', 'profile', readProfile(wanted('profile'), skipped));
  const signals = recordList(wanted('signals'), LIST_MAX.signals, 'subject.signals', skipped, (item, path) => readSignal(item, path, skipped));
  add('signals', 'signals', signals && `- Signals: ${jsonLine(signals.items)}${countNote(signals)}`);
  const markers = recordList(wanted('markers'), LIST_MAX.markers, 'subject.markers', skipped, (item, path) => readMarker(item, path, skipped));
  add('markers', 'markers', markers && `- Markers: ${jsonLine(markers.items)}${countNote(markers)}`);
  const { personality, otherTraits } = readPersonality(subject.personality, fields, skipped, personalityWords);
  add('personality', 'personality', personality);
  add('otherTraits', 'other traits', otherTraits);
  const conditions = stringList(
    wanted('conditions'), { items: LIST_MAX.conditions, chars: LIMIT.condition }, 'subject.conditions', skipped,
  );
  add('conditions', 'conditions', conditions && `- Conditions: ${jsonLine(conditions.items)}${countNote(conditions)}`);

  if (!id && !name && lines.length === 0) return undefined;
  return {
    heading: `SUBJECT: ${headingLabel(name, id)}`,
    fixed: [],
    lines,
    label: name ?? id ?? 'the subject',
  };
}
