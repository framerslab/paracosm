import { Placeholder, PlaceholderLine } from '../shared/Loading';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import styles from './ReportView.module.scss';
import own from './ReportsPlaceholder.module.scss';

/**
 * Reports' placeholder: the report's column with its head (title, run line,
 * the row of keys) and the verdict section, and from the desktop width the
 * contents rail beside it, drawn with the report's own layout classes so
 * each block sits where its content lands. Each box carries
 * `data-placeholder-box` with the name of the content box that replaces it.
 */
export function ReportsPlaceholder() {
  const desktop = useMediaQuery('(width >= 1024px)');
  return (
    <div className={`reports-layout ${styles.layout}`}>
      <div className={`reports-content ${styles.scroll}`} data-placeholder-box="report">
        <div className={styles.reportHead}>
          <h1 data-placeholder-box="report-title"><PlaceholderLine width="16rem" /></h1>
          <p className={styles.runLine}><PlaceholderLine width="60%" /></p>
          <div className={styles.reportActions}>
            <Placeholder className={own.download} />
            <Placeholder className={own.key} />
          </div>
        </div>
        <section className={styles.reportSection}>
          <h2><PlaceholderLine width="6rem" /></h2>
          <Placeholder className={own.panel} />
        </section>
      </div>
      {desktop && (
        <div className={styles.rail} data-placeholder-box="report-rail">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className={own.link}><PlaceholderLine width={index % 2 ? '60%' : '75%'} /></div>
          ))}
        </div>
      )}
    </div>
  );
}
