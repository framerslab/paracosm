/**
 * A turn's sources and forged tools as keys on a colony's field. They are one
 * Tab stop, the arrow keys moving between them in the order they came. Focus
 * or a pointer on one opens its card and lights its line in the trace; a press
 * pins the card.
 *
 * @module paracosm/dashboard/viz/grid/FieldMarks
 */
import { useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import type { GridPosition } from '../viz-types';
import { MARK_SIZE, type FieldMark } from './fieldMarks';
import styles from './Field.module.scss';

/** A mark's drawing: a framed tile for a tool, struck through when the judge turned it down, and a page for a source. */
export function MarkGlyph({ kind, rejected = false, size = MARK_SIZE }: { kind: FieldMark['kind'] | 'decision'; rejected?: boolean; size?: number }) {
  return (
    <svg className={styles.glyph} data-kind={kind} data-rejected={rejected || undefined} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {kind === 'tool' && <>
        <rect className={styles.plate} x="2" y="2" width="20" height="20" />
        {rejected ? <path className={styles.cross} d="M8 8l8 8M16 8l-8 8" /> : <rect className={styles.core} x="7.5" y="7.5" width="9" height="9" />}
      </>}
      {kind === 'source' && <>
        <path className={styles.plate} d="M4.5 2.5h10.5l4.5 4.5v14.5h-15z" />
        <path className={styles.lines} d="M8 10.5h8M8 14h8M8 17.5h5" />
      </>}
      {kind === 'decision' && <path className={styles.lines} d="M12 3v18M7 21h10M4.5 7h15M4.5 7l-2.5 6.5h5zM19.5 7l-2.5 6.5h5z" />}
    </svg>
  );
}

interface FieldMarksProps {
  marks: readonly FieldMark[];
  places: ReadonlyMap<string, GridPosition>;
  /** The group's name: whose sources and tools these are. */
  name: string;
  /** The marks lit by their line in the trace or by a pinned card. */
  lit: ReadonlySet<string>;
  onPoint: (id: string | null) => void;
  onPin: (id: string, opener: HTMLElement, byKeyboard: boolean) => void;
}

export function FieldMarks({ marks, places, name, lit, onPoint, onPin }: FieldMarksProps) {
  const group = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState<string | null>(null);
  if (marks.length === 0) return null;
  const at = marks.some(mark => mark.id === stop) ? stop : marks[0].id;

  function move(event: KeyboardEvent<HTMLDivElement>) {
    const keys = Array.from(group.current?.querySelectorAll<HTMLButtonElement>('[data-trace-mark]') ?? []);
    const from = keys.indexOf(document.activeElement as HTMLButtonElement);
    if (from < 0) return;
    const to = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (from + 1) % keys.length
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (from + keys.length - 1) % keys.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? keys.length - 1 : -1;
    if (to < 0) return;
    event.preventDefault();
    keys[to].focus();
  }

  return (
    <div ref={group} role="group" aria-label={name} className={styles.marks} onKeyDown={move}>
      {marks.map(mark => {
        const place = places.get(mark.id);
        if (!place) return null;
        return (
          <button
            key={mark.id}
            type="button"
            className={styles.mark}
            data-trace-mark={mark.id}
            data-kind={mark.kind}
            data-verdict={mark.kind === 'tool' ? (mark.rejected ? 'rejected' : 'approved') : undefined}
            data-lit={lit.has(mark.id) || undefined}
            aria-label={mark.label}
            tabIndex={mark.id === at ? 0 : -1}
            style={{ '--mark-x': `${place.x}px`, '--mark-y': `${place.y}px` } as CSSProperties}
            // Focus given back by a closed card after a press opens no card: the pointer says where the reader is.
            onFocus={event => { setStop(mark.id); if (event.currentTarget.matches(':focus-visible')) onPoint(mark.id); }}
            onBlur={() => onPoint(null)}
            onPointerEnter={event => { if (event.pointerType !== 'touch') onPoint(mark.id); }}
            onPointerLeave={event => { if (event.pointerType !== 'touch') onPoint(null); }}
            onClick={event => onPin(mark.id, event.currentTarget, event.detail === 0)}
          >
            <MarkGlyph kind={mark.kind} rejected={mark.rejected} />
          </button>
        );
      })}
    </div>
  );
}
