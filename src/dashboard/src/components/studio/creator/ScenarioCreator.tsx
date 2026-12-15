/**
 * Studio's scenario creator: a scenario file open for editing as a form
 * and as JSON, the two tied field to line, checked against Paracosm's
 * scenario schema as the person types.
 *
 * The parts are the round's own (docs/design/studio-redesign-2026-12-06,
 * FEATURES.md): the head row with the view switch (feature 11), the form
 * (feature 3), the JSON pane (feature 5), the problems list (feature 6),
 * the preview (feature 7), and Download and Copy link (feature 10). The
 * check runs in the page 300 ms after the last change, with the schema
 * the server checks a save and a compile with.
 *
 * @module paracosm/dashboard/studio/creator/ScenarioCreator
 */
import * as React from 'react';
import styles from './ScenarioCreator.module.scss';
import { useMediaQuery } from '../../viz/grid/useMediaQuery.js';
import { sendEvent } from '../../../analytics/send.js';
import { downloadJson } from '../../../download.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { KeysLines, KeysRow, linkOff, scenarioLink, staleLinkLine } from './CreatorKeys.js';
import { ScenarioPreview, type PreviewPlace } from './ScenarioPreview.js';
import { personPathNow } from './previewFacts.js';
import { keepScenario, dropKept, idOfText, keptByAnother, whenWords, type KeepResult, type KeptScenario } from './creatorStore.js';
import { setJsonValue } from './jsonEdit.js';
import { deleteMine } from './scenarioServer.js';
import { GroundIt } from './GroundIt.js';
import { isUngrounded, readGrounding, searchesTyped, type Grounding } from './grounding.js';
import { useSaveAndRun, type ServerHolds } from './useSaveAndRun.js';
import { JsonPane, type JsonPaneHandle } from './JsonPane.js';
import { ProblemsList } from './ProblemsList.js';
import { ScenarioForm, sectionOf, type FormSection } from './ScenarioForm.js';
import type { ReferencePlace } from './scenarioReference.js';
import { fieldDomKey } from './formFields.js';
import { pathKey, pathOfOffset, placeOfOffset, readJson, type JsonPath, type ReadJson } from './jsonLines.js';
import { checkScenarioText, problemCount, type ScenarioCheck, type ScenarioProblem } from './scenarioCheck.js';
import { scenarioTitleOf } from './scenarioShape.js';
import { CREATOR_VIEWS, REST_VIEW, hrefWithScenario, hrefWithView, keptView, keepView, viewFromHref, type CreatorView, type WidthClass } from './creatorView.js';

/** How long after the last change the check runs. */
export const CHECK_DELAY_MS = 300;

/** Below this width the problems list folds under its heading and stands first while a problem stands. */
const PHONE_QUERY = '(max-width: 599.98px)';
/** From this width the form and the JSON stand side by side. */
const WIDE_QUERY = '(min-width: 1100px)';
/** From this width the preview is a column of its own beside the panes. */
const PREVIEW_COLUMN_QUERY = '(min-width: 1440px)';

/** Changes closer together than this are one step of the history: a word typed, not each of its letters. */
const HISTORY_BURST_MS = 600;
/** The most steps the history keeps. */
const HISTORY_STEPS = 200;

/** The split between the two panes: the form's share of the width, in per cent. */
const SPLIT = { min: 35, max: 65, rest: 50, step: 5 } as const;

const VIEW_WORDS: Record<CreatorView, string> = { form: 'Form', both: 'Both', json: 'JSON', preview: 'Preview' };

/** The scenario file the creator opens with, its name and how it is closed. */
export interface ScenarioCreatorProps {
  /** The scenario file's text as it was opened. */
  initialText: string;
  /** What the head shows until the scenario has a title: the name of the file it was opened from. */
  filename: string;
  /** Leaves the creator for the tab's start. */
  onClose: () => void;
  /** What this browser kept of the scenario, when it opens from the browser's copy. */
  kept?: KeptScenario | null;
  /** The id of the scenario this one is a new copy of. */
  copyOf?: string;
  /** Opens a copy of the scenario in hand under an id of its own. */
  onDuplicate: (text: string) => void;
  /** The part to show at once: the reference's Edit this part in Studio. */
  initialPlace?: ReferencePlace | null;
}

/** A part of each form section, for the section to open on. */
const SECTION_PARTS: Readonly<Record<FormSection, JsonPath>> = {
  Basics: ['labels', 'name'],
  Setting: ['labels', 'populationNoun'],
  People: ['setup', 'defaultPopulation'],
  Leaders: ['presets'],
  Measures: ['world', 'metrics'],
  'Events and turns': ['setup', 'defaultTurns'],
};

