/**
 * The Event Log's row of controls: Find, the kinds, the leader and the turns,
 * then what else is set (a tool that Show in Event Log named) and Reset
 * filters. One row at every width: where the row has no room for them all, in
 * its own type size, it holds Find and a Filters key, whose sheet holds the
 * leader, the turns and the kinds, and what is set stands on a line under it.
 *
 * Stateless but for what is open and what is being typed: the panel owns the
 * `LogFilters` and changes them through `onFiltersChange`.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { SimEvent } from '../../hooks/useSSE';
import { Placeholder } from '../shared/Loading';
import { keepTabInside, useDismiss, usePlace } from '../shared/popover';
import {
  emptyFilters,
  extractAvailableFacets,
  hasLogFilter,
  sheetFilterCount,
  turnRangeOf,
  type LogFacets,
  type LogFilters,
} from './EventLogPanel.helpers';
import { LOG_WORDS, kindsWords } from './eventLogWords';
import styles from './EventLogFilterBar.module.scss';

/** The width from which the row holds every control, in its own type size: at 200 per cent text it folds as on a phone. */
const WHOLE_ROW_EM = 64;

interface EventLogFilterBarProps {
  events: readonly SimEvent[];
  filters: LogFilters;
  onFiltersChange: (next: LogFilters) => void;
  /** The log's count, where the tab row has no room for it: it stands under the controls. */
  count?: ReactNode;
}

type Change = (patch: Partial<LogFilters>) => void;

/** Whether `row` is at least `ems` wide in its own type size, which `em`, a box one em wide, tells. */
function useRoomFor(ems: number, row: RefObject<HTMLElement | null>, em: RefObject<HTMLElement | null>): boolean {
  const [room, setRoom] = useState(true);
  useLayoutEffect(() => {
    const box = row.current;
    const probe = em.current;
    if (!box || !probe) return undefined;
    const measure = () => setRoom(box.clientWidth + 0.5 >= ems * probe.getBoundingClientRect().width);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(probe);
    return () => observer.disconnect();
  }, [ems, row, em]);
  return room;
}

