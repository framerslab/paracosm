/**
 * The fields of the scenario creator's form, and what ties each to the
 * JSON: a field shows the value its path holds in the file, writes a change
 * to that path alone, carries its problem under it, and says when it is in
 * hand so the JSON pane can band its lines.
 *
 * @module paracosm/dashboard/studio/creator/formFields
 */
import * as React from 'react';
import { characterCount } from '../../../../../engine/schema/scenario-source.js';
import styles from './ScenarioForm.module.scss';
import { valueAt } from './jsonEdit.js';
import { pathKey, type JsonPath } from './jsonLines.js';

/** What the form's fields share: the file as parsed, its problems, and the ways to change it. */
export interface FormContext {
  /** The scenario as the file's last version that parsed holds it. */
  root: unknown;
  /** Each problem's sentence by the {@link pathKey} of its field. */
  problems: ReadonlyMap<string, string>;
  /** True while the JSON does not parse: no field takes typing. */
  readOnly: boolean;
  /** Sets the part at `path`. */
  set: (path: JsonPath, value: unknown) => void;
  /** Takes the part at `path` out of the file. */
  remove: (path: JsonPath) => void;
  /** Says which field is in hand, or that none is. */
  tie: (path: JsonPath | null) => void;
  /** The {@link pathKey} of the part the JSON's caret stands in, when the JSON holds the focus. */
  marked: string | null;
}

export const FormContextValue = React.createContext<FormContext | null>(null);

/** A field's path as its element carries it (`data-field-path`), in characters an attribute holds. */
export function fieldDomKey(path: JsonPath): string {
  return JSON.stringify(path);
}

/** The form's shared state; a field outside a form is a bug. */
export function useForm(): FormContext {
  const form = React.useContext(FormContextValue);
  if (!form) throw new Error('A form field stands outside the scenario form.');
  return form;
}

interface FieldFrameProps {
  path: JsonPath;
  label: string;
  hint?: string;
  /** A unit after the field, in the quiet tone. */
  unit?: string;
  /** Draws the control, given its id and what describes it. */
  children: (ids: { id: string; describedBy: string | undefined; invalid: boolean }) => React.ReactNode;
}

/** A field's frame: its label above it, its problem and its hint under it, and the mark of the field in hand. */
function FieldFrame({ path, label, hint, unit, children }: FieldFrameProps): JSX.Element {
  const form = useForm();
  const id = React.useId();
  const key = pathKey(path);
  const problem = form.problems.get(key);
  const described = [problem ? `${id}-problem` : null, hint ? `${id}-hint` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={styles.field} data-field-path={fieldDomKey(path)} data-marked={form.marked === key || undefined} data-problem={!!problem || undefined}>
      <label className={styles.label} htmlFor={id}>{label}</label>
      <div className={styles.control}>
        {children({ id, describedBy: described, invalid: !!problem })}
        {unit && <span className={styles.unit}>{unit}</span>}
      </div>
      {problem && (
        <p id={`${id}-problem`} className={styles.problem}>
          <span aria-hidden="true" className={styles.glyph}>⚠ </span>{problem}
        </p>
      )}
      {hint && <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
    </div>
  );
}

export interface TextFieldProps {
  path: JsonPath;
  label: string;
  hint?: string;
  /** Lines of a taller field; one line when absent. */
  rows?: number;
  /** The most characters the field takes, counted as the check counts them. */
  maxLength?: number;
  placeholder?: string;
  /** Runs beside the write of a change (the id that follows the title). */
  onChanged?: (value: string) => void;
}

/**
 * `next` held to `most` characters, for a field at its limit: the
 * characters before the caret, the ones just typed or pasted, give way.
 * Counted as the check counts them ({@link characterCount}), where a
 * browser's own `maxlength` counts an emoji as two.
 */
export function withinLimit(next: string, caret: number, most: number): string {
  const over = characterCount(next) - most;
  if (over <= 0) return next;
  const before = Array.from(next.slice(0, caret));
  return before.slice(0, Math.max(0, before.length - over)).join('') + next.slice(caret);
}

/** A field of text. */
export function TextField({ path, label, hint, rows, maxLength, placeholder, onChanged }: TextFieldProps): JSX.Element {
  const form = useForm();
  const held = valueAt(form.root, path);
  const value = typeof held === 'string' ? held : held === undefined || held === null ? '' : String(held);
  const change = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const typed = event.target;
    let next = typed.value;
    // Text being composed (an accent, a kanji) is left alone until it is settled; a longer text
    // than the limit, from the JSON, can still be shortened.
    const composing = (event.nativeEvent as InputEvent).isComposing === true;
    if (maxLength !== undefined && !composing && characterCount(next) > Math.max(maxLength, characterCount(value))) {
      const caret = typed.selectionStart ?? next.length;
      const fitted = withinLimit(next, caret, Math.max(maxLength, characterCount(value)));
      const at = Math.max(0, caret - (next.length - fitted.length));
      // Set on the field itself, so React finds nothing to change and the caret stays where the typing was.
      typed.value = fitted;
      typed.setSelectionRange(at, at);
      if (fitted === value) return;
      next = fitted;
    }
    form.set(path, next);
    onChanged?.(next);
  };
  return (
    <FieldFrame path={path} label={label} hint={maxLength !== undefined && characterCount(value) >= maxLength ? `${maxLength} characters at most.` : hint}>
      {({ id, describedBy, invalid }) => (rows ? (
        <textarea
          id={id}
          className={styles.input}
          rows={rows}
          value={value}
          placeholder={placeholder}
          readOnly={form.readOnly}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={change}
          onFocus={() => form.tie(path)}
        />
      ) : (
        <input
          id={id}
          type="text"
          className={styles.input}
          value={value}
          placeholder={placeholder}
          readOnly={form.readOnly}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={change}
          onFocus={() => form.tie(path)}
        />
      ))}
    </FieldFrame>
  );
}

