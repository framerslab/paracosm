/**
 * The Library's placeholder: what stands from the tab's first frame until the
 * tab knows which page it is, a visitor's own list or a first visit's example
 * runs (libraryPage.ts). It holds what the two share, in the pages' own
 * layout: the heading, a list of runs three lines each, and from the width a
 * run opens beside the list, the rule between them and the open run. A search
 * field, a filter and a view switch are not in it, since a first visit has
 * none.
 *
 * An address can say more: one with a run open (`runId`) gives a narrow window
 * to that run alone, and the table view (`view=table`) takes the whole width.
 *
 * Pure: it reads nothing of the page, so the page can be sent with it drawn.
 * Each block that stands for a box of the page's carries
 * `data-placeholder-box` with that box's name.
 *
 * @module paracosm/dashboard/library/LibraryPlaceholder
 */
import { Placeholder, PlaceholderLine } from '../shared/Loading';
import tabStyles from './LibraryTab.module.scss';
import tableStyles from './RunTable.module.scss';
import panelStyles from './RunPanel.module.scss';
import styles from './LibraryPlaceholder.module.scss';
import { ColoniesPlaceholder } from './ColoniesPlaceholder';

/** The widths of an open run's first four keys: Watch, Reports, Compare, Copy link. */
const KEYS = ['4.5rem', '5rem', '5.5rem', '5.75rem'];

/** A run's three lines; the first run's second line wraps, as an example's does. */
function RunRow({ index }: { index: number }) {
  return (
    <tr className={`${tableStyles.row} ${tableStyles.placeholderRow}`} data-placeholder-box={`run-row-${index + 1}`}>
      <td className={tableStyles.listCell}>
        <div className={tableStyles.lineOne}><div className={tableStyles.runTitle}><PlaceholderLine width="15rem" /></div></div>
        <div className={tableStyles.lineTwo}>
          <PlaceholderLine width="86%" />
          {index === 0 && <PlaceholderLine width="4rem" className={styles.wrapped} />}
        </div>
        <div className={tableStyles.lineThree}><PlaceholderLine width="62%" /></div>
      </td>
    </tr>
  );
}

/** The open run beside the list: its title, its facts, its colonies, its verdict and its keys. */
function OpenRun() {
  return (
    <div className={panelStyles.panel} data-placeholder-box="run-panel">
      <div className={panelStyles.head}>
        <div className={panelStyles.title} data-placeholder-box="run-title"><PlaceholderLine width="58%" /></div>
        <div className={styles.close} />
      </div>
      <div className={panelStyles.facts}>
        <PlaceholderLine width="96%" />
        <PlaceholderLine width="44%" className={styles.wrapped} />
      </div>
      <div className={panelStyles.grids}><ColoniesPlaceholder /></div>
      <div className={panelStyles.outcome} data-placeholder-box="run-outcome"><PlaceholderLine width="34%" /></div>
      <div className={panelStyles.keys} data-placeholder-box="run-keys">
        {KEYS.map(width => <div key={width} className={styles.key} style={{ inlineSize: width }}><Placeholder fill /></div>)}
      </div>
      <div className={panelStyles.note}><PlaceholderLine width="36%" /></div>
    </div>
  );
}

/** What the Library opens on: its list, a run of it, or the table. */
export type LibraryOpens = 'list' | 'run' | 'table';

/** Which of them an address opens. */
export function libraryOpens(href: string): LibraryOpens {
  const query = new URL(href).searchParams;
  return query.get('runId') ? 'run' : query.get('view') === 'table' ? 'table' : 'list';
}

/** The Library before it knows which of its two pages it is. */
export function LibraryPlaceholder({ opens = 'list' }: { opens?: LibraryOpens }) {
  return (
    <div className={tabStyles.tab} data-waiting="" data-opens={opens}>
      <div className={tabStyles.header}><h2 className={tabStyles.title} data-placeholder-box="library-title">Library</h2></div>
      <div className={tabStyles.split}>
        <div className={tabStyles.listColumn}>
          <div className={tabStyles.sentence} data-placeholder-box="sentence">
            <PlaceholderLine width="98%" />
            <PlaceholderLine width="74%" className={styles.wrapped} />
            <div className={styles.phoneLine}><PlaceholderLine width="42%" className={styles.wrapped} /></div>
          </div>
          <div className={tableStyles.wrapper}>
            <table className={tableStyles.table} data-layout="list">
              <tbody>{[0, 1, 2].map(index => <RunRow key={index} index={index} />)}</tbody>
            </table>
          </div>
        </div>
        {opens !== 'table' && <OpenRun />}
      </div>
    </div>
  );
}