function Chevron() {
  return (
    <svg className={styles.chevron} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M3.5 6L8 10.5L12.5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Cross() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M3.5 3.5L12.5 12.5M12.5 3.5L3.5 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function CrossKey({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <button type="button" className={styles.cross} aria-label={name} onClick={onPress}><Cross /></button>
  );
}

function Find({ query, onChange, field }: { query: string; onChange: Change; field: RefObject<HTMLInputElement | null> }) {
  return (
    <div className={styles.find}>
      <svg className={styles.magnifier} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
        <circle cx="7.5" cy="7.5" r="5" /><path d="M11.5 11.5l4.5 4.5" />
      </svg>
      <input
        ref={field}
        type="search"
        className={styles.findField}
        aria-label={LOG_WORDS.findName}
        placeholder={LOG_WORDS.find}
        value={query}
        spellCheck={false}
        autoComplete="off"
        onChange={event => onChange({ query: event.target.value })}
      />
      {query !== '' && <CrossKey name={LOG_WORDS.clearFind} onPress={() => { onChange({ query: '' }); field.current?.focus(); }} />}
    </div>
  );
}

/** A tick box for each kind of event the run holds, with its count, and for a kind an address names that the run has none of. */
function KindBoxes({ facets, types, onChange }: { facets: LogFacets; types: LogFilters['types']; onChange: Change }) {
  const kinds = [...new Set([...facets.types, ...types])].sort();
  const toggle = (type: string) => {
    const next = new Set(types);
    if (!next.delete(type)) next.add(type);
    onChange({ types: next });
  };
  return (
    <>
      <p className={styles.hint}>{LOG_WORDS.kindsHint}</p>
      <div role="group" aria-label={LOG_WORDS.kinds}>
        {kinds.map(type => (
          <label key={type} className={styles.kind}>
            <input type="checkbox" className={styles.box} checked={types.has(type)} onChange={() => toggle(type)} />
            <span className={styles.kindName} translate="no">{type}</span>
            <span className={styles.kindCount}>{(facets.counts.get(type) ?? 0).toLocaleString('en-US')}</span>
          </label>
        ))}
      </div>
    </>
  );
}

/** The kinds: a key that says how many show, over a list of tick boxes. */
function Kinds({ facets, types, onChange }: { facets: LogFacets; types: LogFilters['types']; onChange: Change }) {
  const [open, setOpen] = useState(false);
  const key = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, box, key);
  const place = usePlace(open, close, box, key);
  return (
    <div
      className={styles.anchor}
      onBlur={event => {
        // Tab past its last box leaves the list, which would stand over what Tab reaches next.
        if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close();
      }}
    >
      <button ref={key} type="button" className={styles.key} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {kindsWords(facets.types.length, types.size)}<Chevron />
      </button>
      {open && (
        <div ref={box} role="dialog" aria-label={LOG_WORDS.kinds} className={styles.popover} style={place}>
          <div className={styles.head}>
            <span>{LOG_WORDS.kinds}</span>
            <CrossKey name={LOG_WORDS.close} onPress={() => { close(); key.current?.focus(); }} />
          </div>
          <KindBoxes facets={facets} types={types} onChange={onChange} />
        </div>
      )}
    </div>
  );
}

function Leader({ actors, leader, onChange }: { actors: string[]; leader: string | null; onChange: Change }) {
  // A leader an address names stands in the list before the run's own events bring it.
  const names = leader !== null && !actors.includes(leader) ? [leader, ...actors] : actors;
  return (
    <span className={styles.select}>
      <select aria-label={LOG_WORDS.leader} value={leader ?? ''} onChange={event => onChange({ leader: event.target.value || null })}>
        <option value="">{LOG_WORDS.allLeaders}</option>
        {names.map(name => <option key={name} value={name}>{name}</option>)}
      </select>
      <Chevron />
    </span>
  );
}

/**
 * The turns, from and to. What is typed applies at once, whichever end is the
 * larger; the fields keep it as typed until focus leaves them, then say the
 * filter that is set, so typing "12" over "6" never moves the other end to
 * turn 1 on the way. An emptied field keeps the last turn it held.
 */
function Turns({ range, maxTurn, onChange, words }: { range: LogFilters['turnRange']; maxTurn: number; onChange: Change; words: 'row' | 'sheet' }) {
  const group = useRef<HTMLDivElement>(null);
  const set = { from: String(range ? range[0] : 0), to: String(range ? range[1] : maxTurn) };
  const [typed, setTyped] = useState<{ from: string; to: string } | null>(null);
  const shown = typed ?? set;
  // The turn each field last held, by the field: the filter set puts the smaller first, whichever field it was typed in.
  const held = useRef(set);
  if (typed === null) held.current = set;
  const type = (end: 'from' | 'to', text: string) => {
    const next = { ...shown, [end]: text };
    setTyped(next);
    if (text.trim() !== '') held.current = { ...held.current, [end]: text };
    // An emptied end keeps the turn it held, so the other end can still be set.
    const from = Number(next.from.trim() === '' ? held.current.from : next.from);
    const to = Number(next.to.trim() === '' ? held.current.to : next.to);
    if (Number.isFinite(from) && Number.isFinite(to)) onChange({ turnRange: turnRangeOf(from, to, maxTurn) });
  };
  const field = (end: 'from' | 'to') => (
    <input
      type="number"
      inputMode="numeric"
      className={styles.turnField}
      aria-label={end === 'from' ? LOG_WORDS.from : LOG_WORDS.to}
      min={0}
      max={maxTurn}
      value={shown[end]}
      onChange={event => type(end, event.target.value)}
    />
  );
  return (
    <div
      ref={group}
      role="group"
      aria-label={LOG_WORDS.turns}
      tabIndex={-1}
      className={styles.turns}
      onBlur={event => {
        if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setTyped(null);
      }}
    >
      {words === 'row' && <span aria-hidden="true">{LOG_WORDS.turns}</span>}
      {words === 'sheet' && <span aria-hidden="true">{LOG_WORDS.from}</span>}
      {field('from')}
      <span aria-hidden="true">{LOG_WORDS.to.toLowerCase()}</span>
      {field('to')}
      {range && <CrossKey name={LOG_WORDS.clearTurns} onPress={() => { setTyped(null); onChange({ turnRange: null }); group.current?.focus(); }} />}
    </div>
  );
}

interface NarrowProps {
  facets: LogFacets;
  filters: LogFilters;
  onChange: Change;
  /** The leader filter and the turn filter are drawn. */
  leaders: boolean;
  turns: boolean;
}

/** The Filters key of a narrow row, and its sheet. */
function FiltersSheet({ facets, filters, onChange, leaders, turns, keyRef }: NarrowProps & { keyRef: RefObject<HTMLButtonElement | null> }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, box, keyRef);
  // The sheet takes focus as it opens (its Close key), and Tab stays in it.
  useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('button')?.focus();
  }, [open]);
  const set = sheetFilterCount(filters);
  return (
    <>
      <button ref={keyRef} type="button" className={styles.key} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        {set > 0 ? `${LOG_WORDS.filters}, ${set}` : LOG_WORDS.filters}
      </button>
      {open && (
        <div className={styles.backdrop}>
          <div ref={box} role="dialog" aria-modal="true" aria-label={LOG_WORDS.filters} className={styles.sheet} onKeyDown={keepTabInside}>
            <div className={styles.head}>
              <span>{LOG_WORDS.filters}</span>
              <CrossKey name={LOG_WORDS.close} onPress={() => { close(); keyRef.current?.focus(); }} />
            </div>
            {/* The two short controls first: the kinds' long list would hold them under the sheet's edge. */}
            {leaders && (
              <section className={styles.part} aria-label={LOG_WORDS.leader}>
                <h3>{LOG_WORDS.leader}</h3>
                <Leader actors={facets.actors} leader={filters.leader} onChange={onChange} />
              </section>
            )}
            {turns && (
              <section className={styles.part} aria-label={LOG_WORDS.turns}>
                <h3>{LOG_WORDS.turns}</h3>
                <Turns range={filters.turnRange} maxTurn={facets.maxTurn} onChange={onChange} words="sheet" />
              </section>
            )}
            <section className={styles.part} aria-label={LOG_WORDS.kinds}>
              <h3>{LOG_WORDS.kinds}</h3>
              <KindBoxes facets={facets} types={filters.types} onChange={onChange} />
            </section>
          </div>
        </div>
      )}
    </>
  );
}

