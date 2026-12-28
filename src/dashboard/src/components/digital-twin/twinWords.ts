/**
 * What a digital twin's view on Watch calls things: a field's key as words, a
 * profile value, the kinds of event a run writes, and the twin itself by its
 * subject and its change. DOM-free, so it runs under node:test.
 *
 * @module paracosm/dashboard/digital-twin/twinWords
 */
import type { TwinNames } from './keptTwin.js';

/** Short forms a key writes in its own case, or in none. */
const SHORT_FORMS: Readonly<Record<string, string>> = {
  a1c: 'A1c', ai: 'AI', arr: 'ARR', bmi: 'BMI', hba1c: 'HbA1c', id: 'ID', kw: 'kW', m3: 'm³',
};

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * A field's key as words: `yearsWithT2D` is "Years with T2D",
 * `spec_gaming_rate` is "Spec gaming rate". A key already written in words
 * keeps them as they are and starts with a capital.
 */
export function keyWords(key: string): string {
  const written = key.trim();
  if (/\s/.test(written)) return capital(written);
  const words = written
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z0-9])([A-Z][a-z])/g, '$1 $2')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (Object.hasOwn(SHORT_FORMS, lower)) return SHORT_FORMS[lower];
      // A word of capitals and digits (T2D, GLP1) stands as it is written.
      return /^[A-Z0-9]{2,}$/.test(word) ? word : lower;
    });
  const text = words.join(' ');
  if (!text) return key;
  return Object.hasOwn(SHORT_FORMS, words[0].toLowerCase()) ? text : capital(text);
}

const PROFILE_NUMBER_FORMAT = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

/** A subject's profile value as the view writes it. */
export function formatProfileValue(value: unknown, key: string): string {
  if (value == null) return 'not set';
  if (typeof value === 'number') {
    return Number.isInteger(value) && /year$/i.test(key) ? String(value) : PROFILE_NUMBER_FORMAT.format(value);
  }
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'string') return value;
  return JSON.stringify(value);
}

const EVENT_KINDS: Readonly<Record<string, string>> = {
  turn_start: 'Turn',
  event_start: 'Event',
  specialist_start: 'Report',
  specialist_done: 'Report',
  forge_attempt: 'Tool',
  decision_pending: 'Decision',
  decision_made: 'Decision',
  outcome: 'Outcome',
  bulletin: 'Bulletin',
  turn_done: 'Turn',
  agent_reactions: 'Reactions',
  personality_drift: 'Traits',
  promotion: 'Promotion',
  systems_snapshot: 'Snapshot',
  validation_fallback: 'Reply',
};

/** What an event is of, in one word where the view knows its type: "Turn", "Report", "Outcome". */
export function eventKind(type: string): string {
  return Object.hasOwn(EVENT_KINDS, type) ? EVENT_KINDS[type] : keyWords(type);
}

/** A twin by its subject and its change: "Maria Chen under 12-week semaglutide", or "Maria Chen with no change". The one it names where it names one alone. */
export function twinTitle(names: TwinNames | null): string {
  if (!names) return 'Digital twin';
  const { subject, intervention } = names;
  if (intervention === null) return `${subject || 'Digital twin'} with no change`;
  return subject && intervention ? `${subject} under ${intervention}` : subject || intervention || 'Digital twin';
}

/** A run's length so far, as a clock: "00:41", "12:05", "1:02:09". */
export function clockText(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const two = (value: number): string => String(value).padStart(2, '0');
  const hours = Math.floor(whole / 3600);
  const rest = `${two(Math.floor((whole % 3600) / 60))}:${two(whole % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}
