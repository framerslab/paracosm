/**
 * The Library's control row above the table: the search, the date range
 * and the scenario filter, one row from 600 px; on a phone the search and
 * a Filters key, whose sheet holds the range, the scenario and Sort by.
 * Under it, a line of what is set (on a phone), and one line for each
 * filter an old link carries (`mode`, `leader`) with its Remove key, so no
 * filter acts unseen.
 *
 * Every popover and sheet closes by Escape, a press outside and its Close
 * key, and gives focus back to the key that opened it.
 *
 * @module paracosm/dashboard/library/ControlRow
 */
import * as React from 'react';
import styles from './ControlRow.module.scss';
import { RANGE_PRESETS, RANGE_WORDS, parseDay, rangeActive, rangeWords, type DateRange, type RangePreset } from './dateRange.js';
import { COLUMN_WORDS, sortKeyWords, sortWords } from './libraryRows.js';
import { RUN_SORT_KEYS, type RunSortKey, type RunSortOrder } from '../../../../server/services/run-groups.js';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { offlineName } from './offline.js';

/** The scenario filter's last entry: the server's example runs. */
export const EXAMPLES_FILTER = 'example-runs';
/** The most a search holds. */
export const SEARCH_LIMIT = 200;

export interface ControlRowProps {
  q: string;
  onSearch: (q: string) => void;
  range: DateRange;
  onRange: (range: DateRange) => void;
  scenario: string | undefined;
  onScenario: (scenario: string | undefined) => void;
  /** Every scenario the visitor has run, with its count of runs. */
  scenarios: Array<{ id: string; name: string; runs: number }>;
  sort: { by: RunSortKey; order: RunSortOrder };
  onSort: (by: RunSortKey) => void;
  /** Filters an old link carries, each with its Remove. */
  carried: Array<{ words: string; onRemove: () => void }>;
  /** True under 600 px of the tab: the row is the search and a Filters key. */
  phone: boolean;
  /** True when the list's column headers are not drawn (the list, and the table beside an open run): the row carries Sort by. */
  sortKey?: boolean;
  /**
   * True in a column too narrow for the search and its keys on one row (the
   * list beside an open run): the search takes a row of its own, and the
   * keys share the next one, each one row.
   */
  stacked?: boolean;
  inputRef?: React.RefObject<HTMLInputElement | null>;
}

/** A popover's width, and the room it keeps from the window's edge. */
const POPOVER_WIDTH = 320;
const EDGE = 8;

/**
 * A popover's place over the page, from its key: under it, moved left as
 * far as its width needs to stay in the window, and no taller than the
 * room under the key. The list column scrolls inside itself, so a popover
 * hung inside it would be cut off at its edge. A scroll or a resize that
 * moves the key closes it.
 */
function usePlace(open: boolean, close: () => void, box: React.RefObject<HTMLElement | null>, key: React.RefObject<HTMLElement | null>): React.CSSProperties {
  const [place, setPlace] = React.useState<React.CSSProperties>({});
  React.useLayoutEffect(() => {
    if (!open || !key.current) return;
    const rect = key.current.getBoundingClientRect();
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * EDGE);
    const left = Math.max(EDGE, Math.min(rect.left, window.innerWidth - width - EDGE));
    const top = rect.bottom + 4;
    setPlace({ top, left, width, maxHeight: Math.max(160, Math.min(window.innerHeight * 0.7, window.innerHeight - top - EDGE)) });
  }, [open, key]);
  React.useEffect(() => {
    if (!open) return;
    const moved = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) close();
    };
    window.addEventListener('scroll', moved, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', moved, true);
      window.removeEventListener('resize', close);
    };
  }, [open, close, box]);
  return place;
}

/** Tab and Shift+Tab go round a modal's own keys and fields, never to the page behind it. */
function keepTabInside(event: React.KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'Tab') return;
  const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled])')]
    .filter(el => el.offsetParent !== null);
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Up and Down, Home and End move focus between a list's choices, as in a
 * radio group or a list box, and go no further: the Library's own keys,
 * which move between the run rows, never take them from a choice. With
 * `sideways`, as in a radio group, Right and Left move as Down and Up.
 * Returns the choice focus moved to.
 */
