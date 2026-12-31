import { useId, useState, type MouseEvent, type ReactNode } from 'react';
import type { ScenarioClientPayload } from '../../hooks/useScenario';
import { sendEvent } from '../../analytics/send';
import { AiWritten, isAiWritten, isAiWrittenPassage } from '../shared/AiWritten';
import { outcomeSaid } from '../shared/outcomeWords';
import { turnTime } from '../shared/turnTime';
import { describeBarCheck } from './EventCard';
import { figureLabel } from './pair-figures';
import { hasChoice, type PairDecision, type PairTurnData } from './pair-turn';
import styles from './SimView.module.scss';
import gridStyles from './WatchGridPanels.module.scss';

type DisplayMetrics = ScenarioClientPayload['ui']['headerMetrics'];

const barHelp = 'A leader takes the bold option when its chance reaches that leader’s bar. The bar comes from the leader’s traits: a more open, less careful and calmer leader sets it lower.';

function Disclosure({ label, fold, children }: { label: string; fold: 'crisis' | 'reasoning'; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const target = useId();
  return (
    <>
      <button type="button" className={styles.watchKey} aria-controls={target} aria-expanded={open} onClick={() => {
        if (!open) sendEvent('watch_fold', { fold });
        setOpen(!open);
      }}>{label}</button>
      <div id={target} hidden={!open}>{children}</div>
    </>
  );
}

function Crisis({ info, noun, titled }: {
  info: Record<string, unknown>;
  noun: string;
  /** The stage over it shows the title: here it only names the crisis for a screen reader. */
  titled: boolean;
}) {
  const heading = useId();
  const title = String(info.title || '');
  const description = String(info.description || info.turnSummary || '');
  const authored = isAiWritten(info, info.description ? 'description' : 'turnSummary');
  const [open, setOpen] = useState(false);
  const body = useId();
  return (
    <article className={styles.watchCrisis} aria-labelledby={heading}>
      <h3 id={heading} className={titled ? 'sr-only' : undefined} data-type-role="event-title"><AiWritten authored={isAiWritten(info, 'title')}>{title}</AiWritten></h3>
      {typeof info.category === 'string' && <p className={styles.watchKind} data-type-role="quiet" data-testid="watch-crisis-kind">{info.category.charAt(0).toUpperCase() + info.category.slice(1)}</p>}
      {description && <>
        <AiWritten as="p" className={open ? styles.watchProse : styles.watchSummary} authored={authored}>
          <span id={body}>{description}</span>
        </AiWritten>
        <button type="button" className={styles.watchKey} aria-expanded={open} aria-controls={body} onClick={() => {
          if (!open) sendEvent('watch_fold', { fold: 'crisis' });
          setOpen(!open);
        }}>Read the whole {noun}</button>
      </>}
    </article>
  );
}

function changesOf(outcome: Record<string, unknown>, metrics: DisplayMetrics) {
  const changes = { ...outcome.systemDeltas as Record<string, unknown>, ...outcome.politicsDeltas as Record<string, unknown> };
  return Object.entries(changes).flatMap(([id, value]) => {
    if (typeof value !== 'number' || !Number.isFinite(value) || value === 0) return [];
    const metric = metrics.find(entry => entry.id === id);
    const label = figureLabel(metric ?? { id, format: 'number' });
    const percent = metric?.format === 'percent' || id === 'morale';
    const ceiling = metric?.max ?? metric?.initial ?? 1;
    const amount = +Math.abs(value * (percent && ceiling <= 1 ? 100 : 1)).toFixed(2);
    return [`${label} ${value < 0 ? 'down' : 'up'} ${amount}${percent ? (amount === 1 ? ' point' : ' points') : ''}`];
  }).join(' · ');
}

function Decision({ name, nameAuthored, side, place, noun, metrics, firstBar, reportHref, openReport, stopped }: {
  name: string;
  nameAuthored: boolean;
  side?: PairDecision;
  place: number;
  noun: string;
  metrics: DisplayMetrics;
  firstBar: boolean;
  reportHref: string;
  openReport?: (e: MouseEvent<HTMLAnchorElement>) => void;
  stopped: boolean;
}) {
  const heading = useId();
  const explanation = useId();
  const [explain, setExplain] = useState(false);
  const choice = side?.choice;
  const replied = hasChoice(choice);
  const outcome = typeof side?.outcome?.outcome === 'string' ? side.outcome.outcome : '';
  const check = side?.barCheck;
  const barText = check ? describeBarCheck(check) : '';
  const fact = check?.departs ? check.departureFact : '';
  const reportedBar = fact ? barText.slice(0, -fact.length) : barText;
  const reportNames = Array.from(side?.reports.keys() ?? [], name => name.charAt(0).toUpperCase() + name.slice(1));
  const changes = side?.outcome ? changesOf(side.outcome, metrics) : '';
  const reason = String(choice?.rationale || '');
  const reasoning = String(choice?.reasoning || '');
  const policies = Array.isArray(choice?.selectedPolicies) ? choice.selectedPolicies : [];
  return (
    <article className={styles.watchDecision} aria-labelledby={heading}>
      <h3 id={heading}><span aria-hidden="true" data-type-role="figure">{place + 1}</span> <span data-type-role="leader-name"><AiWritten authored={nameAuthored}>{name}</AiWritten></span><span className="sr-only">’s decision</span></h3>
      {replied ? <>
        <p data-type-role="decision"><AiWritten authored={isAiWrittenPassage(choice, 'decision', choice?.decision)}>{String(choice?.decision)}</AiWritten></p>
        {/* What came of it, in a sentence the home page says the same way. */}
        {outcome && <p data-type-role="body" data-watch-outcome={outcome}>{outcomeSaid(outcome)}</p>}
        {check && <div className={styles.watchChoiceRow}>
          <p className={styles.watchKind}>
            {check.bar < 57 ? 'Bold leader.' : check.bar > 57 ? 'Careful leader.' : 'Balanced leader.'}{' '}
            <span>{reportedBar}{fact && <AiWritten authored>{fact}</AiWritten>}</span>
          </p>
          {!firstBar && <button type="button" className={styles.watchKey} aria-label="What the bar means" aria-controls={explanation}
            aria-expanded={explain} onClick={() => setExplain(!explain)}>?</button>}
        </div>}
        {check && <p id={explanation} hidden={!firstBar && !explain}>{barHelp}</p>}
        {changes && <p>{changes}</p>}
        {reason && <AiWritten as="p" className={styles.watchProse} authored={isAiWrittenPassage(choice, 'rationale', reason)}>{reason}</AiWritten>}
        {(reasoning || policies.length > 0) && <Disclosure fold="reasoning" label="Full reasoning and policies">
          {reasoning && <AiWritten as="p" className={styles.watchProse} authored={isAiWrittenPassage(choice, 'reasoning', reasoning)}>{reasoning}</AiWritten>}
          {policies.length > 0 && <ul>{policies.map((policy, index) => typeof policy === 'string'
            ? <AiWritten as="li" key={index} authored={isAiWrittenPassage(choice, 'selectedPolicies', policy)}>{policy}</AiWritten> : null)}</ul>}
        </Disclosure>}
      </> : choice || side?.outcome ? <>
        <p>No decision came back for this {noun}.</p>
        <a href={reportHref} onClick={openReport} className={styles.watchKey}>See the run’s log in Reports</a>
      </> : stopped ? <>
        <p>The run stopped before this decision.</p>
      </> : <>
        <p>Deciding…</p>
        {reportNames.length > 0 && <p>{new Intl.ListFormat('en', { type: 'conjunction' }).format(reportNames)} {reportNames.length === 1 ? 'is' : 'are'} reporting.</p>}
        {Array.from(side?.reports ?? [], ([department, report]) => report && typeof report.summary === 'string'
          ? <AiWritten as="p" className={styles.watchProse} key={department} authored={isAiWrittenPassage(report, 'summary', report.summary)}>{report.summary}</AiWritten>
          : null)}
      </>}
    </article>
  );
}

/** What a turn puts round the two fields, by the leaders' places: its heading, each colony's crisis and each leader's decision. */
export interface TurnWords {
  heading: ReactNode;
  crises: ReactNode[];
  decisions: ReactNode[];
}

/** The turn's words for the stage over it (WatchGridPanels.tsx); the turn in full stands under the stage. */
function stageWords({ data, heading, title, maxTurns, noun, plural, stopped }: {
  data: PairTurnData; heading: string; title: ReactNode; maxTurns: number; noun: string; plural: string; stopped: boolean;
}): TurnWords {
  const more = (count: number) => count > 0 && <span className={gridStyles.stageMore}> and {count} more {count > 1 ? plural : noun}</span>;
  return {
    heading: <h2 id="watch-turn-heading" data-type-role="turn-title" className={styles.watchHeading} tabIndex={-1}>
      <span className={styles.watchWideHeading}>{heading}{data.time !== undefined && maxTurns > 0 && <span className={styles.watchHeadingEnd}>{`. The verdict comes after turn ${maxTurns}.`}</span>}</span>
      <span className={styles.watchPhoneHeading}>{heading}{title}</span>
    </h2>,
    crises: data.leaders.map((_, place) => {
      const own = data.crises.flatMap((crisis): Array<Record<string, unknown>> => {
        const came = crisis.sides[place]?.crisis;
        return came ? [came] : [];
      });
      if (own.length === 0) return <p key={place} className={gridStyles.stageCrisis} data-type-role="quiet">{stopped ? `No ${noun} came.` : `The ${noun} is on its way.`}</p>;
      return <p key={place} className={gridStyles.stageCrisis} data-type-role="event-title" title={String(own[0].title || '')}>
        <AiWritten authored={isAiWritten(own[0], 'title')}>{String(own[0].title || '')}</AiWritten>{more(own.length - 1)}
      </p>;
    }),
    decisions: data.leaders.map((_, place) => {
      const choices = data.crises.flatMap((crisis): Array<Record<string, unknown>> => {
        const made = crisis.sides[place]?.choice;
        return made && hasChoice(made) ? [made] : [];
      });
      const sides = data.crises.flatMap(crisis => crisis.sides[place] ?? []);
      // With nothing of the turn in yet, the decision is still to come, as the crisis is.
      // A turn that has closed for this leader with no decision gets none: it was lost, not late.
      const waits = !data.closed?.[place] && (sides.length === 0 || sides.some(side => !side.choice && !side.outcome));
      const first = choices[0];
      if (!first) return <p key={place} className={gridStyles.stageDecision}><span data-type-role="quiet">Decision</span><span>{waits && !stopped ? 'Deciding…' : stopped ? 'The run stopped first.' : 'None came back.'}</span></p>;
      return <p key={place} className={gridStyles.stageDecision} title={String(first.decision)}>
        <span data-type-role="quiet">Decision</span>
        <AiWritten authored={isAiWrittenPassage(first, 'decision', first.decision)}>{String(first.decision)}</AiWritten>{more(choices.length - 1)}
      </p>;
    }),
  };
}

export function PairTurn({ data, turn, maxTurns, timeUnit, noun, place, stage, figures, metrics, reportHref, openReport, firstEvidence, stopped = false, motion = false, opens = false }: {
  data: PairTurnData;
  turn: number;
  maxTurns: number;
  /** The scenario's word for one step of time: the heading says it with the turn's time. */
  timeUnit?: string;
  noun: string;
  place: number;
  figures?: ReactNode;
  /** The two fields and the trace, over the turn in full; they stay on the page as turns come. */
  stage?: (words: TurnWords) => ReactNode;
  metrics: DisplayMetrics;
  reportHref: string;
  openReport?: (e: MouseEvent<HTMLAnchorElement>) => void;
  firstEvidence: boolean;
  /** The run stopped: work that never came reads as stopped, not pending. */
  stopped?: boolean;
  /**
   * The turn comes by playback (played or followed, not jumped to): its
   * crises slide in and its decisions follow. Read once, as the turn comes on
   * screen.
   */
  motion?: boolean;
  /** The run opens on this turn: its words stand at once, with no fade. Read once, as the turn comes on screen. */
  opens?: boolean;
}) {
  const label = `Turn ${turn}${maxTurns > 0 ? ` of ${maxTurns}` : ''}`;
  // A scenario that counts its time by the turn says the number once.
  const time = turnTime(turn, data.time, timeUnit);
  const heading = `${label}${time ? `, ${time}` : ''}`;
  // The phone shows one colony: its heading names that colony's crisis.
  const first = data.crises[0]?.sides[place]?.crisis ?? data.crises[0]?.sides.find(side => side?.crisis)?.crisis;
  const title = String(first?.title || '');
  const plural = noun === 'crisis' ? 'crises' : noun + 's';
  const words = stageWords({
    data, heading, maxTurns, noun, plural, stopped,
    title: <>{title && <> · <span data-type-role="event-title"><AiWritten authored={isAiWritten(first, 'title')}>{title}</AiWritten></span></>}
      {data.crises.length > 1 && ` and ${data.crises.length - 1} more ${data.crises.length > 2 ? plural : noun}`}</>,
  });

  return (
    <section className={styles.watchTurn} aria-label={label} data-watch-place={place + 1}>
      {stage ? stage(words) : words.heading}
      <TurnInFull key={`${turn}:${data.leaders.map(leader => leader.name).join('|')}`} {...{ data, turn, noun, plural, metrics, reportHref, openReport, firstEvidence, stopped, motion, opens, figures }} staged={stage !== undefined} />
    </section>
  );
}

/** The turn's crises, decisions and figures in full, under the stage. */
function TurnInFull({ data, turn, noun, plural, figures, metrics, reportHref, openReport, firstEvidence, stopped, motion, opens, staged }: {
  data: PairTurnData;
  /** The stage stands over it, with each colony's first crisis by name. */
  staged: boolean;
  turn: number;
  noun: string;
  plural: string;
  figures?: ReactNode;
  metrics: DisplayMetrics;
  reportHref: string;
  openReport?: (e: MouseEvent<HTMLAnchorElement>) => void;
  firstEvidence: boolean;
  stopped: boolean;
  motion: boolean;
  opens: boolean;
}) {
  const [enters] = useState(motion ? 'play' : opens ? 'none' : undefined);
  const onStage = (place: number) => data.crises.map(crisis => crisis.sides[place]?.crisis).find(Boolean);
  let showBarHelp = firstEvidence;
  const choices = (sides: (typeof data.crises)[number]['sides']) => data.leaders.map(({ name, info }, index) => {
    const side = sides[index];
    const firstBar = showBarHelp && hasChoice(side?.choice) && Boolean(side?.barCheck);
    if (firstBar) showBarHelp = false;
    return <div data-watch-side={index + 1} className={styles.watchDecisionColumn} key={name}>
      <Decision name={name} nameAuthored={info?.aiAuthorship?.fields.includes('name') === true}
        place={index} side={side} noun={noun} metrics={metrics} firstBar={firstBar}
        reportHref={reportHref} openReport={openReport} stopped={stopped} />
    </div>;
  });

  return (
    <div className={styles.watchRest} data-watch-motion={enters}>
      {data.crises.length === 0 && <p className={styles.watchWaiting}>{stopped ? `The run stopped before turn ${turn} came.` : `Turn ${turn} is running.`}</p>}
      {data.crises.map(({ index, sides }) => {
        const a = sides[0]?.crisis;
        const b = sides[1]?.crisis;
        const shared = Boolean(a && b && a.title === b.title && a.category === b.category && a.description === b.description);
        return (
          <div className={styles.watchCrisisGroup} key={index}>
            {data.crises.length > 1 &&
              <h3 data-type-role="section-heading">{noun.charAt(0).toUpperCase() + noun.slice(1)} {index + 1} of {data.crises.length}</h3>}
            <div className={styles.watchEvents}>
              {a && b && !a.opening && !b.opening && <p className={styles.watchMatch}>{shared ? `Same ${noun} for both colonies` : `Different ${plural} this turn`}</p>}
              <div className={styles.watchColumns}>
                {shared && a ? <div className={styles.watchShared}><Crisis info={a} noun={noun} titled={staged && a === onStage(0)} /></div> :
                  [a, b].map((info, i) => <div data-watch-side={i + 1} key={i}>{info && <Crisis info={info} noun={noun} titled={staged && info === onStage(i)} />}</div>)}
              </div>
            </div>
            <div className={styles.watchColumns}>{choices(sides)}</div>
            {[0, 1].map(i => {
              const choice = sides[i]?.choice;
              const leader = data.leaders[i];
              if (!leader || !hasChoice(choice)) return null;
              const outcome = sides[i]?.outcome?.outcome;
              return <p className={styles.watchCompact} data-watch-other={i + 1} key={i}>
                <span data-type-role="leader-name"><AiWritten authored={leader.info?.aiAuthorship?.fields.includes('name') === true}>{leader.name}</AiWritten></span>: {typeof outcome === 'string' && outcome !== '' && `${outcomeSaid(outcome)} `}
                <AiWritten authored={isAiWrittenPassage(choice, 'decision', choice?.decision)}>{String(choice?.decision)}</AiWritten>
              </p>;
            })}
          </div>
        );
      })}
      {figures}
    </div>
  );
}
