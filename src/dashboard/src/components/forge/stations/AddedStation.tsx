import type { ToolEntry, ToolUseEvent } from '../../../hooks/useToolRegistry';
import { usesOf } from '../forgeLine';
import type { ForgeTraceView, KeptValue } from '../forgeTrace';
import { ADDED_WORDS, historyRowLine, usedTimes } from '../forgeWords';
import styles from './stations.module.scss';

/** The trace of the forge a history row stands for: the last one its department ended in that event. */
function traceOf(entry: ToolEntry, row: ToolUseEvent): ForgeTraceView | null {
  const made = entry.attempts.filter((one) =>
    one.turn === row.turn && one.eventIndex === row.eventIndex && one.department === row.department);
  return made[made.length - 1]?.trace ?? null;
}

/** What a forge's first test that gave an answer gave, as text. */
function firstAnswer(trace: ForgeTraceView): string | null {
  const got: KeptValue | null | undefined = trace.tests.find((test) => test.got !== null && test.result !== 'threw')?.got;
  return got ? got.lines.map(({ key, text }) => (key === null ? text : `${key}: ${text}`)).join('\n') : null;
}

/**
 * Added: how many times the actor used the tool after its forge, then each
 * row of its history in order, the forges and the uses, each with its turn,
 * department and event. A use shows the output its run recorded. A forge
 * shows what its first test gave, from its trace; without one, the output
 * the run recorded and that its test was not.
 */
export function AddedStation({ entry }: { entry: ToolEntry }) {
  const uses = usesOf(entry);
  return (
    <div className={styles.open}>
      <p className={styles.body} data-text="body">{usedTimes(uses)}</p>
      {entry.history.length > 0 && (
        <ol className={styles.uses}>
          {entry.history.map((row, i) => {
            const forge = i === 0 || row.isReforge;
            const trace = forge ? traceOf(entry, row) : null;
            const output = trace ? firstAnswer(trace) : row.output;
            return (
              <li key={`${row.turn}-${row.eventIndex}-${row.department}-${i}`} className={styles.use} data-history-row={forge ? 'forge' : 'use'}>
                <p className={styles.meta}>{historyRowLine(row.turn, row.department, row.eventTitle)}</p>
                {output ? (
                  <>
                    <p className={styles.meta}>{trace ? ADDED_WORDS.firstTest : ADDED_WORDS.output}</p>
                    <pre className={styles.code} translate="no">{output}</pre>
                  </>
                ) : null}
                {forge && !trace && <p className={styles.quiet}>{ADDED_WORDS.testNotRecorded}</p>}
              </li>
            );
          })}
        </ol>
      )}
      {uses === 0 && <p className={styles.quiet}>{ADDED_WORDS.notUsed}</p>}
    </div>
  );
}
