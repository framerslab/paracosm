/**
 * One key a visitor can give, as a row: the provider's or the service's name,
 * the key told by its last four characters, and Show, Copy and Remove in one
 * outline. With no key the row holds its field, or one line with Add key. A
 * key its provider refused stays in its row, edged, with Replace in Show's
 * place. Taking a key away is asked in the row itself, with the focus on the
 * answer that keeps it.
 *
 * The whole key is on the page only while Show has it there; masked, it is in
 * no attribute of the markup, and the field is uncontrolled for the same
 * reason: React writes a controlled field's value into its attribute.
 *
 * @module paracosm/dashboard/settings/KeyRow
 */
import {
  useEffect, useId, useLayoutEffect, useReducer, useRef, useState,
  type FocusEvent, type KeyboardEvent, type ReactNode,
} from 'react';
import { normalizeCredential } from '../../../../engine/provider/credentials.js';
import { sendRunEvent } from '../../analytics/send';
import { writeClipboardText } from '../../hooks/writeClipboardText';
import { WarningGlyph } from '../quickstart/first-screen/marks';
import {
  ANTHROPIC_KEY_HERE, askRemove, checkItAt, COPY_REFUSED, IN_USE, MASKED_KEY, maskedKey, maskedKeySpoken, refusedKey,
} from './settingsWords';
import type { KeyName, TabKeys } from './useTabKeys';
import styles from './SettingsScreen.module.scss';

/** How long Copy says it copied. */
const COPIED_MS = 2_000;

/** Why what a field holds cannot be saved under its name, in words; null when it can. */
function keyFault(name: KeyName, key: string): string | null {
  // A mask pasted back: a saved placeholder ("sk-..."), or this page's own dots.
  if (normalizeCredential(key) === undefined || /[•…]/.test(key)) return MASKED_KEY;
  return name === 'openai' && key.startsWith('sk-ant-') ? ANTHROPIC_KEY_HERE : null;
}

/** What a session recorder and an autofill read of a key: nothing. */
const UNRECORDED = { 'data-clarity-mask': 'True' } as const;

interface KeyFieldProps {
  name: KeyName;
  /** The provider's or the service's name. */
  label: string;
  /** Set on a page that may not send a key: the field takes none, and the notice with this id says why. */
  refusedBy?: string;
  /** Saves the key; `stay` puts the focus on the row's own control, where the field's own goes with it. */
  onSave: (key: string, stay: boolean) => void;
  /** Shuts the field, for one that was opened and is empty. */
  onShut?: () => void;
  /** Told when the field is left with nothing saved: empty, or holding what it could not save. */
  onLeft: (empty: boolean) => void;
}

