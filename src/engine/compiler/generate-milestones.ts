/**
 * Generate milestone events (turn 1 founding + final turn legacy) from
 * scenario JSON via Zod-validated LLM call.
 *
 * @module paracosm/engine/compiler/generate-milestones
 */
import type { MilestoneEventDef } from '../types.js';
import type { CompileMilestone, GenerateTextFn } from './types.js';
import type { CompilerTelemetry } from './telemetry.js';
import { MilestoneEventSchema, MilestonesSchema } from './schemas/milestones.js';
import { generateValidatedJson } from './llm-invocations/generateValidatedJson.js';

function buildSystemBlock(scenarioJson: Record<string, any>): string {
  const labels = scenarioJson.labels ?? {};
  const depts = (scenarioJson.departments ?? []).map((d: any) => d.id).join(', ');
  const timeUnit = labels.timeUnitNoun ?? 'tick';
  const timeUnitPlural = labels.timeUnitNounPlural ?? 'ticks';
  return `You are generating milestone events for a simulation engine.

SCENARIO: ${labels.name ?? 'Unknown'}
SETTLEMENT TYPE: ${labels.settlementNoun ?? 'settlement'}
POPULATION NOUN: ${labels.populationNoun ?? 'members'}
DEPARTMENTS: ${depts}
DEFAULT TURNS: ${scenarioJson.setup?.defaultTurns ?? 12}
TIME UNIT: ${timeUnit} (plural: ${timeUnitPlural}). Use this vocabulary in turn descriptions, never hardcode "year"/"years".

Output shape:
{
  "founding": { Milestone },
  "legacy":   { Milestone }
}

Milestone shape:
{
  "title": string,
  "description": string,
  "crisis": string (OPTIONAL extended narrative; omit unless the scenario genuinely calls for one),
  "options": [
    { "id": "option_a" | "option_b" | "option_c", "label": string, "description": string, "isRisky": boolean }
  ],
  "riskyOptionId": string (MUST reference an option where isRisky=true),
  "riskSuccessProbability": number in [0.3, 0.8],
  "category": string,
  "researchKeywords": string[],
  "relevantDepartments": string[] (use the exact department IDs above),
  "turnSummary": string
}

Rules:
1. "founding" is turn 1. The population_noun arrive at the settlement_noun and must make their first major decision.
2. "legacy" is the final turn. The settlement submits a comprehensive status report.
3. Each milestone needs exactly 2-3 options, one with isRisky=true.
4. riskyOptionId MUST name an option whose isRisky is true.
5. researchKeywords ground in real science and domain knowledge.
6. relevantDepartments reference the scenario's department IDs, not invented labels.`;
}

const userPrompt = 'Generate the founding and legacy milestone events now. Return ONLY valid JSON matching the schema.';

function fallbackMilestones(scenarioJson: Record<string, any>): {
  founding: MilestoneEventDef;
  legacy: MilestoneEventDef;
} {
  const labels = scenarioJson.labels ?? {};
  const founding: MilestoneEventDef = {
    title: 'Founding',
    description: `The ${labels.populationNoun ?? 'members'} have arrived at the ${labels.settlementNoun ?? 'settlement'}. Choose your initial strategy.`,
    crisis: `The ${labels.populationNoun ?? 'members'} have arrived at the ${labels.settlementNoun ?? 'settlement'}. Choose your initial strategy.`,
    options: [
      { id: 'option_a', label: 'Conservative Start', description: 'Establish a safe, stable foundation', isRisky: false },
      { id: 'option_b', label: 'Ambitious Start', description: 'Push for rapid expansion with higher risk', isRisky: true },
    ],
    riskyOptionId: 'option_b',
    riskSuccessProbability: 0.6,
    category: 'infrastructure',
    researchKeywords: [labels.settlementNoun ?? 'settlement'],
    relevantDepartments: (scenarioJson.departments ?? []).slice(0, 2).map((d: any) => d.id),
    turnSummary: `The ${labels.settlementNoun ?? 'settlement'} is founded. First decisions shape everything.`,
  };
  const legacy: MilestoneEventDef = {
    title: 'Legacy Assessment',
    description: `Submit a comprehensive status report on the ${labels.settlementNoun ?? 'settlement'}.`,
    crisis: `Submit a comprehensive status report on the ${labels.settlementNoun ?? 'settlement'}.`,
    options: [
      { id: 'option_a', label: 'Honest Assessment', description: 'Report factually, including failures', isRisky: false },
      { id: 'option_b', label: 'Ambitious Projection', description: 'Emphasize achievements, propose bold vision', isRisky: true },
    ],
    riskyOptionId: 'option_b',
    riskSuccessProbability: 0.5,
    category: 'political',
    researchKeywords: [],
    relevantDepartments: (scenarioJson.departments ?? []).slice(0, 3).map((d: any) => d.id),
    turnSummary: 'Time for a comprehensive assessment.',
  };
  return { founding, legacy };
}

/**
 * The milestone pair as it is reported while compiling: the founding
 * milestone on turn 1 and the legacy one on `finalTurn` (only the founding
 * one when the run has a single turn). A milestone that fails its schema is
 * left out.
 */
export function writtenMilestones(
  pair: [MilestoneEventDef, MilestoneEventDef],
  finalTurn: number,
): CompileMilestone[] {
  const turns = finalTurn > 1 ? [1, finalTurn] : [1];
  return turns.flatMap((turn, index) => {
    const milestone = MilestoneEventSchema.safeParse(pair[index]);
    if (!milestone.success) return [];
    const { title, relevantDepartments } = milestone.data;
    return [{ turn, title, relevantDepartments }];
  });
}

/**
 * Parse a cached milestones source back into the two milestones.
 * Accepts both the v2 object shape `{ founding, legacy }` and the legacy
 * v1 array shape `[founding, legacy]` so old cache entries don't break
 * after the format migration.
 */
export function parseMilestones(text: string): [MilestoneEventDef, MilestoneEventDef] | null {
  let cleaned = text.trim();
  cleaned = cleaned.replace(/^```(?:json)?\n?/i, '').replace(/\n?```$/i, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.founding && parsed.legacy) {
      return [parsed.founding, parsed.legacy];
    }
    if (Array.isArray(parsed) && parsed.length >= 2 && parsed[0]?.title && parsed[1]?.title) {
      return [parsed[0], parsed[1]];
    }
    return null;
  } catch {
    return null;
  }
}

export interface GenerateMilestonesOptions {
  telemetry?: CompilerTelemetry;
}

export async function generateMilestones(
  scenarioJson: Record<string, any>,
  generateText: GenerateTextFn,
  options: GenerateMilestonesOptions = {},
): Promise<{ hook: (turn: number, maxTurns: number) => MilestoneEventDef | null; source: string; attempts: number; fromFallback: boolean }> {
  const fallback = fallbackMilestones(scenarioJson);
  const result = await generateValidatedJson({
    hookName: 'milestones',
    systemCacheable: buildSystemBlock(scenarioJson),
    prompt: userPrompt,
    schema: MilestonesSchema,
    fallback,
    // Milestones emit an array of milestone definition objects; ~2500
    // typical for a 6-milestone scenario. 4000 headroom for larger.
    maxTokens: 4000,
    generateText,
    telemetry: options.telemetry,
  });
  const { founding, legacy } = result.object as { founding: MilestoneEventDef; legacy: MilestoneEventDef };
  return {
    hook: (turn, maxTurns) => {
      if (turn === 1) return founding;
      if (turn === maxTurns) return legacy;
      return null;
    },
    source: result.source,
    attempts: result.attempts,
    fromFallback: result.fromFallback,
  };
}