function moveAmongChoices(event: React.KeyboardEvent<HTMLElement>, sideways = false): HTMLElement | null {
  const key = sideways && event.key === 'ArrowRight' ? 'ArrowDown' : sideways && event.key === 'ArrowLeft' ? 'ArrowUp' : event.key;
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') return null;
  const choices = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled])')];
  if (choices.length === 0) return null;
  event.preventDefault();
  event.stopPropagation();
  const at = choices.indexOf(document.activeElement as HTMLElement);
  const last = choices.length - 1;
  const next = key === 'Home' ? 0
    : key === 'End' ? last
      : key === 'ArrowDown' ? (at < 0 || at === last ? 0 : at + 1)
        : (at <= 0 ? last : at - 1);
  const choice = choices[next] ?? null;
  choice?.focus();
  return choice;
}

/** What a press gives focus to by itself: a key, a link, a field, a row of the list. */
const OWN_FOCUS = 'a[href], button, input, select, textarea, summary, [contenteditable="true"], [role="button"], [role="link"], [role="option"], [role="radio"], [role="tab"], [data-run-card]';

/** Closes a popover on a press outside `box` or on Escape, and gives focus back to `key`. */
function useDismiss(open: boolean, close: () => void, box: React.RefObject<HTMLElement | null>, key: React.RefObject<HTMLElement | null>) {
  React.useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (box.current?.contains(event.target as Node) || key.current?.contains(event.target as Node)) return;
      close();
      // A press on a control (a key, a field, a row) gives focus to it; any
      // other press gives it back to the key, once the press's own focus
      // change (to the page, or to a panel that holds focus) has happened.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(OWN_FOCUS)) return;
      setTimeout(() => key.current?.focus(), 0);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      close();
      key.current?.focus();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
    };
  }, [open, close, box, key]);
}

/**
 * Whether a key's popover is open. One open as the connection drops closes
 * with its key and stays closed back online: it never returns by itself,
 * over what the visitor opened since.
 */
function useOpen(online: boolean): [boolean, React.Dispatch<React.SetStateAction<boolean>>] {
  const [opened, setOpened] = React.useState(false);
  React.useEffect(() => { if (!online) setOpened(false); }, [online]);
  return [opened && online, setOpened];
}

/** The search field: it follows 300 ms after the last key, holds 200 characters, and Clear empties it. */
function Search({ q, onSearch, phone, inputRef }: Pick<ControlRowProps, 'q' | 'onSearch' | 'phone' | 'inputRef'>) {
  const online = useOnline();
  const [value, setValue] = React.useState(q);
  const [tooLong, setTooLong] = React.useState(false);
  React.useEffect(() => setValue(q), [q]);
  React.useEffect(() => {
    // Words typed as the connection drops wait in the field, and are searched back online.
    if (value === q || !online) return;
    const timer = setTimeout(() => onSearch(value), 300);
    return () => clearTimeout(timer);
  }, [value, q, online, onSearch]);
  return (
    <div className={styles.search}>
      {/* The Visualization row's magnifier, 18 px, drawn in the quiet tone. */}
      <svg className={styles.glyph} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false" data-search-glyph>
        <circle cx="7.5" cy="7.5" r="5" /><path d="M11.5 11.5l4.5 4.5" />
      </svg>
      <input
        ref={inputRef as React.Ref<HTMLInputElement>}
        type="text"
        role="searchbox"
        value={value}
        maxLength={SEARCH_LIMIT}
        onChange={event => {
          setTooLong(event.target.value.length >= SEARCH_LIMIT);
          setValue(event.target.value);
        }}
        placeholder={phone ? 'Search runs…' : 'Search by scenario, leader or archetype…'}
        aria-label={offlineName('Search runs by scenario, leader or archetype', online)}
        disabled={!online}
        className={styles.field}
      />
      {value && online && (
        <button type="button" className={styles.clear} aria-label="Clear" onClick={() => { setValue(''); onSearch(''); }}>
          <span aria-hidden="true">×</span>
        </button>
      )}
      {tooLong && <span className={styles.problem} role="status">A search holds 200 characters.</span>}
    </div>
  );
}

