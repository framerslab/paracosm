/**
 * The keys at the end of a run, in one row: its report, the conversation with
 * its people, and the two that go on from it. Change one thing and run it
 * again opens Run on the leaders of the run watched, and starts nothing; where
 * Run cannot open that run's scenario, a line under the row says why. Share
 * copies the address that plays the run on Watch for anyone, and shows it in a
 * field, so a browser that refuses the clipboard leaves it there to copy.
 *
 * @module paracosm/dashboard/sim/VerdictKeys
 */
import { useRef, useState } from 'react';
import { useShareLink } from '../../hooks/useShareLink';
import type { TalkKey } from '../chat/useTalkBeside';
import { OneRowScroller } from '../shared/OneRowScroller';
import { ShareLinkNote } from '../shared/ShareLinkNote';
import styles from './VerdictKeys.module.scss';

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
  /** Opens the run's report; the filled key, first in the row. Left out where the report's own page holds the row. */
  onReport?: () => void;
  /** The conversation beside the run; left out for a run with nobody to talk with. */
  talk?: TalkKey;
  /** A class for the holder, where the keys stand outside a pair's verdict. */
  className?: string;
}

/** One row of keys at every width: past its room the row scrolls sideways with an arrow key at each end. */
export function VerdictKeys({ onChangeOne, shareUrl, onReport, talk, className }: VerdictKeysProps) {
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
        {onReport && <button type="button" className={styles.solidKey} data-read-exception="primary-key-label" onClick={onReport}>Read the report</button>}
        {talk && <button type="button" className={styles.key} aria-expanded={talk.open} aria-controls="tabpanel-chat"
          onClick={event => talk.toggle(event.currentTarget)}>Talk with the people</button>}
        <button type="button" className={styles.key} onClick={() => { void changeOne(); }}>Change one thing and run it again</button>
        {shareUrl && <button ref={shareKey} type="button" className={styles.key} onClick={() => share(shareUrl)}>Share</button>}
      </OneRowScroller>
      <p role="status" aria-label="Open Run result" className={styles.status}>{notOpened && NOT_OPENED[notOpened]}</p>
      {shared && <ShareLinkNote shared={shared} onClose={() => {
        clear();
        shareKey.current?.focus();
      }} />}
    </div>
  );
}
