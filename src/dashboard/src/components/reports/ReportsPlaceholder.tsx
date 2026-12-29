import { Placeholder, PlaceholderLine } from '../shared/Loading';
import resultStyles from '../result/RunResultView.module.scss';
import gridStyles from '../sim/WatchGridPanels.module.scss';
import watchStyles from '../sim/WatchPlaceholder.module.scss';
import styles from './ReportView.module.scss';
import own from './ReportsPlaceholder.module.scss';

/**
 * Reports' placeholder: the row of the report's parts, and its first screen
 * as a finished run opens on it, drawn with the report's own layout classes
 * so each block sits where its content lands. Each box carries
 * `data-placeholder-box` with the name of the content box that replaces it.
 */
export function ReportsPlaceholder() {
  return (
    <div className={`reports-layout ${styles.layout}`}>
      <div className={styles.words} data-placeholder-box="report-words">
        <div className={own.words}>
          {Array.from({ length: 7 }, (_, index) => <PlaceholderLine key={index} width={index % 2 ? '4.5rem' : '3.5rem'} />)}
        </div>
      </div>
      <div className={`reports-content ${styles.scroll}`} data-placeholder-box="report">
        <div className={resultStyles.root}>
          <div className={`${resultStyles.result} ${styles.result}`} data-scored>
            <div className={resultStyles.head}>
              <div className={resultStyles.titleRow}>
                <div className={resultStyles.title} data-placeholder-box="report-title"><PlaceholderLine width="70%" /></div>
                <div className={styles.keys}><Placeholder className={own.shareKey} /><Placeholder className={own.downloadKey} /></div>
              </div>
              <div className={`${resultStyles.why} ${watchStyles.why}`}><div>
                <PlaceholderLine width="96%" />
                <PlaceholderLine width="64%" />
              </div></div>
            </div>
            <div className={resultStyles.chart}><div className={watchStyles.chart}><PlaceholderLine width="9rem" /><Placeholder fill /></div></div>
            <div className={resultStyles.scores}><div className={watchStyles.scores}><PlaceholderLine width="14rem" /><Placeholder fill /></div></div>
            <div className={resultStyles.colonies}>
              <div className={gridStyles.pair} data-layout="result">
                {[1, 2].map(place => (
                  <div key={place} className={gridStyles.column}>
                    <div className={gridStyles.panel}>
                      <div className={gridStyles.resultHead}><PlaceholderLine width="9rem" /></div>
                      <div className={watchStyles.field}><Placeholder fill /></div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <Placeholder className={own.bar} />
    </div>
  );
}
