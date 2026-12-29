/**
 * The figures of a run of three leaders or more: the two the report follows
 * drawn over the whole cohort's middle half, turn by turn, and every leader's
 * figures at the end in one table. The figures are the run's own scenario's.
 *
 * @module paracosm/dashboard/reports/LeaderFigures
 */
import { Fragment, useState, type FormEvent } from 'react';
import type { Cohort, CohortFigure } from '../result/cohort';
import { stretchesOf } from '../result/chartGeometry';
import { figureTitle, valueWords, type ResultNouns } from '../result/resultWords';
import { SIDES } from '../result/runResult';
import { SideMark } from '../result/SideMark';
import { AiWritten } from '../shared/AiWritten';
import { OneRowScroller } from '../shared/OneRowScroller';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import styles from './LeaderFigures.module.scss';

/** An axis label short enough to stand left of the chart whole, "1.2K" for 1,234. */
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const axisWords = (figure: CohortFigure, value: number): string => (figure.metric.format === 'percent' ? valueWords(value, figure.metric) : compact.format(value));

/** A figure's name, with the scenario's word for its people. */
const nameOf = (figure: CohortFigure, nouns: ResultNouns): string => (figure.metric.id === 'population' ? figureTitle(figure, nouns) : figure.label);

/** A value at a share of a sorted list, read between its two nearest items. */
function quantile(sorted: readonly number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const below = Math.floor(at);
  const above = Math.min(sorted.length - 1, below + 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below);
}

/** The leaders' figure at each turn: its middle and its middle half, and of how many leaders, those with none left out. */
export function cohortBand(figure: CohortFigure, turns: readonly number[]): Array<{ turn: number; low: number; middle: number; high: number; of: number }> {
  return turns.flatMap((turn, i) => {
    const values = figure.values.flatMap(line => line[i] ?? []).sort((x, y) => x - y);
    return values.length === 0 ? [] : [{ turn, low: quantile(values, 0.25), middle: quantile(values, 0.5), high: quantile(values, 0.75), of: values.length }];
  });
}

/** How far to each side a turn that stands alone is drawn, so that a band and a line of one turn still show. */
const ALONE = 6;

/** Where a leader ended on a figure: the last value they recorded. */
const endOf = (figure: CohortFigure, place: number): number | undefined => figure.values[place]?.findLast(value => value !== undefined);

function FigureChart({ figure, cohort, places, nouns }: { figure: CohortFigure; cohort: Cohort; places: readonly [number, number]; nouns: ResultNouns }) {
  const band = cohortBand(figure, cohort.turns);
  // A turn with nothing recorded breaks a line and the band: neither is drawn over it.
  const lines = places.map(place => stretchesOf(cohort.turns.map((turn, i) => {
    const value = figure.values[place]?.[i];
    return value === undefined ? undefined : { turn, value };
  })));
  const bands = stretchesOf(cohort.turns.map(turn => band.find(point => point.turn === turn)));
  const values = [...lines.flat(2).map(point => point.value), ...band.flatMap(point => [point.low, point.high])];
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const [firstTurn, lastTurn] = [cohort.turns[0], cohort.turns[cohort.turns.length - 1]];
  const chart = { left: 60, right: 306, top: 16, bottom: 150 };
  const x = (turn: number) => chart.left + (chart.right - chart.left) * (turn - firstTurn) / Math.max(1, lastTurn - firstTurn);
  const y = (value: number) => chart.bottom - (chart.bottom - chart.top) * (value - low) / (high - low || 1);
  /** The band's points across the chart, the two sides of one that has no neighbour. */
  const across = (stretch: ReturnType<typeof cohortBand>) => (stretch.length === 1
    ? [{ ...stretch[0], at: x(stretch[0].turn) - ALONE }, { ...stretch[0], at: x(stretch[0].turn) + ALONE }]
    : stretch.map(point => ({ ...point, at: x(point.turn) })));
  const ticks = [...new Set([firstTurn, Math.round((firstTurn + lastTurn) / 2), lastTurn])];
  const name = nameOf(figure, nouns);
  const last = band[band.length - 1];

  return (
    <figure className={styles.card} data-figure={figure.metric.id}>
      <figcaption>{name}</figcaption>
      <svg viewBox="0 0 320 192" role="img" aria-label={`${name} by turn`}>
        <path d={`M${chart.left} ${chart.bottom}H${chart.right}`} className={styles.base} />
        {[...new Set([low, (low + high) / 2, high])].map(value => (
          <text key={value} x={chart.left - 6} y={y(value)} textAnchor="end" dominantBaseline="central">{axisWords(figure, value)}</text>
        ))}
        {ticks.map(turn => <text key={turn} x={x(turn)} y={168} textAnchor="middle">{turn}</text>)}
        <text x={180} y={188} textAnchor="middle">Turn</text>
        <g data-cohort-band>
          {bands.map(across).map(stretch => <Fragment key={stretch[0].turn}>
            <polygon points={[...stretch.map(point => `${point.at},${y(point.high)}`), ...[...stretch].reverse().map(point => `${point.at},${y(point.low)}`)].join(' ')} className={styles.band} />
            <polyline points={stretch.map(point => `${point.at},${y(point.middle)}`).join(' ')} className={styles.middle} />
          </Fragment>)}
        </g>
        {SIDES.map(side => (
          <g key={side} className={styles.leader} data-side={side}>
            {lines[side].map(stretch => <polyline key={stretch[0].turn} points={stretch.map(point => `${x(point.turn)},${y(point.value)}`).join(' ')} />)}
            {lines[side].flat().map(point => (side === 0
              ? <circle key={point.turn} cx={x(point.turn)} cy={y(point.value)} r="4" />
              : <rect key={point.turn} x={x(point.turn) - 3.5} y={y(point.value) - 3.5} width="7" height="7" rx="1" />))}
          </g>
        ))}
      </svg>
      <ul className={styles.values}>
        {SIDES.map(side => {
          const end = lines[side].at(-1)?.at(-1);
          return end && <li key={side}><SideMark side={side} /><span><AiWritten authored={cohort.authored[places[side]]}>{cohort.names[places[side]]}</AiWritten> {valueWords(end.value, figure.metric)}</span></li>;
        })}
        {last && <>
          <li><i className={styles.middleKey} aria-hidden="true" /><span>Middle of {last.of} leaders {valueWords(last.middle, figure.metric)}</span></li>
          <li><i className={styles.bandKey} aria-hidden="true" /><span>Middle half {valueWords(last.low, figure.metric)} to {valueWords(last.high, figure.metric)}</span></li>
        </>}
      </ul>
    </figure>
  );
}

