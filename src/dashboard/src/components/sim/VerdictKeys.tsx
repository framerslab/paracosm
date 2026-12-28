/**
 * The keys at the end of a run, in one row: the verdict's own, with the two
 * that go on from it. Change one thing and run it again opens Run on the
 * leaders of the run watched, and starts nothing. Share this run copies the
 * address that plays the run on Watch for anyone, and shows it in a field, so
 * a browser that refuses the clipboard leaves it there to copy.
 *
 * @module paracosm/dashboard/sim/VerdictKeys
 */
import { useRef, type ReactNode } from 'react';
import { useShareLink } from '../../hooks/useShareLink';
import { OneRowScroller } from '../shared/OneRowScroller';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import styles from './PairVerdict.module.scss';

/** What a verdict's keys do next, as the page gives them. */
export interface VerdictNext {
  /** Opens Run on the leaders of the run on screen. */
  onChangeOne: () => void;
  /** The address that plays this run on Watch; null for a run the server did not keep, which has no Share key. */
  shareUrl: string | null;
}

/** The row's own parts around the two keys. */
export interface VerdictKeysProps extends VerdictNext {
  /** The verdict's own keys: those before the two, and those after. */
  before?: ReactNode;
  after?: ReactNode;
  /** What stands under the row, such as what became of a copy. */
  children?: ReactNode;
  /** A class for the holder, where the keys stand outside a pair's verdict. */
  className?: string;
}

/** One row of keys at every width: past its room the row scrolls sideways with an arrow key at each end. */
export function VerdictKeys({ onChangeOne, shareUrl, before, after, children, className }: VerdictKeysProps) {
  const { shared, share, clear } = useShareLink();
  const shareKey = useRef<HTMLButtonElement>(null);
  return (
    <div className={[styles.actions, className].filter(Boolean).join(' ')}>
      <OneRowScroller label="verdict actions" className={styles.keys} rowClassName={styles.keyRow}>
        {before}
        <button type="button" className={styles.copyKey} onClick={onChangeOne}>Change one thing and run it again</button>
        {shareUrl && <button ref={shareKey} type="button" className={styles.copyKey} onClick={() => share(shareUrl)}>Share this run</button>}
        {after}
      </OneRowScroller>
      {shared && <ShareLinkNote shared={shared} onClose={() => {
        clear();
        shareKey.current?.focus();
      }} />}
      {children}
    </div>
  );
}
