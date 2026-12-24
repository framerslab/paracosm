/**
 * Save and Run of Studio's scenario creator, as one state: what the
 * server last saved, whether a save or a preparation is at work, the parts
 * a preparation has written, and the sentence each outcome leaves under
 * the row of keys.
 *
 * Save stores the scenario as the visitor's own. Run saves it, prepares it
 * when this version has not been prepared, makes it the visitor's chosen
 * scenario and opens the Run tab at its link.
 *
 * @module paracosm/dashboard/studio/creator/useSaveAndRun
 */
import * as React from 'react';
import { scenarioSourceDigest } from '../../../../../engine/schema/scenario-source.js';
import { sendEvent } from '../../../analytics/send.js';
import { noteStudioRun } from '../../../analytics/studioRun.js';
import { modelCallFields, readTabKeyOverrides } from '../../../hooks/useLastLaunchConfig.js';
import { safeLocalStorage } from '../../quickstart/first-screen/effectiveLaunch.js';
import { parseRateLimit } from '../../quickstart/first-screen/useServerFacts.js';
import { buildScenarioCompileRequest } from '../../settings/scenarioCompileRequest.js';
import { sessionProviderKeys } from '../../settings/sessionProviderKeys.js';
import { hasProviderCredentials } from '../../../../../engine/provider/credentials.js';
import { copyIdOf, idOfText, readKept } from './creatorStore.js';
import { ADMIN_TOKEN_HEADER, ADMIN_TOKEN_WHERE, clearAdminToken, dropUnsendableAdminToken, readAdminToken } from '../../../admin-token.js';
import { NO_GROUNDING, dayUsed, groundKey, groundMatches, linkLimitWords, type Grounding } from './grounding.js';
import { sizeWords, SCENARIO_MAX_BYTES } from './scenarioCheck.js';
import { emitScenarioUpdated } from '../../../scenario-sync.js';
import {
  PREPARED_PARTS,
  catalogHolds,
  chooseScenario,
  prepareScenario,
  readMine,
  saveScenario,
  type ChooseOutcome,
  type PartState,
  type SaveOutcome,
} from './scenarioServer.js';

/** Who pays for a preparation: the host's key on the hosted demo, the visitor's own key, or the server's. */
export type PreparePayer = 'host' | 'own' | 'server';

/** Whether a preparation runs on the visitor's own key: they hold one, and Settings names no model on this machine. */
const ownKeyPays = (): boolean => hasProviderCredentials(modelCallFields(sessionProviderKeys(readTabKeyOverrides()), safeLocalStorage()));

/** A sentence under the row of keys, with the key it offers when it offers one. */
export interface CreatorNote {
  /** Whose outcome it is. */
  of: 'save' | 'run';
  /** The sentence, in the screen's words. */
  text: string;
  /** True for an outcome that went as asked: said with no warning glyph. */
  ok?: boolean;
  /** A key in that line: its words and what it does. */
  action?: { label: string; run: () => void } | { label: string; href: string };
  /** A second key in that line, after the first. */
  second?: { label: string; run: () => void };
}

/** What the server holds of the scenario in hand, as this browser's copy keeps it. */
export interface ServerHolds {
  /** The text the server last saved, and when. */
  saved?: { text: string; at: number };
  /** The digest of the version Run last prepared. */
  preparedDigest?: string;
  /** When that preparation was made. */
  preparedAt?: number;
  /** The id it was prepared under, which the Id field may have left since: a link opens that id and no other. */
  preparedId?: string;
  /** What that preparation was grounded in besides the file (`groundKey`); absent for nothing. */
  preparedGround?: string;
  /** Which preparation of its id the server named it (`revision`): a later one under the id, another tab's, has another. */
  preparedRevision?: string;
}

/** A preparation at work: each part's state, and how many are written. */
export interface PreparingState {
  parts: Record<string, PartState>;
  done: number;
}

