/**
 * One figure of a run over its turns: a line for each leader, the space
 * between them in the colour of whoever is ahead, and the turn from which one
 * leader led to the end. The two values the run came to stand at the ends of
 * their lines, and over the chart on a phone.
 *
 * It is drawn in shares of its box, so it needs no measuring: the lines and
 * the space are one stretched drawing whose strokes keep their width, and
 * everything that must keep its shape (points, numbers, words) is placed over
 * it. `upTo` holds the run at a turn, or part of the way to the next while it
 * plays: what has come is bright, what is still to come is faint, on a scale
 * that stands still.
 *
 * @module paracosm/dashboard/result/GapChart
 */
import { useId, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { endLabelPlaces, layGapChart, pathOf, scaleFor, tickTurns, type GapGeometry } from './chartGeometry';
import { chartWords, figureTitle, leadChange, plainNumber, valueWords, type ResultNouns } from './resultWords';
import { SIDES, type ResultFigure, type Side } from './runResult';
import { SideMark } from './SideMark';
import styles from './GapChart.module.scss';

const BOX = { width: 100, height: 100 };
const NO_INSET = { left: 0, right: 0, top: 0, bottom: 0 };
/** A line of more turns than this keeps its points off: the line is what is read. */
const MOST_POINTS = 24;

/** A chart's height in px, and how far apart its two end labels stand at least. */
export const CHART_SIZES = {
  full: { height: 152, apart: 54 },
  row: { height: 132, apart: 48 },
} as const;

export interface GapChartProps {
  figure: ResultFigure;
  names: readonly [string, string];
  /** Whether a model wrote each leader's name. */
  authored?: readonly [boolean, boolean];
  nouns: ResultNouns;
  /** A run of one leader: one line, and nobody ahead. */
  alone?: boolean;
  /** The time a turn stands at, "2043"; undefined where the run counts by the turn. */
  timeOf?: (turn: number) => string | undefined;
  /** How far the run on screen has come, a part of a turn included. The whole run when left out. */
  upTo?: number;
  /** The lines draw themselves once, as the chart comes on screen. */
  draws?: boolean;
  /** `row` is a line of the table of who led, opened: shorter, and with no heading of its own. */
  size?: keyof typeof CHART_SIZES;
  /** The turn on screen, whose number is marked. */
  turn?: number | null;
  /** Opens a turn from its number; the numbers are plain words without it. */
  onTurn?: (turn: number) => void;
}

const at = (left: number, top?: number): CSSProperties => ({ left: `${left}%`, ...(top === undefined ? {} : { top: `${top}%` }) });

/** The lines and the space between them, as far as `drawn` goes. */
function Lines({ drawn, sides, faint = false }: { drawn: GapGeometry; sides: readonly Side[]; faint?: boolean }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className={styles.lines} data-faint={faint || undefined} aria-hidden="true" focusable="false">
      {!faint && drawn.gaps.map((part, i) => <path key={i} className={styles.gap} data-side={part.side} d={pathOf(part.outline, true)} />)}
      {sides.map(side => <path key={side} className={styles.line} data-side={side} d={drawn.lines[side].map(stretch => pathOf(stretch)).join('')} vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

export function GapChart({ figure, names, authored = [false, false], nouns, alone = false, timeOf, upTo, draws = false, size = 'full', turn = null, onTurn }: GapChartProps) {
  const titleId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [probed, setProbed] = useState<number | null>(null);
  const sides: readonly Side[] = alone ? [0] : SIDES;
  const { height, apart } = CHART_SIZES[size];

  const scale = useMemo(() => scaleFor(alone ? figure.values[0] : figure.values.flat()), [figure, alone]);
  const whole = useMemo(() => layGapChart(figure, BOX, NO_INSET, undefined, scale), [figure, scale]);
  const last = figure.turns[figure.turns.length - 1] ?? 0;
  const partial = upTo !== undefined && upTo < last;
  const drawn = partial ? layGapChart(figure, BOX, NO_INSET, Math.max(upTo, figure.turns[0] ?? 0), scale) : whole;

  const tips = SIDES.map(side => drawn.lines[side].at(-1)?.at(-1));
  const [topA, topB] = endLabelPlaces([tips[0]?.y, alone ? undefined : tips[1]?.y], apart / height * 100, { top: 6, bottom: 94 });
  const tipX = Math.max(0, ...tips.map(tip => tip?.x ?? 0));
  const change = alone ? null : leadChange(figure);
  const changed = change && (upTo === undefined || upTo >= change.turn) ? change : null;
  const ticks = tickTurns(figure.turns);
  const points = figure.turns.length <= MOST_POINTS;
  const valueAt = (side: Side) => {
    const tip = tips[side];
    return tip && valueWords(tip.value, figure.metric);
  };
  const named = (side: Side) => <AiWritten authored={authored[side]}>{names[side]}</AiWritten>;

  /** The turn nearest the pointer, whose two values stand beside it. */
  const probe = (event: PointerEvent<HTMLDivElement>) => {
    const drawing = box.current?.getBoundingClientRect();
    if (!drawing || drawing.width === 0) return;
    const share = (event.clientX - drawing.left) / drawing.width * 100;
    const nearest = figure.turns.reduce<number | null>((best, one) => (
      best === null || Math.abs(whole.xOf(one) - share) < Math.abs(whole.xOf(best) - share) ? one : best), null);
    setProbed(nearest);
  };
  const probedAt = probed === null ? -1 : figure.turns.indexOf(probed);

  return (
    <figure className={styles.chart} data-size={size} data-figure={figure.metric.id} style={{ '--chart-height': `${height}px` } as CSSProperties}>
      {size === 'full' && <figcaption id={titleId} className={styles.title}>{figureTitle(figure, nouns)}</figcaption>}
      {/* A phone has no room beside the lines: each leader's value stands over them, under their name. */}
      <div className={styles.heads} aria-hidden="true">
        {sides.map(side => <p key={side}>
          <span className={styles.headName}><SideMark side={side} />{named(side)}</span>
          <span className={styles.headValue} data-chart-value={side}>{valueAt(side)}</span>
        </p>)}
      </div>
      <div className={styles.plot} role="img" aria-label={chartWords(figure, names, nouns, alone)}
        onPointerMove={probe} onPointerDown={probe} onPointerLeave={() => setProbed(null)}>
        {scale.lines.map(value => (
          <span key={value} className={styles.rule} style={{ top: `${whole.yOf(value)}%` }} data-base={value === 0 || undefined}>
            {value !== 0 && <span className={styles.ruleValue}>{value < 0 ? '−' : ''}{plainNumber(value)}</span>}
          </span>
        ))}
        <div ref={box} className={styles.drawing} data-draws={draws || undefined}>
          {partial && <Lines drawn={whole} sides={sides} faint />}
          {changed && <span className={styles.change} data-far={whole.xOf(changed.turn) > 55 || undefined} style={{ ...at(whole.xOf(changed.turn)), '--x': whole.xOf(changed.turn) } as CSSProperties}>
            <span className={styles.changeWords}><AiWritten authored={authored[changed.side]}>{names[changed.side]}</AiWritten> goes ahead</span>
          </span>}
          <Lines drawn={drawn} sides={sides} />
          {/* The first leader's round points over the second's square ones, whose corners show where the two meet. A turn with
              none recorded beside it has no line, so its point always stands. */}
          {[...sides].reverse().map(side => drawn.lines[side].flatMap(stretch => stretch.map(point => (points || stretch.length === 1 || point === tips[side])
            && <span key={`${side}:${point.turn}`} className={styles.point} data-side={side} style={at(point.x, point.y)} />)))}
          {probedAt >= 0 && <span className={styles.probe} style={at(whole.xOf(probed!))} data-far={whole.xOf(probed!) > 55 || undefined}>
            <span className={styles.probeWords}>
              <span>{probed === 0 ? 'The start' : `Turn ${probed}`}{timeOf?.(probed!) ? `, ${timeOf(probed!)}` : ''}</span>
              {sides.map(side => <span key={side}><SideMark side={side} />{valueWords(figure.values[side][probedAt], figure.metric)}</span>)}
            </span>
          </span>}
          {sides.map(side => tips[side] && (
            <span key={side} className={styles.end} data-side={side} data-moving={partial || undefined} style={at(tipX, side === 0 ? topA : topB)}>
              <span className={styles.endValue} data-chart-value={side}>{valueAt(side)}</span>
              <span className={styles.endName}>{named(side)}</span>
            </span>
          ))}
        </div>
      </div>
      <div className={styles.ticks} role={onTurn ? 'group' : undefined} aria-label={onTurn ? 'Turns' : undefined} aria-hidden={onTurn ? undefined : true}>
        {ticks.map(one => {
          const when = one === 0 ? undefined : timeOf?.(one);
          const words = <><span className={styles.tickTurn}>{one === 0 ? 'Start' : one}</span>{when && <span className={styles.tickTime}>{when}</span>}</>;
          return onTurn && one > 0
            ? <button key={one} type="button" className={styles.tick} style={at(whole.xOf(one))} data-on={turn === one || undefined}
              aria-current={turn === one ? 'true' : undefined} aria-label={`Turn ${one}${when ? `, ${when}` : ''}`} onClick={() => onTurn(one)}>{words}</button>
            : <span key={one} className={styles.tick} style={at(whole.xOf(one))} data-on={turn === one || undefined}>{words}</span>;
        })}
      </div>
    </figure>
  );
}
