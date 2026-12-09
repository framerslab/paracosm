/**
 * The colony drawn small at the head of the people column: a tile a
 * department, a ring a living person, at rest at the latest turn.
 *
 * The places are the living grid's own. `computeGridPositions` and
 * `computeDeptCenters` are the layout the Visualization tab's
 * LivingSwarmGrid draws its people and department clusters from, so a
 * person stands in the same cluster here as there. The grid component
 * itself is a canvas that plays (its cells, flares and sound move with the
 * run and it carries its own toolbar), and this map never moves and is a
 * list a keyboard can walk, so the map draws the grid's layout as SVG
 * rather than mounting that canvas.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react';
import { computeGridPositions } from '../viz/grid/gridPositions';
import { computeDeptCenters } from '../viz/grid/deptCenters';
import type { CellSnapshot } from '../viz/viz-types';
import type { ChatColony, ChatPerson } from './chatRun';
import styles from './ChatPanel.module.scss';

/** From this many living people the map draws the rings of the chosen and the found alone. */
export const MAP_RING_LIMIT = 200;

/** The side of the square the grid's layout is computed in, before it is stretched to the map's box. */
const LAYOUT_SIDE = 240;
const TILE = 14;
const RING = 3.5;
/** The radius of a ring's press area: 24 px across, whatever the ring's size. */
const PRESS_RADIUS = 12;

interface ColonyMapProps {
  colony: ChatColony;
  /** The colour the Visualization tab draws this colony in. */
  colour: string;
  chosenId: string | null;
  /** The people Find matches, or null while Find is empty. */
  foundIds: ReadonlySet<string> | null;
  /** Whether the rings take a press and the keyboard: from 600 px. Below, the map is a picture. */
  interactive: boolean;
  /** The map's name for a screen reader. */
  label: string;
  onChoose: (person: ChatPerson) => void;
}

function cellOf(person: ChatPerson): CellSnapshot {
  return {
    agentId: person.id,
    name: person.name,
    department: person.department,
    role: person.role,
    rank: 'junior',
    alive: person.alive,
    marsborn: person.born,
    psychScore: 0,
    childrenIds: [],
    featured: false,
    mood: 'neutral',
    shortTermMemory: [],
  };
}

/**
 * The small map of one colony at the head of Chat's people column. From
 * 600 px it is a list a keyboard walks (the arrow keys move from ring to
 * ring, Enter chooses) and a ring takes a press; below, it is a picture
 * and the rows do the choosing. The chosen person's ring is drawn in the
 * ink at twice the size with their name beside it; from
 * {@link MAP_RING_LIMIT} living people only that ring and the rings Find
 * matches are drawn over the tiles.
 */
