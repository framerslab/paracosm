import type { ActorAuthorship } from '../../../../engine/types.js';
import { useId } from 'react';
import { HexacoSlider } from './HexacoSlider';
import { TraitModelNotice } from './TraitModelNotice';
import { LEADER_PROFILES } from '../quickstart/first-screen/leaderProfiles';
import styles from './ActorConfig.module.scss';

export interface ActorFormData {
  name: string;
  archetype: string;
  unit: string;
  instructions?: string;
  description?: string;
  aiAuthorship?: ActorAuthorship;
  hexaco: Record<string, number>;
}

interface ActorConfigProps {
  label: string;
  sideColor: string;
  data: ActorFormData;
  onChange: (data: ActorFormData) => void;
}

const HEXACO_TRAITS = [
  { key: 'openness', label: 'Openness', short: 'O' },
  { key: 'conscientiousness', label: 'Conscientiousness', short: 'C' },
  { key: 'extraversion', label: 'Extraversion', short: 'E' },
  { key: 'agreeableness', label: 'Agreeableness', short: 'A' },
  { key: 'emotionality', label: 'Emotionality', short: 'Em' },
  { key: 'honestyHumility', label: 'Honesty-Humility', short: 'HH' },
];

export function ActorConfig({ label, sideColor, data, onChange }: ActorConfigProps) {
  // One id prefix per component instance so two ActorConfig components
  // on the same page (Commander A + Commander B) never collide.
  const idPrefix = useId();
  const nameId = `${idPrefix}-name`;
  const archetypeId = `${idPrefix}-archetype`;
  const unitId = `${idPrefix}-unit`;
  const instructionsId = `${idPrefix}-instructions`;
  const presetId = `${idPrefix}-preset`;

  const editAuthorship = (field: string) => {
    if (!data.aiAuthorship) return undefined;
    const fields = data.aiAuthorship.fields.filter(value => value !== field);
    return fields.length ? { ...data.aiAuthorship, fields } : undefined;
  };

  const update = (field: 'name' | 'archetype' | 'unit' | 'instructions', value: string) =>
    onChange({ ...data, [field]: value, aiAuthorship: data[field] === value ? data.aiAuthorship : editAuthorship(field) });

  const updateHexaco = (key: string, value: number) =>
    onChange({ ...data, hexaco: { ...data.hexaco, [key]: value }, aiAuthorship: editAuthorship('hexaco') });

  return (
    <div
      className={styles.root}
      style={{ ['--side-color' as string]: sideColor }}
    >
      <h3 className={styles.heading}>{label}</h3>
      <div className={`responsive-stack ${styles.fieldRow}`}>
        <div className={styles.field}>
          <label htmlFor={nameId} className={styles.label}>Name</label>
          <input id={nameId} value={data.name} onChange={e => update('name', e.target.value)} className={styles.input} />
        </div>
        <div className={styles.field}>
          <label htmlFor={archetypeId} className={styles.label}>Archetype</label>
          <input id={archetypeId} value={data.archetype} onChange={e => update('archetype', e.target.value)} className={styles.input} />
        </div>
        <div className={styles.field}>
          <label htmlFor={unitId} className={styles.label}>Unit</label>
          <input id={unitId} value={data.unit} onChange={e => update('unit', e.target.value)} className={styles.input} />
        </div>
      </div>
      <div className={styles.textareaBlock}>
        <label htmlFor={instructionsId} className={styles.label}>Instructions</label>
        <textarea
          id={instructionsId}
          value={data.instructions ?? ''}
          onChange={e => update('instructions', e.target.value)}
          rows={3}
          className={styles.textarea}
        />
      </div>
      <TraitModelNotice />
      {/* Personality Presets */}
      <div className={styles.presetRow}>
        <label htmlFor={presetId} className={styles.presetLabel}>Personality</label>
        <select
          id={presetId}
          className={`pc-select ${styles.presetSelect}`}
          onChange={e => {
            const p = LEADER_PROFILES.find(p => p.id === e.target.value);
            if (p) onChange({ ...data, hexaco: { ...p.hexaco }, aiAuthorship: editAuthorship('hexaco') });
          }}
          defaultValue=""
        >
          <option value="" disabled>Apply preset...</option>
          {LEADER_PROFILES.map(p => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </div>
      {/* HEXACO Sliders */}
      <div className={`responsive-grid-3 ${styles.hexacoGrid}`}>
        {HEXACO_TRAITS.map(t => (
          <HexacoSlider key={t.key} label={t.label} shortLabel={t.short} value={data.hexaco[t.key] ?? 0.5} onChange={v => updateHexaco(t.key, v)} sideColor={sideColor} />
        ))}
      </div>
    </div>
  );
}
