import { useEffect, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import type { CellSnapshot, TurnSnapshot } from '../viz-types.js';
import { HexacoRadar } from '../HexacoRadar.js';
import { usePinnedClose } from './usePinnedClose.js';
import { useMediaQuery, PHONE_QUERY } from './useMediaQuery.js';
import { firstName } from '../../chat/chatRun.js';
import { AiWritten } from '../../shared/AiWritten.js';
import styles from './ClickPopover.module.scss';

interface HexacoShape { O: number; C: number; E: number; A: number; Em: number; HH: number }

export interface ClickPopoverPayload {
  cell: CellSnapshot;
  /** Anchor coordinates in overlay-canvas pixel space. */
  x: number;
  y: number;
  /** Moves focus to the Close key on opening, for a drilldown opened from a list that closes. */
  focus?: boolean;
}

interface ClickPopoverProps {
  payload: ClickPopoverPayload | null;
  keepHeaderInView?: boolean;
  /** Container size so the popover can flip when near an edge. */
  containerW: number;
  containerH: number;
  sideColor: string;
  hexacoById?: Map<string, HexacoShape>;
  snapshots?: TurnSnapshot[];
  onClose: (restoreOpener?: boolean) => void;
  /** Opens Chat with the person: their name, and their id where the run records one. */
  onOpenChat?: (name: string, agentId?: string) => void;
  /**
   * The card stands in the flow of what holds it, at its full width, in place
   * of floating by the glyph: Watch pins a person at the head of its trace.
   * It opens with the person's mood and `words`, and reads in sentence case.
   */
  docked?: boolean;
  /** What the person said in the turn on screen. */
  words?: string;
  /** Keys at the card's foot, in place of Chat's. */
  actions?: ReactNode;
  /** The card is put away for now, and comes back as it was: no key and no press closes it meanwhile. */
  aside?: boolean;
}

/** The card's labels, as the floating card and the docked one write them. */
const FLOATING_LABELS = { department: 'DEPT', age: 'AGE', mood: 'MOOD', psych: 'PSYCH', origin: 'ORIGIN', partner: 'PARTNER', children: 'CHILDREN', memory: 'Recent memory' };
const DOCKED_LABELS = { department: 'Department', age: 'Age', mood: 'Mood', psych: 'Morale', origin: 'Origin', partner: 'Partner', children: 'Children', memory: 'Earlier in the run' };

/** An id in lower case as words that start a line: "food-systems" reads "Food systems". */
const asWords = (id: string): string => {
  const words = id.replace(/[_-]+/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const HEXACO_LABELS: Record<keyof HexacoShape, string> = {
  O: 'Openness',
  C: 'Conscientiousness',
  E: 'Extraversion',
  A: 'Agreeableness',
  Em: 'Emotionality',
  HH: 'Honesty-Humility',
};

function topHexacoAxes(h: HexacoShape | undefined): string {
  if (!h) return '';
  const entries = Object.entries(h) as Array<[keyof HexacoShape, number]>;
  entries.sort((a, b) => b[1] - a[1]);
  return entries
    .slice(0, 2)
    .map(([k, v]) => `${HEXACO_LABELS[k]} ${v.toFixed(2)}`)
    .join(' · ');
}

/**
 * Floating colonist drilldown popover. Anchored near the clicked glyph
 * with viewport-aware placement (auto-flip left/up when near edge).
 * Shows identity, HEXACO radar, mood+psych, family, memory quotes,
 * click-to-chat. Dismissible via Esc, close button, or backdrop click.
 */
export function ClickPopover(props: ClickPopoverProps) {
  const {
    payload,
    keepHeaderInView = false,
    containerW,
    containerH,
    sideColor,
    hexacoById,
    snapshots,
    onClose,
    onOpenChat,
    docked = false,
    words,
    actions,
    aside = false,
  } = props;
  const labels = docked ? DOCKED_LABELS : FLOATING_LABELS;
  const headerRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Once for each person opened by a key, not on each new payload: a page that draws again while the card is
  // open (a trace line coming in) would take focus back from a key in the card.
  const focusFor = payload?.focus ? payload.cell.agentId : null;
  useEffect(() => {
    if (focusFor !== null) closeRef.current?.focus({ preventScroll: true });
  }, [focusFor]);

  // In the Viz panel a drilldown can open from a spotlight below the grid,
  // with the grid scrolled above the view at any screen height: the header,
  // with the name and the Close key, is brought into view. `nearest` leaves
  // a header already in view where it stands.
  useLayoutEffect(() => {
    if (keepHeaderInView && payload) {
      headerRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [keepHeaderInView, payload]);

  usePinnedClose(payload !== null && !aside, panelRef, onClose);

  const hexaco = useMemo(() => {
    if (!payload || !hexacoById) return undefined;
    return hexacoById.get(payload.cell.agentId) ?? hexacoById.get(payload.cell.name);
  }, [payload, hexacoById]);

  const memoryQuotes = useMemo(() => {
    if (!payload) return [] as string[];
    const out: string[] = [...(payload.cell.shortTermMemory ?? [])].filter(memory => !words || !memory.includes(words));
    if (snapshots) {
      for (let i = snapshots.length - 1; i >= 0 && out.length < 3; i--) {
        const found = snapshots[i].cells.find(c => c.agentId === payload.cell.agentId);
        if (!found) continue;
        for (const q of found.shortTermMemory ?? []) {
          if (q && !out.includes(q) && (!words || !q.includes(words))) out.push(q);
          if (out.length >= 3) break;
        }
      }
    }
    return out.slice(0, 3);
  }, [payload, snapshots, words]);

  const phone = useMediaQuery(PHONE_QUERY);
  if (!payload) return null;

  // On phones the popover takes nearly full panel width; on desktop it
  // floats next to the clicked glyph with smart edge-flip.
  const POP_W = phone ? Math.min(320, containerW - 16) : 320;
  const POP_H_EST = Math.min(360, containerH - 20);
  const margin = 10;
  const left = phone
    ? Math.max(8, (containerW - POP_W) / 2)
    : (payload.x + POP_W + margin > containerW
        ? Math.max(margin, payload.x - POP_W - margin)
        : Math.min(containerW - POP_W - margin, payload.x + margin));
  const top = phone
    ? Math.max(8, (containerH - POP_H_EST) / 2)
    : (payload.y - POP_H_EST - margin < 0
        ? Math.min(containerH - POP_H_EST - margin, payload.y + margin)
        : Math.max(margin, payload.y - POP_H_EST - margin));

  const cell = payload.cell;
  const morale = typeof cell.psychScore === 'number' ? Math.round(cell.psychScore * 100) : null;
  const generationLabel = (() => {
    const g = cell.generation ?? 0;
    if (g === 0) return 'Earth-born';
    if (g === 1) return 'First-native';
    return `Gen ${g}`;
  })();

  // Cap max-height to the space remaining below `top` within the
  // canvasWrap. `canvasWrap` has overflow:hidden, so a popover positioned
  // at `top` with max-height = containerH - margin*2 would extend past
  // the bottom edge whenever top > margin and the parent's clip would
  // hide the chat button + memory tail with no way for the popover's
  // internal overflow:auto to reveal it. Floor at 120px so a click in
  // the very-bottom row still produces a usable card (it'll flip down
  // via the positioning logic above when there's room).
  const popMaxHeight = Math.max(120, containerH - top - margin);
  const popStyle = {
    '--side-color': sideColor,
    '--pop-left': `${left}px`,
    '--pop-top': `${top}px`,
    '--pop-width': `${POP_W}px`,
    '--pop-max-height': `${popMaxHeight}px`,
  } as CSSProperties;

  return (
    <>
      {!docked && <div onClick={() => onClose()} className={styles.backdrop} />}
      <div
        ref={panelRef}
        role="dialog"
        aria-label={`${cell.name} drilldown`}
        className={docked ? `${styles.popover} ${styles.docked}` : styles.popover}
        style={popStyle}
      >
        <div ref={headerRef} className={styles.headerRow}>
          <div>
            <div className={styles.headerName}>{cell.name}</div>
            <div className={styles.headerSubline}>
              {docked ? cell.role : <>{cell.role} · {cell.rank}</>}
              {!docked && cell.featured && (
                <span className={styles.featuredPill}>FEATURED</span>
              )}
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={() => onClose()}
            aria-label="Close drilldown"
            className={styles.closeBtn}
          >
            ×
          </button>
        </div>

        {docked && (
          <div className={styles.section}>
            <p className={styles.moodLine}>{asWords(cell.department)} · {cell.mood}</p>
            {words && <AiWritten as="p" authored className={styles.words}>{`\u201c${words}\u201d`}</AiWritten>}
          </div>
        )}

        <div className={styles.section}>
          <div className={styles.statsGrid}>
            {!docked && <>
              <span className={styles.statKey}>{labels.department}</span>
              <span className={styles.statValueUpper}>{cell.department}</span>
            </>}
            <span className={styles.statKey}>{labels.age}</span>
            <span className={styles.statValue}>{cell.age ?? '—'}</span>
            {!docked && <>
              <span className={styles.statKey}>{labels.mood}</span>
              <span className={styles.statValue}>{cell.mood}</span>
            </>}
            {morale !== null && (
              <>
                <span className={styles.statKey}>{labels.psych}</span>
                <span className={styles.statValue}>{morale}%</span>
              </>
            )}
            <span className={styles.statKey}>{labels.origin}</span>
            <span className={styles.statValue}>{generationLabel}</span>
            <span className={styles.statKey}>{labels.partner}</span>
            <span className={styles.statValue}>
              {cell.partnerId ? 'yes' : '—'}
            </span>
            <span className={styles.statKey}>{labels.children}</span>
            <span className={styles.statValue}>{cell.childrenIds?.length ?? 0}</span>
          </div>
        </div>

        {hexaco && (
          <div className={styles.section}>
            <div className={styles.sectionLabel}>HEXACO</div>
            <div className={styles.hexacoRow}>
              <div className={styles.hexacoRadarWrap}>
                <HexacoRadar profile={hexaco} size={120} />
              </div>
              <div className={styles.hexacoTopAxes}>
                {topHexacoAxes(hexaco)}
              </div>
            </div>
          </div>
        )}

        {memoryQuotes.length > 0 && (
          <div className={styles.section}>
            <div className={styles.sectionLabel}>{labels.memory}</div>
            <ul className={styles.memoryList}>
              {memoryQuotes.map((q, i) => (
                <li key={i} className={styles.memoryItem}>
                  "{q}"
                </li>
              ))}
            </ul>
          </div>
        )}

        {actions && <div className={styles.sectionLast}>{actions}</div>}

        {onOpenChat && (
          <div className={styles.sectionLast}>
            <button
              type="button"
              onClick={() => onOpenChat(cell.name, cell.agentId || undefined)}
              className={styles.chatBtn}
            >
              Talk with {firstName(cell.name)}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