export function ColonyMap({ colony, colour, chosenId, foundIds, interactive, label, onChoose }: ColonyMapProps) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 300, height: 96 });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width > 0 && height > 0) setSize({ width: Math.round(width), height: Math.round(height) });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const living = useMemo(() => colony.people.filter(person => person.alive), [colony]);
  const drawn = useMemo(() => {
    // The places are computed from the whole roster, the dead included, as
    // the Visualization tab computes them: a department whose last living
    // member died keeps its place, and the others keep theirs.
    const cells = colony.people.map(cellOf);
    const places = computeGridPositions(cells, 'departments', LAYOUT_SIDE, LAYOUT_SIDE);
    const scaleX = size.width / LAYOUT_SIDE;
    const scaleY = size.height / LAYOUT_SIDE;
    // A tile stands at the centre of its department's living people, as on
    // the Visualization tab, and where nobody of a department is left alive,
    // at the centre of everyone it held, so the department keeps its tile.
    const ofTheLiving = computeDeptCenters(cells, places);
    const ofEveryone = computeDeptCenters(cells.map(cell => ({ ...cell, alive: true })), places);
    const tiles = [...ofEveryone].map(([department, everyone]) => {
      const centre = ofTheLiving.get(department) ?? everyone;
      return {
        department,
        x: Math.min(size.width - TILE, Math.max(0, centre.x * scaleX - TILE / 2)),
        y: Math.min(size.height - TILE, Math.max(0, centre.y * scaleY - TILE / 2)),
      };
    });
    const rings = living
      .map(person => {
        const place = places.get(person.id);
        return place ? { person, x: place.x * scaleX, y: place.y * scaleY } : null;
      })
      .filter((ring): ring is { person: ChatPerson; x: number; y: number } => ring !== null)
      // Left to right, then top to bottom: the order the arrow keys walk.
      .sort((a, b) => a.x - b.x || a.y - b.y);
    return { tiles, rings };
  }, [colony, living, size.width, size.height]);

  const ringsForAll = living.length < MAP_RING_LIMIT;
  const shown = drawn.rings.filter(ring => ringsForAll || ring.person.id === chosenId || foundIds?.has(ring.person.id));
  // The ring the keyboard is on, where it is still drawn: a person who
  // died or left Find's matches takes their ring with them.
  const active = shown.find(ring => ring.person.id === activeId)?.person.id ?? null;
  const named = shown.find(ring => ring.person.id === (hoveredId ?? active)) ?? shown.find(ring => ring.person.id === chosenId);

  /**
   * The ring a pointer is on: the one whose centre is nearest, within the
   * press area. Two rings can stand closer together than a press area is
   * wide, so the nearest centre decides, never the order they are drawn in.
   */
  const ringAt = (event: MouseEvent<SVGSVGElement>) => {
    const frame = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - frame.left;
    const y = event.clientY - frame.top;
    let nearest: (typeof shown)[number] | null = null;
    let least = PRESS_RADIUS * PRESS_RADIUS;
    for (const ring of shown) {
      const distance = (ring.x - x) ** 2 + (ring.y - y) ** 2;
      if (distance <= least) {
        least = distance;
        nearest = ring;
      }
    }
    return nearest;
  };
  const onPress = (event: MouseEvent<SVGSVGElement>) => {
    // A press with no place of its own (a key, a script on the ring itself) is that ring's.
    const pointed = event.detail > 0 && (event.clientX !== 0 || event.clientY !== 0);
    const id = pointed ? null : (event.target as Element).closest('[data-person]')?.getAttribute('data-person');
    const ring = pointed ? ringAt(event) : shown.find(candidate => candidate.person.id === id) ?? null;
    if (ring) onChoose(ring.person);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (shown.length === 0) return;
    const at = shown.findIndex(ring => ring.person.id === (active ?? chosenId));
    let next = at;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = at < 0 ? 0 : Math.min(shown.length - 1, at + 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = at < 0 ? 0 : Math.max(0, at - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = shown.length - 1;
    else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (at >= 0) onChoose(shown[at].person);
      return;
    } else return;
    event.preventDefault();
    setActiveId(shown[next].person.id);
  };

  const ringId = (id: string) => `chat-map-ring-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  const labelOnLeft = named !== undefined && named.x > size.width * 0.6;

  return (
    <div
      ref={box}
      className={styles.map}
      style={{ '--map-colour': colour } as CSSProperties}
      {...(interactive ? {
        role: 'listbox',
        tabIndex: 0,
        'aria-label': label,
        'aria-activedescendant': active ? ringId(active) : undefined,
        onKeyDown,
        onBlur: () => setActiveId(null),
      } : { 'aria-hidden': true })}
      data-testid="chat-colony-map"
    >
      <svg
        width={size.width}
        height={size.height}
        viewBox={`0 0 ${size.width} ${size.height}`}
        focusable="false"
        aria-hidden={interactive ? undefined : true}
        {...(interactive ? {
          onClick: onPress,
          onMouseMove: (event: MouseEvent<SVGSVGElement>) => setHoveredId(ringAt(event)?.person.id ?? null),
          onMouseLeave: () => setHoveredId(null),
        } : {})}
      >
        {drawn.tiles.map(tile => (
          <rect key={tile.department} className={styles.mapTile} x={tile.x} y={tile.y} width={TILE} height={TILE} />
        ))}
        {shown.map(({ person, x, y }) => {
          const chosen = person.id === chosenId;
          const found = foundIds?.has(person.id) ?? false;
          const quiet = foundIds !== null && !found && !chosen;
          return (
            <g
              key={person.id}
              id={ringId(person.id)}
              {...(interactive ? {
                role: 'option',
                'aria-label': person.name,
                'aria-selected': chosen,
              } : {})}
              className={[
                styles.mapRing,
                chosen ? styles.mapRingChosen : '',
                found ? styles.mapRingFound : '',
                quiet ? styles.mapRingQuiet : '',
                person.id === active ? styles.mapRingActive : '',
              ].filter(Boolean).join(' ')}
              data-person={person.id}
            >
              {/* The press area: 24 px across, whatever the ring's size. */}
              {interactive && <circle className={styles.mapHit} cx={x} cy={y} r={PRESS_RADIUS} />}
              <circle className={styles.mapHalo} cx={x} cy={y} r={(chosen ? RING * 2 : RING) + 2} />
              <circle className={styles.mapMark} cx={x} cy={y} r={chosen ? RING * 2 : RING} />
            </g>
          );
        })}
        {named && (
          <text
            className={styles.mapName}
            x={labelOnLeft ? named.x - 12 : named.x + 12}
            y={Math.min(size.height - 4, Math.max(14, named.y + 5))}
            textAnchor={labelOnLeft ? 'end' : 'start'}
            aria-hidden="true"
          >
            {named.person.name}
          </text>
        )}
      </svg>
    </div>
  );
}