/** The two leaders the report follows on every figure of the run, over the whole cohort's middle and its middle half. */
export function LeaderCharts({ cohort, places, nouns }: { cohort: Cohort; places: readonly [number, number]; nouns: ResultNouns }) {
  const phone = useMediaQuery('(width < 600px)');
  const [selected, setSelected] = useState<string | null>(null);
  if (cohort.figures.length === 0 || cohort.turns.length === 0) return null;
  const active = cohort.figures.find(figure => figure.metric.id === selected) ?? cohort.figures[0];
  return (
    <div className={styles.section} role="group" aria-label="Leader figures">
      {phone && <OneRowScroller label="figures" className={styles.keys} role="group" ariaLabel="Choose a figure">
        {cohort.figures.map(figure => (
          <button key={figure.metric.id} type="button" aria-pressed={figure === active} onClick={() => setSelected(figure.metric.id)}>{nameOf(figure, nouns)}</button>
        ))}
      </OneRowScroller>}
      <div className={styles.grid}>
        {(phone ? [active] : cohort.figures).map(figure => <FigureChart key={figure.metric.id} figure={figure} cohort={cohort} places={places} nouns={nouns} />)}
      </div>
    </div>
  );
}

/**
 * Every leader's figures at the end as lines of a download, whatever page,
 * order or search the table shows. Each line opens with the leader's actor
 * number (A1, A2, as the run names them), which is their place in the run and
 * not a rank: the verdict says who won.
 */
export function finalFigureLines(cohort: Cohort, nouns: ResultNouns): string[] {
  return cohort.names.map((name, place) => {
    const figures = cohort.figures.map(figure => {
      const end = endOf(figure, place);
      return `${nameOf(figure, nouns)} ${end === undefined ? 'not recorded' : valueWords(end, figure.metric)}`;
    });
    return `A${place + 1} ${name}: ${figures.join(', ')}.`;
  });
}

/** What the end table is sorted by: the run's own order, the leaders' names or a figure. */
interface Order { by: 'place' | 'name' | string; down: boolean }

/** The leaders' places in the table's order. A leader with nothing recorded stands last either way. */
export function ordered(cohort: Cohort, { by, down }: Order): number[] {
  const places = cohort.names.map((_, place) => place);
  if (by === 'place') return down ? places.reverse() : places;
  if (by === 'name') return places.sort((a, b) => cohort.names[a].localeCompare(cohort.names[b]) * (down ? -1 : 1) || a - b);
  const figure = cohort.figures.find(one => one.metric.id === by);
  if (!figure) return places;
  const ends = places.map(place => endOf(figure, place));
  return places.sort((a, b) => {
    const [x, y] = [ends[a], ends[b]];
    if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined) || a - b;
    return (x - y) * (down ? -1 : 1) || a - b;
  });
}

/** The address parameter that holds the end table's page, so a reload or a shared link opens that page. */
const PAGE_PARAM = 'leaders-page';
const pageInAddress = (): number => {
  const value = Number(new URLSearchParams(window.location.search).get(PAGE_PARAM));
  return Number.isInteger(value) && value > 0 ? value : 1;
};

