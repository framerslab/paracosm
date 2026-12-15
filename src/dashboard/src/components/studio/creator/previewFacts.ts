/**
 * What the creator's preview draws of a scenario file, read with Run's own
 * rules: the title, the brief Run shows under it (the tagline, else the
 * summary), the figures line from the file's own numbers, and the key
 * people the colony starts with, each with the part of the file it comes
 * from, so a press on it can go there.
 *
 * The preview draws the last version with no problems, so every part a
 * run needs is there; a file that has never been without a problem (Blank)
 * draws what it holds, and its empty figures say so.
 *
 * @module paracosm/dashboard/studio/creator/previewFacts
 */
import type { ScenarioClientPayload } from '../../../hooks/useScenario.js';
import { figureParts, scenarioFigures, type LaunchScenario } from '../../quickstart/first-screen/effectiveLaunch.js';
import { SCENARIO_SOURCE_LIMITS } from '../../../../../engine/schema/scenario-source.js';
import type { JsonPath } from './jsonLines.js';

/** The preview's heading, and the name of its region. */
export const PREVIEW_HEADING = 'On Run this shows as';
/** The line under the heading while a problem stands. */
export const STALE_LINE = 'From the last version with no problems.';
/** The title of a scenario that has none yet. */
export const UNTITLED = 'Untitled scenario';
/** The figures line of a scenario that names no people, departments or turns. */
export const EMPTY_FIGURES = '0 people · 0 departments · 0 turns';
/** The key under a brief Run cuts. */
export const READ_WHOLE_BRIEF = 'Read the whole brief';
/** The run's end word on the turn track: the creator's run is a pair. */
export const TRACK_END = 'Verdict';

/** A part of the preview and the part of the file it comes from. */
export interface PreviewPart {
  words: string;
  path: JsonPath;
}

/** A key person as the preview lists them. */
export interface PreviewPerson {
  name: string;
  /** The department's name, else its id as the file writes it. */
  department: string;
  path: JsonPath;
}

