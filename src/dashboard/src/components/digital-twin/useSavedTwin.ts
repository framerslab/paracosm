/**
 * A saved digital twin read whole, to stand beside the one on screen: its
 * events and its record from one read of its saved replay
 * (GET /sessions/:id/replay). The two runs of a pair are never one state: the
 * run on screen is the page's own, and this one is only read.
 *
 * The page holds the last few it read, and the one it showed when a run with
 * no change was started from it, so that one stands beside the new run from
 * the first moment, and while the connection is gone.
 *
 * @module paracosm/dashboard/digital-twin/useSavedTwin
 */
import type { RunArtifact } from '../../../../engine/schema/index.js';
import { computeGameState, type GameState } from '../../hooks/useGameState.js';
import { eventsFromFrames, resultsFromFrames } from '../library/hooks/useSavedRun.js';
import { keepLast } from '../library/offline.js';
import { twinArtifactOf } from './keptTwin.js';
import { useAnswer } from './useAnswer.js';

/** A digital twin's run as the view reads one: its events, and its record. */
export interface SavedTwin {
  state: GameState;
  artifact: RunArtifact;
}

const held = new Map<string, SavedTwin>();

/** Holds a saved twin the page has whole already, by its session's id. */
export function holdSavedTwin(id: string, twin: SavedTwin): void {
  keepLast(held, id, twin);
}

/** The twin a saved replay's frames hold; null for a session that is no twin's. Throws for a replay cut before its end, which is asked again. */
export function savedTwinOf(text: string): SavedTwin | null {
  if (!/^event: replay_done\r?$/m.test(text)) throw new Error('The replay ended before its last frame.');
  const artifact = twinArtifactOf(resultsFromFrames(text));
  return artifact && { state: computeGameState(eventsFromFrames(text), true), artifact };
}

async function askSavedTwin(id: string, signal: AbortSignal): Promise<SavedTwin | null> {
  const res = await fetch(`/sessions/${encodeURIComponent(id)}/replay`, { signal });
  if (res.status === 404 || res.status === 410) {
    held.delete(id);
    return null;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const twin = savedTwinOf(await res.text());
  if (twin) holdSavedTwin(id, twin);
  return twin;
}

/** The saved twin of this id, null while it is on its way for the first time; `gone` once the server says it holds none. A null id asks nothing. */
export function useSavedTwin(id: string | null): { twin: SavedTwin | null; gone: boolean } {
  const { answer } = useAnswer(id, askSavedTwin);
  if (id === null || answer.status === 'gone') return { twin: null, gone: id !== null };
  return { twin: answer.status === 'ready' ? answer.value : held.get(id) ?? null, gone: false };
}
