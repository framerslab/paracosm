import { useEffect, useState, type RefObject } from 'react';
import { OneRowScroller } from '../shared/OneRowScroller';
import styles from './ReportView.module.scss';

const sections = [
  ['summary', 'Verdict'], ['turns', 'Turns'], ['leaders', 'Leaders'],
  ['toolbox', 'Tools'], ['references', 'Sources'], ['report-details', 'Details'],
] as const;

/** Contents for the current report, shown as a rail on desktop. */
export function ReportSideNav({ scrollRoot, desktop }: { scrollRoot: RefObject<HTMLDivElement | null>; desktop: boolean }) {
  const [activeId, setActiveId] = useState<string>('summary');

  useEffect(() => {
    const root = scrollRoot.current;
    if (!root) return;
    const update = () => {
      const top = root.getBoundingClientRect().top + (desktop ? 32 : 112);
      const current = [...sections].reverse().find(([id]) => {
        const section = root.querySelector(`#${id}`);
        return section && section.getBoundingClientRect().top <= top;
      });
      setActiveId(current?.[0] ?? 'summary');
    };
    root.addEventListener('scroll', update, { passive: true });
    return () => root.removeEventListener('scroll', update);
  }, [desktop, scrollRoot]);

  const links = sections.map(([id, label]) => (
    <a key={id} href={`#${id}`} aria-current={activeId === id ? 'location' : undefined}
      onClick={() => {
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
