import { useEffect, useLayoutEffect, useRef, type ComponentProps, type CSSProperties } from 'react';
import { RUN_LET_GO } from '../../hooks/useSSE';
import { RunProgress } from './RunProgress';
import { PlaceholderFrame, PlaceholderLine, useLoadingPhase } from '../shared/Loading';
import styles from './RunStatusBar.module.scss';

interface RunStatusBarAbortReason {
  reason: string;
  completedTurns?: number;
}

interface RunStatusBarProviderError {
  message: string;
}

interface RunStatusBarProps {
  progress: ComponentProps<typeof RunProgress>;
  /** `localModel`: the run is on a model on this machine, so its cost is $0.00 for that reason. */
  cost?: { totalTokens: number; totalCostUSD: number; llmCalls: number; localModel?: boolean };
  /**
   * Optional per-source split of the cost total. When provided, the
   * RunStatusBar's cost span gains a hover tooltip that breaks down the
   * number into sim vs chat components so users can debug where
   * spend is coming from. Keys are USD; any key <= 0 is omitted
   * from the tooltip line.
   */
  costBreakdown?: {
    simUSD?: number;
    simCalls?: number;
    chatUSD?: number;
    chatCalls?: number;
  };
  simStatus?: {
    isRunning: boolean;
    isComplete: boolean;
    isAborted: boolean;
    connectionStatus: 'connecting' | 'connected' | 'error' | 'replay_not_found';
    abortReason?: RunStatusBarAbortReason | null;
    providerError?: RunStatusBarProviderError | null;
  };
}

function abortReasonLabel(raw: string): string {
  switch (raw) {
    case 'client_disconnected': return 'browser tab closed before the sim finished';
    case 'quota_exhausted': return 'provider credits exhausted';
    case 'user_aborted': return 'cancelled by the user';
    case 'provider_error': return 'provider returned an unrecoverable error';
    case 'another_run_started': return 'you started another run';
    case 'server_restarted': return 'the server restarted before the run finished';
    case RUN_LET_GO: return 'the server let the run go';
    case 'unknown': return 'reason not recorded by the server';
    default: return raw;
  }
}

function StatusChip({ s }: { s: NonNullable<RunStatusBarProps['simStatus']> }) {
  const color = s.isAborted
    ? 'var(--amber)'
    : s.isComplete
    ? 'var(--green)'
    : s.isRunning
    ? 'var(--color-success, var(--green))'
    : s.connectionStatus === 'connected'
    ? 'var(--text-3)'
    : 'var(--text-3)';
  const text = s.isAborted
    ? 'Interrupted'
    : s.isComplete
    ? 'Complete'
    : s.isRunning
    ? 'Running'
    : s.connectionStatus === 'connected'
    ? 'Idle'
    : s.connectionStatus === 'error'
    ? 'Reconnecting'
    : 'Connecting';
  const glyph = s.isRunning && !s.isComplete && !s.isAborted ? '●' : '○';
  const title = s.isAborted
    ? (() => {
        if (s.providerError) {
          return `Run interrupted: ${s.providerError.message}. Click Clear to reset.`;
        }
        const r = s.abortReason;
        if (!r) return 'Run was interrupted before finishing all turns. Click Clear to reset.';
        const where = typeof r.completedTurns === 'number'
          ? ` after ${r.completedTurns} turn${r.completedTurns === 1 ? '' : 's'}`
          : '';
        return `Run interrupted: ${abortReasonLabel(r.reason)}${where}. Click Clear to reset.`;
      })()
    : s.isComplete
    ? 'Run finished all turns. Verdict is broadcast in Reports.'
    : s.isRunning
    ? 'Simulation in progress.'
    : s.connectionStatus === 'connected'
    ? 'Connected to the simulation server. No run in progress.'
    : s.connectionStatus === 'error'
    ? 'Reconnecting to the simulation server.'
    : 'Connecting to the simulation server.';
  return (
    <span
      className={styles.statusChip}
      style={{ '--status-color': color } as CSSProperties}
      role="status"
      aria-live="polite"
      aria-label={`Simulation status: ${text}. ${title}`}
      title={title}
    >
      {glyph} {text}
    </span>
  );
}

/**
 * What a narrow line lets go, in order: the cost, then the seed, the in-sim
 * time and the turn's figure. The status, the progress track and the
 * fallback pill always stay.
 */
const DROP_ORDER = ['cost', 'seed', 'time', 'turn'] as const;

/** A part that shows and is cut short by its own box. */
function cutShort(part: HTMLElement | null): boolean {
  return part !== null && part.getClientRects().length > 0 && part.scrollWidth > part.clientWidth + 1;
}

/**
 * Shows every part of the run status line, then lets parts go in DROP_ORDER
 * until the rest stands whole: the status not cut short, the cost not cut
 * short, and the row of figures inside the line's inner edge.
 */
