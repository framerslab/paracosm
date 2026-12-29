/**
 * A run's report as words, for the page and the PDF a reader downloads: the
 * same parts in the same order as the report on screen, with every turn whole
 * where the page shows one at a time. It is written from the run's own
 * record, so what a fold hides or a tab leaves out is in the file.
 *
 * @module paracosm/dashboard/exports/reportPassages
 */
import { fatesLine } from '../components/result/PeopleFates';
import type { Fate } from '../components/result/fates';
import { judgeWords } from '../components/result/JudgeReasons';
import { readScores, scoreWords } from '../components/result/JudgeScores';
import { changeWords, figureTitle, leadSummary, peopleWords, planWords, valueWords } from '../components/result/resultWords';
import { SIDES, lastTogether, type ResultPlan } from '../components/result/runResult';
import type { Reaction } from '../components/result/TurnStage';
import type { RunResultReading } from '../components/result/useRunResult';
import { isAiWrittenPassage } from '../components/shared/authorship';
import { departmentName } from '../components/sim/trace';
import type { Passage } from './run-report';

export interface ReportContent {
  reading: RunResultReading;
  /** The report's headline and the sentences under it. */
  title: string;
  why: readonly string[];
  /** The notes the page shows under them, in its order: whose verdict an earlier run had, and what the scenario says of itself. */
  notes: readonly string[];
  /** Whether a model wrote each leader's name. */
  authored: readonly [boolean, boolean];
  /** The run's own verdict, and the same where it judged these two leaders; both null for a run that went on from another, which nobody judged. */
  verdict: Record<string, unknown> | null;
  judged: Record<string, unknown> | null;
  /** The run has three leaders or more, and the report follows two of them. */
  cohort: boolean;
  fates: readonly Fate[];
  /** The run kept both colonies' rosters. */
  rosters: boolean;
  said: (side: 0 | 1, turn: number) => readonly Reaction[];
  tools: readonly string[];
  sources: readonly string[];
  /** Every leader's figures at the end, a line each, for a larger run. */
  figures: readonly string[];
  details: ReadonlyArray<readonly [string, string]>;
  /** A source's number in the report's list, 0 for one it does not hold. */
  sourceNumber: (address: string) => number;
}

const words = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A department's report on a crisis as one line, with the numbers of the sources it cited. */
function reportLines(plan: ResultPlan, sourceNumber: ReportContent['sourceNumber']): Passage[] {
  return [...plan.reports].flatMap(([department, report]) => {
    const summary = words(report?.reportSummary) || words(report?.summary);
    if (!summary) return [];
    const cited = Array.isArray(report?.citationList) ? report.citationList as Array<{ text?: unknown; url?: unknown }> : [];
    const numbers = [...new Set(cited.map(one => sourceNumber(words(one?.url) || words(one?.text))).filter(number => number > 0))];
    return [{
      heading: '', text: `${departmentName(department)}: ${summary}${numbers.length > 0 ? ` ${numbers.map(number => `[${number}]`).join(' ')}` : ''}`,
      authored: isAiWrittenPassage(report, 'summary', summary),
    }];
  });
}

