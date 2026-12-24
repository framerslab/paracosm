/**
 * A leader's card turned into its form, in place: name, title, colony, the
 * profile the scores can start from, the six scores as figures over Run's own
 * bars, and the orders. Each part holds from the moment it is typed, so Done
 * only closes the form. Put back gives the leader of that place as it was
 * before the visitor changed it.
 *
 * A run tells its leaders apart by name, so an empty name or another leader's
 * is refused beside the field, which keeps the last good one.
 *
 * @module paracosm/dashboard/quickstart/first-screen/LeaderForm
 */
import { useEffect, useId, useRef, useState } from 'react';
import { WarningGlyph } from './marks';
import { LEADER_PROFILES } from './leaderProfiles';
import { editedLeader, type PlacedLeader, type RunLeader } from './runLeaders';
import { ScoreBar, TRAIT_ORDER, readScores, traitShown, type HexacoTrait } from './ScoreRows';
import { steppedTrait, traitWrite } from './scoreField';
import {
  DONE,
  FREE_ORDER_CHARS,
  LEADER_FORM,
  PUT_BACK,
  TRAIT_NAMES,
  doneWithLeader,
  editingLeader,
  orderCount,
  putBackLeader,
} from './words';
import styles from './LeaderForm.module.scss';

/** What the form shows and whom it tells: the page keeps the leaders (LeaderPair.tsx). */
export interface LeaderFormProps {
  placed: PlacedLeader;
  /** The names this one may not take: the other leaders', and the ones Put back gives them. */
  others: readonly string[];
  /** What the scenario calls a colony, and this place's own name for one. */
  place: { label: string; unit: string };
  /** Whether a free run plays this leader, whose orders it cuts. */
  free: boolean;
  onLeader: (leader: RunLeader) => void;
  onPutBack: () => void;
  onDone: () => void;
}

/** One labelled text field of the form. */
function Text({ label, value, wrong, onText, onLeave, focus }: {
  label: string;
  value: string;
  /** Why the text cannot be kept. */
  wrong?: string;
  onText: (text: string) => void;
  onLeave?: () => void;
  focus?: boolean;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) input.current?.focus(); }, []);
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <input ref={input} id={id} type="text" autoComplete="off" className={styles.input} value={value} aria-invalid={wrong !== undefined || undefined}
        aria-describedby={wrong === undefined ? undefined : `${id}-wrong`} onChange={event => onText(event.target.value)} onBlur={onLeave} />
      {wrong !== undefined && (
        <p id={`${id}-wrong`} className={styles.wrong} role="status"><WarningGlyph className={styles.glyph} /><span>{wrong}</span></p>
      )}
    </div>
  );
}

/** One score: its name and figure over its bar. Up and Down move it by 0.05. */
function Score({ trait, name, value, onScore }: { trait: HexacoTrait; name: string; value?: number; onScore: (value: number | undefined) => void }) {
  const id = useId();
  /** The text being typed, with the score held before it. */
  const [typing, setTyping] = useState<{ text: string; before?: number } | null>(null);
  const write = typing === null ? null : traitWrite(typing.text);
  const wrong = write !== null && write !== 'clear' && write.figure > 1;
  return (
    <div className={styles.score} data-score={trait}>
      <label htmlFor={id} className={styles.scoreName}>{traitShown(trait)}</label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        aria-label={`${TRAIT_NAMES[trait]}, ${name}`}
        className={styles.scoreInput}
        value={typing?.text ?? (value === undefined ? '' : value.toFixed(2))}
        aria-invalid={wrong || undefined}
        aria-describedby={wrong ? `${id}-wrong` : undefined}
        onChange={(event) => {
          const raw = event.target.value.trim();
          if (!/^\d*\.?\d*$/.test(raw)) return;
          const before = typing ? typing.before : value;
          setTyping({ text: raw, before });
          const next = traitWrite(raw);
          // A refused score gives back the one before it, not what was typed on the way: 1.2 passes through 1.
          onScore(next !== null && next !== 'clear' && next.figure <= 1 ? next.figure : before);
        }}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
          event.preventDefault();
          setTyping(null);
          onScore(steppedTrait(value ?? 0.5, event.key === 'ArrowUp' ? 1 : -1));
        }}
        onBlur={() => setTyping(null)}
      />
      <ScoreBar score={value} />
      {wrong && <p id={`${id}-wrong`} className={styles.wrong} role="status"><WarningGlyph className={styles.glyph} /><span>{LEADER_FORM.scoreRange(TRAIT_NAMES[trait])}</span></p>}
    </div>
  );
}

