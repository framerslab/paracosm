import type { ReactNode } from 'react';
import type { CitationRegistry } from '../../hooks/useCitationRegistry';
import type { ToolRegistry } from '../../hooks/useToolRegistry';
import { EvidenceKeys } from './EvidenceKeys';
import styles from './SimFooterBar.module.scss';

interface SimFooterBarProps {
  citationRegistry: CitationRegistry;
  toolRegistry: ToolRegistry;
  /** Opens the References dialog, which the Watch page holds. */
  onReferences: () => void;
  /** The layout switch (side by side or constellation), after the evidence keys. */
  layoutToggle?: ReactNode;
}

/**
 * The bar at the foot of Watch for a run of 3 or more leaders: the evidence
 * keys (EvidenceKeys.tsx) and the layout switch. A pair's keys stand in its
 * trace, and nothing stands at its foot.
 *
 * The keys stand on one row at every width: on a phone the "Evidence" label
 * gives way to them, and a row still wider than the bar scrolls sideways
 * with its Previous and Next keys. The hint is not a key: it follows the
 * row, on the row's line when there is room and on a line of its own below.
 */
export function SimFooterBar({ citationRegistry, toolRegistry, onReferences, layoutToggle }: SimFooterBarProps) {
  // The bar stands while it has a key to hold: the layout switch can be the only one, before any report is in.
  if (citationRegistry.list.length === 0 && toolRegistry.list.length === 0 && !layoutToggle) return null;
  return (
    <div role="region" aria-label="Simulation evidence" className={styles.bar}>
      <EvidenceKeys citationRegistry={citationRegistry} toolRegistry={toolRegistry} onReferences={onReferences}
        label={<span className={styles.label}>Evidence</span>}>
        {layoutToggle}
      </EvidenceKeys>
      <span className={styles.hint}>Click any inline [N] pill to jump to its source.</span>
    </div>
  );
}
