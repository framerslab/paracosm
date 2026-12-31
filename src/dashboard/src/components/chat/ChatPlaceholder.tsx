/**
 * Chat before its people are here: the three columns with their headings,
 * and a bar in the place of every word that waits for the run's record. The
 * bars have the length of the example run's own words, the ones a first
 * visit reads, so the columns keep their size when the people come.
 *
 * {@link ChatPlaceholder} is the whole tab, for the page's HTML; the tab
 * itself draws the parts in its own columns. All of it is pure.
 *
 * @module paracosm/dashboard/chat/ChatPlaceholder
 */
import type { ReactNode } from 'react';
import { Placeholder, PlaceholderLine } from '../shared/Loading';
import { WordShape } from '../shared/WordShape';
import * as words from './chatWords';
import styles from './ChatPanel.module.scss';
import own from './ChatPlaceholder.module.scss';

/** The hour's free messages on the hosted demo, for the length of the line that says them. */
const FREE_MESSAGES = 30;
/** The colonies' tabs, as long as the example run's. */
const COLONIES = [{ leader: 'Aria Chen', people: 47 }, { leader: 'Dietrich Voss', people: 48 }] as const;
/** The first departments of a list, each with its people's names and lines. */
const DEPARTMENTS: ReadonlyArray<{ id: string; name: string; people: ReadonlyArray<readonly [name: string, line: string]> }> = [
  { id: 'first', name: 'Administration', people: [['Luna Tanaka', 'Junior Logistics Specialist · Joined turn 1']] },
  {
    id: 'second',
    name: 'Agriculture',
    people: [
      ['Amara Osei', 'Senior Hydroponics Specialist · Joined turn 1'],
      ['Carlos Costa', 'Junior Nutrition Specialist · Joined turn 1'],
      ['Juno Osei', 'Junior Research Specialist · Born turn 2'],
      ['Dmitri Lindqvist', 'Senior Hydroponics Specialist · Joined turn 1'],
      ['Mei Okafor', 'Junior Nutrition Specialist · Joined turn 1'],
      ['Zan Ito', 'Junior Research Specialist · Born turn 3'],
    ],
  },
];
/** The example run's three people to start with, as their rows read. */
const STARTERS = [
  { name: 'Dr. Yuki Tanaka', line: 'Senior Physician, Radiation Medicine since turn 1', question: 'What happened to you at turn 2?', event: 'The Rim’s Thin Shield' },
  {
    name: 'Carlos Costa', line: 'Junior Nutrition Specialist since turn 1', question: 'Was Aria Chen right at turn 2?',
    event: 'Build a regolith berm over the living core after engineering verifies structural loads. Limit exterior work and track exposure throughout construction.',
  },
  { name: 'Juno Osei', line: 'Born at turn 2', question: 'Looking back from 2075, what would you change?', event: 'Legacy Assessment' },
] as const;
/** The example run's turns. */
export const PLACEHOLDER_TURNS = [
  { tag: 'T1 · 2035', title: 'Landfall' },
  { tag: 'T2 · 2043', title: 'The Rim’s Thin Shield' },
  { tag: 'T3 · 2051', title: 'The Rim’s Hidden Dose' },
  { tag: 'T4 · 2059', title: 'The Brine Beneath the Nursery' },
  { tag: 'T5 · 2067', title: 'The Zero-Dose Forecast' },
  { tag: 'T6 · 2075', title: 'Legacy Assessment' },
] as const;

/** The free messages' line, while the server has not said how many there are. */
export function AllowanceWaiting({ className = '' }: { className?: string }) {
  return <p className={`${styles.quiet} ${className}`} aria-hidden="true"><WordShape words={words.freeMessages(FREE_MESSAGES)} /></p>;
}

/**
 * The conversation's place before anyone is chosen: the run's turns and the
 * three people to start with. `line` is what stands under the notice, where
 * it is known.
 */
