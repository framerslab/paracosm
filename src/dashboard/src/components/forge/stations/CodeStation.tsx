import { useEffect, useRef, useState } from 'react';
import { writeClipboardText } from '../../../hooks/writeClipboardText';
import { AiWritten } from '../../shared/AiWritten';
import { codeLines } from '../codeLayout';
import type { ForgeTraceView } from '../forgeTrace';
import { CODE_WORDS, codeBoxName, grantedTo, keptOf, ranIn, writtenBy } from '../forgeWords';
import styles from './stations.module.scss';

/** Where the choice of Wrap lines is kept on this device. */
const WRAP_KEY = 'paracosm:forgeWrapLines';

function keptWrap(): boolean {
  try {
    return window.localStorage.getItem(WRAP_KEY) === '1';
  } catch {
    return false;
  }
}

/** How long "Copied" stays beside its key. */
const COPIED_FOR_MS = 5_000;

/**
 * Code on a forge with its trace: the code the agent wrote, with line
 * numbers, in a box that scrolls inside itself, laid out where its own lines
 * are too long to read; Copy code, which copies it as it ran under a line
 * saying a model wrote it; Wrap lines, kept on this device; then where the code ran and what it was granted. Code that never
 * ran says so, and why. A tool that chains other tools holds no code, and
 * lists its steps in order.
 */
export function CodeStation({ trace, tool }: { trace: ForgeTraceView; tool: string }) {
  const [wrap, setWrap] = useState(keptWrap);
  const [said, setSaid] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  /** Each copy is numbered, so a late answer to an earlier press says nothing. */
  const press = useRef(0);
  // What a copy said is said of the code it copied: another attempt's code starts with nothing said.
  useEffect(() => {
    setSaid(null);
    return () => {
      press.current += 1;
      window.clearTimeout(timer.current);
    };
  }, [trace]);

  if (trace.mode === 'compose') {
    return (
      <div className={styles.open}>
        <p className={styles.body} data-text="body">{CODE_WORDS.chains}</p>
        {trace.steps === null && <p className={styles.quiet}>{CODE_WORDS.stepsCut}</p>}
        {trace.steps && trace.steps.length > 0 && (
          <AiWritten as="div" authored>
            <ol className={styles.steps}>
              {trace.steps.map((step, i) => (
                <li key={i}>
                  <span className={styles.stepName}>{step.name}</span>
                  {step.tool && step.tool !== step.name && <code translate="no">{step.tool}</code>}
                </li>
              ))}
            </ol>
          </AiWritten>
        )}
      </div>
    );
  }
  if (!trace.code) return <p className={styles.quiet}>{CODE_WORDS.unreadable}</p>;

  const { lines, laidOut } = codeLines(trace.code.text);
  const tried = trace.tests.some((test) => test.result !== 'notRun');

  const copy = () => {
    const mine = ++press.current;
    window.clearTimeout(timer.current);
    writeClipboardText(`${writtenBy(trace.author)}\n${trace.code?.text ?? ''}`).then(
      () => {
        if (mine !== press.current) return;
        setSaid(CODE_WORDS.copied);
        timer.current = window.setTimeout(() => setSaid(null), COPIED_FOR_MS);
      },
      () => { if (mine === press.current) setSaid(CODE_WORDS.copyFailed); },
    );
  };
  const toggleWrap = () => {
    const next = !wrap;
    setWrap(next);
    try {
      window.localStorage.setItem(WRAP_KEY, next ? '1' : '0');
    } catch {
      // Storage full or refused: the choice holds while the trace is open.
    }
  };

  return (
    <div className={styles.open}>
      <div className={styles.codeKeys}>
        <button type="button" className={styles.switch} onClick={copy}>{CODE_WORDS.copy}</button>
        <button type="button" role="switch" aria-checked={wrap} className={styles.switch} onClick={toggleWrap}>
          <span className={styles.switchTrack} aria-hidden="true" />
          {CODE_WORDS.wrap}
        </button>
        <p className={styles.recordSaid} role="status">{said}</p>
      </div>
      <AiWritten as="div" authored>
        <pre
          className={styles.codeBox}
          data-forge-code
          data-wrap={wrap || undefined}
          role="region"
          aria-label={codeBoxName(tool, lines.length)}
          tabIndex={0}
          translate="no"
        >
          <code>
            {lines.map((line, i) => (
              <span key={i} className={styles.codeLine}>
                <span className={styles.lineNumber} aria-hidden="true" data-text="lineNumber">{i + 1}</span>
                {/* An empty line keeps its break, so a selection copied by hand keeps it too. */}
                <span className={styles.lineText} data-code-line>{line === '' ? '\n' : line}</span>
              </span>
            ))}
          </code>
        </pre>
      </AiWritten>
      {trace.code.cut && <p className={styles.quiet}>{keptOf(trace.code.cut)}</p>}
      {laidOut && <p className={styles.quiet} data-code-laid-out>{CODE_WORDS.laidOut}</p>}
      <p className={styles.meta} data-forge-runner>
        {trace.codeRan
          ? <>{trace.runner && `${ranIn(trace.runner)} `}{grantedTo(trace.granted)}</>
          : tried ? CODE_WORDS.neverRead : CODE_WORDS.neverRan}
      </p>
    </div>
  );
}
