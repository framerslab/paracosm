import { AiWritten } from '../shared/AiWritten';
import { RunReportDownloads } from '../shared/RunReportDownloads';
import * as React from 'react';
import styles from './RunDetailDrawer.module.scss';
import { useRunArtifact } from './hooks/useRunArtifact.js';
import { ReplayPanel } from './ReplayPanel.js';
import { SwarmPanel } from './SwarmPanel.js';
import { BatchArtifactView } from '../reports/BatchArtifactView.js';
import { ReportViewAdapter } from '../reports/ReportViewAdapter.js';
import type { MetricSpec } from '../viz/kit/index.js';
import type { RunRecord } from '../../../../server/services/run-record.js';
import { buildReplayShareUrl } from '../../hooks/shareUrl.helpers';
import { useShareLink } from '../../hooks/useShareLink';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import { LoadProblem, PlaceholderFrame, PlaceholderLine, useLoadingPhase, useRetry, useReveal } from '../shared/Loading.js';

export interface RunDetailDrawerProps {
  runId: string | null;
  open: boolean;
  showUsage?: boolean;
  onClose: () => void;
  onArtifactLoaded?: (record: RunRecord) => void;
  /** Fires when the backing run came back as not_found (404). Lets the
   *  parent prune the id from the recently-viewed strip / any other
   *  cached id list so the ghost card doesn't show up again on reload. */
  onRunMissing?: (runId: string) => void;
  /** Fires when a replay from the drawer has been counted in the server's
   *  replay counters, so the Library can read them again. */
  onReplayed?: () => void;
}

/**
 * The leader's name and archetype, each marked by its own source: a name a
 * person gave a generated leader stays outside the archetype's mark, and a
 * profile a model wrote whole is one marked block.
 */
function LeaderLine({ record }: { record: RunRecord }): JSX.Element {
  const fields: readonly string[] = Array.isArray(record.aiAuthorship?.fields) ? record.aiAuthorship.fields : [];
  const name = record.actorName ?? 'Unknown';
  const archetype = record.actorArchetype;
  const nameAuthored = fields.includes('name');
  const archetypeAuthored = Boolean(archetype) && fields.includes('archetype');
  if (!archetype || nameAuthored === archetypeAuthored) {
    return <AiWritten authored={nameAuthored}>{archetype ? `${name} · ${archetype}` : name}</AiWritten>;
  }
  return (
    <>
      <AiWritten authored={nameAuthored}>{name}</AiWritten>
      {' · '}
      <AiWritten authored={archetypeAuthored}>{archetype}</AiWritten>
    </>
  );
}

