/**
 * Start on the Run tab's Digital twin tab: Simulation's band, in the same
 * place, drawn from the same parts (quickstart/first-screen/StartBand.tsx),
 * for a digital twin.
 *
 * The key's second line is the twin's turns and about how long they take on
 * the host's keys, or whose keys the run uses. The notice is the same count
 * of the day's free runs, which both tabs' starts spend. The key is inactive,
 * its reason written with it: until the subject and the change are named,
 * while the count is read, while the run starts, while the twin runs, with no
 * connection, and with no free run left, when the band says when they come
 * back and offers a saved run to replay. No pair's question stands here, and
 * no sentence suggests an API key.
 *
 * The plain key beside Start moves to the card's Turns field.
 *
 * The card (InterventionDemoCard.tsx) holds the fields, the press and the
 * run; this draws where it stands. It is on the page only while its tab
 * shows.
 *
 * @module paracosm/dashboard/digital-twin/TwinStartBand
 */
import type { Ref } from 'react';
import { createDashboardTabHref } from '../../tab-routing';
import {
  BandView,
  FailureLine,
  LimitBand,
  OfflineLine,
  RunLine,
  StartKey,
  useHeldBar,
  useLayout,
  useRunImpressions,
  type BandState,
  type RunEntry,
  type RunImpressions,
} from '../quickstart/first-screen/StartBand';
import band from '../quickstart/first-screen/StartBand.module.scss';
import { keyProviderName, payer, readLaunchSettings, safeLocalStorage } from '../quickstart/first-screen/effectiveLaunch';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { noFreeRunLeft, useServerFacts } from '../quickstart/first-screen/useServerFacts';
import {
  RUN_END,
  SAVED_RUNS_IN_LIBRARY,
  SET_TURNS,
  TWIN_ON_WATCH,
  TWIN_RUNNING,
  twinLimitAfter,
  twinNoticeAfter,
  twinStarts,
  CHECKING_FREE_RUNS,
} from '../quickstart/first-screen/words';
import type { TwinFailure } from './launchTwin';
import { TWIN_DEFAULT_TURNS } from './twin-run';

/** What the key is doing from its press until the run's answer: reading the day's count, opening the run, then waiting while the twin runs. */
export type TwinStage = 'checking' | 'starting' | 'running';

export interface TwinStartBandProps {
  /** How the visitor reached Run, or null while another tab of the page is open. */
  entry: RunEntry | null;
  /** The views counted for this entry to Run, which both of its tabs share. */
  impressions?: { current: RunImpressions };
  stage: TwinStage | null;
  /** Why the key is inactive while the fields do not make a run; null once they do. */
  waitsFor: string | null;
  /** The subject's name as it stands in the card. */
  subject: string;
  /** The run's turns; null while the field holds none a run can take. */
  turns: number | null;
  /** Why the last press brought no run, until the next one. */
  failure: TwinFailure | null;
  startKey?: Ref<HTMLButtonElement>;
  onStart: () => void;
  /** Moves to the card's Turns field. */
  onSetTurns: () => void;
}

/** The ids of the sentences that say why the key is inactive: what the fields lack, and that no free run is left. */
const WAITS_FOR_ID = 'start-twin-waits-for';
const LIMIT_WORDS_ID = 'start-twin-limit-words';

export function TwinStartBand({ entry, impressions, stage, waitsFor, subject, turns, failure, startKey, onStart, onSetTurns }: TwinStartBandProps) {
  const facts = useServerFacts();
  const online = useOnline();
  const layout = useLayout();
  // Read on each render: the Settings tab may have saved a key since.
  const settings = readLaunchSettings(safeLocalStorage());
  const who = payer(facts, settings.overrides);
  // Simulation's rule: whose keys a run uses is known once the visitor holds a key or the server has said whether it is the hosted demo.
  const known = who === 'own' || facts.adminConfig.status === 'ready';
  const noneLeft = who === 'host' && noFreeRunLeft(facts);
  const hold = useHeldBar(layout, stage === null && online && known && noneLeft);

  const state: BandState = stage
    ?? (!online ? 'offline'
      : !known || (who === 'host' && facts.rateLimit.status === 'loading') ? 'waiting'
        : noneLeft ? 'limit'
          : waitsFor !== null ? 'held'
            : 'ready');
  useRunImpressions(entry, state, true, impressions);

  const shownTurns = turns ?? TWIN_DEFAULT_TURNS;
  // At the limit with no saved run to offer, the two keys stand where the replay key would, Start inactive.
  const key = (
    <StartKey
      state={state === 'limit' ? 'held' : state}
      launch={{ payer: who, size: 1, turns: shownTurns }}
      starts={twinStarts(subject.trim())}
      // Settings that did not load leave the key waiting: it then says for what.
      waitingWords={state === 'running' ? TWIN_RUNNING : state === 'waiting' && facts.adminConfig.status === 'error' ? CHECKING_FREE_RUNS : undefined}
      describedBy={state === 'limit' ? LIMIT_WORDS_ID : WAITS_FOR_ID}
      keyRef={startKey}
      onPress={onStart}
    />
  );

  const setTurns = (
    <button
      type="button"
      className={band.besideKey}
      data-testid="set-turns"
      aria-disabled={stage !== null || undefined}
      onClick={() => { if (stage === null) onSetTurns(); }}
    >
      {SET_TURNS}
    </button>
  );

  if (state === 'limit') {
    return (
      <LimitBand
        layout={layout}
        hold={hold}
        afterWords={twinLimitAfter}
        link={{ href: createDashboardTabHref(window.location.href, 'library'), words: SAVED_RUNS_IN_LIBRARY, testId: 'saved-runs-link' }}
        idleKeys={<>{key}{setTurns}</>}
        wordsId={LIMIT_WORDS_ID}
      />
    );
  }

  const problem = state === 'offline' ? <OfflineLine />
    : state === 'running' ? <p className={band.waitsFor} data-testid="twin-on-watch" data-text="body" role="status">{TWIN_ON_WATCH}</p>
      : state === 'held' ? <p className={band.waitsFor} id={WAITS_FOR_ID} data-testid="twin-waits-for" data-text="body" role="status">{waitsFor}</p>
        : failure && state === 'ready' ? <FailureLine offline={failure.kind === 'offline'} words={failure.words} />
          : null;

  return (
    <BandView
      state={state}
      layout={layout}
      hold={hold}
      known={known}
      who={who}
      facts={facts}
      afterWords={twinNoticeAfter}
      keyProvider={who === 'own' ? keyProviderName(settings) : undefined}
      runLine={<RunLine turns={shownTurns} end={RUN_END.result} outline={state !== 'ready'} />}
      problem={problem}
      startKey={key}
      besideKey={setTurns}
    />
  );
}
