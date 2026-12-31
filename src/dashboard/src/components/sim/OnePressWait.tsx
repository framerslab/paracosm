/**
 * Watch from a run key's press until the run's first turn, while nothing is
 * asked of the visitor (OnePressStatus.tsx): what is happening, the time it
 * has taken, and the visitor's own what-if while its scenario is built.
 *
 * It asks nothing of the page it is drawn on, so the build can write it into
 * the page the server sends for a run key's address (src/shell/frames.tsx):
 * without a `clock` a bar stands for the time, and without the what-if's
 * words a bar stands for those.
 *
 * @module paracosm/dashboard/sim/OnePressWait
 */
import type { ReactNode } from 'react';
import { WordShape } from '../shared/WordShape';
import styles from '../layout/EmptyTab.module.scss';
import own from './OnePressStatus.module.scss';

/** The heading while a typed what-if is compiled, as the run's first stage. */
export const BUILDING_FROM_WHAT_IF = 'Building the scenario from your what-if';
/** The heading over the visitor's own words while their scenario is built. */
export const YOUR_WHAT_IF = 'Your what-if';
/** A what-if about as long as people write them, for the room its words will take. */
const WHAT_IF_LIKE = 'What if a city of 400,000 people lost its only bridge for a year, and the ferry company, the council and the hospital each had to decide who crosses first?';

/** How long a wait has taken, in words: "8 s so far.", "1 min 12 s so far." */
export function waitWords(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes > 0 ? `${minutes} min ` : ''}${seconds % 60} s so far.`;
}

export function OnePressWait({ stage, scenario, whatIf, clock }: {
  stage: 'starting' | 'compiling';
  /** The scenario's name, once it has loaded: the page never names the fallback scenario first. A bar in the page the server sends. */
  scenario?: ReactNode;
  /** The visitor's what-if: null for a press without one, and left out where the words are not known yet. */
  whatIf?: string | null;
  /** The time since the press, counted. */
  clock?: ReactNode;
}) {
  const building = stage === 'compiling';
  return (
    <div className={styles.empty} data-testid="one-press-status" data-stage={stage}>
      <div className={styles.copy}>
        <div role="status" aria-live="polite">
          <h2 data-text="heading">{building ? BUILDING_FROM_WHAT_IF : scenario ? <>Starting {scenario}</> : 'Starting the run'}</h2>
          <p data-text="body">
            {building ? 'Paracosm writes a scenario from your what-if, then starts its run here.' : 'Turn 1 shows here as soon as it arrives.'}
          </p>
        </div>
        {clock ?? <p className={own.clock} data-text="body"><WordShape words={waitWords(0)} /></p>}
      </div>
      {building && whatIf !== null && (
        <section className={own.whatIf} aria-labelledby={whatIf === undefined ? undefined : 'one-press-what-if'}>
          <h3 id={whatIf === undefined ? undefined : 'one-press-what-if'} data-text="other">{YOUR_WHAT_IF}</h3>
          <p className="ph-mask" data-text="body">{whatIf ?? <WordShape words={WHAT_IF_LIKE} />}</p>
        </section>
      )}
    </div>
  );
}
