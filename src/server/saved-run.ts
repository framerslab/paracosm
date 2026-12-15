/**
 * What the site's own pages show of the saved run the home page plays: the
 * FAQ's figures for what a run costs and takes, the tool its forging answer
 * shows with the judge's verdict, and the names and counts About writes
 * beside the run's fields.
 *
 * The run is the digest the dashboard's build writes beside itself
 * (`dist/landing-replay.json`, src/dashboard/vite.config.ts), the one the
 * home page loads at GET /landing-replay.json. A copy whose build holds no
 * digest, or one this file cannot read, shows none of it.
 *
 * @module paracosm/server/saved-run
 */
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

/** A tool the run forged, with the judge's verdict. */
export interface SavedRunTool {
  name: string;
  /** The department that forged it, as the run names it (`life-support`). */
  department: string;
  /** The leader whose colony forged it, and the turn. */
  leader: string;
  turn: number;
  passed: boolean;
  /** The judge's confidence, 0 to 1. */
  score: number;
  /** What it does, in its department's words; '' where the run records none. */
  about: string;
  inputs: string[];
  outputs: string[];
}

/** The figures of the saved run the pages show. */
export interface SavedRunFacts {
  scenario: string;
  leaders: [string, string];
  turns: number;
  /** What the run cost, both timelines together, in US dollars. */
  usd: number;
  llmCalls: number;
  /** From the run's start to its end, in seconds; null where the digest holds no start. */
  seconds: number | null;
  /** The year the colony both leaders take starts in, and how many people it holds. */
  start: { year: number; people: number };
  /** The last turn, its year, and how many people each leader's colony holds alive. */
  end: { turn: number; year: number; alive: [number, number] };
  /** The tool the forging answer shows: the judge's most confident approval with inputs and outputs, else the first tool. */
  tool: SavedRunTool | null;
}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => typeof value === 'string' ? value : '';
const figure = (value: unknown): number => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const texts = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : [];
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];
/** How many of a side's people are alive: each person is [name, department, alive 1 or 0, ...]. */
const aliveIn = (people: unknown): number => list(people).filter(person => Array.isArray(person) && person[2] === 1).length;

/** The figures of a digest as the dashboard's build writes it, or null when it is not one. */
export function savedRunFacts(digest: unknown): SavedRunFacts | null {
  if (!isFields(digest)) return null;
  const leaders = list(digest.leaders).map(leader => isFields(leader) ? text(leader.name) : '');
  const frames = list(digest.frames).filter(isFields);
  const start = isFields(digest.start) ? digest.start : null;
  const cost = isFields(digest.cost) ? digest.cost : null;
  if (leaders.length !== 2 || !leaders.every(Boolean) || frames.length === 0 || !start || !cost || !text(digest.scenario)) return null;
  const last = frames[frames.length - 1];
  const lastSides = list(last.sides).filter(isFields);
  if (lastSides.length !== 2) return null;

  const tools: SavedRunTool[] = [];
  for (const frame of frames) {
    list(frame.sides).forEach((side, at) => {
      if (!isFields(side)) return;
      for (const tool of list(side.tools)) {
        if (!isFields(tool) || !text(tool.name)) continue;
        tools.push({
          name: text(tool.name),
          department: text(tool.department),
          leader: leaders[at] ?? '',
          turn: figure(frame.turn),
          passed: tool.passed === true,
          score: figure(tool.score),
          about: text(tool.about),
          inputs: texts(tool.inputs),
          outputs: texts(tool.outputs),
        });
      }
    });
  }
  const shown = tools
    .filter(tool => tool.passed && tool.inputs.length > 0 && tool.outputs.length > 0)
    .reduce<SavedRunTool | null>((best, tool) => (!best || tool.score > best.score ? tool : best), null);

  const started = Date.parse(text(digest.startedAt));
  const ended = Date.parse(text(digest.completedAt));
  return {
    scenario: text(digest.scenario),
    leaders: [leaders[0], leaders[1]],
    turns: figure(digest.turns) || frames.length,
    usd: figure(cost.usd),
    llmCalls: figure(cost.llmCalls),
    seconds: Number.isFinite(started) && Number.isFinite(ended) && ended > started ? Math.round((ended - started) / 1000) : null,
    start: { year: figure(start.year), people: aliveIn(start.people) },
    end: { turn: figure(last.turn), year: figure(last.year), alive: [aliveIn(lastSides[0].people), aliveIn(lastSides[1].people)] },
    tool: shown ?? tools[0] ?? null,
  };
}

let cached: { path: string; changed: number; facts: SavedRunFacts | null } | null = null;

/** The saved run's figures from the digest in the dashboard's build at `distDir`, read again only when the file changes. */
export function readSavedRun(distDir: string): SavedRunFacts | null {
  const path = resolve(distDir, 'landing-replay.json');
  let changed: number;
  try {
    changed = statSync(path).mtimeMs;
  } catch {
    return null;
  }
  if (cached && cached.path === path && cached.changed === changed) return cached.facts;
  let facts: SavedRunFacts | null = null;
  try {
    facts = savedRunFacts(JSON.parse(readFileSync(path, 'utf-8')));
  } catch {
    facts = null;
  }
  cached = { path, changed, facts };
  return facts;
}

/** "4 min 9 s", "52 s". */
export function durationWords(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} min ${seconds % 60} s` : `${seconds} s`;
}
