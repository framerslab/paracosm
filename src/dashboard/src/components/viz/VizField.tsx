/**
 * One colony's column on the Visualization tab: its head, its field and its
 * four figures.
 *
 * The head names the leader by number, name and archetype, then the turn and
 * its year and how many are alive, and holds the field's own key, which opens
 * the colony's mood mix, ages, Earth and native counts and departments over
 * the top of the field. Escape, a press outside and Close put them away, and
 * focus goes back to the key. On a phone the pair's two names stand in the
 * head as tabs in place of the number and name, or a larger run's Leaders
 * key, which opens the ranked list over the field.
 *
 * Under the field stand morale, food, deaths and population, each with its
 * change since the turn before, which a screen reader hears as "down 2
 * points"; food reads "mo" on screen and "months" aloud.
 *
 * @module paracosm/dashboard/viz/VizField
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { AiWritten } from '../shared/AiWritten';
import { GridMetricsStrip } from './grid/GridMetricsStrip';
import type { TurnSnapshot } from './viz-types';
import styles from './VizField.module.scss';

/** A unit's words: one and more, and a short form a screen shows while a screen reader hears the words. */
interface Unit { one: string; many: string; short?: string }
const POINTS: Unit = { one: 'point', many: 'points' };
const MONTHS: Unit = { one: 'month', many: 'months', short: 'mo' };

/** A unit after its amount: "1 point", "2 points", or "mo" seen and "months" heard. */
function UnitWords({ unit, amount }: { unit: Unit; amount: number }) {
  const words = amount === 1 ? unit.one : unit.many;
  if (!unit.short) return <> {words}</>;
  return <><span aria-hidden="true"> {unit.short}</span><span className="sr-only"> {words}</span></>;
}

/** A change as an arrow and its words: the arrow seen, its way heard. */
function Change({ by, unit }: { by: number | undefined; unit?: Unit }) {
  if (by === undefined) return <>first turn</>;
  if (Math.abs(by) < 1e-9) return <>no change</>;
  const size = Math.abs(by);
  const amount = Number.isInteger(by) ? `${size}` : size.toFixed(1);
  return <><span aria-hidden="true">{by > 0 ? '↑' : '↓'} </span><span className="sr-only">{by > 0 ? 'up' : 'down'} </span>{amount}{unit && <UnitWords unit={unit} amount={Number(amount)} />}</>;
}

interface Figure {
  id: 'morale' | 'food' | 'deaths' | 'population';
  label: string;
  value: ReactNode;
  change: ReactNode;
}

/** The four figures under a field, read from its turn and the turn before. */
function figuresOf(shown: TurnSnapshot, before: TurnSnapshot | undefined): Figure[] {
  const alive = shown.cells.filter(cell => cell.alive).length;
  const aliveBefore = before?.cells.filter(cell => cell.alive).length;
  const morale = Math.round(shown.morale * 100);
  const food = shown.foodReserve;
  const foodBefore = before?.foodReserve;
  return [
    {
      id: 'morale', label: 'Morale',
      value: <><span data-figure-value="">{morale}</span>%</>,
      change: <Change by={before ? morale - Math.round(before.morale * 100) : undefined} unit={POINTS} />,
    },
    {
      id: 'food', label: 'Food',
      value: typeof food === 'number' ? <><span data-figure-value="">{food.toFixed(1)}</span><UnitWords unit={MONTHS} amount={Number(food.toFixed(1))} /></> : <span data-figure-value="">not sent</span>,
      change: typeof food !== 'number' ? <>not sent</> : <Change by={typeof foodBefore === 'number' ? Number((food - foodBefore).toFixed(1)) : undefined} unit={MONTHS} />,
    },
    {
      id: 'deaths', label: 'Deaths',
      value: <span data-figure-value="">{shown.deaths}</span>,
      change: <Change by={before ? shown.deaths - before.deaths : undefined} />,
    },
    {
      id: 'population', label: 'Population',
      value: <span data-figure-value="">{alive}</span>,
      change: <><Change by={aliveBefore === undefined ? undefined : alive - aliveBefore} />{shown.births > 0 ? `, ${shown.births} born` : ''}</>,
    },
  ];
}

