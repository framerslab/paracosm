/**
 * The form's Leaders section: the leaders the scenario's default preset
 * names, the pair a run starts with unless Run is told otherwise.
 *
 * At two they stand side by side: a name and an archetype each, their six
 * traits in one table (a row a trait, a column a leader and a Gap column,
 * each figure over Run's own score bar, the widest gap marked), and each
 * leader's orders in a row that opens under the table. Below 600 px one
 * leader is in view behind a switch of two names, each trait carrying the
 * other leader's figure and the gap under it. From three leaders the
 * section is a list with a find field, one leader open at a time, and the
 * table names each trait's highest and lowest leader.
 *
 * The trait names, their order and the score bar are Run's own, so a
 * leader reads here as on Run.
 *
 * @module paracosm/dashboard/studio/creator/LeadersEditor
 */
import * as React from 'react';
import styles from './LeadersEditor.module.scss';
import { AddKey, RowMenu, TextField, fieldDomKey, useForm } from './formFields.js';
import { valueAt } from './jsonEdit.js';
import { pathKey, type JsonPath } from './jsonLines.js';
import { ScoreBar, TRAIT_ORDER, traitShown, type HexacoTrait } from '../../quickstart/first-screen/ScoreRows.js';
import { TRAIT_NAMES } from '../../quickstart/first-screen/words.js';
import { SCENARIO_SOURCE_LIMITS } from '../../../../../engine/schema/scenario-source.js';

/** How much Up and Down move a trait's figure. */
export const TRAIT_STEP = 0.05;
/** How many rows of the list from three leaders are drawn at a time. */
export const LEADER_ROWS_DRAWN = 40;
/**
 * Below this width of the section (the pane's split moved toward the form's
 * edge), the name and Gap columns narrow so each leader's figure keeps room.
 */
export const LEADERS_TIGHT_WIDTH = 420;
/** Below this width of the section, a pair shows one leader at a time behind the switch of two names, as on a phone. */
export const LEADERS_ONE_AT_A_TIME_WIDTH = 350;

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function figureOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** A figure to two places, as the Gap column and the other leader's line show it: "0.70". */
export function twoPlaces(value: number): string {
  return value.toFixed(2);
}

/** A trait's figure moved by one step of the arrow keys, from where it stands, held to 0 and 1. */
export function steppedTrait(value: number, by: 1 | -1): number {
  const next = Math.round((value + by * TRAIT_STEP) * 1e6) / 1e6;
  return Math.min(1, Math.max(0, next));
}

/** The gap of each trait between two leaders, and the trait whose gap is the widest (the first, where two are as wide). */
export function traitGaps(a: Partial<Record<HexacoTrait, number>>, b: Partial<Record<HexacoTrait, number>>): { gaps: Partial<Record<HexacoTrait, number>>; widest: HexacoTrait | null } {
  const gaps: Partial<Record<HexacoTrait, number>> = {};
  let widest: HexacoTrait | null = null;
  for (const trait of TRAIT_ORDER) {
    const [x, y] = [a[trait], b[trait]];
    if (x === undefined || y === undefined) continue;
    const gap = Math.round(Math.abs(x - y) * 1e6) / 1e6;
    gaps[trait] = gap;
    if (widest === null || gap > (gaps[widest] ?? -1)) widest = trait;
  }
  return { gaps, widest };
}

/** Each trait's highest and lowest leader, in words: "highest Aria Chen 0.95 · lowest Dietrich Voss 0.25". */
export function traitSpread(leaders: ReadonlyArray<{ name: string; traits: Partial<Record<HexacoTrait, number>> }>, trait: HexacoTrait): string | null {
  let high: { name: string; value: number } | null = null;
  let low: { name: string; value: number } | null = null;
  for (const leader of leaders) {
    const value = leader.traits[trait];
    if (value === undefined) continue;
    if (!high || value > high.value) high = { name: leader.name, value };
    if (!low || value < low.value) low = { name: leader.name, value };
  }
  if (!high || !low) return null;
  return `highest ${high.name} ${twoPlaces(high.value)} · lowest ${low.name} ${twoPlaces(low.value)}`;
}

/**
 * A leader's traits the comparisons count: the figures from 0 to 1. A figure
 * outside them is a problem the field names, and never the widest gap, the
 * highest or the lowest.
 */
export function traitsOf(entry: unknown): Partial<Record<HexacoTrait, number>> {
  const hexaco = isObject(entry) && isObject(entry.hexaco) ? entry.hexaco : {};
  const out: Partial<Record<HexacoTrait, number>> = {};
  for (const trait of TRAIT_ORDER) {
    const value = figureOf(hexaco[trait]);
    if (value !== null && value >= 0 && value <= 1) out[trait] = value;
  }
  return out;
}

