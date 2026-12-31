/**
 * Make or choose a scenario before the scenario on screen is known: the
 * section's headings, its four sources, the examples and the brief's own
 * controls, which wait for nothing, and bars in the brief's box and in the
 * line that names the scenario. {@link BriefWaiting} is the whole section,
 * for the Run tab's placeholder; the section itself draws the parts that
 * wait. Pure.
 *
 * @module paracosm/dashboard/quickstart/BriefWaiting
 */
import type { ReactNode } from 'react';
import { WordShape } from '../shared/WordShape';
import { DOMAIN_HELP, DOMAIN_LABEL, DOMAIN_PLACEHOLDER, LOADED_LOADING, LOADING_PREMISE } from './first-screen/words';
import { QUICKSTART_TEMPLATES } from './quickstart-templates';
import styles from './BriefCompiler.module.scss';

/** The section's heading. */
export const BRIEF_HEADING = 'Make or choose a scenario';
/** Where a brief can come from, in the order of the tabs. */
export const BRIEF_SOURCES = ['Ready', 'Write', 'Link', 'PDF'] as const;

/** The line under the heading that names the scenario on screen. */
export function LoadedWaiting() {
  return <p className={styles.loaded} aria-hidden="true"><WordShape words={LOADED_LOADING} /></p>;
}

/** The brief's field, with bars over it while its words are on the way (`waits`). */
export function BriefField({ waits, children }: { waits: boolean; children: ReactNode }) {
  return (
    <div className={styles.fieldBox}>
      {children}
      {waits && <p className={styles.fieldWaiting} aria-hidden="true"><WordShape words={LOADING_PREMISE} /></p>}
    </div>
  );
}

/** How long the brief is, while it is not known. */
export function CountWaiting() {
  return <WordShape words={`${LOADING_PREMISE.length} / 50,000`} />;
}

/** The whole section on its Write tab. Its controls are drawn and take no focus. */
export function BriefWaiting() {
  return (
    <div className={styles.compiler}>
      <h2 className={styles.heading} data-text="heading">{BRIEF_HEADING}</h2>
      <LoadedWaiting />
      <div className={styles.tabs}>
        {BRIEF_SOURCES.map(source => <button key={source} type="button" tabIndex={-1} aria-selected={source === 'Write'}>{source}</button>)}
      </div>
      <div className={styles.panel} data-source="Write">
        <div className={styles.examples}>
          <h3 className={styles.subheading} data-text="heading">Examples</h3>
          <div className={styles.exampleList}>
            {QUICKSTART_TEMPLATES.map(each => <button key={each.id} type="button" tabIndex={-1}>{each.name}</button>)}
          </div>
        </div>
        <div className={styles.write} data-placeholder-box="run-brief">
          <label>Brief</label>
          <BriefField waits><textarea rows={8} readOnly tabIndex={-1} /></BriefField>
          <div className={styles.fieldMeta}><span className={styles.data}><CountWaiting /></span></div>
          <div className={styles.controls}>
            <label>{DOMAIN_LABEL}</label>
            <input readOnly tabIndex={-1} placeholder={DOMAIN_PLACEHOLDER} />
            <p className={styles.help}>{DOMAIN_HELP}</p>
            <div className={styles.actions}>
              <button type="button" tabIndex={-1} aria-disabled="true">Compile</button>
              <button type="button" disabled>Clear the brief</button>
            </div>
          </div>
        </div>
        <div className={styles.feedback} />
      </div>
    </div>
  );
}
