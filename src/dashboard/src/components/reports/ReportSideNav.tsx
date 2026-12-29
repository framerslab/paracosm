import { useEffect, useRef, useState, type RefObject } from 'react';
import { OneRowScroller } from '../shared/OneRowScroller';
import styles from './ReportView.module.scss';

/** A part of the report: its section's id, and the word that names it. */
export type ReportSection = readonly [id: string, label: string];

/**
 * The section the reader is at. Sections that share a row share a top edge,
 * so among those the one the reader chose stays current, and the first of the
 * row stands for it otherwise. A chosen section the page cannot scroll up to
 * the line, at the report's end, stays current while it shows; a reader who
 * scrolls to the end without choosing is at the last one.
 */
export function currentSection(
  tops: ReadonlyArray<readonly [string, number | null]>,
  line: number,
  chosen: string | null,
  bottom: { atEnd: boolean; viewBottom: number },
): string {
  const passed = tops.filter((entry): entry is readonly [string, number] => entry[1] !== null && entry[1] <= line);
  const chosenTop = tops.find(([id]) => id === chosen)?.[1] ?? null;
  if (chosen && chosenTop !== null && bottom.atEnd && chosenTop < bottom.viewBottom) return chosen;
  const last = passed.at(-1);
  if (!last) return 'summary';
  if (bottom.atEnd && passed.length > 1) return tops.findLast(([, top]) => top !== null && top < bottom.viewBottom)?.[0] ?? last[0];
  const row = passed.filter(([, top]) => Math.abs(top - last[1]) < 1).map(([id]) => id);
  if (chosen && row.includes(chosen)) return chosen;
  return row[0];
}

/** The report's parts as one row of words over it, the one the reader is at marked. */
export function ReportSideNav({ scrollRoot, sections }: { scrollRoot: RefObject<HTMLDivElement | null>; sections: readonly ReportSection[] }) {
  const [activeId, setActiveId] = useState<string>('summary');
  const chosen = useRef<string | null>(null);
  const ids = sections.map(([id]) => id).join(' ');

  useEffect(() => {
    const root = scrollRoot.current;
    if (!root) return;
    const update = () => {
      const view = root.getBoundingClientRect();
      const tops = ids.split(' ').map(id => {
        const section = root.querySelector(`#${id}`);
        return [id, section ? section.getBoundingClientRect().top : null] as const;
      });
      const atEnd = root.scrollHeight - root.scrollTop - root.clientHeight < 2;
      const next = currentSection(tops, view.top + 56, chosen.current, { atEnd, viewBottom: view.bottom });
      // A reader who scrolls on leaves the section they chose.
      if (next !== chosen.current) chosen.current = null;
      setActiveId(next);
    };
    root.addEventListener('scroll', update, { passive: true });
    return () => root.removeEventListener('scroll', update);
  }, [ids, scrollRoot]);

  return (
    <nav className={styles.words} aria-label="Report sections">
      <OneRowScroller label="sections" previousName="Previous sections" nextName="Next sections" rowClassName={styles.wordRow}>
        {sections.map(([id, label]) => (
          <a key={id} href={`#${id}`} aria-current={activeId === id ? 'location' : undefined}
            onClick={event => {
              const root = scrollRoot.current;
              const section = root?.querySelector<HTMLElement>(`#${id}`);
              // A press with a modifier follows the link as the browser would.
              if (!root || !section || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              // The report's own box scrolls to the part, and the page round it keeps its place.
              event.preventDefault();
              const url = new URL(window.location.href);
              url.hash = id;
              if (url.href !== window.location.href) window.history.pushState(window.history.state, '', url);
              chosen.current = id;
              setActiveId(id);
              root.scrollTop += section.getBoundingClientRect().top - root.getBoundingClientRect().top - 8;
              section.querySelector<HTMLElement>(':is(h1, h2)')?.focus({ preventScroll: true });
            }}>
            {label}
          </a>
        ))}
      </OneRowScroller>
    </nav>
  );
}
