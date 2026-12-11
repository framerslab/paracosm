import styles from './ChatPanel.module.scss';

/** The warning glyph that stands beside every sentence of the Chat tab that says what failed. */
export function WarningGlyph() {
  return (
    <svg className={styles.warning} viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M10 3.2 17.4 16H2.6L10 3.2Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 8v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="10" cy="14" r="0.9" fill="currentColor" />
    </svg>
  );
}