export function reportPassages({ reading, title, why, notes, authored, verdict, judged, cohort, fates, rosters, said, tools, sources, figures, details, sourceNumber }: ReportContent): Passage[] {
  const { result, nouns, timeOf } = reading;
  const { names } = result;
  const sides = result.alone ? [0 as const] : SIDES;
  const named = authored[0] || authored[1];
  const out: Passage[] = [];
  const heading = (text: string) => { out.push({ heading: text, text: '', authored: false }); };
  const line = (text: string, written = false) => { if (text) out.push({ heading: '', text, authored: written }); };

  // The result.
  heading(title);
  // A larger run opens on the judge's summary where it has one, as its page does, and says it once.
  const opening = cohort && verdict?.mode === 'cohort' && verdict.skipped !== true ? judgeWords(verdict, 0).summary : '';
  line(opening || why.join(' '), Boolean(opening) || named);
  for (const note of notes) line(note);
  const scores = readScores(judged);
  if (scores.length > 0) {
    heading('The judge’s scores, out of 10');
    for (const { label, values } of scores) line(`${label}: ${names[0]} ${scoreWords(values[0])}, ${names[1]} ${scoreWords(values[1])}.`);
  }
  if (verdict && verdict.skipped !== true) {
    const judge = judgeWords(verdict, result.turns.length);
    const ranked = cohort && Array.isArray(verdict.rankings) && verdict.rankings.length > 0;
    if (judge.headline || judge.summary && !opening || judge.split || judge.reasoning || ranked) heading('The judge’s reasons');
    line(judge.headline, true);
    if (!opening) line(judge.summary, true);
    line(judge.split && `Where they split${judge.turn === null ? '' : `, turn ${judge.turn}`}: ${judge.split}`, true);
    line(judge.reasoning, true);
    // A larger run's judge ranks the leaders, each with its reason.
    if (cohort && Array.isArray(verdict.rankings)) {
      for (const one of verdict.rankings as Array<Record<string, unknown> | null>) {
        const who = words(one?.actorName);
        if (who) line([`${typeof one?.rank === 'number' ? `${one.rank}. ` : ''}${who}.`, words(one?.rationale)].filter(Boolean).join(' '), Boolean(words(one?.rationale)));
      }
    }
  }

  // Who led.
  if (!result.alone && result.figures.length > 0) {
    heading(cohort ? `Who led, ${names[0]} or ${names[1]}` : 'Who led, turn by turn');
    line(leadSummary(result, nouns, reading.state.kind === 'playing').join(' '), named);
  } else if (result.figures.length > 0) heading('The figures, turn by turn');
  for (const figure of result.figures) {
    const series = sides.map(side => `${names[side]} ${figure.values[side].map(value => valueWords(value, figure.metric)).join(', ')}`);
    line(`${figureTitle(figure, nouns)}: ${series.join('; ')}.`);
  }
  if (figures.length > 0) {
    heading('At the end');
    for (const one of figures) line(one);
  }

  // Every turn, whole.
  result.turns.forEach((turn, i) => {
    const { finding, line: summary } = reading.turns[i];
    const when = timeOf(turn.turn);
    heading(`Turn ${turn.turn}${when ? `, ${when}` : ''}: ${finding}`);
    line(summary, named);
    for (const side of sides) {
      const { plans, people, born, died } = turn.sides[side];
      const came = [...(plans.length === 1 ? [planWords(plans[0])] : []), reading.figure ? `${changeWords(reading.figure, side, turn.turn)}.` : '', `${peopleWords(people, born, died)}.`]
        .filter(part => part && part !== '.').join(' ');
      // A leader who stopped earlier has nothing at this turn.
      line(came || plans.length > 0 ? `${names[side]}. ${came}`.trim() : '', authored[side]);
      for (const plan of plans) {
        line(plan.crisisWhole, plan.crisisAuthored);
        line(plan.crisisText, plan.crisisTextAuthored);
        line(plan.decision && `The choice: ${plan.decision}`, plan.decisionAuthored);
        if (plans.length > 1) line(planWords(plan));
        line(plan.rationale && `Why: ${plan.rationale}`, plan.rationaleAuthored);
        line(plan.policies.length > 0 ? `Put in place: ${plan.policies.map(policy => policy.text).join('; ')}` : '', plan.policies.some(policy => policy.authored));
        out.push(...reportLines(plan, sourceNumber));
      }
      for (const one of said(side, turn.turn)) line(`${one.name}${one.role ? `, ${one.role}` : ''}: “${one.quote}”`, true);
    }
  });

  // The people the two colonies parted on.
  if (!result.alone) {
    heading('People');
    line(fatesLine(fates, result, nouns, rosters), named);
    for (const fate of fates) {
      const how = SIDES.map(side => `${fate.died[side] === null ? 'alive' : `died at turn ${fate.died[side]}`} under ${names[side]}`);
      line(`${fate.name}, ${[fate.role, departmentName(fate.department)].filter(Boolean).join(', ')}: ${how.join(', ')}.`);
    }
    const behind = lastTogether(result);
    for (const side of SIDES) {
      const people = peopleWords(result.alive[side], result.born[side], result.died[side]);
      if (people) line(`${names[side]}: ${people}${behind ? `, at turn ${result.finished[side]}` : ''}.`, authored[side]);
    }
  }

  heading('Tools');
  if (tools.length === 0) line('This run forged no tools.');
  for (const tool of tools) line(tool);
  heading('Sources');
  if (sources.length === 0) line('The reports cite no sources.');
  for (const source of sources) line(source);
  heading('Details');
  for (const [name, text] of details) line(`${name}: ${text}`);
  return out;
}
