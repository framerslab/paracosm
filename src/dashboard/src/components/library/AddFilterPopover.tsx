import * as React from 'react';
import { pressReachesControl, useFocusTrap } from '../../hooks/useFocusTrap';
import styles from './AddFilterPopover.module.scss';
import type { RunsListFilters } from './hooks/useRunsList.js';

export interface AddFilterPopoverProps {
  currentFilters: RunsListFilters;
  onAdd: (next: Partial<RunsListFilters>) => void;
  scenarioOptions: Array<{ id: string; name: string }>;
  leaderOptions: Array<{ hash: string; label: string }>;
}

export function AddFilterPopover(props: AddFilterPopoverProps): JSX.Element {
  const { currentFilters, onAdd, scenarioOptions, leaderOptions } = props;
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement | null>(null);

  // Not modal: it takes focus and gives it back, and Tab moves on to the library.
  const dialogRef = useFocusTrap<HTMLDivElement>(open, null, { holdTab: false });

  React.useEffect(() => {
    if (!open) return;
    // A press outside closes it. A press on a control reaches that control; any
    // other press keeps focus off the page so it returns to + Filter.
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        if (!pressReachesControl(e.target)) e.preventDefault();
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  return (
    <div className={styles.wrapper} ref={ref}>
      <button onClick={() => setOpen(o => !o)} className={styles.addBtn} aria-expanded={open}>+ Filter</button>
      {open && (
        <div ref={dialogRef} tabIndex={-1} className={styles.popover} role="dialog" aria-label="Add filter"
          onKeyDown={event => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setOpen(false);
            }
          }}>
          <button type="button" className={styles.close} onClick={() => setOpen(false)}>Close</button>
          {!currentFilters.mode && (
            <fieldset className={styles.section}>
              <legend>Mode</legend>
              <button onClick={() => { onAdd({ mode: 'turn-loop' }); setOpen(false); }}>turn-loop</button>
              <button onClick={() => { onAdd({ mode: 'batch-trajectory' }); setOpen(false); }}>batch-trajectory</button>
              <button onClick={() => { onAdd({ mode: 'batch-point' }); setOpen(false); }}>batch-point</button>
            </fieldset>
          )}
          {!currentFilters.scenarioId && scenarioOptions.length > 0 && (
            <fieldset className={styles.section}>
              <legend>Scenario</legend>
              {scenarioOptions.map(s => (
                <button key={s.id} onClick={() => { onAdd({ scenarioId: s.id }); setOpen(false); }}>{s.name}</button>
              ))}
            </fieldset>
          )}
          {!currentFilters.actorConfigHash && leaderOptions.length > 0 && (
            <fieldset className={styles.section}>
              <legend>Leader</legend>
              {leaderOptions.map(l => (
                <button key={l.hash} onClick={() => { onAdd({ actorConfigHash: l.hash }); setOpen(false); }}>{l.label}</button>
              ))}
            </fieldset>
          )}
        </div>
      )}
    </div>
  );
}
