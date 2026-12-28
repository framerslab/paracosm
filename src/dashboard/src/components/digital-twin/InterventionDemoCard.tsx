/**
 * InterventionDemoCard renders the editable Subject + Intervention form
 * that drives the digital-twin run on the Quickstart input phase. The
 * form starts empty and the user fills in any subject (patient, market,
 * jurisdiction, vehicle, ...) plus any intervention (treatment, launch,
 * ordinance, mission profile, ...). Four preset buttons (the docs' worked
 * example of a person and a product change, medical, policy, product) load
 * example payloads for users who want a starting point.
 *
 * The card stands on the Run tab's Digital twin tab, and that tab's Start
 * band under it starts the twin (TwinStartBand.tsx): the key Simulation's
 * Start is, in the same place. A press on the host's keys reads the day's
 * count again and posts nothing when no free run is left, so the visitor
 * stays on the tab with what they wrote. Else the run starts
 * (launchTwin.ts): the page opens Watch and follows it on the event stream
 * by its key, and gets its artifact when it is over, which the twin's own view
 * (TwinRunView.tsx) shows as its Result. A run the server refuses brings the
 * visitor back to this tab with its fields as they were and the reason above
 * Start. One that fails stands on Watch, whose Try again asks this card to run
 * the same twin once more (twinCardAsks.ts).
 *
 * The card's fields are kept as that tab's draft in this browser tab, so a
 * reload or Back keeps them. It tells the tab row whether it holds a draft,
 * what its run is, and how far a start has come. Clear, the last key of the
 * examples' row, empties the fields.
 *
 * Its empty fields' hints are the docs' worked example, a person and a
 * product change (Dana Okafor and "Three-step setup", README.md and
 * docs/HTTP_API.md), so a visitor sent from the digital twin API page meets
 * no patient before choosing an example.
 *
 * An address that names a twin scenario (`twin=t2d-glp1-protocol`, the home
 * page's Run key for T2D + GLP-1 Care, or `twin=product-first-week`, the
 * digital twin API page's Run a digital twin) opens the card with that
 * scenario's example chosen and its fields filled, in place of any kept
 * draft; the parameter then leaves the address, so a reload keeps the
 * visitor's edits.
 *
 * The card's Run group holds the world the twin runs in, who decides in it
 * and how many turns it takes (TwinRunFields.tsx). The world opens on the
 * chosen example's own scenario, where it has one: the docs' worked example
 * runs in First Week With a Tool (scenarios/product-first-week.json), and
 * the patient in the world the server compiles from
 * scenarios/t2d-glp1-protocol.json, which a request names by naming none.
 * With no such example it opens on the scenario loaded on Run. The request
 * names the world (`scenarioId`), a decider other than the default one
 * (`leader`) and the turns (`options.maxTurns`), and the card names all
 * three in words. Under Duration, one line sets the change's length against
 * the run's turns (twin-run.ts); Watch and the result repeat it.
 *
 * Who pays for a run is that run's own: the card reads it from the provider
 * keys its request posts, hands it to the parent with the run's key as the
 * request goes out, and hands on the run key the answer names, so the
 * parent shows the run's spend only for a run on the visitor's key that the
 * server acknowledged under that key.
 *
 * @module paracosm/dashboard/digital-twin/InterventionDemoCard
 */
