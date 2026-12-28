/**
 * What a digital twin's run was given: the subject with its facts and its
 * readings, the change with how long it lasts against the run's turns, or
 * that it had none, and the run's own settings. The view keeps it in a fold,
 * open while no turn has arrived.
 *
 * @module paracosm/dashboard/digital-twin/TwinGiven
 */
import type { ReactNode } from 'react';
import type { RunArtifact } from '../../../../engine/schema/index.js';
import styles from './TwinRunView.module.scss';
import { NO_CHANGE, NO_CHANGE_TEXT, isNoChange } from './keptTwin';
import { changeSpanLine, turnTimes, worldClock } from './twin-run';
import { numberText } from './twinFigures';
import { lastsLine, twinAbout, type TwinInputs } from './twinTurns';
import { formatProfileValue, keyWords } from './twinWords';
import { askWorld, useAnswer } from './useAnswer';

/** One fact: its name, then its value at the row's end. */
function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className={styles.fact}>
      <dt data-type-role="quiet">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '');

/** How long the change lasts against the run's turns: the record's own line, else the card's, else made here from the world's clock. */
function useLasts(inputs: TwinInputs | null, artifact: RunArtifact | null): string {
  const run = inputs?.intervention.run;
  // A press before the world's clock was in hand leaves it to be read here, and so does a page loaded again since.
  const unread = artifact !== null || run === undefined || run.lasts || inputs !== null && isNoChange(inputs.intervention) ? undefined
    : run.unread ?? (run.worldId && run.turns ? { worldId: run.worldId, turns: run.turns, duration: inputs?.intervention.duration } : undefined);
  const { answer } = useAnswer(unread?.worldId ?? null, askWorld);
  if (artifact) return lastsLine(artifact);
  if (run?.lasts) return run.lasts;
  const clock = unread && answer.status === 'ready' ? worldClock(answer.value) : null;
  return unread && clock ? changeSpanLine({ times: turnTimes(clock, unread.turns), unit: clock.unit, duration: unread.duration }) : '';
}

/** The subject, the change and the run's settings, side by side where there is room. */
export function TwinGiven({ inputs, artifact, turns }: { inputs: TwinInputs | null; artifact: RunArtifact | null; turns: number }) {
  const lasts = useLasts(inputs, artifact);
  const about = twinAbout(inputs, artifact);
  // The record of a file made elsewhere can hold anything where it names these.
  const subject = (artifact?.subject ?? inputs?.subject ?? {}) as { name?: unknown; profile?: unknown; signals?: unknown };
  const change = (artifact?.intervention ?? (artifact ? { name: NO_CHANGE, description: NO_CHANGE_TEXT } : inputs?.intervention) ?? {}) as {
    name?: unknown; description?: unknown; duration?: unknown; adherenceProfile?: unknown; category?: unknown; mechanism?: unknown;
  };
  const profile = isRecord(subject.profile) ? Object.entries(subject.profile) : [];
  const signals = Array.isArray(subject.signals) ? subject.signals.filter(isRecord) : [];
  const duration = isRecord(change.duration) ? [text(change.duration.value), text(change.duration.unit)].filter(Boolean).join(' ') : '';
  const expected = isRecord(change.adherenceProfile) ? change.adherenceProfile.expected : undefined;
  const { seed, runId } = (artifact?.metadata ?? {}) as { seed?: unknown; runId?: unknown };
  return (
    <div className={styles.given}>
      <section aria-labelledby="twin-given-subject">
        <h3 id="twin-given-subject" data-type-role="section-heading">Subject</h3>
        <p data-type-role="body">{text(subject.name)}</p>
        <dl className={styles.facts}>
          {profile.map(([key, value]) => <Fact key={key} name={keyWords(key)}>{formatProfileValue(value, key)}</Fact>)}
          {signals.map((signal, index) => (
            <Fact key={`signal-${index}`} name={text(signal.label)}>
              {typeof signal.value === 'number' ? numberText(signal.value) : text(signal.value)}{text(signal.unit) ? ` ${text(signal.unit)}` : ''}
            </Fact>
          ))}
        </dl>
      </section>
      <section aria-labelledby="twin-given-change">
        <h3 id="twin-given-change" data-type-role="section-heading">Change</h3>
        <p data-type-role="body">{text(change.name)}</p>
        {text(change.description) && <p data-type-role="body">{text(change.description)}</p>}
        {lasts && <p data-type-role="body" data-testid="twin-lasts-line">{lasts}</p>}
        <dl className={styles.facts}>
          {duration && <Fact name="Duration">{duration}</Fact>}
          {typeof expected === 'number' && <Fact name="Follow-through">{`${Math.round(expected * 100)}%`}</Fact>}
          {text(change.category) && <Fact name="Kind">{text(change.category)}</Fact>}
          {text(change.mechanism) && <Fact name="How it works">{text(change.mechanism)}</Fact>}
        </dl>
      </section>
      <section aria-labelledby="twin-given-run">
        <h3 id="twin-given-run" data-type-role="section-heading">This run</h3>
        <dl className={styles.facts}>
          {about.world && <Fact name="World">{about.world}</Fact>}
          {about.decider && <Fact name="Decider">{about.decider}</Fact>}
          {turns > 0 && <Fact name="Turns">{turns}</Fact>}
          {text(seed) && <Fact name="Seed">{text(seed)}</Fact>}
          {text(runId) && <Fact name="Run">{text(runId)}</Fact>}
        </dl>
      </section>
    </div>
  );
}
