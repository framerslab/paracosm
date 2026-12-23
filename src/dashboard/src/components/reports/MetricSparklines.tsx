import { useState, type FormEvent } from 'react';
import { OneRowScroller } from '../shared/OneRowScroller';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import type { MetricSeries } from './reports-shared';
import styles from './MetricSparklines.module.scss';

const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
/** An axis label short enough to stand left of the chart whole, "1.2K" for 1,234. */
const axis = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

function formatValue(metric: MetricSeries, value: number): string {
  if (metric.id === 'morale') return percent.format(value);
  const unit = metric.unit === 'mo' ? 'months' : metric.unit;
  return `${decimal.format(value)}${unit ? '\u00a0' + unit : ''}`;
}

/** A value at a share of a sorted list, read between its two nearest items. */
function quantile(sorted: number[], share: number): number {
  const at = (sorted.length - 1) * share;
  const below = Math.floor(at);
  const above = Math.min(sorted.length - 1, below + 1);
  return sorted[below] + (sorted[above] - sorted[below]) * (at - below);
}

/** Every leader's figure at each turn: its median and its middle half. */
export function cohortBand(cohort: MetricSeries | undefined): Array<{ turn: number; low: number; median: number; high: number }> {
  const byTurn = new Map<number, number[]>();
  for (const leader of cohort?.series ?? []) {
    for (const point of leader.points) {
      const values = byTurn.get(point.turn);
      if (values) values.push(point.value);
      else byTurn.set(point.turn, [point.value]);
    }
  }
  return Array.from(byTurn, ([turn, values]) => {
    values.sort((x, y) => x - y);
    return { turn, low: quantile(values, 0.25), median: quantile(values, 0.5), high: quantile(values, 0.75) };
  }).sort((x, y) => x.turn - y.turn);
}

function MetricChart({ metric, names, cohort }: { metric: MetricSeries; names: readonly [string, string]; cohort?: MetricSeries }) {
  const band = (cohort?.series?.length ?? 0) > 2 ? cohortBand(cohort) : [];
  const all = [...metric.a, ...metric.b, ...band.flatMap(point => [
    { turn: point.turn, value: point.low }, { turn: point.turn, value: point.high },
  ])];
  let firstTurn = Infinity, lastTurn = -Infinity, low = Infinity, high = -Infinity;
  for (const point of all) {
    firstTurn = Math.min(firstTurn, point.turn);
    lastTurn = Math.max(lastTurn, point.turn);
    low = Math.min(low, point.value);
    high = Math.max(high, point.value);
  }
  const chart = { left: 60, right: 306, top: 16, bottom: 150 };
  const x = (turn: number) => chart.left + (chart.right - chart.left) * (turn - firstTurn) / Math.max(1, lastTurn - firstTurn);
  const y = (value: number) => chart.bottom - (chart.bottom - chart.top) * (value - low) / (high - low || 1);
  const ticks = [...new Set([firstTurn, Math.round((firstTurn + lastTurn) / 2), lastTurn])];
  const values = [...new Set([low, (low + high) / 2, high])];
  const lines = [metric.a, metric.b];

  return (
    <figure className={styles.card}>
      <figcaption>{metric.label}</figcaption>
      <svg viewBox="0 0 320 192" role="img" aria-label={`${metric.label} by turn`}>
        <path d={`M${chart.left} ${chart.top}V${chart.bottom}H${chart.right}`} fill="none" stroke="currentColor" />
        {values.map(value => (
          <text key={value} x={chart.left - 6} y={y(value)} textAnchor="end" dominantBaseline="central">
            {metric.id === 'morale' ? percent.format(value) : axis.format(value)}
          </text>
        ))}
        {ticks.map(turn => <text key={turn} x={x(turn)} y={168} textAnchor="middle">{turn}</text>)}
        <text x={180} y={188} textAnchor="middle">Turn</text>
        {band.length > 0 && (
          <g data-cohort-band>
            <polygon points={[...band.map(point => `${x(point.turn)},${y(point.high)}`),
              ...[...band].reverse().map(point => `${x(point.turn)},${y(point.low)}`)].join(' ')}
              className={styles.band} />
            <polyline points={band.map(point => `${x(point.turn)},${y(point.median)}`).join(' ')}
              stroke="currentColor" strokeWidth="2" strokeDasharray="1 5" strokeLinecap="round" fill="none" />
          </g>
        )}
        {lines.map((points, index) => (
          <g key={names[index]}>
            <polyline points={points.map(point => `${x(point.turn)},${y(point.value)}`).join(' ')}
              stroke="currentColor" strokeWidth="2" strokeDasharray={index ? '5 4' : undefined} fill="none" />
            {points.map(point => index === 0
              ? <circle key={point.turn} cx={x(point.turn)} cy={y(point.value)} r="3" />
              : <rect key={point.turn} x={x(point.turn) - 3} y={y(point.value) - 3} width="6" height="6" />)}
          </g>
        ))}
      </svg>
      <ul className={styles.values}>
        {lines.map((points, index) => {
          const last = points.at(-1);
          return last && <li key={names[index]}>
            <span aria-hidden="true">{index ? '□' : '○'}</span>
            <span>{names[index]} {formatValue(metric, last.value)}</span>
          </li>;
        })}
        {band.length > 0 && (() => {
          const last = band[band.length - 1];
          return <>
            <li><span aria-hidden="true">┈</span>
              <span>Median of {cohort?.series?.length} leaders {formatValue(metric, last.median)}</span></li>
            <li><span aria-hidden="true">▒</span>
              <span>Middle half {formatValue(metric, last.low)} to {formatValue(metric, last.high)}</span></li>
          </>;
        })()}
      </ul>
    </figure>
  );
}