/** One colony's column: its leader, its turn and the one before, and the field it holds. */
interface VizFieldProps {
  /** The leader's number among the run's, from 1. */
  number: number;
  name: string;
  nameAuthored: boolean;
  archetype: string;
  archetypeAuthored: boolean;
  /** The turn the field draws, the turn before it, and how many turns the run has. */
  shown: TurnSnapshot | undefined;
  before: TurnSnapshot | undefined;
  turns: number;
  /** The first leader chosen (amber) or the second (teal). */
  side: 'a' | 'b';
  /** Shown on a phone only when its leader is the one picked. */
  hidden?: boolean;
  /**
   * On a phone, the keys that pick the leader shown (the pair's two names as
   * tabs, or a larger run's Leaders key): they stand in the head in place of
   * the number and name, beside the field's key, with the archetype, turn and
   * people under them.
   */
  picker?: ReactNode;
  /** The field: a LivingSwarmGrid. */
  children: ReactNode;
}

/**
 * One colony's column on the Visualization tab: the head (number, name,
 * archetype, turn and year, people alive, and the field's key to its mood mix,
 * ages and departments), the field given as `children`, and the four figures
 * under it. `side` gives the column the first leader's amber or the second's
 * teal. On a phone the column of the leader not picked is `hidden`, and
 * `picker` (the pair's tabs or a larger run's Leaders key) stands in the head
 * in place of the number and name.
 */
export function VizField({ number, name, nameAuthored, archetype, archetypeAuthored, shown, before, turns, side, hidden = false, picker, children }: VizFieldProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const key = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = (restore = true) => {
    setOpen(false);
    if (restore) key.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLButtonElement>('[data-close]')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      close();
    };
    const onPress = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (panel.current?.contains(target) || key.current?.contains(target))) return;
      close(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
    };
  }, [open]);

  const alive = shown?.cells.filter(cell => cell.alive) ?? [];
  const departments = [...alive.reduce((count, cell) => count.set(cell.department || 'unknown', (count.get(cell.department || 'unknown') ?? 0) + 1), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]);
  const year = shown?.time;

  return (
    <section className={styles.column} data-testid="viz-field" data-side={side} data-place={side === 'a' ? 1 : 2} hidden={hidden}
      aria-label={`${name}'s colony`}>
      <div className={styles.head} data-testid="viz-field-head" data-picker={picker ? '' : undefined}>
        {/* Word spaces between the parts, which the row's flex layout leaves out, so the head reads as words. */}
        {picker ? <div className={styles.picker}>{picker}</div> : <span className={styles.who}>
          <span className={styles.number}>{number}</span>{' '}
          <span className={styles.name} data-type-role="leader-name"><AiWritten authored={nameAuthored}>{name}</AiWritten></span>{' '}
        </span>}
        <span className={styles.facts}>
          {archetype && <><span className={styles.archetype} title={archetype}><AiWritten authored={archetypeAuthored}>{archetype}</AiWritten></span>{' '}</>}
          {shown && <><span className={styles.when}>{shown.turn === 0 ? 'Turn 0' : `Turn ${shown.turn} of ${turns}`}{year !== undefined && year !== shown.turn ? `, ${year}` : ''}</span>{' '}</>}
          {shown && <><span className={styles.alive}>{alive.length} alive</span>{' '}</>}
        </span>
        <button ref={key} type="button" className={styles.detailsKey} aria-expanded={open} aria-controls={`${id}-details`} aria-haspopup="dialog"
          aria-label="Mood, ages, departments" title="Mood, ages, departments" disabled={!shown} onClick={() => open ? close() : setOpen(true)}>
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path d="M3 15V9M7.5 15V4M12 15v-7M16 15H2" /></svg>
          <span className={styles.detailsWords}>Mood, ages, departments</span>
        </button>
      </div>
      <div className={styles.field}>
        {children}
        {open && shown && (
          <div ref={panel} id={`${id}-details`} role="dialog" aria-label={`${name}: mood, ages, departments`} className={styles.details}>
            <div className={styles.detailsHead}>
              <h3>Mood mix, ages and departments, turn {shown.turn}</h3>
              <button type="button" data-close="" className={styles.close} aria-label="Close" onClick={() => close()}>×</button>
            </div>
            <GridMetricsStrip snapshot={shown} sideColor={`var(--field-tile-${side})`} />
            <p className={styles.departments}>
              {departments.map(([department, count]) => <span key={department}>{department} {count}</span>)}
            </p>
          </div>
        )}
      </div>
      {shown && (
        <dl className={styles.figures} data-testid="viz-field-figures" aria-label={`${name}, turn ${shown.turn}, in 4 figures`}>
          {figuresOf(shown, before).map(figure => (
            <div key={figure.id} data-figure={figure.id}>
              <dt>{figure.label}</dt>
              <dd className={styles.value}>{figure.value}</dd>
              <dd className={styles.change} data-figure-change="">{figure.change}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
