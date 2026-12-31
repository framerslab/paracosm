/**
 * Start's band while the run, or the day's free runs, are on their way: the
 * key's place with bars for its two lines, the run line with no turn marked
 * on it and a bar for its end word, and bars in place of the notice. Nothing
 * is said of the free runs, nor of how long the run is or how it ends.
 * {@link StartWaiting} is the whole bar for the Run tab's placeholder,
 * one layout a width by the stylesheet alone; the band itself draws the key
 * with {@link StartWords}. Pure.
 *
 * @module paracosm/dashboard/quickstart/first-screen/StartWaiting
 */
import { WordShape } from '../../shared/WordShape';
import { RunLine } from './RunLine';
import { NBSP, START, noticeAfter, noticeCount, startSecondLine } from './words';
import own from './RunPlaceholder.module.scss';
import styles from './StartBand.module.scss';

/** The turns of the run the key's bars are as long as. */
const TURNS = 6;
/** The day's count as the hosted demo says it, for the length of its bars. */
export const WAITING_COUNT = noticeCount({ remaining: 3, limit: 3, resetTime: `12:00${NBSP}AM${NBSP}UTC` });

/** The key's two lines: Start, and how long the run is. */
export function StartWords() {
  return (
    <>
      <span className={styles.first}><WordShape words={START} /></span>
      <span className={styles.second}><WordShape words={startSecondLine({ who: 'host', size: 2, turns: TURNS, minutes: 3.5 })} /></span>
    </>
  );
}

/** The day's count, and what comes after it where the tab says that to every visitor. */
function NoticeLines({ after }: { after: boolean }) {
  return (
    <>
      <p><WordShape words={WAITING_COUNT} /></p>
      {after && <p><WordShape words={noticeAfter(true)} /></p>}
    </>
  );
}

/**
 * The bar at the foot of the view, as it is held there when the page opens.
 * `beside` is the plain key next to Start, where the tab has one. `waitsFor` is
 * what Start will most likely ask for first, which then stands over the keys in
 * place of the notice: a bar has its length.
 */
export function StartWaiting({ beside, waitsFor }: { beside?: string; waitsFor?: string }) {
  const runLine = <RunLine turns={null} end={null} outline />;
  const notice = waitsFor === undefined && <NoticeLines after={!beside} />;
  return (
    <div className={beside ? `${styles.band} ${styles.twoKeys}` : styles.band}>
      <span className={styles.place} />
      <div className={`${styles.bar} ${own.bar}`} data-stuck="true" data-placeholder-box="run-start">
        {waitsFor !== undefined
          ? <p className={styles.waitsFor}><WordShape words={waitsFor} /></p>
          : <div className={`${styles.lines} ${styles.over} ${own.linesOver}`}>{notice}</div>}
        <div className={styles.row}>
          <span className={styles.key} aria-disabled="true" data-placeholder-box="run-start-key"><StartWords /></span>
          {beside && <button type="button" className={styles.besideKey} tabIndex={-1} aria-disabled="true">{beside}</button>}
          <div className={beside ? `${own.lineInRow} ${own.afterTwoKeys}` : own.lineInRow}>{runLine}</div>
          <div className={`${styles.beside} ${own.besideKey}`}>
            {runLine}
            {notice && <div className={styles.lines}>{notice}</div>}
          </div>
          <div className={`${styles.side} ${own.side}`}>{notice && <div className={styles.lines}>{notice}</div>}</div>
        </div>
      </div>
    </div>
  );
}