export interface NumberFieldProps {
  path: JsonPath;
  label: string;
  hint?: string;
  unit?: string;
  /** True for a part a scenario may leave out: an empty field takes it out of the file. */
  optional?: boolean;
}

/**
 * What a number field's text stands for as it is typed: `refused` for text
 * no number starts with, `empty` for no text, the number once the text is
 * one (`5`, `5.`, `.5`, `-.5`, `0.25`), and `partial` for a number not yet
 * finished (`-`, `.`, `-.`), which writes nothing.
 */
export function numberTyped(raw: string): 'refused' | 'empty' | 'partial' | number {
  if (!/^-?\d*\.?\d*$/.test(raw)) return 'refused';
  if (raw === '') return 'empty';
  return /\d/.test(raw) ? Number(raw) : 'partial';
}

/**
 * A field of one number, right-aligned in tabular numerals. While it is
 * typed in, it shows what was typed; a number is written to the file as
 * soon as the text is one. An empty field writes `null`, a part not
 * given, for a part every scenario needs, and takes an optional part out
 * of the file, since the schema reads `null` there as a value of the
 * wrong kind.
 */
export function NumberField({ path, label, hint, unit, optional = false }: NumberFieldProps): JSX.Element {
  const form = useForm();
  const held = valueAt(form.root, path);
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = draft ?? (typeof held === 'number' ? String(held) : typeof held === 'string' ? held : '');
  return (
    <FieldFrame path={path} label={label} hint={hint} unit={unit}>
      {({ id, describedBy, invalid }) => (
        <input
          id={id}
          type="text"
          inputMode="decimal"
          className={`${styles.input} ${styles.number}`}
          value={shown}
          readOnly={form.readOnly}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          onChange={(event) => {
            const raw = event.target.value.trim();
            const typed = numberTyped(raw);
            if (typed === 'refused') return;
            setDraft(raw);
            if (typed === 'empty') {
              if (optional) form.remove(path);
              else form.set(path, null);
            } else if (typed !== 'partial') form.set(path, typed);
          }}
          onFocus={() => form.tie(path)}
          onBlur={() => setDraft(null)}
        />
      )}
    </FieldFrame>
  );
}

export interface ChoiceOfTwoProps {
  /** The group's name: "Better when". */
  label: string;
  /** The row the choice belongs to, said with the label: "Morale". */
  of: string;
  options: readonly [{ value: string; label: string }, { value: string; label: string }];
  value: string;
  onChoose: (value: string) => void;
  onFocus?: () => void;
}

/** A choice of two, one row of two keys: a radio group. */
export function ChoiceOfTwo({ label, of, options, value, onChoose, onFocus }: ChoiceOfTwoProps): JSX.Element {
  const form = useForm();
  const name = React.useId();
  return (
    <div role="radiogroup" aria-label={`${label}, ${of}`} className={styles.choice}>
      {options.map(option => (
        <label key={option.value} className={styles.choiceKey} data-chosen={option.value === value || undefined}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={option.value === value}
            disabled={form.readOnly}
            onChange={() => onChoose(option.value)}
            onFocus={onFocus}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}

export interface RowMenuItem {
  label: string;
  /** Why the item is inactive, said beside it; absent when it is active. */
  inactive?: string;
  onChoose: () => void;
}

/**
 * A row's More: a menu of what can be done with the row. It closes by
 * Escape, by a press outside and by a second press on its key, and the
 * focus returns to the key.
 */
export function RowMenu({ of, items, children }: { of: string; items: RowMenuItem[]; children?: React.ReactNode }): JSX.Element {
  const form = useForm();
  const [open, setOpen] = React.useState(false);
  const key = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  React.useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        key.current?.focus();
      } else if (menu.current?.contains(event.target as Node) || key.current?.contains(event.target as Node)) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  return (
    <span className={styles.rowMenu}>
      <button
        type="button"
        ref={key}
        className={styles.moreKey}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`More for ${of}`}
        disabled={form.readOnly}
        onClick={() => setOpen(value => !value)}
      >
        More
      </button>
      {open && (
        <div id={id} ref={menu} role="menu" aria-label={`More for ${of}`} className={styles.menu}>
          {children}
          {items.map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              aria-disabled={!!item.inactive}
              onClick={() => {
                if (item.inactive) return;
                setOpen(false);
                key.current?.focus();
                item.onChoose();
              }}
            >
              <span>{item.label}</span>
              {item.inactive && <span className={styles.menuReason}>{item.inactive}</span>}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

/** A tick in a row's More: a checkbox with its words. */
export function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }): JSX.Element {
  const form = useForm();
  return (
    <label className={styles.tick}>
      <input type="checkbox" checked={checked} disabled={form.readOnly} onChange={event => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

/** A plain key of the form: Add a department, Add a measure. */
export function AddKey({ label, inactive, onAdd }: { label: string; inactive?: string; onAdd: () => void }): JSX.Element {
  const form = useForm();
  const id = React.useId();
  const off = !!inactive || form.readOnly;
  return (
    <span className={styles.addRow}>
      {inactive && <span id={id} className={styles.addReason}>{inactive}</span>}
      <button
        type="button"
        className={styles.addKey}
        aria-disabled={off}
        aria-describedby={inactive ? id : undefined}
        onClick={() => {
          if (!off) onAdd();
        }}
      >
        {label}
      </button>
    </span>
  );
}