/**
 * Compares followed leaders on the run's recorded figures. From 3 leaders up
 * each chart also draws the whole cohort: its median and its middle half.
 */
export function MetricSparklines({ metrics, leaderAName, leaderBName, cohort }: {
  metrics: MetricSeries[];
  leaderAName: string;
  leaderBName: string;
  cohort?: MetricSeries[] | null;
}) {
  const phone = useMediaQuery('(width < 600px)');
  const [selected, setSelected] = useState<MetricSeries['id']>('population');
  const populated = metrics.filter(metric => metric.a.length || metric.b.length);
  if (populated.length === 0) return null;
  const active = populated.find(metric => metric.id === selected) ?? populated[0];

  return (
    <div className={styles.section} aria-label="Leader figures">
      {phone && <OneRowScroller label="figures" className={styles.keys} role="group" ariaLabel="Choose a figure">
        {populated.map(metric => (
          <button key={metric.id} type="button" aria-pressed={metric === active}
            onClick={() => setSelected(metric.id)}>{metric.label}</button>
        ))}
      </OneRowScroller>}
      <div className={styles.grid}>
        {(phone ? [active] : populated).map(metric => (
          <MetricChart key={metric.id} metric={metric} names={[leaderAName, leaderBName]}
            cohort={cohort?.find(series => series.id === metric.id)} />
        ))}
      </div>
    </div>
  );
}

/**
 * Every leader's figures at the end as lines of a download, whatever page or
 * search the table shows. Each line opens with the leader's actor number (A1,
 * A2, as the run names them), which is their slot in the run and not a rank:
 * the verdict says who won.
 */
export function finalFigureLines(metrics: MetricSeries[], actorIds: string[]): string[] {
  return (metrics[0]?.series ?? []).map(row => {
    const place = actorIds.indexOf(row.actorId);
    const figures = metrics.map(metric => {
      const last = metric.series?.[place]?.points.at(-1);
      return `${metric.label} ${last ? formatValue(metric, last.value) : 'not recorded'}`;
    });
    return `A${place + 1} ${row.name}: ${figures.join(', ')}.`;
  });
}

/** The address parameter that holds the end table's page, so a reload or a shared link opens that page. */
const PAGE_PARAM = 'leaders-page';
const pageInAddress = (): number => {
  const value = Number(new URLSearchParams(window.location.search).get(PAGE_PARAM));
  return Number.isInteger(value) && value > 0 ? value : 1;
};

/** The run's recorded final figures, in launch order. */
export function ReportFinalFigures({ metrics, actorIds }: { metrics: MetricSeries[]; actorIds: string[] }) {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(pageInAddress);
  const [wanted, setWanted] = useState('');
  const [note, setNote] = useState('');
  const [figure, setFigure] = useState<MetricSeries['id']>('population');
  const phone = useMediaQuery('(width < 600px)');
  const columns = phone ? metrics.filter(metric => metric.id === figure) : metrics;
  const allRows = metrics[0]?.series ?? [];
  const rows = allRows.filter(row => row.name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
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
    const asked = Number(wanted);
    if (wanted.trim() === '' || !Number.isInteger(asked)) {
      setNote(`Enter a page from 1 to ${pages}.`);
      return;
    }
    const next = Math.min(Math.max(asked, 1), pages);
    setNote(next === asked ? '' : `There is no page ${asked}. This is page ${next}.`);
    setWanted('');
    goTo(next);
  };
  if (allRows.length === 0) return null;

  return (
    <section className={styles.endFigures} data-report-data="figures">
      <h3>At the end</h3>
      <div className={styles.tableControls}>
        {allRows.length > 2 && <label>Search leaders
          <input type="search" value={filter} onChange={event => { setFilter(event.target.value); setNote(''); goTo(1); }} />
        </label>}
        {phone && <label>Figure
          <select value={figure} onChange={event => setFigure(event.target.value as MetricSeries['id'])}>
            {metrics.map(metric => <option key={metric.id} value={metric.id}>{metric.label}</option>)}
          </select>
        </label>}
      </div>
      <table aria-label="Final leader figures">
        <thead><tr><th scope="col">Actor</th><th scope="col">Leader</th>
          {columns.map(metric => <th scope="col" key={metric.id}>{metric.label}</th>)}
        </tr></thead>
        <tbody>{rows.slice((shown - 1) * perPage, shown * perPage).map(row => {
          const place = actorIds.indexOf(row.actorId);
          return <tr key={row.actorId}><td>A{place + 1}</td><th scope="row">{row.name}</th>
            {columns.map(metric => {
              const last = metric.series?.[place]?.points.at(-1);
              return <td key={metric.id}>{last ? formatValue(metric, last.value) : '—'}</td>;
            })}
          </tr>;
        })}</tbody>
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
