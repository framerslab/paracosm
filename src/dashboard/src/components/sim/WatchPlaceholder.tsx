/**
 * Watch while its run is on its way: the page a saved run opens on, drawn with
 * the page's own layout classes, so each part stands where its content lands.
 * What every run's page has is there from the first frame: the bar's keys, the
 * two colonies' grounds, the start of the key under them, the trace's heading
 * and its line. A quiet bar stands for each of the run's own words, as long as
 * the hosted demo's run makes them.
 *
 * `opens` says which page that is. A saved run opens on its first turn and
 * plays, the two colonies side by side and the trace beside them (on a phone
 * one colony, its map at full height, over the bar). An address that names the
 * run's end (`watchTurn=end`) opens on its result.
 *
 * It asks nothing of the page it is drawn on, so the build can write it into
 * the page's HTML. Each box carries `data-placeholder-box` with the name of the
 * content box that takes its place.
 *
 * @module paracosm/dashboard/sim/WatchPlaceholder
 */
import type { CSSProperties } from 'react';
import { watchTurnFromHref } from '../../tab-routing';
import { TALK } from '../chat/chatWords';
import { TalkGlyph } from '../chat/TalkGlyph';
import { NAMES_LIKE, ResultPlaceholder } from '../result/ResultPlaceholder';
import { Placeholder } from '../shared/Loading';
import { WordShape } from '../shared/WordShape';
import { TileKey } from '../viz/grid/TileKey';
import verdictStyles from './PairVerdict.module.scss';
import barStyles from './RunPlayBar.module.scss';
import simStyles from './SimView.module.scss';
import { TRACE_WAITS } from './trace';
import traceStyles from './Trace.module.scss';
import keyStyles from './VerdictKeys.module.scss';
import gridStyles from './WatchGridPanels.module.scss';
import styles from './WatchPlaceholder.module.scss';

/** The page of a run Watch opens on: one of a pair's turns, its result, or a page of another make (a digital twin, or three leaders and more). */
export type WatchOpens = 'turn' | 'result' | 'other';

/** Whether a saved run opens on a page of its own make and not a pair's, as its row in the saved-run list says. */
export function opensAnotherPage(row: { kind?: string; leaders?: readonly string[] } | undefined): boolean {
  return row?.kind === 'digital-twin' || (row?.leaders?.length ?? 0) > 2;
}

/** Which of them an address opens (`watchTurn`): its result where it names the run's end. */
export function watchOpens(href: string): WatchOpens {
  return watchTurnFromHref(href) === 'end' ? 'result' : 'turn';
}

/** As many turns as the demo's run has: the line under the marks starts and ends where theirs does. */
const TURNS_LIKE = 6;
const ARCHETYPES_LIKE = ['The Visionary', 'The Engineer'] as const;
/** Two lines and no more: a line cut off would end in an ellipsis that no bar covers. */
const DECISION_LIKE = 'Land at the northern rim and force the colony onto the frontier.';
/** Four figures as the demo's scenario names them, each with a value as long as its own. */
const FIGURES_LIKE = [['Population', '30'], ['Morale', '99%'], ['Food Reserve', '20.8 months'], ['Power', '556.3 kW']] as const;
const PLACES = [0, 1] as const;

