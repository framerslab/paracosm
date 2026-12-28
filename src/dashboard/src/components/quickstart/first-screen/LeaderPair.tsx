import { sendEvent } from '../../../analytics/send';
import { AiWritten } from '../../shared/AiWritten';
/**
 * The two leaders of a pair, before the run starts: each leader's place
 * figure, name, title, six scores as bars with their figures, and its
 * written orders whole. No picture of a leader, and no colony field: the
 * colony shows once, in the shared panel above.
 *
 * From 1,100 px the two cards stand side by side, each score at the same
 * height on both, which is the pair's comparison. Under 1,100 px one card
 * shows at a time under a switch of two keys, and one table holds both
 * leaders' scores, a column a leader, so the pair still compares with no
 * press. The switch key carries the leader's place and name, so the card
 * under it does not repeat them.
 *
 * A leader's orders are shown byte for byte as the scenario holds them. A
 * scenario with no written leaders shows two cards named Leader 1 and
 * Leader 2 with empty score tracks, and says Paracosm writes them on Start.
 *
 * Edit on a card turns it into its form (LeaderForm.tsx), and a changed
 * leader's card says so. Where Paracosm would write the run's leaders, up to
 * eight, the visitor can write them instead: every leader of the run then has
 * a card, each with Edit and, from three, Remove.
 *
 * Until the scenario has loaded, shapes of the cards' size stand in their
 * place.
 *
 * @module paracosm/dashboard/quickstart/first-screen/LeaderPair
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useScenarioContext, useScenarioReady } from '../../../App';
import { useScenarioLabels } from '../../../hooks/useScenarioLabels';
import { leaderUnit } from '../../../hooks/useScenarioLabels.helpers';
import { RUN_LEADERS_FOCUS, RUN_LEADERS_REQUEST, requestsRunLeadersFocus } from '../../../tab-routing';
import { useMediaQuery } from '../../viz/grid/useMediaQuery';
import { takeAskedLeaders, withAskedLeaders } from './askedLeaders';
import { FullPromptDialog } from './FullPromptDialog';
import { chosenLeaders, readLaunchSettings, safeLocalStorage, type Payer } from './effectiveLaunch';
import { LeaderForm } from './LeaderForm';
import { MOST_OWN_LEADERS, placedLeaders, withEdit, withPlace, withoutOwn, withoutPlace, writeRunLeaders, writtenLeaders, type ChosenLeaders, type PlacedLeader } from './runLeaders';
import { useLeaderPrompt, type PromptSelection } from './useLeaderPrompt';
import { SectionMark } from './marks';
import { ScoreBar, ScoreRows, TRAIT_ORDER, readScores, scoreFigure, traitShown, type HexacoTrait } from './ScoreRows';
import {
  CHANGED_LEADER,
  EDIT,
  FULL_PROMPT,
  HEXACO_NOTE,
  LEADERS_SPOKEN,
  LET_PARACOSM_WRITE,
  LOADING_LEADER,
  MIDDLE_BAND,
  NO_ORDERS_YET,
  NO_WRITTEN_LEADERS,
  ORDERS_MARK,
  REMOVE,
  SCORES_MARK,
  SEE_FULL_PROMPT,
  WRITE_LEADERS,
  editLeader,
  ownLeaders,
  placeSpoken,
  removeLeader,
  showLeader,
  unnamedLeader,
  writesAllLeaders,
} from './words';
import styles from './LeaderPair.module.scss';

/**
 * Brings the leaders into view with the focus on them when a verdict's Change
 * one thing and run it again asks for them: by the window event on an open
 * page, or by the address (`focus=leaders`) on a page that opens on another
 * scenario, once that scenario has loaded. `onServe` runs first, to put the
 * run's leaders in place. The address loses the ask with it, so a reload or
 * another scenario leaves the page where it is.
 */
