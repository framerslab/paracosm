/**
 * What a run keeps of each forge beside its outcome: AgentOS's trace of it.
 *
 * AgentOS records one trace for every forge_tool call, whatever its outcome:
 * the code or the steps as they arrived, each test case with what it gave,
 * the judge's verdict with its reasons, the runner, and the stage where the
 * forge ended (`ForgeTrace` in `@framers/agentos`). A run sends it on the
 * forge's `forge_attempt` event, so the dashboard, a saved run and a consumer
 * of the stream read the same record.
 *
 * The run's copy leaves out the ids AgentOS writes for its own host (the
 * agent, session, correlation and tool ids): the session's id is this
 * server's own and names nothing a reader of the run has.
 *
 * AgentOS caps every field of a trace, and a run caps the traces: one over
 * {@link MAX_FORGE_TRACE_BYTES} stays off its event, and so does each one
 * that would take a leader's traces past its share ({@link traceShareOf}). Such an
 * event carries `trace: null` with the trace's size, so a reader tells "not
 * kept" from "saved before traces", and still says how the forge ended and at
 * which stage.
 *
 * @module paracosm/runtime/orchestrator/forge-trace
 */
import type { ForgeTrace } from '@framers/agentos';

/** The most bytes one forge's trace may take as JSON on its event: 128 KiB. A trace of ordinary code and tests is a few KiB. */
export const MAX_FORGE_TRACE_BYTES = 128 * 1024;

/** The most bytes the traces of one leader's run may take together: 512 KiB, about a hundred ordinary forges. */
export const MAX_RUN_TRACE_BYTES = 512 * 1024;

/** The most bytes the traces of every leader of one run may take together: 16 MiB, since the server holds the run's whole stream. */
export const MAX_STREAM_TRACE_BYTES = 16 * 1024 * 1024;

/** Each leader's share of a run's trace bytes: 512 KiB up to 32 leaders, and about 56 KB, some nine ordinary forges, of a run of 300. */
export const traceShareOf = (leaders: number): number =>
  Math.min(MAX_RUN_TRACE_BYTES, Math.floor(MAX_STREAM_TRACE_BYTES / Math.max(1, leaders)));

/** AgentOS's trace of a forge without the ids of the host that ran it. */
export type RunForgeTrace = Omit<ForgeTrace, 'agentId' | 'sessionId' | 'correlationId' | 'toolId'>;

/** A forge's trace as a run keeps it: without the agent, session, correlation and tool ids. */
export function runForgeTrace(trace: ForgeTrace): RunForgeTrace {
  const { agentId, sessionId, correlationId, toolId, ...kept } = trace;
  void agentId;
  void sessionId;
  void correlationId;
  void toolId;
  return kept;
}

/** What a `forge_attempt` event says of its forge's trace. */
export interface ForgeTraceFields {
  /** The forge's id: one for each forge_tool call. */
  forgeId?: string;
  /** How the forge ended: the judge approved or rejected it, a check refused it, or something broke. */
  forgeOutcome?: ForgeTrace['outcome'];
  /** Where the forge ended, by AgentOS's stage code: `approved`, `judge_rejected`, `code_validation` and the rest. */
  stage?: string;
  /** The trace, or null when the run did not keep it. Absent on a forge that has none. */
  trace?: RunForgeTrace | null;
  /** The trace's size as JSON, beside `trace: null`. */
  traceBytes?: number;
}

/**
 * Gives each forge's trace fields in turn, holding one leader's run to
 * `runBytes`: a trace that does not fit what is left is left out and the ones
 * after it are still tried, so one large forge costs its own trace alone.
 */
export function forgeTraceBudget(
  limits: { traceBytes?: number; runBytes?: number } = {},
): (trace: ForgeTrace | undefined) => ForgeTraceFields {
  const most = limits.traceBytes ?? MAX_FORGE_TRACE_BYTES;
  let left = limits.runBytes ?? MAX_RUN_TRACE_BYTES;
  return (trace) => {
    if (!trace) return {};
    const kept = runForgeTrace(trace);
    const bytes = Buffer.byteLength(JSON.stringify(kept), 'utf8');
    const fields = { forgeId: trace.forgeId, forgeOutcome: trace.outcome, stage: trace.stage };
    if (bytes > most || bytes > left) return { ...fields, trace: null, traceBytes: bytes };
    left -= bytes;
    return { ...fields, trace: kept };
  };
}