export interface SaveAndRun {
  online: boolean;
  /** False where the browser keeps no cookie, so nothing can be saved as the visitor's own. */
  cookies: boolean;
  saved: { text: string; at: number } | null;
  /** True when this browser's copy says the server saved the scenario and the server holds it no longer. */
  letGo: boolean;
  saving: boolean;
  preparing: PreparingState | null;
  /** True when the version in hand is the version Run last prepared. */
  prepared: boolean;
  /** True when the link opens a prepared version older than the version last saved. */
  linkStale: boolean;
  /**
   * When Run last prepared the scenario under the id in hand, for its link:
   * null when no preparation of this id is known, from this browser's own
   * record or from the server's list. 0 for one whose time is not known.
   */
  preparedAt: number | null;
  payer: PreparePayer;
  /** The day's free preparations on the host's key, when the server says them. */
  free: { remaining: number; limit: number; resetAt: number } | null;
  note: CreatorNote | null;
  /** Saves the scenario; `over` saves it over another of the visitor's scenarios that has its id. */
  save: (over?: boolean) => Promise<boolean>;
  /** The id the server holds this scenario under, when it holds it. */
  serverId: () => string | undefined;
  run: () => Promise<void>;
  /** The most web searches the server runs for one preparation, or null where it sets none (`compile` in GET /admin-config, the hosted demo's). */
  mostSearches: number | null;
  /** True where the server takes an administrator's disk save (`adminWrite` in GET /admin-config). */
  adminWrite: boolean;
  /** Saves the scenario to the server's scenarios folder with the administrator's token. */
  saveToDisk: () => Promise<void>;
  stop: () => void;
  dismissNote: () => void;
}

export interface SaveAndRunInput {
  text: string;
  /** The scenario as the text reads, or undefined while it does not parse. */
  scenario: unknown;
  id: string;
  title: string;
  problems: number;
  /** What this browser kept of the scenario when it opened. */
  initial: ServerHolds | null;
  /** Sets the file's id (for an id the server holds already). */
  setId: (id: string) => void;
  /** True when this browser keeps another scenario under `id`. */
  sharedId: (id: string) => boolean;
  /** Puts the Id field in hand. */
  changeId: () => void;
  /** What grounds Run's preparation: a brief, a link and a web search. */
  grounding?: Grounding;
  /** Says what the server now holds, so the browser's copy keeps it. */
  onKept: (kept: ServerHolds) => void;
}

function resetWords(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at);
}

