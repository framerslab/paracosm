import type { StationId } from '../forgeLine';
import { NO_TRACE_WORDS } from '../forgeWords';
import styles from './stations.module.scss';

/**
 * What Code, Tests and Judge open on a forge with no trace: that the run was
 * saved without them and that a new run keeps them, or the note that says why
 * this tool of a run that keeps them has none. On a forge that did not pass,
 * the record of a run saved before traces names no station, and this says so.
 */
export function NoTrace({ station, passed, note }: {
  station: Extract<StationId, 'code' | 'tests' | 'judge'>;
  passed: boolean;
  /** Why this tool has no trace in a run that keeps them; null on a run saved before traces. */
  note: string | null;
}) {
  return (
    <div className={styles.open} data-no-trace>
      <p className={styles.meta}>{note ?? NO_TRACE_WORDS[station]}</p>
      {!passed && note === null && <p className={styles.quiet}>{NO_TRACE_WORDS.unknown}</p>}
    </div>
  );
}
