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
import { readTabKeyOverrides } from '../../../hooks/useLastLaunchConfig.js';
import { parseRateLimit } from '../../quickstart/first-screen/useServerFacts.js';
import { buildScenarioCompileRequest } from '../../settings/scenarioCompileRequest.js';
import { hasSessionProviderKey, sessionProviderKeys } from '../../settings/sessionProviderKeys.js';
import { freeId } from './creatorStore.js';
import { ADMIN_TOKEN_HEADER, ADMIN_TOKEN_WHERE, clearAdminToken, dropUnsendableAdminToken, readAdminToken } from '../../../admin-token.js';
import { sizeWords, SCENARIO_MAX_BYTES } from './scenarioCheck.js';
import {
  PREPARED_PARTS,
  chooseScenario,
  prepareScenario,
  readMine,
  saveScenario,
  type PartState,
  type SaveOutcome,
} from './scenarioServer.js';

/** Who pays for a preparation: the host's key on the hosted demo, the visitor's own key, or the server's. */
export type PreparePayer = 'host' | 'own' | 'server';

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
  saving: boolean;
  preparing: PreparingState | null;
  /** True when the version in hand is the version Run last prepared. */
  prepared: boolean;
  /** When Run last prepared this scenario, for its link: null when it was never prepared, or the server holds no preparation of it. */
  preparedAt: number | null;
  payer: PreparePayer;
  /** The day's free preparations on the host's key, when the server says them. */
  free: { remaining: number; limit: number; resetAt: number } | null;
  note: CreatorNote | null;
  save: () => Promise<boolean>;
  run: () => Promise<void>;
  /** True where the server takes an administrator's disk save (`adminWrite` in GET /admin-config). */
  adminWrite: boolean;
  /** Saves the scenario to the server's scenarios folder with the administrator's token. */
  saveToDisk: () => Promise<void>;
  stop: () => void;
  dismissNote: () => void;
}

/** What grounds a preparation in facts: a brief, a link the server reads, and a web search with its most searches. */
export interface Grounding {
  seedText: string;
  seedUrl: string;
  webSearch: boolean;
  maxSearches: string;
}

/** No grounding: the scenario's own words alone. */
export const NO_GROUNDING: Grounding = { seedText: '', seedUrl: '', webSearch: false, maxSearches: '5' };

export interface SaveAndRunInput {
  text: string;
  /** The scenario as the text reads, or undefined while it does not parse. */
  scenario: unknown;
  id: string;
  title: string;
  problems: number;
  /** What this browser kept of the scenario when it opened. */
  initial: { saved?: { text: string; at: number }; preparedDigest?: string; preparedAt?: number } | null;
  /** Sets the file's id (for an id the server holds already). */
  setId: (id: string) => void;
  /** What grounds Run's preparation: a brief, a link and a web search, as Settings' editor sent them. */
  grounding?: Grounding;
  /** Says what the server now holds, so the browser's copy keeps it. */
  onKept: (kept: { saved?: { text: string; at: number }; preparedDigest?: string; preparedAt?: number }) => void;
}

function resetWords(at: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(at);
}

