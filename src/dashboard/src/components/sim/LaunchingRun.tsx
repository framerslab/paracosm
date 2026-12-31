import styles from './SimView.module.scss';

/**
 * Watch from a press of Start on the Run tab until the run's first people
 * come. It asks nothing of the page it is drawn on, so the page that the
 * launch opens holds it from its first frame (src/shell/frames.tsx).
 */
export function LaunchingRun() {
  return (
    <div className={styles.centerState}>
      <div className={styles.centerStateWords} role="status" aria-live="polite">
        <span className={`spinner ${styles.centerStateSpinnerLarge}`} aria-hidden="true" />
        <div className={styles.centerStateHeadingAmber}>Launching Simulation...</div>
        <div className={styles.centerStateCopy}>
          Initializing the Event Director, departments, and agent personalities. First events will appear shortly.
        </div>
      </div>
    </div>
  );
}
