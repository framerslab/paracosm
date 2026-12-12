/**
 * Ground it: what Run's preparation reads besides the scenario's file. A
 * panel under the creator's keys, opened from More: a brief, a link, a web
 * search and the most searches it may run.
 */
import * as React from 'react';
import styles from './GroundIt.module.scss';
import { groundLine, mostSearchesWords, searchesTyped, type Grounding } from './grounding.js';

/** What Ground it shows and where its changes go. */
export interface GroundItProps {
  /** The panel's own id; the Brief field's is this with `-brief`. */
  id: string;
  grounding: Grounding;
  onChange: (grounding: Grounding) => void;
  onClose: () => void;
  /** The most searches the server runs for one preparation; null where it sets none. */
  most: number | null;
  /** True when the visitor's own key pays on the hosted demo. */
  ownKeyOnHosted: boolean;
  /** The day's count the host's searches share with its preparations, when the server says it. */
  free: { remaining: number; limit: number } | null;
}

/**
 * The Ground it panel: a brief, a link, Search the web and, with it on, the
 * most searches. It takes the focus as it opens. `most` caps the searches
 * where the server does, and the line at its foot says what the fields as
 * they stand will not do ({@link groundLine}).
 */
export function GroundIt({ id, grounding, onChange, onClose, most, ownKeyOnHosted, free }: GroundItProps): JSX.Element {
  const brief = React.useRef<HTMLTextAreaElement>(null);
  // The panel takes the focus as it opens: its fields follow More.
  React.useEffect(() => {
    brief.current?.focus();
  }, []);
  const set = (part: Partial<Grounding>) => onChange({ ...grounding, ...part });
  const searches = grounding.maxSearches === '' ? most ?? 5 : Number(grounding.maxSearches);
  const atMost = most !== null && searches >= most;
  const line = groundLine({ grounding, ownKeyOnHosted, free });
  const step = (by: number) => set({ maxSearches: searchesTyped(String(Math.max(0, searches + by)), most) });

  return (
    <section className={styles.ground} aria-labelledby={`${id}-title`}>
      <div className={styles.head}>
        <h3 id={`${id}-title`} className={styles.title}>Ground it</h3>
        <p className={styles.lead}>What Run's preparation reads besides the file.</p>
        <button type="button" className={styles.close} aria-label="Close Ground it" onClick={onClose}>
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div className={styles.fields}>
        <label className={styles.field}>
          <span>Brief</span>
          <textarea id={`${id}-brief`} ref={brief} rows={3} value={grounding.seedText} onChange={event => set({ seedText: event.target.value })} />
        </label>
        <label className={styles.field}>
          <span>Link</span>
          <input type="url" inputMode="url" value={grounding.seedUrl} placeholder="https://" onChange={event => set({ seedUrl: event.target.value })} />
        </label>
        <label className={styles.tick}>
          <input type="checkbox" checked={grounding.webSearch} onChange={event => set({ webSearch: event.target.checked })} />
          <span>Search the web</span>
        </label>
        {grounding.webSearch && (
          <div className={styles.field}>
            <label htmlFor={`${id}-searches`}>Searches</label>
            <div className={styles.stepper}>
              <button type="button" aria-label="Fewer searches" aria-disabled={searches <= 0} onClick={() => { if (searches > 0) step(-1); }}>
                <span aria-hidden="true">−</span>
              </button>
              <input
                id={`${id}-searches`}
                type="text"
                inputMode="numeric"
                value={grounding.maxSearches}
                aria-describedby={most === null ? undefined : `${id}-most`}
                onChange={event => set({ maxSearches: searchesTyped(event.target.value, most) })}
              />
              <button type="button" aria-label="More searches" aria-disabled={atMost} onClick={() => { if (!atMost) step(1); }}>
                <span aria-hidden="true">+</span>
              </button>
            </div>
            {most !== null && <p id={`${id}-most`} className={styles.hint}>{mostSearchesWords(most)}</p>}
          </div>
        )}
      </div>
      <p className={styles.line} role="status" aria-live="polite" data-testid="ground-line">{line}</p>
    </section>
  );
}
