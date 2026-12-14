/**
 * The run's evidence in full: a key to every reference its departments cited
 * and one to every tool they forged, each with its count. On Watch they stand
 * in the trace's head; a run of 3 or more leaders keeps them in the bar at the
 * foot (SimFooterBar.tsx).
 *
 * References opens in its own dialog, which the Watch page holds so that a
 * turn that comes on while it is open does not close it. The forged toolbox is
 * the forge view's dialog.
 *
 * @module paracosm/dashboard/sim/EvidenceKeys
 */
import { useCallback, useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { downloadJson } from '../../download';
import type { CitationRegistry } from '../../hooks/useCitationRegistry';
import type { ToolRegistry } from '../../hooks/useToolRegistry';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useForgeView } from '../forge/ForgeViewProvider';
import { OneRowScroller } from '../shared/OneRowScroller';
import { ReferencesList } from '../shared/ReferencesSection';
import { useRunExportProvenance } from '../shared/RunReportDownloads';
import styles from './SimFooterBar.module.scss';

interface EvidenceKeysProps {
  citationRegistry: CitationRegistry;
  toolRegistry: ToolRegistry;
  onReferences: () => void;
  /** More of the bar's keys, after these two. */
  children?: ReactNode;
  /** The word before the keys, where the bar has room for it. */
  label?: ReactNode;
}

/** The two keys on one row at every width. */
export function EvidenceKeys({ citationRegistry, toolRegistry, onReferences, children, label }: EvidenceKeysProps) {
  const { openToolbox } = useForgeView();
  const references = citationRegistry.list.length;
  const tools = toolRegistry.list.length;
  return (
    <OneRowScroller label="evidence keys" className={styles.keys} rowClassName={styles.keysRow}>
      {label}
      {references > 0 && <EvidenceKey label="References" count={references}
        ariaLabel={`Open References list (${references} sources)`} onClick={onReferences} />}
      {tools > 0 && <EvidenceKey label="Forged toolbox" count={tools}
        ariaLabel={`Open Forged Toolbox (${tools} tools)`} onClick={event => openToolbox(event.currentTarget, 'sim')} />}
      {children}
    </OneRowScroller>
  );
}

function EvidenceKey({ label, count, onClick, ariaLabel }: { label: string; count: number; onClick: (e: MouseEvent<HTMLButtonElement>) => void; ariaLabel: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={ariaLabel} className={styles.cta}>
      <span>{label}</span>
      <span className={styles.ctaCount}>{count}</span>
    </button>
  );
}

/**
 * The keys in the trace's head, as the region the evidence bar was. On a phone
 * while the run plays (`folded`) they fold away, and never under the person:
 * they stand while one of their dialogs is open, until focus has come back to
 * its key, and while focus is on them (#581).
 */
export function TraceEvidence({ folded = false, referencesOpen, ...keys }: Omit<EvidenceKeysProps, 'children' | 'label'> & { folded?: boolean; referencesOpen: boolean }) {
  const { current } = useForgeView();
  const [focusInside, setFocusInside] = useState(false);
  const [dialogHere, setDialogHere] = useState(false);
  const dialogOpen = referencesOpen || current.toolbox || current.trace !== null;
  useEffect(() => {
    if (!dialogHere || dialogOpen) return;
    // The dialog closed: its key gets focus back in this commit's effects, and focus holds the keys from there.
    const timer = setTimeout(() => setDialogHere(false), 0);
    return () => clearTimeout(timer);
  }, [dialogHere, dialogOpen]);
  if (keys.citationRegistry.list.length === 0 && keys.toolRegistry.list.length === 0) return null;
  return (
    <div role="region" aria-label="Simulation evidence" className={styles.inTrace} hidden={folded && !dialogHere && !focusInside}
      onClickCapture={() => setDialogHere(true)}
      onFocus={() => setFocusInside(true)}
      onBlur={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setFocusInside(false);
      }}>
      <EvidenceKeys {...keys} />
    </div>
  );
}

/** Every reference of the run in a dialog, with its JSON. */
export function ReferencesDialog({ registry, onClose }: { registry: CitationRegistry; onClose: () => void }) {
  const provenance = useRunExportProvenance();
  const dialog = useFocusTrap<HTMLDivElement>(true);
  const close = useCallback(onClose, [onClose]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  const title = `References · ${registry.list.length}`;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} onClick={close} className={styles.modalBackdrop}>
      <div ref={dialog} tabIndex={-1} onClick={event => event.stopPropagation()} className={styles.modalDialog}>
        <div className={styles.modalHeader}>
          <h2 className={styles.modalTitle}>{title}</h2>
          <button type="button" className={styles.exportBtn} onClick={() => downloadJson(JSON.stringify({
            provenance, references: registry.list.map(entry => ({
              n: entry.n,
              text: entry.text,
              url: entry.url,
              doi: entry.doi,
              departments: [...entry.departments],
              actorNames: [...entry.actorNames],
            })),
          }, null, 2), 'paracosm-references.json')}>EXPORT JSON</button>
          <button type="button" onClick={close} aria-label="Close" className={styles.modalClose}>×</button>
        </div>
        <div className={styles.modalBody}><ReferencesList registry={registry} /></div>
      </div>
    </div>
  );
}
