/**
 * A part of the digital twin's view that opens and closes: the departments'
 * reads, a turn's log, what the run was given. The view holds which ones the
 * reader opened or closed, so a turn that leaves the screen comes back as it
 * was left.
 *
 * @module paracosm/dashboard/digital-twin/TwinFold
 */
import { useId, useState, type ReactNode } from 'react';
import styles from './TwinRunView.module.scss';

/** Which parts are open: the reader's own choice, else what the part does by itself. */
export interface Folds {
  isOpen: (name: string, byItself: boolean) => boolean;
  toggle: (name: string, byItself: boolean) => void;
}

/** The parts of one view, each by a name of its own. */
export function useFolds(): Folds {
  const [chosen, setChosen] = useState<Readonly<Record<string, boolean>>>({});
  return {
    isOpen: (name, byItself) => chosen[name] ?? byItself,
    toggle: (name, byItself) => setChosen((was) => ({ ...was, [name]: !(was[name] ?? byItself) })),
  };
}

/** One part: its key across the whole width, and what it holds. */
export function TwinFold({ folds, name, byItself = false, label, note, heading = false, children }: {
  folds: Folds;
  /** The part's own name among the view's. */
  name: string;
  /** Whether it stands open until the reader says otherwise. */
  byItself?: boolean;
  label: string;
  /** What the key says beside its label, such as how many lines it holds. */
  note?: string;
  /** The key names a section of the page, so it stands in a heading. */
  heading?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const open = folds.isOpen(name, byItself);
  const key = (
    <button type="button" className={styles.fold} aria-expanded={open} aria-controls={id} onClick={() => folds.toggle(name, byItself)}>
      <span className={styles.foldMark} aria-hidden="true" />
      <span>{label}</span>
      {note && <span className={styles.foldNote}>{note}</span>}
    </button>
  );
  return (
    <div className={styles.part}>
      {heading ? <h3 className={styles.foldHeading}>{key}</h3> : key}
      <div id={id} className={styles.foldBody} hidden={!open}>{children}</div>
    </div>
  );
}
