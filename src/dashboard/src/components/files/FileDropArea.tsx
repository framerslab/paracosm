import * as React from 'react';
import { hasFilesDragPayload } from '../../hooks/useDashboardDropZone.helpers.js';
import styles from './FileDropArea.module.scss';

const MAX_FILE_MB = 10;
const BYTES_PER_MB = 1024 * 1024;

type FileStatus =
  | { kind: 'reading'; filename: string }
  | { kind: 'refused'; reason: string };

interface FileDropAreaProps {
  instruction: string;
  fileKinds: ReadonlyArray<{ name: string; destination: string }>;
  onPick?: () => () => boolean;
  onOpen: (value: unknown, file: File) => string | void | Promise<string | void>;
  message?: string;
  note?: string;
}

/** A single picker and drop target for JSON files, with status and refusal feedback. */
export function FileDropArea({ instruction, fileKinds, onPick, onOpen, message, note }: FileDropAreaProps): JSX.Element {
  const input = React.useRef<HTMLInputElement>(null);
  const busy = React.useRef(false);
  const [status, setStatus] = React.useState<FileStatus>();
  const [dragging, setDragging] = React.useState(false);
  const reading = status?.kind === 'reading';
  const refused = status?.kind === 'refused';

  async function open(file: File) {
    if (busy.current) return;
    const isCurrent = onPick?.();
    if (file.size > MAX_FILE_MB * BYTES_PER_MB) {
      const size = Math.ceil(file.size / BYTES_PER_MB);
      setStatus({ kind: 'refused', reason: `This file is ${size} MB; the most is ${MAX_FILE_MB} MB.` });
      return;
    }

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
        setStatus({ kind: 'refused', reason: 'This file is not JSON.' });
        return;
      }
      const reason = await onOpen(value, file);
      setStatus(reason ? { kind: 'refused', reason } : undefined);
    } catch {
      setStatus({ kind: 'refused', reason: 'This file could not be read.' });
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
      <div className={styles.surface}>
        {!status && !message && (
          <p className={styles.instruction}>{dragging ? 'Drop to open' : instruction}</p>
        )}
        <div role="status" aria-live="polite" aria-atomic="true" className={styles.status}>
          {reading && `Reading ${status.filename}…`}
          {refused && <><span aria-hidden="true">⚠ </span>{status.reason}</>}
          {!status && message}
        </div>
        {reading && <p className={styles.steps}>Read · Check · Open</p>}
        <button type="button" className={styles.choose} disabled={reading} onClick={() => input.current?.click()}>
          {refused ? 'Choose another file' : 'Choose a file'}
        </button>
        {note && <p className={styles.steps}>{note}</p>}
        <input
          ref={input}
          type="file"
          accept=".json"
          hidden
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void open(file);
          }}
        />
      </div>
      <dl className={styles.kinds}>
        {fileKinds.map(({ name, destination }) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{destination}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
