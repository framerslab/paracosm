/**
 * Records the worked example the digital twin API page draws as its figure
 * of two arms (src/server/digital-twin-recording.ts) and writes it to
 * assets/digital-twin-recording.json.
 *
 * Both arms are real runs of the engine in the bundled first-week scenario
 * (TWIN_SCENARIO_ID), with the README's subject and intervention, the
 * server's default twin leader, TWIN_RUN_TURNS turns and seed 11: the arm
 * with the intervention through `intervene()`, the control arm through
 * `simulate()` with the same subject, leader and seed. Each run's artifact
 * is kept beside the recording's sources, so the trimmed file can be made
 * again from them with no model call.
 *
 *   OPENAI_API_KEY=... npx tsx scripts/record-twin-recording.ts <raw-dir>
 *   npx tsx scripts/record-twin-recording.ts --from <raw-dir>
 *
 * The first form runs both arms (or ANTHROPIC_API_KEY with
 * TWIN_PROVIDER=anthropic) and writes treated.json and control.json to
 * <raw-dir>; the second only trims saved artifacts. Either form writes the
 * recording and fails when it does not pass its schema.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDiskCustomScenarios } from '../src/cli/custom-scenarios.js';
import { WorldModel } from '../src/runtime/world-model/index.js';
import { InterventionConfigSchema, SubjectConfigSchema } from '../src/engine/schema/index.js';
import type { RunArtifact } from '../src/engine/schema/index.js';
import type { LlmProvider, ScenarioPackage } from '../src/engine/types.js';
import { TWIN_RUN_TURNS, TWIN_SCENARIO_ID } from '../src/server/digital-twin-example.js';
import { TWIN_RECORDING_PATH, TwinRecordingSchema, type TwinRecording } from '../src/server/digital-twin-recording.js';
import { DEFAULT_DIGITAL_TWIN_LEADER } from '../src/server/routes/quickstart.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const SEED = 11;

/** The README's subject (README.md, "Digital twins: subjects and interventions"). */
const subject = SubjectConfigSchema.parse({
  id: 'persona-dana',
  name: 'Dana Okafor',
  profile: { age: 31, job: 'shift nurse', device: 'phone', sessionMinutes: 10 },
  personality: {
    openness: 0.72, conscientiousness: 0.4, extraversion: 0.3,
    agreeableness: 0.66, emotionality: 0.58, honestyHumility: 0.61,
  },
  conditions: ['uses the product in short breaks', 'new to tools of this kind'],
});

/** The README's intervention. */
const intervention = InterventionConfigSchema.parse({
  id: 'three-step-setup',
  name: 'Three-step setup',
  description: 'First use asks three questions in place of twelve and offers a worked example.',
  category: 'product change',
  mechanism: 'A shorter first session lets a new person reach a first result before a break ends.',
  targetBehaviors: ['finishes setup', 'returns the next day'],
  duration: { value: 7, unit: 'days' },
  adherenceProfile: { expected: 0.9, risks: ['skips the worked example'] },
});

interface Display { id: string; label: string; format?: string }

function scenarioOf(): { scenario: ScenarioPackage; raw: Record<string, any> } {
  const entry = loadDiskCustomScenarios(resolve(ROOT, 'scenarios')).get(TWIN_SCENARIO_ID);
  if (!entry) throw new Error(`scenarios/ holds no ${TWIN_SCENARIO_ID}`);
  const raw = JSON.parse(readFileSync(resolve(ROOT, 'scenarios', `${TWIN_SCENARIO_ID}.json`), 'utf-8'));
  return { scenario: entry.scenario, raw };
}

/** The scenario's own measures, as its metrics list names and formats them (at most 12, the schema's limit). */
function displayed(raw: Record<string, any>): Display[] {
  const list: Display[] = (raw.metrics ?? []).map((m: any) => ({
    id: String(m.source ?? '').replace(/^metrics\./, '') || m.id,
    label: m.label,
    format: m.format,
  }));
  return list.filter((m) => m.id && m.label).slice(0, 12);
}

/** A value as the figure carries it: a share as a whole percent, a count or minutes to one decimal. */
function measure(d: Display, value: number) {
  return d.format === 'percent'
    ? { id: d.id, label: d.label, value: Math.round(value * 100), unit: '%' }
    : { id: d.id, label: d.label, value: Math.round(value * 10) / 10, ...(unitOf(d) ? { unit: unitOf(d) } : {}) };
}

let worldMetrics: Record<string, { unit?: string }> = {};
function unitOf(d: Display): string | undefined {
  const unit = worldMetrics[d.id]?.unit;
  return unit && unit !== '%' ? unit : undefined;
}

