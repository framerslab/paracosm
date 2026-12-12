/**
 * The form of Studio's scenario creator: the scenario's parts in the
 * order a run meets them (Basics, Setting, People, Leaders, Measures,
 * Events and turns), each field tied to its place in the JSON. A change in
 * a field rewrites that value in the file and nothing else; a change in
 * the JSON shows in its field.
 *
 * The form is written by hand in that order, never drawn from the schema:
 * its rules are the schema's own, read from the problems the check lists.
 *
 * @module paracosm/dashboard/studio/creator/ScenarioForm
 */
import * as React from 'react';
import styles from './ScenarioForm.module.scss';
import {
  AddKey,
  ChoiceOfTwo,
  FormContextValue,
  NumberField,
  fieldDomKey,
  RowMenu,
  TextField,
  Tick,
  type FormContext,
} from './formFields.js';
import { removeJsonValue, setJsonValue, valueAt } from './jsonEdit.js';
import { pathKey, type JsonPath } from './jsonLines.js';
import { fieldSentence, problemCount, type ScenarioCheck } from './scenarioCheck.js';
import { SCENARIO_SOURCE_LIMITS } from '../../../../../engine/schema/scenario-source.js';
import { LeadersEditor } from './LeadersEditor.js';
import { referenceAt } from './scenarioReference.js';
import { useOnline } from '../../quickstart/first-screen/useOnline.js';
import { useServerFactsIfProvided } from '../../quickstart/first-screen/useServerFacts.js';
import { payer, readLaunchSettings, safeLocalStorage } from '../../quickstart/first-screen/effectiveLaunch.js';

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function listAt(root: unknown, path: JsonPath): unknown[] {
  const value = valueAt(root, path);
  return Array.isArray(value) ? value : [];
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/** An id made from words: lowercase letters, digits and hyphens, 64 at most. */
export function slugOf(words: string): string {
  // A letter with a mark keeps its letter: "Café" is "cafe". Every run of
  // other characters is one hyphen, so at most one stands at each end.
  const joined = words.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-');
  const trimmed = (text: string) => text.slice(text.startsWith('-') ? 1 : 0, text.endsWith('-') ? text.length - 1 : text.length);
  return trimmed(trimmed(joined).slice(0, 64));
}

/** `base`, or `base-2`, `base-3`, the first no entry of `taken` holds. */
function uniqueId(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** Where the default preset's leaders stand in the file: the preset whose id is `default`, or the first. */
export function leadersPath(root: unknown): JsonPath {
  const presets = listAt(root, ['presets']);
  const named = presets.findIndex(preset => isObject(preset) && preset.id === 'default');
  const index = named >= 0 ? named : 0;
  const preset = presets[index];
  return ['presets', index, isObject(preset) && !Array.isArray(preset.leaders) && Array.isArray(preset.actors) ? 'actors' : 'leaders'];
}

/** The six sections, in a run's order. */
export const FORM_SECTIONS = ['Basics', 'Setting', 'People', 'Leaders', 'Measures', 'Events and turns'] as const;
export type FormSection = typeof FORM_SECTIONS[number];

/** The section of the form that holds the part at `path`, or null for a part the form does not hold. */
export function sectionOf(path: JsonPath): FormSection | null {
  const [head, second] = path;
  if (head === 'id') return 'Basics';
  if (head === 'labels') {
    return second === 'name' || second === 'summary' || second === 'tagline' || second === undefined ? 'Basics' : 'Setting';
  }
  if (head === 'setup') {
    if (second === 'defaultPopulation') return 'People';
    if (second === 'defaultStartTime' || second === 'defaultTimePerTurn') return 'Setting';
    return 'Events and turns';
  }
  if (head === 'departments') return 'People';
  if (head === 'presets') return path[2] === 'personnel' ? null : 'Leaders';
  if (head === 'world') return second === 'metrics' ? 'Measures' : null;
  if (head === 'metrics') return 'Measures';
  if (head === 'ui') return second === 'headerMetrics' ? 'Measures' : null;
  if (head === 'events') return 'Events and turns';
  return null;
}

/** The parts of a file the form does not hold, each named at the form's foot when the file holds it. */
const OTHER_PARTS: ReadonlyArray<{ label: string; path: (root: unknown) => JsonPath | null; count?: (root: unknown) => number }> = [
  {
    label: 'Key people',
    path: (root) => {
      const leaders = leadersPath(root);
      const people: JsonPath = [leaders[0], leaders[1], 'personnel'];
      return Array.isArray(valueAt(root, people)) ? people : null;
    },
    count: root => listAt(root, [...leadersPath(root).slice(0, 2), 'personnel']).length,
  },
  { label: 'Effects', path: root => (valueAt(root, ['effects']) !== undefined ? ['effects'] : null) },
  { label: 'Policies', path: root => (valueAt(root, ['policies']) !== undefined ? ['policies'] : null) },
  { label: 'Knowledge', path: root => (valueAt(root, ['knowledge']) !== undefined ? ['knowledge'] : valueAt(root, ['knowledgeRef']) !== undefined ? ['knowledgeRef'] : null) },
  { label: 'Names', path: root => (valueAt(root, ['names']) !== undefined ? ['names'] : null) },
  { label: 'Theme', path: root => (valueAt(root, ['theme']) !== undefined ? ['theme'] : null) },
  { label: 'Run-time rules', path: root => (valueAt(root, ['dataDrivenHooks']) !== undefined ? ['dataDrivenHooks'] : null) },
];

export interface ScenarioFormProps {
  /** The file's text now. */
  text: string;
  /** The scenario as the file's last version that parsed holds it. */
  root: unknown;
  /** The last check of the text. */
  check: ScenarioCheck;
  /** The line of the syntax problem while the text does not parse. */
  syntaxLine: number | null;
  /** Takes the file's new text after a change in a field. */
  onEdit: (text: string) => void;
  /** Says which field is in hand, so the JSON can band its lines. */
  onTie: (path: JsonPath | null) => void;
  /** The {@link pathKey} of the part the JSON's caret stands in, and its line, while the JSON holds the focus. */
  caret: { key: string; path: JsonPath; line: number } | null;
  /** Puts the JSON's caret on a part's first line, or on a line. */
  onGoTo: (target: { path: JsonPath } | { line: number }) => void;
  /** Below 600 px the first section is open and the rest are shut. */
  phone: boolean;
  /** A part to put the form on, from a press in the preview: its section opens and its field takes the focus. `n` tells one press from the next. */
  reach?: { path: JsonPath; n: number } | null;
}

/** One section: a heading that opens and shuts it, with its count and its problems. */
function Section({ name, count, problems, open, onToggle, children }: {
  name: FormSection;
  count?: number;
  problems: number;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}): JSX.Element {
  const id = React.useId();
  const online = useOnline();
  return (
    <section className={styles.section} role="group" aria-labelledby={`${id}-name`} data-section={name}>
      <div className={styles.sectionRow}>
        <h3 className={styles.sectionHead}>
          <button type="button" className={styles.sectionKey} aria-expanded={open} aria-controls={`${id}-body`} onClick={onToggle}>
            <span id={`${id}-name`} className={styles.sectionName}>
              {name}{count !== undefined && ` · ${count}`}
            </span>
            {problems > 0 && (
              <span className={styles.sectionProblems}>
                <span aria-hidden="true" className={styles.glyph}>⚠ </span>{problemCount(problems).toLowerCase()}
              </span>
            )}
            <span aria-hidden="true" className={styles.chevron}>{open ? '−' : '+'}</span>
          </button>
        </h3>
        {/* The section in the scenario file reference, in a new tab. */}
        {online ? (
          <a
            className={styles.help}
            href={referenceAt(name)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`About ${name} in the reference, opens in a new tab`}
          >
            <span aria-hidden="true">?</span>
          </a>
        ) : (
          <span className={styles.help} role="img" aria-label={`About ${name} in the reference. Opens when you are back online.`}>
            <span aria-hidden="true">?</span>
          </span>
        )}
      </div>
      <div id={`${id}-body`} className={styles.sectionBody} hidden={!open}>{open && children}</div>
    </section>
  );
}

/** The scenario's form. */
export function ScenarioForm({ text, root, check, syntaxLine, onEdit, onTie, caret, onGoTo, phone, reach = null }: ScenarioFormProps): JSX.Element {
  const readOnly = syntaxLine !== null;
  // The id follows the title as it is typed until the id is changed by hand.
  const idFollowsTitle = React.useRef<boolean | null>(null);
  const [open, setOpen] = React.useState<Record<string, boolean>>(() => Object.fromEntries(FORM_SECTIONS.map((name, index) => [name, !phone || index === 0])));

  const problems = React.useMemo(() => {
    const byPath = new Map<string, string>();
    for (const problem of check.problems) {
      if (problem.kind !== 'field') continue;
      const key = pathKey(problem.segments);
      if (!byPath.has(key)) byPath.set(key, fieldSentence(problem.rule));
    }
    return byPath;
  }, [check.problems]);
  const problemsIn = (section: FormSection) => check.problems.filter(problem => problem.kind === 'field' && sectionOf(problem.segments) === section).length;

  // Several changes made in one turn each start from the text the one before left.
  const latest = React.useRef(text);
  latest.current = text;
  const apply = React.useCallback((change: (text: string) => string | null) => {
    const next = change(latest.current);
    if (next === null || next === latest.current) return;
    latest.current = next;
    onEdit(next);
  }, [onEdit]);
  const set = React.useCallback((path: JsonPath, value: unknown) => apply(current => setJsonValue(current, path, value)), [apply]);
  const remove = React.useCallback((path: JsonPath) => apply(current => removeJsonValue(current, path)), [apply]);

  const form: FormContext = { root, problems, readOnly, set, remove, tie: onTie, marked: caret?.key ?? null };
  /** The last link to a field (a press in the preview, the caret line's link), for the Leaders section to bring its leader into view. */
  const [linked, setLinked] = React.useState<{ path: JsonPath; n: number } | null>(null);
  const link = (path: JsonPath) => setLinked(prev => ({ path, n: (prev?.n ?? 0) + 1 }));

  // --- Basics ---
  const id = textOf(valueAt(root, ['id']));
  const title = textOf(valueAt(root, ['labels', 'name']));
  if (idFollowsTitle.current === null) idFollowsTitle.current = id === '' || id === slugOf(title) || id === 'my-scenario';

  // --- People: the departments ---
  const departments = listAt(root, ['departments']);
  const moveIn = (path: JsonPath, from: number, to: number) => {
    const list = [...listAt(root, path)];
    if (to < 0 || to >= list.length) return;
    list.splice(to, 0, ...list.splice(from, 1));
    set(path, list);
  };
  const addDepartment = () => {
    const taken = new Set(departments.map(entry => (isObject(entry) ? textOf(entry.id) : '')));
    set(['departments', departments.length], { id: uniqueId('department', taken), label: '', role: '', instructions: '' });
  };

  // --- Leaders ---
  const leadersAt = leadersPath(root);
  const leaders = listAt(root, leadersAt);
  // On the host's key, how many leaders the free demo plays: the server's own figure.
  const facts = useServerFactsIfProvided();
  const demoLeaders = facts && payer(facts, readLaunchSettings(safeLocalStorage()).overrides) === 'host' ? facts.adminConfig.demoCaps?.maxActors ?? null : null;
  const addLeader = () => {
    const leader = { name: '', archetype: '', hexaco: { openness: 0.5, conscientiousness: 0.5, extraversion: 0.5, agreeableness: 0.5, emotionality: 0.5, honestyHumility: 0.5 }, instructions: '' };
    if (!Array.isArray(valueAt(root, ['presets'])) || listAt(root, ['presets']).length === 0) {
      set(['presets'], [{ id: 'default', label: 'Default', leaders: [leader] }]);
    } else {
      set([...leadersAt, leaders.length], leader);
    }
  };

  // --- Measures: a row joins its world entry, its score entry and its place in the header ---
  const measures = isObject(valueAt(root, ['world', 'metrics'])) ? Object.entries(valueAt(root, ['world', 'metrics']) as Json) : [];
  const scores = listAt(root, ['metrics']);
  const header = listAt(root, ['ui', 'headerMetrics']);
  const scoreIndexOf = (measure: string) => scores.findIndex(entry => isObject(entry) && (entry.source === `metrics.${measure}` || (entry.source === undefined && entry.id === measure)));
  const headerIndexOf = (measure: string) => header.findIndex(entry => isObject(entry) && entry.id === measure);
  const chooseBetter = (measure: string, label: string, better: string) => {
    const index = scoreIndexOf(measure);
    if (index >= 0) {
      const held = (scores[index] as Json).better;
      // Higher is the engine's own default: it is written only over a "lower".
      if (better === 'lower' || held === 'lower') set(['metrics', index, 'better'], better);
      return;
    }
    if (better !== 'lower') return;
    const entry = { id: measure, label, source: `metrics.${measure}`, format: 'number', better: 'lower' };
    if (Array.isArray(valueAt(root, ['metrics']))) set(['metrics', scores.length], entry);
    else set(['metrics'], [entry]);
  };
  const showAtTop = (measure: string, shown: boolean) => {
    const index = headerIndexOf(measure);
    if (shown && index < 0) {
      const score = scores[scoreIndexOf(measure)];
      const entry = { id: measure, format: isObject(score) && typeof score.format === 'string' ? score.format : 'number' };
      if (Array.isArray(valueAt(root, ['ui', 'headerMetrics']))) set(['ui', 'headerMetrics', header.length], entry);
      else set(['ui', 'headerMetrics'], [entry]);
    } else if (!shown && index >= 0) {
      set(['ui', 'headerMetrics'], header.filter((_, at) => at !== index));
    }
  };
  const addMeasure = () => {
    const taken = new Set(measures.map(([key]) => key));
    set(['world', 'metrics', uniqueId('measure', taken)], { label: '', unit: '', type: 'number', initial: 0, category: 'metric' });
  };
  const removeMeasure = (measure: string) => {
    const score = scoreIndexOf(measure);
    if (score >= 0) set(['metrics'], scores.filter((_, at) => at !== score));
    const top = headerIndexOf(measure);
    if (top >= 0) set(['ui', 'headerMetrics'], header.filter((_, at) => at !== top));
    remove(['world', 'metrics', measure]);
  };
  const moveMeasure = (from: number, to: number) => {
    if (to < 0 || to >= measures.length) return;
    const order = [...measures];
    order.splice(to, 0, ...order.splice(from, 1));
    set(['world', 'metrics'], Object.fromEntries(order));
  };

  // --- Events and turns ---
  const kinds = listAt(root, ['events']);
  const addKind = () => {
    const taken = new Set(kinds.map(entry => (isObject(entry) ? textOf(entry.id) : '')));
    const kind = { id: uniqueId('event', taken), label: '' };
    if (Array.isArray(valueAt(root, ['events']))) set(['events', kinds.length], kind);
    else set(['events'], [kind]);
  };

  const others = OTHER_PARTS.map(part => ({ part, path: part.path(root) })).filter((entry): entry is { part: typeof OTHER_PARTS[number]; path: JsonPath } => entry.path !== null);
  const toggle = (name: FormSection) => setOpen(prev => ({ ...prev, [name]: !prev[name] }));

  // A press in the preview: the part's section opens, then its field takes the focus with the rule beside it.
  React.useEffect(() => {
    if (!reach) return undefined;
    const section = sectionOf(reach.path);
    if (section) setOpen(prev => (prev[section] ? prev : { ...prev, [section]: true }));
    link(reach.path);
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      second = window.requestAnimationFrame(() => {
        const field = nearestField(reach.path);
        if (!field) {
          // A part no one field holds: its section comes into view.
          if (section) document.querySelector<HTMLElement>(`[data-section="${CSS.escape(section)}"]`)?.scrollIntoView({ block: 'start' });
          return;
        }
        field.scrollIntoView({ block: 'center' });
        field.querySelector<HTMLElement>('input, textarea, select, button')?.focus({ preventScroll: true });
      });
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [reach]);
  const timeUnit = textOf(valueAt(root, ['labels', 'timeUnitNounPlural'])) || (textOf(valueAt(root, ['labels', 'timeUnitNoun'])) ? `${textOf(valueAt(root, ['labels', 'timeUnitNoun']))}s` : '');

  // The caret's line, said at the form's head while the JSON holds the focus.
  const caretSection = caret ? sectionOf(caret.path) : null;
  const caretField = caret ? fieldLabelOf(caret.path) : null;

  return (
    <FormContextValue.Provider value={form}>
      <div
        className={styles.form}
        data-read-only={readOnly || undefined}
        onBlur={(event) => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) onTie(null);
        }}
      >
        <div className={styles.formHead} role="status" aria-live="polite">
          {readOnly && (
            <p className={styles.headLine}>
              <span aria-hidden="true" className={styles.glyph}>⚠ </span>
              The JSON has a syntax problem at{' '}
              <button type="button" className={styles.inlineLink} onClick={() => onGoTo({ line: syntaxLine! })}>line {syntaxLine}</button>
              . The form shows the last version that parsed.
            </p>
          )}
          {!readOnly && caret && caret.path.length > 0 && (
            <p className={styles.headLine}>
              {caretSection && caretField ? (
                <>
                  Line {caret.line} is{' '}
                  <button
                    type="button"
                    className={styles.inlineLink}
                    // The press keeps the JSON's focus, so this line (the caret's) stays until the click lands.
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setOpen(prev => ({ ...prev, [caretSection]: true }));
                      link(caret.path);
                      window.requestAnimationFrame(() => {
                        const field = nearestField(caret.path);
                        field?.scrollIntoView({ block: 'center' });
                        field?.querySelector<HTMLElement>('input, textarea')?.focus({ preventScroll: true });
                      });
                    }}
                  >
                    {caretField}
                  </button>
                  , under {caretSection}.
                </>
              ) : (
                <>Line {caret.line} is under {partNameOf(caret.path)}, which the form does not hold.</>
              )}
            </p>
          )}
        </div>

        <Section name="Basics" problems={problemsIn('Basics')} open={open.Basics} onToggle={() => toggle('Basics')}>
          <TextField
            path={['labels', 'name']}
            label="Title"
            maxLength={80}
            onChanged={(next) => {
              if (idFollowsTitle.current && slugOf(next)) set(['id'], slugOf(next));
            }}
          />
          <TextField
            path={['id']}
            label="Id"
            hint="Lowercase letters, digits and hyphens. It names the file and the link."
            onChanged={() => {
              idFollowsTitle.current = false;
            }}
          />
          <TextField path={['labels', 'summary']} label="One-line summary" hint="The scenario list shows this." />
          <TextField path={['labels', 'tagline']} label="Brief" rows={4} hint="Run shows this as the scenario's brief." />
        </Section>

        <Section name="Setting" problems={problemsIn('Setting')} open={open.Setting} onToggle={() => toggle('Setting')}>
          <div className={styles.pairs}>
            <TextField path={['labels', 'populationNoun']} label="People are called" placeholder="colonists…" />
            <TextField path={['labels', 'settlementNoun']} label="The place is called" placeholder="colony…" />
            <TextField path={['labels', 'actorNoun']} label="A leader is called" placeholder="commander…" />
            <TextField path={['labels', 'timeUnitNoun']} label="Time is counted in" placeholder="year…" />
            <NumberField path={['setup', 'defaultStartTime']} label="Starts at" />
            <NumberField path={['setup', 'defaultTimePerTurn']} label="Each turn covers" unit={timeUnit || undefined} optional />
          </div>
        </Section>

        <Section name="People" problems={problemsIn('People')} open={open.People} onToggle={() => toggle('People')}>
          <NumberField path={['setup', 'defaultPopulation']} label="People at the start" hint="1 to 2,000." />
          {/* The list's head is where the preview's departments figure goes: it takes the scroll, and Add a department the focus. */}
          <div className={styles.listHead} data-field-path={fieldDomKey(['departments'])}>
            <h4 className={styles.listName}>Departments · {departments.length}</h4>
            <AddKey
              label="Add a department"
              inactive={departments.length >= SCENARIO_SOURCE_LIMITS.maxDepartments ? `${SCENARIO_SOURCE_LIMITS.maxDepartments} departments at most` : undefined}
              onAdd={addDepartment}
            />
          </div>
          {problems.get(pathKey(['departments'])) && <ListProblem sentence={problems.get(pathKey(['departments']))!} />}
          <ol className={styles.rows} aria-label="Departments">
            {departments.map((entry, index) => {
              const name = isObject(entry) ? textOf(entry.label) : '';
              return (
                <li key={index} className={styles.row} aria-label={`${name || 'Department'}, department ${index + 1} of ${departments.length}`}>
                  <div className={styles.rowFields} data-kind="department">
                    <TextField path={['departments', index, 'label']} label="Name" />
                    <TextField path={['departments', index, 'role']} label="Led by" />
                    <TextField path={['departments', index, 'instructions']} label="Advises on" rows={3} />
                  </div>
                  <RowMenu
                    of={name || `department ${index + 1}`}
                    items={[
                      { label: 'Move up', inactive: index === 0 ? 'It is the first.' : undefined, onChoose: () => moveIn(['departments'], index, index - 1) },
                      { label: 'Move down', inactive: index === departments.length - 1 ? 'It is the last.' : undefined, onChoose: () => moveIn(['departments'], index, index + 1) },
                      {
                        label: 'Remove',
                        inactive: departments.length <= SCENARIO_SOURCE_LIMITS.minDepartments ? `${SCENARIO_SOURCE_LIMITS.minDepartments} departments at least` : undefined,
                        onChoose: () => set(['departments'], departments.filter((_, at) => at !== index)),
                      },
                    ]}
                  />
                </li>
              );
            })}
          </ol>
        </Section>

        <Section name="Leaders" count={leaders.length} problems={problemsIn('Leaders')} open={open.Leaders} onToggle={() => toggle('Leaders')}>
          <LeadersEditor
            leadersAt={leadersAt}
            leaders={leaders}
            onAdd={addLeader}
            onMove={(from, to) => moveIn(leadersAt, from, to)}
            onRemove={index => set(leadersAt, leaders.filter((_, at) => at !== index))}
            phone={phone}
            demoLeaders={demoLeaders}
            reveal={linked}
          />
        </Section>

        <Section name="Measures" count={measures.length} problems={problemsIn('Measures')} open={open.Measures} onToggle={() => toggle('Measures')}>
          <div className={styles.listHead}>
            <p className={styles.listNote}>A run shows them in this order.</p>
            <AddKey
              label="Add a measure"
              inactive={measures.length >= SCENARIO_SOURCE_LIMITS.maxMeasures ? `${SCENARIO_SOURCE_LIMITS.maxMeasures} measures at most` : undefined}
              onAdd={addMeasure}
            />
          </div>
          {problems.get(pathKey(['world', 'metrics'])) && <ListProblem sentence={problems.get(pathKey(['world', 'metrics']))!} />}
          <ol className={styles.rows} aria-label="Measures">
            {measures.map(([measure, entry], index) => {
              const label = isObject(entry) ? textOf(entry.label) : '';
              const score = scores[scoreIndexOf(measure)];
              const better = isObject(score) && score.better === 'lower' ? 'lower' : 'higher';
              const at: JsonPath = ['world', 'metrics', measure];
              return (
                <li key={measure} className={styles.row} aria-label={`${label || measure}, measure ${index + 1} of ${measures.length}`}>
                  <div className={styles.rowFields} data-kind="measure">
                    <TextField path={[...at, 'label']} label="Name" />
                    <TextField path={[...at, 'unit']} label="Unit" />
                    <NumberField path={[...at, 'initial']} label="Starts at" />
                    <div className={styles.field}>
                      <span className={styles.label}>Better when</span>
                      <ChoiceOfTwo
                        label="Better when"
                        of={label || measure}
                        options={[{ value: 'higher', label: 'Higher' }, { value: 'lower', label: 'Lower' }]}
                        value={better}
                        onChoose={value => chooseBetter(measure, label || measure, value)}
                        onFocus={() => onTie(scoreIndexOf(measure) >= 0 ? ['metrics', scoreIndexOf(measure)] : at)}
                      />
                    </div>
                  </div>
                  <RowMenu
                    of={label || measure}
                    items={[
                      { label: 'Move up', inactive: index === 0 ? 'It is the first.' : undefined, onChoose: () => moveMeasure(index, index - 1) },
                      { label: 'Move down', inactive: index === measures.length - 1 ? 'It is the last.' : undefined, onChoose: () => moveMeasure(index, index + 1) },
                      {
                        label: 'Remove',
                        inactive: measures.length <= SCENARIO_SOURCE_LIMITS.minMeasures ? `${SCENARIO_SOURCE_LIMITS.minMeasures} measures at least` : undefined,
                        onChoose: () => removeMeasure(measure),
                      },
                    ]}
                  >
                    <div className={styles.menuFields}>
                      <NumberField path={[...at, 'min']} label="Lowest" optional />
                      <NumberField path={[...at, 'max']} label="Highest" optional />
                      <Tick
                        label="People need it to live"
                        checked={isObject(entry) && entry.sustains === true}
                        onChange={checked => (checked ? set([...at, 'sustains'], true) : remove([...at, 'sustains']))}
                      />
                      <Tick label="Shown at the top of a run" checked={headerIndexOf(measure) >= 0} onChange={checked => showAtTop(measure, checked)} />
                    </div>
                  </RowMenu>
                </li>
              );
            })}
          </ol>
        </Section>

        <Section name="Events and turns" problems={problemsIn('Events and turns')} open={open['Events and turns']} onToggle={() => toggle('Events and turns')}>
          <div className={styles.pairs}>
            <NumberField path={['setup', 'defaultTurns']} label="Turns" hint="1 to 100." />
            <NumberField path={['setup', 'maxEventsPerTurn']} label="Events a turn, at most" optional />
            <NumberField path={['setup', 'defaultSeed']} label="Seed" hint="The number the run's random draws start from." optional />
          </div>
          <div className={styles.listHead}>
            <h4 className={styles.listName}>Kinds of event · {kinds.length}</h4>
            <AddKey label="Add a kind" onAdd={addKind} />
          </div>
          <ol className={styles.rows} aria-label="Kinds of event">
            {kinds.map((entry, index) => {
              const name = isObject(entry) ? textOf(entry.label) : '';
              return (
                <li key={index} className={styles.row} aria-label={`${name || 'Kind of event'}, kind ${index + 1} of ${kinds.length}`}>
                  <div className={styles.rowFields} data-kind="event">
                    <TextField path={['events', index, 'label']} label="Name" />
                  </div>
                  <RowMenu of={name || `kind ${index + 1}`} items={[{ label: 'Remove', onChoose: () => set(['events'], kinds.filter((_, at) => at !== index)) }]} />
                </li>
              );
            })}
          </ol>
        </Section>

        {others.length > 0 && (
          <p className={styles.foot}>
            Also in this file, edited as JSON:{' '}
            {others.map(({ part, path }, index) => (
              <React.Fragment key={part.label}>
                {index > 0 && ', '}
                <button type="button" className={styles.inlineLink} onClick={() => onGoTo({ path })}>
                  {part.label}{part.count ? ` (${part.count(root)})` : ''}
                </button>
              </React.Fragment>
            ))}
          </p>
        )}
      </div>
    </FormContextValue.Provider>
  );
}

