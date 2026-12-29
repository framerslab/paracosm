import type { StationId } from '../forgeLine';
import { NOT_RECORDED, NO_TRACE_WORDS, tooLargeToKeep } from '../forgeWords';
import styles from './stations.module.scss';

/** The one line of Code or Tests, closed, on a forge with no trace: the run did not record it. */
export function NotRecorded({ station }: { station: keyof typeof NOT_RECORDED }) {
  return <>{NOT_RECORDED[station]}</>;
}

/**
 * What Code, Tests and Judge open on a forge with no trace: that the run was
 * saved without them and that a new run keeps them, or that this forge's
 * record was too large to keep. On a forge that did not pass, the record of
 * a run saved before traces names no station, and this says so.
 */
export function NoTrace({ station, passed, tooLarge }: {
  station: Extract<StationId, 'code' | 'tests' | 'judge'>;
  passed: boolean;
  /** The trace's size, when it was over what a run keeps. */
  tooLarge: number | null;
}) {
  return (
    <div className={styles.open} data-no-trace>
      <p className={styles.meta}>{tooLarge === null ? NO_TRACE_WORDS[station] : tooLargeToKeep(tooLarge)}</p>
      {!passed && tooLarge === null && <p className={styles.quiet}>{NO_TRACE_WORDS.unknown}</p>}
    </div>
  );
}