export function RunDetailDrawer(props: RunDetailDrawerProps): JSX.Element {
  const { runId, open, onClose, onArtifactLoaded, onRunMissing, onReplayed } = props;
  const { record, artifact, verdict, loading, error, status, retry } = useRunArtifact(open ? runId : null);
  // The run's details fade in over their placeholder when it showed.
  const reveal = useReveal('run-drawer', Boolean(artifact && record));
  const drawerRef = React.useRef<HTMLDivElement | null>(null);
  const lastFocusedRef = React.useRef<HTMLElement | null>(null);
  const shareLink = useShareLink();
  const clearShareLink = shareLink.clear;

  // A share note belongs to the run it was made for.
  React.useEffect(() => {
    clearShareLink();
  }, [runId, open, clearShareLink]);

  React.useEffect(() => {
    if (record) onArtifactLoaded?.(record);
  }, [record, onArtifactLoaded]);

  // Prune the id from any cached strip the moment we know the run is
  // gone server-side. The drawer's own "Run not found" UI still renders
  // for the click that surfaced the 404; this just ensures the next
  // page load doesn't show the same ghost card.
  React.useEffect(() => {
    if (status === 'not_found' && runId) {
      onRunMissing?.(runId);
    }
  }, [status, runId, onRunMissing]);

  React.useLayoutEffect(() => {
    if (open) {
      lastFocusedRef.current = document.activeElement as HTMLElement | null;
      const close = drawerRef.current?.querySelector('button');
      close?.focus({ preventScroll: true });
    } else {
      // Restore after the closed drawer commits so its still-mounted close
      // button cannot take focus back during React's DOM updates.
      lastFocusedRef.current?.focus({ preventScroll: true });
      lastFocusedRef.current = null;
    }
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    function handler(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'Tab') {
        const focusables = getFocusableElements(drawerRef.current);
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement as HTMLElement | null;
        if (!active || !drawerRef.current?.contains(active)) {
          e.preventDefault();
          first.focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  // Build a minimal MetricSpec map from the artifact's first timepoint.
  // v1 default: range [0, 1] for every metric. v2 derives ranges +
  // thresholds from the scenario contract.
  const metricSpecs: Record<string, MetricSpec> = React.useMemo(() => {
    if (!artifact) return {};
    const out: Record<string, MetricSpec> = {};
    const firstTp = artifact.trajectory?.timepoints?.[0] as { worldSnapshot?: { metrics?: Record<string, number> } } | undefined;
    const sample = firstTp?.worldSnapshot?.metrics ?? {};
    for (const id of Object.keys(sample)) {
      out[id] = { id, label: id, range: [0, 1] };
    }
    return out;
  }, [artifact]);

  return (
    <>
      {open && <div className={styles.backdrop} onClick={onClose} role="presentation" />}
      <aside
        ref={drawerRef}
        className={[styles.drawer, open ? styles.open : ''].filter(Boolean).join(' ')}
        role="dialog"
        aria-label="Run detail"
        aria-modal={open ? 'true' : 'false'}
        aria-hidden={!open}
      >
        <header className={styles.head}>
          <button onClick={onClose} className={styles.closeBtn} aria-label="Close detail">×</button>
          {artifact && <ReplayPanel artifact={artifact} onReplayed={onReplayed} />}
          {record?.sessionId && <ShareVizButton sessionId={record.sessionId} onShare={shareLink.share} />}
        </header>
        {shareLink.shared && <ShareLinkNote shared={shareLink.shared} onClose={shareLink.clear} />}

        <section className={styles.body}>
          {loading && <DrawerPlaceholder onRetry={retry} />}
          {error && status !== 'ok' && (
            <div className={styles.error}>
              <strong>{
                status === 'not_found' ? 'Run not found' :
                status === 'unavailable' ? 'Artifact path not preserved' :
                status === 'missing' ? 'Artifact file not kept' :
                status === 'unreadable' ? 'Artifact file unreadable' :
                'Error'
              }</strong>
              <p>{error}</p>
              {(status === 'error' || status === 'unreadable') && <LoadProblem live={false} message={DRAWER_FAILED} onRetry={retry} />}
            </div>
          )}
          {artifact && record && (
            <div className={reveal}>
              <section className={styles.summary}>
                <span className={styles.modeBadge} data-mode={artifact.metadata.mode}>{artifact.metadata.mode}</span>
                <h2>{artifact.metadata.scenario.name}</h2>
                <p><LeaderLine record={record} /></p>
                <p className={styles.meta}>
                  {(artifact.trajectory?.timepoints?.length ?? 0)} timepoints · {props.showUsage !== false && <>{record.costUSD != null ? `$${record.costUSD.toFixed(2)}` : '-'} · </>} {record.createdAt.slice(0, 19).replace('T', ' ')}
                </p>
              </section>

              <RunReportDownloads artifact={artifact} filename={artifact.metadata.runId} verdict={verdict} />
              <SwarmPanel artifact={artifact} />

              <section className={styles.detailBody}>
                {artifact.metadata.mode === 'turn-loop'
                  ? <ReportViewAdapter artifact={artifact} />
                  : <BatchArtifactView artifact={artifact} metricSpecs={metricSpecs} />}
              </section>
            </div>
          )}
        </section>
      </aside>
    </>
  );
}

/**
 * Header-mounted "Share viz link" button for the run-detail drawer. The
 * press copies a link that opens this run on the visualization tab; the
 * drawer shows the link and what became of the copy under its header.
 */
function ShareVizButton({ sessionId, onShare }: { sessionId: string; onShare: (url: string) => void }): JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onShare(buildReplayShareUrl(window.location.origin, sessionId, 'viz'))}
      title="Copy a link that opens this run on the visualization tab"
      className={styles.closeBtn}
    >
      Share viz link
    </button>
  );
}

function getFocusableElements(root: HTMLElement | null): HTMLElement[] {
  if (!root) return [];
  return Array.from(root.querySelectorAll<HTMLElement>(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
  )).filter(el => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true');
}

/** What the drawer says when the run did not load, or is slow to. */
export const DRAWER_FAILED = 'The run did not load.';
export const DRAWER_STALLED = 'The run is taking longer than usual.';
/** What the drawer says to a screen reader while the run loads. */
export const DRAWER_LOADING = 'Loading the run…';

/**
 * The run's details while they load, under the dashboard's loading rule:
 * nothing for the first moment, then still lines where the details go, and
 * after the stall time a status line with Retry. A screen reader hears that
 * the run is loading throughout.
 */
function DrawerPlaceholder({ onRetry }: { onRetry: () => void }): JSX.Element {
  const [restart, retry] = useRetry(onRetry);
  const phase = useLoadingPhase(true, { key: 'run-drawer', restart });
  if (phase === 'stalled') return <LoadProblem message={DRAWER_STALLED} onRetry={retry} />;
  return (
    <>
      <p className="sr-only" role="status">{DRAWER_LOADING}</p>
      <PlaceholderFrame phase={phase} className={styles.placeholder} data-testid="run-drawer-placeholder">
        <PlaceholderLine width="40%" />
        <PlaceholderLine />
        <PlaceholderLine width="80%" />
        <PlaceholderLine width="60%" />
      </PlaceholderFrame>
    </>
  );
}
