/**
 * Fires per-forge_attempt toasts with three layers of gating so toasts
 * never flash all at once on launch / load / replay.
 *
 * Three layers:
 *
 * 1. **sessionStorage** (`paracosm:seenForgeToasts`): per-tab key-set so a
 *    page reload does not replay every historical forge as a fresh
 *    toast. Keys are `leader|name|timestamp|approved` — stable per
 *    forge event across reconnects and buffer replays.
 *
 * 2. **Replay watermark**: the stream records the event count when it
 *    applies replay_done. Later frames stay live even if React batches
 *    them into the same render as the replay marker.
 *
 * 3. **In-memory toasted key set** (`toastedForgeKeysRef`): prevents the
 *    same forge from toasting twice within one tab session, even if
 *    sessionStorage clears or a re-render re-enters the effect.
 *
 * Extracted from App.tsx to keep the shell small and the gating logic
 * testable in isolation.
 */
import { useCallback, useEffect, useRef } from 'react';
import { useToast } from '../components/shared/Toast';
import type { SimEvent } from './useSSE';

const FORGE_SEEN_STORAGE_KEY = 'paracosm:seenForgeToasts';

function forgeKey(ev: SimEvent): string {
  const d = ev.data as Record<string, unknown>;
  return `${ev.leader || ''}|${d?.name || ''}|${d?.timestamp || ''}|${d?.approved}`;
}

export interface UseForgeToastsOptions {
  /** Event stream to scan for `forge_attempt` entries. */
  events: SimEvent[];
  /** True when the server has finished the SSE buffer replay on this
   *  connection. Toasts only fire for events received after this flips. */
  replayDone: boolean;
  /** Index of the first event after the replay marker. */
  liveEventStart: number;
}

/**
 * localStorage flag for power-users who want the per-forge toast
 * stream. Off by default — every forge_attempt already renders an
 * inline PASS/FAIL pill on its EventCard in the live SIM panel, and
 * a parallel toast for every approval + every rejection produced an
 * overwhelming pop-up cascade that read as "the system is broken"
 * to first-time viewers.
 *
 * Set with: `localStorage.setItem('paracosm:forgeToasts', '1')`.
 */
const FORGE_TOASTS_ENABLED_KEY = 'paracosm:forgeToasts';

function forgeToastsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(FORGE_TOASTS_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function useForgeToasts({ events, replayDone, liveEventStart }: UseForgeToastsOptions): void {
  // Power-user opt-in. The default-off behavior keeps the SIM panel
  // legible for first-time viewers; the inline PASS/FAIL pill on each
  // forge EventCard still surfaces every outcome where forge activity
  // is actually relevant.
  const enabled = forgeToastsEnabled();
  const readSeen = useCallback((): Set<string> => {
    try {
      const raw = sessionStorage.getItem(FORGE_SEEN_STORAGE_KEY);
      if (!raw) return new Set();
      return new Set(JSON.parse(raw) as string[]);
    } catch {
      return new Set();
    }
  }, []);
  const writeSeen = useCallback((s: Set<string>) => {
    try {
      sessionStorage.setItem(FORGE_SEEN_STORAGE_KEY, JSON.stringify([...s].slice(-500)));
    } catch {
      /* silent */
    }
  }, []);

  const { toast } = useToast();

  /** Every forge key already surfaced as a toast in this tab session. */
  const toastedForgeKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!enabled) return;
    const seen = readSeen();
    const alreadyToasted = toastedForgeKeysRef.current;
    const liveStart = replayDone ? liveEventStart : Infinity;

    // Stagger live toasts so a burst of forges in one commit doesn't
    // flash simultaneously. 450ms between pops reads as a sequence
    // without feeling sluggish.
    let stagger = 0;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (ev.type !== 'forge_attempt') continue;
      const key = forgeKey(ev);
      if (seen.has(key) || alreadyToasted.has(key)) continue;
      seen.add(key);
      const isHistorical = i < liveStart;
      if (isHistorical) continue;
      alreadyToasted.add(key);
      const d = ev.data as Record<string, unknown>;
      const name = String(d?.name || 'unnamed tool');
      const dept = String(d?.department || ev.leader || '').toUpperCase();
      const approved = d?.approved === true;
      const confidence = typeof d?.confidence === 'number' ? d.confidence : null;
      const reason = String(d?.errorReason || '').slice(0, 220);
      const delay = stagger;
      stagger += 450;
      setTimeout(() => {
        if (approved) {
          const confStr = confidence != null ? ` · conf ${confidence.toFixed(2)}` : '';
          toast(
            'success',
            `${dept ? `${dept} · ` : ''}forged ${name}`,
            `Judge approved${confStr}`,
          );
        } else {
          toast(
            'error',
            `${dept ? `${dept} · ` : ''}rejected ${name}`,
            reason || 'Judge rejected (no reason provided)',
          );
        }
      }, delay);
    }
    writeSeen(seen);
  }, [enabled, events, toast, replayDone, liveEventStart, readSeen, writeSeen]);
}