/** The range's presets and its Custom days, in a popover or the Filters sheet. */
function RangeChoices({ range, onRange, onDone }: { range: DateRange; onRange: (range: DateRange) => void; onDone: () => void }) {
  // The one choice the group checks. The arrow keys check the choice they
  // move to, as in any radio group, without applying it: a preset applies
  // (the list, the address and the back key follow it) when it is pressed,
  // or picked with Enter or Space; Custom shows its days, applied by Apply.
  const [picked, setPicked] = React.useState<RangePreset | 'custom'>(range.kind === 'preset' ? range.preset : 'custom');
  const [from, setFrom] = React.useState(range.kind === 'custom' ? range.from : '');
  const [to, setTo] = React.useState(range.kind === 'custom' ? range.to : '');
  const [said, setSaid] = React.useState('');
  const apply = () => {
    const a = parseDay(from);
    const b = parseDay(to);
    if (!a || !b) return;
    const swapped = new Date(b.y, b.m - 1, b.d) < new Date(a.y, a.m - 1, a.d);
    if (swapped) {
      setFrom(to);
      setTo(from);
      setSaid('The two days were swapped.');
    }
    onRange({ kind: 'custom', from: swapped ? to : from, to: swapped ? from : to });
    if (!swapped) onDone();
  };
  return (
    <div className={styles.choices}>
      <div role="radiogroup" aria-label="Date range" className={styles.lines} onKeyDown={event => {
        const moved = moveAmongChoices(event, true)?.dataset.choice;
        if (moved) setPicked(moved as RangePreset | 'custom');
      }}>
        {/* The checked choice is the group's one Tab stop; the arrow keys move within it. */}
        {RANGE_PRESETS.map(preset => (
          <button key={preset} type="button" role="radio" aria-checked={picked === preset} className={styles.line}
            data-choice={preset} tabIndex={picked === preset ? 0 : -1}
            onClick={() => { setPicked(preset); onRange({ kind: 'preset', preset }); onDone(); }}>
            <span className={styles.tick} aria-hidden="true">{picked === preset ? '✓' : ''}</span>{RANGE_WORDS[preset]}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={picked === 'custom'} className={styles.line}
          data-choice="custom" tabIndex={picked === 'custom' ? 0 : -1} onClick={() => setPicked('custom')}>
          <span className={styles.tick} aria-hidden="true">{picked === 'custom' ? '✓' : ''}</span>Custom
        </button>
      </div>
      {picked === 'custom' && (
        <div className={styles.custom}>
          <label className={styles.day}><span>From</span>
            <input type="date" value={from} onChange={event => setFrom(event.target.value)} />
          </label>
          <label className={styles.day}><span>To</span>
            <input type="date" value={to} onChange={event => setTo(event.target.value)} />
          </label>
          {(from && !parseDay(from)) || (to && !parseDay(to)) ? <p className={styles.problem} role="status">Type a day as 2026-12-08.</p> : null}
          {said && <p className={styles.note} role="status">{said}</p>}
          <button type="button" className={styles.key} disabled={!parseDay(from) || !parseDay(to)} onClick={apply}>Apply</button>
        </div>
      )}
    </div>
  );
}

/** The date range key and its popover. */
function RangeControl({ range, onRange }: Pick<ControlRowProps, 'range' | 'onRange'>) {
  const online = useOnline();
  const [open, setOpen] = useOpen(online);
  const key = React.useRef<HTMLButtonElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, close, box, key);
  const place = usePlace(open, close, box, key);
  const words = rangeWords(range);
  return (
    <div className={styles.anchor}>
      <button ref={key} type="button" className={styles.key} aria-haspopup="dialog" aria-expanded={open}
        aria-label={offlineName(`Date range, ${words}`, online)} disabled={!online} onClick={() => setOpen(value => !value)} onKeyDown={event => {
          if (event.key === 'ArrowDown') {
            // The key opens its popover; the Library's row keys do not take it too.
            event.preventDefault();
            event.stopPropagation();
            setOpen(true);
          }
        }}>
        {range.kind === 'preset' && range.preset === 'all' ? 'All dates' : words}<span className={styles.caret} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={box} role="dialog" aria-label="Date range" className={styles.popover} style={place}>
          <div className={styles.popoverHead}>
            <span>Date range</span>
            <button type="button" className={styles.close} aria-label="Close" onClick={() => { close(); key.current?.focus(); }}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <RangeChoices range={range} onRange={onRange} onDone={() => { close(); key.current?.focus(); }} />
        </div>
      )}
    </div>
  );
}

