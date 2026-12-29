/**
 * One turn of the report: what happened, in one line, and each leader's side
 * of it. The crisis and the choice, how the choice came out, what it did to
 * the run's figure, and the two colonies as the turn left them. Four tabs
 * under it hold the rest of the turn's record, one at a time: the reasons, the
 * departments' reports, what people said and the tools made. The turns before
 * and after stand at its foot.
 *
 * @module paracosm/dashboard/result/TurnStage
 */
import { Fragment, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useCitationContext } from '../../hooks/useCitationRegistry';
import { useToolContext } from '../../hooks/useToolRegistry';
import { TalkWithLink } from '../chat/TalkWithLink';
import { useForgeView } from '../forge/ForgeViewProvider';
import { AiWritten } from '../shared/AiWritten';
import { isAiWrittenPassage } from '../shared/authorship';
import { departmentName, type ToolLine } from '../sim/trace';
import { SourceLink, ToolName, Verdict } from '../sim/TraceCard';
import { changeWords, planWords, type ResultNouns, type TurnWords } from './result-words';
import { SIDES, type ResultFigure, type ResultPlan, type ResultTurn, type Side } from './run-result';
import { SideMark } from './SideMark';
import styles from './TurnStage.module.scss';

/** What one person said about a turn. */
export interface Reaction {
  agentId: string | undefined;
  name: string;
  role: string;
  mood: string;
  quote: string;
}

const TABS = [['reasons', 'Reasons'], ['reports', 'Reports'], ['people', 'People'], ['tools', 'Tools']] as const;
type Tab = typeof TABS[number][0];
/** The part of a scenario's report a tab shows, where a scenario can leave it out. */
const PART: Partial<Record<Tab, string>> = { reports: 'departments', people: 'quotes' };

/** How many of a turn's voices stand before the rest are asked for. */
const VOICES = 3;

/** The filled words of a department's report: a run saved before whole summaries holds its one-line form. */
const summaryOf = (report: Record<string, unknown> | undefined): string => {
  const whole = report?.reportSummary ?? report?.summary;
  return typeof whole === 'string' ? whole.trim() : '';
};

function Reasons({ plans, name }: { plans: readonly ResultPlan[]; name: string }) {
  if (plans.length === 0) return <p className={styles.quiet}>No crisis reached {name} this turn.</p>;
  return <>{plans.map(plan => (
    <div key={plan.eventIndex} className={styles.record}>
      {plan.crisisText && <AiWritten as="p" authored={plan.crisisTextAuthored}>{plan.crisisText}</AiWritten>}
      {plan.rationale ? <p><strong>Why: </strong><AiWritten authored={plan.rationaleAuthored}>{plan.rationale}</AiWritten></p>
        : <p className={styles.quiet}>No reason was recorded.</p>}
      {plan.policies.length > 0 && <p><strong>Put in place: </strong>
        {plan.policies.map((policy, i) => <Fragment key={i}>{i > 0 && '; '}<AiWritten authored={policy.authored}>{policy.text}</AiWritten></Fragment>)}</p>}
    </div>
  ))}</>;
}

/** The sources a report cites, each under its number in the run's list, with a link to it. */
function Cited({ citations }: { citations: unknown }) {
  const registry = useCitationContext();
  const cited = new Map<number, { url: string; text: string }>();
  for (const one of Array.isArray(citations) ? citations as Array<{ url?: unknown; text?: unknown } | null> : []) {
    const url = typeof one?.url === 'string' ? one.url.trim() : '';
    const text = typeof one?.text === 'string' ? one.text.trim() : '';
    const number = registry.getNumber(url || text);
    if (number > 0 && !cited.has(number)) cited.set(number, { url, text });
  }
  if (cited.size === 0) return null;
  return (
    <ul className={styles.cited} aria-label="Sources it cites">
      {[...cited].map(([number, { url, text }]) => <li key={number} title={text}>[{number}] {url ? <SourceLink url={url} /> : text}</li>)}
    </ul>
  );
}

