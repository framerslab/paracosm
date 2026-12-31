import { StartWaiting } from '../quickstart/first-screen/StartWaiting';
import { NAME_THE_TWIN, SET_TURNS } from '../quickstart/first-screen/words';
import { Placeholder } from '../shared/Loading';
import { WordShape } from '../shared/WordShape';
import styles from './InterventionDemoCard.module.scss';
import own from './TwinCardPlaceholder.module.scss';
import { TWIN_CARD_ASIDE, TWIN_CARD_COPY, TWIN_CARD_TITLE, TWIN_EXAMPLES } from './twinCardWords';

/** A field of the form by its label, with the lines of one that takes more than a line. */
interface FieldShape { label: string; rows?: number }
const SUBJECT: readonly FieldShape[] = [
  { label: 'ID' }, { label: 'Name' }, { label: 'Description', rows: 3 }, { label: 'Profile (JSON)', rows: 5 }, { label: 'Signals (JSON)', rows: 4 },
];
const INTERVENTION: readonly FieldShape[] = [{ label: 'ID' }, { label: 'Name' }, { label: 'Description', rows: 5 }];
/** The lines of an empty form on the hosted demo, in the world a first visit opens on, for the room of the ones that come. */
const LINES = {
  cap: 'The demo runs 30 of 100 colonists for 2 of 6 turns.',
  lasts: '2 turns cover 8 years, Year 2035 to Year 2043. The change lasts 12 weeks (about 0.2 years) and ends between turns 1 and 2.',
  run: 'This twin runs in Mars Genesis, decided by Cautious Methodical Evaluator, for 2 turns.',
  settings: '2 turns · seed 11 · economy preset',
} as const;
/** Those that differ on a card opened on an example, and the example's own line over them. */
const EXAMPLE_LINES = {
  blurb: 'First Week With a Tool: a shift nurse new to the tool meets a three-step setup in short breaks on a phone.',
  cap: 'The demo runs 1 patient for 2 of 6 turns.',
  lasts: '2 turns cover 2 weeks, Week 1 to Week 3. The change lasts 84 days (12 weeks), past the last turn.',
  run: 'This twin runs in First Week With a Tool, decided by Cautious Methodical Evaluator, for 2 turns.',
} as const;

/** A field's label over its box. The box is drawn empty and takes no focus: what the visitor kept in it comes with the card. */
function Field({ label, rows, third = false }: FieldShape & { third?: boolean }) {
  return (
    <div className={third ? `${styles.field} ${styles.fieldThird}` : styles.field}>
      <span className={styles.fieldLabel}>{label}</span>
      {rows ? <textarea className={styles.textarea} rows={rows} readOnly tabIndex={-1} /> : <input className={styles.input} readOnly tabIndex={-1} />}
    </div>
  );
}

/** Three fields on one row. */
const Row = ({ labels }: { labels: readonly string[] }) => (
  <div className={styles.fieldRow}>{labels.map(label => <Field key={label} label={label} third />)}</div>
);

/**
 * The digital twin card while its code loads: its heading, what it does and
 * the form with its groups and labels, in the card's own classes, with a block
 * for the row of examples, bars for the lines that say what the form comes to,
 * and Start's bar under it. `example` says the address names an example the
 * card opens on. It reads nothing of the browser, so the build can write it
 * into the page the server sends (src/shell/frames.tsx).
 */
export function TwinCardPlaceholder({ example = false }: { example?: boolean }) {
  const lines = example ? EXAMPLE_LINES : LINES;
  return (
    <div className={styles.screen}>
      <div className={styles.card}>
        <div className={styles.heading}>
          <h2 className={styles.title}>{TWIN_CARD_TITLE}</h2>
          <span className={styles.eyebrow}>{TWIN_CARD_ASIDE}</span>
        </div>
        <p className={styles.copy}>{TWIN_CARD_COPY}</p>
        <div className={styles.presetRow}>
          <span className={styles.presetLabel}>{TWIN_EXAMPLES}</span>
          <Placeholder className={own.examples} />
        </div>
        {example && <p className={styles.presetBlurb}><WordShape words={EXAMPLE_LINES.blurb} /></p>}
        <p className={styles.presetCap}><WordShape words={lines.cap} /></p>
        <div className={styles.formGrid}>
          <fieldset className={styles.formCell}>
            <legend className={styles.formLegend}>Subject</legend>
            {SUBJECT.map(field => <Field key={field.label} {...field} />)}
          </fieldset>
          <fieldset className={styles.formCell}>
            <legend className={styles.formLegend}>Intervention</legend>
            {INTERVENTION.map(field => <Field key={field.label} {...field} />)}
            <Row labels={['Duration', 'Unit', 'Adherence']} />
            <p className={styles.note}><WordShape words={lines.lasts} /></p>
          </fieldset>
          <fieldset className={`${styles.formCell} ${styles.formCellWide}`}>
            <legend className={styles.formLegend}>Run</legend>
            <Row labels={['World', 'Decider', 'Turns']} />
            <p className={styles.note}><WordShape words={lines.run} /></p>
          </fieldset>
        </div>
        <p className={styles.note}><WordShape words={LINES.settings} /></p>
      </div>
      {/* An empty form has Start ask for the two names; an example has them. */}
      <StartWaiting beside={SET_TURNS} waitsFor={example ? undefined : NAME_THE_TWIN} />
    </div>
  );
}