/**
 * What a trait field's typed text writes: a figure ("0.5", ".5" and "0." are
 * figures), the trait's removal for an empty field (each trait is optional),
 * or nothing yet for a draft such as ".".
 */
export function traitWrite(raw: string): { figure: number } | 'clear' | null {
  if (raw === '') return 'clear';
  if (/^(\d+\.?\d*|\.\d+)$/.test(raw)) return { figure: Number(raw) };
  return null;
}

/** Where the leader at `at` stands after the one at `from` moves to `to`. */
export function followMove(at: number | null, from: number, to: number): number | null {
  if (at === null) return null;
  if (at === from) return to;
  if (from < at && to >= at) return at - 1;
  if (from > at && to <= at) return at + 1;
  return at;
}

/** Where the leader at `at` stands after the one at `index` is removed; null when it is that one. */
export function followRemove(at: number | null, index: number): number | null {
  if (at === null || at === index) return null;
  return at > index ? at - 1 : at;
}

/**
 * Why Remove is off for a list of `count` leaders: at two, the pair a run
 * starts with. One leader is a problem, and Remove takes the list to none,
 * which Run fills at the start.
 */
export function removeOff(count: number): string | undefined {
  return count === SCENARIO_SOURCE_LIMITS.minLeaders ? `A run needs ${SCENARIO_SOURCE_LIMITS.minLeaders} leaders.` : undefined;
}