/** What the preview draws of one scenario file. */
export interface PreviewFacts {
  /** The title, or null for a scenario that has none yet. */
  title: string | null;
  /** The brief Run shows under the title, or null. */
  brief: PreviewPart | null;
  /** The word for the scenario's people ("colonists"). */
  noun: string;
  /** Each figure of the figures line with its field, or null when the file names none. */
  figures: PreviewPart[] | null;
  /**
   * The turns the track draws: the file's count when a run can play it (a
   * whole number from 1 to the most turns a scenario holds), else 0, so a
   * file that has never been without a problem draws no mark for a count
   * no run takes.
   */
  turns: number;
  /** The scenario as Run's own readers take it: the figures, the demo's line and the colony. */
  launch: LaunchScenario & Pick<ScenarioClientPayload, 'presets'>;
  keyPeople: PreviewPerson[];
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function countOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * The index of the preset a run starts with, among the presets the file
 * writes as objects: the one whose id is `default`, else the first of
 * them; -1 for a file with none.
 */
export function startingPreset(presets: readonly unknown[]): number {
  const named = presets.findIndex(preset => isObject(preset) && preset.id === 'default');
  return named >= 0 ? named : presets.findIndex(isObject);
}

/** A key person's own words and figures, each of the kind the colony draws; a part of another kind is left out. */
function personOf(person: Json): Json {
  const out: Json = {};
  for (const key of ['name', 'department', 'role', 'specialization'] as const) {
    if (typeof person[key] === 'string') out[key] = person[key];
  }
  if (typeof person.age === 'number' && Number.isFinite(person.age)) out.age = person.age;
  if (typeof person.featured === 'boolean') out.featured = person.featured;
  return out;
}

/** The track's count for a file's turns: the count itself when a run can play it, else 0. */
function trackTurns(turns: number | null): number {
  return turns !== null && Number.isInteger(turns) && turns >= 1 && turns <= SCENARIO_SOURCE_LIMITS.maxTurns ? turns : 0;
}

/** Reads what the preview draws from a scenario file's parsed JSON. */
export function previewFactsOf(value: unknown): PreviewFacts {
  const file = isObject(value) ? value : {};
  const labels = isObject(file.labels) ? file.labels : {};
  const setup = isObject(file.setup) ? file.setup : {};
  const departments = (Array.isArray(file.departments) ? file.departments : []).filter(isObject);
  const presets = Array.isArray(file.presets) ? file.presets : [];

  const people = countOf(setup.defaultPopulation);
  const turns = countOf(setup.defaultTurns);
  const tagline = textOf(labels.tagline);
  const summary = textOf(labels.summary);
  const brief = tagline ? { words: tagline, path: ['labels', 'tagline'] } : summary ? { words: summary, path: ['labels', 'summary'] } : null;

  const launch = {
    id: typeof file.id === 'string' ? file.id : '',
    setup: {
      defaultTurns: turns ?? 0,
      defaultSeed: countOf(setup.defaultSeed) ?? 0,
      defaultStartTime: countOf(setup.defaultStartTime) ?? 0,
      defaultPopulation: people ?? undefined,
      maxEventsPerTurn: countOf(setup.maxEventsPerTurn) ?? undefined,
    },
    departments: departments.map(department => ({
      id: String(department.id ?? ''),
      label: String(department.label ?? ''),
      role: String(department.role ?? ''),
      icon: String(department.icon ?? ''),
    })),
    // The preview draws a file as it reads, problems or not, so the colony's
    // own reader is given presets it can read: the object presets, each with
    // the key people it writes as objects and no other.
    presets: presets.filter(isObject).map(preset => ({
      ...preset,
      personnel: (Array.isArray(preset.personnel) ? preset.personnel : []).filter(isObject).map(personOf),
    })) as unknown as ScenarioClientPayload['presets'],
  } as LaunchScenario & Pick<ScenarioClientPayload, 'presets'>;

  // Run's own figures from the file's own numbers, each tied to its field.
  let figures: PreviewPart[] | null = null;
  if (people !== null || turns !== null || departments.length > 0) {
    const run = scenarioFigures(launch);
    const words = figureParts(run);
    const paths: JsonPath[] = [
      ['setup', 'defaultPopulation'],
      ...(run.departments === undefined ? [] : [['departments'] as JsonPath]),
      ['setup', 'defaultTurns'],
      ['setup', 'maxEventsPerTurn'],
    ];
    figures = words.map((part, index) => ({ words: part, path: paths[index] }));
  }

  const presetIndex = startingPreset(presets);
  const preset = presetIndex >= 0 ? presets[presetIndex] as Json : {};
  const labelOf = new Map(departments.map(department => [String(department.id ?? ''), textOf(department.label)]));
  const keyPeople: PreviewPerson[] = (Array.isArray(preset.personnel) ? preset.personnel : [])
    .map((person, index) => ({ person, index }))
    .filter((entry): entry is { person: Json; index: number } => isObject(entry.person))
    .map(({ person, index }) => {
      const department = typeof person.department === 'string' ? person.department : '';
      return {
        name: textOf(person.name) ?? `Key person ${index + 1}`,
        department: labelOf.get(department) ?? department,
        path: ['presets', presetIndex, 'personnel', index],
      };
    });

  return {
    title: textOf(labels.name),
    brief,
    noun: textOf(labels.populationNoun) ?? 'people',
    figures,
    turns: trackTurns(turns),
    launch,
    keyPeople,
  };
}

/**
 * Where a key person the preview lists stands in the file as it reads now.
 * The preview draws the last version with no problems, so while a problem
 * stands its people are an earlier version's: the person at `path` may
 * have moved or left since. Their place is `path` while the file still
 * holds their name there, else the one place in the same list that holds
 * the name, else the list itself.
 */
export function personPathNow(value: unknown, path: JsonPath, name: string): JsonPath {
  const list = path.slice(0, -1);
  let at: unknown = value;
  for (const key of list) at = isObject(at) || Array.isArray(at) ? (at as Record<string | number, unknown>)[key] : undefined;
  if (!Array.isArray(at)) return list;
  const named = (entry: unknown) => isObject(entry) && entry.name === name;
  const index = path[path.length - 1];
  if (typeof index === 'number' && named(at[index])) return path;
  const places = at.flatMap((entry, n) => (named(entry) ? [n] : []));
  return places.length === 1 ? [...list, places[0]] : list;
}

/** The turn track's words for a screen reader: "6 turns, then a verdict". */
export function trackSpoken(turns: number): string {
  return `${turns} ${turns === 1 ? 'turn' : 'turns'}, then a verdict`;
}
