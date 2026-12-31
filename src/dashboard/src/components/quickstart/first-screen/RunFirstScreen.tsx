import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KEY_OVERRIDES_CHANGED } from '../../../hooks/useLastLaunchConfig';
import { useScenarioContext, useScenarioLoad, useScenarioReady } from '../../../App';
import { readPromptFromUrl } from '../SeedInput';
import { BriefCompiler, type BriefNext, type BriefSteps, type LoadedScenario } from '../BriefCompiler';
import { readReplacedBrief, readSimulationBrief, replacedOnChoice, writeReplacedBrief, writeSimulationBrief, type SimulationBrief } from '../builder-draft';
import { exampleIn } from '../quickstart-templates';
import type { RunSectionLine } from '../RunSectionTabs';
import { effectiveTurns, minutesForTurns, payer, readLaunchSettings, safeLocalStorage } from './effectiveLaunch';
import { FictionalNote, FirstScreenNotes } from './FirstScreenNotes';
import { LeaderPair } from './LeaderPair';
import { RunSize } from './RunSize';
import { useTellRunTurns } from './runTurns';
import { resolveRunSizes, sizeMode } from './runSize.helpers';
import { ScenarioLine } from './ScenarioLine';
import { loadedAtOnce } from './ScenarioPicker';
import { SharedColonyPanel } from './SharedColonyPanel';
import { StartBand, type RunEntry, type RunImpressions, type StartRun } from './StartBand';
import { useServerFacts } from './useServerFacts';
import { useRunSetup } from './useRunSetup';
import { countOf, leadersCount, minutesFigure } from './words';
import { LinkedScenarioNote } from './LinkedScenarioNote';
import { onePressAsked } from './onePress';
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
function firstBrief(prompt: string): SimulationBrief {
  const saved = readSimulationBrief();
  if (prompt && prompt !== saved.prompt) return { brief: prompt, prompt };
  // Blank space alone is no brief: the field then shows the loaded scenario's text.
  return saved.brief.trim() === '' ? { brief: '', prompt: saved.prompt } : saved;
}

type FirstScreenProps = Pick<RunFirstScreenProps, 'entry' | 'onStart' | 'onStarting' | 'onDraft' | 'onRunLine' | 'shown' | 'impressions'>;

