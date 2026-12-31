import { memo, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { sendEvent, sendRunEvent } from '../../analytics/send';
import { modelCallFields, readTabKeyOverrides, settingsModelRoute } from '../../hooks/useLastLaunchConfig';
import { sessionProviderKeys, visitorKeyTransportError } from '../settings/sessionProviderKeys';
import { CompileRequestError, compileScenarioWithPolling, type CompileScenarioResult, type CompileStatus } from './compile-poll';
import { compileStages } from './compile-stages';
import { formatResetTime } from './first-screen/launchFailure';
import { readReplacedBrief, readSimulationBrief, writeReplacedBrief, writeSimulationBrief } from './builder-draft';
import { WarningGlyph } from './first-screen/marks';
import {
  askOnePressConfirm,
  failOnePress,
  playSavedRunInstead,
  pressedInThisTab,
  setOnePressStage,
  takeOnePress,
  takeOnePressConfirm,
  useOnePressStage,
  carryOnePressWait,
} from './first-screen/onePress';
import { safeLocalStorage, type Payer } from './first-screen/effectiveLaunch';
import { useOnline } from './first-screen/useOnline';
import { markKeyRefused } from '../settings/refusedKeys';
import { limitScope, noFreeRunLeft, readLimitScope, useServerFacts, type LimitScope } from './first-screen/useServerFacts';
import {
  CHOOSE_ANOTHER,
  DOMAIN_HELP,
  DOMAIN_LABEL,
  DOMAIN_PLACEHOLDER,
  countOf,
  loadedNoText,
  loadedShown,
  loadedWithDraft,
  loadedWithExample,
  noRunLeftWords,
  readyLoaded,
  replacedByScenario,
} from './first-screen/words';
import { extractPdfText } from './pdf-extract';
import { BRIEF_HEADING, BRIEF_SOURCES, BriefField, CountWaiting, LoadedWaiting } from './BriefWaiting';
import { QUICKSTART_TEMPLATES, exampleIn } from './quickstart-templates';
import { validateSeedText, validateSeedUrl } from './QuickstartView.helpers';
import { ScenarioDetailDrawer } from './ScenarioDetailDrawer';
import { ScenarioSources } from './ScenarioSources';
import styles from './BriefCompiler.module.scss';

const SOURCES = BRIEF_SOURCES;
type Source = typeof SOURCES[number];
const SOURCE_EVENT = { Ready: 'catalog', Write: 'brief', Link: 'url', PDF: 'pdf' } as const;
const MIN = 200;
const MAX = 50_000;
const MB = 1024 * 1024;
const RESUME_MS = 10 * 60 * 1000;
/**
 * How long the page waits for a brief on a model on this computer, and
 * picks its job up again: 12 hours, as long as the server keeps it pending
 * (`LOCAL_JOB_TTL_MS` in quickstart.ts).
 */
const LOCAL_WAIT_MS = 12 * 60 * 60 * 1000;
/** A wait in words: '12 hours', '5 minutes'. */
const waitWords = (ms: number) => ms >= 3_600_000 ? `${ms / 3_600_000} hours` : `${ms / 60_000} minutes`;
/** What a compile that did not start says on Watch: the brief is too short, or is not ready to send. */
const COMPILE_NOT_STARTED = `A what-if needs at least ${MIN} characters to build a scenario from it.`;
/** What a compile refused at the day's limit says on Watch. */
const COMPILE_LIMIT = 'No scenario compile is left today for your internet address. Add your own API key in Settings to compile more.';
/** The same where the limit met is the demo's across every address. */
const COMPILE_LIMIT_DEMO = "The demo's free scenario compiles for today are used up. Add your own API key in Settings to compile now.";
const compileLimitWords = (scope: LimitScope | undefined) => scope === 'demo' ? COMPILE_LIMIT_DEMO : COMPILE_LIMIT;
/** What a compile the page stopped waiting for says. */
const COMPILE_STOPPED = 'The compile was stopped.';

/** The scenario on screen as this section shows it: its name, and its own text once the page knows it. */
export interface LoadedScenario {
  name: string;
  /** The brief it was compiled from, else the premise its file states; null when it has neither. */
  text: string | null;
  /** Whether the scenario picker can open another choice. */
  canChoose: boolean;
}

/** What the brief can do next, told to the Start band: compile, load what it made, or neither, with no compile left today. */
export type BriefNext = ({ does: 'compile' } | { does: 'load'; name: string } | { does: 'none' }) & {
  /** What the brief is at just now, so that no step can be taken yet. */
  busy?: 'reading' | 'loading';
};

/** The brief's two steps, for the Start band's key. */
export interface BriefSteps { compile: () => void; load: () => void }

interface Props {
  /** The visitor's own draft; empty while they have none. */
  brief: string;
  /**
   * True once the brief field is the visitor's: they typed in it, or an
   * example, a link or a PDF filled it. False while it shows the loaded
   * scenario's own text, which is no draft.
   */
  own: boolean;
  /** The scenario on screen, or null until it has loaded. */
  loaded: LoadedScenario | null;
  /** True while the scenario on screen is on its way: its text's place is kept, and no line says the brief is empty. */
  loadedWaits?: boolean;
  link?: string;
  payer: Payer;
  size: number;
  locked: boolean;
  /** The brief's new words. `edited` is true for the visitor's own edit of the field, which makes it theirs even when it empties it. */
  onBrief: (text: string, edited?: boolean) => void;
  onLink: (url?: string) => void;
  onBusy: (busy: boolean) => void;
  goToDraft: { current: () => void };
  /** Filled with the brief's steps, which the Start band's key presses. */
  steps: { current: BriefSteps };
  /** Told what the brief can do next each time that changes. */
  onNext: (next: BriefNext) => void;
  focusCompile?: boolean;
  /**
   * A run key's press brought a what-if in the address (onePress.ts): the
   * brief compiles it with no press of Compile and loads the scenario it
   * makes, and the page that loads it starts the run. Each stage, and what
   * stops it, is said on Watch.
   */
  onePress?: boolean;
}
interface KeptDraft { brief: string; link?: string; pdf?: string; title?: string; domain?: string }
/**
 * A replaced brief, kept for Undo, and the words that say what replaced it.
 * `scenario` names the chosen scenario whose text replaced it: that brief is
 * kept through the reload the choice starts.
 */
interface Replaced extends KeptDraft { by: string; scenario?: string }

/** The brief a chosen scenario's text took the place of, read once as the page loads on that scenario with no draft. */
function replacedByChoice(brief: string): Replaced | null {
  const kept = brief === '' ? readReplacedBrief() : null;
  return kept ? { brief: kept.brief, link: kept.link, by: replacedByScenario(kept.scenario), scenario: kept.scenario } : null;
}

/** Keeps the brief and its compile job mounted across Run and Watch. */
export const BriefCompiler = memo(function BriefCompiler({ brief, own, loaded, loadedWaits = false, link, payer, size, locked, onBrief, onLink, onBusy, goToDraft, steps, onNext, focusCompile = false, onePress = false }: Props) {
  const id = useId();
  const [source, setSource] = useState<Source>('Write');
  const [url, setUrl] = useState(link ?? '');
  const [field, setField] = useState('');
  const [pdf, setPdf] = useState<string>();
  const [linkTitle, setLinkTitle] = useState<string>();
  const [undo, setUndo] = useState<Replaced | null>(() => replacedByChoice(brief));
  // Asked for by Write your own and Go to your draft: the field comes into view, takes focus and is marked for a moment.
  const [asked, setAsked] = useState(0);
  const [marked, setMarked] = useState(false);
  const [reading, setReading] = useState('');
  const [dragging, setDragging] = useState(false);
  const [problem, setProblem] = useState('');
  const [notice, setNotice] = useState('');
  const [result, setResult] = useState<CompileScenarioResult | null>(null);
  const [read, setRead] = useState(false);
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<CompileStatus>({});
  const [since, setSince] = useState<number>();
  const [elapsed, setElapsed] = useState(0);
  /** The last refusal at a limit: when it resets, whose limit it was, and who was paying. */
  const [limitRefusal, setLimitRefusal] = useState<{ resetAt: number; scope?: LimitScope; payer: Payer; words: string }>();
  /** The job the server acknowledged, when, and how long it may be picked up again. */
  const job = useRef<{ id: string; at: number; keptMs: number } | null>(null);
  const waiting = useRef<AbortController | null>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const compileRef = useRef<HTMLButtonElement>(null);
  const promptFocused = useRef(false);
  const header = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const focusBrief = useRef(false);
  const showBrief = useRef(false);
  const online = useOnline();
  const facts = useServerFacts();
  const quota = facts.rateLimit.answer?.compile;
  const refreshCount = facts.rateLimit.refresh;
  // An address's own limit holds whoever pays. The demo's free compiles are the host's, so a
  // visitor on their own key is stopped only by a refusal their own key met.
  const spent = quota?.remaining === 0 && (quota.scope !== 'demo' || payer === 'host') ? quota : undefined;
  const refusal = limitRefusal && (limitRefusal.scope !== 'demo' || limitRefusal.payer === payer) ? limitRefusal : undefined;
  const resetAt = spent?.resetAt ?? refusal?.resetAt;
  const limited = resetAt !== undefined && resetAt > Date.now();
  const compiling = since !== undefined;
  const held = locked || compiling || loading || reading !== '';
  const length = brief.trim().length;
  // An example the visitor picked and has not touched: it is no draft of theirs.
  const example = own ? exampleIn(brief) : null;
  // The field shows the loaded scenario's own text while the visitor has no draft of their own.
  const loadedText = loaded?.text ?? '';
  const showsLoaded = !own && loadedText !== '';
  const shown = showsLoaded ? loadedText : brief;
  const waits = loadedWaits && !own;
  const scenario = result?.scenario;
  const count = status.sources?.length ?? 0;

  useEffect(() => () => waiting.current?.abort(), []);
  useEffect(() => {
    if (focusCompile && !promptFocused.current && compileRef.current) {
      promptFocused.current = true;
      compileRef.current.focus();
    }
  }, [focusCompile]);
  useEffect(() => {
    if (source === 'Write' && focusBrief.current) {
      focusBrief.current = false;
      fieldRef.current?.focus();
    }
  }, [source]);
  useEffect(() => {
    if (result) header.current?.focus();
  }, [result]);
  useEffect(() => {
    if (problem) errorRef.current?.focus();
  }, [problem]);
  useEffect(() => {
    if (since === undefined) return;
    const tick = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 5 : 1;
    const update = () => setElapsed(tick * Math.floor((Date.now() - since) / (tick * 1000)));
    update();
    const timer = window.setInterval(update, tick * 1000);
    return () => window.clearInterval(timer);
  }, [since]);
  useEffect(() => {
    if (!limited || resetAt === undefined) return;
    const timer = window.setTimeout(() => { setLimitRefusal(undefined); void refreshCount(); }, resetAt - Date.now() + 100);
    return () => window.clearTimeout(timer);
  }, [limited, resetAt, refreshCount]);
  // A brief emptied outside the field (the Start band's Clear your draft)
  // takes its compile with it, as Clear the brief does here.
  useEffect(() => {
    if (brief !== '' || (!job.current && !result && !waiting.current)) return;
    waiting.current?.abort();
    invalidate();
    setPdf(undefined);
    setLinkTitle(undefined);
  }, [brief]);
  useEffect(() => {
    goToDraft.current = () => {
      if (reading !== '') {
        sectionRef.current?.scrollIntoView({ block: 'center' });
        return;
      }
      showBrief.current = true;
      setSource('Write');
      setAsked(count => count + 1);
    };
  }, [goToDraft, reading]);
  // The Write tab is open: the field comes into the middle of the view, clear
  // of the Run tab's stuck row above and Start's bar below, takes focus, and is
  // marked for a moment. The loaded scenario's text is selected whole, so
  // typing replaces it; a draft keeps its caret.
  useEffect(() => {
    const control = fieldRef.current;
    if (!showBrief.current || source !== 'Write' || !control) return;
    showBrief.current = false;
    control.scrollIntoView({ block: 'center' });
    control.focus({ preventScroll: true });
    if (showsLoaded) control.select();
    setMarked(true);
  }, [asked, source, showsLoaded]);
  useEffect(() => {
    if (!marked) return;
    const timer = window.setTimeout(() => setMarked(false), 1000);
    return () => window.clearTimeout(timer);
  }, [marked]);
  // A brief a chosen scenario's text replaced is kept for Undo through a reload; any other Undo lasts while the page does.
  useEffect(() => {
    writeReplacedBrief(undo?.scenario ? { brief: undo.brief, link: undo.link, scenario: undo.scenario } : null);
  }, [undo]);

  function choose(next: Source) {
    if (next === source || held) return;
    setSource(next);
    setProblem('');
    sendEvent('mk_source', { how: SOURCE_EVENT[next] });
  }
  function moveSource(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? SOURCES.length - 1
      : event.key === 'ArrowLeft' ? (index + SOURCES.length - 1) % SOURCES.length
      : event.key === 'ArrowRight' ? (index + 1) % SOURCES.length : null;
    if (next === null || held) return;
    event.preventDefault();
    choose(SOURCES[next]!);
    document.getElementById(`${id}-tab-${next}`)?.focus();
  }
  function invalidate() {
    job.current = null;
    setResult(null);
    setStatus({});
    setProblem('');
    setNotice('');
  }
  function replace(next: KeptDraft) {
    invalidate();
    onBrief(next.brief.slice(0, MAX));
    onLink(next.link);
    setLinkTitle(next.title);
    setPdf(next.pdf);
  }
  /**
   * Keeps the brief being replaced for Undo. An example is no work of the
   * visitor's, and an empty brief is none either: what Undo already holds
   * from before them stays, so their own brief comes back however many
   * examples they looked at.
   */
  function keep(by: string) {
    setUndo(kept => (brief.trim() && !example ? { brief, link, pdf, title: linkTitle, domain: field, by }
      : kept ? { ...kept, by, scenario: undefined } : null));
  }
  /** An example starts the brief over: a compile under way is let go of, and with it its result and the hint typed for another brief. */
  function pickExample(seedText: string) {
    waiting.current?.abort();
    keep('Replaced your brief with the example.');
    replace({ brief: seedText });
    setField('');
    if (fieldRef.current) fieldRef.current.scrollTop = 0;
  }
  /**
   * A paste or an input over the whole brief replaces it, and with it the link
   * or PDF it came from. Paste is read on its own too: React reads some
   * browsers' paste from its fallback path, which sends no beforeinput. A
   * read-only or disabled brief (while it compiles or loads) takes no edit,
   * though the browser still fires paste on it, so its source stays.
   */
  function replacingWhole() {
    const control = fieldRef.current;
    if (!control || control.readOnly || control.disabled) return;
    if (control.value && control.selectionStart === 0 && control.selectionEnd === control.value.length) {
      onLink(undefined);
      setPdf(undefined);
    }
  }
  /** A field the visitor emptied shows the loaded scenario's text again once they leave it. */
  function leaveField() {
    if (own && brief.trim() === '') onBrief('');
  }
  function openWrite() {
    focusBrief.current = true;
    choose('Write');
  }
  /** Opens the list of scenarios at the top of the page: the phone's own select, or the key and its list. */
  function openScenarios() {
    const picker = document.querySelector<HTMLElement>('[data-testid="scenario-control"] button, [data-testid="scenario-control"] select');
    picker?.focus();
    if (picker instanceof HTMLButtonElement) picker.click();
    if (picker instanceof HTMLSelectElement && typeof picker.showPicker === 'function') {
      try { picker.showPicker(); } catch { /* The focused select still opens from its own key. */ }
    }
  }
  async function fetchLink() {
    const validation = validateSeedUrl(url);
    if (!validation.ok) { setProblem(validation.error); return; }
    setReading(`Reading ${validation.url.hostname}…`);
    setProblem('');
    try {
      const response = await fetch('/api/quickstart/fetch-seed', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: validation.url.href }),
      });
      const body = await response.json();
      if (!response.ok || typeof body.text !== 'string') {
        throw new Error(typeof body.error === 'string' ? body.error : 'This page could not be read.');
      }
      keep('Replaced your brief with the page’s text.');
      replace({ brief: body.text, link: body.sourceUrl ?? validation.url.href, title: body.title });
      focusBrief.current = true;
      setSource('Write');
    } catch (error) {
      setProblem(error instanceof Error && !(error instanceof TypeError || error instanceof SyntaxError)
        ? error.message : 'Could not read the page. Check the link and your connection.');
    } finally {
      setReading('');
    }
  }
  async function readPdf(file: File) {
    if (held) return;
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setProblem('This file is not a PDF. Choose a PDF, or paste its text into Write.');
      return;
    }
    if (file.size > 10 * MB) {
      setProblem(`This PDF is ${(file.size / MB).toLocaleString(undefined, { maximumFractionDigits: 1 })} MB; the most is 10 MB.`);
      return;
    }
    setReading('Reading the PDF…');
    setProblem('');
    try {
      const { text } = await extractPdfText(file);
      keep('Replaced your brief with the PDF’s text.');
      replace({ brief: text, pdf: file.name });
      focusBrief.current = true;
      setSource('Write');
    } catch (error) {
      setProblem((error as { code?: string }).code === 'PDF_NO_TEXT'
        ? 'No text in this PDF: it looks like a scanned image. Paste its text into Write.'
        : "Couldn't read this PDF. Choose a different PDF or paste its text into Write.");
    } finally {
      setReading('');
    }
  }

  /** Compiles the brief: answers null once the scenario is ready, else the words for what stopped it. */
  async function compile(): Promise<string | null> {
    if (held || waiting.current || !validateSeedText(brief).ok) return COMPILE_NOT_STARTED;
    const saved = job.current;
    const resume = saved && Date.now() - saved.at < saved.keptMs ? saved : null;
    if (limited && !resume) return spent || !refusal ? compileLimitWords(spent?.scope) : refusal.words;
    const callFields = modelCallFields(sessionProviderKeys(readTabKeyOverrides()), safeLocalStorage());
    const transport = visitorKeyTransportError(callFields);
    if (transport) { setProblem(transport); return transport; }
    const controller = new AbortController();
    waiting.current = controller;
    setProblem('');
    setNotice('');
    setResult(null);
    if (!resume) setStatus({});
    const now = Date.now();
    setSince(resume?.at ?? now);
    onBusy(true);
    if (!resume) sendEvent('mk_compile', { how: link ? 'url' : pdf ? 'pdf' : 'brief', key: payer });
    // With a model on this machine chosen in Settings, the brief compiles there,
    // and the page waits for it, and keeps its job, for as long as the server
    // does. A job picked up again keeps the wait it started with.
    const keptMs = resume?.keptMs ?? (settingsModelRoute(safeLocalStorage()).provider ? LOCAL_WAIT_MS : RESUME_MS);
    const waitMs = keptMs === LOCAL_WAIT_MS ? LOCAL_WAIT_MS : 5 * 60 * 1000;
    try {
      const compiled = await compileScenarioWithPolling({
        seedText: brief.trim(), sourceUrl: link, domainHint: field.trim() || undefined,
        readBeforeLoad: true, ground: true, ...callFields,
      }, {
        resumeJobId: resume?.id,
        timeoutMs: waitMs,
        signal: controller.signal,
        onJobId: jobId => { job.current = { id: jobId, at: now, keptMs }; },
        onStatus: next => { if (!controller.signal.aborted) setStatus(next); },
      });
      // Let go of as it finished, by another example's press: its scenario is not the brief's any more.
      if (controller.signal.aborted) return COMPILE_STOPPED;
      job.current = null;
      setResult(compiled);
      sendEvent('mk_compiled', { result: 'done' });
      sendRunEvent('scenario_compiled', Date.now() - (resume?.at ?? now));
      return null;
    } catch (error) {
      if (controller.signal.aborted) return COMPILE_STOPPED;
      let words: string;
      if (error instanceof CompileRequestError) {
        job.current = null;
        if (error.status === 429) {
          const scope = readLimitScope(error.body.scope);
          // On an own key the demo's limit is its web reading, which the server's answer names.
          const words = scope === 'demo' && payer !== 'host' ? error.message : compileLimitWords(scope);
          setLimitRefusal({ resetAt: error.body.resetAt ?? quota?.resetAt ?? Date.now() + RESUME_MS, scope, payer, words });
          sendEvent('mk_compiled', { result: 'refused_limit' });
          return words;
        }
        if (error.body.code === 'key_refused') markKeyRefused(error.body.provider);
        words = error.status === 503 && error.body.capacity
          ? `The server is compiling ${error.body.capacity} other scenarios. Try again in a minute.`
          : error.body.code === 'key_refused' ? `The compile failed: ${error.message} Check it in Settings.`
            : `The compile failed: ${error.message} Press Compile to try again.`;
        setProblem(words);
      } else if (error instanceof Error && error.message.startsWith('Compile is taking longer')) {
        words = `The compile is taking longer than ${waitWords(waitMs)}. The server keeps working; press Compile again in a minute to pick up its result.`;
        setProblem(words);
        sendEvent('mk_compiled', { result: 'timeout' });
        return words;
      } else {
        words = 'Could not reach the compiler. Check your connection and press Compile again.';
        setProblem(words);
      }
      sendEvent('mk_compiled', { result: 'failed' });
      return words;
    } finally {
      waiting.current = null;
      setSince(undefined);
      onBusy(false);
      void refreshCount();
    }
  }
  /** Loads the compiled scenario with the page's reload: answers false when it could not. */
  async function load(): Promise<boolean> {
    if (!result || held) return false;
    setLoading(true);
    setProblem('');
    try {
      const response = await fetch('/scenario/switch', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: result.scenarioId }),
      });
      if (!response.ok) throw new Error();
      replace({ brief: '' });
      onLink(undefined);
      writeSimulationBrief({ brief: '', prompt: readSimulationBrief().prompt });
      const current = new URL(window.location.href);
      current.searchParams.delete('prompt');
      carryOnePressWait();
      window.location.replace(current.href);
      return true;
    } catch {
      setProblem('The scenario could not be loaded. Press Load it to try again.');
      setLoading(false);
      return false;
    }
  }

  // A run key's press with a what-if: once the server has said whose keys and the day's counts, the brief
  // compiles with no press of Compile; with no free run left the saved run plays in its place, and what stops
  // the compile is said on Watch. On the visitor's own key or this server's keys, an address alone waits for the
  // visitor's yes on Watch. The scenario it makes loads at once, and the page that loads it starts the run.
  const autoCompile = useRef(onePress);
  const autoLoad = useRef(false);
  const pressStage = useOnePressStage();
  // Settings that could not be read leave the payer unknown, as for Start: the press waits while the page asks again.
  const factsRead = facts.rateLimit.status !== 'loading' && (payer === 'own' || facts.adminConfig.status === 'ready');
  const compileForKey = () => {
    // Watch shows the words being built from: the draft as it stands now, which the visitor may have edited.
    setOnePressStage({ kind: 'compiling', whatIf: brief.trim() || null });
    // Asked for before the compile starts: its result can draw before the compile's own answer is read.
    autoLoad.current = true;
    void compile().then((stopped) => {
      if (stopped === null) return;
      autoLoad.current = false;
      void failOnePress(null, stopped);
    });
  };
  useEffect(() => {
    if (takeOnePressConfirm('compile')) {
      compileForKey();
      return;
    }
    if (!autoCompile.current || !factsRead) return;
    autoCompile.current = false;
    if (!takeOnePress()) return;
    if (payer === 'host' && noFreeRunLeft(facts)) {
      const answer = facts.rateLimit.answer;
      const scope = limitScope(facts);
      void playSavedRunInstead({ id: null, whatIf: true, scope }, noRunLeftWords(answer ? formatResetTime(answer.resetAt) || undefined : undefined, scope));
      return;
    }
    if (payer !== 'host' && !pressedInThisTab()) {
      askOnePressConfirm('compile', payer);
      return;
    }
    compileForKey();
  }, [factsRead, pressStage]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoLoad.current || !result || held) return;
    autoLoad.current = false;
    void load().then((loadedIt) => {
      if (!loadedIt) void failOnePress(null, 'The scenario was built from your what-if, but it did not load. Open the Run tab and press Load it.');
    });
  }, [result, held]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = SOURCES.indexOf(source);
  const deficit = Math.max(0, MIN - length);
  const resumeAvailable = job.current !== null && Date.now() - job.current.at < job.current.keptMs;
  const domain = link ? validateSeedUrl(link) : null;
  const compileDisabled = held || !online || !validateSeedText(brief).ok || (limited && !resumeAvailable);
  // The Start band's key takes the brief's next step: it reads the render it is pressed in.
  useEffect(() => {
    steps.current = { compile: () => { if (!compileDisabled) void compile(); }, load: () => { void load(); } };
  });
  const madeName = scenario?.labels.name;
  const noCompile = limited && !resumeAvailable;
  const busy = loading ? 'loading' : reading !== '' ? 'reading' : undefined;
  useEffect(() => {
    onNext({ ...(madeName !== undefined ? { does: 'load', name: madeName } as const : { does: noCompile ? 'none' : 'compile' } as const), busy });
  }, [madeName, noCompile, busy, onNext]);
  return (
    <section id="scenario-brief-compiler" ref={sectionRef} className={styles.compiler} data-testid="write-your-own" aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className={styles.heading} data-text="heading">{BRIEF_HEADING}</h2>
      {loaded
        ? <p id={`${id}-loaded`} className={styles.loaded} data-text="body" data-testid="loaded-scenario" data-shows={showsLoaded ? 'scenario' : example ? 'example' : own ? 'draft' : 'empty'}>
          {showsLoaded ? loadedShown(loaded.name) : example ? loadedWithExample(loaded.name, example.name) : own ? loadedWithDraft(loaded.name, loadedText !== '') : loadedNoText(loaded.name)}
        </p>
        : <LoadedWaiting />}
      <div className={styles.tabs} data-row="scenario sources" role="tablist" aria-label="Scenario source">
        {SOURCES.map((tab, index) => <button key={tab} type="button" role="tab" id={`${id}-tab-${index}`}
          aria-selected={tab === source} aria-controls={`${id}-panel`} tabIndex={tab === source ? 0 : -1}
          disabled={held} onClick={() => choose(tab)} onKeyDown={event => moveSource(event, index)}>{tab}</button>)}
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${selected}`} className={styles.panel} data-source={source}>
        {source === 'Ready' && <div className={styles.ready}>
          <p data-testid="ready-loaded">{loaded ? readyLoaded(loaded.name) : 'Choose a ready scenario from the list at the top of the page.'}</p>
          <div className={styles.actions}>
            <button type="button" disabled={!loaded?.canChoose || held} onClick={openScenarios}>{CHOOSE_ANOTHER}</button>
            <button type="button" onClick={openWrite}>Open Write</button>
          </div>
        </div>}
        {source === 'Write' && <>
          <div className={styles.examples}>
            <h3 id={`${id}-examples`} className={styles.subheading} data-text="heading">Examples</h3>
            <div className={styles.exampleList} role="group" aria-labelledby={`${id}-examples`} data-testid="brief-examples">
              {QUICKSTART_TEMPLATES.map(each => <button type="button" key={each.id} data-brief-example disabled={locked || loading || reading !== ''}
                onFocus={event => {
                  // Keyboard focus can land on an example behind the sticky Start bar.
                  if (event.currentTarget.matches(':focus-visible')) event.currentTarget.scrollIntoView({ block: 'center' });
                }}
                aria-pressed={example === each} onClick={() => pickExample(each.seedText)}>{each.name}</button>)}
            </div>
            {undo && <div className={styles.actions}>
              <span role="status">{undo.by}</span>
              <button type="button" disabled={held} onClick={() => { replace(undo); setField(undo.domain ?? ''); setUndo(null); }}>Undo</button>
            </div>}
          </div>
          <div className={styles.write}>
            <label htmlFor="quickstart-seed-field">Brief</label>
            <BriefField waits={waits}><textarea id="quickstart-seed-field" data-quickstart-seed ref={fieldRef} maxLength={MAX} rows={8}
              disabled={locked || loading} readOnly={compiling} value={shown}
              data-shows={showsLoaded ? 'scenario' : 'draft'} data-marked={marked || undefined}
              placeholder={waits ? undefined : 'Describe the place, the people, what is at stake and who decides. At least 200 characters.'}
              aria-describedby={`${id}-count${length && deficit ? ' quickstart-seed-min' : ''}`}
              onBeforeInput={replacingWhole} onPaste={replacingWhole}
              onChange={event => { invalidate(); setUndo(null); onBrief(event.target.value, true); }}
              onBlur={leaveField} /></BriefField>
            <div className={styles.fieldMeta}>
              {domain?.ok && <span><span>From {domain.url.hostname}</span>{linkTitle && <><br />{linkTitle}</>}</span>}
              {pdf && brief && <span>From {pdf}, the first 50 KB of its text</span>}
              <span id={`${id}-count`} className={styles.data}>{waits ? <CountWaiting /> : `${shown.length.toLocaleString('en-US')} / 50,000`}</span>
            </div>
            {length > 0 && deficit > 0 && <p id="quickstart-seed-min" data-testid="seed-min-note">At least 200 characters. {deficit} to go.</p>}
            <div className={styles.controls}>
              <label htmlFor={`${id}-domain`}>{DOMAIN_LABEL}</label>
              <input id={`${id}-domain`} maxLength={80} value={field} disabled={held} placeholder={DOMAIN_PLACEHOLDER}
                aria-describedby={`${id}-domain-help`} onChange={event => { invalidate(); setField(event.target.value); }} />
              <p id={`${id}-domain-help`} className={styles.help} data-testid="domain-help">{DOMAIN_HELP}</p>
              <div className={styles.actions} data-row="compile actions">
                {compiling ? <button type="button" onClick={() => {
                  waiting.current?.abort();
                  // Only a job the server acknowledged can be picked up again.
                  const kept = job.current;
                  const minutes = kept ? Math.ceil((kept.keptMs - (Date.now() - kept.at)) / 60_000) : 0;
                  setNotice(minutes > 0
                    ? `Press Compile again within ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} to pick up its result.`
                    : 'The compile was not confirmed. Press Compile to start it again.');
                }}>Stop waiting</button> : <button type="button" ref={compileRef} aria-label={deficit && !showsLoaded ? 'Compile, needs 200 characters' : undefined}
                  aria-describedby={showsLoaded ? `${id}-loaded` : length > 0 && deficit ? 'quickstart-seed-min' : undefined}
                  aria-disabled={compileDisabled}
                  onClick={() => { if (!compileDisabled) void compile(); }}>Compile</button>}
                <button type="button" disabled={held || !brief} onClick={() => {
                  if (length < MIN || example || window.confirm('Clear your brief?')) { replace({ brief: '' }); setUndo(null); }
                }}>Clear the brief</button>
              </div>
            </div>
          </div>
        </>}
        {source === 'Link' && <div className={styles.importer}>
          <label>Public link<input type="url" maxLength={2048} placeholder="https://example.com/article" value={url}
            disabled={held} onChange={event => { setUrl(event.target.value); setProblem(''); }} /></label>
          <div className={styles.actions}>
            <button type="button" disabled={held || !online || !url.trim()} onClick={() => void fetchLink()}>Fetch</button>
            <button type="button" disabled={held} onClick={openWrite}>Open Write</button>
          </div>
        </div>}
        {source === 'PDF' && <div className={styles.importer}>
          <div className={styles.drop} data-dragging={dragging}
            onDragOver={event => { event.preventDefault(); if (!held) setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void readPdf(file);
            }}>
            <p>Drop a PDF here, up to 10 MB</p>
            <input ref={input} type="file" accept="application/pdf,.pdf" hidden disabled={held} onChange={event => {
              const file = event.target.files?.[0];
              if (file) void readPdf(file);
              event.target.value = '';
            }} />
            <div className={styles.actions}>
              <button type="button" disabled={held} onClick={() => input.current?.click()}>Choose a PDF</button>
              <button type="button" disabled={held} onClick={openWrite}>Open Write</button>
            </div>
          </div>
        </div>}
        <div className={styles.feedback}>
          {reading && <p role="status">{reading}</p>}
          {problem && <p role="alert" ref={errorRef} tabIndex={-1}><WarningGlyph className={styles.warning} />{problem}
            {source === 'Link' && <> Paste the page’s text into Write.</>}</p>}
          {notice && <p role="status">{notice}</p>}
          {!online && <p role="status">Compile when you are back online.</p>}
          {limited ? <p role="status">No compile left today on the free demo. It resets at midnight UTC{formatResetTime(resetAt ?? 0) ? `, ${formatResetTime(resetAt ?? 0)}` : ''}.</p>
            : quota && <p>{quota.remaining} {quota.remaining === 1 ? 'compile' : 'compiles'} left today on the free demo.</p>}
          {(quota || payer === 'host') && <p>Compiling does not use your free run.</p>}
          {compiling && <CompileProgress status={status} elapsed={elapsed} />}
          {(!compiling && count > 0) && <ScenarioSources status={status} />}
          {scenario && <section className={styles.result} aria-label="Compiled scenario">
            <h3 className={styles.subheading} ref={header} tabIndex={-1} data-text="heading" data-ai-generated="true">Compiled: {scenario.labels.name}</h3>
            <p className={styles.data}>{scenario.departments.length} departments · {scenario.setup.defaultTurns} turns · {scenario.events.length} kinds of event · {countOf(count, 'source', 'sources')}</p>
            <div className={styles.actions}>
              <button type="button" disabled={held} onClick={() => setRead(true)}>Read it</button>
              <button type="button" disabled={held} onClick={() => void load()}>{loading ? 'Loading…' : 'Load it'}</button>
            </div>
          </section>}
        </div>
      </div>
      <ScenarioDetailDrawer scenario={scenario && read ? {
        id: scenario.id, name: scenario.labels.name, description: scenario.labels.summary,
        source: 'compiled', seedText: brief, departments: scenario.departments.length,
      } : null} showRun={false} onRunScenario={() => undefined} onClose={() => setRead(false)}
        recipe={scenario ? { actorCount: size, seedText: brief, domainHint: field, sourceUrl: link, scenarioId: scenario.id, compiledScenario: scenario } : undefined} />
    </section>
  );
});

function CompileProgress({ status, elapsed }: { status: CompileStatus; elapsed: number }) {
  const { stages, current } = compileStages(status);
  const clock = [Math.floor(elapsed / 60), elapsed % 60].map(value => String(value).padStart(2, '0')).join(':');
  return <section className={styles.progress} aria-label="Compile progress">
    <h3 className={styles.subheading} data-text="heading">Compiling your brief</h3>
    <p className={styles.data}>compiling · <time>{clock}</time>{current >= 0 ? ` · step ${current + 1} of ${stages.length}` : ''}</p>
    <span className="sr-only" role="status">{stages[current]?.label ?? 'Compiling your brief'}</span>
    <ol className={styles.steps}>
      {stages.map(stage => <li key={stage.id} data-state={stage.state} aria-current={stage.state === 'generating' ? 'step' : undefined}>{stage.label}</li>)}
    </ol>
    <ScenarioSources status={status} />
    {status.milestones?.length ? <ul className={styles.log} aria-label="Written milestones">
      {status.milestones.map(mark => <li key={mark.turn}><span>Turn {mark.turn}</span> · <strong data-ai-generated="true">{mark.title}</strong></li>)}
    </ul> : null}
  </section>;
}
