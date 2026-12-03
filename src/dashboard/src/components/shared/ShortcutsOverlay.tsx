import { useEffect, useState } from 'react';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import styles from './ShortcutsOverlay.module.scss';

interface Shortcut {
  keys: string[];
  description: string;
  scope: 'Global' | 'Visualization' | 'Chat';
}

const SHORTCUTS: Shortcut[] = [
  { keys: ['?'], description: 'Open this shortcuts overlay', scope: 'Global' },
  { keys: ['Esc'], description: 'Close overlays / drilldown panel', scope: 'Global' },
  { keys: ['←'], description: 'Previous turn', scope: 'Visualization' },
  { keys: ['→'], description: 'Next turn', scope: 'Visualization' },
  { keys: ['Space'], description: 'Play / pause playback', scope: 'Visualization' },
  { keys: ['M'], description: 'Cycle cluster mode (families · departments · mood · age)', scope: 'Visualization' },
  { keys: ['D'], description: 'Toggle divergence tint overlay', scope: 'Visualization' },
  { keys: ['A'], description: 'Collapse / expand the automaton band', scope: 'Visualization' },
  { keys: ['1'], description: 'Automaton: mood propagation', scope: 'Visualization' },
  { keys: ['2'], description: 'Automaton: forge flow', scope: 'Visualization' },
  { keys: ['3'], description: 'Automaton: ecology grid', scope: 'Visualization' },
  { keys: ['Enter'], description: 'Send chat message', scope: 'Chat' },
];

/**
 * Modal overlay listing all keyboard shortcuts. Toggled by `?` from
 * anywhere in the app (skips when focus is in an input/textarea so the
 * user can still type a literal `?`, when focus is inside another
 * dialog, which keeps its own keys, and on a tab whose own help opens on
 * `?`, marked `data-own-help-key`, so one press opens one overlay).
 */
export function ShortcutsOverlay() {
  const [open, setOpen] = useState(false);
  const dialogRef = useFocusTrap<HTMLDivElement>(open);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const editable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement)?.isContentEditable;
      // Another dialog that holds focus keeps its own keys: the Viz tab's
      // help closes on ?, and this overlay does not open in its place.
      const dialog = e.target instanceof Element ? e.target.closest('[role="dialog"]') : null;
      const otherDialog = !!dialog && dialog.getAttribute('aria-label') !== 'Keyboard shortcuts';

      // A tab with a help of its own on ? (the Viz tab) opens that help on
      // the key; this overlay stays shut there, and still closes on ? if open.
      const tabHelp = !open && !!document.querySelector('[data-own-help-key]');

      if (e.key === '?' && !e.metaKey && !e.ctrlKey && !editable && !otherDialog && !tabHelp) {
        e.preventDefault();
        setOpen(o => !o);
      } else if (e.key === 'Escape' && open) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;

  const scopes: Shortcut['scope'][] = ['Global', 'Visualization', 'Chat'];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      onClick={() => setOpen(false)}
      className={styles.backdrop}
    >
      <div ref={dialogRef} tabIndex={-1} onClick={e => e.stopPropagation()} className={styles.dialog}>
        <div className={styles.header}>
          <h2 className={styles.title}>Keyboard Shortcuts</h2>
          <button
            onClick={() => setOpen(false)}
            aria-label="Close shortcuts"
            className={styles.closeBtn}
          >
            ×
          </button>
        </div>

        {scopes.map(scope => {
          const items = SHORTCUTS.filter(s => s.scope === scope);
          if (items.length === 0) return null;
          return (
            <section key={scope} className={styles.section}>
              <h3 className={styles.scopeTitle}>{scope}</h3>
              <ul className={styles.list}>
                {items.map(s => (
                  <li key={s.keys.join('+')} className={styles.row}>
                    <span className={styles.keys}>
                      {s.keys.map((k, i) => (
                        <kbd key={i} className={styles.kbd}>{k}</kbd>
                      ))}
                    </span>
                    <span className={styles.description}>{s.description}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <div className={styles.footer}>
          press <kbd className={styles.kbdInline}>?</kbd> anywhere · <kbd className={styles.kbdInline}>Esc</kbd> to close
        </div>
      </div>
    </div>
  );
}
