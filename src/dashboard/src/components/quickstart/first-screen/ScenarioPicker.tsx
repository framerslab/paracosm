/**
 * The scenario dropdown at the top of the Run tab: the one way to choose the
 * scenario on screen. Its control holds the scenario's name, the page's one
 * h1, beside a chevron: the phone's own select under 600 px, and from 600 px
 * a key that opens a list under the control, which fills the control's
 * width and scrolls only up and down. The list holds the server's
 * scenarios, the bundled ones first (the space and ocean ones leading),
 * then the scenarios this browser compiled or stored, under Yours; each
 * choice shows its name and the one line its server sends.
 *
 * Choosing a scenario loads it through the server's own switch and a
 * reload, as the page has always loaded one: the Run tab's row names the new
 * scenario, its name takes focus, and nothing runs. The brief section is told
 * the choice before the reload, so a typed draft is kept for its Undo while
 * the brief shows the chosen scenario's own text.
 * A list that did not load, a switch that failed and a choice made offline
 * each say so under the control, beside a Try again key or the broken-link
 * mark, and the scenario on screen is not touched. A server with one
 * scenario shows the name with no control. From Start's press until the run
 * opens or fails, the control does not open.
 *
 * Under the control stands the scenario's prompt: the brief it was compiled
 * from when the server lets this visitor read it, otherwise the premise its
 * file states (its tagline, else its summary). Three lines show under
 * 1,100 px and two from 1,100 px; Read the whole scenario, under them, opens
 * the full text in a reader. A scenario the list holds keeps that key at any
 * length, because its reader holds more than the text: Details, Edit this
 * scenario and, for a built-in, The file on GitHub, on one row that scrolls
 * sideways where it is wider than the page. Details opens the scenario's
 * details: where it comes from (a built-in's file as a link), its leaders
 * and departments, its recent runs and View as code, its launch recipe; a
 * compiled scenario is renamed or deleted there, and a rename shows on Run
 * at once. A scenario with neither a brief nor a premise shows, in the
 * prompt's place, a key that says its file states no premise and opens its
 * details. The scenario's fiction note, when its file has one, stands under
 * the prompt.
 *
 * @module paracosm/dashboard/quickstart/first-screen/ScenarioPicker
 */
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { useDashboardNavigation, useScenarioContext } from '../../../App';
import { markScenarioSwitched } from '../../../scenario-sync';
import { within } from '../../../within';
import { OneRowScroller } from '../../shared/OneRowScroller';
import { useMediaQuery } from '../../viz/grid/useMediaQuery';
import type { LoadedScenario } from '../BriefCompiler';
import type { CatalogScenario } from '../ScenarioCatalogGrid';
import { ScenarioDetailDrawer } from '../ScenarioDetailDrawer';
import { scenarioRecipe } from './effectiveLaunch';
import { BrokenLinkMark, Chevron } from './marks';
import { PromptShape } from './ScenarioLineWaiting';
import {
  CHOOSE_WHEN_ONLINE,
  DETAILS,
  FILE_ON_GITHUB,
  FROM_COMPILED_BRIEF,
  FROM_SCENARIO_FILE,
  GO_WRITE,
  NO_PREMISE,
  READ_WHOLE_SCENARIO,
  SCENARIO_CONTROL,
  SCENARIOS_DID_NOT_LOAD,
  SCENARIOS_LIST,
  TRY_AGAIN,
  YOURS,
  loadingScenario,
  scenarioChoice,
  scenarioDidNotLoad,
  scenarioKeySpoken,
  trying as TRYING,
} from './words';
import { editScenarioHref } from '../../studio/editScenario';
import styles from './ScenarioPicker.module.scss';

/** The bundled scenarios that lead the list, in this order: the space and ocean ones. */
const LEADING = ['lunar-outpost', 'mars-genesis', 'deep-ocean-station'];

/** Set before the reload a choice starts, so the scenario's name takes focus once the new scenario shows. */
const FOCUS_HEADING_KEY = 'paracosm:focusScenarioHeading';