import { useEffect, useRef, useState } from 'react';
import { sendEvent } from '../../analytics/send';
import { draftString, readDraftObject, writeDraft } from '../quickstart/builder-draft';
import type { RunSectionLine } from '../quickstart/RunSectionTabs';
import styles from './InterventionDemoCard.module.scss';
import { OneRowScroller } from '../shared/OneRowScroller';
import { visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { minutesForTurns, payer, readLaunchSettings, safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import type { RunEntry, RunImpressions } from '../quickstart/first-screen/StartBand';
import {
  DESCRIBE_THE_CHANGE, NAME_THE_TWIN, NBSP, PROFILE_NOT_JSON, SIGNALS_NOT_JSON, countOf, figureRange, minutesFigure,
} from '../quickstart/first-screen/words';
import { noFreeRunLeft, useServerFacts } from '../quickstart/first-screen/useServerFacts';
import { launchTwin, twinCallFields, type TwinFailure, type TwinPage, type TwinRunToStart } from './launchTwin';
import { TWIN_AGAIN, TWIN_CHANGE_FIELD, TWIN_DRAFT_KEPT } from './twinCardAsks';
import { TwinRunFields, useTwinRun } from './TwinRunFields';
import { TwinStartBand, type TwinStage } from './TwinStartBand';
import {
  DEFAULT_RUN_DRAFT,
  TWIN_SEED,
  TWIN_TURN_BOUNDS,
  changeSpanLine,
  idFromName,
  isDefaultRun,
  readRunDraft,
  turnTimes,
  twinRunRequest,
  type TwinRunDraft,
  type TwinRunFacts,
} from './twin-run';

export interface InterventionDemoCardProps extends TwinPage {
  /** True while the Run tab shows the Digital twin tab: the band stands on the page only then. */
  shown?: boolean;
  /** How the visitor reached Run, and the views counted for that entry, which Run's two bands share. */
  entry?: RunEntry | null;
  impressions?: { current: RunImpressions };
  /**
   * False once the server's stream has named the run that was started last:
   * from then its request waits for the run alone, and Start says it runs.
   */
  opening?: boolean;
  /**
   * True while a twin of this browser tab runs, false once the page has its
   * end, stopped it or left it. Start says it runs on a page loaded again
   * meanwhile too, which holds no request of that run.
   */
  underWay?: boolean;
  /**
   * Told that a start Watch asked for found no free run left: this tab says
   * when they come back.
   */
  onNoneLeft?: () => void;
  /**
   * Told how far a start has come: from the press until its request settles,
   * then null. The Run tab's row is locked while it opens.
   */
  onStage?: (stage: TwinStage | null) => void;
  /** Told whether the card's fields hold a draft. */
  onDraft?: (holds: boolean) => void;
  /** Told the run line the Run tab's row shows for this tab. */
  onRunLine?: (line: RunSectionLine) => void;
}

interface SubjectForm {
  id: string;
  name: string;
  description: string;
  profileJson: string;
}

interface InterventionForm {
  id: string;
  name: string;
  description: string;
  durationValue: string;
  durationUnit: string;
  adherence: string;
}

interface Preset {
  label: string;
  blurb: string;
  /**
   * The bundled scenario this example's subject and intervention come from,
   * when one does, with its people (and their noun) and its turns as its
   * file states them, so the card can say how many of its turns a twin runs.
   */
  scenario?: { id: string; name: string; people: number; noun: { one: string; many: string }; turns: number };
  /** The markers the example's subject carries, as its docs give them; the form has no field for them. */
  markers?: Array<{ id: string; value: boolean | number | string }>;
  /** The risks to the intervention the example names; the form has no field for them. */
  risks?: string[];
  subject: SubjectForm;
  intervention: InterventionForm;
  signalsJson: string;
}

const EMPTY_SUBJECT: SubjectForm = {
  id: '',
  name: '',
  description: '',
  profileJson: '{}',
};

const EMPTY_INTERVENTION: InterventionForm = {
  id: '',
  name: '',
  description: '',
  durationValue: '12',
  durationUnit: 'weeks',
  adherence: '0.85',
};

const PRESETS: Record<string, Preset> = {
  // The docs' worked example (README.md, docs/HTTP_API.md, the digital twin API page), in the scenario its request names.
  person: {
    label: 'Person · product change',
    blurb: 'First Week With a Tool: a shift nurse new to the tool meets a three-step setup in short breaks on a phone.',
    // As scenarios/product-first-week.json states them (setup.defaultPopulation, labels.populationNoun, setup.defaultTurns).
    scenario: { id: 'product-first-week', name: 'First Week With a Tool', people: 1, noun: { one: 'person', many: 'people' }, turns: 4 },
    markers: [{ id: 'new-to-tool', value: true }],
    risks: ['skips the worked example'],
    subject: {
      id: 'persona-dana',
      name: 'Dana Okafor',
      description: '',
      profileJson: JSON.stringify({ age: 31, job: 'shift nurse', device: 'phone' }, null, 2),
    },
    intervention: {
      id: 'three-step-setup',
      name: 'Three-step setup',
      description: 'First use asks three questions in place of twelve and offers a worked example.',
      durationValue: '7',
      durationUnit: 'days',
      adherence: '0.9',
    },
    signalsJson: JSON.stringify([{ label: 'sessions a week', value: 4 }], null, 2),
  },
  medical: {
    label: 'Patient · treatment',
    blurb: 'T2D + GLP-1 Care: a type 2 diabetes patient on a 12-week semaglutide and lifestyle protocol.',
    // As scenarios/t2d-glp1-protocol.json states them (setup.defaultPopulation, labels.populationNoun,
    // setup.defaultTurns) and its home page row repeats them; the first screen's end-to-end test holds all three together.
    scenario: { id: 't2d-glp1-protocol', name: 'T2D + GLP-1 Care', people: 1, noun: { one: 'patient', many: 'patients' }, turns: 6 },
    subject: {
      id: 'patient-maria-2026',
      name: 'Maria Chen',
      description: '58 y/o T2D for 4 yrs, sedentary, family hx CVD, on metformin.',
      profileJson: JSON.stringify({
        age: 58,
        yearsWithT2D: 4,
        bmi: 31,
        a1cBaseline: 7.8,
        weightLb: 178,
        fastingGlucose: 156,
        sleepHoursBaseline: 6.2,
        exerciseMinPerWeek: 0,
        comorbidities: 'hypertension, dyslipidemia',
      }, null, 2),
    },
    intervention: {
      id: 'glp1-12wk-protocol',
      name: '12-week semaglutide + lifestyle protocol',
      description: 'Initiate semaglutide 0.25mg weekly, titrate to 1.0mg by week 4. Pair with dietitian-led nutrition plan and 150min/wk graded exercise. Behavioral health checkpoints biweekly. Monitor for GI side effects, gallbladder, pancreatitis.',
      durationValue: '84',
      durationUnit: 'days',
      adherence: '0.85',
    },
    signalsJson: JSON.stringify([
      { label: 'HbA1c', value: 7.8, unit: '%', recordedAt: '2026-09-15T00:00:00Z' },
      { label: 'Fasting glucose', value: 156, unit: 'mg/dL', recordedAt: '2026-09-15T00:00:00Z' },
      { label: 'Weight', value: 178, unit: 'lb', recordedAt: '2026-09-15T00:00:00Z' },
      { label: 'BMI', value: 31, unit: 'kg/m²', recordedAt: '2026-09-15T00:00:00Z' },
    ], null, 2),
  },
  policy: {
    label: 'Jurisdiction · ordinance',
    blurb: 'A mid-size city pilots downtown congestion pricing for 12 months.',
    subject: {
      id: 'city-portland-2026',
      name: 'Portland Metro',
      description: 'Pacific Northwest mid-size city with dense urban core, mature transit, organized downtown business association.',
      profileJson: JSON.stringify({
        population: 650000,
        downtownEmployment: 110000,
        modeShareTransit: 0.18,
        modeShareCar: 0.62,
        modeShareActive: 0.14,
        avgPeakSpeedMph: 14.2,
        annualCO2Tons: 1820000,
        unemploymentRate: 0.044,
      }, null, 2),
    },
    intervention: {
      id: 'congestion-pricing-12mo',
      name: 'Downtown congestion pricing pilot',
      description: 'Charge $9/peak-hour ($3 off-peak) on vehicles entering the central business district 6am-7pm Mon-Fri. Revenue funds two new BRT lines and a 30% transit fare cut for low-income riders. Pilot runs 12 months with quarterly review.',
      durationValue: '12',
      durationUnit: 'months',
      adherence: '0.78',
    },
    signalsJson: JSON.stringify([
      { label: 'Downtown VMT', value: 1.42, unit: 'million-mi/day', recordedAt: '2026-04-01T00:00:00Z' },
      { label: 'Transit ridership', value: 118000, unit: 'boardings/day', recordedAt: '2026-04-01T00:00:00Z' },
      { label: 'Peak speed', value: 14.2, unit: 'mph', recordedAt: '2026-04-01T00:00:00Z' },
    ], null, 2),
  },
  product: {
    label: 'Market · launch',
    blurb: 'A SaaS launches a new mid-tier price point against a price-sensitive prosumer segment.',
    subject: {
      id: 'segment-prosumer-creators',
      name: 'Prosumer creators',
      description: 'Independent creators earning $40k-$120k/yr who self-fund their tooling. Cross-tool stackers; price-sensitive within 20% bands.',
      profileJson: JSON.stringify({
        addressableUsers: 1800000,
        currentPaidConversion: 0.034,
        avgARPU_USD: 22,
        churnMonthly: 0.038,
        npsCurrent: 41,
        topCompetitorPriceUSD: 18,
        topCompetitorMarketShare: 0.31,
      }, null, 2),
    },
    intervention: {
      id: 'mid-tier-pricing-launch',
      name: 'New $14/mo mid-tier launch',
      description: 'Introduce a third pricing tier at $14/mo (between Free and the existing $29/mo Pro), unlocking 60% of Pro features. Bundle with 90-day grandfathering for current Pro subs and a quarterly migration check-in. 6-month pilot before deciding to globalize.',
      durationValue: '6',
      durationUnit: 'months',
      adherence: '0.72',
    },
    signalsJson: JSON.stringify([
      { label: 'Free → Paid conversion', value: 0.034, unit: 'rate', recordedAt: '2026-04-01T00:00:00Z' },
      { label: 'Monthly churn', value: 0.038, unit: 'rate', recordedAt: '2026-04-01T00:00:00Z' },
      { label: 'NPS', value: 41, unit: 'score', recordedAt: '2026-04-01T00:00:00Z' },
    ], null, 2),
  },
};

/** The address parameter that names a twin scenario to open the card on. */
const TWIN_SCENARIO_PARAM = 'twin';

/** The example an address names through its twin scenario, or null when it names none the card holds. */
function presetFromAddress(): string | null {
  if (typeof window === 'undefined') return null;
  let named: string | null = null;
  try {
    named = new URL(window.location.href).searchParams.get(TWIN_SCENARIO_PARAM);
  } catch {
    return null;
  }
  if (!named) return null;
  return Object.entries(PRESETS).find(([, preset]) => preset.scenario?.id === named)?.[0] ?? null;
}

/** The card's fields as this tab keeps them. */
interface TwinDraft {
  subject: SubjectForm;
  intervention: InterventionForm;
  signalsJson: string;
  activePreset: string | null;
  /** The run's world, decider and turns, as the visitor set them. */
  run: TwinRunDraft;
}

const EMPTY_SIGNALS = '[]';

/** The draft this tab keeps for the card, or null when it keeps none. */
function readTwinDraft(): TwinDraft | null {
  const draft = readDraftObject('twin');
  if (!draft) return null;
  const part = (name: string) => {
    const value = draft[name];
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  };
  const subject = part('subject');
  const intervention = part('intervention');
  const preset = draft.activePreset;
  return {
    subject: {
      id: draftString(subject, 'id', EMPTY_SUBJECT.id),
      name: draftString(subject, 'name', EMPTY_SUBJECT.name),
      description: draftString(subject, 'description', EMPTY_SUBJECT.description),
      profileJson: draftString(subject, 'profileJson', EMPTY_SUBJECT.profileJson),
    },
    intervention: {
      id: draftString(intervention, 'id', EMPTY_INTERVENTION.id),
      name: draftString(intervention, 'name', EMPTY_INTERVENTION.name),
      description: draftString(intervention, 'description', EMPTY_INTERVENTION.description),
      durationValue: draftString(intervention, 'durationValue', EMPTY_INTERVENTION.durationValue),
      durationUnit: draftString(intervention, 'durationUnit', EMPTY_INTERVENTION.durationUnit),
      adherence: draftString(intervention, 'adherence', EMPTY_INTERVENTION.adherence),
    },
    signalsJson: draftString(draft, 'signalsJson', EMPTY_SIGNALS),
    activePreset: typeof preset === 'string' && Object.hasOwn(PRESETS, preset) ? preset : null,
    run: readRunDraft(draft.run),
  };
}

/** Whether the fields are the card's empty form. */
function isEmptyDraft(draft: TwinDraft): boolean {
  return draft.activePreset === null
    && isDefaultRun(draft.run)
    && draft.signalsJson === EMPTY_SIGNALS
    && JSON.stringify(draft.subject) === JSON.stringify(EMPTY_SUBJECT)
    && JSON.stringify(draft.intervention) === JSON.stringify(EMPTY_INTERVENTION);
}

/** What a JSON field holds: `empty` while nothing is written in it, else the object or the list it reads as, or undefined where it reads as neither. */
function jsonField<T extends object>(value: string, empty: T): T | undefined {
  if (!value.trim()) return empty;
  try {
    const read: unknown = JSON.parse(value);
    return typeof read === 'object' && read !== null && Array.isArray(read) === Array.isArray(empty) ? read as T : undefined;
  } catch {
    return undefined;
  }
}

export function InterventionDemoCard({
  onResult, onError, onAnswerLost, onRunStart, onLaunch,
  shown = true, entry = null, impressions, opening, underWay = false, onNoneLeft, onStage, onDraft, onRunLine,
}: InterventionDemoCardProps) {
  // Read when the request goes out: the server may have answered since the press.
  const facts = useServerFacts();
  const factsNow = useRef(facts);
  factsNow.current = facts;
  // What the page does with a run, as it stands when the run starts, which can be a read of the day's count after the press.
  const pageNow = useRef<TwinPage>({ onResult });
  pageNow.current = { onRunStart, onLaunch, onResult, onError, onAnswerLost };
  // A twin scenario the address names fills the card with its example, in place of a kept draft.
  const [kept] = useState<TwinDraft | null>(() => {
    const named = presetFromAddress();
    if (!named) return readTwinDraft();
    const p = PRESETS[named];
    // The example opens on its own world, under the default decider, for the turns a twin takes unset.
    return { subject: p.subject, intervention: p.intervention, signalsJson: p.signalsJson, activePreset: named, run: DEFAULT_RUN_DRAFT };
  });
  const [subject, setSubject] = useState<SubjectForm>(kept?.subject ?? EMPTY_SUBJECT);
  const [intervention, setIntervention] = useState<InterventionForm>(kept?.intervention ?? EMPTY_INTERVENTION);
  const [signalsJson, setSignalsJson] = useState<string>(kept?.signalsJson ?? EMPTY_SIGNALS);
  // How far the start has come, null while none is out; and why the last one brought no run.
  const [started, setStarted] = useState<'checking' | 'starting' | null>(null);
  const [failure, setFailure] = useState<TwinFailure | null>(null);
  // A press is taken once: a second one before the page draws the first starts nothing.
  const pressed = useRef(false);
  // Each start's place: what a run the visitor stopped or left comes to later is no word on one started since.
  const starts = useRef(0);
  // The page has the end of this tab's twin, or stopped it, or left it. The start is over then, also where a stopped
  // run's request is still out, answered once its last model call is back: Start takes the next run at once. One the
  // page left while the server was yet to open it waits until it opens, for it would replace a run started before then.
  const ran = useRef(false);
  useEffect(() => {
    if (underWay) {
      ran.current = true;
    } else if (ran.current && opening === false) {
      ran.current = false;
      starts.current += 1;
      pressed.current = false;
      setStarted(null);
    }
  }, [underWay, opening]);
  const stage: TwinStage | null = started === 'starting' && opening === false ? 'running' : started ?? (underWay ? 'running' : null);
  const running = stage !== null;
  useEffect(() => { onStage?.(stage); }, [stage, onStage]);
  // The run that opened took one of the day's free runs, which both tabs count.
  useEffect(() => {
    if (stage === 'running') void factsNow.current.rateLimit.refresh();
  }, [stage]);
  // The page comes back from Watch to say why: focus goes to the key, under the sentence that says it.
  const startKey = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failure) startKey.current?.focus();
  }, [failure]);
  const turnsField = useRef<HTMLInputElement>(null);

  const [activePreset, setActivePreset] = useState<string | null>(kept?.activePreset ?? null);

  // The run's world, decider and turns. The world opens on the chosen example's own scenario, where it has one.
  const exampleScenario = activePreset ? PRESETS[activePreset]?.scenario : undefined;
  const twinRun = useTwinRun(kept?.run ?? DEFAULT_RUN_DRAFT, exampleScenario ? {
    id: exampleScenario.id,
    name: exampleScenario.name,
    size: { people: exampleScenario.people, noun: exampleScenario.noun.many, one: exampleScenario.noun.one, turns: exampleScenario.turns },
  } : null);
  const runDraft = twinRun.draft;

  // The fields are this tab's draft: kept for a reload or Back, and told to the tab row.
  useEffect(() => {
    const draft: TwinDraft = { subject, intervention, signalsJson, activePreset, run: runDraft };
    const empty = isEmptyDraft(draft);
    writeDraft('twin', empty ? '' : JSON.stringify(draft));
    onDraft?.(!empty);
  }, [subject, intervention, signalsJson, activePreset, runDraft, onDraft]);

  // The scenario the address named is applied once: the parameter leaves the address, so a reload keeps the visitor's edits.
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (!url.searchParams.has(TWIN_SCENARIO_PARAM)) return;
      url.searchParams.delete(TWIN_SCENARIO_PARAM);
      window.history.replaceState(window.history.state, '', url.toString());
    } catch {
      // An address that cannot be rewritten keeps the parameter.
    }
  }, []);

  const loadPreset = (key: string) => {
    const p = PRESETS[key];
    if (!p) return;
    setSubject(p.subject);
    setIntervention(p.intervention);
    setSignalsJson(p.signalsJson);
    setActivePreset(key);
    twinRun.followExample();
  };

  const clearForm = () => {
    setSubject(EMPTY_SUBJECT);
    setIntervention(EMPTY_INTERVENTION);
    setSignalsJson(EMPTY_SIGNALS);
    setActivePreset(null);
    twinRun.clear();
  };

  const profile = jsonField<Record<string, unknown>>(subject.profileJson, {});
  const signals = jsonField<Array<Record<string, unknown>>>(signalsJson, []);

  // What the run waits for, said above Start. A subject or a change given no id takes one from its name. Facts written as
  // JSON that cannot be read hold the run: it would play, and count, without them.
  const waitsFor = !subject.name.trim() || !intervention.name.trim() ? NAME_THE_TWIN
    : !intervention.description.trim() ? DESCRIBE_THE_CHANGE
      : profile === undefined ? PROFILE_NOT_JSON
        : signals === undefined ? SIGNALS_NOT_JSON
          : twinRun.turns === null ? figureRange('Turns', { min: TWIN_TURN_BOUNDS.min, max: twinRun.mostTurns })
            : null;

  // Read on each render: the Settings tab may have saved a key since.
  const who = payer(facts, readLaunchSettings(safeLocalStorage()).overrides);

  // The tab row's line: the twin's world, then its turns, and on the host's keys about how long.
  const short = `Digital twin · ${twinRun.world.name}`;
  const whole = [
    short,
    twinRun.turns === null ? null : countOf(twinRun.turns, 'turn', 'turns'),
    twinRun.turns === null || who !== 'host' ? null : `about ${minutesFigure(minutesForTurns(twinRun.turns))}${NBSP}min`,
  ].filter(Boolean).join(' · ');
  useEffect(() => { onRunLine?.({ short, whole }); }, [short, whole, onRunLine]);

  /** The run the fields make, as they stand at the press. */
  const runOfFields = (turns: number): TwinRunToStart => {
    const { world, decider, deciderName, clock } = twinRun;
    // What the chosen example carries beyond the form's fields: its subject's markers and its intervention's risks.
    const example = activePreset ? PRESETS[activePreset] : undefined;
    const subjectPayload = {
      id: subject.id.trim() || idFromName(subject.name, 'subject'),
      name: subject.name.trim(),
      profile: subject.description.trim()
        ? { ...profile, description: subject.description.trim() }
        : profile ?? {},
      signals: signals ?? [],
      markers: example?.markers ?? [],
    };
    const durationValueNum = Number(intervention.durationValue);
    // An empty field says nothing of the follow-through: a share of 0 is a figure of its own.
    const adherenceNum = intervention.adherence.trim() === '' ? NaN : Number(intervention.adherence);
    const interventionPayload = {
      id: intervention.id.trim() || idFromName(intervention.name, 'change'),
      name: intervention.name.trim(),
      description: intervention.description.trim(),
      duration: Number.isFinite(durationValueNum) && durationValueNum > 0
        ? { value: durationValueNum, unit: intervention.durationUnit.trim() || 'weeks' }
        : undefined,
      adherenceProfile: Number.isFinite(adherenceNum)
        ? { expected: Math.max(0, Math.min(1, adherenceNum)), ...(example?.risks ? { risks: example.risks } : {}) }
        : undefined,
    };
    // What Watch shows beside the change: the run's world, its decider and the line the card shows under Duration. A
    // press before the world's clock is in hand leaves Watch to read it.
    const { duration } = interventionPayload;
    const runFacts: TwinRunFacts = {
      world: world.name,
      worldId: world.id,
      decider: deciderName,
      turns,
      ...(clock
        ? { lasts: changeSpanLine({ times: turnTimes(clock, turns), unit: clock.unit, duration }) }
        : { unread: { worldId: world.id, turns, ...(duration ? { duration } : {}) } }),
    };

    return {
      // The world, the decider and the turns the Run group holds.
      request: { subject: subjectPayload, intervention: interventionPayload, ...twinRunRequest({ world, decider, turns }) },
      watch: {
        subject: { id: subjectPayload.id, name: subjectPayload.name, profile: subjectPayload.profile },
        intervention: {
          id: interventionPayload.id,
          name: interventionPayload.name,
          description: interventionPayload.description,
          duration: interventionPayload.duration,
          run: runFacts,
        },
      },
    };
  };

  /** `fromWatch` where Watch asked for it, after a run that failed there. */
  const start = async (fromWatch = false) => {
    const { turns } = twinRun;
    if (pressed.current || running || waitsFor !== null || turns === null) return;
    pressed.current = true;
    starts.current += 1;
    const place = starts.current;
    setFailure(null);
    const transportError = visitorKeyTransportError(twinCallFields());
    if (transportError) {
      pressed.current = false;
      setFailure({ kind: 'visitor-key-transport', words: transportError });
      return;
    }
    // The press, by the Run tab it was made on and the payer the notice names.
    sendEvent('mk_start', { tab: 'twin', key: who });
    const run = runOfFields(turns);
    try {
      if (who === 'host') {
        // The count may have been spent since the page read it, on either tab: read it again, and post nothing when none is left.
        setStarted('checking');
        const fresh = await factsNow.current.rateLimit.refresh();
        if (fresh.status === 'ready' && fresh.answer?.remaining === 0) {
          if (fromWatch) onNoneLeft?.();
          return;
        }
      }
      setStarted('starting');
      const failed = await launchTwin(run, pageNow.current, () => factsNow.current);
      if (place !== starts.current) return;
      // The day's limit was met since the count was read: both tabs say so, with the refusal's own reset time.
      if (failed?.kind === 'limit') factsNow.current.markLimitMet(failed.resetAt, failed.scope);
      // The server may hold the run's world no more: its list is read again, so the card stops offering it.
      if (failed?.kind === 'other') twinRun.refreshWorlds();
      setFailure(failed?.kind === 'limit' ? null : failed);
      // A refused run gives its free run back, and one that ended spent it: the count is read again either way.
      if (who === 'host') void factsNow.current.rateLimit.refresh();
    } finally {
      if (place === starts.current) {
        pressed.current = false;
        setStarted(null);
      }
    }
  };

  // What Watch asks of the card: the same twin once more after a failure, and the fields of a twin opened from its record.
  const runAgain = useRef<() => boolean>(() => false);
  runAgain.current = () => {
    if (pressed.current || running || waitsFor !== null || (who === 'host' && noFreeRunLeft(facts))) return false;
    // A key this page may not send holds the run, and the band says so.
    const held = visitorKeyTransportError(twinCallFields()) !== undefined;
    void start(true);
    return !held;
  };
  const takeDraft = useRef<() => void>(() => undefined);
  takeDraft.current = () => {
    const draft = readTwinDraft();
    if (!draft || running) return;
    setSubject(draft.subject);
    setIntervention(draft.intervention);
    setSignalsJson(draft.signalsJson);
    setActivePreset(draft.activePreset);
    twinRun.restore(draft.run);
  };
  useEffect(() => {
    const again = (event: Event) => {
      if (runAgain.current()) event.preventDefault();
    };
    const take = () => takeDraft.current();
    window.addEventListener(TWIN_AGAIN, again);
    window.addEventListener(TWIN_DRAFT_KEPT, take);
    return () => {
      window.removeEventListener(TWIN_AGAIN, again);
      window.removeEventListener(TWIN_DRAFT_KEPT, take);
    };
  }, []);

  // What the twin runs of its world where that is less than the world names, said once under the examples.
  const activeCap = twinRun.sizeLine;

  // The change's duration as the request sends it, set against the times the run's turns stand at.
  const durationShown = Number(intervention.durationValue);
  const lastsLine = twinRun.turns === null ? null
    : twinRun.clock
      ? changeSpanLine({
        times: turnTimes(twinRun.clock, twinRun.turns),
        unit: twinRun.clock.unit,
        duration: Number.isFinite(durationShown) && durationShown > 0
          ? { value: durationShown, unit: intervention.durationUnit.trim() || 'weeks' }
          : null,
      })
      : twinRun.clockFailed
        ? `The length of a turn in ${twinRun.world.name} did not load, so the change cannot be placed against its turns.`
        : null;

  const card = (
    <div className={styles.card}>
      <div className={styles.heading}>
        <h2 className={styles.title} data-text="heading">Run a digital twin</h2>
        <span className={styles.eyebrow}>any subject · any intervention</span>
      </div>
      <p className={styles.copy}>
        Define a subject (patient, market segment, jurisdiction, vehicle, anything) and an intervention to apply to it.
        Paracosm runs a real LLM-driven simulation across a five-department analysis team and returns a typed RunArtifact
        with the trajectory.
      </p>

      {/* The examples stay one row: where they do not fit, the row scrolls
          sideways with its Previous and Next keys. */}
      <div className={styles.presetRow}>
        <span className={styles.presetLabel}>Examples</span>
        <OneRowScroller label="examples" className={styles.presetScroller} rowClassName={styles.presetKeys}>
          {Object.entries(PRESETS).map(([key, preset]) => (
            <button
              key={key}
              type="button"
              onClick={() => loadPreset(key)}
              aria-pressed={activePreset === key}
              className={`${styles.presetButton} ${activePreset === key ? styles.presetButtonActive : ''}`}
              disabled={running}
            >
              {preset.label}
            </button>
          ))}
          {/* An empty form is a start as an example is, so Clear ends their row and stands alone on none. */}
          <button type="button" onClick={clearForm} className={styles.presetButton} disabled={running}>
            Clear
          </button>
        </OneRowScroller>
      </div>
      {activePreset && (
        <p className={styles.presetBlurb} data-testid="twin-example-blurb">{PRESETS[activePreset].blurb}</p>
      )}
      {activeCap && (
        <p className={styles.presetCap} data-testid="twin-example-cap">{activeCap}</p>
      )}

      <div className={styles.formGrid}>
        <fieldset className={styles.formCell} disabled={running}>
          <legend className={styles.formLegend}>Subject</legend>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>ID</span>
            <input
              type="text"
              value={subject.id}
              onChange={(e) => setSubject((s) => ({ ...s, id: e.target.value }))}
              placeholder="persona-dana"
              className={styles.input}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Name</span>
            <input
              type="text"
              value={subject.name}
              onChange={(e) => setSubject((s) => ({ ...s, name: e.target.value }))}
              placeholder="Dana Okafor"
              className={styles.input}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Description</span>
            <textarea
              value={subject.description}
              onChange={(e) => setSubject((s) => ({ ...s, description: e.target.value }))}
              placeholder="Age, key attributes, baseline state."
              className={styles.textarea}
              rows={3}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Profile (JSON)</span>
            <textarea
              value={subject.profileJson}
              aria-invalid={profile === undefined || undefined}
              onChange={(e) => setSubject((s) => ({ ...s, profileJson: e.target.value }))}
              placeholder='{"age": 31, "job": "shift nurse", "device": "phone"}'
              className={`${styles.textarea} ${styles.mono}`}
              rows={5}
              spellCheck={false}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Signals (JSON)</span>
            <textarea
              value={signalsJson}
              aria-invalid={signals === undefined || undefined}
              onChange={(e) => setSignalsJson(e.target.value)}
              placeholder='[{"label":"sessions a week","value":4}]'
              className={`${styles.textarea} ${styles.mono}`}
              rows={4}
              spellCheck={false}
            />
          </label>
        </fieldset>

        <fieldset className={styles.formCell} disabled={running}>
          <legend className={styles.formLegend}>Intervention</legend>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>ID</span>
            <input
              type="text"
              value={intervention.id}
              onChange={(e) => setIntervention((iv) => ({ ...iv, id: e.target.value }))}
              placeholder="three-step-setup"
              className={styles.input}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Name</span>
            <input
              type="text"
              id={TWIN_CHANGE_FIELD}
              value={intervention.name}
              onChange={(e) => setIntervention((iv) => ({ ...iv, name: e.target.value }))}
              placeholder="Three-step setup"
              className={styles.input}
            />
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Description</span>
            <textarea
              value={intervention.description}
              onChange={(e) => setIntervention((iv) => ({ ...iv, description: e.target.value }))}
              placeholder="First use asks three questions in place of twelve and offers a worked example."
              className={styles.textarea}
              rows={5}
            />
          </label>
          <div className={styles.fieldRow}>
            <label className={`${styles.field} ${styles.fieldThird}`}>
              <span className={styles.fieldLabel}>Duration</span>
              <input
                type="number"
                min="1"
                value={intervention.durationValue}
                onChange={(e) => setIntervention((iv) => ({ ...iv, durationValue: e.target.value }))}
                className={styles.input}
              />
            </label>
            <label className={`${styles.field} ${styles.fieldThird}`}>
              <span className={styles.fieldLabel}>Unit</span>
              <select
                value={intervention.durationUnit}
                onChange={(e) => setIntervention((iv) => ({ ...iv, durationUnit: e.target.value }))}
                className={styles.input}
              >
                <option value="days">days</option>
                <option value="weeks">weeks</option>
                <option value="months">months</option>
                <option value="quarters">quarters</option>
                <option value="years">years</option>
              </select>
            </label>
            <label className={`${styles.field} ${styles.fieldThird}`}>
              <span className={styles.fieldLabel}>Adherence</span>
              <input
                type="number"
                min="0"
                max="1"
                step="0.05"
                value={intervention.adherence}
                onChange={(e) => setIntervention((iv) => ({ ...iv, adherence: e.target.value }))}
                className={styles.input}
              />
            </label>
          </div>
          {/* How long the change lasts against the run: the span its turns cover, and where the change's end falls. */}
          {lastsLine && <p className={styles.note} data-testid="twin-lasts">{lastsLine}</p>}
        </fieldset>

        <TwinRunFields run={twinRun} disabled={running} turnsField={turnsField} />
      </div>

      {twinRun.turns !== null && (
        <p className={styles.note} data-testid="twin-settings-line">
          {twinRun.turns} {twinRun.turns === 1 ? 'turn' : 'turns'} · seed {TWIN_SEED} · economy preset
        </p>
      )}
    </div>
  );

  return (
    <div className={styles.screen} data-run-screen>
      {card}
      {shown && (
        <TwinStartBand
          entry={entry}
          impressions={impressions}
          stage={stage}
          waitsFor={waitsFor}
          subject={subject.name}
          turns={twinRun.turns}
          failure={failure}
          startKey={startKey}
          onStart={() => { void start(); }}
          onSetTurns={() => turnsField.current?.focus()}
        />
      )}
    </div>
  );
}
