/**
 * The Run tab's first screen: the input phase of the Quickstart view, as a
 * first-time visitor meets it. In order: the scenario line (the scenario's
 * name, what the run does and its figures), the shared colony panel (the
 * living grid at turn 0, drawn once), the run's size in the leaders'
 * heading row, the note that the leaders are fictional, the leaders, the AI
 * and adults notes, Start with its run line and notice, the other scenarios,
 * and Write your own scenario.
 *
 * The run's size is the visitor's to choose on their own key or on a server
 * that is not the hosted demo, and the address holds it; a run on the
 * host's keys is a pair. Every part is written for that one size.
 *
 * A draft of 200 characters or more in Write your own scenario holds Start,
 * which links to the draft and can clear it.
 *
 * The screen tells the page the run's turns, which the How it works card
 * names from any tab, and tells the Run tab's row whether a run is starting,
 * whether the brief holds a draft, and the run line the row shows from
 * 1,100 px. The brief is kept as this tab's draft, so a reload or Back keeps
 * it; a landing prompt in the address comes first.
 *
 * The parts kept from the earlier screen (the launch error, the replay link
 * and the digital twin card) come in as children and stand after the first
 * screen, outside its root, until each is rebuilt to the first screen's
 * figures and moved inside it.
 *
 * @module paracosm/dashboard/quickstart/first-screen/RunFirstScreen
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { KEY_OVERRIDES_CHANGED } from '../../../hooks/useLastLaunchConfig';
import { useScenarioContext, useScenarioReady } from '../../../App';
import { readPromptFromUrl, SeedInput, type SeedInputProps } from '../SeedInput';
import { readDraft, writeDraft } from '../builder-draft';
import type { RunSectionLine } from '../RunSectionTabs';
import { effectiveTurns, minutesForTurns, payer, readLaunchSettings, safeLocalStorage } from './effectiveLaunch';
import { FictionalNote, FirstScreenNotes } from './FirstScreenNotes';
import { formatResetTime } from './launchFailure';
import { LeaderPair } from './LeaderPair';
import { OtherScenarios } from './OtherScenarios';
import { RunSize } from './RunSize';
import { useTellRunTurns } from './runTurns';
import { resolveRunSizes, sizeMode } from './runSize.helpers';
import { ScenarioLine } from './ScenarioLine';
import { SharedColonyPanel } from './SharedColonyPanel';
import { StartBand, type RunEntry, type RunImpressions, type StartRun } from './StartBand';
import { noFreeRunLeft, useServerFacts } from './useServerFacts';
import { useRunSetup } from './useRunSetup';
import { countOf, leadersCount, minutesFigure, WRITE_YOUR_OWN } from './words';
import styles from './RunFirstScreen.module.scss';

/** The shortest draft the paste form takes: a draft this long holds Start. */
const DRAFT_HOLDS_AT = 200;

export interface RunFirstScreenProps {
  entry: RunEntry | null;
  /** Starts the run Start launches. */
  onStart: StartRun;
  /** Compiles and runs the scenario written in Write your own scenario. */
  onSeedReady: SeedInputProps['onSeedReady'];
  /** Told true from Start's press until the run opens or fails. */
  onStarting?: (starting: boolean) => void;
  /** Told whether the brief holds a draft. */
  onDraft?: (holds: boolean) => void;
  /** Told the run line the Run tab's row shows, once the scenario and its payer are known. */
  onRunLine?: (line: RunSectionLine | null) => void;
  /** False while the Run tab's Digital twin tab hides this screen: its view is counted once it shows. */
  shown?: boolean;
  /** The views counted for this entry to Run, kept by the Run tab across this screen's returns. */
  impressions?: { current: RunImpressions };
  /** The kept parts of the earlier screen, shown after the first screen. */
  children?: ReactNode;
}

/**
 * The brief a page opens with: a landing prompt in the address the first time
 * this tab opens it, else this tab's kept draft. Once the tab has opened a
 * prompt, the kept draft is the visitor's own edit of it, which a reload,
 * Back or a failed launch keeps; another prompt starts a new brief.
 */
function firstBrief(): string {
  return startsNewBrief() ? readPromptFromUrl() : readDraft('simulation:write');
}

/** Whether the address holds a landing prompt this tab has not opened before, which starts a new brief. */
function startsNewBrief(): boolean {
  const prompt = readPromptFromUrl();
  return prompt !== '' && readDraft('simulation:prompt') !== prompt;
}

/**
 * The link a kept brief was read from, restored with it so its compile names
 * that link again; a new brief from a landing prompt, and an empty one, have none.
 */
function firstLink(): string | undefined {
  if (startsNewBrief() || readDraft('simulation:write').trim() === '') return undefined;
  return readDraft('simulation:link') || undefined;
}

type FirstScreenProps = Pick<RunFirstScreenProps, 'entry' | 'onStart' | 'onSeedReady' | 'onStarting' | 'onDraft' | 'onRunLine' | 'shown' | 'impressions'>;

