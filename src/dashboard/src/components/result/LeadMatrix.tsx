/**
 * Who led on each of the run's figures, turn by turn: four squares a turn, lit
 * from the left in the first leader's colour or from the right in the
 * second's, one for a slim lead and four for a wide one. Each row ends with
 * what both leaders came to and since when the one ahead has led, and opens in
 * place on the figure's own two lines. The figure the two ended furthest apart
 * on stands first.
 *
 * A run of more turns than the squares have room for draws one square a turn,
 * brighter the wider the lead.
 *
 * @module paracosm/dashboard/result/LeadMatrix
 */
import { Fragment, useId, useState, type CSSProperties } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { GapChart } from './GapChart';
import { tickTurns } from './chartGeometry';
import { figureTitle, valueWords, type ResultNouns } from './resultWords';
import { SIDES, endGap, endValues, leadStrength, type ResultFigure } from './runResult';
import { SideMark } from './SideMark';
import styles from './LeadMatrix.module.scss';

/** The most turns drawn four squares each. */
const FOUR_SQUARES = 8;

const HOW_WIDE = ['', 'slim', 'clear', 'wide', 'very wide'] as const;

/** A figure's name on its row, with the scenario's word for its people. */
const rowName = (figure: ResultFigure, nouns: ResultNouns): string =>
  (figure.metric.id === 'population' ? figureTitle(figure, nouns) : figure.label);

export function LeadMatrix({ figures: recorded, names, authored, nouns, turn, timeOf, onTurn }: {
  figures: readonly ResultFigure[];
  names: readonly [string, string];
  authored: readonly [boolean, boolean];
  nouns: ResultNouns;
  /** The turn on screen, framed. */
  turn: number | null;
  timeOf?: (turn: number) => string | undefined;
  /** Opens a turn from its number. */
  onTurn: (turn: number) => void;
}) {
  const rowsId = useId();
  const [open, setOpen] = useState<string | null>(null);
  const figures = [...recorded].sort((a, b) => endGap(b) - endGap(a));
  const turns = [...new Set(figures.flatMap(figure => figure.turns.filter(one => one > 0)))].sort((a, b) => a - b);
  const single = turns.length > FOUR_SQUARES;
  // A long run numbers every second turn, or fifth and so on; the rest keep a mark to press.
  const numbered = new Set(tickTurns(turns, 14));
  if (figures.length === 0 || turns.length === 0) return null;

  return (
    <div className={styles.matrix} data-single={single || undefined} data-testid="lead-matrix">
      <p className={styles.key}>
        {single ? <>
          <span><span className={styles.cell} data-side="0" data-strength="1" aria-hidden="true"><i /></span>A slim lead,</span>
          <span><span className={styles.cell} data-side="0" data-strength="4" aria-hidden="true"><i /></span>a wide one, an empty square is level.</span>
        </> : <>
          <span><span className={styles.cell} data-side="0" data-strength="4" aria-hidden="true"><i /></span>One lit square is a slim lead,</span>
          <span><span className={styles.cell} data-side="0" data-strength="4" aria-hidden="true"><i /><i /><i /><i /></span>four a wide one, none is level.</span>
        </>}
      </p>
      <div className={styles.scroller} tabIndex={turns.length > 20 ? 0 : undefined} role={turns.length > 20 ? 'group' : undefined}
        aria-label={turns.length > 20 ? 'Who led, turn by turn' : undefined}>
        <table role="table" className={styles.table} style={{ '--turns': turns.length } as CSSProperties}>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader"><span className="sr-only">Figure</span></th>
              {turns.map(one => {
                const when = timeOf?.(one);
                return <th key={one} scope="col" role="columnheader" className={styles.turn} data-on={turn === one || undefined}>
                  <button type="button" onClick={() => onTurn(one)} aria-current={turn === one ? 'true' : undefined}
                    aria-label={`Turn ${one}${when ? `, ${when}` : ''}`} title={when ? `Turn ${one}, ${when}` : `Turn ${one}`}>
                    <span data-numbered={numbered.has(one) || undefined}>{numbered.has(one) || turn === one ? one : '·'}</span>
                  </button>
                </th>;
              })}
              {SIDES.map(side => <th key={side} scope="col" role="columnheader" className={styles.leader}>
                <SideMark side={side} /><AiWritten authored={authored[side]}>{names[side]}</AiWritten>
              </th>)}
              <th scope="col" role="columnheader" className={styles.since}>Ahead since</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {figures.map((figure, row) => {
              const shown = open === figure.metric.id;
              const finals = endValues(figure);
              const panel = `${rowsId}-${row}`;
              return <Fragment key={figure.metric.id}>
                <tr role="row" data-figure={figure.metric.id} data-last={row === figures.length - 1 || undefined}>
                  <th scope="row" role="rowheader" className={styles.name}>
                    <button type="button" aria-expanded={shown} aria-controls={shown ? panel : undefined} onClick={() => setOpen(shown ? null : figure.metric.id)}>
                      <span>{rowName(figure, nouns)}</span>
                      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d={shown ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4'} /></svg>
                    </button>
                  </th>
                  {turns.map(one => {
                    const index = figure.turns.indexOf(one);
                    const strength = index < 0 ? 0 : leadStrength(figure, index);
                    const led = index < 0 ? null : figure.led[index];
                    const words = led === null ? 'not recorded' : strength === 0 ? 'level' : `${names[led as 0 | 1]}, ${HOW_WIDE[strength]} lead`;
                    return <td key={one} role="cell" className={styles.square} data-on={turn === one || undefined}>
                      <span className={styles.cell} data-side={strength === 0 ? undefined : led ?? undefined} data-strength={strength} title={words} aria-hidden="true">
                        {single ? <i /> : <><i /><i /><i /><i /></>}
                      </span>
                      <span className="sr-only">{words}</span>
                    </td>;
                  })}
                  {SIDES.map(side => <td key={side} role="cell" className={styles.final}>
                    <SideMark side={side} className={styles.finalMark} />{finals[side] === undefined ? 'not recorded' : valueWords(finals[side], figure.metric)}
                  </td>)}
                  <td role="cell" className={styles.since}>{figure.ahead === null ? 'not recorded' : figure.since === null ? 'level' : `turn ${figure.since === 0 ? 1 : figure.since}`}</td>
                </tr>
                {shown && <tr role="row" id={panel} className={styles.opened} data-last={row === figures.length - 1 || undefined}>
                  <td role="cell" colSpan={turns.length + 4}>
                    <GapChart figure={figure} names={names} authored={authored} nouns={nouns} timeOf={timeOf} size="row" turn={turn} onTurn={onTurn} />
                  </td>
                </tr>}
              </Fragment>;
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
