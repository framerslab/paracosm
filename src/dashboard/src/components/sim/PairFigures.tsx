// The namespace import keeps the component renderable by the node tests' classic JSX transform (PairFigures.test.tsx).
import * as React from 'react';
import { useEffect, useId, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { OneRowScroller } from '../shared/OneRowScroller';
import { REDUCED_MOTION_QUERY, useMediaQuery } from '../viz/grid/useMediaQuery';
import { formatHeaderMetric, headerMetricValue } from '../layout/StatsBar.helpers';
import { figureChange, figureLag, figureSent, figureValue, type FigurePoint, type FigureSide, type PairFigureRow } from './pair-figures';
import styles from './PairFigures.module.scss';

const maximumRows = 6;
const places = [0, 1] as const;

type Place = typeof places[number];
type PairNames = readonly [string, string];
type AuthoredNames = readonly [boolean, boolean];

/** How long a figure takes to count from its value at the turn before to this turn's: well inside a turn's hold. */
const COUNT_MS = 900;

/**
 * A figure's value as the figure column prints it. The number and its unit
 * stand apart at an ordinary space, so a narrow column wraps between them and
 * never inside the unit's word ("23.3 months" never breaks as "month" and "s").
 */
function columnValue(side: FigureSide, metric: PairFigureRow['metric']): string {
  return figureValue(side, metric).replace('\u00a0', ' ');
}

/**
 * The reading the figure column shows while its turn comes in: with `count`,
 * the value counts from the leader's reading at the turn before to this
 * turn's, easing out; otherwise, and under reduced motion (also when it comes
 * on mid-count), this turn's value at once.
 *
 * Only this turn's own reading counts: on a live turn whose colonies are still
 * deciding, the column holds the reading from the turn before, which stands
 * still until the turn's own reading arrives and then counts in. A figure put
 * on screen after its turn came in (the other colony chosen on a phone, a
 * held turn) shows its value at once. `entered` is when the turn came on
 * screen, from the page's clock.
 */
function useCountedReading(reading: FigureSide, metric: PairFigureRow['metric'], count: boolean, turn: number, entered: number): FigureSide {
  const reduced = useMediaQuery(REDUCED_MOTION_QUERY);
  // Both read once, as this figure comes on screen.
  const [inTime] = useState(() => count && performance.now() - entered < COUNT_MS);
  const [firstTurn] = useState(reading.turn);
  const counting = count && !reduced && reading.turn === turn && (inTime || firstTurn !== turn);
  const target = reading.value;
  // The change is in the figure's display units: back in the recorded units, the reading at the turn before.
  const scale = headerMetricValue(1, metric) || 1;
  const from = target === undefined || reading.change === undefined ? undefined : target - reading.change / scale;
  const moves = counting && from !== undefined && target !== undefined && from !== target;
  const [shown, setShown] = useState(moves ? from : target);
  useEffect(() => {
    if (!moves || from === undefined || target === undefined) {
      setShown(target);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const progress = Math.min(1, (now - start) / COUNT_MS);
      const eased = 1 - (1 - progress) ** 3;
      setShown(progress === 1 ? target : from + (target - from) * eased);
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [moves, from, target]);
  return shown === target ? reading : { ...reading, value: shown };
}

/** One leader's figure in the figure column, counted in as its turn comes by playback. */
export function FigureNumber({ reading, metric, count, turn, entered, unitClassName }: {
  reading: FigureSide;
  metric: PairFigureRow['metric'];
  count: boolean;
  turn: number;
  entered: number;
  /** Sets the unit apart from its number, in a class of its own. */
  unitClassName?: string;
}) {
  const shown = useCountedReading(reading, metric, count, turn, entered);
  const value = columnValue(shown, metric);
  const unitAt = unitClassName ? value.indexOf(' ') : -1;
  return <span data-type-role="figure">{unitAt < 0 ? value : <>{value.slice(0, unitAt)}<span className={unitClassName}>{value.slice(unitAt)}</span></>}</span>;
}

/** The mark of the higher of two leaders' figures. */
export function HigherMark() {
  return <> <span className={styles.higher} aria-hidden="true">▴</span><span className="sr-only">higher</span></>;
}

function valueWithLag(side: FigureSide, metric: PairFigureRow['metric'], turn: number) {
  const lag = figureLag(side, turn);
  return lag ? `${figureValue(side, metric)} ${lag}` : figureValue(side, metric);
}

function defined(point: FigurePoint): point is { turn: number; value: number } {
  return point.value !== undefined;
}

function segments(history: FigurePoint[]) {
  const runs: Array<Array<{ turn: number; value: number }>> = [];
  let previous = -2;
  for (const point of history) {
    if (defined(point)) {
      if (point.turn !== previous + 1) runs.push([]);
      runs.at(-1)?.push(point);
      previous = point.turn;
    }
  }
  return runs;
}

/** Where each leader's end label stands down the chart, in percent, for these histories. */
function endOffsets(histories: readonly FigurePoint[][]): readonly [number, number] {
  const values = histories.flatMap(history => history.filter(defined).map(point => point.value));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const y = (value: number) => min === max ? 50 : 8 + 84 * (max - value) / (max - min);
  const endpoint = (place: Place) => {
    const point = histories[place].findLast(defined);
    return point ? y(point.value) : 50;
  };
  const ends = places.toSorted((a, b) => endpoint(a) - endpoint(b));
  const endOffset = (place: Place) => {
    const upper = ends[0] === place;
    return upper
      ? Math.max(16, Math.min(endpoint(place), endpoint(ends[1]) - 36, 48))
      : Math.min(84, Math.max(endpoint(place), endpoint(ends[0]) + 36, 52));
  };
  return [endOffset(0), endOffset(1)];
}

function Chart({ row, names, authored, shown, slide = false }: {
  row: PairFigureRow;
  names: PairNames;
  authored: AuthoredNames;
  shown?: Place;
  /** The turn comes by playback: each end label slides from where it stood at the turn before. */
  slide?: boolean;
}) {
  const histories = row.sides.map(side => side.history);
  const values = histories.flatMap(history => history.filter(defined).map(point => point.value));
  const firstTurn = histories[0][0]?.turn ?? 0;
  const lastTurn = histories[0].at(-1)?.turn ?? firstTurn;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const x = (turn: number) => firstTurn === lastTurn ? 98 : 2 + 96 * (turn - firstTurn) / (lastTurn - firstTurn);
  const y = (value: number) => min === max ? 50 : 8 + 84 * (max - value) / (max - min);
  const historyOf = (place: Place) => {
    const text = histories[place].map(({ value }) => value === undefined ? 'n/a' : formatHeaderMetric(value, { format: 'number' }));
    return `${place + 1} ${names[place]} ${text.join(', ')}`;
  };
  const missingTurns = histories[0].some((point, i, list) => i > 0 && point.turn > list[i - 1].turn + 1);

  const offsets = endOffsets(histories);
  const earlier = histories.map(history => history.slice(0, -1));
  const before = slide && earlier.every(history => history.some(defined)) ? endOffsets(earlier) : null;
  const endOffset = (place: Place) => offsets[place];

  return (
    <div className={shown === undefined ? styles.chart : styles.sparkline} role="img"
      aria-label={`${row.label} by turn: ${historyOf(0)}; ${historyOf(1)}${missingTurns ? '. The recording skips turns.' : ''}`}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        {shown === undefined && <path className={styles.axis} d="M2 4V96H98" vectorEffect="non-scaling-stroke" />}
        {places.map(place => {
          const paths = segments(histories[place]);
          const dashed = place !== (shown ?? 0);
          return <g key={place} data-chart-line={place + 1} data-pattern={dashed ? 'dashed' : 'solid'}
            data-turns={paths.map(segment => segment.map(point => point.turn).join(' ')).join(' | ')}>
            {paths.map(segment => {
              const { turn, value } = segment[0];
              return segment.length === 1
                ? <line className={styles.point} key={turn} x1={x(turn)} x2={x(turn)} y1={y(value)} y2={y(value)} vectorEffect="non-scaling-stroke" />
                : <polyline key={turn} points={segment.map(point => `${x(point.turn)},${y(point.value)}`).join(' ')}
                  vectorEffect="non-scaling-stroke" />;
            })}
          </g>;
        })}
      </svg>
      {shown === undefined && <div className={styles.endLabels} aria-hidden="true">
        {places.map(place => <div className={styles.endLabel} key={place} data-slide={before && before[place] !== endOffset(place) ? '' : undefined}
          style={{ insetBlockStart: `${endOffset(place)}%`, ...(before && { '--end-from': `${before[place]}%` }) } as CSSProperties}>
          <span className={styles.pattern} data-pattern={place === 0 ? 'solid' : 'dashed'} />
          <span data-type-role="label">{place + 1}</span>
          <span data-type-role="leader-name"><AiWritten authored={authored[place]}>{names[place]}</AiWritten></span>
        </div>)}
      </div>}
    </div>
  );
}

function defaultFigure(rows: PairFigureRow[]): PairFigureRow | undefined {
  const gap = ({ metric, sides }: PairFigureRow) => {
    if (sides[0].value === undefined || sides[1].value === undefined) return -1;
    return Math.abs(headerMetricValue(sides[0].value, metric) - headerMetricValue(sides[1].value, metric));
  };
  return rows.reduce<PairFigureRow | undefined>((selected, row) => !selected || gap(row) > gap(selected) ? row : selected, undefined);
}

export function PairFigures({ rows, names, authored, turn, place, chosen, choose, reportHref, onReport, count = false, paused = false, onStage = 0 }: {
  rows: PairFigureRow[];
  names: PairNames;
  authored: AuthoredNames;
  turn: number;
  place: number;
  chosen?: string;
  choose: (id: string) => void;
  reportHref: string;
  onReport: () => void;
  /** The turn comes by playback: each figure counts from its value at the turn before (read once, on screen). */
  count?: boolean;
  /** Playback is paused now. Pause ends the turn's count for good (see `stilled`). */
  paused?: boolean;
  /**
   * How many of the figures stand under the fields as well (StageFigures.tsx): the page does not show those twice,
   * and they stay in each leader's list for a screen reader, which reads every figure there.
   */
  onStage?: number;
}) {
  const id = useId();
  const phone = useMediaQuery('(width < 600px)');
  // Read once, as the turn comes on screen, with when it came.
  const [counting] = useState(count);
  const [entered] = useState(() => performance.now());
  // Pause ends the turn's count for good, as it ends the people's move: a figure counting stops at this turn's
  // value, one put on screen after (the other colony chosen on a phone) shows its value at once, the chart's end
  // labels stop sliding and stand at their places, and Play does not count or slide again.
  const [stilled, setStilled] = useState(paused);
  if (paused && !stilled) setStilled(true);
  const countsNow = counting && !stilled && !paused;
  const shown = place === 1 ? 1 : 0;
  const displayed = rows.slice(0, maximumRows);
  const selected = displayed.find(row => row.metric.id === chosen) ?? defaultFigure(displayed);
  const selectedTabId = selected ? `${id}-${displayed.indexOf(selected)}` : undefined;

  useEffect(() => {
    if (phone || !selectedTabId) return;
    const tab = document.getElementById(selectedTabId);
    const row = tab?.parentElement;
    if (!tab || !row) return;
    const reveal = () => {
      const key = tab.getBoundingClientRect();
      const room = row.getBoundingClientRect();
      if (key.left < room.left) row.scrollLeft += key.left - room.left;
      else if (key.right > room.right) row.scrollLeft += key.right - room.right;
    };
    reveal();
    const sizes = new ResizeObserver(reveal);
    sizes.observe(row);
    return () => sizes.disconnect();
  }, [phone, selectedTabId]);

  if (!selected) return null;

  function handleTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'Home': next = 0; break;
      case 'End': next = displayed.length - 1; break;
      case 'ArrowLeft': next = (index + displayed.length - 1) % displayed.length; break;
      case 'ArrowRight': next = (index + 1) % displayed.length; break;
      default: return;
    }
    event.preventDefault();
    choose(displayed[next].metric.id);
    document.getElementById(`${id}-${next}`)?.focus();
  }

  function openReports(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onReport();
  }

  return (
    <section className={styles.figures} aria-labelledby={id} data-testid="pair-figures">
      <p className={styles.heading} id={id} data-type-role="body" data-text="body">The verdict reads these figures.</p>
      <div className={styles.values}>
        {places.map(side => (!phone || side === shown) && (
          <ul role="list" key={side} className={styles.list} aria-label={`${names[side]}’s figures at turn ${turn}`}>
            {displayed.map((row, index) => {
              const { label, metric, sides, higher } = row;
              const reading = sides[side];
              const other = side === 0 ? 1 : 0;
              const change = figureChange(reading, metric, turn);
              const missing = !figureSent(reading) || phone && !figureSent(sides[other]);
              // A phone's row holds the other leader's figure and the line of both, which the stage does not.
              const repeats = !phone && index < onStage && sides.every(one => figureSent(one) && !one.loading);
              return (
                <li className={repeats ? 'sr-only' : styles.reading} key={metric.id} data-figure={metric.id}>
                  <span className={styles.label} data-type-role="quiet">{label}</span>{' '}
                  {reading.loading ? <span className={styles.loading} aria-label="Loading figure" /> :
                    <span className={styles.value}><FigureNumber reading={reading} metric={metric} count={countsNow} turn={turn} entered={entered} />
                      {higher === side && <HigherMark />}
                    </span>}
                  {change && <span className={styles.change} data-type-role="quiet">{change}</span>}
                  {phone && !reading.loading && <>
                    <span className={styles.other} data-type-role="quiet">
                      <AiWritten authored={authored[other]}>{names[other]}</AiWritten>: {valueWithLag(sides[other], metric, turn)}
                      {higher === other && <HigherMark />}
                    </span>
                    <Chart row={row} names={names} authored={authored} shown={side} />
                  </>}
                  {missing && !reading.loading && <span className={styles.missing} data-type-role="quiet">
                    This run did not send {label}.
                  </span>}
                </li>
              );
            })}
          </ul>
        ))}
      </div>
      {rows.length > maximumRows && <a className={styles.more} href={reportHref} onClick={openReports}>
        {rows.length - maximumRows} more in Reports
      </a>}
      {!phone && <>
        <OneRowScroller label="figures" role="tablist" ariaLabel="Chart a figure" className={styles.selector} rowClassName={styles.tabs}>
          {displayed.map((row, index) => {
            const active = row === selected;
            const label = `${row.label}, ${names[0]} ${valueWithLag(row.sides[0], row.metric, turn)}, ${names[1]} ${valueWithLag(row.sides[1], row.metric, turn)}`;
            return <button className={styles.tab} type="button" role="tab" key={row.metric.id} id={`${id}-${index}`}
              aria-controls={`${id}-panel`} aria-selected={active} aria-label={label} tabIndex={active ? 0 : -1}
              onClick={() => choose(row.metric.id)} onKeyDown={event => handleTab(event, index)}>
              {row.label}
            </button>;
          })}
        </OneRowScroller>
        <div role="tabpanel" id={`${id}-panel`} aria-labelledby={selectedTabId}>
          <Chart row={selected} names={names} authored={authored} slide={countsNow} />
        </div>
      </>}
    </section>
  );
}