/** The run bar, its keys in the tone a key has while it cannot be pressed. */
function RunBar({ opens }: { opens: WatchOpens }) {
  const key = (place: string) => `${barStyles.key} ${place} ${styles.key}`;
  return (
    <div className={barStyles.bar} data-placeholder-box="run-bar">
      <div className={barStyles.controls}>
        <div className={barStyles.line} style={{ '--play-turn-count': TURNS_LIKE } as CSSProperties}>
          <div className={barStyles.track} />
        </div>
        <div className={barStyles.keys}>
          {opens !== 'result' ? <>
            <span className={key(barStyles.back)}><span aria-hidden="true">‹</span><span className={barStyles.word}>Back</span></span>
            {/* A run that opens plays, one opened on a turn is held: the key's own word comes with it. */}
            <span className={key(barStyles.toggle)}><WordShape words="Ⅱ" /><span className={barStyles.word}><WordShape words="Pause" /></span></span>
            <span className={key(barStyles.forward)}><span aria-hidden="true">›</span><span className={barStyles.word}>Forward</span></span>
            <span className={key(barStyles.latest)}><span aria-hidden="true">⇥</span><span className={barStyles.unread} /><span className={barStyles.word}>Latest</span></span>
          </> : <span className={key(barStyles.toggle)}><span aria-hidden="true">▶</span><span className={barStyles.restart}>Watch it again</span></span>}
          <span className={barStyles.speed}><span className={key('')}>1x</span></span>
          <span className={key(barStyles.talkKey)}><TalkGlyph /><span className={barStyles.word}>{TALK}</span></span>
          <span className={key(barStyles.focusKey)}>
            <svg className={barStyles.focusGlyph} width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false"><path d="M2 6V2h4M16 6V2h-4M2 12v4h4M16 12v4h-4" /></svg>
            <span className={barStyles.word}>Focus</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/** A turn: the two colonies, each with its crisis, its figures and its decision, and the trace beside them. */
function Stage({ place: shown }: { place: number }) {
  return (
    <div className={simStyles.watchTurn} data-watch-place={shown + 1}>
      <div className={gridStyles.pair} data-watch-place={shown + 1} data-stage="" data-colonies="2" data-run-gets-screen="">
        <div className={gridStyles.placeSwitch}>
          <div className={`${gridStyles.placeRow} ${styles.places}`}>
            {PLACES.map(place => <span key={place} className={gridStyles.placeKey} aria-selected={place === shown}>
              <span className={gridStyles.placeFigure} data-type-role="label">{place + 1}</span>{' '}
              <span data-type-role="leader-name"><WordShape words={NAMES_LIKE[place]} /></span>
            </span>)}
          </div>
        </div>
        <div className={gridStyles.heading}>
          <div className={simStyles.watchHeading} data-type-role="turn-title"><WordShape words="Turn 1 of 6, Year 2035" /></div>
        </div>
        {PLACES.map(place => (
          <div key={place} className={gridStyles.column} data-place={place + 1}>
            <div className={gridStyles.panel} data-placeholder-box={`colony-${place + 1}`}>
              <div className={`${gridStyles.panelHead} ${styles.wide}`}>
                <span data-type-role="label">{place + 1}</span>
                <span className={`${gridStyles.leaderKey} ${styles.bare}`} data-type-role="leader-name"><WordShape words={NAMES_LIKE[place]} /></span>
                <span><span className={gridStyles.archetype} data-type-role="quiet"><WordShape words={ARCHETYPES_LIKE[place]} /></span></span>
              </div>
              {/* On a phone the leader's tab and the turn's heading say the rest. */}
              <div className={`${gridStyles.panelHead} ${styles.phone}`}><span data-type-role="quiet"><WordShape words="30 people in 5 departments" /></span></div>
              <p className={`${gridStyles.stageCrisis} ${styles.wide}`} data-type-role="event-title"><WordShape words="Landfall" /></p>
              <div className={styles.field} />
            </div>
            <dl className={gridStyles.stageFigures}>
              {FIGURES_LIKE.map(([name, value]) => <div key={name}>
                <dt data-type-role="quiet"><WordShape words={name} /></dt>
                <dd><span data-type-role="figure"><WordShape words={value} /></span></dd>
              </div>)}
            </dl>
            <div className={gridStyles.below}>
              <p className={gridStyles.stageDecision}><span data-type-role="quiet">Decision</span><WordShape words={DECISION_LIKE} /></p>
              <p data-type-role="quiet"><WordShape words="The starting colony was not recorded." /></p>
              <div className={gridStyles.actions}>
                <div className={gridStyles.panelActions}><span className={`${styles.viz} ${styles.bare}`}>
                  <Placeholder className={styles.vizGlyph} /><span className={gridStyles.vizWords}><WordShape words="See this colony in Viz" /></span>
                </span></div>
              </div>
            </div>
          </div>
        ))}
        <TileKey className={`${gridStyles.legend} ${styles.legend}`} featured gap lost higher />
        <div className={gridStyles.traceSlot}>
          <div className={traceStyles.trace} data-compact="">
            <div className={traceStyles.head}>
              <h3 className={traceStyles.title}>Trace</h3>
              <div className={styles.evidence}><Placeholder className={styles.references} /><Placeholder className={styles.toolbox} /></div>
            </div>
            <p className={traceStyles.empty}>{TRACE_WAITS}</p>
            <div className={styles.strip}><Placeholder className={styles.stripLine} /></div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The run's result, and the four keys that go on from it. */
function Verdict() {
  return (
    <div className={verdictStyles.verdict}>
      <ResultPlaceholder className={verdictStyles.result} titleBox="verdict" />
      <div className={keyStyles.actions}>
        <div className={styles.verdictKeys}>
          {['Read the report', 'Talk with the people', 'Change one thing and run it again', 'Share'].map(words => (
            <span key={words} className={`${keyStyles.key} ${styles.key} ${styles.verdictKey}`}>{words}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

/** `place` is the colony a phone shows (`watchPlace` in the address), the first (0) or the second (1). */
export function WatchPlaceholder({ opens = 'turn', place = 0 }: { opens?: WatchOpens; place?: number }) {
  return (
    <div className={`${simStyles.root} ${styles.root}`} data-pair-typography="" data-watch-opens={opens}>
      <RunBar opens={opens} />
      <div className={simStyles.scrollableBody} data-watch-body="">
        {opens === 'result' ? <Verdict /> : opens === 'turn' ? <Stage place={place} /> : <div className={styles.whole} />}
      </div>
    </div>
  );
}
