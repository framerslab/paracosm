/**
 * The row of keys of Studio's scenario creator, Save, Run, Download, Copy
 * link and More, and the lines under it: what Run will do and on whose
 * key, the parts a preparation has written, the sentence a save or a run
 * left, and what the scenario's link opens.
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

/** Download and Copy link: what each does, and why Copy link is off when it is. */
export interface LinkKeys {
  onDownload: () => void;
  onCopy: () => void;
  /** Why Copy link is off, or undefined when it works. */
  copyOff?: string;
  /** True for the two seconds after a copy. */
  copied: boolean;
}

/** The address a scenario's link opens: the Run tab on it, by GET /sim/scenario/:id. */
export function scenarioLink(origin: string, id: string): string {
  return `${origin}/sim/scenario/${encodeURIComponent(id)}`;
}

/** The most bytes a scenario's id takes in its link, percent-encoded, as the server's pick takes it. */
export const LINK_ID_MAX_BYTES = 1024;

/** What Copy link says of an id no address can carry: JSON may write half of a character pair, which nothing encodes. */
export const LINK_ID_UNWRITABLE = 'This id holds a character no link can carry.';

/** Why Copy link is off: a scenario never prepared, or an id no link can carry or too long to link; undefined when a link works. */
export function linkOff(id: string, preparedAt: number | null): string | undefined {
  let bytes: number;
  try {
    bytes = encodeURIComponent(id).length;
  } catch {
    // The file parses, so the creator still draws it with its problems listed, and Download still saves it.
    return LINK_ID_UNWRITABLE;
  }
  if (bytes > LINK_ID_MAX_BYTES) return `This id is too long to link: ${bytes.toLocaleString('en-US')} bytes; ${LINK_ID_MAX_BYTES.toLocaleString('en-US')} at most.`;
  if (preparedAt === null) return 'A link works once Run has prepared this scenario.';
  return undefined;
}

/** The line for a link whose saved version is newer than the version Run last prepared. */
export function staleLinkLine(preparedAt: number): string {
  const when = preparedAt > 0
    ? `, from ${new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(preparedAt).replace(/\u202f/g, ' ')}`
    : '';
  return `The link opens the version Run last prepared${when}. Press Run to bring it up to date.`;
}

/** The lines under the head: what Run will do, the parts of a preparation at work, or the sentence an outcome left; then what the link opens. */
export function KeysLines({ state, title, problems, broken, lineId, linkLine = null }: Pick<CreatorKeysProps, 'state' | 'title' | 'problems' | 'broken'> & { lineId: string; linkLine?: string | null }): JSX.Element {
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
          {!note.ok && <span aria-hidden="true" className={styles.glyph}>⚠ </span>}{note.text}{' '}
          {(note.action || note.second) && (
            <span className={styles.noteKeys}>
              {note.action && ('href' in note.action ? (
                <a className={styles.noteKey} href={note.action.href}>{note.action.label}</a>
              ) : (
                <button type="button" className={styles.noteKey} onClick={note.action.run}>{note.action.label}</button>
              ))}
              {note.second && <button type="button" className={styles.noteKey} onClick={note.second.run}>{note.second.label}</button>}
            </span>
          )}
        </p>
      ) : (
        <p id={lineId} className={styles.line}>{runOff ?? runLine(state)}</p>
      )}
      {linkLine && <p className={styles.line} data-testid="link-line">{linkLine}</p>}
    </div>
  );
}

/** The row of keys: Save (or Stop while a preparation works), Run, Download and Copy link (inside More below 600 px), and More. */
export function KeysRow({ state, problems, broken, phone, more, lineId, link }: Omit<CreatorKeysProps, 'title'> & { lineId: string; link?: LinkKeys }): JSX.Element {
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
        id={`${lineId}-more-key`}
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
      {!phone && link && (
        <>
          <button type="button" className={styles.key} onClick={link.onDownload}>Download</button>
          <button
            type="button"
            className={styles.key}
            aria-disabled={!!link.copyOff}
            aria-describedby={link.copyOff ? `${id}-link-off` : undefined}
            onClick={() => {
              if (!link.copyOff) link.onCopy();
            }}
          >
            {link.copied ? 'Link copied' : 'Copy link'}
          </button>
        </>
      )}
      {moreMenu}
      {link?.copyOff && <span id={`${id}-link-off`} hidden>{link.copyOff}</span>}
      {saveOff && <span id={`${id}-save-off`} hidden>{saveOff}</span>}
      {runOff && <span id={`${id}-run-off`} hidden>{runOff}</span>}
    </div>
  );
}
