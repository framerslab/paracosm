/**
 * Studio's scenario creator: a scenario file open for editing as a form
 * and as JSON, the two tied field to line, checked against Paracosm's
 * scenario schema as the person types.
 *
 * The parts are the round's own (docs/design/studio-redesign-2026-12-06,
 * FEATURES.md): the head row with the view switch (feature 11), the form
 * (feature 3), the JSON pane (feature 5) and the problems list (feature
 * 6). The check runs in the page 300 ms after the last change, with the
 * schema the server checks a save and a compile with.
 *
 * @module paracosm/dashboard/studio/creator/ScenarioCreator
 */
import * as React from 'react';
import styles from './ScenarioCreator.module.scss';
import { useMediaQuery } from '../../viz/grid/useMediaQuery.js';
import { sendEvent } from '../../../analytics/send.js';
import { JsonPane, type JsonPaneHandle } from './JsonPane.js';
import { ProblemsList } from './ProblemsList.js';
import { ScenarioForm, sectionOf } from './ScenarioForm.js';
import { pathKey, pathOfOffset, placeOfOffset, readJson, type JsonPath, type ReadJson } from './jsonLines.js';
import { checkScenarioText, problemCount, type ScenarioCheck, type ScenarioProblem } from './scenarioCheck.js';
import { scenarioTitleOf } from './scenarioShape.js';
import { CREATOR_VIEWS, REST_VIEW, hrefWithView, keptView, keepView, viewFromHref, type CreatorView, type WidthClass } from './creatorView.js';

/** How long after the last change the check runs. */
export const CHECK_DELAY_MS = 300;

/** Below this width the problems list folds under its heading and stands first while a problem stands. */
const PHONE_QUERY = '(max-width: 599.98px)';
/** From this width the form and the JSON stand side by side. */
const WIDE_QUERY = '(min-width: 1100px)';

/** Changes closer together than this are one step of the history: a word typed, not each of its letters. */
const HISTORY_BURST_MS = 600;
/** The most steps the history keeps. */
const HISTORY_STEPS = 200;

/** The split between the two panes: the form's share of the width, in per cent. */
const SPLIT = { min: 35, max: 65, rest: 50, step: 5 } as const;

const VIEW_WORDS: Record<CreatorView, string> = { form: 'Form', both: 'Both', json: 'JSON' };

export interface ScenarioCreatorProps {
  /** The scenario file's text as it was opened. */
  initialText: string;
  /** What the head shows until the scenario has a title: the name of the file it was opened from. */
  filename: string;
  /** Leaves the creator for the tab's start. */
  onClose: () => void;
}

