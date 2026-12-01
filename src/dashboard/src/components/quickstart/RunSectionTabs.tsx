/**
 * The Run tab's row of two tabs under the frame: Simulation, the default,
 * and Digital twin. It follows the tabs pattern with automatic activation:
 * the arrow keys, Home and End choose and focus a tab, and only the chosen
 * tab is in the tab order. A tab that holds a draft the other tab's view
 * hides shows a dot and says "draft kept". From Start's press until the run
 * opens or fails, both tabs are unavailable.
 *
 * A choice of the other tab, by press or by key, sends one `mk_tab` event
 * with that tab's fixed name. A press of the chosen tab, a locked row, and a
 * tab the address or the page restores send none.
 *
 * From 1,100 px the row names the chosen tab's run at its right, outside
 * the tablist: the scenario and its leaders, and from 1,440 px its turns and
 * time as well.
 *
 * @module paracosm/dashboard/quickstart/RunSectionTabs
 */
import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { sendEvent } from '../../analytics/send';
import { RUN_SECTIONS, type RunSection } from '../../tab-routing';
import styles from './RunSectionTabs.module.scss';

/** Each tab's name. */
export const RUN_SECTION_NAMES: Record<RunSection, string> = {
  simulation: 'Simulation',
  twin: 'Digital twin',
};

/** The row's spoken name. */
export const RUN_SECTIONS_NAME = 'Run sections';
/** Said after a tab's name while it holds a draft the other tab's view hides. */
export const DRAFT_KEPT = ', draft kept';
/** Said after a tab's name from Start's press until the run opens or fails. */
export const UNAVAILABLE_WHILE_STARTING = ', unavailable while the run starts';

/** The id of a tab, and of the panel it controls. */
export const runTabId = (section: RunSection): string => `run-tab-${section}`;
export const runPanelId = (section: RunSection): string => `run-panel-${section}`;

/** The run line at the row's right: its short form from 1,100 px, its whole form from 1,440 px. */
export interface RunSectionLine {
  short: string;
  whole: string;
}

export interface RunSectionTabsProps {
  section: RunSection;
  onSection: (section: RunSection) => void;
  /** True from Start's press until the run opens or fails. */
  locked: boolean;
  /** Which tabs hold a draft. */
  drafts: Record<RunSection, boolean>;
  /** The chosen tab's run, or null while it is not known. */
  line: RunSectionLine | null;
}

export function RunSectionTabs({ section, onSection, locked, drafts, line }: RunSectionTabsProps) {
  const tabs = useRef<Record<RunSection, HTMLButtonElement | null>>({ simulation: null, twin: null });
  const list = useRef<HTMLDivElement>(null);
  const [mark, setMark] = useState<{ left: number; width: number } | null>(null);

  // The underline sits under the chosen tab, and follows it when the row's width or text size changes.
  useLayoutEffect(() => {
    const place = () => {
      const tab = tabs.current[section];
      if (tab) setMark({ left: tab.offsetLeft, width: tab.offsetWidth });
    };
    place();
    const row = list.current;
    if (!row || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(place);
    watch.observe(row);
    for (const tab of Object.values(tabs.current)) if (tab) watch.observe(tab);
    return () => watch.disconnect();
  }, [section]);

  const choose = (next: RunSection) => {
    if (locked || next === section) return;
    sendEvent('mk_tab', { to: next });
    onSection(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const at = RUN_SECTIONS.indexOf(section);
    let next: RunSection | undefined;
    if (event.key === 'ArrowRight') next = RUN_SECTIONS[(at + 1) % RUN_SECTIONS.length];
    else if (event.key === 'ArrowLeft') next = RUN_SECTIONS[(at - 1 + RUN_SECTIONS.length) % RUN_SECTIONS.length];
    else if (event.key === 'Home') next = RUN_SECTIONS[0];
    else if (event.key === 'End') next = RUN_SECTIONS[RUN_SECTIONS.length - 1];
    if (!next) return;
    event.preventDefault();
    if (locked) return;
    choose(next);
    tabs.current[next]?.focus();
  };

  return (
    <div className={styles.row} data-testid="run-section-row">
      <div className={styles.tabs}>
        <div ref={list} role="tablist" aria-label={RUN_SECTIONS_NAME} className={styles.list} data-row="run sections">
          {RUN_SECTIONS.map((id) => {
            const chosen = id === section;
            const dot = drafts[id] && !chosen;
            // The spoken name: the tab's name, then whether it keeps a draft and whether it is unavailable.
            const spoken = RUN_SECTION_NAMES[id] + (dot ? DRAFT_KEPT : '') + (locked ? UNAVAILABLE_WHILE_STARTING : '');
            return (
              <button
                key={id}
                ref={(element) => { tabs.current[id] = element; }}
                type="button"
                role="tab"
                id={runTabId(id)}
                aria-controls={runPanelId(id)}
                aria-label={spoken}
                aria-selected={chosen}
                aria-disabled={locked || undefined}
                tabIndex={chosen ? 0 : -1}
                className={styles.tab}
                data-chosen={chosen ? 'true' : 'false'}
                onClick={() => choose(id)}
                onKeyDown={onKeyDown}
              >
                <span className={styles.name}>{RUN_SECTION_NAMES[id]}</span>
                {dot && <span className={styles.dot} data-draft-dot aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <span
          className={styles.underline}
          data-testid="run-section-underline"
          aria-hidden="true"
          style={mark ? { transform: `translateX(${mark.left}px)`, inlineSize: `${mark.width}px` } : { opacity: 0 }}
        />
      </div>
      {line && (
        <p className={styles.line} data-testid="run-section-line">
          <span className={styles.short}>{line.short}</span>
          <span className={styles.whole}>{line.whole}</span>
        </p>
      )}
    </div>
  );
}
