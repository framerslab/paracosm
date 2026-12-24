/**
 * The creator's preview: the scenario in hand as the Run tab will show it,
 * drawn with Run's own parts (the figures line's words, the demo's line,
 * the colony panel at turn 0 and the run line's turn marks), fed the
 * scenario's JSON as it stands in place of the scenario Run has chosen.
 *
 * It draws the last version with no problems and says so while a problem
 * stands. It is read-only: a press on the title, the brief or a figure puts
 * the form on that field, and a key person goes to their place in the JSON.
 *
 * From 1,440 px it is a column of its own beside the panes; from 600 px a
 * band over them, whose heading folds it to its first line (kept in this
 * browser); below 600 px the third view of the switch.
 *
 * @module paracosm/dashboard/studio/creator/ScenarioPreview
 */
import * as React from 'react';
import styles from './ScenarioPreview.module.scss';
import { SharedColonyPanel } from '../../quickstart/first-screen/SharedColonyPanel.js';
import { RunLine } from '../../quickstart/first-screen/StartBand.js';
import { WarningGlyph } from '../../quickstart/first-screen/marks.js';
import { demoCapLine } from '../../quickstart/first-screen/words.js';
import { useServerFactsIfProvided } from '../../quickstart/first-screen/useServerFacts.js';
import {
  effectiveDepartments,
  effectivePeople,
  effectiveTurns,
  payer,
  readLaunchSettings,
  safeLocalStorage,
  scenarioFigures,
} from '../../quickstart/first-screen/effectiveLaunch.js';
import type { JsonPath } from './jsonLines.js';
import {
  EMPTY_FIGURES,
  PREVIEW_HEADING,
  READ_WHOLE_BRIEF,
  STALE_LINE,
  TRACK_END,
  UNTITLED,
  previewFactsOf,
  trackSpoken,
} from './previewFacts.js';

/** Where the preview stands: a column beside the panes, a band over them, or a view of its own. */
export type PreviewPlace = 'column' | 'band' | 'view';

const FOLDED_KEY = 'paracosm:studioPreviewFolded';

function readFolded(): boolean {
  try {
    return window.localStorage.getItem(FOLDED_KEY) === '1';
  } catch {
    return false;
  }
}

function keepFolded(folded: boolean): void {
  try {
    window.localStorage.setItem(FOLDED_KEY, folded ? '1' : '0');
  } catch {
    // A browser that keeps nothing folds the band for the page alone.
  }
}

/** The scenario to draw, where it stands, and where a press on one of its parts goes. */
export interface ScenarioPreviewProps {
  /** The version drawn: the last with no problems, else the file as it reads. */
  value: unknown;
  /** True while a problem stands, so the version drawn is an earlier one. */
  stale: boolean;
  place: PreviewPlace;
  /** Puts the form on the field a part comes from. */
  onField: (path: JsonPath) => void;
  /** Puts the JSON's caret on a part; for a key person, with the name the preview shows them under. */
  onJson: (path: JsonPath, person?: string) => void;
}

