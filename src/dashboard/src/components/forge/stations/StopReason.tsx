import { useId } from 'react';
import type { ForgeTraceView } from '../forgeTrace';
import { STOP_WORDS, keptOf } from '../forgeWords';
import styles from './stations.module.scss';

/**
 * At the station where a forge stopped: why, in the forge's own words. The
 * head says the same in one plain sentence; this is the whole text, kept to
 * the trace's cap.
 */
export function StopReason({ trace }: { trace: Pick<ForgeTraceView, 'outcome' | 'reason'> }) {
  const headingId = useId();
  return (
    <section className={styles.part} aria-labelledby={headingId} data-stop-reason>
      <h3 id={headingId} className={styles.heading} data-text="heading">
        {trace.outcome === 'failed' ? STOP_WORDS.failed : STOP_WORDS.refused}
      </h3>
      {trace.reason ? (
        <>
          <pre className={styles.code} translate="no">{trace.reason.text}</pre>
          {trace.reason.cut && <p className={styles.quiet}>{keptOf(trace.reason.cut)}</p>}
        </>
      ) : <p className={styles.quiet}>{STOP_WORDS.noText}</p>}
    </section>
  );
}