/** The scenario creator, open on one scenario file. */
export function ScenarioCreator({ initialText: opened, filename, onClose, kept = null, copyOf = kept?.copyOf, onDuplicate, initialPlace = null }: ScenarioCreatorProps): JSX.Element {
  // A file with CR-only line ends opens with LF ones, so the field, the drawn lines and the check read one text.
  const initialText = opened.replace(/\r(?!\n)/g, '\n');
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
  const previewColumn = useMediaQuery(PREVIEW_COLUMN_QUERY);
  const widthClass: WidthClass = wide ? 'wide' : phone ? 'phone' : 'mid';
  const checkedText = React.useRef(initialText);

  // One history for both panes: an undo takes back the last change wherever
  // it was made, in the form or in the JSON. The browser's own history of
  // the text field knows nothing of a change the form made, so the creator
  // keeps the steps itself and answers the system's undo and redo keys.
  const history = React.useRef({ steps: [initialText], at: 0, pushedAt: 0 });
  /** When the scenario was last changed here. */
  const editedAt = React.useRef(kept?.editedAt ?? Date.now());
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
    editedAt.current = Date.now();
    setTextState(next);
  }, []);
  const step = (by: -1 | 1) => {
    const kept = history.current;
    const to = kept.at + by;
    if (to < 0 || to >= kept.steps.length) return;
    const [from, next] = [kept.steps[kept.at], kept.steps[to]];
    kept.at = to;
    kept.pushedAt = 0;
    editedAt.current = Date.now();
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
  const showsForm = view === 'form' || view === 'both';
  const showsJson = view === 'json' || view === 'both';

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
  // The reference's Edit this part in Studio: a form section opens by `reach`, in a view
  // that shows the form; a part the form leaves to the JSON opens there, on its line.
  React.useEffect(() => {
    if (!initialPlace) return;
    if ('form' in initialPlace) {
      if (!showsForm) chooseView(widthClass === 'wide' ? 'both' : 'form');
      return;
    }
    const spot = initialPlace.json(lastRead.current?.value).map(path => lastRead.current?.places.get(pathKey(path))).find(found => found !== undefined);
    withJson(() => {
      if (spot) goToLine(spot.line);
    });
    // Read once, as the creator opens.
  }, []);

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

  // --- The preview: the last version with no problems, or the file as it reads until there is one. ---
  const lastGood = React.useRef<unknown>(undefined);
  if (count === 0 && check.value !== undefined) lastGood.current = check.value;
  const previewPlace: PreviewPlace = phone ? 'view' : previewColumn ? 'column' : 'band';
  const [reach, setReach] = React.useState<{ path: JsonPath; n: number } | null>(() => (initialPlace && 'form' in initialPlace ? { path: SECTION_PARTS[initialPlace.form], n: 1 } : null));
  const previewStale = count > 0 && lastGood.current !== undefined;
  const preview = (
    <ScenarioPreview
      value={lastGood.current !== undefined ? lastGood.current : root}
      stale={previewStale}
      place={previewPlace}
      onField={(path) => {
        if (!showsForm) chooseView(widthClass === 'wide' ? 'both' : 'form');
        setReach(prev => ({ path, n: (prev?.n ?? 0) + 1 }));
      }}
      onJson={(path, person) => withJson(() => {
        // While a problem stands the people drawn are an earlier version's:
        // the person is looked for where the file holds them now, and the
        // list is the place when the file holds them no more, or twice.
        const now = previewStale && person !== undefined && lastRead.current ? personPathNow(lastRead.current.value, path, person) : path;
        const place = lastRead.current?.places.get(pathKey(now));
        if (place) goToLine(place.line);
      })}
    />
  );
  const scenarioId = typeof (root as { id?: unknown } | undefined)?.id === 'string' ? (root as { id: string }).id : '';

  // --- Save and Run, and what grounds Run's preparation ---
  // What Ground it holds stays with the draft in this browser, as its text does: Run leaves for the Run tab, and the scenario reopens as it was left.
  const [grounding, setGrounding] = React.useState<Grounding>(() => readGrounding(kept?.grounding));
  const groundingNow = React.useRef(grounding);
  groundingNow.current = grounding;
  const [groundOpen, setGroundOpen] = React.useState(false);
  const [serverHolds, setServerHolds] = React.useState<ServerHolds>(
    () => ({ saved: kept?.saved, preparedDigest: kept?.preparedDigest, preparedAt: kept?.preparedAt, preparedId: kept?.preparedId, preparedGround: kept?.preparedGround, preparedRevision: kept?.preparedRevision }),
  );
  /** The id this browser keeps the scenario under, once it keeps it. */
  const keptAs = React.useRef<string | undefined>(kept?.id);
  const keepNow = React.useRef<(holds: ServerHolds) => void>(() => {});
  /** Puts the Id field in hand: in the form where it shows, else on the id's line of the JSON. */
  const changeId = () => {
    const inForm = () => panes.current?.querySelector<HTMLElement>(`[data-field-path="${CSS.escape(fieldDomKey(['id']))}"] input`);
    const go = () => {
      const input = inForm();
      if (input) input.focus();
      else {
        const place = lastRead.current?.places.get(pathKey(['id']));
        if (place) withJson(() => goToLine(place.line));
      }
    };
    if (showsForm) {
      go();
      return;
    }
    chooseView('form');
    window.requestAnimationFrame(() => window.requestAnimationFrame(go));
  };
  const saveRun = useSaveAndRun({
    text,
    scenario: read.ok ? read.value : undefined,
    id: scenarioId,
    title,
    problems: count,
    initial: kept,
    // The id is set in the text of the render that calls it, never in an earlier render's.
    setId: next => setText(setJsonValue(text, ['id'], next) ?? text),
    sharedId: id => keptByAnother(id, keptAs.current),
    changeId,
    // What the server now holds is kept in this browser at once: Run leaves
    // for the Run tab before an effect would write it, and the back key
    // reopens the scenario from this copy.
    onKept: (holds) => {
      setServerHolds(holds);
      keepNow.current(holds);
    },
    grounding,
  });
  // A count typed before the server said its most is held to it once it does.
  React.useEffect(() => {
    setGrounding((prev) => {
      const held = searchesTyped(prev.maxSearches, saveRun.mostSearches);
      return held === prev.maxSearches ? prev : { ...prev, maxSearches: held };
    });
  }, [saveRun.mostSearches]);

  // --- The browser's copy: the scenario as typed, kept under its id after each check. ---
  const deleted = React.useRef(false);
  /** What Ground it held when the scenario was last kept. */
  const keptGrounding = React.useRef(grounding);
  const [room, setRoom] = React.useState<KeepResult | 'shared_id'>('kept');
  /**
   * Keeps a version of the text in this browser under the id it carries.
   * An id another scenario kept here has is not written over by a change
   * of the Id field: the version stays under the id this scenario was kept
   * under, until a save over the other makes the id this scenario's own.
   */
  const keepVersion = (version: string, problems: number, holds: ServerHolds): KeepResult | 'shared_id' => {
    const parsed = readJson(version);
    const value = parsed.ok ? parsed.value : lastRead.current?.value;
    const carried = typeof (value as { id?: unknown } | undefined)?.id === 'string' ? (value as { id: string }).id : '';
    let id = carried || 'untitled';
    if (keptByAnother(id, keptAs.current, idOfText(holds.saved?.text))) {
      if (keptAs.current === undefined) return 'shared_id';
      id = keptAs.current;
    }
    const result = keepScenario({
      id, title: scenarioTitleOf(value, filename), text: version, editedAt: editedAt.current, problems, ...holds, ...(copyOf ? { copyOf } : {}),
      ...(isUngrounded(groundingNow.current) ? {} : { grounding: groundingNow.current }),
    }, keptAs.current);
    keptGrounding.current = groundingNow.current;
    keptAs.current = id;
    return result;
  };
  keepNow.current = (holds) => {
    if (!deleted.current) setRoom(keepVersion(checkedText.current, count, holds));
  };
  React.useEffect(() => {
    if (deleted.current) return;
    setRoom(keepVersion(checkedText.current, count, serverHolds));
    // The check is what settles a version worth keeping.
  }, [check, serverHolds]);
  // What Ground it holds is kept once it stands still, never on each key.
  React.useEffect(() => {
    if (grounding === keptGrounding.current) return undefined;
    const timer = window.setTimeout(() => keepNow.current(unchecked.current.serverHolds), CHECK_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [grounding]);
  // A change the check has not yet read is kept when the creator is left or
  // the page goes away, so the last words typed are there on return.
  const unchecked = React.useRef({ text, count, serverHolds });
  unchecked.current = { text, count, serverHolds };
  React.useEffect(() => {
    const flush = () => {
      const last = unchecked.current;
      if (deleted.current || (last.text === checkedText.current && groundingNow.current === keptGrounding.current)) return;
      keepVersion(last.text, last.count, last.serverHolds);
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
    // `keepVersion` reads refs and the file's name alone.
  }, []);

  // The address names the scenario in hand, so a reload and the back key open it again.
  React.useEffect(() => {
    const named = hrefWithScenario(window.location.href, scenarioId || null);
    if (named !== window.location.href) window.history.replaceState(window.history.state, '', named);
  }, [scenarioId]);
  React.useEffect(() => () => {
    const cleaned = hrefWithScenario(window.location.href, null);
    if (cleaned !== window.location.href) window.history.replaceState(window.history.state, '', cleaned);
  }, []);

  // The status line: one of the screen's sentences on where the latest version is kept.
  const [, tick] = React.useState(0);
  React.useEffect(() => {
    const timer = window.setInterval(() => tick(n => n + 1), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const savedNow = saveRun.saved !== null && saveRun.saved.text === text;
  const keptWords = room === 'kept' ? 'kept in this browser'
    : room === 'no_room' ? 'this browser has no room left to keep drafts'
      : room === 'shared_id' ? 'not kept while another of your scenarios has its id'
        : 'this browser keeps no drafts';
  const statusWords = saveRun.saving ? 'Saving…'
    : savedNow ? `Saved ${whenWords(saveRun.saved!.at)}`
      : saveRun.saved ? `Unsaved changes · ${keptWords}`
        // The server lets a draft go after its idle time, and at a restart.
        : saveRun.letGo && room === 'kept' ? 'Kept in this browser. This server let it go; Save puts it back.'
          : `Draft · ${keptWords}`;

  // --- Download and Copy link: the file is made in the page, and the address built in it. ---
  const [passing, setPassing] = React.useState<string | null>(null);
  const passingTimer = React.useRef(0);
  const say = (words: string) => {
    window.clearTimeout(passingTimer.current);
    setPassing(words);
    passingTimer.current = window.setTimeout(() => setPassing(null), 4000);
  };
  React.useEffect(() => () => window.clearTimeout(passingTimer.current), []);
  const download = () => {
    const name = `${scenarioId || 'scenario'}.json`;
    try {
      // Through the product's one download helper: an attached link, its address let go after.
      downloadJson(`${text.replace(/\n+$/, '')}\n`, name);
      say(`Downloaded ${name}`);
      sendEvent('studio_download', { result: 'downloaded' });
    } catch {
      say('The browser blocked the download. Copy keeps the text.');
      sendEvent('studio_download', { result: 'failed' });
    }
  };
  const copyOff = linkOff(scenarioId, saveRun.preparedAt);
  const [copied, setCopied] = React.useState(false);
  const [linkField, setLinkField] = React.useState<string | null>(null);
  const linkInput = React.useRef<HTMLInputElement>(null);
  React.useLayoutEffect(() => {
    if (linkField) linkInput.current?.select();
  }, [linkField]);
  const copyLink = async () => {
    if (copyOff) return;
    const address = scenarioLink(window.location.origin, scenarioId);
    try {
      await navigator.clipboard.writeText(address);
      setLinkField(null);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      say(address.replace(/^[a-z]+:\/\//, ''));
      sendEvent('studio_copy_link', { result: 'copied' });
    } catch {
      setLinkField(address);
      sendEvent('studio_copy_link', { result: 'refused' });
    }
  };
  // The line stands while the saved version is newer than the prepared one, a change in hand or not: the link opens the same older version either way.
  const linkLine = copyOff ?? (saveRun.linkStale && saveRun.preparedAt !== null ? staleLinkLine(saveRun.preparedAt) : null);
  // An address shown for the clipboard is the id's own: it leaves when the id changes.
  React.useEffect(() => {
    setLinkField(null);
  }, [scenarioId]);
  const linkKeys = { onDownload: download, onCopy: () => { void copyLink(); }, copyOff, copied };

  // --- More: Duplicate, Discard changes, Delete; the last two ask first. ---
  const [asking, setAsking] = React.useState<'discard' | 'delete' | null>(null);
  const [deleteNote, setDeleteNote] = React.useState<string | null>(null);
  const more = [
    // Below 600 px Download and Copy link stand in More.
    ...(phone ? [
      { label: 'Download', onChoose: download },
      { label: copied ? 'Link copied' : 'Copy link', inactive: copyOff, onChoose: () => { void copyLink(); } },
    ] : []),
    { label: 'Duplicate', inactive: read.ok ? undefined : 'Fix the syntax problem first.', onChoose: () => onDuplicate(text) },
    {
      label: 'Ground it',
      onChoose: () => {
        setGroundOpen(true);
        // Open already: its first field takes the focus, as when it opens.
        document.getElementById(`${lineId}-ground-brief`)?.focus();
      },
    },
    ...(saveRun.adminWrite ? [{
      label: 'Save to this server\'s disk',
      inactive: count > 0 || !read.ok ? 'Fix the problems first.' : undefined,
      onChoose: () => { void saveRun.saveToDisk(); },
    }] : []),
    {
      label: 'Discard changes',
      inactive: !saveRun.saved ? 'Nothing is saved yet.' : savedNow ? 'No changes since your last save.' : undefined,
      onChoose: () => setAsking('discard'),
    },
    {
      label: 'Delete',
      inactive: saveRun.preparing ? 'Run is preparing this scenario.'
        : saveRun.saving ? 'Save is storing this scenario.'
          : !saveRun.online ? 'You are offline. Delete comes back with the connection.' : undefined,
      onChoose: () => setAsking('delete'),
    },
  ];
  const confirmDelete = async () => {
    setAsking(null);
    // The server holds the scenario under the id of its last save or
    // preparation, and this browser under the id it was kept as: the Id
    // field may name another of the visitor's scenarios by now.
    const serverId = saveRun.serverId();
    const outcome = serverId !== undefined ? await deleteMine(serverId) : 'deleted';
    if (outcome === 'deleted') {
      // The browser's copy goes before the creator leaves, and leaving keeps none.
      deleted.current = true;
      if (keptAs.current !== undefined) dropKept(keptAs.current);
      onClose();
      return;
    }
    setDeleteNote(outcome === 'in_use'
      ? `${title} is being prepared or a run is playing it. Delete it once that ends.`
      : `The server did not answer, so it may not have deleted ${title}. It is kept in this browser. Try again.`);
  };
  const lineId = React.useId();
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
      data-ground={groundOpen || undefined}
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
          <p className={styles.statusLine} aria-live="polite">
            {passing ?? (count > 0 ? (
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
            ) : statusWords)}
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
        {!phone && <KeysRow state={saveRun} problems={count} broken={!read.ok} phone={false} more={more} lineId={lineId} link={linkKeys} />}
      </section>
      <KeysLines state={saveRun} title={title} problems={count} broken={!read.ok} lineId={lineId} linkLine={linkLine} />
      {linkField && (
        <p className={styles.linkField}>
          <input ref={linkInput} readOnly value={linkField} aria-label="The scenario's link" className={styles.linkInput} onFocus={event => event.currentTarget.select()} />
          <span>Copy it from here.</span>
        </p>
      )}
      {groundOpen && (
        <GroundIt
          id={`${lineId}-ground`}
          grounding={grounding}
          onChange={setGrounding}
          onClose={() => {
            setGroundOpen(false);
            document.getElementById(`${lineId}-more-key`)?.focus();
          }}
          most={saveRun.mostSearches}
          ownKeyOnHosted={saveRun.payer === 'own' && saveRun.mostSearches !== null}
          free={saveRun.free}
        />
      )}
      {previewPlace === 'band' && preview}
      {deleteNote && (
        <p className={styles.deleteNote} role="status">
          <span aria-hidden="true">⚠ </span>{deleteNote}
        </p>
      )}

      <div className={styles.workRow} data-preview-column={previewPlace === 'column' || undefined}>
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
            reach={reach}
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
        {previewPlace === 'view' && (
          <div className={styles.previewPane} hidden={view !== 'preview'}>
            {view === 'preview' && preview}
          </div>
        )}
      </div>
      {previewPlace === 'column' && <div className={styles.previewColumn}>{preview}</div>}
      </div>
      {phone && <KeysRow state={saveRun} problems={count} broken={!read.ok} phone more={more} lineId={lineId} />}
      {asking === 'discard' && (
        <ConfirmDialog
          question="Discard the changes since your last save?"
          confirm="Discard"
          keep="Keep editing"
          onKeep={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            if (saveRun.saved) setText(saveRun.saved.text);
          }}
        />
      )}
      {asking === 'delete' && (
        <ConfirmDialog
          question={`Delete ${title} from this server and this browser?`}
          confirm="Delete"
          keep="Keep it"
          onKeep={() => setAsking(null)}
          onConfirm={() => { void confirmDelete(); }}
        />
      )}
    </div>
  );
}
