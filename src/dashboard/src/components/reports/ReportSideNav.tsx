import { useEffect, useRef, useState, type RefObject } from 'react';
import { OneRowScroller } from '../shared/OneRowScroller';
import styles from './ReportView.module.scss';

const sections = [
  ['summary', 'Verdict'], ['turns', 'Turns'], ['leaders', 'Leaders'],
  ['toolbox', 'Tools'], ['references', 'Sources'], ['report-details', 'Details'],
] as const;

/**
 * The section the reader is at. Sections that share a row of the end grid
 * share a top edge, so among those the one the reader chose stays current,
 * and the first of the row stands for it otherwise. A chosen section the page
 * cannot scroll up to the line, at the report's end, stays current while it
 * shows.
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
  const row = passed.filter(([, top]) => Math.abs(top - last[1]) < 1).map(([id]) => id);
  if (chosen && row.includes(chosen)) return chosen;
  return row[0];
}

/** Contents for the current report, shown as a rail on desktop. */
export function ReportSideNav({ scrollRoot, desktop }: { scrollRoot: RefObject<HTMLDivElement | null>; desktop: boolean }) {
  const [activeId, setActiveId] = useState<string>('summary');
  const chosen = useRef<string | null>(null);

  useEffect(() => {
    const root = scrollRoot.current;
    if (!root) return;
    const update = () => {
      const view = root.getBoundingClientRect();
      const tops = sections.map(([id]) => {
        const section = root.querySelector(`#${id}`);
        return [id, section ? section.getBoundingClientRect().top : null] as const;
      });
      const atEnd = root.scrollHeight - root.scrollTop - root.clientHeight < 2;
      const next = currentSection(tops, view.top + (desktop ? 32 : 112), chosen.current, { atEnd, viewBottom: view.bottom });
      // A reader who scrolls on leaves the section they chose.
      if (next !== chosen.current) chosen.current = null;
      setActiveId(next);
    };
    root.addEventListener('scroll', update, { passive: true });
    return () => root.removeEventListener('scroll', update);
  }, [desktop, scrollRoot]);

  const links = sections.map(([id, label]) => (
    <a key={id} href={`#${id}`} aria-current={activeId === id ? 'location' : undefined}
      onClick={() => {
        chosen.current = id;
        setActiveId(id);
        scrollRoot.current?.querySelector<HTMLElement>(`#${id} h2`)?.focus({ preventScroll: true });
      }}>
      {label}
    </a>
  ));

  return (
    <nav className={desktop ? styles.rail : styles.contents} aria-label="Report sections">
      {desktop ? links : (
        <OneRowScroller label="sections" previousName="Previous sections" nextName="Next sections">
          {links}
        </OneRowScroller>
      )}
    </nav>
  );
}