export function FirstWaiting({ line = <AllowanceWaiting /> }: { line?: ReactNode }) {
  return (
    <div className={styles.first}>
      <div className={styles.firstAsk} data-placeholder-box="chat-starters">
        <h2 className={styles.heading}>{words.WHO_TO_ASK}</h2>
        <p className={styles.notice}>{words.NOTICE}</p>
        {line}
        <ul className={styles.starters}>
          {STARTERS.map(({ name, line: about, question, event }) => (
            <li key={name}>
              <span className={styles.starter}>
                <span className={styles.starterWords}>
                  <span className={styles.name}><WordShape words={name} /></span>
                  <span className={styles.quiet}><WordShape words={about} /></span>
                  <span className={styles.question}><WordShape words={question} /></span>
                  <span className={styles.quiet}><WordShape words={event} /></span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className={styles.firstTurns} data-placeholder-box="chat-turns">
        <h2 className={`${styles.heading} ${styles.turnsHeading}`}>{words.RUN_TURNS}</h2>
        <span className={`${styles.textKey} ${styles.turnsToggle}`}>{words.RUN_TURNS}</span>
        <ol className={styles.turns} data-open="false">
          {PLACEHOLDER_TURNS.map(turn => (
            <li key={turn.tag} className={styles.turn}>
              <span className={styles.turnMark} />
              <span className={styles.turnTag}><WordShape words={turn.tag} /></span>
              <span className={styles.turnTitle}><WordShape words={turn.title} /></span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/** The arrow of the key that leads a phone back to the people. */
export function BackMark() {
  return (
    <svg viewBox="0 0 12 20" width="10" height="16" aria-hidden="true" focusable="false">
      <path d="m10 3-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The conversation's place where the address names a person: the head with
 * room for their name, and the field at the foot. A phone shows it alone, so
 * the head's keys there, whose words are known, stand in it from the start.
 */
export function ConversationWaiting() {
  return (
    <div className={styles.conversation}>
      <div className={styles.head} data-placeholder-box="chat-person">
        <div className={styles.headRow}>
          <span className={`${styles.textKey} ${styles.peopleKey}`}><BackMark />{words.PEOPLE}</span>
          <div className={styles.personName}><PlaceholderLine width="9em" /></div>
          <span className={`${styles.textKey} ${styles.moreKey}`}>{words.MORE}</span>
        </div>
        <p className={styles.quiet}><PlaceholderLine width="min(22em, 100%)" /></p>
        <p className={styles.quiet}><PlaceholderLine width="14em" /></p>
      </div>
      <div className={own.messages} />
      <Placeholder className={own.field} />
    </div>
  );
}

/**
 * The people column under its heading. `example` holds the room of the
 * sentence on the example run, which a run of the visitor's has not;
 * `children` stand between the map and the list, as the three people to
 * start with do on a phone.
 */
export function PeopleWaiting({ example = true, children }: { example?: boolean; children?: ReactNode }) {
  return (
    <>
      <p className={styles.quiet}><WordShape words={words.runLine('Mars Genesis', example, '6 turns, 2035 to 2075.')} /></p>
      {example && <p className={styles.exampleLine}><WordShape words={`${words.EXAMPLE_LINE} ${words.START_A_RUN} ${words.EXAMPLE_LINE_END}`} /></p>}
      <div className={styles.tabs} data-placeholder-box="chat-colonies">
        {COLONIES.map(({ leader, people }) => (
          <span key={leader} className={styles.tab}>
            <span className={styles.tabName}><WordShape words={leader} /></span>
            <span className={styles.tabCount}><WordShape words={words.peopleCount(people)} /></span>
          </span>
        ))}
      </div>
      <Placeholder box="chat-find" className={own.find} />
      <div className={styles.map} data-placeholder-box="chat-map"><Placeholder fill /></div>
      <p className={styles.mapLine}><WordShape words="Turn 6: 36 alive. A tile is a department, a ring a person." /></p>
      {children}
      <div className={styles.list} data-placeholder-box="chat-people">
        {DEPARTMENTS.map(department => (
          <div key={department.id} className={styles.department}>
            <div className={styles.departmentHead}><span className={styles.name}><WordShape words={department.name} /></span></div>
            {department.people.map(([name, line]) => (
              <div key={name} className={styles.row}>
                <span className={styles.rowWords}>
                  <span className={styles.name}><WordShape words={name} /></span>
                  <span className={styles.quiet}><WordShape words={line} /></span>
                </span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * Chat's placeholder: the whole tab. `view` is what the tab opens on, which a
 * phone shows alone in its one column: the people, with three of them to
 * start with, or the conversation with the person the address names.
 */
export function ChatPlaceholder({ view = 'people' }: { view?: 'people' | 'conversation' }) {
  return (
    <div className={own.page} data-chat-place="page">
      <div className={styles.layout} data-view={view}>
        <div className={styles.people}>
          <h2 className={styles.heading}>{words.HEADING}</h2>
          <PeopleWaiting>{view === 'people' && <div className={own.onPhone}><FirstWaiting /></div>}</PeopleWaiting>
        </div>
        <div className={styles.place}>{view === 'people' ? <FirstWaiting /> : <div className={own.fill}><ConversationWaiting /></div>}</div>
      </div>
    </div>
  );
}