/** The world's measures after each turn, from the run's trajectory. */
function turnsOf(artifact: RunArtifact, shown: Display[], turns: number) {
  const points = artifact.trajectory?.timepoints ?? [];
  const samples = artifact.trajectory?.points ?? [];
  const decisions = artifact.decisions ?? [];
  const out = [];
  for (let turn = 1; turn <= turns; turn++) {
    const metrics = points[turn - 1]?.worldSnapshot?.metrics ?? samples[turn - 1]?.metrics;
    if (!metrics) throw new Error(`run ${artifact.metadata?.runId}: no measures for turn ${turn}`);
    const at = points[turn - 1]?.time ?? samples[turn - 1]?.time;
    const made = decisions.filter((d) => d.time === at);
    if (!made.length) throw new Error(`run ${artifact.metadata?.runId}: no decision for turn ${turn}`);
    const line = oneLine(made.map((d) => choiceText(d.choice)).join(' '));
    out.push({
      turn,
      decision: line,
      measures: shown.map((d) => {
        const value = metrics[d.id];
        if (typeof value !== 'number') throw new Error(`run ${artifact.metadata?.runId}: turn ${turn} has no ${d.id}`);
        return measure(d, value);
      }),
    });
  }
  return out;
}

/**
 * A choice in the leader's words: the engine writes it as the option's id
 * with its words in brackets ("Choose option_a (Three questions + worked
 * example)."), and the figure shows the words.
 */
function choiceText(choice: string): string {
  const words = choice.trim().match(/^(?:choose\s+)?option_[a-z0-9]+\s*\((.+)\)\.?$/i)?.[1] ?? choice.trim();
  const sentence = words.charAt(0).toUpperCase() + words.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`;
}

/** A decision as one line of at most 400 characters, cut at a sentence or a word. */
function oneLine(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= 400) return flat;
  const cut = flat.slice(0, 400);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('; '));
  return end > 200 ? cut.slice(0, end + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

async function runArms(dir: string, scenario: ScenarioPackage): Promise<void> {
  const provider = (process.env.TWIN_PROVIDER ?? 'openai') as LlmProvider;
  const common = {
    subject,
    actor: DEFAULT_DIGITAL_TWIN_LEADER,
    maxTurns: TWIN_RUN_TURNS,
    seed: SEED,
    costPreset: 'economy' as const,
    provider,
    captureSnapshots: false,
    writeOutputFile: false,
  };
  mkdirSync(dir, { recursive: true });
  const treated = await WorldModel.fromScenario(scenario).intervene({ ...common, intervention });
  writeFileSync(resolve(dir, 'treated.json'), JSON.stringify(treated, null, 1));
  console.log(`treated arm: ${treated.metadata?.runId}`);
  const control = await WorldModel.fromScenario(scenario).simulate(common);
  writeFileSync(resolve(dir, 'control.json'), JSON.stringify(control, null, 1));
  console.log(`control arm: ${control.metadata?.runId}`);
}

function version(): string {
  const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf-8')).version as string;
  try {
    return `${pkg}+${execFileSync('git', ['-C', ROOT, 'rev-parse', '--short=8', 'HEAD'], { encoding: 'utf-8' }).trim()}`;
  } catch {
    return pkg;
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const fromSaved = args[0] === '--from';
  const dir = resolve(fromSaved ? args[1] ?? '' : args[0] ?? '');
  if (!dir || dir === resolve('')) throw new Error('usage: record-twin-recording.ts <raw-dir> | --from <raw-dir>');
  const { scenario, raw } = scenarioOf();
  worldMetrics = raw.world?.metrics ?? {};
  if (!fromSaved) await runArms(dir, scenario);
  const treated = JSON.parse(readFileSync(resolve(dir, 'treated.json'), 'utf-8')) as RunArtifact;
  const control = JSON.parse(readFileSync(resolve(dir, 'control.json'), 'utf-8')) as RunArtifact;
  const shown = displayed(raw);
  const start = shown.map((d) => {
    const initial = raw.world?.metrics?.[d.id]?.initial;
    if (typeof initial !== 'number') throw new Error(`the scenario sets no start for ${d.id}`);
    return measure(d, initial);
  });
  const arm = (artifact: RunArtifact) => ({
    runId: String(artifact.metadata?.runId),
    seed: SEED,
    subjectId: subject.id,
    turns: turnsOf(artifact, shown, TWIN_RUN_TURNS),
  });
  const recordedAt = String(treated.metadata?.startedAt ?? new Date().toISOString()).slice(0, 10);
  const recording: TwinRecording = TwinRecordingSchema.parse({
    recordedAt,
    version: version(),
    seed: SEED,
    scenario: { id: scenario.id, name: raw.labels?.name ?? scenario.id },
    subject: { id: subject.id, name: subject.name },
    intervention: { id: intervention.id, name: intervention.name },
    leader: { name: DEFAULT_DIGITAL_TWIN_LEADER.name },
    start,
    arms: { treated: arm(treated), control: arm(control) },
  });
  writeFileSync(fileURLToPath(TWIN_RECORDING_PATH), `${JSON.stringify(recording, null, 2)}\n`);
  console.log(`wrote ${fileURLToPath(TWIN_RECORDING_PATH)}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : err);
  process.exit(1);
});