/** The field a key is pasted into, with Save beside it. It saves on Save, on Enter and when the field is left. */
function KeyField({ name, label, refusedBy, onSave, onShut, onLeft }: KeyFieldProps) {
  const faultId = useId();
  // What is typed and not saved: read once the field itself is gone, too.
  const typed = useRef('');
  const [holds, setHolds] = useState(false);
  const [fault, setFault] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);

  /** Saves what is typed: false where there was nothing, or nothing that can be saved. */
  const save = (stay: boolean): boolean => {
    const key = typed.current.trim();
    if (!key) return false;
    const wrong = keyFault(name, key);
    setFault(wrong);
    if (wrong) return false;
    typed.current = '';
    onSave(key, stay);
    return true;
  };
  // Another tab of the page opened from the keyboard, or the page left, takes the field with no blur of its own.
  const leave = useRef(save);
  leave.current = save;
  useEffect(() => {
    const left = () => { leave.current(false); };
    window.addEventListener('pagehide', left);
    return () => {
      window.removeEventListener('pagehide', left);
      left();
    };
  }, []);

  const onBlur = (event: FocusEvent<HTMLInputElement>) => {
    // The window lost the focus and the field keeps it: a key half typed waits.
    if (document.activeElement === event.currentTarget) return;
    const toSave = event.relatedTarget instanceof Node && field.current?.contains(event.relatedTarget) === true;
    if (!save(toSave)) onLeft(typed.current.trim() === '');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Enter that ends a composed character (an input method's) is the character's, not the field's.
    if (event.key === 'Enter' && event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      save(true);
    } else if (event.key === 'Escape' && !typed.current.trim()) {
      onShut?.();
    }
  };

  const describedBy = [fault && faultId, refusedBy].filter(Boolean).join(' ') || undefined;
  return (
    <div className={styles.fieldPart}>
      <div ref={field} className={styles.fieldRow} data-row="key field">
        <input
          id={`key-${name}`}
          type="password"
          autoComplete="off"
          spellCheck={false}
          {...UNRECORDED}
          aria-label={`${label} key`}
          aria-invalid={fault !== null || undefined}
          aria-describedby={describedBy}
          aria-disabled={refusedBy !== undefined || undefined}
          readOnly={refusedBy !== undefined}
          placeholder={`Paste your ${label} key`}
          className={`${styles.field} ph-no-capture ph-mask`}
          onChange={event => {
            typed.current = event.currentTarget.value;
            setHolds(typed.current.trim() !== '');
            setFault(null);
          }}
          onBlur={onBlur}
          onKeyDown={onKeyDown}
        />
        <button
          type="button"
          className={styles.button}
          data-filled={holds || undefined}
          data-read-exception={holds ? 'primary-key-label' : undefined}
          aria-label={`Save ${label} key`}
          aria-disabled={refusedBy !== undefined || undefined}
          onClick={() => { save(true); }}
        >
          Save
        </button>
      </div>
      {fault && <p id={faultId} role="alert" className={styles.problem}><WarningGlyph className={styles.problemMark} tone="rust" /><span>{fault}</span></p>}
    </div>
  );
}

/** The question a row, or the heading's, asks before keys go: two answers, the focus on the one that keeps them. Escape keeps them. */
export function AskRemove({ question, remove, keep, onRemove, onKeep }: {
  question: { what: string; stops: string };
  remove: string;
  keep: string;
  onRemove: () => void;
  onKeep: () => void;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className={styles.question}
      onKeyDown={event => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        onKeep();
      }}
    >
      <p id={id} className={styles.ask}><strong>{question.what}</strong> {question.stops}</p>
      <div className={styles.answers} data-row="answers">
        <button type="button" className={styles.button} onClick={onRemove}>{remove}</button>
        <button type="button" className={styles.button} data-part="keep" onClick={onKeep}>{keep}</button>
      </div>
    </div>
  );
}

/** Puts the focus, on the next draw, on a part of `root` named by a selector. */
export function useNextFocus(root: { readonly current: HTMLElement | null }): (selector: string) => void {
  const next = useRef<string | null>(null);
  const [, draw] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => {
    if (next.current === null) return;
    const selector = next.current;
    next.current = null;
    root.current?.querySelector<HTMLElement>(selector)?.focus();
  });
  return selector => {
    next.current = selector;
    draw();
  };
}

/** Whether the runs go to a row's provider, or could: the words "In use", or the button that sends them there. */
export function UseForRuns({ label, inUse, onUse }: { label: string; inUse: boolean; onUse?: () => void }) {
  // The words take the button's place and its focus, so they can hold it.
  if (inUse) return <span className={styles.inUse} data-part="use" tabIndex={-1}>{IN_USE}</span>;
  return onUse
    ? <button type="button" className={`${styles.button} ${styles.use}`} data-part="use" onClick={onUse}>Use <span className="sr-only">{label} </span>for runs</button>
    : null;
}

