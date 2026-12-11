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

function traitsOf(entry: unknown): Partial<Record<HexacoTrait, number>> {
  const hexaco = isObject(entry) && isObject(entry.hexaco) ? entry.hexaco : {};
  const out: Partial<Record<HexacoTrait, number>> = {};
  for (const trait of TRAIT_ORDER) {
    const value = figureOf(hexaco[trait]);
    if (value !== null) out[trait] = value;
  }
  return out;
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
          if (/^\d+(\.\d+)?$/.test(raw)) form.set(path, Number(raw));
        }}
        onKeyDown={(event) => {
          if (form.readOnly || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown')) return;
          event.preventDefault();
          setDraft(null);
          form.set(path, steppedTrait(value ?? 0.5, event.key === 'ArrowUp' ? 1 : -1));
        }}
        onFocus={() => form.tie(path)}
        onBlur={() => setDraft(null)}
      />
      <ScoreBar score={value !== null && value >= 0 && value <= 1 ? value : undefined} short />
      {problem && <p id={`${id}-problem`} className={styles.problem}><span aria-hidden="true">⚠ </span>{problem}</p>}
      {under && <p id={`${id}-under`} className={styles.under}>{under}</p>}
    </div>
  );
}

/** A leader's orders, a row that opens to a field of six lines. */
function OrdersRow({ path, name }: { path: JsonPath; name: string }): JSX.Element {
  const [open, setOpen] = React.useState(false);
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
}

/** The Leaders section's body. */
export function LeadersEditor({ leadersAt, leaders, onAdd, onMove, onRemove, phone, demoLeaders }: LeadersEditorProps): JSX.Element {
  const form = useForm();
  const named = leaders.map((entry, index) => ({
    index,
    name: (isObject(entry) ? textOf(entry.name).trim() : '') || `Leader ${index + 1}`,
    archetype: isObject(entry) ? textOf(entry.archetype).trim() : '',
    traits: traitsOf(entry),
  }));
  const addOff = leaders.length >= SCENARIO_SOURCE_LIMITS.maxLeaders ? `${SCENARIO_SOURCE_LIMITS.maxLeaders} leaders at most` : undefined;
  const listProblem = form.problems.get(pathKey(leadersAt));
  const menu = (index: number, name: string) => (
    <RowMenu
      of={name}
      items={[
        { label: 'Move up', inactive: index === 0 ? 'It is the first.' : undefined, onChoose: () => onMove(index, index - 1) },
        { label: 'Move down', inactive: index === leaders.length - 1 ? 'It is the last.' : undefined, onChoose: () => onMove(index, index + 1) },
        { label: 'Remove', inactive: leaders.length <= SCENARIO_SOURCE_LIMITS.minLeaders ? 'A run needs 2 leaders.' : undefined, onChoose: () => onRemove(index) },
      ]}
    />
  );

  const [shownLeader, setShownLeader] = React.useState(0);
  const [find, setFind] = React.useState('');
  const [openRow, setOpenRow] = React.useState<number | null>(null);
  const [drawn, setDrawn] = React.useState(LEADER_ROWS_DRAWN);
  const [active, setActive] = React.useState(0);
  const listId = React.useId();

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
            setFind(event.target.value);
            setDrawn(LEADER_ROWS_DRAWN);
            setActive(0);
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
    const needle = find.trim().toLowerCase();
    const found = named.filter(leader => !needle || leader.name.toLowerCase().includes(needle) || leader.archetype.toLowerCase().includes(needle));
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
              const next = Math.max(0, Math.min(rows.length - 1, to));
              if (next >= drawn - 1 && drawn < found.length) setDrawn(drawn + LEADER_ROWS_DRAWN);
              setActive(next);
            };
            if (event.key === 'ArrowDown') move(at + 1);
            else if (event.key === 'ArrowUp') move(at - 1);
            else if (event.key === 'Home') move(0);
            else if (event.key === 'End') move(rows.length - 1);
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
            <OrdersRow path={[...leadersAt, openRow, 'instructions']} name={named[openRow].name} />
          </div>
        )}
      </div>
    );
  }

  // One or two: side by side, the traits in one table with a Gap column.
  const pair = named.slice(0, 2);
  const { gaps, widest } = pair.length === 2 ? traitGaps(pair[0].traits, pair[1].traits) : { gaps: {}, widest: null };
  const inView = phone ? [pair[Math.min(shownLeader, pair.length - 1)]] : pair;
  const other = (leader: typeof pair[number]) => pair.find(entry => entry.index !== leader.index);
  return (
    <div className={styles.leaders}>
      {head}
      {listProblem && <p className={styles.problem}><span aria-hidden="true">⚠ </span>{listProblem}</p>}
      {phone && pair.length === 2 && (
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
            {!phone && pair.length === 2 && <th scope="col" className={styles.gapHead}>Gap</th>}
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
                  const under = phone && partner && partnerFigure !== undefined
                    ? `${partner.name} ${twoPlaces(partnerFigure)}${gap !== undefined ? ` · gap ${twoPlaces(gap)}${isWidest ? ' · widest' : ''}` : ''}`
                    : undefined;
                  return (
                    <td key={leader.index} className={styles.traitCell}>
                      <TraitField path={[...leadersAt, leader.index, 'hexaco', trait]} name={`${TRAIT_NAMES[trait]}, ${leader.name}`} under={under} />
                    </td>
                  );
                })}
                {!phone && pair.length === 2 && (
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
        {pair.map(leader => <OrdersRow key={leader.index} path={[...leadersAt, leader.index, 'instructions']} name={leader.name} />)}
      </div>
    </div>
  );
}