/** How long a pause in typing starts a new search of the list's names. */
const TYPEAHEAD_MS = 700;

/** How many choices Page Up and Page Down move. */
const PAGE = 10;

/** A scenario this browser compiled or stored, listed under Yours. */
const isYours = (row: CatalogScenario): boolean => row.source === 'compiled' || row.source === 'memory';

/** The bundled scenarios with the leading ones first, then Yours, each in the server's order. */
export function orderScenarios(rows: CatalogScenario[]): { bundled: CatalogScenario[]; yours: CatalogScenario[] } {
  const rank = (row: CatalogScenario): number => {
    const at = LEADING.indexOf(row.id);
    return at < 0 ? LEADING.length : at;
  };
  const bundled = rows.filter((row) => !isYours(row)).sort((a, b) => rank(a) - rank(b));
  return { bundled, yours: rows.filter(isYours) };
}

/** A string's words, trimmed, or undefined for anything else or for blank text. */
const textOf = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

const nameOf = (row: CatalogScenario): string => textOf(row.name) ?? row.id;

/** The prompt under the control, and where its words come from. */
export interface ScenarioPrompt {
  text: string;
  from: 'brief' | 'file';
}

/**
 * The scenario's prompt: the brief it was compiled from, else the premise its
 * file states, its tagline and then its summary; null when it has none.
 */
export function scenarioPrompt(labels: Record<string, unknown>, brief: unknown): ScenarioPrompt | null {
  const compiled = textOf(brief);
  if (compiled) return { text: compiled, from: 'brief' };
  const premise = textOf(labels.tagline) ?? textOf(labels.summary);
  return premise ? { text: premise, from: 'file' } : null;
}

/**
 * Whether the scenario's own text is known before the list of scenarios is
 * in: a built-in's file states it. A compiled scenario's brief comes with
 * its row of the list, and stands in place of what its file states.
 */
const statesItsText = (scenario: { sourceUrl?: string }): boolean => scenario.sourceUrl !== undefined;

/**
 * The scenario on screen as the brief section shows it before the dropdown
 * has said more: null while its text waits for the list.
 */
export function loadedAtOnce(scenario: { labels: object; sourceUrl?: string }): LoadedScenario | null {
  if (!statesItsText(scenario)) return null;
  const labels = scenario.labels as Record<string, unknown>;
  return { name: String(labels.name), text: scenarioPrompt(labels, undefined)?.text ?? null, canChoose: false };
}

/**
 * The server's scenarios. A list that does not load rejects, and so does one
 * that has not come whole in time: a compiled scenario's own text waits for
 * the list, and shows once there is none to wait for.
 */