/** Save and Run for the scenario in hand. */
export function useSaveAndRun({ text, scenario, id, title, problems, initial, setId, sharedId, changeId, onKept, grounding = NO_GROUNDING }: SaveAndRunInput): SaveAndRun {
  const [online, setOnline] = React.useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const [cookies, setCookies] = React.useState(() => typeof navigator === 'undefined' || navigator.cookieEnabled !== false);
  const [saved, setSaved] = React.useState<{ text: string; at: number } | null>(initial?.saved ?? null);
  const [letGo, setLetGo] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [preparing, setPreparing] = React.useState<PreparingState | null>(null);
  const [preparedDigest, setPreparedDigest] = React.useState<string | null>(initial?.preparedDigest ?? null);
  const [preparedAt, setPreparedAt] = React.useState<number | null>(initial?.preparedDigest ? initial.preparedAt ?? null : null);
  // The id the known preparation was made under: a copy kept before the id was recorded was prepared under the id it opens with.
  const [preparedId, setPreparedId] = React.useState<string | null>(initial?.preparedDigest ? initial.preparedId ?? id : null);
  const [digest, setDigest] = React.useState<string | null>(null);
  const [savedDigest, setSavedDigest] = React.useState<string | null>(null);
  /** Counts the preparations made here, so a list the server was asked for before one of them is not read as newer than it. */
  const preparations = React.useRef(0);
  /** The last list asked for and the last one read, so an answer that comes late writes over no newer one. */
  const lookups = React.useRef({ asked: 0, read: 0 });
  const [note, setNote] = React.useState<CreatorNote | null>(null);
  const [hosted, setHosted] = React.useState<boolean | null>(null);
  const [adminWrite, setAdminWrite] = React.useState(false);
  const [mostSearches, setMostSearches] = React.useState<number | null>(null);
  /** What the known preparation was grounded in (`groundKey`); empty for nothing. */
  const [preparedGround, setPreparedGround] = React.useState(initial?.preparedDigest ? initial.preparedGround ?? '' : '');
  /** Which preparation of the id the known one is, as the server named it (`revision`). */
  const [preparedRevision, setPreparedRevision] = React.useState<string | undefined>(initial?.preparedDigest ? initial.preparedRevision : undefined);
  const groundingNow = React.useRef(grounding);
  groundingNow.current = grounding;
  const [free, setFree] = React.useState<SaveAndRun['free']>(null);
  const stopper = React.useRef<AbortController | null>(null);
  /** True from a press of Run until that press has ended, so a second press starts nothing beside it. */
  const running = React.useRef(false);
  const savingNow = React.useRef(false);
  const alive = React.useRef(true);
  /**
   * The id the server holds this scenario under: the id of its last save
   * or preparation, which the Id field may have left since. A save under
   * that id is the same scenario's, and Delete reaches that id.
   */
  const heldAs = React.useRef<string | undefined>(
    initial?.saved ? idOfText(initial.saved.text) ?? id : initial?.preparedDigest ? id : undefined,
  );
  // What the handlers read at the moment they run.
  const now = React.useRef({ text, scenario, id, title, problems, saved, preparedDigest, preparedAt, preparedId, preparedGround, preparedRevision });
  now.current = { text, scenario, id, title, problems, saved, preparedDigest, preparedAt, preparedId, preparedGround, preparedRevision };
  /** What the server holds now, with the parts `over` changes; a part given as undefined is let go. */
  const holdsNow = (over: ServerHolds = {}): ServerHolds => ({
    saved: now.current.saved ?? undefined,
    preparedDigest: now.current.preparedDigest ?? undefined,
    preparedAt: now.current.preparedAt ?? undefined,
    preparedId: now.current.preparedId ?? undefined,
    preparedGround: now.current.preparedGround || undefined,
    preparedRevision: now.current.preparedRevision,
    ...over,
  });
  /** What the record holds of what a preparation was made from: its version, its grounding and its revision. */
  const NO_MADE_FROM: ServerHolds = { preparedDigest: undefined, preparedGround: undefined, preparedRevision: undefined };
  /** Lets go of the preparation this browser recorded. */
  const NO_PREPARATION: ServerHolds = { ...NO_MADE_FROM, preparedAt: undefined, preparedId: undefined };
  // The creator's own handlers as the latest render gave them: a key in a
  // note is pressed long after the render that wrote the note.
  const calls = React.useRef({ setId, sharedId, changeId, onKept });
  calls.current = { setId, sharedId, changeId, onKept };
  /**
   * Lets go of what this page recorded of a preparation: all of it, or
   * (`keepLink`) what it was made from alone, where the server still holds
   * a preparation of the id, which the link opens.
   */
  const forgetPreparation = (keepLink: boolean): void => {
    setPreparedDigest(null);
    setPreparedGround('');
    setPreparedRevision(undefined);
    if (!keepLink) {
      setPreparedAt(null);
      setPreparedId(null);
    }
    calls.current.onKept(holdsNow(keepLink ? NO_MADE_FROM : NO_PREPARATION));
  };

  // Leaving the creator ends what Run has under way, as Stop does: a
  // preparation nobody waits for opens no Run tab over another screen.
  React.useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopper.current?.abort();
    };
  }, []);

  // What this browser kept of the server's side is read as a hint: the
  // server lets a draft go after its idle time and holds a preparation in
  // memory, so a restart drops both. The visitor's own list says once, as
  // the scenario opens, whether its draft still stands; the effect below
  // reads its preparation, by the id in hand.
  React.useEffect(() => {
    const opened = initial;
    if (!opened?.saved) return undefined;
    const controller = new AbortController();
    void readMine(controller.signal).then((mine) => {
      if (controller.signal.aborted || !mine) return;
      const row = mine.rows.find(entry => entry.id === heldAs.current);
      // A save made since the scenario opened is the server's own word, and stays.
      if (row?.draft || now.current.saved !== opened.saved) return;
      setSaved(null);
      setLetGo(true);
      calls.current.onKept(holdsNow({ saved: undefined }));
    });
    return () => controller.abort();
    // Read once, when the scenario opens.
  }, []);

  /**
   * Whether the server holds a preparation of `id`, from when and which:
   * the link opens that id. A restart drops a preparation, and then the
   * link opens nothing and Run prepares again; a browser that lost its own
   * record learns here of a preparation the server still holds; and a
   * preparation of the id made since in another tab of this browser (its
   * revision is another) is not the one this page recorded, so what it was
   * made from is that tab's record's word, or not known here.
   */
  const reconcile = React.useRef<(id: string, signal: AbortSignal) => Promise<void>>(async () => undefined);
  reconcile.current = async (scenarioId, signal) => {
    const asked = preparations.current;
    const lookup = lookups.current.asked + 1;
    lookups.current.asked = lookup;
    const mine = await readMine(signal);
    if (!mine || !mine.visitor || signal.aborted) return;
    // The Id field has left that id since, or a list asked for later has been read.
    if (now.current.id !== scenarioId || lookup < lookups.current.read) return;
    lookups.current.read = lookup;
    // A preparation made here since the list was asked for is newer than the list.
    if (asked !== preparations.current) return;
    const row = mine.rows.find(entry => entry.id === scenarioId);
    if (row?.prepared) {
      const at = row.preparedAt ? Date.parse(row.preparedAt) : NaN;
      if (now.current.preparedId === scenarioId && now.current.preparedDigest !== null && row.revision !== now.current.preparedRevision) {
        const theirs = row.revision === undefined ? undefined
          : Object.values(readKept()).find(entry => entry.preparedId === scenarioId && entry.preparedRevision === row.revision && entry.preparedDigest !== undefined);
        setPreparedDigest(theirs?.preparedDigest ?? null);
        setPreparedGround(theirs?.preparedGround ?? '');
        setPreparedRevision(theirs ? row.revision : undefined);
        calls.current.onKept(holdsNow({
          preparedDigest: theirs?.preparedDigest,
          preparedGround: theirs?.preparedGround,
          preparedRevision: theirs ? row.revision : undefined,
          preparedId: scenarioId,
          ...(Number.isFinite(at) ? { preparedAt: at } : {}),
        }));
      }
      setPreparedId(scenarioId);
      if (Number.isFinite(at)) setPreparedAt(at);
      return;
    }
    // The server holds none under this id: a record of one under it is let go. A record
    // under another id (the Id field was changed since) is that id's, and stays.
    if (now.current.preparedId === scenarioId) forgetPreparation(false);
  };
  React.useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    // Read once the id has stood still a moment: an id that follows a title being typed changes on each key.
    const timer = window.setTimeout(() => { void reconcile.current(id, controller.signal); }, 600);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // Read once a scenario id: the handlers keep it in step after that.
  }, [id]);
  // Back on this tab the server is asked again: another tab may have prepared the id since.
  React.useEffect(() => {
    let controller: AbortController | null = null;
    const shown = () => {
      if (document.visibilityState !== 'visible' || !now.current.id) return;
      controller?.abort();
      controller = new AbortController();
      void reconcile.current(now.current.id, controller.signal);
    };
    document.addEventListener('visibilitychange', shown);
    return () => {
      document.removeEventListener('visibilitychange', shown);
      controller?.abort();
    };
  }, []);

  React.useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  // Who pays, and the day's count: the server's own figures, never typed into a sentence.
  const readFacts = React.useCallback(() => {
    void fetch('/admin-config', { cache: 'no-store' }).then(res => res.json()).then((body: { hostedDemo?: unknown; adminWrite?: unknown; compile?: { maxSearches?: unknown } }) => {
      setHosted(body.hostedDemo === true);
      setAdminWrite(body.adminWrite === true);
      const most = body.compile?.maxSearches;
      setMostSearches(typeof most === 'number' && Number.isInteger(most) && most >= 0 ? most : null);
    }).catch(() => setHosted(null));
    void fetch('/rate-limit', { cache: 'no-store' }).then(res => res.json()).then((body: unknown) => {
      setFree(parseRateLimit(body).answer?.compile ?? null);
    }).catch(() => setFree(null));
  }, []);
  React.useEffect(readFacts, [readFacts]);

  // The digest of the version in hand, to tell whether Run has prepared it.
  React.useEffect(() => {
    let current = true;
    if (scenario === undefined) {
      setDigest(null);
      return undefined;
    }
    void scenarioSourceDigest(scenario).then((value) => {
      if (current) setDigest(value);
    }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [scenario]);

  // The digest of the version the server last saved: a link whose preparation is older than it says so.
  React.useEffect(() => {
    let current = true;
    setSavedDigest(null);
    if (!saved) return undefined;
    let parsed: unknown;
    try {
      parsed = JSON.parse(saved.text);
    } catch {
      return undefined;
    }
    void scenarioSourceDigest(parsed).then((value) => {
      if (current) setSavedDigest(value);
    }).catch(() => undefined);
    return () => {
      current = false;
    };
  }, [saved]);

  const ownKey = ownKeyPays();
  const payer: PreparePayer = ownKey ? 'own' : hosted === true ? 'host' : 'server';
  // On the visitor's own key past the day's count the host's search does not run, so until the
  // count comes back a preparation made without the search is one these fields ask for too. One
  // made with the search always is, the one that spent the day's last search included.
  // The count's reset is read against the clock at each call: Run is pressed between two renders.
  const matches = (made: string, held: Grounding): boolean => groundMatches(made, held, ownKey && mostSearches !== null && dayUsed(free));
  const matchesNow = React.useRef(matches);
  matchesNow.current = matches;

  const sayOutcome = (outcome: Exclude<SaveOutcome, { kind: 'saved' }>, retry: () => void): CreatorNote => {
    const { id: scenarioId, text: current } = now.current;
    switch (outcome.kind) {
      case 'id_taken': {
        // The id offered is free in this browser too, so the copy kept under it writes over no other.
        const use = copyIdOf(scenarioId, new Set([scenarioId, ...Object.keys(readKept())]));
        return {
          of: 'save',
          text: `${scenarioId} is the id of a scenario this server already holds.`,
          // The id is set in the text as it stands at the press, and the save follows the render that holds it.
          action: { label: `Use ${use}`, run: () => { calls.current.setId(use); window.setTimeout(retry, 0); } },
        };
      }
      case 'no_visitor':
        return { of: 'save', text: 'This browser keeps no cookie, so a save would not be yours alone. Download keeps your work.' };
      case 'too_large':
        return { of: 'save', text: `Not saved: the file is ${sizeWords(new TextEncoder().encode(current).length)} and a saved scenario holds ${sizeWords(outcome.limitBytes ?? SCENARIO_MAX_BYTES)} at most.` };
      case 'limit':
        return { of: 'save', text: `You have ${outcome.limit ?? 10} saved scenarios, the most this server keeps for one visitor. Save over one of yours, or download this one.` };
      case 'store_full':
        return { of: 'save', text: "This server's store of saved scenarios is full. It lets go of a scenario after 24 hours without use; your changes are kept in this browser." };
      case 'problems':
        return { of: 'save', text: `Not saved: ${outcome.message}` };
      case 'no_answer':
        return { of: 'save', text: 'Not saved: the server did not answer. Your changes are kept in this browser.', action: { label: 'Try again', run: retry } };
      default:
        return { of: 'save', text: `Not saved: ${outcome.message ?? `the server refused it (HTTP ${outcome.status}).`}`, action: { label: 'Try again', run: retry } };
    }
  };

  // The save as the latest render holds it, for a key pressed after the render that offered it.
  const saveLatest = React.useRef<(over?: boolean) => Promise<boolean>>(async () => false);
  /**
   * Saves `at`, the scenario as one render held it: Run saves the version
   * of its press, which it also prepares, whatever is typed meanwhile.
   */
  const saveVersion = React.useCallback(async (at: typeof now.current, over = false): Promise<boolean> => {
    if (at.problems > 0 || at.scenario === undefined || savingNow.current) return false;
    const held = now.current.saved;
    if (held && held.text === at.text) return true;
    savingNow.current = true;
    setSaving(true);
    setNote(prev => (prev?.of === 'save' ? null : prev));
    try {
      // An id another of the visitor's scenarios has is saved over only when the visitor says so:
      // a scenario this browser keeps under it, or a draft or a preparation the server holds under it
      // that is not this scenario's own.
      if (!over && heldAs.current !== at.id) {
        const mine = calls.current.sharedId(at.id) ? null : await readMine();
        if (!alive.current) return false;
        if (calls.current.sharedId(at.id) || mine?.rows.some(row => row.id === at.id)) {
          setNote({
            of: 'save',
            text: 'You have a scenario with this id.',
            action: { label: 'Save over it', run: () => { void saveLatest.current(true); } },
            second: { label: 'Change the id', run: () => { setNote(null); calls.current.changeId(); } },
          });
          return false;
        }
      }
      const outcome = await saveScenario(at.scenario);
      if (!alive.current) return false;
      if (outcome.kind === 'saved') {
        const kept = { text: at.text, at: Date.now() };
        heldAs.current = at.id;
        setSaved(kept);
        setLetGo(false);
        calls.current.onKept(holdsNow({ saved: kept }));
        sendEvent('studio_save', { result: 'saved' });
        return true;
      }
      if (outcome.kind === 'no_visitor') setCookies(false);
      setNote(sayOutcome(outcome, () => { void saveLatest.current(); }));
      sendEvent('studio_save', {
        result: outcome.kind === 'too_large' ? 'refused_size'
          : outcome.kind === 'limit' || outcome.kind === 'store_full' ? 'refused_limit'
            : outcome.kind === 'no_answer' && typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed',
      });
      return false;
    } finally {
      savingNow.current = false;
      if (alive.current) setSaving(false);
    }
    // The handlers read `now` and `calls`, so the callback never changes.
  }, []);
  const save = React.useCallback((over = false): Promise<boolean> => saveVersion(now.current, over), [saveVersion]);
  saveLatest.current = save;

  const stop = React.useCallback(() => {
    stopper.current?.abort();
  }, []);

  const run = React.useCallback(async (): Promise<void> => {
    const at = now.current;
    // One press at a time: the claim is made before the first wait, so a second press finds it.
    if (at.problems > 0 || at.scenario === undefined || running.current) return;
    running.current = true;
    const key: PreparePayer = ownKeyPays() ? 'own' : hosted === true ? 'host' : 'server';
    const groundedIn = groundingNow.current;
    const scenarioId = at.id;
    /** True once the file or Ground it changed since the press: Run saves, prepares and opens the version of the press alone. */
    const moved = (): boolean => now.current.text !== at.text || groundKey(groundingNow.current) !== groundKey(groundedIn);
    const failed = (words: string): void => {
      setNote({ of: 'run', text: words });
      sendEvent('studio_run', { result: 'failed', key });
    };
    /**
     * Makes the id the visitor's chosen scenario, while it names the version
     * `held` names, and opens the Run tab at its link, unless `changed` says
     * the version in hand is no longer the one Run checked. Gives what the
     * pick answered; `chosen` also where the version in hand had changed,
     * which the line then says.
     */
    const openRun = async (result: 'opened' | 'prepared', held: { revision?: string; digest?: string }, changed: () => boolean = moved): Promise<ChooseOutcome> => {
      const chosen = await chooseScenario(scenarioId, held);
      if (chosen !== 'chosen' || !alive.current) return chosen;
      if (changed()) {
        failed('The scenario changed while Run opened it, so the Run tab did not open. Press Run again.');
        return chosen;
      }
      sendEvent('studio_run', { result, key });
      noteStudioRun(scenarioId);
      window.location.assign(`/sim/scenario/${encodeURIComponent(scenarioId)}`);
      return chosen;
    };
    /** Opens the version this server publishes, the one whose digest Run checked. */
    const openVersion = async (versionDigest: string, changed?: () => boolean): Promise<void> => {
      const chosen = await openRun('opened', { digest: versionDigest }, changed);
      if (chosen === 'chosen' || !alive.current) return;
      failed(chosen === 'changed'
        ? 'This server publishes another version of it now, so the Run tab did not open. Press Run again.'
        : 'The Run tab did not open it. Press Run again.');
    };
    /** Opens a published version as it stands, at the press of the key Run offered for it. */
    const openPublished = async (versionDigest: string): Promise<void> => {
      if (running.current) return;
      setNote(null);
      if (now.current.text !== at.text) {
        setNote({ of: 'run', text: 'The scenario changed since Run checked it. Press Run again.' });
        return;
      }
      running.current = true;
      try {
        await openVersion(versionDigest, () => now.current.text !== at.text);
      } finally {
        running.current = false;
      }
    };
    try {
      setNote(null);
      // A digest that cannot be computed reads as none, and that version is prepared each time.
      const versionDigest = await scenarioSourceDigest(at.scenario).catch(() => '');
      if (!alive.current) return;
      // The digest this browser kept says the version was prepared, with what Ground it holds now (a
      // version prepared with another brief, link or search is prepared again). The server holds a
      // preparation in memory, and another tab of this browser may have prepared the id again since,
      // with another brief: the visitor's own list says which preparation of the id it holds now.
      // The record is read once, before the wait: a tab that comes back into view may change it meanwhile.
      const record = { digest: now.current.preparedDigest, ground: now.current.preparedGround, revision: now.current.preparedRevision };
      let known = versionDigest !== '' && record.digest === versionDigest && matchesNow.current(record.ground, groundedIn);
      if (known) {
        const mine = await readMine();
        if (!alive.current) return;
        const row = mine?.rows.find(entry => entry.id === scenarioId);
        if (!row?.prepared || row.revision !== record.revision) {
          known = false;
          // A list that loaded says the recorded preparation is gone, or is another now. A record changed
          // during the wait is newer than this list's word, and stays.
          if (mine && now.current.preparedDigest === record.digest && now.current.preparedRevision === record.revision) forgetPreparation(row?.prepared === true);
        }
      }
      // A version every visitor's catalog holds (a built-in's own file, a runnable one an administrator
      // saved to disk) runs as it stands: its id takes no visitor's save or preparation.
      const published = !known && await catalogHolds(scenarioId, versionDigest);
      if (!alive.current) return;
      if (moved()) {
        failed('The scenario changed while Run checked it, so nothing was saved or prepared. Press Run again.');
        return;
      }
      if (published) {
        if (groundKey(groundedIn) === '') {
          await openVersion(versionDigest);
          return;
        }
        // Ground it holds a brief or a link, which a published version does not read: Run says so, and opens it at a press.
        setNote({
          of: 'run',
          text: `This server publishes this version as ${scenarioId}, so it runs without Ground it. Change the id to prepare it with Ground it.`,
          action: { label: 'Run as published', run: () => { void openPublished(versionDigest); } },
          second: { label: 'Change the id', run: () => { setNote(null); calls.current.changeId(); } },
        });
        return;
      }
      // The version of the press is saved, and it is the one prepared.
      if (!(await saveVersion(at)) || !alive.current) return;
      if (known) {
        const chosen = await openRun('opened', { revision: record.revision });
        if (chosen === 'chosen' || !alive.current) return;
        // The server opens it no longer (a restart dropped it), or another tab has prepared the id
        // since: the version is prepared again.
        forgetPreparation(chosen === 'changed');
      }
      if (moved()) {
        failed('The scenario changed while Run saved it, so it was not prepared. Press Run again.');
        return;
      }
      const controller = new AbortController();
      stopper.current = controller;
      const parts: Record<string, PartState> = Object.fromEntries(PREPARED_PARTS.map(part => [part.hook, 'waiting' as PartState]));
      setPreparing({ parts: { ...parts }, done: 0 });
      const request = {
        ...buildScenarioCompileRequest({ scenario: at.scenario as Record<string, unknown>, ...groundedIn }),
        ...sessionProviderKeys(readTabKeyOverrides()),
      };
      const outcome = await prepareScenario(request, (hook, state) => {
        if (!Object.hasOwn(parts, hook) || !alive.current) return;
        parts[hook] = state;
        setPreparing({ parts: { ...parts }, done: Object.values(parts).filter(value => value === 'done' || value === 'kept from last time').length });
      }, controller.signal);
      stopper.current = null;
      // The creator was left while it prepared: nothing is said and no tab opens.
      if (!alive.current) return;
      setPreparing(null);
      readFacts();
      if (outcome.kind !== 'prepared') {
        const failedPart = outcome.kind === 'failed' && outcome.part ? PREPARED_PARTS.find(part => part.hook === outcome.part)?.name : undefined;
        const say = (words: string, action?: CreatorNote['action']) => setNote({ of: 'run', text: words, action });
        if (outcome.kind === 'stopped') say('Stopped. Run starts it again.');
        else if (outcome.kind === 'no_visitor') {
          setCookies(false);
          say('This browser keeps no cookie, so a save would not be yours alone. Download keeps your work.');
        } else if (outcome.kind === 'limit') {
          // The answer's own figures, or the last ones read.
          const day = outcome.limit !== undefined && outcome.resetAt !== undefined ? { limit: outcome.limit, resetAt: outcome.resetAt } : free;
          if (key === 'own' && groundedIn.seedUrl.trim()) {
            say(outcome.demo && outcome.message ? outcome.message : linkLimitWords(day?.limit, day ? resetWords(day.resetAt) : undefined));
            sendEvent('studio_run', { result: 'refused_limit', key });
            return;
          }
          const count = outcome.demo
            ? `The demo's free preparations for today are used.${day ? ` They reset at ${resetWords(day.resetAt)}.` : ''}`
            : day ? `Today's ${day.limit} free preparations from this address are used. They reset at ${resetWords(day.resetAt)}.` : "Today's free preparations from this address are used.";
          say(`${count} Add your own key in Settings to run now.`, { label: 'Open Settings', href: '/sim?tab=settings&focus=api-key' });
        } else if (outcome.kind === 'failed') say(`Preparing stopped${failedPart ? ` at ${failedPart}` : ''}. ${outcome.message} Press Run to try again.`);
        else if (outcome.kind === 'refused') say(`Preparing was refused (HTTP ${outcome.status}). Press Run again in a moment; your scenario is saved.`);
        else say('Preparing stopped: the server did not answer. Press Run to try again.');
        sendEvent('studio_run', { result: outcome.kind === 'limit' ? 'refused_limit' : 'failed', key });
        return;
      }
      const preparedNow = Date.now();
      preparations.current += 1;
      heldAs.current = scenarioId;
      setPreparedDigest(versionDigest);
      // What it was made with: where the server ran no search, the preparation holds none.
      const made = groundKey(outcome.searchSkipped ? { ...groundedIn, webSearch: false } : groundedIn);
      setPreparedGround(made);
      setPreparedAt(preparedNow);
      setPreparedId(scenarioId);
      setPreparedRevision(outcome.revision);
      calls.current.onKept(holdsNow({ preparedDigest: versionDigest, preparedAt: preparedNow, preparedId: scenarioId, preparedGround: made || undefined, preparedRevision: outcome.revision }));
      // A scenario changed while it was prepared stays on screen: the Run tab would open the
      // version of the press, and the change in hand would be left behind it.
      if (now.current.text !== at.text) {
        failed('The scenario changed while Run prepared it, so the Run tab did not open. Press Run to prepare this version.');
        return;
      }
      // So does one whose brief, link or search changed meanwhile.
      if (groundKey(groundingNow.current) !== groundKey(groundedIn)) {
        failed('Ground it changed while Run prepared the scenario, so the Run tab did not open. Press Run to prepare it with what Ground it holds now.');
        return;
      }
      const chosen = await openRun('prepared', { revision: outcome.revision });
      if (chosen === 'chosen' || !alive.current) return;
      failed(chosen === 'changed'
        ? 'Prepared, but another tab has prepared this id since, so the Run tab did not open. Press Run again.'
        : 'Prepared, but the Run tab did not open it. Press Run again.');
    } finally {
      running.current = false;
    }
    // The handlers read `now`, so the callback follows the server's facts alone.
  }, [saveVersion, hosted, free, readFacts]);

  const saveToDisk = React.useCallback(async () => {
    const at = now.current;
    if (at.problems > 0 || at.scenario === undefined) return;
    // The disk write takes the administrator's token, entered in Settings
    // (admin-token.ts). A stored token a header cannot carry is dropped here.
    const sent = readAdminToken();
    const unsendable = dropUnsendableAdminToken(sent);
    if (unsendable) {
      setNote({ of: 'save', text: unsendable });
      return;
    }
    try {
      const res = await fetch('/scenario/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(sent ? { [ADMIN_TOKEN_HEADER]: sent } : {}) },
        body: JSON.stringify({ scenario: at.scenario, saveToDisk: true }),
      });
      const data = await res.json().catch(() => ({})) as { savedToDisk?: boolean; switchable?: boolean; preparable?: boolean; id?: string; error?: string };
      if (data.savedToDisk) {
        // The catalog changed: Settings' list, and the page's own scenario when it is this one, read it again.
        emitScenarioUpdated(window);
        // A draft saved under an id that names a scenario the server holds besides (the catalog's
        // runnable package stays loaded): no preparation of the draft lands under that id. It is
        // prepared under one of its own.
        if (!data.switchable && data.preparable === false && data.id) {
          const savedAs = data.id;
          const use = copyIdOf(savedAs, new Set([savedAs, ...Object.keys(readKept())]));
          setNote({
            of: 'save',
            text: `Saved "${savedAs}" draft JSON to disk at scenarios/${savedAs}.json. This server already holds a scenario with this id, so Run prepares the draft under another.`,
            action: { label: `Use ${use}`, run: () => { setNote(null); calls.current.setId(use); } },
          });
          return;
        }
        setNote({
          of: 'save',
          ok: true,
          text: data.switchable
            ? `Saved "${data.id}" to disk at scenarios/${data.id}.json and loaded it into the live scenario catalog.`
            : `Saved "${data.id}" draft JSON to disk at scenarios/${data.id}.json. Run prepares it to make it runnable.`,
        });
      } else if (res.status === 401) {
        // A refused token is dropped, as the other admin calls drop it; one entered since is not the refused one.
        clearAdminToken(sent);
        setNote({ of: 'save', text: `Disk write refused: the admin token is missing or wrong. ${ADMIN_TOKEN_WHERE}` });
      } else {
        setNote({ of: 'save', text: data.error || `Disk write refused (HTTP ${res.status})` });
      }
    } catch (err) {
      setNote({ of: 'save', text: `Disk write failed: ${String(err)}` });
    }
  }, []);

  const linkAt = preparedId !== null && preparedId === id ? preparedAt ?? 0 : null;

  return {
    online,
    cookies,
    mostSearches,
    adminWrite,
    saveToDisk,
    saved,
    letGo,
    saving,
    preparing,
    prepared: digest !== null && digest === preparedDigest && matches(preparedGround, grounding),
    // The link opens the id a preparation was made under: one known for another id is no link of this one.
    preparedAt: linkAt,
    // It is behind when the saved file is another version, or Ground it holds what the preparation was not made with.
    linkStale: linkAt !== null && preparedDigest !== null
      && ((savedDigest !== null && savedDigest !== preparedDigest) || !matches(preparedGround, grounding)),
    payer,
    // Past its reset the day's count is whole again, whether or not the server was asked since.
    free: free !== null && free.remaining === 0 && !dayUsed(free) ? { ...free, remaining: free.limit } : free,
    note,
    save,
    serverId: () => heldAs.current,
    run,
    stop,
    dismissNote: () => setNote(null),
  };
}