export interface KeyRowProps {
  name: KeyName;
  /** The provider's or the service's name: "OpenAI", "Serper". */
  label: string;
  /** What a search service does, beside its name. */
  does?: string;
  /** Where a key is made. */
  keyPage: string;
  keys: TabKeys;
  /** Said while the tab holds no key: "Not added", or that the server has one. Empty where the row says neither, a bar while it waits to know. */
  none: ReactNode;
  /** Whether the field stands open with no press while the tab holds no key. */
  open?: boolean;
  /** Whether the next run goes to this provider. */
  inUse?: boolean;
  /** Sends the runs to this provider, where they go to another and could come here. */
  onUse?: () => void;
  /** The id of the notice that says why this page takes no key, on a page that may not send one. */
  refusedBy?: string;
  /** Saves the key and answers what to say of it. */
  onSave: (key: string) => string;
  /** Said once this row's key was taken away. */
  removed?: ReactNode;
  /** Called once a key was taken away, where the row goes with it. */
  onRemoved?: () => void;
  /** Set while a link into Settings asks for this row, until it has the focus. */
  asked?: boolean;
  onAsked?: () => void;
}

export function KeyRow({
  name, label, does, keyPage, keys, none, open = false, inUse = false, onUse, refusedBy, onSave, removed, onRemoved, asked = false, onAsked,
}: KeyRowProps) {
  const root = useRef<HTMLDivElement>(null);
  const nameId = useId();
  const [mode, setMode] = useState<'rest' | 'field' | 'asking'>('rest');
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState<'copied' | 'refused' | null>(null);
  const [said, setSaid] = useState('');
  const focusOn = useNextFocus(root);
  const id = `key-${name}`;

  const key = keys.saved(name);
  const refused = key !== undefined && keys.refused(name);
  const field = mode === 'field' || (key === undefined && open);
  const asking = mode === 'asking' && key !== undefined;
  const state = asking ? 'asking' : refused ? 'refused' : key !== undefined ? 'saved' : field ? 'field' : 'none';
  // Beside the name: that the runs use it, or the way to send them here, which waits while a key is typed.
  const use = asking || refused ? undefined : inUse ? 'words' : onUse && state !== 'field' ? 'button' : undefined;

  // A link into Settings names a row: its field where it holds no key, else Replace on a refused key and Show on any other.
  useEffect(() => {
    if (!asked) return;
    if (key === undefined) setMode('field');
    focusOn(`#${id}`);
    onAsked?.();
  }, [asked]);

  // The field's own focus counts the time a key takes to be added (keys_added).
  const since = useRef(0);

  useEffect(() => {
    if (copied !== 'copied') return undefined;
    const back = window.setTimeout(() => setCopied(null), COPIED_MS);
    return () => window.clearTimeout(back);
  }, [copied]);

  const save = (next: string, stay: boolean) => {
    if (key === undefined) sendRunEvent('keys_added', since.current ? performance.now() - since.current : 0);
    setMode('rest');
    setShown(false);
    setCopied(null);
    setSaid(onSave(next));
    if (stay) focusOn(`#${id}`);
  };
  const remove = () => {
    setMode('rest');
    setShown(false);
    setCopied(null);
    setSaid('');
    keys.remove([name]);
    if (onRemoved) onRemoved();
    else focusOn(`#${id}`);
  };
  const ask = () => {
    setSaid('');
    setMode('asking');
    focusOn('[data-part="keep"]');
  };
  const openField = () => {
    setSaid('');
    setMode('field');
    focusOn(`#${id}`);
  };
  const copy = () => {
    if (key === undefined) return;
    setSaid('');
    writeClipboardText(key).then(() => setCopied('copied'), () => setCopied('refused'));
  };

  const words = copied === 'refused' ? COPY_REFUSED : said;
  return (
    <div
      ref={root}
      role="group"
      aria-labelledby={nameId}
      className={styles.row}
      data-key={name}
      data-state={state}
      data-use={use}
      data-shown={shown && state === 'saved' ? '' : undefined}
      onFocus={event => {
        if (!(event.target instanceof HTMLInputElement)) return;
        since.current = performance.now();
        // A field in hand stays while what the page knows of the server's own keys changes under it.
        if (mode === 'rest') setMode('field');
      }}
    >
      <div className={asking ? 'sr-only' : styles.head}>
        <h3 id={nameId} className={styles.name}>{label}</h3>
        {does && <span className={styles.quiet}>{does}</span>}
      </div>
      {use && <UseForRuns label={label} inUse={inUse} onUse={() => { setSaid(''); onUse?.(); focusOn('[data-part="use"]'); }} />}
      {state === 'field' && (
        <a className={`${styles.link} ${styles.getKey}`} href={keyPage} target="_blank" rel="noopener noreferrer">
          Get a key<span className="sr-only"> at {label}, in a new tab</span>
        </a>
      )}
      {asking && (
        <AskRemove
          question={askRemove(label)}
          remove="Remove key"
          keep="Keep it"
          onRemove={remove}
          onKeep={() => { setMode('rest'); focusOn('[data-part="remove"]'); }}
        />
      )}
      {state === 'none' && (
        <>
          {none && <p className={styles.none}>{none}</p>}
          <div className={styles.controls}>
            <button type="button" id={id} className={styles.button} onClick={openField}>Add <span className="sr-only">{label} </span>key</button>
          </div>
        </>
      )}
      {key !== undefined && !asking && (
        // The whole key, or its mask: a recorder reads neither.
        <p className={`${styles.key} ph-no-capture ph-mask`} {...UNRECORDED}>
          {shown && !refused ? key : (
            <>
              <span aria-hidden="true">{maskedKey(key)}</span>
              <span className="sr-only">{maskedKeySpoken(label, key)}</span>
            </>
          )}
        </p>
      )}
      {state === 'saved' && (
        <div className={`${styles.controls} ${styles.joined}`} data-row="key controls">
          <button type="button" id={id} aria-label={`${shown ? 'Hide' : 'Show'} ${label} key`} onClick={() => { setSaid(''); setCopied(null); setShown(!shown); }}>
            {shown ? 'Hide' : 'Show'}
          </button>
          <button type="button" aria-label={`${copied === 'copied' ? 'Copied' : 'Copy'} ${label} key`} onClick={copy}>
            {copied === 'copied' ? 'Copied' : 'Copy'}
          </button>
          <button type="button" data-part="remove" aria-label={`Remove ${label} key`} onClick={ask}>Remove</button>
        </div>
      )}
      {state === 'refused' && (
        <>
          <div className={styles.controls} data-row="key controls">
            {!field && <button type="button" id={id} className={styles.button} aria-label={`Replace ${label} key`} onClick={openField}>Replace</button>}
            <button type="button" className={styles.button} data-part="remove" aria-label={`Remove ${label} key`} onClick={ask}>Remove</button>
          </div>
          <div className={styles.refusal}>
            <p role="alert" className={styles.problem}><WarningGlyph className={styles.problemMark} tone="rust" /><span>{refusedKey(label)}</span></p>
            <a className={styles.link} href={keyPage} target="_blank" rel="noopener noreferrer">
              {checkItAt(label)}<span className="sr-only">, in a new tab</span>
            </a>
          </div>
        </>
      )}
      {field && !asking && (
        <KeyField
          name={name}
          label={label}
          refusedBy={refusedBy}
          onSave={save}
          // What could not be saved stays in its field whatever another row does; an empty one is open only as long as it stands so.
          onLeft={empty => setMode(empty && open ? 'rest' : 'field')}
          onShut={mode === 'field' && !(key === undefined && open) ? () => { setMode('rest'); focusOn(`#${id}`); } : undefined}
        />
      )}
      <div role="status" className={styles.note}>
        {words || removed}
        {copied === 'copied' && <span className="sr-only">{label} key copied.</span>}
      </div>
    </div>
  );
}
