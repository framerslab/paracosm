import type { ToolEntry, ToolUseEvent } from '../../../hooks/useToolRegistry';
import { usesOf } from '../forgeLine';
import type { Cut, ForgeTraceView } from '../forgeTrace';
import { ADDED_WORDS, historyRowLine, keptOf, usedTimes } from '../forgeWords';
import styles from './stations.module.scss';

/**
 * The trace of the forge a history row stands for: the attempt the row names,
 * else the last one its department ended in that event. Null where the run
 * kept none of its parts.
 */
function traceOf(entry: ToolEntry, row: ToolUseEvent): ForgeTraceView | null {
  const made = row.attempt !== undefined
    ? entry.attempts[row.attempt - 1]
    : entry.attempts.filter((one) =>
      one.turn === row.turn && one.eventIndex === row.eventIndex && one.department === row.department).at(-1);
  return made && made.traceLeftOut === null ? made.trace : null;
}

/** What a forge's first test gave, as text; null where it ended with an error or never ran. */
function firstAnswer(trace: ForgeTraceView): { text: string; cut: Cut | null } | null {
  const first = trace.tests.find((test) => test.n === 1);
  if (!first?.got || first.result === 'threw') return null;
  return {
    text: first.got.lines.map(({ key, text }) => (key === null ? text : `${key}: ${text}`)).join('\n'),
    cut: first.got.cut,
  };
}

/**
 * Added: how many times the actor used the tool after its forge, then each
 * row of its history in order, the forges and the uses, each with its turn,
 * department and event. A use shows the output its run recorded. A forge
 * shows what its first test gave, from its trace; without an answer there,
 * the output the run recorded, or that its test gave none or was not kept.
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
            const answer = trace ? firstAnswer(trace) : null;
            const output = answer?.text ?? row.output;
            return (
              <li key={`${row.turn}-${row.eventIndex}-${row.department}-${i}`} className={styles.use} data-history-row={forge ? 'forge' : 'use'}>
                <p className={styles.meta}>{historyRowLine(row.turn, row.department, row.eventTitle)}</p>
                {output ? (
                  <>
                    <p className={styles.meta}>{answer ? ADDED_WORDS.firstTest : ADDED_WORDS.output}</p>
                    <pre className={styles.code} translate="no">{output}</pre>
                    {answer?.cut && <p className={styles.quiet}>{keptOf(answer.cut)}</p>}
                  </>
                ) : trace && <p className={styles.quiet}>{ADDED_WORDS.firstTestNothing}</p>}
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
