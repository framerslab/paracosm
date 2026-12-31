/**
 * Studio tab — drag-drop a RunArtifact JSON, render via the existing
 * static-mode adapters, and expose Promote-to-Library + Compare-against-
 * Library actions. A scenario file dropped or chosen here opens in the
 * scenario creator (creator/ScenarioCreator.tsx).
 *
 * @module paracosm/dashboard/studio/StudioTab
 */
import * as React from 'react';
import styles from './StudioTab.module.scss';
import { FileDropArea } from '../files/FileDropArea.js';
import tabStyles from '../quickstart/RunSectionTabs.module.scss';
import { StudioArtifactView } from './StudioArtifactView.js';
import { StudioBundleView } from './StudioBundleView.js';
import { useStudioPromote, type PromoteResult } from './useStudioPromote.js';
import { CompareModal } from '../compare/CompareModal.js';
import { BranchesTab } from '../branches/BranchesTab.js';
import { setSubTabUrlParam } from '../../tab-routing.js';
import { parseStudioValue, type StudioInput } from './parseStudioInput.js';
import { ScenarioCreator } from './creator/ScenarioCreator.js';
import { StartList } from './creator/StartList.js';
import { YourScenarios, type YourRow } from './creator/YourScenarios.js';
import { BUILTIN_STARTS } from './creator/builtinStarts.js';
import { copyAsItsSource, copyOfScenario, scenarioText } from './creator/startScenarios.js';
import { freeId, keptScenario, listKept, readKept, whenWords, type KeptScenario } from './creator/creatorStore.js';
import { ReferenceLink } from './creator/ReferenceLink.js';
import { placeFromHref, type ReferencePlace } from './creator/scenarioReference.js';
import { scenarioFromHref } from './creator/creatorView.js';
import { setJsonValue } from './creator/jsonEdit.js';
import { bundleRefused, kindLine, notAStudioFile } from './fileKind.js';
import { isTwinRunFile } from '../digital-twin/keptTwin.js';
import { looksLikeScenario } from './creator/scenarioShape.js';
import { FILES_NOTE, FILE_KINDS, START_HEADING, START_LEAD, STUDIO_SUB_TABS } from './startWords.js';
import { studioArrivalFrom } from './studioArrival.js';
import { KEPT_BY_MAKER, OPENS_ONLINE, arrivalWords, copyHereWords, editRequestFrom, heldNowhere, hrefWithoutEdit, notAnswered, type EditRequest } from './editScenario.js';
import { keptFromServer } from './creator/scenarioServer.js';
import { readOpening } from './readOpening.js';
import { digestOfText } from './creator/fileDigest.js';
import { PlaceholderFrame } from '../shared/Loading.js';
import { CreatorPlaceholder } from './StudioPlaceholder.js';
import { sendEvent } from '../../analytics/send.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';

type StudioSubTab = 'author' | 'branches';

interface LoadedState {
  input: Extract<StudioInput, { kind: 'single' | 'bundle' }>;
  filename: string;
  promote: PromoteResult | null;
}

/** A scenario's file as the visitor's copy. A copy of a scenario a model compiled keeps the compiler's mark. */
function markedCopy(source: Record<string, unknown>, provenance: unknown): Record<string, unknown> {
  return { ...copyOfScenario(source), ...(provenance ? { provenance } : {}) };
}

/** The Studio tab's entry point and dashboard file picker. */
export interface StudioTabProps {
  beginFile: (opener?: HTMLButtonElement) => () => boolean;
  openRun: (file: File) => Promise<string | void>;
  runLive: boolean;
  openingRun: boolean;
  /** Sub-tab to land on when the tab mounts. Used by tab-routing
   *  redirects: `?tab=branches` lands on `studio?subTab=branches`
   *  for backward compat with deep links from before the merge. */
  initialSubTab?: StudioSubTab;
  /** Whether the page was loaded on an address that names this tab. */
  openedByAddress?: boolean;
}

