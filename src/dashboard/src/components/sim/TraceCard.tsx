/**
 * The pinned card of a line of the trace: a forged tool with its inputs, its
 * outputs, what the judge made of it and the sources its report cited; a
 * source with its claim and its address; or a decision with what came of it
 * and the leader's reason. It stands at the head of the trace, and closes by
 * Escape, a press outside it and its close key.
 *
 * @module paracosm/dashboard/sim/TraceCard
 */
import { Fragment, useEffect, useRef, type ReactNode } from 'react';
import { sendEvent } from '../../analytics/send';
import { useToolContext } from '../../hooks/useToolRegistry';
import { useForgeView } from '../forge/ForgeViewProvider';
import { OUTCOME_WORDS } from '../forge/forgeWords';
import { OutcomeGlyph } from '../forge/OutcomeGlyph';
import { AiWritten } from '../shared/AiWritten';
import { outcomeWords } from '../shared/outcomeWords';
import { webAddress } from '../shared/webAddress';
import { usePinnedClose } from '../viz/grid/usePinnedClose';
import { departmentName, sourceHost, type SourceLine, type ToolLine, type TraceLine } from './trace';
import styles from './Trace.module.scss';

/** A tool's name, which wraps at its underscores and not inside a word. */
export function ToolName({ name }: { name: string }) {
  return <>{name.split('_').map((part, index, parts) => <Fragment key={index}>{part}{index < parts.length - 1 && <>_<wbr /></>}</Fragment>)}</>;
}

/** What became of a tool, with its glyph: "Judge approved 0.98", "Rejected 0.41", or "Refused", which no judge scored. */
export function Verdict({ tool }: { tool: Pick<ToolLine, 'approved' | 'confidence' | 'ended'> }) {
  return (
    <span className={styles.verdict} data-verdict={tool.approved ? 'approved' : 'rejected'}>
      <OutcomeGlyph kind={tool.ended ?? (tool.approved ? 'passed' : 'rejected')} size={20} />
      <span className={styles.verdictWord}>{tool.ended ? OUTCOME_WORDS[tool.ended] : tool.approved ? 'Judge approved' : 'Rejected'}</span>
      {!tool.ended && tool.confidence !== null && <span className={styles.confidence}>{tool.confidence.toFixed(2)}</span>}
    </span>
  );
}

