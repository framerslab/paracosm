/**
 * The keys at the end of a run, in one row: the verdict's own, with the two
 * that go on from it. Change one thing and run it again opens Run on the
 * leaders of the run watched, and starts nothing; where Run cannot open that
 * run's scenario, a line under the row says why. Share this run copies the
 * address that plays the run on Watch for anyone, and shows it in a field, so
 * a browser that refuses the clipboard leaves it there to copy.
 *
 * @module paracosm/dashboard/sim/VerdictKeys
 */
import { useRef, useState, type ReactNode } from 'react';
import { useShareLink } from '../../hooks/useShareLink';
import { OneRowScroller } from '../shared/OneRowScroller';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import styles from './PairVerdict.module.scss';

/** Why Run did not open on a run's scenario: this visitor cannot run it here, or the server did not answer. */
export type RunNotOpened = 'missing' | 'unreachable';

const NOT_OPENED: Record<RunNotOpened, string> = {
  missing: 'Run cannot open this run’s scenario. It is another visitor’s own, or the server has not kept it.',
  unreachable: 'The server did not answer. Try again.',
};

/** What a verdict's keys do next, as the page gives them. */
export interface VerdictNext {
  /** Opens Run on the leaders of the run on screen; answers why where it could not. */
  onChangeOne: () => Promise<RunNotOpened | null>;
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
  const [notOpened, setNotOpened] = useState<RunNotOpened | null>(null);
  const changeOne = async () => {
    setNotOpened(null);
    setNotOpened(await onChangeOne());
  };
  return (
    <div className={[styles.actions, className].filter(Boolean).join(' ')}>
      <OneRowScroller label="verdict actions" className={styles.keys} rowClassName={styles.keyRow}>
        {before}
        <button type="button" className={styles.copyKey} onClick={() => { void changeOne(); }}>Change one thing and run it again</button>
        {shareUrl && <button ref={shareKey} type="button" className={styles.copyKey} onClick={() => share(shareUrl)}>Share this run</button>}
        {after}
      </OneRowScroller>
      <p role="status" aria-label="Open Run result" data-type-role="quiet">{notOpened && NOT_OPENED[notOpened]}</p>
      {shared && <ShareLinkNote shared={shared} onClose={() => {
        clear();
        shareKey.current?.focus();
      }} />}
      {children}
    </div>
  );
}
