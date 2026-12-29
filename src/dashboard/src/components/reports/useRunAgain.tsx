/**
 * Running a finished run again from one of its turns: the key a turn of the
 * report offers, the words that say why it cannot yet, and the dialog that
 * takes another leader or other crises and starts the fork.
 *
 * @module paracosm/dashboard/reports/useRunAgain
 */
import { useCallback, useId, useState, type ReactNode } from 'react';
import { sendRunEvent } from '../../analytics/send';
import { useDashboardNavigation, useRunStart, useScenarioContext, useScenarioReady } from '../../App';
import type { GameState } from '../../hooks/useGameState';
import { forkModelRouting, recordedRunProvider } from '../../hooks/useLastLaunchConfig';
import { emitLaunched } from '../../scenario-sync';
import { keepTabRun, readTabRun, tabRunHeader } from '../../tab-run';
import { useBranchesContext } from '../branches/BranchesContext';
import { useServerFactsIfProvided } from '../quickstart/first-screen/useServerFacts';
import { ForkModal, type ForkConfirmPayload } from './ForkModal';
import { canForkAtTurn, forkFinalTurn, forkParentForPost, forkRunLimits, parentRunLeaders } from './ForkModal.helpers';
import styles from './ReportView.module.scss';

export interface RunAgain {
  /** The key that runs again from a turn; null where the run cannot start there. */
  keyFor: (turn: number) => ReactNode;
  /** Why no turn of this run can be run again on this page; null where they can. */
  notice: ReactNode;
  dialog: ReactNode;
}

export function useRunAgain(state: Pick<GameState, 'isRunning'>): RunAgain {
  const { state: branchesState, dispatch: branchesDispatch } = useBranchesContext();
  const navigate = useDashboardNavigation();
  const runStart = useRunStart();
  const [atTurn, setAtTurn] = useState<number | null>(null);
  const parentArtifact = branchesState.parent;
  const pageScenario = useScenarioContext();
  const pageScenarioReady = useScenarioReady();
  // A fork runs in its parent's scenario, and the live feed shows a run
  // only in the page's own, so a run loaded from another scenario's file
  // is not forked from this page: its fork would never show here.
  const parentScenario = parentArtifact?.metadata?.scenario;
  const parentInOtherScenario = typeof parentScenario?.id === 'string' && parentScenario.id !== pageScenario.id;
  // The fork posts no provider key, so on the hosted demo it runs on the
  // host's keys under the demo caps (forkRunLimits).
  const serverFacts = useServerFactsIfProvided();
  const forkServer = serverFacts?.adminConfig;
  const limitsKnown = forkServer?.status === 'ready' && (
    forkServer.hostedDemo === false || (forkServer.hostedDemo === true && forkServer.demoCaps?.maxTurns !== undefined)
  );
  const limits = parentArtifact && limitsKnown ? forkRunLimits(parentArtifact, forkServer) : undefined;
  const limitsMessage = limitsKnown ? undefined : forkServer?.status === 'loading'
    ? "Checking this demo's limits."
    : forkServer?.status === 'error' ? "Couldn't check this demo's limits. Retrying."
      : "Couldn't check this demo's limits. Reload the page to retry.";
  const messageId = useId();
  const canRun = (turn: number) => Boolean(
    parentArtifact && !state.isRunning && pageScenarioReady && !parentInOtherScenario
    && canForkAtTurn(parentArtifact, turn, limitsKnown ? forkServer : undefined),
  );
  const keyFor = (turn: number): ReactNode => canRun(turn) ? (
    <div className={styles.again}>
      <button
        type="button"
        className={styles.edgeKey}
        // Not `disabled`: the dialog asks for the limits again as it opens, and closing it before they come has to
        // return focus here.
        aria-disabled={!limits || undefined}
        aria-describedby={limitsMessage ? messageId : undefined}
        onClick={() => {
          if (!limits) return;
          serverFacts?.refreshAdminConfig();
          setAtTurn(turn);
        }}
      >
        Run again from turn {turn}
      </button>
      {limitsMessage && <p id={messageId} role="status" className={styles.quiet}>{limitsMessage}</p>}
    </div>
  ) : null;
  const handleForkConfirm = useCallback(
    async (payload: ForkConfirmPayload) => {
      setAtTurn(null);
      const started = performance.now();
      const localId = `branch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      branchesDispatch({
        type: 'BRANCH_OPTIMISTIC',
        localId,
        forkedAtTurn: payload.atTurn,
        actorName: payload.leader.name,
        actorArchetype: payload.leader.archetype,
      });
      const parentTurns = forkFinalTurn(payload.parentArtifact);
      const seed = payload.seedOverride ?? payload.parentArtifact.metadata.seed ?? 42;
      try {
        const res = await fetch('/setup', {
          method: 'POST',
          // The token of the run this tab started before, which the fork replaces.
          headers: { 'Content-Type': 'application/json', ...tabRunHeader(readTabRun()?.runKey) },
          body: JSON.stringify({
            actors: [payload.leader],
            turns: parentTurns,
            seed,
            // A run on a model on this computer forks there too.
            ...forkModelRouting(payload.parentArtifact),
            captureSnapshots: true,
            customEvents: payload.customEvents,
            forkFrom: {
              parentArtifact: forkParentForPost(payload.parentArtifact),
              atTurn: payload.atTurn,
            },
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          branchesDispatch({
            type: 'BRANCH_ERROR',
            localId,
            message: errBody.error ?? `HTTP ${res.status}`,
          });
          return;
        }
        const launched = (await res.json().catch(() => ({}))) as { visitorId?: string; runKey?: string; runToken?: string };
        sendRunEvent('simulation_forked', performance.now() - started);
        // The fork opens under its own key, including when launched from playback.
        runStart(typeof launched.runKey === 'string' ? launched.runKey : undefined);
        keepTabRun(launched.runKey, launched.runToken);
        emitLaunched(window, launched);
        // Branches is a sub-tab of Studio after the merge.
        navigate('studio');
      } catch (err) {
        branchesDispatch({
          type: 'BRANCH_ERROR',
          localId,
          message: String(err),
        });
      }
    },
    [branchesDispatch, navigate, runStart],
  );

  return {
    keyFor,
    notice: pageScenarioReady && parentInOtherScenario ? (
      <p className={styles.notice} role="note">
        This run is in {parentScenario?.name ?? parentScenario?.id}, and running again from a turn stays in the run&apos;s own scenario. Switch to {parentScenario?.name ?? parentScenario?.id} to run it again from a turn.
      </p>
    ) : null,
    dialog: atTurn !== null && parentArtifact ? (
      <ForkModal
        parentArtifact={parentArtifact}
        atTurn={atTurn}
        maxTurns={limits?.finalTurn}
        onePerTurn={limits?.onePerTurn}
        limitsMessage={limitsMessage}
        costPreset="economy"
        provider={recordedRunProvider(parentArtifact) ?? 'openai'}
        // The leaders the forked run's artifacts record, whatever run the page shows.
        runLeaders={parentRunLeaders(parentArtifact, branchesState.parentRun)}
        onConfirm={handleForkConfirm}
        onClose={() => setAtTurn(null)}
      />
    ) : null,
  };
}
