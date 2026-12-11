/**
 * The one small dialog of Studio's scenario creator: the question before
 * Discard changes and before Delete. It closes by Escape, by a press
 * outside it and by its close key, each of which keeps the scenario, and
 * the focus returns to where it was.
 *
 * @module paracosm/dashboard/studio/creator/ConfirmDialog
 */
import * as React from 'react';
import styles from './CreatorKeys.module.scss';

export interface ConfirmDialogProps {
  /** The question: "Discard the changes since your last save?" */
  question: string;
  /** The key that does it: "Discard". */
  confirm: string;
  /** The key that keeps the scenario: "Keep editing". */
  keep: string;
  onConfirm: () => void;
  onKeep: () => void;
}

/** The confirm before a scenario's changes or the scenario itself are let go. */
export function ConfirmDialog({ question, confirm, keep, onConfirm, onKeep }: ConfirmDialogProps): JSX.Element {
  const dialog = React.useRef<HTMLDivElement>(null);
  const keepKey = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  React.useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    keepKey.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onKeep();
        return;
      }
      if (event.key !== 'Tab') return;
      // The focus stays inside the dialog while it is open.
      const keys = [...(dialog.current?.querySelectorAll<HTMLElement>('button') ?? [])];
      if (keys.length === 0) return;
      const at = keys.indexOf(document.activeElement as HTMLElement);
      const next = event.shiftKey ? (at <= 0 ? keys.length - 1 : at - 1) : (at === keys.length - 1 ? 0 : at + 1);
      event.preventDefault();
      keys[next].focus();
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      opener?.focus();
    };
    // The dialog is opened once; its keys do not change while it is open.
  }, []);
  return (
    <div
      className={styles.veil}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onKeep();
      }}
    >
      <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby={`${id}-question`} className={styles.dialog}>
        <button type="button" className={styles.dialogClose} aria-label="Close" onClick={onKeep}>×</button>
        <p id={`${id}-question`} className={styles.dialogQuestion}>{question}</p>
        <div className={styles.dialogKeys}>
          <button type="button" ref={keepKey} className={styles.key} onClick={onKeep}>{keep}</button>
          <button type="button" className={styles.key} onClick={onConfirm}>{confirm}</button>
        </div>
      </div>
    </div>
  );
}
