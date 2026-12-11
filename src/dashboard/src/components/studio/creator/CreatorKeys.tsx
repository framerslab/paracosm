/**
 * The row of keys of Studio's scenario creator, Save, Run and More, and
 * the lines under it: what Run will do and on whose key, the parts a
 * preparation has written, and the sentence a save or a run left.
 *
 * Run is the one filled key. It turns quiet while a problem stands, and
 * while it works its word counts the parts and Stop stands beside it.
 *
 * @module paracosm/dashboard/studio/creator/CreatorKeys
 */
import * as React from 'react';
import styles from './CreatorKeys.module.scss';
import { PREPARED_PARTS } from './scenarioServer.js';
import type { SaveAndRun } from './useSaveAndRun.js';

export interface CreatorKeysProps {
  state: SaveAndRun;
  /** The scenario's title, for the progress line. */
  title: string;
  problems: number;
  /** True while the JSON does not parse. */
  broken: boolean;
  /** Below 600 px Save and Run are pinned at the foot of the panel. */
  phone: boolean;
  /** What More holds, in order. */
  more: ReadonlyArray<{ label: string; inactive?: string; onChoose: () => void }>;
}

/** Why Save or Run is off, or undefined when it is on. */
export function offReason(state: Pick<SaveAndRun, 'online' | 'cookies'>, problems: number, broken: boolean, doing: 'save' | 'run'): string | undefined {
  if (broken || problems > 0) return `Fix ${broken ? 'the syntax problem' : problems === 1 ? '1 problem' : `${problems} problems`} to ${doing}.`;
  if (!state.cookies) return 'This browser keeps no cookie, so a save would not be yours alone. Download keeps your work.';
  if (!state.online) return doing === 'save'
    ? 'You are offline. Your changes are kept in this browser; Save comes back with the connection.'
    : 'You are offline. Run comes back with the connection.';
  return undefined;
}

/** The line under the row before a press of Run: what it will do, and on whose key. */
export function runLine(state: Pick<SaveAndRun, 'prepared' | 'payer' | 'free'>): string {
  if (state.prepared) return 'Prepared. Run opens it on the Run tab.';
  if (state.payer === 'own') return 'Run prepares this scenario first, on your own key.';
  if (state.payer === 'host' && state.free) return `Run prepares this scenario first. ${state.free.remaining} of ${state.free.limit} free today.`;
  return 'Run prepares this scenario first.';
}

/** The lines under the head: what Run will do, the parts of a preparation at work, or the sentence an outcome left. */
export function KeysLines({ state, title, problems, broken, lineId }: Pick<CreatorKeysProps, 'state' | 'title' | 'problems' | 'broken'> & { lineId: string }): JSX.Element {
  const runOff = offReason(state, problems, broken, 'run');
  const count = PREPARED_PARTS.length;
  const note = state.note;
  if (state.preparing) {
    return (
      <div className={styles.lines}>
        <p className={styles.progress} role="status" aria-live="polite">
          {`Preparing ${title}: ${state.preparing.done} of ${count} parts`}
        </p>
        <ul className={styles.parts} aria-label="Parts of the preparation">
          {PREPARED_PARTS.map(part => (
            <li key={part.hook}>
              <span className={styles.partName}>{part.name}</span>{' '}
              <span className={styles.partState}>{state.preparing!.parts[part.hook] ?? 'waiting'}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  return (
    <div className={styles.lines}>
      {note ? (
        <p className={styles.note} role="status" aria-live="polite">
          <span aria-hidden="true" className={styles.glyph}>⚠ </span>{note.text}{' '}
          {note.action && ('href' in note.action ? (
            <a className={styles.noteKey} href={note.action.href}>{note.action.label}</a>
          ) : (
            <button type="button" className={styles.noteKey} onClick={note.action.run}>{note.action.label}</button>
          ))}
          {note.second && (
            <>
              {' '}
              <button type="button" className={styles.noteKey} onClick={note.second.run}>{note.second.label}</button>
            </>
          )}
        </p>
      ) : (
        <p id={lineId} className={styles.line}>{runOff ?? runLine(state)}</p>
      )}
    </div>
  );
}

/** The row of keys: Save (or Stop while a preparation works), Run and More. */
export function KeysRow({ state, problems, broken, phone, more, lineId }: Omit<CreatorKeysProps, 'title'> & { lineId: string }): JSX.Element {
  const [moreOpen, setMoreOpen] = React.useState(false);
  const moreKey = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const id = React.useId();
  const saveOff = offReason(state, problems, broken, 'save');
  const runOff = offReason(state, problems, broken, 'run');
  const working = state.preparing !== null;
  const count = PREPARED_PARTS.length;

  React.useEffect(() => {
    if (!moreOpen) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        moreKey.current?.focus();
      } else if (menu.current?.contains(event.target as Node) || moreKey.current?.contains(event.target as Node)) {
        return;
      }
      setMoreOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [moreOpen]);

  const moreMenu = (
    <span className={styles.moreWrap}>
      <button
        type="button"
        ref={moreKey}
        className={styles.key}
        aria-haspopup="menu"
        aria-expanded={moreOpen}
        aria-controls={moreOpen ? `${id}-more` : undefined}
        onClick={() => setMoreOpen(open => !open)}
      >
        More
      </button>
      {moreOpen && (
        <div id={`${id}-more`} ref={menu} role="menu" aria-label="More for this scenario" className={styles.menu}>
          {more.map(item => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={styles.menuItem}
              aria-disabled={!!item.inactive}
              onClick={() => {
                if (item.inactive) return;
                setMoreOpen(false);
                moreKey.current?.focus();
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

  return (
    <div className={styles.row} data-pinned={phone || undefined} role="group" aria-label="Save and run">
      {working ? (
        <button type="button" className={styles.key} onClick={state.stop}>Stop</button>
      ) : (
        <button
          type="button"
          className={styles.key}
          aria-disabled={!!saveOff || state.saving}
          aria-describedby={saveOff ? `${id}-save-off` : undefined}
          onClick={() => {
            if (!saveOff && !state.saving) void state.save();
          }}
        >
          {state.saving ? 'Saving…' : 'Save'}
        </button>
      )}
      <button
        type="button"
        className={`${styles.key} ${styles.run}`}
        data-quiet={!!runOff || undefined}
        aria-disabled={!!runOff || working}
        aria-describedby={runOff ? `${id}-run-off` : lineId}
        onClick={() => {
          if (!runOff && !working) void state.run();
        }}
      >
        {working ? `Preparing… ${state.preparing!.done} of ${count}` : 'Run'}
      </button>
      {moreMenu}
      {saveOff && <span id={`${id}-save-off`} hidden>{saveOff}</span>}
      {runOff && <span id={`${id}-run-off`} hidden>{runOff}</span>}
    </div>
  );
}
