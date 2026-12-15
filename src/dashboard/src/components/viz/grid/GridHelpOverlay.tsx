import { useLayoutEffect, useRef } from 'react';
import { useMediaQuery, PHONE_QUERY } from './useMediaQuery.js';
import { useScenarioLabels } from '../../../hooks/useScenarioLabels.js';
import styles from './GridHelpOverlay.module.scss';

interface GridHelpOverlayProps {
  open: boolean;
  opener: HTMLElement | null;
  onClose: () => void;
}

/**
 * Legend + keyboard shortcuts modal. Opens via `?`. Explains what the
 * colors/flares/rings mean so a first-time viewer isn't staring at
 * unlabeled blobs. Dismisses via Esc or backdrop click.
 *
 * As it opens, focus moves to its Close key and stays inside it, a click on
 * its words included, so the Viz tab's own keys (the arrows scrub the turn)
 * leave the panel behind it alone; as it closes, focus goes back to the key
 * that opened it.
 */
export function GridHelpOverlay({ open, opener, onClose }: GridHelpOverlayProps) {
  const phone = useMediaQuery(PHONE_QUERY);
  const labels = useScenarioLabels();
  const closeRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!open) return;
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [open, opener]);

  if (!open) return null;

  const dialogCls = [styles.dialog, phone ? styles.phone : ''].filter(Boolean).join(' ');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Grid viz help"
      data-viz-help=""
      onMouseDown={event => { if (event.target === event.currentTarget) event.preventDefault(); }}
      onClick={onClose}
      // The Close key is the overlay's one key, so Tab keeps focus on it.
      onKeyDown={e => {
        if (e.key === 'Tab') {
          e.preventDefault();
          closeRef.current?.focus({ preventScroll: true });
        }
      }}
      className={styles.backdrop}
    >
      {/* Focusable, so a click on its words keeps focus inside the overlay. */}
      <div tabIndex={-1} onClick={e => e.stopPropagation()} className={dialogCls}>
        <div className={styles.header}>
          <h2 className={styles.title}>What the {labels.place} fields show</h2>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close help" className={styles.closeBtn}>
            ×
          </button>
        </div>

        <Section title="Views">
          <Row k="Living" v={`Every tile, ${labels.person} and the turn's sources and tools`} />
          <Row k="Mood" v={`Each ${labels.person} ringed in the colour of their mood`} />
          <Row k="Forge" v="Tiles dimmed; every tool forged so far, approved or rejected, and a line where a department used one again" />
          <Row k="Ecology" v="Food, water, power and volume tint a quarter of the field each, stronger as they run low" />
          <Row k="Divergence" v={`${labels.People} alive in one ${labels.place} and dead in the other`} />
        </Section>

        <Section title="On a field">
          <Row k="Tile" v={`A Game of Life cell grown from a ${labels.person}'s mood: brightest when born this turn, dimmer as it ages`} />
          <Row k="○ ring" v={`A living ${labels.person}; point at it for their card, press to pin it`} />
          <Row k="◎ double ring" v={`A featured ${labels.person}, named on the field`} />
          <Row k="Coloured ring" v={`Alive here and dead in the other ${labels.place}`} />
          <Row k="× cross" v={`Dead here and alive in the other ${labels.place}`} />
          <Row k="▣ square" v="A tool the judge approved; struck through in rust when rejected" />
          <Row k="▤ page" v="A source a department cited this turn" />
          <Row k="Line" v="In Forge, from a tool to the department that used it again on a later turn" />
          <Row k="Dept label" v="The department's name and count, when Settings turns Dept labels on" />
        </Section>

        <Section title="On the timeline">
          <Row k="+ plus" v="Births that turn" />
          <Row k="× cross" v="Deaths that turn" />
          <Row k="□ square" v="Tools forged that turn: a press opens the turn in Forge" />
          <Row k="△ triangle" v="Crises that turn" />
        </Section>

        <Section title="Keyboard">
          <Row k="1 / 2 / 3 / 4 / 5" v="Switch view (Living / Mood / Forge / Ecology / Divergence)" />
          <Row k="← / →" v="Step turn back / forward" />
          <Row k="End" v="Go to the latest turn" />
          <Row k="Space" v="Play / pause timeline" />
          <Row k="D" v="Show or hide the diff" />
          <Row k="/" v={`Find a ${labels.person}`} />
          <Row k="?" v="Toggle this help overlay" />
          <Row k="Esc" v="Close popover / this overlay" />
          <Row k={`click ${labels.person}`} v={`Pin their card (traits, mood, Talk with)`} />
        </Section>

        <div className={styles.footer}>
          Press <kbd className={styles.kbd}>?</kbd> anytime to reopen.
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={styles.section}>
      <div className={styles.sectionTitle}>{title}</div>
      <div className={styles.rows}>{children}</div>
    </div>
  );
}

function Row({ k, v }: { k: React.ReactNode; v: React.ReactNode }) {
  return (
    <div className={styles.row}>
      <span className={styles.rowKey}>{k}</span>
      <span className={styles.rowVal}>{v}</span>
    </div>
  );
}
