/**
 * The Run tab's first screen before its code, its scenario or the day's
 * count is in: the two tabs, the three steps, the section headings, the
 * sources and the examples as they stand, and a bar in the place of every
 * word that waits: the scenario's name, premise and figures, the brief and
 * the key at the foot. Each part is drawn with the boxes of the part it
 * stands for, most of them by the very component that part waits in.
 *
 * Pure: it is drawn while the tab's module loads and written into the
 * page's HTML by the build, so what differs by width is left to the
 * stylesheet.
 *
 * @module paracosm/dashboard/quickstart/first-screen/RunPlaceholder
 */
import type { RunSection } from '../../../tab-routing';
import { TwinCardPlaceholder } from '../../digital-twin/TwinCardPlaceholder';
import type { TwinExample } from '../../digital-twin/twinCardWords';
import { WordShape } from '../../shared/WordShape';
import { BriefWaiting } from '../BriefWaiting';
import { RunSectionTabsPlaceholder } from '../RunSectionTabsPlaceholder';
import viewStyles from '../QuickstartView.module.scss';
import { ColonyShape } from './ColonyWaiting';
import { FictionalNote, FirstScreenNotes } from './FirstScreenNotes';
import { LeadersShape } from './LeadersWaiting';
import { SectionMark } from './marks';
import { ScenarioLineWaiting } from './ScenarioLineWaiting';
import { StartWaiting } from './StartWaiting';
import { LEADERS_MARK, TWIN_HEADING, TWIN_LEAD, freeSizeLine, leadersCount } from './words';
import colonyStyles from './SharedColonyPanel.module.scss';
import leaderStyles from './LeaderPair.module.scss';
import lineStyles from './ScenarioLine.module.scss';
import screenStyles from './RunFirstScreen.module.scss';
import sizeStyles from './RunSize.module.scss';
import own from './RunPlaceholder.module.scss';

/** The Simulation tab's screen. */
function SimulationPlaceholder() {
  return (
    <div className={screenStyles.screen}>
      <div className={lineStyles.line} data-loading><ScenarioLineWaiting /></div>
      <BriefWaiting />
      <div className={colonyStyles.panel}><ColonyShape /></div>
      <div className={sizeStyles.size}>
        <div className={sizeStyles.row}>
          <p className={sizeStyles.mark}><SectionMark className={sizeStyles.triangle} /><span>{LEADERS_MARK}</span></p>
          <p className={sizeStyles.value}><WordShape words={leadersCount(2)} /></p>
        </div>
        <p className={sizeStyles.line}><WordShape words={freeSizeLine({ free: 2, max: 300 })} /></p>
      </div>
      <FictionalNote />
      <div className={leaderStyles.leaders}>
        <div className={own.wideLeaders}><LeadersShape sideBySide /></div>
        <div className={own.narrowLeaders}><LeadersShape sideBySide={false} /></div>
      </div>
      <FirstScreenNotes />
      <StartWaiting />
    </div>
  );
}

/** The Digital twin tab's heading and lead, over its card's own placeholder. */
function TwinPlaceholder({ example }: { example?: TwinExample }) {
  return (
    <>
      <div className={viewStyles.twinHead}>
        <h1 className={viewStyles.twinHeading} data-text="heading">{TWIN_HEADING}</h1>
        <p className={viewStyles.twinLead} data-text="body">{TWIN_LEAD}</p>
      </div>
      <TwinCardPlaceholder example={example} />
    </>
  );
}

/** The Run tab's placeholder. `section` is the tab the address opens on; `example` is the one it opens the digital twin on. */
export function RunPlaceholder({ section = 'simulation', example }: { section?: RunSection; example?: TwinExample }) {
  return (
    <div className={viewStyles.view}>
      <RunSectionTabsPlaceholder section={section} />
      <div className={viewStyles.runPanel}>{section === 'twin' ? <TwinPlaceholder example={example} /> : <SimulationPlaceholder />}</div>
    </div>
  );
}
