/**
 * The Library's pager, under the list on one row: Previous, numbered keys
 * (the first, the last, the current and one each side, "…" between gaps),
 * Next, a Page field with Go, and "Page 7 of 52". On a list too narrow for
 * that row (beside an open run, or between a phone's width and about 800
 * px) the Page field, Go and "Page 7 of 52" take a line of their own under
 * Previous, the numbers and Next, which stay one row. On a phone, and on a
 * list narrower still, the numbered keys are dropped, never the arrows.
 * It is not drawn for one page.
 *
 * A number past the last page goes to the last and says so; zero, a
 * negative or a word goes to page 1 and says so.
 *
 * @module paracosm/dashboard/library/Pager
 */
import * as React from 'react';
import styles from './Pager.module.scss';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { offlineName } from './offline.js';

/**
 * The page keys to draw: the first, the last, the current and one each
 * side of it, in order, with null where pages are left out between two.
 *
 * @param page The current page, from 1.
 * @param count How many pages there are.
 */
export function pageKeys(page: number, count: number): Array<number | null> {
  const wanted = new Set([1, count, page - 1, page, page + 1].filter(n => n >= 1 && n <= count));
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: Array<number | null> = [];
  sorted.forEach((n, index) => {
    if (index > 0 && n - sorted[index - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}

/**
 * How much of the pager's row the list has room for: every key on one row,
 * the keys on one row and the jump on a line under them, or the phone's row
 * (arrows, "7 of 52").
 */
type Fit = 'full' | 'twoLines' | 'compact';

/**
 * The pager under the list. Not drawn for one page. Its keys stand on one
 * row at every width; the sentence a jump says ("There are 52 pages.
 * Showing page 52.") stands on a line of its own under them, so it never
 * widens the row.
 */
export function Pager({ page, count, total, pageSize, onPage, phone }: {
  page: number;
  count: number;
  total: number;
  pageSize: number;
  onPage: (page: number) => void;
  phone: boolean;
}) {
  const online = useOnline();
  const [typed, setTyped] = React.useState('');
  const [said, setSaid] = React.useState('');
  React.useEffect(() => { setSaid(`Page ${page} of ${count}, runs ${((page - 1) * pageSize + 1).toLocaleString()} to ${Math.min(page * pageSize, total).toLocaleString()}`); }, [page, count, pageSize, total]);
  const [note, setNote] = React.useState('');
  // A jump's sentence shows once its page has come; a later page change clears it.
  const pending = React.useRef('');
  React.useEffect(() => {
    setNote(pending.current);
    pending.current = '';
  }, [page]);
  // The row stays one row inside the list at every width: measured as the
  // list's width changes, it starts from every key and steps down until it
  // fits, before it is painted.
  const rowRef = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);
  const drawn = count > 1;
  React.useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(row.clientWidth));
    observer.observe(row);
    return () => observer.disconnect();
  }, [drawn]);
  // A fit holds for the room it was measured in; a new width, page or count
  // draws every key again and measures from there.
  const room = `${width}:${page}:${count}:${phone}`;
  const [measured, setMeasured] = React.useState<{ room: string; fit: Fit }>({ room: '', fit: 'full' });
  const fit: Fit = measured.room === room ? measured.fit : 'full';
  React.useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || fit === 'compact' || row.scrollWidth <= row.clientWidth + 1) return;
    setMeasured({ room, fit: fit === 'full' ? 'twoLines' : 'compact' });
  }, [room, fit]);
  if (!drawn) return null;
  const compact = phone || fit === 'compact';
  const jump = () => {
    const raw = typed.trim();
    const n = /^\d+$/.test(raw) ? Number(raw) : Number.NaN;
    let target = n;
    let words = '';
    if (!(n >= 1)) {
      target = 1;
      words = 'Showing page 1.';
    } else if (n > count) {
      target = count;
      words = `There are ${count.toLocaleString()} pages. Showing page ${count.toLocaleString()}.`;
    }
    setTyped('');
    if (target === page) setNote(words);
    else {
      pending.current = words;
      onPage(target);
    }
  };
  return (
    <nav className={styles.box} aria-label="Pages">
      <div ref={rowRef} className={styles.pager} data-phone={compact ? 'true' : undefined} data-fit={phone ? 'compact' : fit}>
      <div className={styles.line}>
      <button type="button" className={styles.key} aria-label={!online ? offlineName('Previous page', online) : page <= 1 ? 'Previous page, inactive' : 'Previous page'}
        disabled={!online || page <= 1} onClick={() => onPage(page - 1)}>{compact ? '‹' : 'Previous'}</button>
      {!compact && (
        <ol className={styles.numbers}>
          {pageKeys(page, count).map((n, index) => (
            <li key={n ?? `gap-${index}`}>
              {n === null ? <span className={styles.gap} aria-hidden="true">…</span> : (
                <button type="button" className={styles.number} aria-current={n === page ? 'page' : undefined} disabled={!online}
                  aria-label={offlineName(`Page ${n}`, online)} onClick={() => onPage(n)}>{n.toLocaleString()}</button>
              )}
            </li>
          ))}
        </ol>
      )}
      <button type="button" className={styles.key} aria-label={!online ? offlineName('Next page', online) : page >= count ? 'Next page, inactive' : 'Next page'}
        disabled={!online || page >= count} onClick={() => onPage(page + 1)}>{compact ? '›' : 'Next'}</button>
      </div>
      <div className={styles.line}>
      <form className={styles.jump} onSubmit={event => { event.preventDefault(); jump(); }}>
        <label className={styles.fieldLabel}>
          <span className={compact ? styles.hidden : undefined}>Page</span>
          <input type="text" inputMode="numeric" aria-label={offlineName('Page number', online)} className={styles.field} disabled={!online}
            value={typed} onChange={event => setTyped(event.target.value)} />
        </label>
        <button type="submit" className={styles.key} disabled={!online} aria-label={online ? undefined : offlineName('Go', online)}>Go</button>
      </form>
      <span className={styles.where}>{compact ? `${page.toLocaleString()} of ${count.toLocaleString()}` : `Page ${page.toLocaleString()} of ${count.toLocaleString()}`}</span>
      </div>
      </div>
      {note && <p className={styles.note} role="status">{note}</p>}
      <span className={styles.hidden} role="status">{said}</span>
    </nav>
  );
}