/** One leader's fields, with Done and, once changed, Put back. */
export function LeaderForm({ placed: { leader, changed }, others, place, free, onLeader, onPutBack, onDone }: LeaderFormProps) {
  const ordersId = useId();
  const profileId = useId();
  const root = useRef<HTMLDivElement>(null);
  /** The name's text while the run cannot take it, and the name held when the typing began. */
  const [name, setName] = useState<string | null>(null);
  const nameBefore = useRef<string | null>(null);
  const change = (part: Partial<RunLeader>) => onLeader(editedLeader(leader, part));
  const scores = readScores(leader.hexaco);
  const orders = leader.instructions ?? '';
  const wrongName = name === null ? undefined : name.trim() === '' ? LEADER_FORM.noName : LEADER_FORM.nameTaken;
  return (
    <div ref={root} className={styles.form} role="group" aria-label={editingLeader(leader.name)} data-testid="leader-form">
      <div className={styles.parts}>
      <div className={styles.names}>
        <Text
          label={LEADER_FORM.name}
          value={name ?? leader.name}
          wrong={wrongName}
          focus
          onText={(text) => {
            const taken = others.some(other => other.trim().toLowerCase() === text.trim().toLowerCase());
            nameBefore.current ??= leader.name;
            const refused = text.trim() === '' || taken;
            setName(refused ? text : null);
            // A refused name gives back the one before it, not the letters typed on the way.
            change({ name: refused ? nameBefore.current : text });
          }}
          onLeave={() => {
            setName(null);
            nameBefore.current = null;
          }}
        />
        <Text label={LEADER_FORM.title} value={leader.archetype ?? ''} onText={archetype => change({ archetype })} />
        <Text label={place.label} value={leader.unit ?? place.unit} onText={unit => change({ unit })} />
      </div>
      <div className={styles.left}>
        <div className={styles.field}>
          <label htmlFor={profileId} className={styles.label}>{LEADER_FORM.startFrom}</label>
          <select
            id={profileId}
            className={`pc-select ${styles.input}`}
            value=""
            onChange={(event) => {
              const profile = LEADER_PROFILES.find(({ id }) => id === event.target.value);
              if (profile) change({ hexaco: { ...profile.hexaco } });
            }}
          >
            <option value="" disabled>{LEADER_FORM.chooseProfile}</option>
            {LEADER_PROFILES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        {/* A leader on another trait model has none of the six until a profile gives them. */}
        {scores && TRAIT_ORDER.map(trait => (
          <Score key={trait} trait={trait} name={leader.name} value={scores[trait]}
            onScore={(value) => {
              const { [trait]: _was, ...others } = leader.hexaco;
              change({ hexaco: value === undefined ? others : { ...leader.hexaco, [trait]: value } });
            }} />
        ))}
      </div>
      <div className={styles.field}>
        <label htmlFor={ordersId} className={styles.label}>{LEADER_FORM.orders}</label>
        <textarea
          id={ordersId}
          rows={7}
          className={styles.textarea}
          value={orders}
          // A free run cuts longer orders. Orders written for a run of the visitor's own stay whole here.
          maxLength={free ? Math.max(FREE_ORDER_CHARS, orders.length) : undefined}
          aria-describedby={`${ordersId}-note`}
          onChange={event => change({ instructions: event.target.value })}
        />
        <p id={`${ordersId}-note`} className={styles.note}>{free ? orderCount(orders.length) : LEADER_FORM.noOrders}</p>
      </div>
      <div className={styles.keys} data-row="leader form keys">
        <button type="button" className={styles.key} aria-label={doneWithLeader(leader.name)} onClick={onDone}>{DONE}</button>
        {changed && (
          <button type="button" className={styles.key} aria-label={putBackLeader(leader.name)}
            onClick={() => {
              setName(null);
              nameBefore.current = null;
              onPutBack();
              // This button goes with the change: the focus stays in the form.
              root.current?.querySelector('input')?.focus();
            }}
          >
            {PUT_BACK}
          </button>
        )}
      </div>
      </div>
    </div>
  );
}