/** The key people as one list, one tab stop: the arrow keys move person to person and Enter goes to them in the JSON. */
function KeyPeople({ people, onJson }: { people: ReturnType<typeof previewFactsOf>['keyPeople']; onJson: (path: JsonPath, person?: string) => void }): JSX.Element | null {
  const [active, setActive] = React.useState(0);
  const id = React.useId();
  const list = React.useRef<HTMLUListElement>(null);
  const at = Math.min(active, Math.max(0, people.length - 1));
  if (people.length === 0) return null;
  const move = (next: number) => {
    const index = Math.max(0, Math.min(people.length - 1, next));
    setActive(index);
    list.current?.querySelector<HTMLElement>(`[data-person="${index}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  return (
    <ul
      ref={list}
      role="listbox"
      aria-label="Key people"
      tabIndex={0}
      aria-activedescendant={`${id}-person-${at}`}
      className={styles.people}
      onKeyDown={(event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowRight') move(at + 1);
        else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') move(at - 1);
        else if (event.key === 'Home') move(0);
        else if (event.key === 'End') move(people.length - 1);
        else if (event.key === 'Enter' || event.key === ' ') onJson(people[at].path, people[at].name);
        else return;
        event.preventDefault();
      }}
    >
      {people.map((person, index) => (
        <li
          key={index}
          id={`${id}-person-${index}`}
          role="option"
          aria-selected={index === at}
          data-person={index}
          className={styles.person}
          onClick={() => {
            setActive(index);
            onJson(person.path, person.name);
          }}
        >
          <span className={styles.personName} translate="no">{person.name}</span>
          <span className={styles.personDepartment}>, {person.department}</span>
        </li>
      ))}
    </ul>
  );
}

/** The scenario in hand as the Run tab will show it. */
export function ScenarioPreview({ value, stale, place, onField, onJson }: ScenarioPreviewProps): JSX.Element {
  const facts = React.useMemo(() => previewFactsOf(value), [value]);
  const serverFacts = useServerFactsIfProvided();
  const [folded, setFolded] = React.useState(() => readFolded());
  const shut = place === 'band' && folded;
  const [whole, setWhole] = React.useState(false);
  const [clamped, setClamped] = React.useState(false);
  const brief = React.useRef<HTMLSpanElement>(null);
  const headingId = React.useId();

  // Whether Run's cut of the brief leaves words out: measured as drawn.
  React.useLayoutEffect(() => {
    const el = brief.current;
    setClamped(!!el && !whole && el.scrollHeight > el.clientHeight + 1);
  }, [facts.brief?.words, whole, shut, place]);

  // The figures line: marks the last figure on each line as drawn, again whenever the line or a figure changes size.
  const figuresLine = React.useRef<HTMLParagraphElement>(null);
  React.useLayoutEffect(() => {
    const line = figuresLine.current;
    if (!line) return undefined;
    const items = Array.from(line.querySelectorAll<HTMLElement>('[data-figure-item]'));
    const mark = () => {
      items.forEach((item, index) => {
        const next = items[index + 1];
        const ends = !next || next.offsetTop >= item.offsetTop + item.offsetHeight / 2;
        if (ends) item.setAttribute('data-line-end', '');
        else item.removeAttribute('data-line-end');
      });
    };
    mark();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(mark);
    watch.observe(line);
    items.forEach(item => watch.observe(item));
    return () => watch.disconnect();
  }, [facts.figures, shut, place]);

  // The demo's line: on the host's key, Run's own sentence for what the free demo plays of this scenario.
  let demo: string | null = null;
  if (serverFacts && facts.figures) {
    const settings = readLaunchSettings(safeLocalStorage());
    const who = payer(serverFacts, settings.overrides);
    if (who === 'host') {
      const own = scenarioFigures(facts.launch);
      const runDepartments = effectiveDepartments(serverFacts, facts.launch, who);
      demo = demoCapLine({
        noun: facts.noun,
        people: { run: effectivePeople(serverFacts, facts.launch, who), own: own.people },
        departments: runDepartments !== undefined && own.departments !== undefined ? { run: runDepartments, own: own.departments } : undefined,
        // The file as it is written: figures set for it on Run are not the file's.
        turns: { run: effectiveTurns(serverFacts, facts.launch, { ...settings, figures: undefined }, who), own: own.turns },
      });
    }
  }

  const title = (
    <button type="button" className={styles.title} data-empty={facts.title === null || undefined} title={facts.title ?? undefined} onClick={() => onField(['labels', 'name'])}>
      <span translate="no">{facts.title ?? UNTITLED}</span>
    </button>
  );
  // Each dot rides with the figure before it, so no line starts with one; the
  // dot of the last figure on a line is hidden (its room kept, so the line
  // breaks where it did), so no line ends with one.
  const figures = (
    <p className={styles.figures} data-testid="preview-figures" ref={figuresLine}>
      {facts.figures
        ? facts.figures.map((part, index, all) => (
          <span key={index} className={styles.figureItem} data-figure-item="">
            <button type="button" className={styles.figure} onClick={() => onField(part.path)}>{part.words}</button>
            {index < all.length - 1 && <span aria-hidden="true" className={styles.dot}> · </span>}
          </span>
        ))
        : <span>{EMPTY_FIGURES}</span>}
    </p>
  );

  return (
    <section className={styles.preview} data-place={place} data-folded={shut || undefined} aria-labelledby={headingId} data-testid="scenario-preview">
      {place === 'band' ? (
        <h3 className={styles.heading} id={headingId}>
          <button
            type="button"
            className={styles.fold}
            aria-expanded={!shut}
            onClick={() => {
              setFolded(!folded);
              keepFolded(!folded);
            }}
          >
            <span>{PREVIEW_HEADING}</span>
            <span aria-hidden="true" className={styles.chevron}>{shut ? '+' : '−'}</span>
          </button>
        </h3>
      ) : (
        <h3 className={styles.heading} id={headingId}>{PREVIEW_HEADING}</h3>
      )}
      <p className={styles.stale} role="status" data-testid="preview-stale">
        {stale && <><WarningGlyph className={styles.glyph} />{STALE_LINE}</>}
      </p>
      {shut ? (
        <div className={styles.firstLine}>
          {title}
          {figures}
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.words}>
            {title}
            {facts.brief && (
              <div className={styles.brief}>
                <button type="button" className={styles.briefText} onClick={() => onField(facts.brief!.path)}>
                  <span ref={brief} className={styles.briefWords} data-whole={whole || undefined}>{facts.brief.words}</span>
                </button>
                {clamped && !whole && (
                  <button type="button" className={styles.readWhole} onClick={() => setWhole(true)}>{READ_WHOLE_BRIEF}</button>
                )}
              </div>
            )}
          </div>
          <div className={styles.facts}>
            {figures}
            {demo && <p className={styles.demo} data-testid="preview-demo">{demo}</p>}
          </div>
          <div className={styles.run}>
            <SharedColonyPanel scenario={facts.launch} />
            <KeyPeople people={facts.keyPeople} onJson={onJson} />
            <div role="img" aria-label={trackSpoken(facts.turns)} className={styles.track} data-testid="preview-track">
              <RunLine turns={facts.turns} end={TRACK_END} outline={false} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