/** The copy of `id` this browser keeps that was edited last (`copyOf` records what a copy was made from), if any. */
function latestCopyOf(id: string): KeptScenario | undefined {
  return Object.values(readKept()).filter(entry => entry.copyOf === id).sort((a, b) => b.editedAt - a.editedAt)[0];
}

/** How long the creator's place waits for a scenario the address names before the start screen stands in for it. */
const ADDRESS_OPENING_MS = 1_000;
/** The kind line while a scenario named by its id is being read. */
const openingWords = (id: string): string => `Opening ${id}…`;

/** Opens saved Watch runs and shows Studio's artifact viewer and Branches. */
export function StudioTab({ initialSubTab = 'author', openedByAddress = false, beginFile, openRun, runLive, openingRun }: StudioTabProps): JSX.Element {
  // Edit this scenario opens on the Author tab, whatever tab the page was loaded on.
  const [subTab, setSubTab] = React.useState<StudioSubTab>(() => (typeof window !== 'undefined' && editRequestFrom(window.location.href) ? 'author' : initialSubTab));
  // The way this visit reached the tab, read once when the tab mounts.
  const [arrivedFrom] = React.useState(() => {
    const way = studioArrivalFrom(openedByAddress);
    // Edit this scenario's own address counts as its own way in.
    return typeof window !== 'undefined' && editRequestFrom(window.location.href) ? 'edit' as const : way;
  });
  // An arrival is counted once each time the Author tab comes into view:
  // when the tab opens on it, and each time it is chosen again after
  // Branches. The first says how the visit reached the tab; a return from
  // Branches is a press of the tab row. A change inside the tab sends none.
  const arrivalSent = React.useRef(false);
  const arrivedBefore = React.useRef(false);
  React.useEffect(() => {
    if (subTab !== 'author') {
      arrivalSent.current = false;
      return;
    }
    if (arrivalSent.current) return;
    arrivalSent.current = true;
    sendEvent('studio_arrive', { from: arrivedBefore.current ? 'tab' : arrivedFrom });
    arrivedBefore.current = true;
  }, [subTab, arrivedFrom]);
  // Persist the sub-tab choice in the URL so a page refresh or shared
  // link lands the user back on the same Branches / Author panel.
  // 'author' is the default; omit the param for that case so the URL
  // stays clean, only push '?sub=branches' for the non-default.
  const handleSubTabChange = React.useCallback((next: StudioSubTab) => {
    setSubTab(next);
    setSubTabUrlParam(next === 'author' ? null : next);
  }, []);
  const [loaded, setLoaded] = React.useState<LoadedState | null>(null);
  /** The scenario open in the creator: its text, what its head shows until it has a title, the browser's copy when it opened from one, and the scenario it is a new copy of. */
  const [scenario, setScenario] = React.useState<{ text: string; filename: string; kept?: KeptScenario | null; copyOf?: string; opened: number } | null>(null);
  /**
   * True for the first moment that a scenario the address names is being read:
   * the creator's place waits for it, so the start screen does not show first
   * and give way. A read that takes longer hands the visitor the start screen,
   * to go on from while it lasts, under a line that says what is on its way.
   */
  const [addressOpening, setAddressOpening] = React.useState(() => typeof window !== 'undefined'
    && (editRequestFrom(window.location.href) !== null || scenarioFromHref(window.location.href) !== null));
  React.useEffect(() => {
    // An address that opens on Branches is read once the Author tab shows.
    if (!addressOpening || subTab !== 'author') return undefined;
    const timer = window.setTimeout(() => {
      setAddressOpening(false);
      const named = scenarioFromHref(window.location.href);
      if (named) setKind(prev => prev ?? { text: openingWords(named), opening: true });
    }, ADDRESS_OPENING_MS);
    return () => window.clearTimeout(timer);
  }, [addressOpening, subTab]);
  /** The id an address named that neither this browser nor this server holds. */
  const [notFound, setNotFound] = React.useState<string | null>(null);
  /** The part the reference's Edit this part in Studio asked to show. */
  const [place, setPlace] = React.useState<ReferencePlace | null>(null);
  /** The start view's sentence for a scenario Edit this scenario could not open. */
  const [startNote, setStartNote] = React.useState<string | null>(null);
  /** An Edit this scenario request made offline, which opens when the connection is back. */
  const [waiting, setWaiting] = React.useState<EditRequest | null>(null);

  /**
   * Counts each scenario or run opened or closed, so a scenario that is
   * still being read from the server when the visitor opens another, opens
   * a run's file or leaves the creator, opens over nothing.
   */
  const openCount = React.useRef(0);

  /** An offer in the kind line (Open it, Start a new copy, Try again), and what it says is on its way, belong to the request that made it: another scenario opened takes them away. */
  const dropOffer = () => setKind(prev => (prev?.keys || prev?.opening ? null : prev));

  /** A row of the start list was pressed: that choice stands, and what was still being read opens over nothing. */
  const choose = () => {
    openCount.current += 1;
    setKind(prev => (prev?.opening ? null : prev));
  };

  /**
   * Opens a new scenario in the creator. Its id is its own: where this
   * browser already keeps a scenario under the id, the new one takes the
   * next free id, so no scenario kept here is written over.
   */
  const openNew = React.useCallback((opened: { text: string; filename: string; copyOf?: string }) => {
    openCount.current += 1;
    dropOffer();
    let text = opened.text;
    try {
      const id = (JSON.parse(text) as { id?: unknown }).id;
      const taken = new Set(Object.keys(readKept()));
      if (typeof id === 'string' && id && taken.has(id)) text = setJsonValue(text, ['id'], freeId(id, taken)) ?? text;
    } catch {
      // Text that does not parse opens as it is, with its syntax problem listed.
    }
    setNotFound(null);
    setScenario({ text, filename: opened.filename, kept: null, copyOf: opened.copyOf, opened: Date.now() });
  }, []);

  /** Opens a scenario of the visitor's own: from this browser's copy, or by its id from the server. */
  const openYours = React.useCallback(async (id: string, title: string): Promise<boolean> => {
    openCount.current += 1;
    dropOffer();
    const opening = openCount.current;
    const kept = keptScenario(id);
    if (kept) {
      setNotFound(null);
      setScenario({ text: kept.text, filename: kept.title, kept, opened: Date.now() });
      return true;
    }
    /** The server gave no file it could stand by: the line says so beside a key that asks again. */
    const again = (status: number): true => {
      setKind({ text: notAnswered(id, status), keys: [{ label: 'Try again', run: () => { void openYours(id, title); } }] });
      return true;
    };
    // The visitor opened another scenario, or left this one, while the server was read: that choice stands.
    const passed = () => opening !== openCount.current;
    try {
      const { status, answer, mine } = await readOpening(id);
      if (passed()) return true;
      if (status === 403 || status === 404) return false;
      if (!answer || typeof answer.source !== 'object' || answer.source === null) return again(status);
      const sourceKind = answer.kind ?? '';
      if (sourceKind === 'studio' && !mine) return again(0);
      const row = mine?.rows.find(entry => entry.id === id);
      // The visitor's own scenario opens as itself; any other opens as their copy.
      if (sourceKind !== 'draft' && !(sourceKind === 'studio' && row)) {
        openNew({ text: scenarioText(markedCopy(answer.source as Record<string, unknown>, answer.provenance)), filename: `${title} copy`, copyOf: id });
        return true;
      }
      const at = Date.now();
      const text = scenarioText(answer.source);
      setNotFound(null);
      setScenario({ text, filename: title, kept: keptFromServer({ id, title, text, kind: sourceKind, digest: answer.digest ?? '', revision: answer.revision, row, now: at }), opened: at });
      return true;
    } catch {
      return passed() || again(0);
    }
  }, [openNew]);

  // An address that names a scenario opens it: a reload, the back key from
  // Run, a copied address. It is read once, the first time the Author tab
  // shows: an address that opens on Branches keeps its scenario for then.
  const addressRead = React.useRef(false);
  React.useEffect(() => {
    if (addressRead.current || subTab !== 'author') return;
    addressRead.current = true;
    const named = scenarioFromHref(window.location.href);
    if (!named || editRequestFrom(window.location.href)) return;
    void openYours(named, named).then((found) => {
      if (!found) setNotFound(named);
      setAddressOpening(false);
      setKind(prev => (prev?.text === openingWords(named) ? null : prev));
    });
  }, [subTab, openYours]);
  /**
   * Edit this scenario: the scenario a run played, or Run's chosen one, in
   * the creator. The visitor's own scenario opens as itself; any other (a
   * built-in, a Write your own compile, another visitor's Studio scenario)
   * as the visitor's copy. The arrival line says which, and whether the file
   * is the version the run played.
   */
  const openEdit = React.useCallback(async (request: EditRequest): Promise<void> => {
    openCount.current += 1;
    const opening = openCount.current;
    /** True once the visitor has opened another scenario, or left this one: that choice stands, and this line goes. */
    const passed = () => {
      if (opening === openCount.current) return false;
      setKind(prev => (prev?.text === openingWords(request.id) ? null : prev));
      return true;
    };
    /** The server gave no file it could stand by: the line says so beside a key that asks again. */
    const again = (status: number) => setKind({ text: notAnswered(request.id, status), keys: [{ label: 'Try again', run: () => { void openEdit(request); } }] });
    setStartNote(null);
    setWaiting(null);
    setKind({ text: openingWords(request.id), opening: true });
    const { status, answer, kept, keptDigest, mine } = await readOpening(request.id, true);
    if (passed()) return;
    if (!answer || typeof answer.source !== 'object' || answer.source === null) {
      if (kept) {
        const words = arrivalWords({ name: kept.title, kind: '', builtin: false, copyId: null, digest: keptDigest, heldBy: 'browser', played: request.played });
        setKind(words ? { text: words } : null);
        setScenario({ text: kept.text, filename: kept.title, kept, opened: Date.now() });
        return;
      }
      // A copy of it this browser keeps opens without the server: the line says why the server's does not, and offers the copy.
      const copyHere = latestCopyOf(request.id);
      if (copyHere) {
        const offline = status === 0 && navigator.onLine === false;
        const name = copyHere.title.endsWith(' copy') ? copyHere.title.slice(0, -' copy'.length) : request.id;
        const openHere = () => {
          openCount.current += 1;
          const entry = keptScenario(copyHere.id) ?? copyHere;
          setScenario({ text: entry.text, filename: entry.title, kept: entry, opened: Date.now() });
          // No file of the server's to compare it with: the line claims no version but says whose this one is.
          const words = arrivalWords({ name, kind: '', builtin: false, copyId: null, digest: '', heldBy: 'browser', played: request.played });
          setKind(words ? { text: words } : null);
        };
        const asks = status !== 403 && status !== 404 && !offline;
        setKind({
          text: copyHereWords({ id: request.id, name, status, offline, when: whenWords(copyHere.editedAt) }),
          keys: [
            { label: 'Open it', run: openHere },
            ...(asks ? [{ label: 'Try again', run: () => { void openEdit(request); } }] : []),
          ],
        });
        // Offline, the request is asked again once the connection is back, unless the copy has opened by then.
        if (offline) setWaiting(request);
        return;
      }
      if (status === 403 || status === 404) {
        setKind(null);
        setStartNote(status === 403 ? KEPT_BY_MAKER : heldNowhere(request.id));
        return;
      }
      if (status === 0 && navigator.onLine === false) {
        setKind(null);
        setStartNote(OPENS_ONLINE);
        setWaiting(request);
        return;
      }
      // Still loading after a restart, no answer, or a failure: the server may well hold it.
      again(status);
      return;
    }
    const source = answer.source as Record<string, unknown>;
    const sourceKind = answer.kind ?? '';
    const labels = typeof source.labels === 'object' && source.labels !== null ? source.labels as { name?: unknown } : {};
    const name = typeof labels.name === 'string' && labels.name.trim() ? labels.name.trim() : request.id;
    const digest = typeof answer.digest === 'string' ? answer.digest : '';
    // The visitor's own: kept in this browser, or a draft or preparation of theirs on the server.
    // The source route answers a preparation to anyone who names it, so the visitor's list says whose it is.
    if (!kept && sourceKind === 'studio' && !mine) {
      again(0);
      return;
    }
    const row = mine?.rows.find(entry => entry.id === request.id);
    if (kept || sourceKind === 'draft' || (sourceKind === 'studio' && row)) {
      const at = Date.now();
      const text = kept?.text ?? scenarioText(source);
      setScenario({ text, filename: name, kept: kept ?? keptFromServer({ id: request.id, title: name, text, kind: sourceKind, digest, revision: answer.revision, row, now: at }), opened: at });
      // The browser's copy opens with its edits, so the line speaks of the server's version only where the two are one.
      const heldBy = kept && keptDigest !== digest ? 'browser' as const : 'server' as const;
      const words = arrivalWords({ name, kind: sourceKind, builtin: false, copyId: null, digest: heldBy === 'browser' ? keptDigest : digest, heldBy, played: request.played });
      setKind(words ? { text: words } : null);
      return;
    }
    const builtin = sourceKind === 'builtin' || BUILTIN_STARTS.some(start => start.id === request.id);
    const copy = markedCopy(source, answer.provenance);
    const openCopy = () => {
      openCount.current += 1;
      const copyId = freeId(String(copy.id), new Set(Object.keys(readKept())));
      const text = scenarioText({ ...copy, id: copyId });
      setScenario({ text, filename: `${name} copy`, kept: null, copyOf: request.id, opened: Date.now() });
      const words = arrivalWords({ name, kind: sourceKind, builtin, copyId, digest, played: request.played });
      setKind(words ? { text: words } : null);
    };
    // A copy of it this browser already keeps: offered first, with a new copy beside it.
    const earlier = latestCopyOf(request.id);
    if (!earlier) {
      openCopy();
      return;
    }
    /** Opens the copy kept here, and says whether it is the version the run played: a copy differs from its source by its id and its title. */
    const openKept = async () => {
      openCount.current += 1;
      const at = openCount.current;
      const entry = keptScenario(earlier.id) ?? earlier;
      const made = await digestOfText(copyAsItsSource(entry.text, source));
      if (at !== openCount.current) return;
      const words = arrivalWords({ name, kind: '', builtin: false, copyId: null, digest: made, heldBy: made === digest ? 'server' : 'browser', played: request.played });
      setScenario({ text: entry.text, filename: entry.title, kept: entry, opened: Date.now() });
      setKind(words ? { text: words } : null);
    };
    setKind({
      text: `You have a copy of ${name} from ${whenWords(earlier.editedAt)}.`,
      keys: [
        { label: 'Open it', run: () => { void openKept(); } },
        { label: 'Start a new copy', run: openCopy },
      ],
    });
  }, []);
  // The sentence for a scenario that could not open goes once another file has opened, and with it the wait for the connection.
  React.useEffect(() => {
    if (!scenario && !loaded) return;
    setStartNote(null);
    setWaiting(null);
    // The request stays in the address until a file answers it: Back and Forward, or a reload, meet an offer or a Try again as it stood.
    if (editRequestFrom(window.location.href)) window.history.replaceState(window.history.state, '', hrefWithoutEdit(window.location.href));
  }, [scenario, loaded]);
  // The reference's Edit this part in Studio: the scenario last open here, with that part in view.
  React.useEffect(() => {
    const asked = placeFromHref(window.location.href);
    const url = new URL(window.location.href);
    if (!url.searchParams.has('section')) return;
    url.searchParams.delete('section');
    window.history.replaceState(window.history.state, '', url.toString());
    if (!asked || scenarioFromHref(window.location.href) || editRequestFrom(window.location.href)) return;
    const last = listKept()[0];
    if (!last) return;
    setPlace(asked);
    setScenario({ text: last.text, filename: last.title, kept: last, opened: Date.now() });
    // The address is read once, when the tab opens.
  }, []);
  React.useEffect(() => {
    if (!waiting) return undefined;
    const back = () => { void openEdit(waiting); };
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, [waiting, openEdit]);
  React.useEffect(() => {
    const request = editRequestFrom(window.location.href);
    if (!request) return;
    sendEvent('studio_create', { from: request.from });
    void openEdit(request).then(() => setAddressOpening(false));
    // The address is read once, when the tab opens.
  }, []);
  const [compareOpen, setCompareOpen] = React.useState(false);
  /** The kind line: what the last file read was and where it opens, or the scenario on its way (`opening`), until the next file or its close key. */
  const [kind, setKind] = React.useState<{ text: string; opening?: boolean; keys?: Array<{ label: string; run: () => void }> } | null>(null);
  const promote = useStudioPromote();

  const loadedBar = React.useRef<HTMLElement>(null);
  const loadedInput = loaded?.input;
  React.useLayoutEffect(() => {
    if (loadedInput) loadedBar.current?.focus({ preventScroll: true });
  }, [loadedInput]);

  async function openFile(value: unknown, file: File, text: string): Promise<string | void> {
    setKind(null);
    const input = parseStudioValue(value, file.size);
    if (input.kind !== 'error') {
      sendEvent('studio_file_open', { kind: input.kind === 'bundle' ? 'bundle' : 'run' });
      openCount.current += 1;
      setKind({ text: input.kind === 'bundle' ? kindLine(file.name, 'bundle', input.artifacts.length) : kindLine(file.name, 'run_studio') });
      setLoaded({ input, filename: file.name, promote: null });
      return;
    }
    if (input.bundleLimit) {
      sendEvent('studio_file_open', { kind: 'refused' });
      return input.message;
    }
    // A file is a scenario by what it holds, never by the scenario schema:
    // one with problems opens in the creator, where they are listed.
    if (looksLikeScenario(value)) {
      sendEvent('studio_file_open', { kind: 'scenario' });
      sendEvent('studio_create', { from: 'file' });
      // A built-in's own file opens as the visitor's copy, as its row does:
      // its id is the built-in's, which no one else can save under.
      const builtin = BUILTIN_STARTS.some(({ id }) => id === (value as { id?: unknown }).id);
      setKind({ text: kindLine(file.name, 'scenario') });
      openNew(builtin
        ? { text: scenarioText(copyOfScenario(value as Record<string, unknown>)), filename: file.name, copyOf: String((value as { id?: unknown }).id) }
        : { text, filename: file.name });
      return;
    }
    // A file of recorded frames, each with a type, is a saved run. It is
    // read after the scenario's shape: a scenario's own events may carry a
    // type too.
    if (
      value && typeof value === 'object' && 'events' in value && Array.isArray(value.events) &&
      value.events.some((event: unknown) =>
        event !== null && typeof event === 'object' && 'type' in event && typeof event.type === 'string'
      )
    ) {
      sendEvent('studio_file_open', { kind: 'run' });
      // The kind line waits for Watch's reader: a file it refuses shows its reason alone.
      const refused = await openRun(file);
      if (refused) return refused;
      openCount.current += 1;
      setKind({ text: kindLine(file.name, isTwinRunFile(value) ? 'twin_watch' : 'run_watch') });
      return;
    }
    sendEvent('studio_file_open', { kind: 'refused' });
    // A bundle in its wrapper that the reader refused (no runs, a run it cannot read) keeps the reader's reason.
    if (value && typeof value === 'object' && !Array.isArray(value) && Array.isArray((value as { artifacts?: unknown }).artifacts)) {
      return bundleRefused(file.name, input.message);
    }
    return notAStudioFile(file.name, value);
  }

  const onPromoteSingle = React.useCallback(async () => {
    if (!loaded || loaded.input.kind !== 'single') return;
    const result = await promote.promoteSingle(loaded.input.artifact);
    // Functional updater so a state change between the await and the
    // resolve (e.g. user dropped a different file) merges into the
    // latest state instead of overwriting it with the stale `loaded`.
    if (result) setLoaded((prev) => (prev ? { ...prev, promote: result } : prev));
  }, [loaded, promote]);

  const onPromoteBundle = React.useCallback(async () => {
    if (!loaded || loaded.input.kind !== 'bundle') return;
    const result = await promote.promoteBundle(loaded.input.artifacts);
    if (result) setLoaded((prev) => (prev ? { ...prev, promote: result } : prev));
  }, [loaded, promote]);

  const onCompare = React.useCallback(() => setCompareOpen(true), []);

  const reset = React.useCallback(() => {
    setLoaded(null);
    setCompareOpen(false);
  }, []);

  const extraArtifacts: RunArtifact[] | undefined = (() => {
    if (!loaded) return undefined;
    if (loaded.input.kind === 'single') return [loaded.input.artifact];
    return loaded.input.artifacts;
  })();

  // bundleId for CompareModal: prefer the freshly-Promoted bundleId
  // (so the bundle's full Library context loads). Otherwise null —
  // CompareModal renders the extras-only path.
  const compareBundleId: string | null = (() => {
    if (loaded?.promote?.kind === 'bundle') return loaded.promote.bundleId;
    return null;
  })();

  return (
    <div className={styles.tab}>
      <div className={tabStyles.row}>
        <div className={tabStyles.tabs}>
          <div role="tablist" aria-label="Studio sub-navigation" className={tabStyles.list}>
            {STUDIO_SUB_TABS.map(({ id, label }, index) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`studio-tab-${id}`}
                aria-selected={subTab === id}
                aria-controls={`studio-panel-${id}`}
                data-chosen={subTab === id}
                className={`${tabStyles.tab} ${styles.tabKey}`}
                tabIndex={subTab === id ? 0 : -1}
                onClick={() => handleSubTabChange(id)}
                onKeyDown={(event) => {
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1
                    : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? 1 - index : undefined;
                  if (next === undefined) return;
                  event.preventDefault();
                  const nextId = STUDIO_SUB_TABS[next].id;
                  handleSubTabChange(nextId);
                  document.getElementById(`studio-tab-${nextId}`)?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div id="studio-panel-branches" role="tabpanel" aria-labelledby="studio-tab-branches" hidden={subTab !== 'branches'}>
        {subTab === 'branches' && <BranchesTab />}
      </div>
      <div id="studio-panel-author" role="tabpanel" aria-labelledby="studio-tab-author" hidden={subTab !== 'author'}>
        <div role="status" className={styles.kindSlot}>
          {kind && (
            <p className={styles.kindLine} data-testid="kind-line">
              <span>{kind.text}</span>
              {kind.keys?.map(key => (
                <button key={key.label} type="button" className={styles.kindKey} onClick={key.run}>{key.label}</button>
              ))}
              <button type="button" className={styles.kindClose} aria-label="Dismiss" onClick={() => setKind(null)}>
                <span aria-hidden="true">×</span>
              </button>
            </p>
          )}
        </div>
        {/* The creator stays while Branches is shown, so its text and history wait for the return. */}
        {scenario && (
          <ScenarioCreator
            key={scenario.opened}
            initialText={scenario.text}
            filename={scenario.filename}
            kept={scenario.kept}
            copyOf={scenario.copyOf ?? scenario.kept?.copyOf}
            initialPlace={place}
            onClose={() => {
              openCount.current += 1;
              setPlace(null);
              setScenario(null);
            }}
            onDuplicate={(text) => {
              let copy = text;
              try {
                const parsed = JSON.parse(text) as Record<string, unknown>;
                copy = scenarioText(copyOfScenario(parsed));
              } catch {
                // Duplicate is offered only for text that parses.
              }
              sendEvent('studio_create', { from: 'yours' });
              openNew({ text: copy, filename: scenario.filename });
            }}
          />
        )}
        {subTab === 'author' && !scenario && !loaded && addressOpening && (
          <PlaceholderFrame phase="placeholder" data-testid="studio-opening"><CreatorPlaceholder /></PlaceholderFrame>
        )}
        {subTab === 'author' && !scenario && !loaded && !addressOpening && (
          <FileDropArea
            heading={START_HEADING}
            lead={START_LEAD}
            onPick={beginFile}
            onOpen={openFile}
            message={openingRun ? 'Opening the run on Watch…' : undefined}
            note={runLive ? 'A run opens once the run on screen ends.' : undefined}
          >
            {startNote && <p className={styles.notFound} role="status">{startNote}</p>}
            {notFound && (
              <p className={styles.notFound} role="status">
                {`No scenario with the id ${notFound} is in this browser or on this server. Start from one below, or drop its file.`}
              </p>
            )}
            <div className={styles.startColumns}>
              <StartList
                onChoose={choose}
                onOpen={(opened, from) => {
                  // A file still being read opens nothing over the scenario chosen here.
                  beginFile();
                  sendEvent('studio_create', { from });
                  openNew(opened);
                }}
              />
              <div className={styles.startSide}>
                <YourScenarios
                  onOpen={(row: YourRow) => {
                    sendEvent('studio_create', { from: 'yours' });
                    void openYours(row.id, row.title);
                  }}
                  onDuplicate={(row: YourRow) => {
                    if (!row.kept) return;
                    let copy = row.kept.text;
                    try {
                      copy = scenarioText(copyOfScenario(JSON.parse(row.kept.text) as Record<string, unknown>));
                    } catch {
                      // A kept scenario whose text does not parse is copied as it is.
                    }
                    sendEvent('studio_create', { from: 'yours' });
                    openNew({ text: copy, filename: row.title });
                  }}
                />
                <aside className={styles.filesLine} aria-label="Files this tab opens">
                  <ul>
                    {FILE_KINDS.map(({ name, rest }) => (
                      <li key={name}><strong>{name}</strong>{` · ${rest}`}</li>
                    ))}
                  </ul>
                  <p>{FILES_NOTE}</p>
                  <p><ReferenceLink className={styles.referenceLink} /></p>
                </aside>
              </div>
            </div>
          </FileDropArea>
        )}
        {subTab === 'author' && !scenario && loaded && (
          <>
            <section className={styles.loadedBar} tabIndex={-1} ref={loadedBar} aria-label="Loaded file">
              <span role="status" className="sr-only">
                {loaded.input.kind === 'bundle' ? `Opening the bundle of ${loaded.input.artifacts.length} runs in Studio…` : 'Run opened in Studio.'}
              </span>
              <span>
                <strong>{loaded.filename}</strong>
                {' · '}
                {loaded.input.kind === 'single' ? 'Saved run' : `bundle of ${loaded.input.artifacts.length}`}
                {loaded.promote && (loaded.promote.kind === 'single'
                  ? loaded.promote.alreadyExisted
                    ? ' · already in Library'
                    : ' · added to Library'
                  : ` · added to Library (${loaded.promote.runIds.length} runs)`)}
              </span>
              <button type="button" className={styles.bundleDrillBack} onClick={() => { reset(); setKind(null); }}>
                Open another file
              </button>
            </section>
            {promote.error && (
              <div className={styles.errorBanner} role="alert">{promote.error}</div>
            )}
            {loaded.input.kind === 'single' && (
              <StudioArtifactView
                artifact={loaded.input.artifact}
                onPromote={onPromoteSingle}
                onCompare={onCompare}
                promoteBusy={promote.busy}
                alreadyExisted={loaded.promote?.kind === 'single' && loaded.promote.alreadyExisted}
              />
            )}
            {loaded.input.kind === 'bundle' && (
              <StudioBundleView
                artifacts={loaded.input.artifacts}
                bundleId={loaded.input.bundleId}
                onPromote={onPromoteBundle}
                onCompare={onCompare}
                promoteBusy={promote.busy}
                alreadyExisted={loaded.promote?.kind === 'bundle' && loaded.promote.alreadyExisted.every(Boolean)}
              />
            )}
          </>
        )}
      </div>
      <CompareModal
        bundleId={compareBundleId}
        extraArtifacts={extraArtifacts}
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}