function useAskedLeaders(part: { current: HTMLElement | null }, ready: boolean, onServe: () => void): void {
  const serve = useRef(onServe);
  serve.current = onServe;
  const [asked, setAsked] = useState(() => typeof window !== 'undefined' && requestsRunLeadersFocus(window.location.href));
  useEffect(() => {
    const ask = () => setAsked(true);
    window.addEventListener(RUN_LEADERS_REQUEST, ask);
    return () => window.removeEventListener(RUN_LEADERS_REQUEST, ask);
  }, []);
  useEffect(() => {
    if (!asked || !ready) return undefined;
    // The Run tab is drawn in the frame after the press that opens it.
    const frame = requestAnimationFrame(() => {
      setAsked(false);
      const url = new URL(window.location.href);
      if (url.searchParams.get('focus') === RUN_LEADERS_FOCUS) {
        url.searchParams.delete('focus');
        window.history.replaceState(window.history.state, '', url.toString());
      }
      serve.current();
      part.current?.scrollIntoView({ block: 'start' });
      part.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [asked, ready, part]);
}

/** From this width the two cards stand side by side. */
const SIDE_BY_SIDE_QUERY = '(min-width: 1100px)';

/** One of the pair, as its card shows it. */
interface PairLeader {
  /** Its place in the run, from 1. */
  place: number;
  name: string;
  /** False for a leader the scenario does not write: the name is its place, and it has no title, scores or orders. */
  written: boolean;
  title: string;
  scores: Partial<Record<HexacoTrait, number>> | null;
  orders: string;
  ordersAuthored?: boolean;
  /** Whether the visitor changed it. */
  changed?: boolean;
}

/** The leaders as their cards show them. A place with no leader yet is named by its place. */
function shownLeaders(placed: ReadonlyArray<PlacedLeader | undefined>): PairLeader[] {
  return placed.map((item, i) => {
    const place = i + 1;
    const leader = item?.leader;
    if (!leader) return { place, name: unnamedLeader(place), written: false, title: '', scores: null, orders: '' };
    return {
      place,
      name: leader.name,
      written: true,
      title: leader.archetype ?? '',
      scores: readScores(leader.hexaco),
      orders: leader.instructions ?? '',
      ordersAuthored: leader.aiAuthorship?.fields.includes('instructions'),
      changed: item.changed,
    };
  });
}

/** A short capital mark over a block, led by the section triangle. */
function Mark({ id, children }: { id?: string; children: string }) {
  return (
    <h3 id={id} className={styles.mark}>
      <SectionMark className={styles.triangle} />
      <span>{children}</span>
    </h3>
  );
}

/** A leader's written orders, whole, with the note under them; or why there are none. */
function Orders({ leader, noneWritten }: { leader: PairLeader; noneWritten: boolean }) {
  if (!leader.written) {
    return noneWritten
      ? <p className={styles.noLeaders} data-text="body" data-testid="no-written-leaders">{NO_WRITTEN_LEADERS}</p>
      : null;
  }
  if (!leader.orders) return <p className={styles.note} data-testid="leader-no-orders">{NO_ORDERS_YET}</p>;
  return (
    <>
      <Mark>{ORDERS_MARK}</Mark>
      <blockquote className={styles.ordersText} data-text="body" data-testid="leader-orders"><AiWritten authored={leader.ordersAuthored === true}>{leader.orders}</AiWritten></blockquote>
      {leader.scores && <p className={styles.note} data-testid="hexaco-note">{HEXACO_NOTE}</p>}
    </>
  );
}

/** On a changed leader's card, under its title. */
const Changed = ({ leader }: { leader: PairLeader }) => (leader.changed ? <p className={styles.changed} data-testid="leader-changed">{CHANGED_LEADER}</p> : null);

/** A leader's card from the desktop width: an article named by the leader's name, with its keys at its foot. */
function LeaderCard({ leader, noneWritten, keys }: { leader: PairLeader; noneWritten: boolean; keys: ReactNode }) {
  const nameId = useId();
  return (
    <article className={styles.card} aria-labelledby={nameId}>
      <header className={styles.head} data-testid="leader-head">
        {/* A leader named by its place alone shows no separate figure; the column stays, so every name starts at the same line. */}
        <span className={styles.place} data-testid="leader-place" aria-hidden="true">{leader.written ? leader.place : ''}</span>
        {leader.written && <span className="sr-only">{placeSpoken(leader.place)}</span>}
        <h2 id={nameId} className={styles.name} data-text="heading" translate="no">{leader.name}</h2>
        {leader.title && <p className={styles.title} data-testid="leader-title">{leader.title}</p>}
        <Changed leader={leader} />
      </header>
      <div className={styles.scores}>
        <Mark>{SCORES_MARK}</Mark>
        <p className={styles.band} data-testid="middle-band">{MIDDLE_BAND}</p>
        <ScoreRows scores={leader.scores} label={`${leader.name}, ${SCORES_MARK.toLowerCase()}`} stackWide />
      </div>
      <div className={styles.orders}>
        <Orders leader={leader} noneWritten={noneWritten} />
        {keys}
      </div>
    </article>
  );
}

/** The two keys that choose which leader's card shows, under 1,100 px. */
function LeaderSwitch({ pair, shown, onShow, tabId, panelId }: {
  pair: PairLeader[];
  shown: number;
  onShow: (index: number) => void;
  tabId: (index: number) => string;
  panelId: string;
}) {
  const keys = useRef<Array<HTMLButtonElement | null>>([]);
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = pair.length - 1;
    const to = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index === last ? 0 : index + 1)
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index === 0 ? last : index - 1)
        : event.key === 'Home' ? 0
          : event.key === 'End' ? last
            : -1;
    if (to < 0) return;
    event.preventDefault();
    onShow(to);
    keys.current[to]?.focus();
  };
  return (
    <div className={styles.switch} role="tablist" data-row="leader switch">
      {pair.map((leader, i) => (
        <button
          key={leader.place}
          ref={(el) => { keys.current[i] = el; }}
          type="button"
          role="tab"
          id={tabId(i)}
          className={styles.key}
          aria-selected={shown === i}
          aria-controls={panelId}
          aria-label={showLeader(leader.name, leader.written ? leader.place : undefined)}
          data-shown={shown === i ? 'true' : 'false'}
          onClick={() => onShow(i)}
          onKeyDown={(event) => move(event, i)}
        >
          {leader.written && <span className={styles.keyPlace}>{leader.place}</span>}
          {leader.written && ' '}
          <span className={styles.keyName} translate="no">{leader.name}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Both leaders' six scores in one table under 1,100 px: a row a score, a
 * column a leader. As a loading shape (`shape`), the same table with every
 * word drawn over, so it keeps the table's size.
 */
function PairScoreTable({ pair, shape = false }: { pair: PairLeader[]; shape?: boolean }) {
  const markId = useId();
  const word = (text: string) => (shape ? <span className={styles.shape} data-shape>{text}</span> : text);
  return (
    <div className={styles.scores}>
      {shape ? <p className={styles.mark}>{word(SCORES_MARK)}</p> : <Mark id={markId}>{SCORES_MARK}</Mark>}
      <p className={styles.band} data-testid={shape ? undefined : 'middle-band'}>{word(MIDDLE_BAND)}</p>
      <table className={styles.table} aria-labelledby={shape ? undefined : markId}>
        <thead>
          <tr>
            <td className={styles.corner} />
            {pair.map((leader) => (
              <th key={leader.place} scope="col" className={styles.colHead}>
                {!shape && leader.written && <span className={styles.headPlace}>{leader.place}</span>}
                {!shape && leader.written && ' '}
                <span translate="no">{word(leader.name)}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TRAIT_ORDER.map((trait) => (
            <tr key={trait} data-score={trait}>
              <th scope="row" className={styles.rowHead}>{word(traitShown(trait))}</th>
              {pair.map((leader) => {
                const score = leader.scores?.[trait];
                return (
                  <td key={leader.place} className={styles.cell}>
                    <span className={styles.cellInner}>
                      {score !== undefined && <span className={styles.cellFigure} data-testid="score-figure">{scoreFigure(score)}</span>}
                      {score === undefined && shape && <span className={styles.cellFigure}>{word('0.00')}</span>}
                      <ScoreBar score={score} short />
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The pair the loading shapes are drawn over: two leaders of no name yet. */
const SHAPE_PAIR: PairLeader[] = [1, 2].map((place) => ({
  place,
  name: LOADING_LEADER.name,
  written: false,
  title: LOADING_LEADER.title,
  scores: null,
  orders: '',
}));

/** The loading shape of one card: a mark, the lines of text and six empty tracks, at the card's size. */
function CardShape({ sideBySide }: { sideBySide: boolean }) {
  const shape = (words: string) => <span className={styles.shape} data-shape>{words}</span>;
  return (
    <div className={`${styles.card} ${sideBySide ? '' : styles.shown}`} data-leader-shape aria-hidden="true">
      <div className={styles.head}>
        {sideBySide && <span className={styles.place}>{shape('0')}</span>}
        {sideBySide && <p className={styles.name}>{shape(LOADING_LEADER.name)}</p>}
        <p className={styles.title}>{shape(LOADING_LEADER.title)}</p>
      </div>
      {sideBySide
        ? (
          <div className={styles.scores}>
            <p className={styles.mark}>{shape(SCORES_MARK)}</p>
            <p className={styles.band}>{shape(MIDDLE_BAND)}</p>
            <ScoreRows scores={null} label="" stackWide />
          </div>
        )
        : <PairScoreTable pair={SHAPE_PAIR} shape />}
      <div className={styles.orders}>
        <p className={styles.mark}>{shape(ORDERS_MARK)}</p>
        <p className={styles.ordersText}>{shape(LOADING_LEADER.orders)}</p>
        <p className={styles.note}>{shape(HEXACO_NOTE)}</p>
      </div>
    </div>
  );
}

export interface LeaderPairProps {
  /** How many leaders the run takes: from 3, one row says Paracosm writes them all when the run starts. */
  size?: number;
  /** The payer Start would use with the current settings. */
  payer: Payer;
  /** False while the payer, and with it the run's size, can change as the server answers. */
  settled?: boolean;
  /** True from Start's press until the run opens or fails: the run posted keeps its leaders. */
  locked?: boolean;
  /** Asks for another number of leaders: one fewer once a leader is removed. */
  onSize?: (size: number) => void;
  /** Told the leaders were changed, once the browser holds them: the rest of the screen reads them there. */
  onLeaders?: () => void;
}

/** The run's leaders: two cards side by side from 1,100 px, one card under a switch below it; a card each for three to eight the visitor writes. */
export function LeaderPair({ size = 2, payer, settled = true, locked = false, onSize, onLeaders }: LeaderPairProps) {
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const sideBySide = useMediaQuery(SIDE_BY_SIDE_QUERY);
  const labels = useScenarioLabels();
  const [shown, setShown] = useState(0);
  /** The place whose card is open as its form. */
  const [editing, setEditing] = useState<number | null>(null);
  const part = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState<PromptSelection | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const { state, retry, online } = useLeaderPrompt(selection, payer);
  const closePrompt = () => {
    setSelection(null);
    opener.current = null;
  };
  const promptKey = (leader: PairLeader) => {
    if (!leader.written) return null;
    const pending = state.status === 'loading' && selection?.place === leader.place;
    return (
      <button type="button" className={styles.promptKey} aria-haspopup="dialog" data-prompt-place={leader.place}
        onClick={event => {
          if (opener.current) return;
          opener.current = event.currentTarget;
          if (leader.place <= 2) sendEvent('qs_prompt_open', { side: leader.place === 1 ? 'left' : 'right' });
          // The leader on the card, which is the run's wherever every leader of the run has a card.
          const item = cards[leader.place - 1];
          // The server reads the scenario's own leader by its place; any other is sent to it.
          const scenarios = writtenLeaders(scenario)[leader.place - 1];
          const own = item && (item.changed || item.leader.name !== scenarios?.name) ? item.leader : undefined;
          setSelection({ scenarioId: scenario.id, place: leader.place, name: leader.name, ...(own ? { leader: own } : {}) });
        }}
      >
        <span>{pending ? FULL_PROMPT.opening : SEE_FULL_PROMPT}</span>
        <span aria-hidden="true">↗</span>
      </button>
    );
  };
  // Read on each render: a change below, or in another tab, is in the browser.
  const chosen = chosenLeaders(scenario.id, readLaunchSettings(safeLocalStorage()));
  const placed = placedLeaders(scenario, size, chosen);
  const keep = (leaders: ChosenLeaders) => {
    writeRunLeaders(safeLocalStorage(), scenario.id, leaders);
    onLeaders?.();
  };
  useAskedLeaders(part, ready && settled, () => {
    const asked = takeAskedLeaders(scenario.id);
    const leaders = asked && withAskedLeaders(scenario, size, chosen, asked);
    if (leaders) keep(leaders);
  });
  /** Moves the focus once the cards are drawn again: to a leader's Edit, or to the leaders' part of the screen. */
  const focusPart = () => requestAnimationFrame(() => part.current?.focus({ preventScroll: true }));
  const focusEdit = (index: number) => requestAnimationFrame(() => {
    const edit = part.current?.querySelector<HTMLElement>(`[data-edit-place="${index + 1}"]`) ?? part.current?.querySelector<HTMLElement>('[data-edit-place]');
    edit?.focus();
  });
  const baseId = useId();
  const tabId = (index: number) => `${baseId}-leader-${index + 1}`;
  const panelId = `${baseId}-card`;

  if (!ready) {
    return (
      <section className={styles.leaders} data-testid="leaders" aria-label={LEADERS_SPOKEN} data-loading>
        {sideBySide
          ? (
            <div className={styles.pair}>
              <CardShape sideBySide />
              <CardShape sideBySide />
            </div>
          )
          : (
            <>
              <div className={styles.switch} aria-hidden="true">
                <span className={styles.key}><span className={styles.shape} data-shape>{LOADING_LEADER.name}</span></span>
                <span className={styles.key}><span className={styles.shape} data-shape>{LOADING_LEADER.name}</span></span>
              </div>
              <CardShape sideBySide={false} />
            </>
          )}
      </section>
    );
  }

  // Every leader of the run has a card once they are known and few enough for one each. A run whose leaders Paracosm
  // writes keeps the scenario's two on the screen and says what the run does with them.
  const written = writtenLeaders(scenario).length;
  const cards = placed && size <= MOST_OWN_LEADERS ? placed
    : [0, 1].map(i => (i < written ? placedLeaders(scenario, i + 1, { places: chosen.places })?.[i] : undefined));
  const many = cards.length > 2;
  const pair = shownLeaders(cards);
  const noneWritten = pair.every((leader) => !leader.written);
  const canWrite = placed === null && size <= MOST_OWN_LEADERS && !locked;
  const writeKey = canWrite && (
    <button type="button" className={styles.wordKey} onClick={() => {
      keep({ ...chosen, own: true });
      // The key goes with its sentence: the focus goes to the first leader's Edit.
      focusEdit(0);
    }}>{WRITE_LEADERS}</button>
  );
  const visitorWrites = placed !== null && written < size;
  const lead = visitorWrites ? (
    <div className={styles.lead}>
      <p className={styles.writesAll} data-text="body" data-testid="own-leaders">{ownLeaders(size)}</p>
      {!locked && (
        <button type="button" className={styles.wordKey} onClick={() => {
          setEditing(null);
          keep(withoutOwn(chosen));
          focusPart();
        }}>{LET_PARACOSM_WRITE}</button>
      )}
    </div>
  ) : size > 2 && !many ? (
    <div className={styles.lead}>
      <p className={styles.writesAll} data-text="body" data-testid="writes-all">{writesAllLeaders(size)}</p>
      {writeKey}
    </div>
  ) : null;

  /** A card's keys, in one row: the prompt, Edit and, from three leaders, Remove. */
  const cardKeys = (leader: PairLeader) => {
    // A pair the scenario does not fill: the key that has the visitor write it stands on the first card with no leader.
    if (!leader.written) return size === 2 && (!sideBySide || leader === pair.find(item => !item.written)) ? writeKey : null;
    return (
      <div className={styles.keys}>
        {promptKey(leader)}
        {!locked && placed !== null && (
          <span className={styles.editKeys}>
            <button type="button" className={styles.edit} aria-label={editLeader(leader.name)} data-edit-place={leader.place}
              onClick={() => setEditing(leader.place - 1)}>{EDIT}</button>
            {many && visitorWrites && (
              <button type="button" className={styles.edit} aria-label={removeLeader(leader.name)}
                onClick={() => {
                  keep(withoutPlace(scenario, size, chosen, leader.place - 1));
                  setEditing(null);
                  onSize?.(size - 1);
                  focusEdit(Math.min(leader.place - 1, size - 2));
                }}>{REMOVE}</button>
            )}
          </span>
        )}
      </div>
    );
  };
  /** The name Put back gives the leader of a place. */
  const unsetName = (index: number) => placedLeaders(scenario, size, withPlace(size, chosen, index))?.[index]?.leader.name;
  /** The form in a card's place, or null while it is shut. */
  const formOf = (index: number) => {
    const item = cards[index];
    if (editing !== index || locked || placed === null || !item) return null;
    return (
      <LeaderForm
        key={index}
        placed={item}
        others={[...cards, ...(placedLeaders(scenario, size, { own: true }) ?? [])].flatMap(other => (other ? [other.leader.name] : []))
          .filter(name => name !== item.leader.name && name !== unsetName(index))}
        place={{ label: labels.Place, unit: leaderUnit(scenario, index) }}
        free={payer === 'host'}
        onLeader={leader => keep(withEdit(scenario, size, chosen, index, leader))}
        onPutBack={() => keep(withPlace(size, chosen, index))}
        onDone={() => {
          setEditing(null);
          focusEdit(index);
        }}
      />
    );
  };

  const at = Math.min(shown, pair.length - 1);
  const leader = pair[at];
  const showLeaderAt = (index: number) => {
    if (index === at) return;
    sendEvent('qs_pair_switch', { to: String(index + 1) });
    setShown(index);
  };
  return (
    <section ref={part} tabIndex={-1} className={styles.leaders} data-testid="leaders" aria-label={LEADERS_SPOKEN}>
      {lead}
      {sideBySide || many ? (
        <div className={many ? `${styles.pair} ${styles.many}` : styles.pair}>
          {pair.map((item, index) => {
            const form = formOf(index);
            return form ? <div key={item.place} className={`${styles.card} ${styles.editing}`}>{form}</div>
              : <LeaderCard key={item.place} leader={item} noneWritten={noneWritten} keys={cardKeys(item)} />;
          })}
        </div>
      ) : (
        <>
          <LeaderSwitch pair={pair} shown={at} onShow={showLeaderAt} tabId={tabId} panelId={panelId} />
          <div className={`${styles.card} ${styles.shown}`} role="tabpanel" id={panelId} aria-label={leader.name}>
            {formOf(at) ?? (
              <>
                {leader.title && (
                  <div className={styles.head} data-testid="leader-head">
                    <p className={styles.title} data-testid="leader-title">{leader.title}</p>
                    <Changed leader={leader} />
                  </div>
                )}
                <PairScoreTable pair={pair} />
                <div className={styles.orders}>
                  <Orders leader={leader} noneWritten={noneWritten} />
                  {cardKeys(leader)}
                </div>
              </>
            )}
          </div>
        </>
      )}
      {selection && (
        <FullPromptDialog selection={selection} payer={payer} inRun={placed !== null} state={state}
          opener={opener.current} onClose={closePrompt} onRetry={retry} online={online} />
      )}
    </section>
  );
}
