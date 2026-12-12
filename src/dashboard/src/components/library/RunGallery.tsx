/**
 * The Library's gallery: the same runs, order, range, search and page as
 * the table, as cards. Each card draws the run's trajectory large, with
 * the scenario, the leaders, the date, the cost and the outcome under it.
 * The groups above page 1 (runs kept in this browser only, saved replays)
 * are cards in the gallery too, each list under its group's line;
 * a card is one target, holds no key of its own, and opens the run in the
 * panel. One card a row on a phone, two on a tablet, three on desktop and
 * four wide, two beside an open run. While the first runs load, cards are
 * drawn as outlines at their final size.
 *
 * @module paracosm/dashboard/library/RunGallery
 */
import * as React from 'react';
import styles from './RunGallery.module.scss';
import { PlaceholderFrame, PlaceholderLine, useLoadingPhase, useReveal } from '../shared/Loading.js';
import { Trajectory } from './Trajectory.js';
import { costWords, dateWords, leadersWords, outcomeWords, rowName, type LibraryRow } from './libraryRows.js';

export interface RunGalleryProps {
  rows: LibraryRow[];
  loading: boolean;
  onOpen: (row: LibraryRow) => void;
  /** The open run: its card carries the accent rule and `aria-current`. */
  openKey?: string | null;
  /** True beside an open run: two cards a row. */
  compact?: boolean;
  /** The Library's read identity (Retry count and filters): a new value starts the placeholder's wait again. */
  restart?: string | number;
  /** The list's name: "Runs" for the server's runs, the group's own name for a group drawn above them. */
  label?: string;
}

/** Moves focus to the card before or after `from`. */
function focusSibling(from: HTMLElement, step: 1 | -1): void {
  const cards = Array.from(from.closest('ul')?.querySelectorAll<HTMLElement>('[data-run-card]') ?? []);
  cards[cards.indexOf(from) + step]?.focus();
}

export function RunGallery({ rows, loading, onOpen, openKey = null, compact = false, restart = 0, label = 'Runs' }: RunGalleryProps): JSX.Element {
  const waiting = loading && rows.length === 0;
  const phase = useLoadingPhase(waiting, { key: 'tab:LibraryTab', reveal: 'library-runs', stallMs: 0, restart });
  const reveal = useReveal('library-runs', !waiting);
  if (waiting) {
    return (
      <PlaceholderFrame phase={phase} className={styles.grid} data-compact={compact ? 'true' : undefined} data-testid="library-runs-placeholder">
        {Array.from({ length: 8 }, (_, index) => (
          <div key={index} className={`${styles.card} ${styles.placeholderCard}`} data-placeholder-box={`run-card-${index + 1}`}>
            <span className={styles.line}><PlaceholderLine width="100%" /></span>
            <span className={styles.scenario}><PlaceholderLine width="60%" /></span>
            <span className={styles.facts}><PlaceholderLine width="80%" /></span>
          </div>
        ))}
      </PlaceholderFrame>
    );
  }
  return (
    <ul className={[styles.grid, reveal].filter(Boolean).join(' ')} data-compact={compact ? 'true' : undefined} aria-label={label}>
      {rows.map(row => {
        const date = dateWords(row.createdAt);
        return (
          <li key={row.key}>
            <button
              type="button"
              className={styles.card}
              data-run-card
              data-run-key={row.key}
              data-run-id={row.openId}
              aria-label={rowName(row)}
              aria-current={row.key === openKey ? 'true' : undefined}
              onClick={() => onOpen(row)}
              onKeyDown={event => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  event.stopPropagation();
                  focusSibling(event.currentTarget, event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : -1);
                } else if (event.key === 'Enter' || event.key === ' ') {
                  event.stopPropagation();
                }
              }}
            >
              <span className={styles.line}>
                {row.trajectory.length >= 2 ? <Trajectory points={row.trajectory} width={160} height={48} fill /> : <span className={styles.noLine} />}
              </span>
              <span className={styles.words}>
                <span className={styles.scenario}>{row.scenario}</span>
                <span className={styles.facts}>{leadersWords(row)}</span>
                <span className={styles.facts}>{`${date.day} ${date.year} · ${costWords(row.costUSD)}`}</span>
                <span className={styles.outcome}>{outcomeWords(row.outcome)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