/** The row of controls as outlines, for a run that is still being read. */
export function EventLogControlsOutline() {
  return (
    <div className={styles.bar}>
      <div className={styles.row}>
        <Placeholder className={styles.outlineFind} />
        <Placeholder className={styles.outlineKey} />
        <Placeholder className={styles.outlineKey} />
      </div>
    </div>
  );
}

/** The row of controls over the log's rows, and under it on a phone the count and what is set. */
export function EventLogFilterBar({ events, filters, onFiltersChange, count }: EventLogFilterBarProps) {
  const facets = useMemo(() => extractAvailableFacets(events), [events]);
  const row = useRef<HTMLDivElement>(null);
  const em = useRef<HTMLSpanElement>(null);
  const find = useRef<HTMLInputElement>(null);
  const filtersKey = useRef<HTMLButtonElement>(null);
  const whole = useRoomFor(WHOLE_ROW_EM, row, em);
  const active = hasLogFilter(filters);

  const change: Change = patch => onFiltersChange({ ...filters, ...patch });
  // A key that goes with what it clears hands its focus on: to Find, or on a phone to Filters, which opens no keyboard.
  const handOn = () => (whole ? find : filtersKey).current?.focus();

  // As much as the run can be narrowed by, and what an address has set all the same, so no filter acts unseen.
  const leaders = facets.actors.length > 1 || filters.leader !== null;
  const turns = facets.maxTurn > 3 || filters.turnRange !== null;

  const tool = filters.toolHash !== '' && (
    <span className={styles.tool}>
      <span className="sr-only">{LOG_WORDS.tool} </span>
      <span className={styles.toolName} title={filters.toolHash} translate="no">{filters.toolHash}</span>
      <CrossKey name={LOG_WORDS.clearTool} onPress={() => { change({ toolHash: '', toolExact: false }); handOn(); }} />
    </span>
  );
  const reset = active && (
    <button type="button" className={styles.key} onClick={() => { onFiltersChange(emptyFilters()); handOn(); }}>{LOG_WORDS.reset}</button>
  );

  return (
    <div className={styles.bar}>
      <div ref={row} className={styles.row} data-row="event log controls">
        <span ref={em} className={styles.em} aria-hidden="true" />
        <Find query={filters.query} onChange={change} field={find} />
        {whole ? (
          <>
            {(facets.types.length > 0 || filters.types.size > 0) && <Kinds facets={facets} types={filters.types} onChange={change} />}
            {leaders && <Leader actors={facets.actors} leader={filters.leader} onChange={change} />}
            {turns && <Turns range={filters.turnRange} maxTurn={facets.maxTurn} onChange={change} words="row" />}
            {tool}
            {reset}
          </>
        ) : (
          <FiltersSheet facets={facets} filters={filters} onChange={change} leaders={leaders} turns={turns} keyRef={filtersKey} />
        )}
      </div>
      {(count || (!whole && (tool || reset))) && (
        <div className={styles.under}>
          {count}
          {!whole && reset}
          {!whole && tool}
        </div>
      )}
    </div>
  );
}
