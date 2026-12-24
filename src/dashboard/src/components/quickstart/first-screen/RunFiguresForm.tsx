/**
 * The run's figures, open under the figures line: turns, the time a turn
 * covers, when the run begins, how many people start and the seed, each named
 * in the scenario's own words. A figure holds from the moment it is typed.
 * One out of range says its range and keeps the last good one, and leaving
 * the field shows that one again. An emptied time a turn is the scenario's
 * own. Once a figure differs from the scenario's, one line names it, with
 * Put back.
 *
 * A free run is held to the demo's turns and people: both fields stop there
 * and say so, and both can be set lower.
 *
 * @module paracosm/dashboard/quickstart/first-screen/RunFiguresForm
 */
import { useEffect, useId, useRef, useState } from 'react';
import { WarningGlyph } from './marks';
import { FIGURE_KEYS, figureFrom, type FigureBounds, type FigureKey } from './runFigures';
import { PUT_BACK, changedFigures, figureRange, freeRunLimit } from './words';
import styles from './ScenarioLine.module.scss';

/** One figure as its field shows it. */
export interface FigureField {
  /** The field's name in the scenario's words: "Years a turn". */
  label: string;
  /** What the run takes now; absent where the scenario names none. */
  value?: number;
  /** Whether that is the visitor's own figure, not the scenario's. */
  changed: boolean;
  bounds: FigureBounds;
  /** Set where a free run stops the figure at its upper bound. */
  held?: boolean;
}

/** What the form shows and whom it tells: the page keeps the figures (ScenarioLine.tsx). */
export interface RunFiguresFormProps {
  id: string;
  fields: Record<FigureKey, FigureField>;
  /** Told a new figure, or none for the scenario's own. */
  onFigure: (key: FigureKey, value: number | undefined) => void;
  onPutBack: () => void;
  /** True from Start's press until the run opens or fails: the run posted keeps its figures. */
  locked?: boolean;
  /** Puts the focus on the first field as the form opens: an address asked for the figures. */
  focusFirst?: boolean;
}

/** The five fields, the refusal of a figure out of range, and Put back. */
export function RunFiguresForm({ id, fields, onFigure, onPutBack, locked = false, focusFirst = false }: RunFiguresFormProps) {
  const fieldId = useId();
  const first = useRef<HTMLInputElement>(null);
  /** The field being typed in, with its text and the figure it held before; null while every field shows its figure. */
  const [typing, setTyping] = useState<{ key: FigureKey; text: string; before?: number } | null>(null);

  useEffect(() => {
    if (focusFirst) first.current?.focus();
  }, []);

  /** Whether the text in hand is one its field cannot take. An emptied time a turn is the scenario's own. */
  const refused = typing !== null
    && !(typing.key === 'timePerTurn' && typing.text.trim() === '')
    && figureFrom(typing.text, fields[typing.key].bounds) === null;

  const type = (key: FigureKey, text: string) => {
    if (locked) return;
    const before = typing?.key === key ? typing.before : fields[key].value;
    setTyping({ key, text, before });
    if (key === 'timePerTurn' && text.trim() === '') return onFigure(key, undefined);
    // A refused figure gives back the one before it, not the digits typed on the way: 12 passes through 1.
    onFigure(key, figureFrom(text, fields[key].bounds) ?? before);
  };

  const changed = FIGURE_KEYS.filter(key => fields[key].changed).map(key => fields[key].label);

  return (
    <div id={id} className={styles.form} data-testid="run-figures">
      <div className={styles.fields}>
        {FIGURE_KEYS.map((key, at) => {
          const { label, value, bounds, held } = fields[key];
          const typed = typing?.key === key ? typing.text : null;
          const wrong = refused && typing?.key === key;
          const says = [held ? `${fieldId}-${key}-held` : '', wrong ? `${fieldId}-refused` : ''].filter(Boolean).join(' ');
          return (
            <div key={key} className={styles.field}>
              <label htmlFor={`${fieldId}-${key}`} className={styles.fieldLabel}>{label}</label>
              <input
                ref={at === 0 ? first : undefined}
                id={`${fieldId}-${key}`}
                type="text"
                inputMode="numeric"
                autoComplete="off"
                className={styles.fieldInput}
                data-figure-field={key}
                value={typed ?? (value === undefined ? '' : String(value))}
                readOnly={locked}
                aria-disabled={locked || undefined}
                aria-invalid={wrong || undefined}
                aria-describedby={says || undefined}
                onChange={event => type(key, event.target.value)}
                onBlur={() => setTyping(null)}
              />
              {held && <p id={`${fieldId}-${key}-held`} className={styles.fieldNote}>{freeRunLimit(bounds.max)}</p>}
            </div>
          );
        })}
      </div>
      <div role="status">
        {refused && typing && (
          <p id={`${fieldId}-refused`} className={styles.refusal} data-testid="run-figures-refused">
            <WarningGlyph className={styles.refusalMark} />
            <span>{figureRange(fields[typing.key].label, fields[typing.key].bounds)}</span>
          </p>
        )}
      </div>
      {changed.length > 0 && (
        <p className={styles.changed} data-testid="run-figures-changed">
          <span>{changedFigures(changed)}</span>
          <button
            type="button"
            className={styles.putBack}
            aria-disabled={locked || undefined}
            onClick={() => {
              if (locked) return;
              setTyping(null);
              onPutBack();
              // The line goes with its button: the focus stays in the form.
              first.current?.focus();
            }}
          >
            {PUT_BACK}
          </button>
        </p>
      )}
    </div>
  );
}