/** Every leader's figures at the end, in the run's own order until a column's head sorts them. */
export function ReportFinalFigures({ cohort, places, nouns }: { cohort: Cohort; places: readonly [number, number]; nouns: ResultNouns }) {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(pageInAddress);
  const [wanted, setWanted] = useState('');
  const [note, setNote] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [order, setOrder] = useState<Order>({ by: 'place', down: false });
  const phone = useMediaQuery('(width < 600px)');
  const one = cohort.figures.find(figure => figure.metric.id === picked) ?? cohort.figures[0];
  const columns = phone && one ? [one] : cohort.figures;
  const asked = filter.trim().toLocaleLowerCase();
  const rows = ordered(cohort, order).filter(place => cohort.names[place].toLocaleLowerCase().includes(asked));
  const perPage = 25;
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const shown = Math.min(page, pages);
  const goTo = (next: number) => {
    setPage(next);
    const url = new URL(window.location.href);
    if (next === 1) url.searchParams.delete(PAGE_PARAM);
    else url.searchParams.set(PAGE_PARAM, String(next));
    window.history.replaceState(window.history.state, '', url);
  };
  // A page past either end opens the nearest page and says so.
  const jump = (event: FormEvent) => {
    event.preventDefault();
    const number = Number(wanted);
    if (wanted.trim() === '' || !Number.isInteger(number)) {
      setNote(`Enter a page from 1 to ${pages}.`);
      return;
    }
    const next = Math.min(Math.max(number, 1), pages);
    setNote(next === number ? '' : `There is no page ${number}. This is page ${next}.`);
    setWanted('');
    goTo(next);
  };
  /** A column's head sorts by it, the best first, and turns the order round at a second press. */
  const head = (by: string, words: string, bestDown: boolean) => {
    const sorted = order.by === by;
    return (
      <th key={by} scope="col" aria-sort={sorted ? (order.down ? 'descending' : 'ascending') : undefined}>
        <button type="button" onClick={() => {
          setOrder({ by, down: sorted ? !order.down : bestDown });
          setNote('');
          goTo(1);
        }}>{words}<span aria-hidden="true">{sorted ? (order.down ? '▾' : '▴') : ''}</span></button>
      </th>
    );
  };
  if (cohort.names.length === 0 || cohort.figures.length === 0) return null;

  return (
    <section className={styles.endFigures} data-report-data="figures">
      <h3>At the end</h3>
      <div className={styles.tableControls}>
        <label>Search leaders
          <input type="search" value={filter} onChange={event => { setFilter(event.target.value); setNote(''); goTo(1); }} />
        </label>
        {phone && <label>Figure
          <select value={one.metric.id} onChange={event => setPicked(event.target.value)}>
            {cohort.figures.map(figure => <option key={figure.metric.id} value={figure.metric.id}>{nameOf(figure, nouns)}</option>)}
          </select>
        </label>}
      </div>
      <table aria-label="Final leader figures">
        <thead><tr>
          {head('place', 'Actor', false)}
          {head('name', 'Leader', false)}
          {columns.map(figure => head(figure.metric.id, nameOf(figure, nouns), figure.better === 'higher'))}
        </tr></thead>
        <tbody>{rows.slice((shown - 1) * perPage, shown * perPage).map(place => (
          <tr key={place}>
            <td>A{place + 1}</td>
            <th scope="row"><AiWritten authored={cohort.authored[place]}>{cohort.names[place]}</AiWritten>{SIDES.map(side => places[side] === place && <SideMark key={side} side={side} />)}</th>
            {columns.map(figure => {
              const end = endOf(figure, place);
              return <td key={figure.metric.id}>{end === undefined ? 'n/a' : valueWords(end, figure.metric)}</td>;
            })}
          </tr>
        ))}</tbody>
      </table>
      {rows.length === 0 && <p>No leader matches.</p>}
      {/* The form clamps a page past either end itself, so the browser's own check stays off. */}
      {pages > 1 && <form onSubmit={jump} noValidate aria-label="Pages of the end table">
        <OneRowScroller label="page keys" rowClassName={styles.pagerRow}>
          <button type="button" disabled={shown === 1} onClick={() => { setNote(''); goTo(shown - 1); }}>Previous page</button>
          <label>Page
            <input type="number" inputMode="numeric" aria-label="Page" min={1} max={pages} value={wanted}
              placeholder={String(shown)} onChange={event => setWanted(event.target.value)} />
          </label>
          <button type="submit">Go</button>
          <span>Page {shown} of {pages}</span>
          <button type="button" disabled={shown === pages} onClick={() => { setNote(''); goTo(shown + 1); }}>Next page</button>
        </OneRowScroller>
      </form>}
      {note && <p role="status">{note}</p>}
    </section>
  );
}