const FirstScreen = memo(function FirstScreen({ entry, onStart, onStarting, onDraft, onRunLine, shown = true, impressions }: FirstScreenProps) {
  const facts = useServerFacts();
  const scenario = useScenarioContext();
  const scenarioReady = useScenarioReady();
  const { failed: scenarioFailed } = useScenarioLoad();
  const limits = resolveRunSizes(facts.adminConfig);
  const { size, setSize } = useRunSetup(limits.bounds);
  // From Start's press until the run opens or fails, the size cannot change,
  // no other scenario loads and the paste form starts no second run.
  const [starting, setStarting] = useState(false);
  const [prompt] = useState(readPromptFromUrl);
  // A run key's press (onePress.ts): a what-if in the address is compiled and
  // loaded first, by the brief; any other press starts the loaded scenario.
  const [onePress] = useState<'compile' | 'start' | null>(() => (onePressAsked() ? (prompt ? 'compile' : 'start') : null));
  // A what-if a run key sent is compiled as sent, whatever this tab kept of an earlier one.
  const [initial] = useState<SimulationBrief>(() => (onePress === 'compile' ? { brief: prompt, prompt } : firstBrief(prompt)));
  // The paste form's draft, held here so Start can wait for it.
  const [draft, setDraft] = useState(initial.brief);
  // Whether the brief field is the visitor's own. While it is not, the field
  // shows the loaded scenario's text, which is no draft: Start runs that scenario.
  const [own, setOwn] = useState(initial.brief !== '');
  // The scenario on screen as the brief section names and shows it: as its file states it from the first draw, then as
  // the scenario dropdown tells it.
  const [told, setLoaded] = useState<LoadedScenario | null>(null);
  const stated = useMemo(() => loadedAtOnce(scenario), [scenario]);
  /** The brief's new words: an edit of the field makes it the visitor's own even when it empties it; emptied any other way, it shows the loaded scenario again. */
  const setBrief = useCallback((text: string, edited = false) => {
    setDraft(text);
    setOwn(edited || text !== '');
  }, []);
  const [link, setLink] = useState(initial.link);
  // An example picked and left as it is: the brief keeps it through a reload, and nothing calls it the visitor's draft.
  const example = own ? exampleIn(draft) : null;
  useEffect(() => {
    const hasDraft = draft.trim() !== '';
    writeSimulationBrief({ brief: draft, prompt: initial.prompt, link: hasDraft ? link : undefined });
    if (!hasDraft && link !== undefined) setLink(undefined);
    onDraft?.(hasDraft && example === null);
  }, [draft, example, initial.prompt, link, onDraft]);
  useEffect(() => { onStarting?.(starting); }, [starting, onStarting]);
  // Keep the active draft through the reload if storage cannot save the Undo copy.
  const onChosen = useCallback((scenarioName: string) => {
    const replaced = replacedOnChoice({ draft: own && example === null ? draft : '', link, kept: readReplacedBrief(), scenario: scenarioName });
    if (!writeReplacedBrief(replaced)) return;
    writeSimulationBrief({ brief: '', prompt: initial.prompt });
  }, [own, draft, example, initial.prompt, link]);
  const goToDraft = useRef<() => void>(() => undefined);
  const [compiling, setCompiling] = useState(false);
  const steps = useRef<BriefSteps>({ compile: () => undefined, load: () => undefined });
  const [next, setNext] = useState<BriefNext>({ does: 'compile' });

  // Drawn again when a key is saved, or a figure or a leader of the run is set: every part below reads them from the browser.
  const [, refreshPayer] = useState(0);
  const redraw = useCallback(() => refreshPayer(revision => revision + 1), []);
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
  // The brief's text comes with the scenario line's words: both wait for the scenario and for whose keys a run uses.
  const loaded = scenarioReady && payerKnown ? told ?? stated : null;
  const turns = scenarioReady && payerKnown ? effectiveTurns(facts, scenario, settings, who) : null;
  useTellRunTurns(turns);

  // The row's run line: the scenario and its leaders, then its turns, and on the host's keys about how long.
  const scenarioName = scenario.labels.name;
  const short = turns === null ? null : `${scenarioName} · ${leadersCount(runSize)}`;
  const minutes = turns === null || who !== 'host' ? null : minutesForTurns(turns);
  const whole = short === null || turns === null ? null
    : [short, countOf(turns, 'turn', 'turns'), minutes === null ? null : `about ${minutesFigure(minutes)}\u00a0min`].filter(Boolean).join(' · ');
  // Told before the page is drawn, so the row's line comes with the screen it names.
  useLayoutEffect(() => {
    onRunLine?.(short === null || whole === null ? null : { short, whole });
  }, [short, whole, onRunLine]);

  const hasDraft = own && draft.trim() !== '';
  const held = compiling || Boolean(next.busy) || draft.trim().length >= DRAFT_HOLDS_AT
    ? {
      compiling, hasDraft, example: example?.name ?? null, next,
      onGo: () => goToDraft.current(), onClear: () => setBrief(''), onNext: () => { if (next.does !== 'none') steps.current[next.does](); },
    }
    : null;

  return (
    <div className={styles.screen} data-testid="run-first-screen" data-run-screen>
      <LinkedScenarioNote />
      <ScenarioLine size={runSize} locked={starting} onWrite={() => goToDraft.current()} onLoaded={setLoaded} onChosen={onChosen}
        onFigures={redraw} />
      <BriefCompiler brief={draft} own={own} loaded={loaded} loadedWaits={loaded === null && !(scenarioFailed && !scenarioReady)} link={link} payer={who} size={runSize} locked={starting}
        onBrief={setBrief} onLink={setLink} onBusy={setCompiling} goToDraft={goToDraft} steps={steps} onNext={setNext}
        focusCompile={shown && prompt !== ''} onePress={onePress === 'compile'} />
      <SharedColonyPanel size={runSize} />
      <RunSize size={runSize} limits={limits} mode={mode} onSize={setSize} locked={starting} />
      <FictionalNote />
      <LeaderPair size={runSize} payer={who} settled={payerKnown} locked={starting} onSize={setSize} onLeaders={redraw} />
      <FirstScreenNotes />
      <StartBand entry={entry} shown={shown} impressions={impressions} size={runSize} onStart={onStart} onBusy={setStarting} draft={held}
        onePress={onePress === 'start'} />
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
