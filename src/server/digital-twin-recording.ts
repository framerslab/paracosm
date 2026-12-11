/**
 * The recording of the worked example that the digital twin API page draws
 * as its figure of two arms (FEATURES.md of the page's design round,
 * feature 4): one subject, one intervention and one leader, run once with
 * the intervention and once as the control arm from the same seed, each
 * arm trimmed to its turns' decisions and the world's measures.
 *
 * The recording is made from real runs of the engine by
 * scripts/record-twin-recording.ts, which runs both arms on a provider key
 * and keeps the result at assets/digital-twin-recording.json (DECISIONS.md
 * of the round, "Build notes"). No figure is typed by hand: a file
 * that fails this schema, or two arms that do not share their subject,
 * intervention, leader, seed and turn count, is treated as absent, and the
 * page shows the figure's empty state.
 */
import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';

/** One measure of the world at the end of a turn, as the scenario names it. */
const MeasureSchema = z.object({
  id: z.string().min(1).max(80),
  label: z.string().min(1).max(80),
  value: z.number(),
  unit: z.string().max(24).optional(),
});

/** One turn of one arm: its number, the leader's decision in one line, and the measures after it. */
const TurnSchema = z.object({
  turn: z.number().int().min(1).max(6),
  decision: z.string().min(1).max(400),
  measures: z.array(MeasureSchema).min(1).max(12),
});

/** One arm: the run it was trimmed from, that run's own seed and subject, and its turns in order. */
const ArmSchema = z.object({
  runId: z.string().min(1).max(120),
  seed: z.number().int(),
  subjectId: z.string().min(1).max(80),
  turns: z.array(TurnSchema).min(1).max(6),
});

/** The recording of the worked example, both arms. */
export const TwinRecordingSchema = z.object({
  /** The day the runs were made, YYYY-MM-DD. */
  recordedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** The package version that made the runs. */
  version: z.string().min(1).max(40),
  seed: z.number().int(),
  scenario: z.object({ id: z.string().min(1).max(80), name: z.string().min(1).max(120) }),
  subject: z.object({ id: z.string().min(1).max(80), name: z.string().min(1).max(120) }),
  intervention: z.object({ id: z.string().min(1).max(80), name: z.string().min(1).max(120) }),
  leader: z.object({ name: z.string().min(1).max(80) }),
  /** The start both arms share: the world's measures before the first turn. */
  start: z.array(MeasureSchema).min(1).max(12),
  arms: z.object({
    /** The arm with the intervention. */
    treated: ArmSchema,
    /** The control arm: the same subject, leader and seed, with no intervention. */
    control: ArmSchema,
  }),
}).superRefine((recording, ctx) => {
  const { treated, control } = recording.arms;
  if (treated.turns.length !== control.turns.length) {
    ctx.addIssue({ code: 'custom', message: 'the two arms run the same number of turns' });
  }
  for (const arm of [treated, control]) {
    arm.turns.forEach((turn, index) => {
      if (turn.turn !== index + 1) ctx.addIssue({ code: 'custom', message: `turn ${index + 1} is numbered ${turn.turn}` });
    });
  }
  if (treated.runId === control.runId) {
    ctx.addIssue({ code: 'custom', message: 'each arm is a run of its own' });
  }
  // Both runs are the pair the page says: the same seed and the same subject.
  for (const [name, arm] of [['treated', treated], ['control', control]] as const) {
    if (arm.seed !== recording.seed) ctx.addIssue({ code: 'custom', message: `the ${name} arm ran with seed ${arm.seed}, not ${recording.seed}` });
    if (arm.subjectId !== recording.subject.id) ctx.addIssue({ code: 'custom', message: `the ${name} arm ran ${arm.subjectId}, not ${recording.subject.id}` });
  }
  // Every turn of both arms carries the start's measures, once each, under the same label and unit, so a value is only set beside its like.
  const key = (m: { id: string; label: string; unit?: string }) => `${m.id}\u0000${m.label}\u0000${m.unit ?? ''}`;
  const start = recording.start.map(key).sort().join('\u0001');
  if (new Set(recording.start.map((m) => m.id)).size !== recording.start.length) ctx.addIssue({ code: 'custom', message: 'the start names a measure twice' });
  for (const arm of [treated, control]) {
    for (const turn of arm.turns) {
      if (turn.measures.map(key).sort().join('\u0001') !== start) ctx.addIssue({ code: 'custom', message: `turn ${turn.turn} does not carry the start's measures` });
    }
  }
});

/** The recording of the worked example. */
export type TwinRecording = z.infer<typeof TwinRecordingSchema>;

/** Where the recording is kept, beside the page's other assets. */
export const TWIN_RECORDING_PATH = new URL('../../assets/digital-twin-recording.json', import.meta.url);

/**
 * The recording at `path`, or null when the file is absent, is not JSON or
 * fails the schema: the page then shows the figure's empty state. A file
 * that is there but is not drawn says why in the server's log.
 */
export function readTwinRecording(path: URL | string = TWIN_RECORDING_PATH): TwinRecording | null {
  if (!existsSync(path)) return null;
  try {
    const parsed = TwinRecordingSchema.safeParse(JSON.parse(readFileSync(path, 'utf-8')));
    if (parsed.success) return parsed.data;
    const issue = parsed.error.issues[0];
    console.warn(`[digital-twin] ${String(path)} is not drawn: ${issue ? `${issue.path.join('.') || 'recording'}: ${issue.message}` : 'it fails its schema'}`);
  } catch (err) {
    console.warn(`[digital-twin] ${String(path)} is not drawn: ${err instanceof Error ? err.message : String(err)}`);
  }
  return null;
}

let kept: { recording: TwinRecording | null } | undefined;

/** The build's recording, read once: it is a file of the build and does not change while the server runs. */
export function buildTwinRecording(): TwinRecording | null {
  kept ??= { recording: readTwinRecording() };
  return kept.recording;
}
