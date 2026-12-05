import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { KEY_OVERRIDES_CHANGED } from '../../../hooks/useLastLaunchConfig';
import { useScenarioContext, useScenarioReady } from '../../../App';
import { readPromptFromUrl } from '../SeedInput';
import { BriefCompiler, type LoadedScenario } from '../BriefCompiler';
import { readDraft, readReplacedBrief, replacedOnChoice, writeDraft, writeReplacedBrief } from '../builder-draft';
import type { RunSectionLine } from '../RunSectionTabs';
import { effectiveTurns, minutesForTurns, payer, readLaunchSettings, safeLocalStorage } from './effectiveLaunch';
import { FictionalNote, FirstScreenNotes } from './FirstScreenNotes';
import { LeaderPair } from './LeaderPair';
import { RunSize } from './RunSize';
import { useTellRunTurns } from './runTurns';
import { resolveRunSizes, sizeMode } from './runSize.helpers';
import { ScenarioLine } from './ScenarioLine';
import { SharedColonyPanel } from './SharedColonyPanel';
import { StartBand, type RunEntry, type RunImpressions, type StartRun } from './StartBand';
import { useServerFacts } from './useServerFacts';
import { useRunSetup } from './useRunSetup';
import { countOf, leadersCount, minutesFigure } from './words';
import styles from './RunFirstScreen.module.scss';

/** The shortest draft the paste form takes: a draft this long holds Start. */
const DRAFT_HOLDS_AT = 200;

export interface RunFirstScreenProps {
  entry: RunEntry | null;
  /** Starts the run Start launches. */
  onStart: StartRun;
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
  const first = startsNewBrief() ? readPromptFromUrl() : readDraft('simulation:write');
  // Blank space alone is no brief: the field then shows the loaded scenario's text.
  return first.trim() === '' ? '' : first;
}

/** Whether the address holds a landing prompt this tab has not opened before, which starts a new brief. */
function startsNewBrief(): boolean {
  const prompt = readPromptFromUrl();
  return prompt !== ''
    && readDraft('simulation:prompt') !== prompt
    && window.history.state?.paracosmRunPrompt !== prompt;
}

/**
 * The link a kept brief was read from, restored with it so its compile names
 * that link again; a new brief from a landing prompt, and an empty one, have none.
 */
function firstLink(): string | undefined {
  if (startsNewBrief() || readDraft('simulation:write').trim() === '') return undefined;
  return readDraft('simulation:link') || undefined;
}

type FirstScreenProps = Pick<RunFirstScreenProps, 'entry' | 'onStart' | 'onStarting' | 'onDraft' | 'onRunLine' | 'shown' | 'impressions'>;

const FirstScreen = memo(function FirstScreen({ entry, onStart, onStarting, onDraft, onRunLine, shown = true, impressions }: FirstScreenProps) {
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
  // Whether the brief field is the visitor's own. While it is not, the field
  // shows the loaded scenario's text, which is no draft: Start runs that scenario.
  const [own, setOwn] = useState(() => firstBrief() !== '');
  // The scenario on screen as the brief section names and shows it, told by the scenario dropdown once it stands.
  const [loaded, setLoaded] = useState<LoadedScenario | null>(null);
  /** The brief's new words: an edit of the field makes it the visitor's own even when it empties it; emptied any other way, it shows the loaded scenario again. */
  const setBrief = useCallback((text: string, edited = false) => {
    setDraft(text);
    setOwn(edited || text !== '');
  }, []);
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
  // Keep the marker on this history entry if session storage refuses it.
  // A scenario switch reloads the entry with its original prompt still in the URL.
  useEffect(() => {
    const prompt = readPromptFromUrl();
    if (!prompt || writeDraft('simulation:prompt', prompt) || window.history.state?.paracosmRunPrompt === prompt) return;
    try {
      window.history.replaceState({ ...window.history.state, paracosmRunPrompt: prompt }, '');
    } catch {
      // The open page still remembers the prompt in memory.
    }
  }, []);
  useEffect(() => { onStarting?.(starting); }, [starting, onStarting]);
  // Keep the active draft through the reload if storage cannot save the Undo copy.
  const onChosen = useCallback((scenarioName: string) => {
    const replaced = replacedOnChoice({ draft: own ? draft : '', link, kept: readReplacedBrief(), scenario: scenarioName });
    if (!writeReplacedBrief(replaced)) return;
    if (!writeDraft('simulation:write', '')) return;
    writeDraft('simulation:link', '');
  }, [own, draft, link]);
  const goToDraft = useRef<() => void>(() => undefined);
  const [prompt] = useState(readPromptFromUrl);
  const [compiling, setCompiling] = useState(false);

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

  const held = compiling || draft.trim().length >= DRAFT_HOLDS_AT
    ? { compiling, onGo: () => goToDraft.current(), onClear: () => setBrief('') }
    : null;

  return (
    <div className={styles.screen} data-testid="run-first-screen">
      <ScenarioLine size={runSize} locked={starting} onWrite={() => goToDraft.current()} onLoaded={setLoaded} onChosen={onChosen} />
      <BriefCompiler brief={draft} own={own} loaded={scenarioReady ? loaded : null} link={link} payer={who} size={runSize} locked={starting}
        onBrief={setBrief} onLink={setLink} onBusy={setCompiling} goToDraft={goToDraft}
        focusCompile={shown && prompt !== ''} />
      <SharedColonyPanel size={runSize} />
      <RunSize size={runSize} limits={limits} mode={mode} onSize={setSize} locked={starting} />
      <FictionalNote />
      <LeaderPair size={runSize} payer={who} />
      <FirstScreenNotes />
      <StartBand entry={entry} shown={shown} impressions={impressions} size={runSize} onStart={onStart} onBusy={setStarting} draft={held} />
    </div>
  );
});

export function RunFirstScreen({ entry, onStart, onStarting, onDraft, onRunLine, shown, impressions, children }: RunFirstScreenProps) {
  return (
    <>
      <FirstScreen entry={entry} onStart={onStart} onStarting={onStarting} onDraft={onDraft} onRunLine={onRunLine} shown={shown} impressions={impressions} />
      {children}
    </>
  );
}
