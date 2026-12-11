/**
 * The JSON pane of Studio's scenario creator: the whole scenario file as
 * text in a code field with numbered lines, and under it a row that says
 * where the caret is and how large the file is, with Format and Copy.
 *
 * The field is the browser's own multi-line text field laid over a drawn
 * copy of its lines. The text field does the typing, so the system's copy,
 * cut, paste, find, select all, undo and redo keys, a phone's keyboard and
 * a screen reader's reading are the browser's own; the drawn copy carries
 * what a text field cannot: the line numbers, keys in the quiet tone and
 * values in the ink, the band behind the caret's line, and a problem's
 * glyph in the gutter with a wavy line under its value. Both wrap long
 * lines the same way, since they share a face, a size and a width.
 *
 * @module paracosm/dashboard/studio/creator/JsonPane
 */
import * as React from 'react';
import styles from './JsonPane.module.scss';
import { formatJson, pathAt, placeOfOffset, readJson, type TextPlace } from './jsonLines.js';
import { SCENARIO_REFERENCE } from './scenarioReference.js';
import { useOnline } from '../../quickstart/first-screen/useOnline.js';
import { SCENARIO_MAX_BYTES, sizeWords, type ScenarioCheck } from './scenarioCheck.js';

/** What a screen reader is told about leaving the field, and the line under it on first focus. */
export const LEAVE_JSON = 'Press Escape, then Tab, to leave the JSON.';

/** What Format says while the text does not parse. */
export const FORMAT_NEEDS_SYNTAX = 'Fix the syntax problem to format.';

const INDENT = '  ';

/** What the creator may ask of the JSON pane: to show a line of the file. */
export interface JsonPaneHandle {
  /** Puts the caret on a 1-based line, selects it and brings it into view. */
  goToLine: (line: number) => void;
  /** Brings a 1-based line into view and leaves the caret and the focus where they are. */
  showLine: (line: number) => void;
  /** Puts the caret at a 0-based offset once the text in hand is drawn, when the field holds the focus. */
  caretTo: (offset: number) => void;
}

/** The text the JSON pane shows, its last check and where a change of the text goes. */
export interface JsonPaneProps {
  /** The scenario file's text. */
  text: string;
  /** Takes a change of the text. */
  onChange: (text: string) => void;
  /** The last check of the text: its problems, its size and whether it parses. */
  check: ScenarioCheck;
  /** Below 600 px the foot row keeps the caret's place and folds the rest under More. */
  phone: boolean;
  /** The lines of the form's field in hand, first to last: banded, with the accent's rule in the gutter. */
  tied?: { from: number; to: number } | null;
  /** Says where the caret stands as a 0-based offset while the field holds the focus, and `null` when it leaves. */
  onCaret?: (offset: number | null) => void;
  /** The pane takes the height its column gives it and scrolls inside itself; otherwise it keeps a height of its own. */
  fill?: boolean;
}

/** A line of JSON as drawn: its keys in the quiet tone, and a wavy line under a value at fault. */
const DrawnLine = React.memo(function DrawnLine({ text, mark }: { text: string; mark: string }): JSX.Element {
  const [from, to] = mark ? mark.split(':').map(Number) : [-1, -1];
  const parts: Array<{ text: string; key: boolean; fault: boolean }> = [];
  const push = (start: number, end: number, key: boolean) => {
    if (end <= start) return;
    // A value at fault is cut out of its part so the wavy line stands under it alone.
    const cuts = [start, ...(from > start && from < end ? [from] : []), ...(to > start && to < end ? [to] : []), end];
    for (let n = 0; n < cuts.length - 1; n += 1) {
      const fault = from >= 0 && cuts[n] >= from && cuts[n + 1] <= to;
      parts.push({ text: text.slice(cuts[n], cuts[n + 1]), key, fault });
    }
  };
  // A key is a string that a colon follows: found in one pass over the line.
  let at = 0;
  let i = 0;
  while (i < text.length) {
    if (text[i] !== '"') {
      i += 1;
      continue;
    }
    let j = i + 1;
    while (j < text.length && text[j] !== '"') j += text[j] === '\\' ? 2 : 1;
    const end = Math.min(j + 1, text.length);
    let k = end;
    while (k < text.length && (text[k] === ' ' || text[k] === '\t')) k += 1;
    if (text[k] === ':') {
      push(at, i, false);
      push(i, end, true);
      at = end;
    }
    i = end;
  }
  push(at, text.length, false);
  return (
    <>
      {parts.map((part, index) => (
        <span key={index} className={part.key ? styles.key : undefined} data-fault={part.fault || undefined}>{part.text}</span>
      ))}
      {text === '' && '​'}
    </>
  );
});