/** The scenario creator, open on one scenario file. */
export function ScenarioCreator({ initialText, filename, onClose }: ScenarioCreatorProps): JSX.Element {
  const [text, setTextState] = React.useState(initialText);
  const [check, setCheck] = React.useState<ScenarioCheck>(() => checkScenarioText(initialText));
  const [inHand, setInHand] = React.useState<ScenarioProblem | null>(null);
  const [tiedPath, setTiedPath] = React.useState<JsonPath | null>(null);
  const [caretOffset, setCaretOffset] = React.useState<number | null>(null);
  const [split, setSplit] = React.useState<number>(SPLIT.rest);
  const pane = React.useRef<JsonPaneHandle>(null);
  const head = React.useRef<HTMLElement>(null);
  const panes = React.useRef<HTMLDivElement>(null);
  const problemsAnchor = React.useRef<HTMLDivElement>(null);
  const phone = useMediaQuery(PHONE_QUERY);
  const wide = useMediaQuery(WIDE_QUERY);
  const widthClass: WidthClass = wide ? 'wide' : phone ? 'phone' : 'mid';
  const checkedText = React.useRef(initialText);

  // One history for both panes: an undo takes back the last change wherever
  // it was made, in the form or in the JSON. The browser's own history of
  // the text field knows nothing of a change the form made, so the creator
  // keeps the steps itself and answers the system's undo and redo keys.
  const history = React.useRef({ steps: [initialText], at: 0, pushedAt: 0 });
  const setText = React.useCallback((next: string) => {
    const kept = history.current;
    if (next === kept.steps[kept.at]) return;
    const now = performance.now();
    kept.steps.length = kept.at + 1;
    if (kept.at > 0 && now - kept.pushedAt < HISTORY_BURST_MS) {
      kept.steps[kept.at] = next;
    } else {
      kept.steps.push(next);
      if (kept.steps.length > HISTORY_STEPS) kept.steps.shift();
      kept.at = kept.steps.length - 1;
    }
    kept.pushedAt = now;
    setTextState(next);
  }, []);
  const step = (by: -1 | 1) => {
    const kept = history.current;
    const to = kept.at + by;
    if (to < 0 || to >= kept.steps.length) return;
    const [from, next] = [kept.steps[kept.at], kept.steps[to]];
    kept.at = to;
    kept.pushedAt = 0;
    setTextState(next);
    // The caret goes to where the two versions first differ.
    let at = 0;
    while (at < from.length && at < next.length && from[at] === next[at]) at += 1;
    pane.current?.caretTo(at);
  };

  // The text as read now, for the form: a field shows what was typed at once.
  const read = React.useMemo(() => readJson(text), [text]);
  const lastRead = React.useRef<ReadJson | null>(null);
  if (read.ok) lastRead.current = read;
  const root = lastRead.current?.value;
  const syntaxLine = read.ok ? null : read.line;

  // The check follows the text by 300 ms, so it never runs on each key.
  React.useEffect(() => {
    if (text === checkedText.current) return;
    const timer = window.setTimeout(() => {
      checkedText.current = text;
      setCheck(checkScenarioText(text));
      setInHand(null);
    }, CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  // The creator takes the focus when it opens, as the loaded bar of a bundle does.
  React.useLayoutEffect(() => {
    head.current?.focus({ preventScroll: true });
  }, []);

  // --- The view: Form, Both or JSON, kept in this browser a width class and in the address. ---
  const views = CREATOR_VIEWS[widthClass];
  const rest = REST_VIEW[widthClass];
  // The address names the view while a scenario is open, and none for the
  // width's view at rest; a scenario opens in the view this browser last
  // chose at this width, which the address then names too.
  const [chosen, setChosen] = React.useState<CreatorView | null>(() => viewFromHref(window.location.href) ?? keptView(widthClass));
  const view: CreatorView = chosen && views.includes(chosen) ? chosen : rest;
  React.useEffect(() => {
    const named = view === rest ? null : view;
    if (viewFromHref(window.location.href) !== named) {
      window.history.replaceState(window.history.state, '', hrefWithView(window.location.href, named));
    }
    const sync = () => setChosen(viewFromHref(window.location.href));
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
    // The address is brought in step once, when the creator opens.
  }, []);
  const chooseView = (next: CreatorView) => {
    if (next === view) return;
    keepView(widthClass, next);
    setChosen(next);
    window.history.pushState(window.history.state, '', hrefWithView(window.location.href, next === rest ? null : next));
    sendEvent('studio_view', { to: next });
  };
  // Leaving the creator leaves no view in the address.
  React.useEffect(() => () => {
    const cleaned = hrefWithView(window.location.href, null);
    if (cleaned !== window.location.href) window.history.replaceState(window.history.state, '', cleaned);
  }, []);
  const showsForm = view !== 'json';
  const showsJson = view !== 'form';

  const goToLine = React.useCallback((line: number) => {
    pane.current?.goToLine(line);
  }, []);
  /** The JSON is brought forward first where the view in hand does not show it. */
  const withJson = (then: () => void) => {
    if (showsJson) {
      then();
      return;
    }
    chooseView('json');
    window.requestAnimationFrame(() => window.requestAnimationFrame(then));
  };
  const goTo = (problem: ScenarioProblem) => {
    setInHand(problem);
    withJson(() => goToLine(problem.line));
  };

  // --- The tie, form to JSON: the field in hand bands its lines. ---
  const tied = React.useMemo(() => {
    if (!tiedPath || !read.ok) return null;
    const place = read.places.get(pathKey(tiedPath));
    return place ? { from: place.line, to: place.endLine } : null;
  }, [tiedPath, read]);
  // Only a change of the field in hand moves the JSON; typing in the field does not.
  const tiedLine = React.useRef<number | null>(null);
  tiedLine.current = tied?.from ?? null;
  React.useEffect(() => {
    if (tiedLine.current !== null) pane.current?.showLine(tiedLine.current);
  }, [tiedPath]);

  // --- The tie, JSON to form: the caret's part marks its field. ---
  const caret = React.useMemo(() => {
    if (caretOffset === null || !read.ok) return null;
    const path = pathOfOffset(read, caretOffset);
    return { key: pathKey(path), path, line: placeOfOffset(text, caretOffset).line };
  }, [caretOffset, read, text]);

  const count = check.problems.length;
  const title = scenarioTitleOf(root, filename);
  // A view that holds a problem carries its count: the form's own fields, and for the JSON every other part.
  const inForm = check.problems.filter(problem => problem.kind === 'field' && sectionOf(problem.segments) !== null).length;
  const countOf = (which: CreatorView) => (which === 'form' ? inForm : which === 'json' ? count - inForm : 0);

  const moveSplit = (next: number) => setSplit(Math.max(SPLIT.min, Math.min(SPLIT.max, Math.round(next))));
  const dragSplit = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = panes.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    moveSplit(((event.clientX - box.left) / box.width) * 100);
  };

  const problemsList = (
    <div id="scenario-problems" ref={problemsAnchor} className={styles.problemsSlot}>
      <ProblemsList problems={check.problems} inHand={inHand} onGo={goTo} folds={phone} />
    </div>
  );

  return (
    <div
      className={styles.creator}
      data-problems={count}
      data-view={view}
      onKeyDown={(event) => {
        if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
        const key = event.key.toLowerCase();
        const redo = (key === 'z' && event.shiftKey) || (key === 'y' && !event.shiftKey);
        if (key !== 'z' && !redo) return;
        event.preventDefault();
        step(redo ? 1 : -1);
      }}
    >
      <section className={styles.head} aria-label="Scenario in the creator" tabIndex={-1} ref={head}>
        <button type="button" className={styles.back} onClick={onClose} aria-label="All scenarios">
          <span aria-hidden="true">←</span><span className={styles.backWords}> All scenarios</span>
        </button>
        <div className={styles.titleBlock}>
          <h2 className={styles.title} translate="no">{title}</h2>
          <p className={styles.statusLine}>
            {count > 0 ? (
              <a
                href="#scenario-problems"
                className={styles.statusLink}
                onClick={(event) => {
                  event.preventDefault();
                  const list = problemsAnchor.current?.querySelector<HTMLElement>('[role="listbox"]') ?? problemsAnchor.current?.querySelector<HTMLElement>('button');
                  list?.focus();
                  problemsAnchor.current?.scrollIntoView({ block: 'nearest' });
                }}
              >
                <span aria-hidden="true">⚠ </span>{problemCount(count)}
              </a>
            ) : problemCount(0)}
          </p>
        </div>
        <div role="tablist" aria-label="View" className={styles.views}>
          {views.map((which, index) => {
            const held = countOf(which);
            return (
              <button
                key={which}
                type="button"
                role="tab"
                id={`creator-view-${which}`}
                aria-selected={which === view}
                aria-controls="creator-panes"
                aria-label={held > 0 ? `${VIEW_WORDS[which]}, ${problemCount(held).toLowerCase()}` : VIEW_WORDS[which]}
                tabIndex={which === view ? 0 : -1}
                className={styles.viewKey}
                onClick={() => chooseView(which)}
                onKeyDown={(event) => {
                  const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
                  if (!step) return;
                  event.preventDefault();
                  const next = views[(index + step + views.length) % views.length];
                  chooseView(next);
                  window.requestAnimationFrame(() => document.getElementById(`creator-view-${next}`)?.focus());
                }}
              >
                {VIEW_WORDS[which]}{held > 0 && ` · ${held}`}
              </button>
            );
          })}
        </div>
      </section>

      <div
        id="creator-panes"
        ref={panes}
        role="tabpanel"
        aria-labelledby={`creator-view-${view}`}
        className={styles.work}
        data-problems-first={(phone && count > 0) || undefined}
        style={view === 'both' ? ({ '--split': `${split}%` } as React.CSSProperties) : undefined}
      >
        {/* Both panes stay in the page, so a change of view keeps each one's place: its open sections, its caret and its scroll. */}
        <div className={styles.formPane} data-testid="form-pane" hidden={!showsForm}>
          {view === 'form' && problemsList}
          <ScenarioForm
            text={text}
            root={root}
            check={check}
            syntaxLine={syntaxLine}
            onEdit={setText}
            onTie={setTiedPath}
            caret={caret}
            onGoTo={target => withJson(() => {
              if ('line' in target) {
                goToLine(target.line);
                return;
              }
              const place = lastRead.current?.places.get(pathKey(target.path));
              if (place) goToLine(place.line);
            })}
            phone={phone}
          />
        </div>
        {view === 'both' && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="The split between the form and the JSON"
            aria-valuemin={SPLIT.min}
            aria-valuemax={SPLIT.max}
            aria-valuenow={split}
            tabIndex={0}
            className={styles.edge}
            onKeyDown={(event) => {
              if (event.key === 'ArrowLeft') moveSplit(split - SPLIT.step);
              else if (event.key === 'ArrowRight') moveSplit(split + SPLIT.step);
              else if (event.key === 'Home') moveSplit(SPLIT.min);
              else if (event.key === 'End') moveSplit(SPLIT.max);
              else return;
              event.preventDefault();
            }}
            onDoubleClick={() => setSplit(SPLIT.rest)}
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId);
              dragSplit(event);
            }}
            onPointerMove={(event) => {
              if (event.currentTarget.hasPointerCapture(event.pointerId)) dragSplit(event);
            }}
          />
        )}
        <div className={styles.jsonPane} hidden={!showsJson}>
          {showsJson && phone && count > 0 && problemsList}
          <JsonPane ref={pane} text={text} onChange={setText} check={check} phone={phone} tied={tied} onCaret={setCaretOffset} fill={wide} />
          {showsJson && !(phone && count > 0) && problemsList}
        </div>
      </div>
    </div>
  );
}