/** The scenario filter's choices: every scenario with its count, and the example runs last. */
function ScenarioChoices({ scenario, onScenario, scenarios, onDone }: Pick<ControlRowProps, 'scenario' | 'onScenario' | 'scenarios'> & { onDone: () => void }) {
  const pick = (value: string | undefined) => { onScenario(value); onDone(); };
  return (
    <div role="listbox" aria-label="Scenario" className={styles.lines} onKeyDown={moveAmongChoices}>
      <button type="button" role="option" aria-selected={!scenario} className={styles.line} onClick={() => pick(undefined)}>
        <span className={styles.tick} aria-hidden="true">{!scenario ? '✓' : ''}</span>All scenarios
      </button>
      {scenarios.map(item => (
        <button key={item.id} type="button" role="option" aria-selected={scenario === item.id} className={styles.line} onClick={() => pick(item.id)}>
          <span className={styles.tick} aria-hidden="true">{scenario === item.id ? '✓' : ''}</span>{`${item.name}, ${item.runs.toLocaleString()}`}
        </button>
      ))}
      <button type="button" role="option" aria-selected={scenario === EXAMPLES_FILTER} className={styles.line} onClick={() => pick(EXAMPLES_FILTER)}>
        <span className={styles.tick} aria-hidden="true">{scenario === EXAMPLES_FILTER ? '✓' : ''}</span>Example runs
      </button>
    </div>
  );
}

/** The scenario key and its list. */
function ScenarioControl(props: Pick<ControlRowProps, 'scenario' | 'onScenario' | 'scenarios'>) {
  const online = useOnline();
  const [open, setOpen] = useOpen(online);
  const key = React.useRef<HTMLButtonElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, close, box, key);
  const place = usePlace(open, close, box, key);
  const words = props.scenario === EXAMPLES_FILTER ? 'Example runs'
    : props.scenario ? props.scenarios.find(item => item.id === props.scenario)?.name ?? props.scenario : 'All scenarios';
  return (
    <div className={styles.anchorShrinks}>
      <button ref={key} type="button" className={styles.key} aria-haspopup="dialog" aria-expanded={open}
        title={words} disabled={!online} aria-label={online ? undefined : offlineName(words, online)} onClick={() => setOpen(value => !value)}>
        <span className={styles.keyWords}>{words}</span><span className={styles.caret} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={box} role="dialog" aria-label="Scenario" className={styles.popover} style={place}>
          <div className={styles.popoverHead}>
            <span>Scenario</span>
            <button type="button" className={styles.close} aria-label="Close" onClick={() => { close(); key.current?.focus(); }}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <ScenarioChoices {...props} onDone={() => { close(); key.current?.focus(); }} />
        </div>
      )}
    </div>
  );
}

/** The six orders, each pressed once for descending and again for ascending. */
function SortChoices({ sort, onSort }: Pick<ControlRowProps, 'sort' | 'onSort'>) {
  return (
    <div className={styles.lines} role="group" aria-label="Sort by" onKeyDown={moveAmongChoices}>
      {RUN_SORT_KEYS.map(by => {
        const on = sort.by === by;
        return (
          <button key={by} type="button" className={styles.line} aria-pressed={on} onClick={() => onSort(by)}>
            <span className={styles.tick} aria-hidden="true">{on ? '✓' : ''}</span>
            {on ? sortWords(by, sort.order) : COLUMN_WORDS[by]}
          </button>
        );
      })}
    </div>
  );
}

/** Sort by, in the row, while the column headers are not drawn. */
function SortControl({ sort, onSort }: Pick<ControlRowProps, 'sort' | 'onSort'>) {
  const online = useOnline();
  const [open, setOpen] = useOpen(online);
  const key = React.useRef<HTMLButtonElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, close, box, key);
  const place = usePlace(open, close, box, key);
  return (
    <div className={styles.anchor}>
      <button ref={key} type="button" className={styles.key} aria-haspopup="dialog" aria-expanded={open}
        aria-label={offlineName(`Sort by, ${sortWords(sort.by, sort.order)}`, online)} disabled={!online} onClick={() => setOpen(value => !value)}>
        <span className={styles.keyWords}>{sortKeyWords(sort.by, sort.order)}</span><span className={styles.caret} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div ref={box} role="dialog" aria-label="Sort by" className={styles.popover} style={place}>
          <div className={styles.popoverHead}>
            <span>Sort by</span>
            <button type="button" className={styles.close} aria-label="Close" onClick={() => { close(); key.current?.focus(); }}>
              <span aria-hidden="true">×</span>
            </button>
          </div>
          <SortChoices sort={sort} onSort={onSort} />
        </div>
      )}
    </div>
  );
}