/** The JSON pane: the code field, and its foot row. */
export const JsonPane = React.forwardRef<JsonPaneHandle, JsonPaneProps>(function JsonPane({ text, onChange, check, phone, tied, onCaret, fill }, ref) {
  const field = React.useRef<HTMLTextAreaElement>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const [caret, setCaret] = React.useState<TextPlace>({ line: 1, column: 1 });
  const [focused, setFocused] = React.useState(false);
  const [told, setTold] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [moreOpen, setMoreOpen] = React.useState(false);
  const online = useOnline();
  // Escape arms the next Tab to leave the field in place of indenting.
  const leaving = React.useRef(false);
  const moreKey = React.useRef<HTMLButtonElement>(null);
  const moreMenu = React.useRef<HTMLDivElement>(null);
  const id = React.useId();

  const lines = React.useMemo(() => text.split('\n'), [text]);
  const faults = React.useMemo(() => {
    const byLine = new Map<number, string>();
    for (const problem of check.problems) {
      if (problem.kind === 'size') continue;
      const mark = problem.mark ? `${problem.mark.from}:${problem.mark.to}` : '';
      if (!byLine.get(problem.line)) byLine.set(problem.line, mark);
    }
    return byLine;
  }, [check.problems]);
  const parses = !check.syntax;
  const tooLarge = check.bytes > SCENARIO_MAX_BYTES;

  const readCaret = React.useCallback(() => {
    const area = field.current;
    if (!area) return;
    setCaret(placeOfOffset(area.value, area.selectionStart));
    if (document.activeElement === area) onCaret?.(area.selectionStart);
  }, [onCaret]);

  const showLine = React.useCallback((line: number) => {
    const row = scroller.current?.querySelector<HTMLElement>(`[data-line="${line}"]`);
    const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    row?.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' });
  }, []);

  React.useImperativeHandle(ref, () => ({
    goToLine(line: number) {
      const area = field.current;
      if (!area) return;
      const value = area.value;
      let start = 0;
      for (let n = 1; n < line; n += 1) {
        const next = value.indexOf('\n', start);
        if (next < 0) break;
        start = next + 1;
      }
      const end = value.indexOf('\n', start);
      area.focus({ preventScroll: true });
      area.setSelectionRange(start, end < 0 ? value.length : end);
      setCaret(placeOfOffset(value, start));
      onCaret?.(start);
      showLine(line);
    },
    showLine,
    caretTo(offset: number) {
      window.requestAnimationFrame(() => {
        const area = field.current;
        if (!area || document.activeElement !== area) return;
        const at = Math.min(offset, area.value.length);
        area.setSelectionRange(at, at);
        const place = placeOfOffset(area.value, at);
        setCaret(place);
        onCaret?.(at);
        showLine(place.line);
      });
    },
  }), [showLine, onCaret]);

  /** Replaces the selection through the browser's own editing, so undo holds it; falls back to a plain change. */
  const insert = (area: HTMLTextAreaElement, start: number, end: number, replacement: string, select: [number, number]) => {
    area.setSelectionRange(start, end);
    const done = typeof document.execCommand === 'function' && document.execCommand('insertText', false, replacement);
    if (!done) {
      area.setRangeText(replacement, start, end, 'end');
      onChange(area.value);
    }
    area.setSelectionRange(select[0], select[1]);
    readCaret();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      leaving.current = true;
      return;
    }
    if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) {
      if (event.key !== 'Shift') leaving.current = false;
      return;
    }
    if (leaving.current) {
      // Escape, then Tab: the browser moves the focus on.
      leaving.current = false;
      return;
    }
    event.preventDefault();
    const area = event.currentTarget;
    const { selectionStart: start, selectionEnd: end, value } = area;
    // The first line's start: the text's start when the selection starts there.
    const firstLine = start === 0 ? 0 : value.lastIndexOf('\n', start - 1) + 1;
    if (start === end && !event.shiftKey) {
      insert(area, start, end, INDENT, [start + INDENT.length, start + INDENT.length]);
      return;
    }
    // Every line the selection touches moves in or out by two spaces.
    const lastBreak = value.indexOf('\n', Math.max(end - 1, start));
    const block = value.slice(firstLine, lastBreak < 0 ? value.length : lastBreak);
    const moved = block.split('\n').map(line => (event.shiftKey ? line.replace(/^ {1,2}/, '') : INDENT + line));
    const next = moved.join('\n');
    if (next === block) return;
    const firstShift = moved[0].length - block.split('\n')[0].length;
    insert(area, firstLine, firstLine + block.length, next, [Math.max(firstLine, start + firstShift), end + (next.length - block.length)]);
  };

  const format = () => {
    const area = field.current;
    if (!area || !parses) return;
    const before = readJson(area.value);
    if (!before.ok) return;
    const formatted = formatJson(area.value);
    if (formatted === null || formatted === area.value) return;
    // The caret keeps its value: it goes to the same part of the formatted text.
    const path = pathAt(before.places, area.selectionStart);
    const after = readJson(formatted);
    const place = after.ok ? after.places.get(path) : undefined;
    area.focus({ preventScroll: true });
    insert(area, 0, area.value.length, formatted, [place?.start ?? 0, place?.start ?? 0]);
    if (place) showLine(place.line);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // A browser that refuses the clipboard leaves the text to select and copy by hand.
      field.current?.focus();
      field.current?.select();
    }
  };

  // More, on a phone: closes by Escape, by a press outside and by a choice.
  React.useEffect(() => {
    if (!moreOpen) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        moreKey.current?.focus();
      } else if (moreMenu.current?.contains(event.target as Node) || moreKey.current?.contains(event.target as Node)) {
        return;
      }
      setMoreOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [moreOpen]);
  React.useEffect(() => {
    if (!phone) setMoreOpen(false);
  }, [phone]);

  const size = `${sizeWords(check.bytes)} of ${sizeWords(SCENARIO_MAX_BYTES)}`;
  const place = check.syntax
    ? `Syntax problem at line ${check.syntax.line}, column ${check.syntax.column}`
    : `Line ${caret.line.toLocaleString('en-US')}, column ${caret.column.toLocaleString('en-US')}`;
  const sizeLine = (
    <span className={styles.size} data-over={tooLarge || undefined}>
      {tooLarge && <span aria-hidden="true" className={styles.glyph}>⚠ </span>}
      {size}
    </span>
  );
  const formatKey = (menu: boolean) => (
    <button
      type="button"
      role={menu ? 'menuitem' : undefined}
      className={styles.footKey}
      aria-disabled={!parses}
      aria-describedby={!parses ? `${id}-format-note` : undefined}
      onClick={() => {
        if (!parses) return;
        setMoreOpen(false);
        format();
      }}
    >
      Format
    </button>
  );
  const copyKey = (menu: boolean) => (
    <button
      type="button"
      role={menu ? 'menuitem' : undefined}
      className={styles.footKey}
      onClick={() => {
        void copy();
        if (menu) setMoreOpen(false);
      }}
    >
      {copied && !menu ? 'Copied' : 'Copy'}
    </button>
  );

  // The scenario file reference, in a new tab: the last stop of the foot row, inside More on a phone.
  const referenceKey = (menu: boolean) => (online ? (
    <a
      role={menu ? 'menuitem' : undefined}
      className={styles.footLink}
      href={SCENARIO_REFERENCE}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Scenario file reference, opens in a new tab"
      onClick={() => setMoreOpen(false)}
    >
      Scenario file reference
    </a>
  ) : (
    <span className={styles.footLink} role={menu ? 'menuitem' : undefined} aria-disabled="true">
      Scenario file reference <span className={styles.formatNote}>Opens when you are back online.</span>
    </span>
  ));

  return (
    <div
      className={styles.pane}
      data-testid="json-pane"
      data-fill={fill || undefined}
      data-focused={focused || undefined}
      style={{ '--digits': String(lines.length).length } as React.CSSProperties}
    >
      <div className={styles.scroller} ref={scroller}>
        <div className={styles.sheet}>
          <div className={styles.drawn} aria-hidden="true" data-drawn>
            {lines.map((line, index) => {
              const number = index + 1;
              const fault = faults.get(number);
              return (
                <div
                  key={number}
                  className={styles.line}
                  data-line={number}
                  data-in-hand={(focused && caret.line === number) || undefined}
                  data-tied={(tied && number >= tied.from && number <= tied.to) || undefined}
                  data-fault={fault !== undefined || undefined}
                >
                  <span className={styles.gutter}>
                    {fault !== undefined && <span className={styles.glyph}>⚠</span>}
                    <span className={styles.number}>{number}</span>
                  </span>
                  <span className={styles.code}><DrawnLine text={line} mark={fault ?? ''} /></span>
                </div>
              );
            })}
          </div>
          <textarea
            ref={field}
            id={`${id}-field`}
            className={styles.field}
            value={text}
            wrap="soft"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            translate="no"
            aria-label="Scenario as JSON"
            aria-describedby={`${id}-leave ${id}-problems`}
            aria-invalid={check.problems.length > 0}
            onChange={(event) => {
              onChange(event.target.value);
              setCaret(placeOfOffset(event.target.value, event.target.selectionStart));
            }}
            onSelect={readCaret}
            onKeyUp={readCaret}
            onClick={readCaret}
            onKeyDown={onKeyDown}
            onFocus={() => {
              setFocused(true);
              setTold(true);
              readCaret();
            }}
            onBlur={() => {
              setFocused(false);
              leaving.current = false;
              onCaret?.(null);
            }}
          />
        </div>
      </div>
      <p id={`${id}-leave`} className={styles.leave} data-shown={told || undefined}>{LEAVE_JSON}</p>
      <span id={`${id}-problems`} hidden>
        {check.problems.length === 0 ? 'No problems' : `${check.problems.length} ${check.problems.length === 1 ? 'problem' : 'problems'}`}
      </span>
      <div className={styles.foot} data-testid="json-foot">
        <span className={styles.place} data-syntax={!!check.syntax || undefined}>
          {check.syntax && <span aria-hidden="true" className={styles.glyph}>⚠ </span>}
          {place}
        </span>
        {!phone && sizeLine}
        {!phone && (
          <span className={styles.footKeys}>
            {!parses && <span id={`${id}-format-note`} className={styles.formatNote}>{FORMAT_NEEDS_SYNTAX}</span>}
            {formatKey(false)}
            {copyKey(false)}
            {referenceKey(false)}
          </span>
        )}
        {phone && (
          <span className={styles.footKeys}>
            <button
              type="button"
              ref={moreKey}
              className={styles.footKey}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-controls={`${id}-more`}
              onClick={() => setMoreOpen(open => !open)}
            >
              {copied ? 'Copied' : 'More'}
            </button>
            {moreOpen && (
              <div id={`${id}-more`} ref={moreMenu} role="menu" aria-label="More for the JSON" className={styles.more}>
                <p className={styles.moreLine}>{sizeLine}</p>
                {!parses && <p id={`${id}-format-note`} className={styles.moreLine}>{FORMAT_NEEDS_SYNTAX}</p>}
                {formatKey(true)}
                {copyKey(true)}
                {referenceKey(true)}
              </div>
            )}
          </span>
        )}
        <span role="status" aria-live="polite" className="sr-only">{copied ? 'Copied' : ''}</span>
      </div>
    </div>
  );
});