export function readScenarios(): Promise<CatalogScenario[]> {
  return within(async (signal) => {
    const res = await fetch('/scenarios', { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json() as { scenarios?: CatalogScenario[] };
    return Array.isArray(body.scenarios) ? body.scenarios : [];
  });
}

type ListState = { status: 'loading' } | { status: 'ready'; rows: CatalogScenario[] } | { status: 'error' };
/** What a chosen scenario is doing: loading, failed to load, or chosen while offline. */
type ChoiceState = { row: CatalogScenario; kind: 'loading' | 'failed' | 'offline' };

function Check({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M4.5 10.5 8.5 14.5 15.5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The prompt's text, clamped to its lines. A clamped prompt is itself the key
 * that opens its full text: its lines and, under them, the words Read the
 * whole scenario, so no key stands on a row of its own. The key is named by
 * those words as it shows them, the prompt then Read the whole scenario. A
 * prompt that shows whole is plain text, unless the list holds the scenario:
 * its reader then opens its details.
 */
function PromptBlock({ text, keyAlways, onRead, keyRef, readerId }: {
  text: string;
  /** A scenario the list holds, or may hold while the list is read, keeps the key at any length, for its details. */
  keyAlways: boolean;
  onRead: () => void;
  keyRef: RefObject<HTMLButtonElement | null>;
  readerId: string;
}) {
  const block = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const [clamped, setClamped] = useState(false);
  const pressable = clamped || keyAlways;

  // Clamped when the text's last line falls below the lines the block shows.
  useLayoutEffect(() => {
    const shown = block.current;
    const span = words.current;
    if (!shown || !span) return undefined;
    let live = true;
    const measure = () => {
      if (!live || shown.clientWidth === 0) return;
      const lines = span.getClientRects();
      const last = lines[lines.length - 1];
      setClamped(last !== undefined && last.bottom > shown.getBoundingClientRect().bottom + 1);
    };
    measure();
    void document.fonts?.ready.then(measure);
    if (typeof ResizeObserver === 'undefined') return () => { live = false; };
    const watch = new ResizeObserver(measure);
    watch.observe(shown);
    return () => {
      live = false;
      watch.disconnect();
    };
  }, [text, pressable]);

  const lines = (
    <span
      ref={block}
      className={styles.promptText}
      data-testid="scenario-prompt"
      data-clamped-preview={clamped ? 'true' : undefined}
    >
      <span ref={words} data-testid="scenario-prompt-text" data-text="body">{text}</span>
    </span>
  );

  if (!pressable) return <p className={styles.prompt}>{lines}</p>;
  return (
    <button
      ref={keyRef}
      type="button"
      className={styles.prompt}
      data-testid="scenario-read-all"
      aria-expanded={false}
      aria-controls={readerId}
      onClick={onRead}
    >
      {lines}
      <span className={styles.readLabel} data-testid="scenario-read-all-label" data-text="other">
        {READ_WHOLE_SCENARIO}
      </span>
    </button>
  );
}

/**
 * The prompt's place on a scenario with no brief whose file states no
 * premise: one key, as wide as a prompt, that says so and opens the
 * scenario's details from the line under it, where a compiled scenario is
 * renamed or deleted.
 */
function DetailsKey({ onDetails }: { onDetails: () => void }) {
  return (
    <button type="button" className={styles.prompt} data-testid="scenario-details" onClick={onDetails}>
      <span className={styles.promptText} data-testid="scenario-details-text" data-text="body">{NO_PREMISE}</span>
      <span className={styles.readLabel} data-testid="scenario-details-label" data-text="other">{DETAILS}</span>
    </button>
  );
}

/**
 * Full scenario text in the same place as its preview. Its keys stand on one
 * row beside the name, and the row scrolls sideways where they are wider
 * than it.
 */
function ScenarioReader({ id, scenarioId, name, prompt, fictionNote, fileHref, onDetails, onClose }: {
  id: string;
  /** The scenario's own id, for Edit this scenario. */
  scenarioId: string;
  name: string;
  prompt: ScenarioPrompt;
  fictionNote?: string;
  /** A built-in scenario's file in the public repository. */
  fileHref?: string;
  /** Present on a scenario the list holds: opens its details. */
  onDetails?: () => void;
  onClose: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const navigateTab = useDashboardNavigation();

  useLayoutEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);

  return (
    <section id={id} className={styles.reader} aria-labelledby={`${id}-title`} data-testid="scenario-reader">
      <div className={styles.readerHead}>
        <h2 id={`${id}-title`} ref={title} tabIndex={-1} className={styles.readerTitle} data-text="heading">{name}</h2>
        <OneRowScroller label="scenario keys" className={styles.readerKeys} rowClassName={styles.readerKeysRow}>
          {onDetails && <button type="button" className={styles.readerKey} onClick={onDetails}>{DETAILS}</button>}
          <a
            className={styles.readerKey}
            href={editScenarioHref({ id: scenarioId, from: 'run' })}
            onClick={(event) => {
              // A plain press stays in this page; a press for a new tab or window is the browser's.
              if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              navigateTab('studio', { edit: { id: scenarioId, from: 'run' } });
            }}
          >
            Edit this scenario
          </a>
          {fileHref && <a className={styles.readerKey} href={fileHref} target="_blank" rel="noopener noreferrer">{FILE_ON_GITHUB}</a>}
        </OneRowScroller>
      </div>
      <p className={styles.readerSource} data-testid="scenario-reader-source">
        {prompt.from === 'brief' ? FROM_COMPILED_BRIEF : FROM_SCENARIO_FILE}
      </p>
      <p className={styles.readerText} data-testid="scenario-reader-text" data-text="body">{prompt.text}</p>
      {fictionNote && <p className={styles.readerSource}>{fictionNote}</p>}
      <button type="button" className={styles.readerKey} onClick={onClose}>Show less</button>
    </section>
  );
}

export interface ScenarioPickerProps {
  /** The h1's class: the scenario line's heading. */
  headingClassName: string;
  /** True from Start's press until the run opens or fails: the run posted is the scenario on screen, so no other loads. */
  locked?: boolean;
  /** How many leaders the run takes: the launch recipe in the scenario's details is written for that many. */
  size?: number;
  onWrite?: () => void;
  /**
   * Told the scenario on screen as the brief section shows it: its name as
   * this dropdown shows it, its own text, and whether the picker can open.
   */
  onLoaded?: (loaded: LoadedScenario) => void;
  /** Told the chosen scenario's name once the server has switched to it, before the page loads again. */
  onChosen?: (name: string) => void;
}

export function ScenarioPicker({ headingClassName, locked = false, size = 2, onWrite, onLoaded, onChosen }: ScenarioPickerProps) {
  const scenario = useScenarioContext();
  const wide = useMediaQuery('(min-width: 600px)');
  const id = useId();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [tryingList, setTryingList] = useState(false);
  const [choice, setChoice] = useState<ChoiceState | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [reading, setReading] = useState(false);
  const [detail, setDetail] = useState<CatalogScenario | null>(null);
  // A rename in the details, shown on Run without a reload.
  const [renamed, setRenamed] = useState<{ id: string; name: string } | null>(null);
  const picker = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const key = useRef<HTMLButtonElement>(null);
  const listbox = useRef<HTMLDivElement>(null);
  const readKey = useRef<HTMLButtonElement>(null);
  const restoreReadFocus = useRef(false);
  const latestOnChosen = useRef(onChosen);
  useLayoutEffect(() => {
    latestOnChosen.current = onChosen;
  }, [onChosen]);
  useLayoutEffect(() => {
    if (!reading && restoreReadFocus.current) {
      restoreReadFocus.current = false;
      readKey.current?.focus();
    }
  }, [reading]);
  const typed = useRef({ text: '', at: 0 });

  const load = useCallback(async () => {
    try {
      setList({ status: 'ready', rows: await readScenarios() });
    } catch {
      setList({ status: 'error' });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // After the reload a choice starts, the new scenario's name takes focus.
  useEffect(() => {
    let asked = false;
    try {
      asked = sessionStorage.getItem(FOCUS_HEADING_KEY) === '1';
      if (asked) sessionStorage.removeItem(FOCUS_HEADING_KEY);
    } catch {
      return;
    }
    if (!asked || !heading.current) return;
    heading.current.setAttribute('tabindex', '-1');
    heading.current.focus();
  }, []);

  const rows = list.status === 'ready' ? list.rows : [];
  const ordered = orderScenarios(rows);
  const all = [...ordered.bundled, ...ordered.yours];
  const onScreen = all.find((row) => row.id === scenario.id);
  const choices = list.status === 'loading' ? 'loading' : list.status === 'error' ? 'failed' : all.length < 2 ? 'one' : 'many';
  const busy = choice?.kind === 'loading';
  const canChoose = choices === 'many' && !locked && !busy;
  const optionId = (index: number): string => `${id}-choice-${index}`;

  const closeList = useCallback((focusKey: boolean) => {
    setOpen(false);
    if (focusKey) key.current?.focus();
  }, []);

  const openList = () => {
    if (!canChoose) return;
    const at = all.findIndex((row) => row.id === scenario.id);
    setActive(at < 0 ? 0 : at);
    // Typing in a list opened again starts a new search.
    typed.current = { text: '', at: 0 };
    setOpen(true);
  };

  // The list takes focus when it opens, and closes on a press outside the dropdown.
  useLayoutEffect(() => {
    if (open) listbox.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const outside = (event: PointerEvent) => {
      if (picker.current && !picker.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  // The active choice stays in view as the keys move it.
  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView({ block: 'nearest' });
  });
  // From Start's press the list closes.
  useEffect(() => {
    if (locked) setOpen(false);
  }, [locked]);
  // Past 600 px either way the control changes, between the list's key and the
  // phone's select, so an open list closes rather than come back unfocused.
  useEffect(() => {
    setOpen(false);
  }, [wide]);

  const choose = async (row: CatalogScenario) => {
    if (open) closeList(true);
    if (locked || busy) return;
    if (row.id === scenario.id) {
      setChoice(null);
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setChoice({ row, kind: 'offline' });
      return;
    }
    setChoice({ row, kind: 'loading' });
    try {
      const res = await fetch('/scenario/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: row.id }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      markScenarioSwitched();
      // The brief can still be edited while the switch request is pending.
      latestOnChosen.current?.(nameOf(row));
      try { sessionStorage.setItem(FOCUS_HEADING_KEY, '1'); } catch { /* private mode: the name keeps its place in the order */ }
      window.location.reload();
    } catch {
      setChoice({ row, kind: 'failed' });
    }
  };

  const onKeyKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (open) closeList(true);
      else openList();
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const last = all.length - 1;
    const to = (index: number) => setActive(Math.max(0, Math.min(last, index)));
    switch (event.key) {
      case 'ArrowDown': event.preventDefault(); to(active + 1); return;
      case 'ArrowUp': event.preventDefault(); to(active - 1); return;
      case 'Home': event.preventDefault(); to(0); return;
      case 'End': event.preventDefault(); to(last); return;
      case 'PageDown': event.preventDefault(); to(active + PAGE); return;
      case 'PageUp': event.preventDefault(); to(active - PAGE); return;
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const row = all[active];
        if (row) void choose(row);
        else closeList(true);
        return;
      }
      case 'Escape': event.preventDefault(); closeList(true); return;
      case 'Tab': setOpen(false); return;
      default: break;
    }
    // Typing a name's first letters moves to the next choice that starts with them.
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey || event.altKey) return;
    const now = performance.now();
    const search = typed.current;
    search.text = now - search.at > TYPEAHEAD_MS ? event.key.toLowerCase() : search.text + event.key.toLowerCase();
    search.at = now;
    const start = search.text.length === 1 ? active + 1 : active;
    for (let step = 0; step < all.length; step += 1) {
      const index = (start + step) % all.length;
      if (nameOf(all[index]).toLowerCase().startsWith(search.text)) {
        setActive(index);
        break;
      }
    }
  };

  const retryList = () => {
    if (tryingList) return;
    setTryingList(true);
    void load().finally(() => setTryingList(false));
  };

  const name = renamed && renamed.id === scenario.id ? renamed.name : scenario.labels.name;
  const labels = scenario.labels as unknown as Record<string, unknown>;
  const prompt = scenarioPrompt(labels, onScreen?.seedText);
  const fictionNote = textOf(labels.fictionNote);
  const loadedText = prompt?.text ?? null;
  const textKnown = list.status !== 'loading' || statesItsText(scenario);
  // Told before the page is drawn, so the brief section and this control change together.
  useLayoutEffect(() => {
    if (textKnown) onLoaded?.({ name, text: loadedText, canChoose });
  }, [onLoaded, name, loadedText, canChoose, textKnown]);
  // A copy someone edited still names the file it came from, which no longer says what the copy does.
  const fileHref = onScreen?.source === 'builtin' ? scenario.sourceUrl : undefined;
  // The details open on the scenario on screen: its launch recipe is for a
  // run of the size Run holds, on the server this page came from, and says
  // whether the list gave this visitor the scenario's brief.
  const detailOnScreen = detail !== null && detail.id === scenario.id;
  const recipe = detailOnScreen
    ? scenarioRecipe(scenario, detail?.source, size, window.location.origin, textOf(detail?.seedText) !== undefined)
    : undefined;
  const chooses = choices !== 'one';
  const keyName = scenarioKeySpoken(name);
  // The name's last word carries the chevron, so the two never part across lines.
  const cut = name.lastIndexOf(' ');
  const head = cut < 0 ? '' : name.slice(0, cut + 1);
  const tail = Array.from(cut < 0 ? name : name.slice(cut + 1));
  // A last word wider than the line breaks; its last letter holds the chevron.
  const tailStart = tail.slice(0, -1).join('');
  const tailEnd = tail.slice(-1).join('');

  const renderOption = (row: CatalogScenario) => {
    const index = all.indexOf(row);
    const line = textOf(row.summary);
    const chosen = row.id === scenario.id;
    return (
      <div
        key={row.id}
        id={optionId(index)}
        role="option"
        className={styles.option}
        aria-selected={chosen}
        aria-labelledby={`${optionId(index)}-name`}
        aria-describedby={line ? `${optionId(index)}-line` : undefined}
        data-active={index === active || undefined}
        data-scenario={row.id}
        onClick={() => { void choose(row); }}
        onMouseMove={() => { if (index !== active) setActive(index); }}
      >
        <span className={styles.optionWords}>
          <span id={`${optionId(index)}-name`} className={styles.optionName} data-testid="option-name">{nameOf(row)}</span>
          {line && <span id={`${optionId(index)}-line`} className={styles.optionLine} data-testid="option-line">{line}</span>}
        </span>
        {chosen && <Check className={styles.check} />}
      </div>
    );
  };

  const nativeOption = (row: CatalogScenario) => (
    <option key={row.id} value={row.id}>{scenarioChoice(nameOf(row), textOf(row.summary))}</option>
  );

  return (
    <div className={styles.picker} ref={picker} data-testid="scenario-picker" data-choices={choices}>
      <div className={styles.entrances} data-row="scenario entrances">
        <div className={styles.anchor}>
          <div
            className={styles.control}
            data-testid="scenario-control"
            data-row="scenario control"
            data-chooses={chooses || undefined}
            data-open={open || undefined}
            data-off={chooses && !canChoose ? 'true' : undefined}
          >
            <h1 ref={heading} className={`${headingClassName} ${styles.name}`} data-text="heading">
              {head}
              <span className={styles.tail}>{tailStart}<span className={styles.joint}>{tailEnd}{chooses && <Chevron className={styles.chevron} />}</span></span>
            </h1>
            {chooses && wide && (
              <button
                ref={key}
                type="button"
                className={styles.cover}
                data-covers-words=""
                aria-label={keyName}
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={open ? `${id}-list` : undefined}
                aria-disabled={canChoose ? undefined : 'true'}
                onClick={() => (open ? closeList(true) : openList())}
                onKeyDown={onKeyKeyDown}
              />
            )}
            {chooses && !wide && (
              <select
                className={`${styles.cover} ${styles.native}`}
                data-covers-words=""
                aria-label={SCENARIO_CONTROL}
                value={scenario.id}
                disabled={!canChoose}
                onChange={(event) => {
                  const row = all.find((each) => each.id === event.target.value);
                  if (row) void choose(row);
                }}
              >
                {choices === 'many'
                  ? (
                    <>
                      {ordered.bundled.map(nativeOption)}
                      {ordered.yours.length > 0 && <optgroup label={YOURS}>{ordered.yours.map(nativeOption)}</optgroup>}
                    </>
                  )
                  : <option value={scenario.id}>{name}</option>}
              </select>
            )}
          </div>

          {open && wide && (
            <div
              ref={listbox}
              id={`${id}-list`}
              role="listbox"
              aria-label={SCENARIOS_LIST}
              aria-activedescendant={all[active] ? optionId(active) : undefined}
              tabIndex={-1}
              className={styles.list}
              onKeyDown={onListKeyDown}
              onBlur={(event) => {
                const next = event.relatedTarget as Node | null;
                if (next && picker.current?.contains(next)) return;
                setOpen(false);
              }}
            >
              {ordered.bundled.map(renderOption)}
              {ordered.yours.length > 0 && (
                <div role="group" aria-label={YOURS} className={styles.group}>
                  <div className={styles.groupName} aria-hidden="true">{YOURS}</div>
                  {ordered.yours.map(renderOption)}
                </div>
              )}
            </div>
          )}
        </div>
        {onWrite && <button type="button" className={styles.writeOwn} onClick={onWrite}
          aria-controls="scenario-brief-compiler" disabled={locked}>{GO_WRITE}</button>}
      </div>

      {list.status === 'error' && (
        <div className={styles.problem} data-testid="scenarios-failed">
          <BrokenLinkMark className={styles.mark} />
          <p className={styles.problemLine} role="status">{SCENARIOS_DID_NOT_LOAD}</p>
          <button type="button" className={styles.tryAgain} onClick={retryList} aria-disabled={tryingList ? 'true' : undefined}>
            {tryingList ? TRYING : TRY_AGAIN}
          </button>
        </div>
      )}
      {choice && (
        <div className={styles.problem} data-testid="scenario-choice-state" data-state={choice.kind}>
          {choice.kind !== 'loading' && <BrokenLinkMark className={styles.mark} />}
          <p className={styles.problemLine} role="status">
            {choice.kind === 'loading' ? loadingScenario(nameOf(choice.row))
              : choice.kind === 'failed' ? scenarioDidNotLoad(nameOf(choice.row))
                : CHOOSE_WHEN_ONLINE}
          </p>
          {choice.kind === 'failed' && (
            <button type="button" className={styles.tryAgain} onClick={() => { void choose(choice.row); }}>{TRY_AGAIN}</button>
          )}
        </div>
      )}

      <div hidden={reading && !!prompt}>
        {!textKnown ? <PromptShape />
          : prompt
          ? <PromptBlock text={prompt.text} keyAlways={onScreen !== undefined || list.status === 'loading'} readerId={`${id}-reader`}
              onRead={() => setReading(true)} keyRef={readKey} />
          : onScreen && <DetailsKey onDetails={() => setDetail(onScreen)} />}
        {fictionNote && <p className={styles.note} data-testid="scenario-fiction-note">{fictionNote}</p>}
      </div>

      {reading && prompt && (
        <ScenarioReader
          id={`${id}-reader`}
          scenarioId={scenario.id}
          name={name}
          prompt={prompt}
          fictionNote={fictionNote}
          fileHref={fileHref}
          onClose={() => {
            restoreReadFocus.current = true;
            setReading(false);
          }}
          onDetails={onScreen ? () => setDetail(onScreen) : undefined}
        />
      )}
      <ScenarioDetailDrawer
        scenario={detail}
        recipe={recipe}
        fileHref={detailOnScreen ? fileHref : undefined}
        showRun={false}
        onRunScenario={() => undefined}
        onClose={() => setDetail(null)}
        onDeleted={() => {
          // The scenario on screen is gone: the page loads the server's pick again.
          setDetail(null);
          window.location.reload();
        }}
        onRenamed={(renamedId, newName) => {
          setList((current) => (current.status === 'ready'
            ? { status: 'ready', rows: current.rows.map((row) => (row.id === renamedId ? { ...row, name: newName } : row)) }
            : current));
          setDetail((shown) => (shown && shown.id === renamedId ? { ...shown, name: newName } : shown));
          if (renamedId === scenario.id) setRenamed({ id: renamedId, name: newName });
        }}
      />
    </div>
  );
}