/** The phone's Filters key and its sheet: the range, the scenario and Sort by. */
function FiltersSheet(props: ControlRowProps & { setCount: number }) {
  const online = useOnline();
  const [open, setOpen] = useOpen(online);
  const words = props.setCount > 0 ? `Filters, ${props.setCount}` : 'Filters';
  const key = React.useRef<HTMLButtonElement>(null);
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useCallback(() => setOpen(false), []);
  useDismiss(open, close, box, key);
  const done = () => { close(); key.current?.focus(); };
  // The sheet takes focus as it opens (its Close key), and Tab stays in it.
  React.useEffect(() => {
    if (open) box.current?.querySelector<HTMLElement>('button')?.focus();
  }, [open]);
  return (
    <>
      <button ref={key} type="button" className={styles.filters} aria-haspopup="dialog" aria-expanded={open}
        disabled={!online} aria-label={online ? undefined : offlineName(words, online)} onClick={() => setOpen(true)}>
        {words}
      </button>
      {open && (
        <div className={styles.sheetBackdrop}>
          <div ref={box} role="dialog" aria-modal="true" aria-label="Filters" className={styles.sheet} onKeyDown={keepTabInside}>
            <div className={styles.popoverHead}>
              <span>Filters</span>
              <button type="button" className={styles.close} aria-label="Close" onClick={done}><span aria-hidden="true">×</span></button>
            </div>
            <section aria-label="Date range" className={styles.sheetPart}>
              <h4>Date range</h4>
              <RangeChoices range={props.range} onRange={props.onRange} onDone={() => undefined} />
            </section>
            <section aria-label="Scenario" className={styles.sheetPart}>
              <h4>Scenario</h4>
              <ScenarioChoices scenario={props.scenario} onScenario={props.onScenario} scenarios={props.scenarios} onDone={() => undefined} />
            </section>
            <section aria-label="Sort by" className={styles.sheetPart}>
              <h4>Sort by</h4>
              <SortChoices sort={props.sort} onSort={props.onSort} />
            </section>
          </div>
        </div>
      )}
    </>
  );
}

/**
 * The control row: the search, the date range and the scenario filter on
 * one row from 600 px (and Sort by while a run is open beside the list);
 * on a phone the search and the Filters key. Under it, what is set (on a
 * phone) and each filter an old link carries, with its Remove.
 */
export function ControlRow(props: ControlRowProps) {
  const online = useOnline();
  const sortSet = props.sort.by !== 'date' || props.sort.order !== 'desc';
  const setWords = [
    rangeActive(props.range) ? rangeWords(props.range) : null,
    props.scenario === EXAMPLES_FILTER ? 'Example runs' : props.scenario ? props.scenarios.find(item => item.id === props.scenario)?.name ?? props.scenario : null,
    sortSet ? sortWords(props.sort.by, props.sort.order) : null,
  ].filter((words): words is string => words !== null);
  const keys = (
    <>
      <RangeControl range={props.range} onRange={props.onRange} />
      <ScenarioControl scenario={props.scenario} onScenario={props.onScenario} scenarios={props.scenarios} />
      {props.sortKey && <SortControl sort={props.sort} onSort={props.onSort} />}
    </>
  );
  return (
    <div className={styles.block}>
      {props.stacked && !props.phone ? (
        <>
          <div className={styles.searchLine}>
            <Search q={props.q} onSearch={props.onSearch} phone={props.phone} inputRef={props.inputRef} />
          </div>
          <div className={styles.row} data-stacked="true">{keys}</div>
        </>
      ) : (
        <div className={styles.row} data-phone={props.phone ? 'true' : undefined}>
          <Search q={props.q} onSearch={props.onSearch} phone={props.phone} inputRef={props.inputRef} />
          {props.phone ? <FiltersSheet {...props} setCount={setWords.length} /> : keys}
        </div>
      )}
      {props.phone && setWords.length > 0 && <p className={styles.set}>{setWords.join(' · ')}</p>}
      {props.carried.map(item => (
        <p key={item.words} className={styles.carried}>
          <span>{item.words}</span>
          <button type="button" className={styles.key} disabled={!online} aria-label={online ? undefined : offlineName('Remove', online)} onClick={item.onRemove}>Remove</button>
        </p>
      ))}
    </div>
  );
}
