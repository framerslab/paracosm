import { useState } from 'react';
import { OneRowScroller } from '../shared/OneRowScroller';
import { useMediaQuery } from '../viz/grid/useMediaQuery';
import type { MetricSeries } from './reports-shared';
import styles from './MetricSparklines.module.scss';

const decimal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });

function formatValue(metric: MetricSeries, value: number): string {
  if (metric.id === 'morale') return percent.format(value);
  const unit = metric.unit === 'mo' ? 'months' : metric.unit;
  return `${decimal.format(value)}${unit ? '\u00a0' + unit : ''}`;
}

function MetricChart({ metric, names }: { metric: MetricSeries; names: readonly [string, string] }) {
  const all = [...metric.a, ...metric.b];
  const firstTurn = Math.min(...all.map(point => point.turn));
  const lastTurn = Math.max(...all.map(point => point.turn));
  const low = Math.min(...all.map(point => point.value));
  const high = Math.max(...all.map(point => point.value));
  const chart = { left: 52, right: 306, top: 16, bottom: 150 };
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
            {metric.id === 'morale' ? percent.format(value) : decimal.format(value)}
          </text>
        ))}
        {ticks.map(turn => <text key={turn} x={x(turn)} y={168} textAnchor="middle">{turn}</text>)}
        <text x={180} y={188} textAnchor="middle">Turn</text>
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
      </ul>
    </figure>
  );
}

/** Compares followed leaders on the run's recorded figures. */
export function MetricSparklines({ metrics, leaderAName, leaderBName }: {
  metrics: MetricSeries[];
  leaderAName: string;
  leaderBName: string;
}) {
  const phone = useMediaQuery('(width < 600px)');
  const [selected, setSelected] = useState<MetricSeries['id']>('population');
  const populated = metrics.filter(metric => metric.a.length || metric.b.length);
  if (populated.length === 0) return null;
  const active = populated.find(metric => metric.id === selected) ?? populated[0];

  return (
    <div className={styles.section} aria-label="Leader figures">
      {phone && <OneRowScroller label="figures" role="group" ariaLabel="Choose a figure">
        {populated.map(metric => (
          <button key={metric.id} type="button" aria-pressed={metric === active}
            onClick={() => setSelected(metric.id)}>{metric.label}</button>
        ))}
      </OneRowScroller>}
      <div className={styles.grid}>
        {(phone ? [active] : populated).map(metric => (
          <MetricChart key={metric.id} metric={metric} names={[leaderAName, leaderBName]} />
        ))}
      </div>
    </div>
  );
}

/** The run's recorded final figures, in launch order. */
export function ReportFinalFigures({ metrics, actorIds }: { metrics: MetricSeries[]; actorIds: string[] }) {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [figure, setFigure] = useState<MetricSeries['id']>('population');
  const phone = useMediaQuery('(width < 600px)');
  const columns = phone ? metrics.filter(metric => metric.id === figure) : metrics;
  const allRows = metrics[0]?.series ?? [];
  const rows = allRows.filter(row => row.name.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase()));
  const perPage = 25;
  const pages = Math.max(1, Math.ceil(rows.length / perPage));
  const shown = Math.min(page, pages);
  if (allRows.length === 0) return null;

  return (
    <section className={styles.endFigures}>
      <h3>At the end</h3>
      <div className={styles.tableControls}>
        {allRows.length > 2 && <label>Search leaders
          <input type="search" value={filter} onChange={event => { setFilter(event.target.value); setPage(1); }} />
        </label>}
        {phone && <label>Figure
          <select value={figure} onChange={event => setFigure(event.target.value as MetricSeries['id'])}>
            {metrics.map(metric => <option key={metric.id} value={metric.id}>{metric.label}</option>)}
          </select>
        </label>}
      </div>
      <table aria-label="Final leader figures">
        <thead><tr><th scope="col">Place</th><th scope="col">Leader</th>
          {columns.map(metric => <th scope="col" key={metric.id}>{metric.label}</th>)}
        </tr></thead>
        <tbody>{rows.slice((shown - 1) * perPage, shown * perPage).map(row => {
          const place = actorIds.indexOf(row.actorId);
          return <tr key={row.actorId}><td>{place + 1}</td><th scope="row">{row.name}</th>
            {columns.map(metric => {
              const last = metric.series?.[place]?.points.at(-1);
              return <td key={metric.id}>{last ? formatValue(metric, last.value) : '—'}</td>;
            })}
          </tr>;
        })}</tbody>
      </table>
      {rows.length === 0 && <p>No leader matches.</p>}
      {pages > 1 && <div className={styles.tableControls}>
        <button type="button" disabled={shown === 1} onClick={() => setPage(shown - 1)}>Previous page</button>
        <span>Page {shown} of {pages}</span>
        <button type="button" disabled={shown === pages} onClick={() => setPage(shown + 1)}>Next page</button>
      </div>}
    </section>
  );
}