/** A trait's figure field: any value from 0 to 1, shown as the file writes it; Up and Down move it by 0.05. */
function TraitField({ path, name, under }: { path: JsonPath; name: string; under?: string }): JSX.Element {
  const form = useForm();
  const held = valueAt(form.root, path);
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = draft ?? (typeof held === 'number' ? String(held) : '');
  const problem = form.problems.get(pathKey(path));
  const id = React.useId();
  const value = figureOf(held);
  return (
    <div className={styles.trait} data-field-path={fieldDomKey(path)} data-marked={form.marked === pathKey(path) || undefined} data-problem={!!problem || undefined}>
      <input
        type="text"
        inputMode="decimal"
        className={styles.traitInput}
        aria-label={name}
        aria-invalid={!!problem}
        aria-describedby={[problem ? `${id}-problem` : null, under ? `${id}-under` : null].filter(Boolean).join(' ') || undefined}
        value={shown}
        readOnly={form.readOnly}
        onChange={(event) => {
          const raw = event.target.value.trim();
          if (!/^\d*\.?\d*$/.test(raw)) return;
          setDraft(raw);
          const write = traitWrite(raw);
          if (write !== null && write !== 'clear') form.set(path, write.figure);
        }}
        onKeyDown={(event) => {
          if (form.readOnly || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
          event.preventDefault();
          setDraft(null);
          form.set(path, steppedTrait(value ?? 0.5, event.key === 'ArrowUp' ? 1 : -1));
        }}
        onFocus={() => form.tie(path)}
        onBlur={() => {
          // An emptied field takes the trait out of the file: each trait is optional.
          if (draft !== null && traitWrite(draft) === 'clear' && held !== undefined && !form.readOnly) form.remove(path);
          setDraft(null);
        }}
      />
      <ScoreBar score={value !== null && value >= 0 && value <= 1 ? value : undefined} short />
      {problem && <p id={`${id}-problem`} className={styles.problem}><span aria-hidden="true">⚠ </span>{problem}</p>}
      {under && <p id={`${id}-under`} className={styles.under}>{under}</p>}
    </div>
  );
}

/** A leader's orders, a row that opens to a field of six lines; `reveal` (a count that grows) opens it for a link to its field. */
function OrdersRow({ path, name, reveal }: { path: JsonPath; name: string; reveal?: number }): JSX.Element {
  const [open, setOpen] = React.useState(false);
  React.useLayoutEffect(() => {
    if (reveal) setOpen(true);
  }, [reveal]);
  const id = React.useId();
  const words = `${name}'s orders`;
  return (
    <div className={styles.orders}>
      <button type="button" className={styles.ordersKey} aria-expanded={open} aria-controls={`${id}-orders`} onClick={() => setOpen(!open)}>
        <span>{words}</span>
        <span aria-hidden="true" className={styles.chevron}>{open ? '−' : '+'}</span>
      </button>
      <div id={`${id}-orders`} hidden={!open}>
        {open && <TextField path={path} label={words} rows={6} hint="What this leader is told before the first turn." />}
      </div>
    </div>
  );
}

/** Where the leaders are, how many a run on the host's key plays, and the section's list changes. */
export interface LeadersEditorProps {
  /** The default preset's leaders list. */
  leadersAt: JsonPath;
  leaders: readonly unknown[];
  onAdd: () => void;
  onMove: (from: number, to: number) => void;
  onRemove: (index: number) => void;
  /** Below 600 px one leader of a pair is in view at a time. */
  phone: boolean;
  /** How many leaders the free demo plays, on the host's key; null otherwise. */
  demoLeaders: number | null;
  /**
   * A link to a field of the file (the JSON's caret line, a press in the
   * preview): when it is a leader's, that leader comes into view (the
   * switch's name, the list's row, its orders) before the field takes the
   * focus. `n` grows with each link.
   */
  reveal?: { path: JsonPath; n: number } | null;
}

/** The Leaders section's body. */
export function LeadersEditor({ leadersAt, leaders, onAdd, onMove, onRemove, phone, demoLeaders, reveal = null }: LeadersEditorProps): JSX.Element {
  const form = useForm();
  const named = leaders.map((entry, index) => ({
    index,
    name: (isObject(entry) ? textOf(entry.name).trim() : '') || `Leader ${index + 1}`,
    archetype: isObject(entry) ? textOf(entry.archetype).trim() : '',
    traits: traitsOf(entry),
  }));
  const addOff = leaders.length >= SCENARIO_SOURCE_LIMITS.maxLeaders ? `${SCENARIO_SOURCE_LIMITS.maxLeaders} leaders at most` : undefined;
  const listProblem = form.problems.get(pathKey(leadersAt));
  const [shownLeader, setShownLeader] = React.useState(0);
  const [find, setFind] = React.useState('');
  const [openRow, setOpenRow] = React.useState<number | null>(null);
  const [drawn, setDrawn] = React.useState(LEADER_ROWS_DRAWN);
  const [active, setActive] = React.useState(0);
  const [ordersReveal, setOrdersReveal] = React.useState<{ index: number; n: number } | null>(null);
  const listId = React.useId();
  const needle = find.trim().toLowerCase();
  const matches = (leader: { name: string; archetype: string }, words: string) => !words || leader.name.toLowerCase().includes(words) || leader.archetype.toLowerCase().includes(words);

  // The open leader and the one in view follow a move and a removal, so the fields stay on the same leader.
  const menu = (index: number, name: string) => (
    <RowMenu
      of={name}
      items={[
        { label: 'Move up', inactive: index === 0 ? 'It is the first.' : undefined, onChoose: () => moveLeader(index, index - 1) },
        { label: 'Move down', inactive: index === leaders.length - 1 ? 'It is the last.' : undefined, onChoose: () => moveLeader(index, index + 1) },
        { label: 'Remove', inactive: removeOff(leaders.length), onChoose: () => removeLeader(index) },
      ]}
    />
  );
  const moveLeader = (from: number, to: number) => {
    onMove(from, to);
    setOpenRow(at => followMove(at, from, to));
    setShownLeader(at => followMove(at, from, to) ?? 0);
  };
  const removeLeader = (index: number) => {
    onRemove(index);
    setOpenRow(at => followRemove(at, index));
    setShownLeader(at => followRemove(at, index) ?? 0);
  };

  // A link to a leader's field: that leader comes into view before the field is looked for.
  React.useLayoutEffect(() => {
    if (!reveal) return;
    const { path } = reveal;
    if (path.length <= leadersAt.length || leadersAt.some((part, at) => path[at] !== part)) return;
    const index = path[leadersAt.length];
    if (typeof index !== 'number' || !named[index]) return;
    if (leaders.length >= 3) {
      if (!matches(named[index], needle)) setFind('');
      setOpenRow(index);
    } else {
      setShownLeader(index);
    }
    if (path[leadersAt.length + 1] === 'instructions') setOrdersReveal({ index, n: reveal.n });
  }, [reveal]);

  // The section's own width, which the split between the panes moves.
  const [width, setWidth] = React.useState<number | null>(null);
  const watcher = React.useRef<ResizeObserver | null>(null);
  const measure = React.useCallback((element: HTMLDivElement | null) => {
    watcher.current?.disconnect();
    watcher.current = null;
    if (!element) return;
    // A closed section measures 0: the last width stands until it opens.
    const first = element.getBoundingClientRect().width;
    if (first > 0) setWidth(first);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(entries => {
      const box = entries[0]?.contentRect;
      if (box && box.width > 0) setWidth(box.width);
    });
    observer.observe(element);
    watcher.current = observer;
  }, []);
  const oneAtATime = phone || (width !== null && width < LEADERS_ONE_AT_A_TIME_WIDTH);
  const tight = !phone && width !== null && width < LEADERS_TIGHT_WIDTH;
  const ordersRevealOf = (index: number) => (ordersReveal?.index === index ? ordersReveal.n : undefined);

  const head = (
    <div className={styles.head}>
      {leaders.length > 0 && (
        <p className={styles.note}>
          {leaders.length >= 3 && demoLeaders !== null && leaders.length > demoLeaders
            ? `The free demo plays the first ${demoLeaders} leaders.`
            : 'The leaders a run starts with.'}
        </p>
      )}
      {leaders.length >= 3 && (
        <input
          type="search"
          className={styles.find}
          placeholder="Find a leader…"
          aria-label="Find a leader"
          value={find}
          onChange={(event) => {
            const words = event.target.value.trim().toLowerCase();
            setFind(event.target.value);
            setDrawn(LEADER_ROWS_DRAWN);
            setActive(0);
            if (openRow !== null && named[openRow] && !matches(named[openRow], words)) setOpenRow(null);
          }}
        />
      )}
      {leaders.length > 0 && <AddKey label="Add a leader" inactive={addOff} onAdd={onAdd} />}
    </div>
  );

  // No leaders: two outlined columns, the first holding the key that adds them.
  if (leaders.length === 0) {
    return (
      <div className={styles.leaders}>
        {listProblem && <p className={styles.problem}><span aria-hidden="true">⚠ </span>{listProblem}</p>}
        <div className={styles.emptyPair}>
          <div className={styles.emptyColumn}>
            <p>Add the two leaders a run starts with.</p>
            <AddKey label="Add a leader" inactive={addOff} onAdd={onAdd} />
          </div>
          <div className={styles.emptyColumn} aria-hidden="true" />
        </div>
      </div>
    );
  }

  // From three: a list with a find field, one leader open at a time.
  if (leaders.length >= 3) {
    const found = named.filter(leader => matches(leader, needle));
    const rows = found.slice(0, drawn);
    const at = Math.min(active, Math.max(0, rows.length - 1));
    return (
      <div className={styles.leaders}>
        {head}
        {listProblem && <p className={styles.problem}><span aria-hidden="true">⚠ </span>{listProblem}</p>}
        <table className={styles.spread}>
          <caption className={styles.caption}>Each trait's highest and lowest leader</caption>
          <tbody>
            {TRAIT_ORDER.map(trait => (
              <tr key={trait}>
                <th scope="row" className={styles.traitName}>{traitShown(trait)}</th>
                <td className={styles.spreadWords}>{traitSpread(named, trait) ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul
          role="listbox"
          aria-label="Leaders"
          tabIndex={0}
          aria-activedescendant={rows.length > 0 ? `${listId}-leader-${rows[at].index}` : undefined}
          className={styles.list}
          onScroll={(event) => {
            const el = event.currentTarget;
            if (drawn < found.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 112) setDrawn(drawn + LEADER_ROWS_DRAWN);
          }}
          onKeyDown={(event) => {
            const move = (to: number) => {
              const next = Math.max(0, Math.min(found.length - 1, to));
              if (next >= drawn - 1 && drawn < found.length) setDrawn(Math.max(drawn + LEADER_ROWS_DRAWN, next + 1));
              setActive(next);
              const target = found[next];
              if (target) {
                window.requestAnimationFrame(() => {
                  document.getElementById(`${listId}-leader-${target.index}`)?.scrollIntoView({ block: 'nearest' });
                });
              }
            };
            if (event.key === 'ArrowDown') move(at + 1);
            else if (event.key === 'ArrowUp') move(at - 1);
            else if (event.key === 'Home') move(0);
            else if (event.key === 'End') move(found.length - 1);
            else if (event.key === 'Enter' && rows[at]) setOpenRow(openRow === rows[at].index ? null : rows[at].index);
            else return;
            event.preventDefault();
          }}
        >
          {rows.map((leader, position) => (
            <li
              key={leader.index}
              id={`${listId}-leader-${leader.index}`}
              role="option"
              aria-selected={position === at}
              aria-expanded={openRow === leader.index}
              className={styles.listRow}
              onClick={() => {
                setActive(position);
                setOpenRow(openRow === leader.index ? null : leader.index);
              }}
            >
              <span className={styles.rowName} translate="no">{leader.name}</span>
              <span className={styles.rowArchetype}>{leader.archetype}</span>
            </li>
          ))}
        </ul>
        {openRow !== null && named[openRow] && (
          <div className={styles.open} role="group" aria-label={named[openRow].name}>
            <div className={styles.openHead}>
              <TextField path={[...leadersAt, openRow, 'name']} label="Name" />
              <TextField path={[...leadersAt, openRow, 'archetype']} label="Archetype" />
              {menu(openRow, named[openRow].name)}
            </div>
            <div className={styles.openTraits}>
              {TRAIT_ORDER.map(trait => (
                <label key={trait} className={styles.openTrait}>
                  <span className={styles.traitName}>{traitShown(trait)}</span>
                  <TraitField path={[...leadersAt, openRow, 'hexaco', trait]} name={`${TRAIT_NAMES[trait]}, ${named[openRow].name}`} />
                </label>
              ))}
            </div>
            <OrdersRow key={openRow} path={[...leadersAt, openRow, 'instructions']} name={named[openRow].name} reveal={ordersRevealOf(openRow)} />
          </div>
        )}
      </div>
    );
  }

  // One or two: side by side, the traits in one table with a Gap column.
  const pair = named.slice(0, 2);
  const { gaps, widest } = pair.length === 2 ? traitGaps(pair[0].traits, pair[1].traits) : { gaps: {}, widest: null };
  const inView = oneAtATime ? [pair[Math.min(shownLeader, pair.length - 1)]] : pair;
  const other = (leader: typeof pair[number]) => pair.find(entry => entry.index !== leader.index);
  return (
    <div className={styles.leaders} ref={measure} data-tight={tight || undefined}>
      {head}
      {listProblem && <p className={styles.problem}><span aria-hidden="true">⚠ </span>{listProblem}</p>}
      {oneAtATime && pair.length === 2 && (
        <div role="tablist" aria-label="Leader in view" className={styles.switch}>
          {pair.map((leader, position) => (
            <button
              key={leader.index}
              type="button"
              role="tab"
              aria-selected={inView[0].index === leader.index}
              className={styles.switchKey}
              onClick={() => setShownLeader(position)}
            >
              <span translate="no">{leader.name}</span>
            </button>
          ))}
        </div>
      )}
      <div className={styles.names} data-count={inView.length}>
        {inView.map(leader => (
          <div key={leader.index} className={styles.nameColumn}>
            <TextField path={[...leadersAt, leader.index, 'name']} label="Name" />
            <TextField path={[...leadersAt, leader.index, 'archetype']} label="Archetype" />
            {menu(leader.index, leader.name)}
          </div>
        ))}
      </div>
      <table className={styles.traits}>
        <thead>
          <tr>
            <th scope="col" className={styles.traitHead}><span className={styles.hidden}>Trait</span></th>
            {inView.map(leader => <th key={leader.index} scope="col" className={styles.leaderHead} translate="no">{leader.name}</th>)}
            {!oneAtATime && pair.length === 2 && <th scope="col" className={styles.gapHead}>Gap</th>}
          </tr>
        </thead>
        <tbody>
          {TRAIT_ORDER.map(trait => {
            const gap = gaps[trait];
            const isWidest = widest === trait;
            return (
              <tr key={trait} data-widest={isWidest || undefined}>
                <th scope="row" className={styles.traitName}>{traitShown(trait)}</th>
                {inView.map(leader => {
                  const partner = other(leader);
                  const partnerFigure = partner?.traits[trait];
                  const under = oneAtATime && partner && partnerFigure !== undefined
                    ? `${partner.name} ${twoPlaces(partnerFigure)}${gap !== undefined ? ` · gap ${twoPlaces(gap)}${isWidest ? ' · widest' : ''}` : ''}`
                    : undefined;
                  return (
                    <td key={leader.index} className={styles.traitCell}>
                      <TraitField path={[...leadersAt, leader.index, 'hexaco', trait]} name={`${TRAIT_NAMES[trait]}, ${leader.name}`} under={under} />
                    </td>
                  );
                })}
                {!oneAtATime && pair.length === 2 && (
                  <td className={styles.gap} aria-label={gap !== undefined ? `${TRAIT_NAMES[trait]}, gap ${twoPlaces(gap)}${isWidest ? ', widest' : ''}` : undefined}>
                    {gap !== undefined ? `${twoPlaces(gap)}${isWidest ? ' · widest' : ''}` : ''}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div className={styles.ordersRows}>
        {pair.map(leader => <OrdersRow key={leader.index} path={[...leadersAt, leader.index, 'instructions']} name={leader.name} reveal={ordersRevealOf(leader.index)} />)}
      </div>
    </div>
  );
}
