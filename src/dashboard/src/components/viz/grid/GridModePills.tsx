import { useMediaQuery, PHONE_QUERY } from './useMediaQuery.js';

export type GridMode = 'living' | 'mood' | 'forge' | 'ecology' | 'divergence';

/** The size of the words on the mode tabs and their counts: 15 px, the size nothing in the Viz rows goes under. */
const READ_SIZE = 15;

/** Hints are scenario-templated. `{people}` = plural population noun,
 *  `{person}` = singular, both lower-case. Resolved at render time. */
const MODES: { key: GridMode; label: string; hint: string }[] = [
  { key: 'living', label: 'Living', hint: 'Full field + {person} seeds + all events' },
  { key: 'mood', label: 'Mood', hint: 'Each {person} ringed in the colour of their mood' },
  { key: 'forge', label: 'Forge', hint: 'Field dimmed; every tool forged so far, and a line where a department used one again' },
  { key: 'ecology', label: 'Ecology', hint: 'Glyphs hidden; food, water, power and volume tint a quadrant each' },
  { key: 'divergence', label: 'Divergence', hint: 'Who is alive in one colony and dead in the other' },
];

/** The views' names in their order, for the tab's placeholder. */
export const GRID_MODE_NAMES: readonly string[] = MODES.map(mode => mode.label);

function interpolate(
  template: string,
  labels: { person: string; people: string; Person: string; People: string },
): string {
  return template
    .replace(/\{person\}/g, labels.person)
    .replace(/\{Person\}/g, labels.Person)
    .replace(/\{people\}/g, labels.people)
    .replace(/\{People\}/g, labels.People);
}

export function gridModeHint(
  mode: GridMode,
  labels: { person: string; people: string; Person: string; People: string },
): string {
  const template = MODES.find(m => m.key === mode)?.hint ?? '';
  return interpolate(template, labels);
}

/**
 * Mode pill row rendered above each leader grid. Shared state lifted
 * to SwarmViz so toggling on one leader also toggles the other —
 * panels stay visually comparable across mode switches.
 * Optional counts render as a "· N" suffix — typically used for FORGE
 * (total approved forges across both leaders) and DIVERGENCE (total
 * diverged colonists across both sides).
 */
export function GridModePills({
  mode,
  onChange,
  counts,
  labels,
}: {
  mode: GridMode;
  onChange: (next: GridMode) => void;
  counts?: Partial<Record<GridMode, number>>;
  labels: { person: string; people: string; Person: string; People: string };
}) {
  const isPhone = useMediaQuery(PHONE_QUERY);

  // On phone viewports the 5-pill row was horizontally scrollable but
  // ate ~44px of vertical chrome + always required the user to swipe
  // sideways to see DIVERGENCE / ECOLOGY. Native <select> renders the
  // current mode + a tap target that opens the system picker — cleaner
  // and reclaims the row for actual viz content.
  if (isPhone) {
    // The menu is never narrower than its chosen word: in the monospaced
    // face each character takes 1ch and the 0.08em letter spacing. The
    // padding, the edges and the arrow take 32 to 35 px more (measured in
    // Chromium: "LIVING" needs 98 px, "DIVERGENCE · 60" 200 px), so 36 px
    // holds them: the words' own letters take less than 1ch each. It grows
    // into the row's free space.
    const chosen = MODES.find(m => m.key === mode);
    const chosenCount = counts?.[mode];
    const chosenWord = `${chosen?.label ?? ''}${typeof chosenCount === 'number' && chosenCount > 0 ? ` · ${chosenCount}` : ''}`;
    const wordWidth = `calc(${chosenWord.length} * 1ch + 36px)`;
    return (
      <select
        aria-label="Grid viz mode"
        value={mode}
        onChange={(e) => onChange(e.target.value as GridMode)}
        title={interpolate(MODES.find(m => m.key === mode)?.hint ?? '', labels)}
        style={{
          flex: '1 1 auto',
          width: wordWidth,
          minWidth: wordWidth,
          padding: '8px 10px',
          fontSize: 16,  // iOS Safari zoom-on-focus threshold
          fontFamily: 'var(--sans)',
          fontWeight: 600,
          background: 'var(--bg-deep)',
          color: 'var(--text-1)',
          border: '1px solid var(--edge-control)',
          borderRadius: 'var(--radius-md)',
          cursor: 'pointer',
          minHeight: 44,  // WCAG 2.5.5 target size
        }}
      >
        {MODES.map((m) => {
          const count = counts?.[m.key];
          const countSuffix = typeof count === 'number' && count > 0 ? ` · ${count}` : '';
          return (
            <option key={m.key} value={m.key}>
              {m.label}{countSuffix}
            </option>
          );
        })}
      </select>
    );
  }

  return (
    <div
      role="tablist"
      aria-label="Grid viz mode"
      style={{
        display: 'flex',
        gap: 0,
        padding: 0,
        background: 'var(--bg-deep)',
        border: '1px solid var(--edge-control)',
        borderRadius: 'var(--radius-md)',
        // Five labels (LIVING/MOOD/FORGE/ECOLOGY/DIVERGENCE) at
        // whitespace-nowrap don't shrink below their text width, so
        // they overflow on phone viewports and visually slide under
        // the ⋯ + ? Help buttons next to this row. overflow-x:auto
        // clips at the container bound; touch-swipe (or mouse scroll)
        // brings hidden pills into view without them stomping the
        // toolbar buttons.
        overflowX: 'auto',
        scrollbarWidth: 'thin',
      }}
    >
      {MODES.map((m, i) => {
        const active = mode === m.key;
        const count = counts?.[m.key];
        const resolvedHint = interpolate(m.hint, labels);
        return (
          <button
            key={m.key}
            type="button"
            role="tab"
            aria-selected={active}
            data-grid-mode={m.key}
            onClick={() => onChange(m.key)}
            title={resolvedHint}
            style={{
              // 1 0 auto: grow to fill the row on desktop, but never
              // shrink below the natural label width. With nowrap text
              // this means pills always render legibly; the container's
              // overflow-x:auto absorbs the leftover width on phone
              // viewports rather than squishing pills into letter-stacks.
              flex: '1 0 auto',
              minHeight: 44,
              padding: '4px 14px',
              // 15 px, the size nothing in the Viz rows goes under.
              fontSize: READ_SIZE,
              fontFamily: 'var(--sans)',
              fontWeight: 600,
              border: 'none',
              borderLeft: i === 0 ? 'none' : '1px solid var(--edge-control)',
              borderRadius: 0,
              // The view on screen in the ink, the colour no leader takes.
              background: active ? 'var(--text-1)' : 'transparent',
              color: active ? 'var(--bg-deep)' : 'var(--text-1)',
              cursor: 'pointer',
              transition: 'background 120ms, color 120ms',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
              whiteSpace: 'nowrap',
            }}
          >
            <span>{m.label}</span>
            {typeof count === 'number' && count > 0 && (
              <span
                style={{
                  padding: '0 2px',
                  color: active ? 'var(--bg-deep)' : 'var(--text-2)',
                  fontSize: READ_SIZE,
                  fontWeight: 600,
                  fontFamily: 'var(--mono)',
                  minWidth: 14,
                  textAlign: 'center',
                }}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