/** Save and Run for the scenario in hand. */
export function useSaveAndRun({ text, scenario, id, title, problems, initial, setId, onKept, grounding = NO_GROUNDING }: SaveAndRunInput): SaveAndRun {
  const [online, setOnline] = React.useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const [cookies, setCookies] = React.useState(() => typeof navigator === 'undefined' || navigator.cookieEnabled !== false);
  const [saved, setSaved] = React.useState<{ text: string; at: number } | null>(initial?.saved ?? null);
  const [saving, setSaving] = React.useState(false);
  const [preparing, setPreparing] = React.useState<PreparingState | null>(null);
  const [preparedDigest, setPreparedDigest] = React.useState<string | null>(initial?.preparedDigest ?? null);
  const [preparedAt, setPreparedAt] = React.useState<number | null>(initial?.preparedDigest ? initial.preparedAt ?? null : null);
  const [digest, setDigest] = React.useState<string | null>(null);
  const [note, setNote] = React.useState<CreatorNote | null>(null);
  const [hosted, setHosted] = React.useState<boolean | null>(null);
  const [adminWrite, setAdminWrite] = React.useState(false);
  const groundingNow = React.useRef(grounding);
  groundingNow.current = grounding;
  const [free, setFree] = React.useState<SaveAndRun['free']>(null);
  const stopper = React.useRef<AbortController | null>(null);
  // What the handlers read at the moment they run.
  const now = React.useRef({ text, scenario, id, title, problems, saved, preparedDigest, preparedAt });
  now.current = { text, scenario, id, title, problems, saved, preparedDigest, preparedAt };

  // Whether the server still holds a preparation of this id, and from when: a
  // restart drops them, and then the link opens nothing and Run prepares again.
  React.useEffect(() => {
    if (!id) return undefined;
    const controller = new AbortController();
    // Read once the id has stood still a moment: an id that follows a title being typed changes on each key.
    const timer = window.setTimeout(() => void readMine(controller.signal).then((mine) => {
      if (!mine || !mine.visitor || controller.signal.aborted) return;
      const row = mine.rows.find(entry => entry.id === id);
      if (row?.prepared) {
        const at = row.preparedAt ? Date.parse(row.preparedAt) : NaN;
        if (Number.isFinite(at)) setPreparedAt(at);
        return;
      }
      if (now.current.preparedDigest !== null) {
        setPreparedDigest(null);
        setPreparedAt(null);
        onKept({ saved: now.current.saved ?? undefined });
      }
    }), 600);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
    // Read once a scenario id: the handlers keep it in step after that.
  }, [id]);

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
    void fetch('/admin-config', { cache: 'no-store' }).then(res => res.json()).then((body: { hostedDemo?: unknown; adminWrite?: unknown }) => {
      setHosted(body.hostedDemo === true);
      setAdminWrite(body.adminWrite === true);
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

  const ownKey = hasSessionProviderKey(readTabKeyOverrides());
  const payer: PreparePayer = ownKey ? 'own' : hosted === true ? 'host' : 'server';

  const sayOutcome = (outcome: Exclude<SaveOutcome, { kind: 'saved' }>, retry: () => void): CreatorNote => {
    const { id: scenarioId, text: current } = now.current;
    switch (outcome.kind) {
      case 'id_taken': {
        const use = freeId(`${scenarioId}-copy`, new Set([scenarioId]));
        return {
          of: 'save',
          text: `${scenarioId} is the id of a scenario this server already holds.`,
          action: { label: `Use ${use}`, run: () => { setId(use); window.setTimeout(retry, 0); } },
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

  const save = React.useCallback(async (): Promise<boolean> => {
    const at = now.current;
    if (at.problems > 0 || at.scenario === undefined || saving) return false;
    if (at.saved && at.saved.text === at.text) return true;
    setSaving(true);
    setNote(prev => (prev?.of === 'save' ? null : prev));
    const outcome = await saveScenario(at.scenario);
    setSaving(false);
    if (outcome.kind === 'saved') {
      const kept = { text: at.text, at: Date.now() };
      setSaved(kept);
      onKept({ saved: kept, preparedDigest: now.current.preparedDigest ?? undefined, preparedAt: now.current.preparedAt ?? undefined });
      sendEvent('studio_save', { result: 'saved' });
      return true;
    }
    if (outcome.kind === 'no_visitor') setCookies(false);
    setNote(sayOutcome(outcome, () => { void save(); }));
    sendEvent('studio_save', {
      result: outcome.kind === 'too_large' ? 'refused_size'
        : outcome.kind === 'limit' || outcome.kind === 'store_full' ? 'refused_limit'
          : outcome.kind === 'no_answer' && typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'failed',
    });
    return false;
    // The handlers read `now`, so the callback changes with `saving` alone.
  }, [saving]);

  const stop = React.useCallback(() => {
    stopper.current?.abort();
  }, []);

  const run = React.useCallback(async (): Promise<void> => {
    const at = now.current;
    if (at.problems > 0 || at.scenario === undefined || stopper.current) return;
    const key: PreparePayer = hasSessionProviderKey(readTabKeyOverrides()) ? 'own' : hosted === true ? 'host' : 'server';
    setNote(null);
    if (!(await save())) return;
    const scenarioId = at.id;
    const versionDigest = await scenarioSourceDigest(at.scenario);
    let result: 'opened' | 'prepared' = 'opened';
    if (now.current.preparedDigest !== versionDigest) {
      const controller = new AbortController();
      stopper.current = controller;
      const parts: Record<string, PartState> = Object.fromEntries(PREPARED_PARTS.map(part => [part.hook, 'waiting' as PartState]));
      setPreparing({ parts: { ...parts }, done: 0 });
      const request = {
        ...buildScenarioCompileRequest({ scenario: at.scenario as Record<string, unknown>, ...groundingNow.current }),
        ...sessionProviderKeys(readTabKeyOverrides()),
      };
      const outcome = await prepareScenario(request, (hook, state) => {
        if (!Object.hasOwn(parts, hook)) return;
        parts[hook] = state;
        setPreparing({ parts: { ...parts }, done: Object.values(parts).filter(value => value === 'done' || value === 'kept from last time').length });
      }, controller.signal);
      stopper.current = null;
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
          const count = free ? `Today's ${free.limit} free preparations from this address are used. They reset at ${resetWords(free.resetAt)}.` : "Today's free preparations from this address are used.";
          say(`${count} Add your own key in Settings to run now.`, { label: 'Open Settings', href: '/sim?tab=settings' });
        } else if (outcome.kind === 'failed') say(`Preparing stopped${failedPart ? ` at ${failedPart}` : ''}. ${outcome.message} Press Run to try again.`);
        else if (outcome.kind === 'refused') say(`Preparing was refused (HTTP ${outcome.status}). Press Run again in a moment; your scenario is saved.`);
        else say('Preparing stopped: the server did not answer. Press Run to try again.');
        sendEvent('studio_run', { result: outcome.kind === 'limit' ? 'refused_limit' : 'failed', key });
        return;
      }
      const preparedNow = Date.now();
      setPreparedDigest(versionDigest);
      setPreparedAt(preparedNow);
      onKept({ saved: now.current.saved ?? undefined, preparedDigest: versionDigest, preparedAt: preparedNow });
      result = 'prepared';
    }
    if (!(await chooseScenario(scenarioId))) {
      setNote({ of: 'run', text: 'Prepared, but the Run tab did not open it. Press Run again.' });
      sendEvent('studio_run', { result: 'failed', key });
      return;
    }
    sendEvent('studio_run', { result, key });
    noteStudioRun(scenarioId);
    window.location.assign(`/sim/scenario/${encodeURIComponent(scenarioId)}`);
    // The handlers read `now`, so the callback follows the server's facts alone.
  }, [save, hosted, free, readFacts]);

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
      const data = await res.json().catch(() => ({})) as { savedToDisk?: boolean; switchable?: boolean; id?: string; error?: string };
      if (data.savedToDisk) {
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

  return {
    online,
    cookies,
    adminWrite,
    saveToDisk,
    saved,
    saving,
    preparing,
    prepared: digest !== null && digest === preparedDigest,
    preparedAt: preparedDigest !== null ? preparedAt ?? 0 : null,
    payer,
    free,
    note,
    save,
    run,
    stop,
    dismissNote: () => setNote(null),
  };
}