/** A list's own problem (its count), under the list's heading row. */
function ListProblem({ sentence }: { sentence: string }): JSX.Element {
  return (
    <p className={styles.problem}>
      <span aria-hidden="true" className={styles.glyph}>⚠ </span>{sentence}
    </p>
  );
}

/** The form's words for the field at `path`, or null when the form holds no field for it. */
export function fieldLabelOf(path: JsonPath): string | null {
  const [head, second] = path;
  const last = path[path.length - 1];
  if (head === 'id') return 'Id';
  if (head === 'labels') {
    const words: Record<string, string> = {
      name: 'Title', summary: 'One-line summary', tagline: 'Brief', populationNoun: 'People are called',
      settlementNoun: 'The place is called', actorNoun: 'A leader is called', timeUnitNoun: 'Time is counted in',
    };
    return typeof second === 'string' ? words[second] ?? null : null;
  }
  if (head === 'setup') {
    const words: Record<string, string> = {
      defaultTurns: 'Turns', defaultPopulation: 'People at the start', defaultStartTime: 'Starts at',
      defaultTimePerTurn: 'Each turn covers', defaultSeed: 'Seed', maxEventsPerTurn: 'Events a turn, at most',
    };
    return typeof second === 'string' ? words[second] ?? null : null;
  }
  if (head === 'departments') return last === 'role' ? 'Led by' : last === 'instructions' ? 'Advises on' : last === 'label' ? 'Name' : 'Departments';
  if (head === 'presets') return path[2] === 'personnel' ? null : last === 'archetype' ? 'Archetype' : last === 'instructions' ? 'Orders' : last === 'name' ? 'Name' : 'Leaders';
  if (head === 'world' && second === 'metrics') return last === 'unit' ? 'Unit' : last === 'initial' ? 'Starts at' : last === 'label' ? 'Name' : 'Measures';
  if (head === 'metrics') return 'Better when';
  if (head === 'ui' && second === 'headerMetrics') return 'Shown at the top of a run';
  if (head === 'events') return last === 'label' ? 'Name' : 'Kinds of event';
  return null;
}

/** The field nearest the part at `path`: the part's own, or the first part above it that a field holds. */
function nearestField(path: JsonPath): HTMLElement | null {
  if (typeof document === 'undefined') return null;
  for (let n = path.length; n > 0; n -= 1) {
    const field = document.querySelector<HTMLElement>(`[data-field-path="${CSS.escape(fieldDomKey(path.slice(0, n)))}"]`);
    if (field) return field;
  }
  return null;
}

/** A part of the file the form does not hold, by its first key: "Effects". */
function partNameOf(path: JsonPath): string {
  const words: Record<string, string> = {
    effects: 'Effects', policies: 'Policies', knowledge: 'Knowledge', knowledgeRef: 'Knowledge', names: 'Names', theme: 'Theme',
    dataDrivenHooks: 'Run-time rules', presets: 'Key people', world: 'World', ui: 'Display', version: 'Version',
    engineArchetype: 'Engine', sourceUrl: 'Source',
  };
  const head = String(path[0] ?? '');
  return words[head] ?? head;
}
