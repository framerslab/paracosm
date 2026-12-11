/**
 * Test data in the shape of the worked example's recording
 * (src/server/digital-twin-recording.ts), for the digital twin API page's
 * figure of two arms at 1, 2 and 6 turns. It is made up for the tests and
 * says so in every decision line; the page never ships it. The real
 * recording is made from runs of the engine and kept at
 * assets/digital-twin-recording.json.
 */
import type { TwinRecording } from '../../src/server/digital-twin-recording.js';

/** The measures of the test data: none of them clinical. */
const MEASURES = [
  { id: 'setupFinished', label: 'Setup finished', unit: '%' },
  { id: 'sessions', label: 'Sessions this week' },
  { id: 'trust', label: 'Trust in the tool' },
] as const;

/** A recording of `turns` turns, each arm's values moving apart turn by turn. */
export function twinRecordingFixture(turns: number): TwinRecording {
  const at = (arm: 'treated' | 'control', turn: number) => MEASURES.map((m, i) => ({
    id: m.id,
    label: m.label,
    value: 40 + i * 5 + turn * (arm === 'treated' ? 6 : 2),
    ...('unit' in m ? { unit: m.unit } : {}),
  }));
  const arm = (which: 'treated' | 'control') => ({
    runId: `test-data-${which}`,
    seed: 11,
    subjectId: 'persona-dana',
    turns: Array.from({ length: turns }, (_, i) => ({
      turn: i + 1,
      decision: `Test data, ${which === 'treated' ? 'with the change' : 'control'}: decision of turn ${i + 1}.`,
      measures: at(which, i + 1),
    })),
  });
  return {
    recordedAt: '2026-12-08',
    version: '0.0.0-test',
    seed: 11,
    scenario: { id: 'test-world', name: 'Test world' },
    subject: { id: 'persona-dana', name: 'Dana Okafor' },
    intervention: { id: 'three-step-setup', name: 'Three-step setup' },
    leader: { name: 'Test leader' },
    start: at('control', 0),
    arms: { treated: arm('treated'), control: arm('control') },
  };
}
