import styles from './StartBand.module.scss';

/** Up to this many turns the run line draws one mark a turn; past it, a ruler. */
const MARKS_UP_TO = 20;

/**
 * The run's turns drawn in one row to its end word: one mark a turn up to
 * 20 turns, and past that a ruler with a tick every 10 turns and the
 * figures 1 and the last turn at its ends. While Start waits, the marks
 * are empty outlines. Hidden from a screen reader: Start's name gives the
 * turns.
 */
export function RunLine({ turns, end, outline }: { turns: number; end: string; outline: boolean }) {
  const marks = Array.from({ length: turns }, (_, i) => i);
  const ticks: number[] = [];
  for (let turn = 10; turn <= turns; turn += 10) ticks.push(turn);
  return (
    <div className={styles.runLine} data-testid="run-line" data-row="run line" data-outline={outline ? 'true' : 'false'} aria-hidden="true">
      {turns <= MARKS_UP_TO
        ? (
          <span className={styles.marks}>
            {marks.map((i) => (
              <span key={i} className={styles.turn}>
                {i > 0 && <span className={styles.link} />}
                <span className={styles.mark} data-run-mark />
              </span>
            ))}
          </span>
        )
        : (
          <>
            <span className={styles.figure} data-testid="run-first-turn">1</span>
            <span className={styles.ruler} data-testid="run-ruler">
              {ticks.map((turn) => (
                <span key={turn} className={styles.tick} data-run-tick style={{ left: `${((turn - 1) / (turns - 1)) * 100}%` }} />
              ))}
            </span>
            <span className={styles.figure} data-testid="run-last-turn">{turns}</span>
          </>
        )}
      <span className={styles.end} data-testid="run-end">{end}</span>
    </div>
  );
}