/** A source's address as a link to a new tab. */
export function SourceLink({ url, tabIndex }: { url: string; tabIndex?: number }) {
  // Only a web address is a link.
  if (!webAddress(url)) return null;
  const host = sourceHost(url);
  return (
    <a className={styles.link} href={url} target="_blank" rel="noopener noreferrer" tabIndex={tabIndex}
      onClick={() => sendEvent('source_opened', {})}>
      {/* A long address wraps, and its arrow keeps the address's last letters beside it. */}
      {host.slice(0, -4)}<span className={styles.linkEnd}>{host.slice(-4)}<span aria-hidden="true"> ↗</span></span><span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** The attempt of a tool's record that a line is: its forge_attempt event's own. The latest when the record cannot tell. */
function attemptOf(attempts: ReadonlyArray<{ attempt: number; eventId: string }> | undefined, line: ToolLine): { attempt?: number } {
  const found = line.eventId ? attempts?.find(one => one.eventId === line.eventId) : undefined;
  return found ? { attempt: found.attempt } : {};
}

function Fields({ title, names, none }: { title: string; names: readonly string[]; none: string }) {
  return (
    <div className={styles.fields}>
      <h4>{title}</h4>
      {names.length > 0 ? <ul>{names.map(name => <li key={name}><code><ToolName name={name} /></code></li>)}</ul> : <p>{none}</p>}
    </div>
  );
}

export function TraceCard({ line, report, focus, onClose, play, talk, forged = true, aside = false }: {
  line: TraceLine;
  /** For a tool: the sources its department cited in the same turn. */
  report: readonly SourceLine[];
  /** The card was pinned from the keyboard: focus goes to its close key. */
  focus: boolean;
  onClose: (restoreOpener?: boolean) => void;
  /** Plays the turn the line came from; absent on the turn that is playing. */
  play?: ReactNode;
  talk?: ReactNode;
  /**
   * Whether a tool's card offers "See how it was forged". The forge view reads
   * the run on Watch, so a card of another run (the Library's open run) does not.
   */
  forged?: boolean;
  /** The card is put away for now, and comes back as it was: no key and no press closes it meanwhile. */
  aside?: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const registry = useToolContext();
  const { openTrace } = useForgeView();
  usePinnedClose(!aside, card, onClose);
  useEffect(() => {
    if (focus) close.current?.focus({ preventScroll: true });
  }, [focus, line.id]);

  const title = line.kind === 'source' ? 'Source' : 'Decision';
  const name = line.kind === 'tool' ? `${line.name}, forged tool`
    : line.kind === 'source' ? `${line.text}, source` : `${line.leader}’s decision in turn ${line.turn}`;
  return (
    <div ref={card} role="dialog" aria-label={name} className={styles.card} data-kind={line.kind} hidden={aside}>
      <div className={styles.cardHead}>
        <h3 translate={line.kind === 'tool' ? 'no' : undefined}>{line.kind === 'tool' ? <ToolName name={line.name} /> : title}</h3>
        <button ref={close} type="button" className={styles.close} aria-label={line.kind === 'tool' ? 'Close the tool’s card' : line.kind === 'source' ? 'Close the source’s card' : 'Close the decision’s card'}
          onClick={() => onClose()}>×</button>
      </div>
      <p className={styles.cardFrom}>
        {line.leader}{line.kind === 'tool' && `, ${departmentName(line.department)}`}
        {line.kind === 'source' && line.departments.length > 0 && `, ${line.departments.map(departmentName).join(' and ')}`}, turn {line.turn}
      </p>
      {line.kind === 'tool' && <>
        <Verdict tool={line} />
        {!line.approved && <p>{line.reason || 'The judge’s reason was not recorded.'}</p>}
        {line.description && <AiWritten as="p" authored>{line.description}</AiWritten>}
        <div className={styles.fieldRow}>
          <Fields title="Inputs" names={line.inputFields} none="It declares none." />
          <Fields title="Outputs" names={line.outputFields} none="It declares none." />
        </div>
        {report.length > 0 && <div className={styles.report}>
          <h4>Sources of the same report</h4>
          <ul>{report.map(source => <li key={source.id}>{source.text}{source.url && <> <SourceLink url={source.url} /></>}</li>)}</ul>
        </div>}
      </>}
      {line.kind === 'source' && <>
        <p className={styles.claim}>{line.text}</p>
        {line.also.map(claim => <p key={claim}>{claim}</p>)}
        {line.url && <p><SourceLink url={line.url} /></p>}
      </>}
      {line.kind === 'decision' && <>
        <AiWritten as="p" authored={line.authored} className={styles.claim}>{line.decision}</AiWritten>
        {outcomeWords(line.outcome) && <p>{outcomeWords(line.outcome)}</p>}
        {line.rationale && <AiWritten as="p" authored={line.rationaleAuthored}>{line.rationale}</AiWritten>}
      </>}
      {(play || talk || line.kind === 'tool' && forged) && <div className={styles.cardKeys}>
        {line.kind === 'tool' && forged && registry.getEntryFor(line.slot, line.name) && (
          <button type="button" className={styles.key}
            onClick={event => openTrace({ actorIndex: line.slot, toolName: line.name, ...attemptOf(registry.getEntryFor(line.slot, line.name)?.attempts, line) }, event.currentTarget, 'inspect')}>
            See how it was forged
          </button>
        )}
        {play}
        {talk}
      </div>}
    </div>
  );
}