function FirstScreen({ entry, onStart, onSeedReady, onStarting, onDraft, onRunLine, shown = true, impressions }: FirstScreenProps) {
  const facts = useServerFacts();
  const scenario = useScenarioContext();
  const scenarioReady = useScenarioReady();
  const limits = resolveRunSizes(facts.adminConfig);
  const { size, setSize } = useRunSetup(limits.bounds);
  // From Start's press until the run opens or fails, the size cannot change,
  // no other scenario loads and the paste form starts no second run.
  const [starting, setStarting] = useState(false);
  // The paste form's draft, held here so Start can wait for it.
  const [draft, setDraft] = useState(firstBrief);
  useEffect(() => {
    writeDraft('simulation:write', draft);
    onDraft?.(draft.trim().length > 0);
  }, [draft, onDraft]);
  // The link the brief was read from, kept with it as this tab's draft; a brief emptied keeps none.
  const [link, setLink] = useState(firstLink);
  useEffect(() => {
    if (draft.trim() === '' && link !== undefined) setLink(undefined);
  }, [draft, link]);
  useEffect(() => { writeDraft('simulation:link', link ?? ''); }, [link]);
  // The landing prompt this brief started from, so a later open of the same link keeps the visitor's edit.
  useEffect(() => {
    const prompt = readPromptFromUrl();
    if (prompt) writeDraft('simulation:prompt', prompt);
  }, []);
  useEffect(() => { onStarting?.(starting); }, [starting, onStarting]);
  const goToDraft = useRef<() => void>(() => undefined);
  const registerGoToDraft = useCallback((go: () => void) => { goToDraft.current = go; }, []);

  const [, refreshPayer] = useState(0);
  useEffect(() => {
    const refresh = () => refreshPayer(revision => revision + 1);
    window.addEventListener(KEY_OVERRIDES_CHANGED, refresh);
    return () => window.removeEventListener(KEY_OVERRIDES_CHANGED, refresh);
  }, []);

  // Read on each render: the Settings tab may have saved a key since.
  const settings = readLaunchSettings(safeLocalStorage());
  const who = payer(facts, settings.overrides);
  const mode = sizeMode({ payer: who, adminConfig: facts.adminConfig.status, rateLimit: facts.rateLimit.status });
  // A run that is not the visitor's to size is a pair, whatever the address says.
  const runSize = mode === 'pair' ? limits.free : size;
  // The run's turns, for the How it works card, once the scenario has loaded
  // and the server has said whose keys a run uses: the scenario line's rule.
  const payerKnown = who === 'own' || facts.adminConfig.status !== 'loading';
  const turns = scenarioReady && payerKnown ? effectiveTurns(facts, scenario, settings, who) : null;
  useTellRunTurns(turns);

  // The row's run line: the scenario and its leaders, then its turns, and on the host's keys about how long.
  const scenarioName = scenario.labels.name;
  const short = turns === null ? null : `${scenarioName} · ${leadersCount(runSize)}`;
  const minutes = turns === null || who !== 'host' ? null : minutesForTurns(turns);
  const whole = short === null || turns === null ? null
    : [short, countOf(turns, 'turn', 'turns'), minutes === null ? null : `about ${minutesFigure(minutes)}\u00a0min`].filter(Boolean).join(' · ');
  useEffect(() => {
    onRunLine?.(short === null || whole === null ? null : { short, whole });
  }, [short, whole, onRunLine]);

  // No free run left on the host's keys: the paste form says so above its key, with the reset time.
  const resetAt = facts.rateLimit.status === 'ready' ? facts.rateLimit.answer?.resetAt : undefined;
  const atLimit = who === 'host' && noFreeRunLeft(facts)
    ? { resetTime: resetAt === undefined ? undefined : formatResetTime(resetAt) || undefined }
    : null;
  const held = draft.trim().length >= DRAFT_HOLDS_AT
    ? { onGo: () => goToDraft.current(), onClear: () => setDraft('') }
    : null;

  return (
    <div className={styles.screen} data-testid="run-first-screen">
      <ScenarioLine size={runSize} />
      <SharedColonyPanel size={runSize} />
      <RunSize size={runSize} limits={limits} mode={mode} onSize={setSize} locked={starting} />
      <FictionalNote />
      <LeaderPair size={runSize} payer={who} />
      <FirstScreenNotes />
      <StartBand entry={entry} shown={shown} impressions={impressions} size={runSize} onStart={onStart} onBusy={setStarting} draft={held} />
      <OtherScenarios locked={starting} />
      <section className={styles.writeYourOwn} data-testid="write-your-own" aria-labelledby="write-your-own-heading">
        <h2 className={styles.heading} id="write-your-own-heading" data-text="heading">{WRITE_YOUR_OWN}</h2>
        <SeedInput
          variant="pasteOnly"
          locked={starting}
          payer={who}
          batch={facts.adminConfig.batch?.maxConcurrency}
          atLimit={atLimit}
          onSeedReady={onSeedReady}
          seedText={draft}
          onSeedTextChange={setDraft}
          sourceUrl={link}
          onSourceUrlChange={setLink}
          registerGoToDraft={registerGoToDraft}
        />
      </section>
    </div>
  );
}

export function RunFirstScreen({ entry, onStart, onSeedReady, onStarting, onDraft, onRunLine, shown, impressions, children }: RunFirstScreenProps) {
  return (
    <>
      <FirstScreen entry={entry} onStart={onStart} onSeedReady={onSeedReady} onStarting={onStarting} onDraft={onDraft} onRunLine={onRunLine} shown={shown} impressions={impressions} />
      {children}
    </>
  );
}
