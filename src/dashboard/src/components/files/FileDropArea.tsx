import * as React from 'react';
import { hasFilesDragPayload } from '../../hooks/useDashboardDropZone.helpers.js';
import { readJson } from '../studio/creator/jsonLines.js';
import { CHOOSE_A_FILE } from '../studio/startWords.js';
import styles from './FileDropArea.module.scss';

type FileStatus =
  | { kind: 'reading'; filename: string }
  | { kind: 'refused'; reason: string };

interface FileDropAreaProps {
  /** The heading of the place a file is dropped on. */
  heading: string;
  /** One line under the heading on what the place is for. */
  lead: string;
  onPick?: (opener?: HTMLButtonElement) => () => boolean;
  /** Opens a file's parsed JSON; answers a sentence when it refuses the file. `text` is the file as read. */
  onOpen: (value: unknown, file: File, text: string) => string | void | Promise<string | void>;
  message?: string;
  note?: string;
  /** What stands under the heading's row: the lists a file is dropped over. */
  children?: React.ReactNode;
}

/**
 * The place a JSON file is opened from: a heading with Choose a file in its
 * row, a line that says what is being read or why a file was refused, and
 * whatever stands under them. The whole of it takes a dropped file.
 */
export function FileDropArea({ heading, lead, onPick, onOpen, message, note, children }: FileDropAreaProps): JSX.Element {
  const input = React.useRef<HTMLInputElement>(null);
  const chooseButton = React.useRef<HTMLButtonElement>(null);
  const busy = React.useRef(false);
  const [status, setStatus] = React.useState<FileStatus>();
  const [dragging, setDragging] = React.useState(false);
  const reading = status?.kind === 'reading';
  const refused = status?.kind === 'refused';

  async function open(file: File, opener?: HTMLButtonElement) {
    if (busy.current) return;
    const isCurrent = onPick?.(opener);
    busy.current = true;
    setStatus({ kind: 'reading', filename: file.name });
    try {
      const text = await file.text();
      if (isCurrent && !isCurrent()) {
        setStatus(undefined);
        return;
      }
      let value: unknown;
      try {
        value = JSON.parse(text);
      } catch {
        // Text that is not JSON is refused by the line and column of its first fault.
        const read = readJson(text);
        const at = read.ok ? { line: 1, column: 1 } : read;
        setStatus({ kind: 'refused', reason: `${file.name} is not JSON: line ${at.line}, column ${at.column}.` });
        return;
      }
      const reason = await onOpen(value, file, text);
      setStatus(reason ? { kind: 'refused', reason } : undefined);
    } catch {
      setStatus({ kind: 'refused', reason: `${file.name} could not be read.` });
    } finally {
      busy.current = false;
    }
  }

  return (
    <section
      aria-label="Open a file"
      className={styles.area}
      data-paracosm-local-dropzone
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        if (!hasFilesDragPayload(event.dataTransfer)) return;
        event.preventDefault();
        setDragging(!busy.current);
      }}
      onDragLeave={(event) => {
        if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
          setDragging(false);
        }
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) void open(file);
      }}
    >
      <div className={styles.headRow}>
        <h2 className={styles.heading}>{heading}</h2>
        <button ref={chooseButton} type="button" className={styles.choose} disabled={reading} onClick={() => input.current?.click()}>
          {refused ? 'Choose another file' : CHOOSE_A_FILE}
        </button>
        <input
          ref={input}
          type="file"
          accept=".json"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void open(file, chooseButton.current ?? undefined);
          }}
        />
      </div>
      <p className={styles.lead}>{lead}</p>
      <div role="status" aria-live="polite" aria-atomic="true" className={styles.status}>
        {reading && `Reading ${status.filename}…`}
        {refused && <><span aria-hidden="true" className={styles.glyph}>⚠ </span>{status.reason}</>}
        {!status && message}
      </div>
      {note && <p className={styles.note}>{note}</p>}
      {children}
      {/* The sentence stands at the centre, over the tab, so nothing under it moves. */}
      <p className={styles.dropNote} role="status" aria-live="polite" data-shown={dragging || undefined}>
        {dragging && 'Drop to open.'}
      </p>
    </section>
  );
}
