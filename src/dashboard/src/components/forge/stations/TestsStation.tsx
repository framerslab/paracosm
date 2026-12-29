import { AiWritten } from '../../shared/AiWritten';
import { OutcomeGlyph } from '../OutcomeGlyph';
import type { GlyphKind } from '../forgeLine';
import { testsInOrder, type ForgeTraceView, type KeptValue, type TestResult } from '../forgeTrace';
import { TESTS_WORDS, TEST_RESULT_WORDS, keptOf, testsLeftOut, testsSentence, testsTableName } from '../forgeWords';
import styles from './stations.module.scss';

/** A result's glyph beside its word; a test with no answer to hold it to, or that never ran, has a dash. */
const RESULT_GLYPHS: Partial<Record<TestResult, GlyphKind>> = { matched: 'passed', different: 'didNotPass', threw: 'failed' };

function ResultMark({ result }: { result: TestResult }) {
  const glyph = RESULT_GLYPHS[result];
  if (glyph) return <OutcomeGlyph kind={glyph} size={20} />;
  return (
    <svg className={styles.checkMark} width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M6 10H14" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
}

/** A value of a test: a line a field, those that are not the answer the agent expected marked. */
function Value({ value, none }: { value: KeptValue | null; none: string }) {
  if (!value) return <span className={styles.quiet}>{none}</span>;
  return (
    <>
      {value.lines.map(({ key, text, differs }, i) => (
        <span key={i} className={styles.valueLine} data-differs={differs || undefined} translate="no">
          {key !== null && <span className={styles.valueKey}>{key}: </span>}
          {differs ? <mark>{text}</mark> : text}
        </span>
      ))}
      {value.cut && <span className={styles.quiet}>{keptOf(value.cut)}</span>}
    </>
  );
}

/**
 * Tests on a forge with its trace: how the tests went in one sentence, who
 * wrote them, and each test with its input, the answer the agent expected,
 * the answer the code gave and the result as a word. A test that ended with
 * an error comes first, then the different answers, whose differing fields
 * are marked.
 */
export function TestsStation({ trace, tool }: { trace: ForgeTraceView; tool: string }) {
  const { tests } = trace;
  const [test, input, expected, got, result] = TESTS_WORDS.columns;
  const differs = tests.some((one) => one.result === 'different');
  return (
    <div className={styles.open}>
      <p className={styles.body} data-text="body">{testsSentence(tests)}</p>
      {tests.length > 0 && (
        <p className={styles.meta}>
          {differs && trace.outcome === 'approved' ? TESTS_WORDS.guessed : trace.mode === 'compose' ? TESTS_WORDS.sameAgentChain : TESTS_WORDS.sameAgent}
        </p>
      )}
      {tests.length > 0 && (
        <AiWritten as="div" authored>
          {/* The roles are written out, so the table keeps them where it is laid out as cards. */}
          <table className={`${styles.fields} ${styles.tests}`} role="table" aria-label={testsTableName(tool)}>
            <thead role="rowgroup">
              <tr role="row">
                {TESTS_WORDS.columns.map((column) => <th key={column} role="columnheader" scope="col">{column}</th>)}
              </tr>
            </thead>
            <tbody role="rowgroup">
              {testsInOrder(tests).map((one) => (
                <tr key={one.n} role="row" data-test={one.n} data-result={one.result}>
                  <td role="cell" data-label={test}>{one.n}</td>
                  <td role="cell" data-label={input} data-code=""><Value value={one.input} none={TESTS_WORDS.noInput} /></td>
                  <td role="cell" data-label={expected} data-code=""><Value value={one.expected} none={TESTS_WORDS.noExpected} /></td>
                  <td role="cell" data-label={got} data-code=""><Value value={one.got} none={TESTS_WORDS.nothing} /></td>
                  <td role="cell" data-label={result}>
                    <span className={styles.testResult}>
                      <ResultMark result={one.result} />
                      <span>{TEST_RESULT_WORDS[one.result]}</span>
                    </span>
                    {one.error && <span className={styles.testError} translate="no">{one.error}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </AiWritten>
      )}
      {trace.testsLeftOut > 0 && <p className={styles.quiet}>{testsLeftOut(trace.testsLeftOut)}</p>}
    </div>
  );
}