function Reports({ plans, name }: { plans: readonly ResultPlan[]; name: string }) {
  const reports = plans.flatMap(plan => [...plan.reports].map(([department, report]) => ({ key: `${plan.eventIndex}:${department}`, department, report })))
    .filter(({ report }) => summaryOf(report));
  if (reports.length === 0) return <p className={styles.quiet}>No department reported to {name} this turn.</p>;
  return <>{reports.map(({ key, department, report }) => (
    <div key={key} className={styles.record}>
      <h4>{departmentName(department)}</h4>
      <AiWritten as="p" authored={isAiWrittenPassage(report, 'summary', summaryOf(report))}>{summaryOf(report)}</AiWritten>
      <Cited citations={report?.citationList} />
    </div>
  ))}</>;
}

function Voices({ said, name, colony, settlement }: { said: readonly Reaction[]; name: string; colony: number; settlement: string }) {
  const [all, setAll] = useState(false);
  if (said.length === 0) return <p className={styles.quiet}>Nobody in {name}’s {settlement} spoke this turn.</p>;
  return <>
    {(all ? said : said.slice(0, VOICES)).map((one, i) => (
      <div key={`${one.agentId ?? one.name}:${i}`} className={styles.record}>
        <AiWritten as="p" authored>“{one.quote}”</AiWritten>
        <p className={styles.quiet}>
          <TalkWithLink agentId={one.agentId} name={one.name} colony={colony} from="reports" className={styles.voice} />
          {[one.role, one.mood].filter(Boolean).map(part => `, ${part}`).join('')}
        </p>
      </div>
    ))}
    {said.length > VOICES && <button type="button" className={styles.edgeKey} aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show the first ${VOICES}` : `Show all ${said.length} who spoke`}</button>}
  </>;
}

function Tools({ tools, name }: { tools: readonly ToolLine[]; name: string }) {
  const registry = useToolContext();
  const { openTrace } = useForgeView();
  if (tools.length === 0) return <p className={styles.quiet}>{name}’s departments made no tool this turn.</p>;
  return <>{tools.map(tool => (
    <div key={tool.id} className={styles.record}>
      <h4 translate="no"><ToolName name={tool.name} /></h4>
      {tool.description && <AiWritten as="p" authored>{tool.description}</AiWritten>}
      <p className={styles.toolLine}>
        <Verdict tool={tool} />
        <span className={styles.quiet}>{departmentName(tool.department)}</span>
        {registry.getEntryFor(tool.slot, tool.name) && <button type="button" className={styles.wordKey}
          onClick={event => openTrace({ actorIndex: tool.slot, toolName: tool.name }, event.currentTarget, 'inspect')}>See how it was forged</button>}
      </p>
      {!tool.approved && tool.reason && <p className={styles.quiet}>{tool.reason}</p>}
    </div>
  ))}</>;
}

export function TurnStage({ turn, words, before, after, names, authored, nouns, figure, alone, timeOf, colonies, people, places, records, said, tools, again, onTurn, onTab }: {
  turn: ResultTurn;
  words: TurnWords;
  /** The turns either side of it, for the keys at its foot. */
  before?: TurnWords;
  after?: TurnWords;
  names: readonly [string, string];
  authored: readonly [boolean, boolean];
  nouns: ResultNouns;
  /** The figure the result is told on, whose change over the turn each side says. */
  figure: ResultFigure | null;
  alone: boolean;
  timeOf?: (turn: number) => string | undefined;
  /** The two colonies as the turn left them, and each one's people in words: "38 alive, 1 died, 9 born". */
  colonies: ReactNode;
  people: readonly [string, string];
  /** The leaders' places among the run's, from 0, for the links to its people. */
  places: readonly [number, number];
  /** The parts of a turn the scenario reports on: 'departments', 'quotes'. A scenario that names none shows them all. */
  records?: readonly string[];
  said: readonly [readonly Reaction[], readonly Reaction[]];
  tools: readonly [readonly ToolLine[], readonly ToolLine[]];
  /** The key that runs again from this turn, where the run can. */
  again?: ReactNode;
  onTurn: (turn: number) => void;
  /** A tab was opened by the reader: a run that plays holds its turn. */
  onTab?: () => void;
}) {
  const tabs = TABS.filter(([key]) => !records?.length || PART[key] === undefined || records.includes(PART[key]!));
  const [chosen, setTab] = useState<Tab>('reasons');
  // A tab the scenario does not report on is not there to stay on.
  const tab = tabs.some(([key]) => key === chosen) ? chosen : tabs[0][0];
  const id = useId();
  const keys = useRef<HTMLDivElement>(null);
  const sides: readonly Side[] = alone ? [0] : SIDES;
  const when = timeOf?.(turn.turn);
  const choose = (next: Tab) => {
    setTab(next);
    onTab?.();
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.findIndex(([key]) => key === tab);
    const to = event.key === 'ArrowRight' ? (at + 1) % tabs.length : event.key === 'ArrowLeft' ? (at + tabs.length - 1) % tabs.length
      : event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    choose(tabs[to][0]);
    keys.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[to]?.focus();
  };

  return (
    <article id={`turn-${turn.turn}`} className={styles.stage} aria-labelledby={`${id}-heading`} data-alone={alone || undefined} data-testid="turn-stage" data-turn={turn.turn}>
      <header className={styles.top}>
        <div>
          <h2 id={`${id}-heading`} tabIndex={-1} className={styles.heading} data-turn-heading="">Turn {turn.turn}: {words.finding}</h2>
          <p className={styles.line}>{[when && `${when}.`, words.line].filter(Boolean).join(' ')}</p>
        </div>
        {again}
      </header>

      <div className={styles.sides}>
        {sides.map(side => {
          const { plans } = turn.sides[side];
          const change = figure ? changeWords(figure, side, turn.turn) : '';
          return (
            <section key={side} className={styles.side} aria-label={names[side]} data-side={side}>
              <div className={styles.sideHead}>
                <h3><SideMark side={side} /><AiWritten authored={authored[side]}>{names[side]}</AiWritten></h3>
                <span>{plans.length === 1 ? planWords(plans[0]) : ''}</span>
              </div>
              <div className={styles.plans}>
                {plans.length === 0 && <p className={styles.quiet}>No crisis came this turn.</p>}
                {plans.map(plan => <div key={plan.eventIndex}>
                  <AiWritten as="p" className={styles.crisis} authored={plan.crisisAuthored} title={plan.crisisWhole}>{plan.crisis || 'A crisis with no name'}</AiWritten>
                  <AiWritten as="p" className={styles.decision} authored={plan.decisionAuthored}>{plan.decision || 'No choice was recorded.'}</AiWritten>
                  {plans.length > 1 && planWords(plan) && <p className={styles.quiet}>{planWords(plan)}</p>}
                </div>)}
              </div>
              <p className={styles.after}><span className={styles.change}>{change}</span><span className={styles.peopleNow}>{people[side]}</span></p>
            </section>
          );
        })}
      </div>

      <div className={styles.colonies}>{colonies}</div>

      <div className={styles.records}>
        <div ref={keys} role="tablist" aria-label={`What turn ${turn.turn} recorded`} className={styles.tabs} onKeyDown={onKey}>
          {tabs.map(([key, label]) => <button key={key} type="button" role="tab" id={`${id}-tab-${key}`} aria-selected={tab === key}
            aria-controls={`${id}-panel`} tabIndex={tab === key ? 0 : -1} onClick={() => choose(key)}>{label}</button>)}
        </div>
        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-tab-${tab}`} className={styles.panel}>
          {sides.map(side => <div key={side} className={styles.panelSide} data-side={side}>
            {/* A phone stands the two sides one under the other, so each says whose it is. */}
            <p className={styles.panelName}><SideMark side={side} />{names[side]}</p>
            {tab === 'reasons' && <Reasons plans={turn.sides[side].plans} name={names[side]} />}
            {tab === 'reports' && <Reports plans={turn.sides[side].plans} name={names[side]} />}
            {tab === 'people' && <Voices key={turn.turn} said={said[side]} name={names[side]} colony={places[side]} settlement={nouns.settlement} />}
            {tab === 'tools' && <Tools tools={tools[side]} name={names[side]} />}
          </div>)}
        </div>
      </div>

      <nav className={styles.steps} aria-label="Other turns">
        {before ? <button type="button" className={styles.step} onClick={() => onTurn(before.turn)}>
          <span aria-hidden="true">←</span><span>Turn {before.turn}<span className={styles.stepWords}>: {before.finding}</span></span>
        </button> : <span />}
        {after ? <button type="button" className={styles.step} onClick={() => onTurn(after.turn)}>
          <span>Turn {after.turn}<span className={styles.stepWords}>: {after.finding}</span></span><span aria-hidden="true">→</span>
        </button> : <span />}
      </nav>
    </article>
  );
}
