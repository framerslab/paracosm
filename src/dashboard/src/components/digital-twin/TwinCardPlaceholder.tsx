import { Placeholder } from '../shared/Loading';
import styles from './InterventionDemoCard.module.scss';
import own from './TwinCardPlaceholder.module.scss';
import { TWIN_CARD_ASIDE, TWIN_CARD_COPY, TWIN_CARD_TITLE, TWIN_EXAMPLES } from './twinCardWords';

/**
 * The digital twin card while its code loads: its heading and what it does, in
 * the card's own classes, with blocks for the row of examples and for the two
 * columns of the form. It reads nothing of the browser, so the build can write
 * it into the page the server sends (src/shell/frames.tsx).
 */
export function TwinCardPlaceholder() {
  return (
    <div className={styles.screen}>
      <div className={styles.card}>
        <div className={styles.heading}>
          <h2 className={styles.title}>{TWIN_CARD_TITLE}</h2>
          <span className={styles.eyebrow}>{TWIN_CARD_ASIDE}</span>
        </div>
        <p className={styles.copy}>{TWIN_CARD_COPY}</p>
        <div className={styles.presetRow}>
          <span className={styles.presetLabel}>{TWIN_EXAMPLES}</span>
          <Placeholder className={own.examples} />
        </div>
        <div className={styles.formGrid}>
          <Placeholder className={own.fields} />
          <Placeholder className={own.fields} />
        </div>
      </div>
    </div>
  );
}