function fitRunStatus(bar: HTMLElement): void {
  const parts = DROP_ORDER.map(name => bar.querySelector<HTMLElement>(`[data-drop="${name}"]`));
  for (const part of parts) part?.removeAttribute('data-dropped');
  const fits = (): boolean => {
    if (cutShort(bar.querySelector<HTMLElement>('[role="status"]'))) return false;
    if (cutShort(bar.querySelector<HTMLElement>('[data-drop="cost"]:not([data-dropped])'))) return false;
    const figures = bar.querySelector<HTMLElement>('[data-run-figures]');
    if (!figures || figures.getClientRects().length === 0) return true;
    const end = bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight || '0');
    return figures.getBoundingClientRect().right <= end + 1;
  };
  for (const part of parts) {
    if (fits()) return;
    part?.setAttribute('data-dropped', '');
  }
}

function formatUsdShort(u: number): string {
  if (u < 0.01) return `$${u.toFixed(4)}`;
  return `$${u.toFixed(2)}`;
}

function buildCostTooltip(
  cost: NonNullable<RunStatusBarProps['cost']>,
  breakdown: RunStatusBarProps['costBreakdown'],
): string {
  const lines: string[] = [
    `Total: ${cost.localModel ? '$0.00, a local model' : formatUsdShort(cost.totalCostUSD)} · ${cost.totalTokens.toLocaleString()} tokens · ${cost.llmCalls} calls`,
  ];
  if (breakdown) {
    const sim = breakdown.simUSD ?? 0;
    const chat = breakdown.chatUSD ?? 0;
    if (sim > 0) lines.push(`• Simulation: ${formatUsdShort(sim)}${breakdown.simCalls != null ? ` (${breakdown.simCalls} calls)` : ''}`);
    if (chat > 0) lines.push(`• Chat: ${formatUsdShort(chat)}${breakdown.chatCalls != null ? ` (${breakdown.chatCalls} calls)` : ''}`);
  }
  return lines.join('\n');
}

/** Shows the status, progress and cost of the open run. */
export function RunStatusBar({ cost, costBreakdown, progress, simStatus }: RunStatusBarProps) {
  const cls = ['shrink-0', styles.bar, progress.hideTrack ? styles.watchStatus : ''].filter(Boolean).join(' ');
  const barRef = useRef<HTMLElement>(null);
  // Fit after every render (a new turn widens a figure) and whenever the line
  // changes size (the window, or text enlarged on its own) or fonts arrive.
  useLayoutEffect(() => {
    if (barRef.current) fitRunStatus(barRef.current);
  });
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    let live = true;
    void document.fonts?.ready.then(() => { if (live) fitRunStatus(bar); });
    if (typeof ResizeObserver === 'undefined') return () => { live = false; };
    const observer = new ResizeObserver(() => fitRunStatus(bar));
    observer.observe(bar);
    return () => { live = false; observer.disconnect(); };
  }, []);
  return (
    <section ref={barRef} className={cls} aria-label="Run status">
      {simStatus && <StatusChip s={simStatus} />}
      <RunProgress {...progress} />

      {cost && (cost.totalTokens > 0 || cost.llmCalls > 0) && (
        <span className={styles.cost} data-drop="cost" title={buildCostTooltip(cost, costBreakdown)}>
          <span className={styles.costAmount}>
            {cost.localModel ? '$0.00' : `$${cost.totalCostUSD < 0.01 ? cost.totalCostUSD.toFixed(4) : cost.totalCostUSD.toFixed(2)}`}
          </span>
          {cost.localModel && <span className={styles.costMuted}>local model</span>}
          <span className={styles.costMuted}>
            {(cost.totalTokens / 1000).toFixed(0)}k tokens
          </span>
          {cost.llmCalls > 0 && (
            <span className={styles.costMuted}>
              {cost.llmCalls} calls
            </span>
          )}
        </span>
      )}

    </section>
  );
}

/**
 * The run status line's placeholder while a saved run loads on Watch or
 * Reports: the line's own box (its height, rule and padding) with the
 * status and the run's progress drawn as still blocks. It says nothing of the
 * run, which is over and has not come. It counts its wait with the tab it
 * sits under (`tab` names the tab's component), and leaves the words for a
 * wait that is long to that tab.
 */
export function RunStatusBarPlaceholder({ tab }: { tab: string }) {
  const phase = useLoadingPhase(true, { key: `tab:${tab}`, stallMs: 0 });
  return (
    <PlaceholderFrame phase={phase} className={`shrink-0 ${styles.bar}`}
      data-placeholder-box="run-status">
      <PlaceholderLine width="9rem" />
      <PlaceholderLine width="12rem" />
    </PlaceholderFrame>
  );
}
