/**
 * How a turn says the time it stands at: the scenario's own unit and the
 * time, beside the turn's number ("Turn 1 · Year 2043"). A scenario that
 * counts its time by the turn says the number once ("Turn 2").
 *
 * @module paracosm/dashboard/shared/turnTime
 */

/** What an artifact's time unit says when its scenario named none (`artifactTimeUnit` in the runtime). */
const UNNAMED_UNIT = 'time';

/** A time in its unit, "Year 2043"; the bare number where the scenario names no unit. */
export function timeInUnit(time: number, unit: string | undefined): string {
  const word = unit?.trim();
  return word && word !== UNNAMED_UNIT ? `${word.charAt(0).toUpperCase()}${word.slice(1)} ${time}` : String(time);
}

/**
 * The time a turn stands at, to read beside its number.
 *
 * @param turn The turn's number, from 1.
 * @param time The turn's time as the run recorded it.
 * @param unit The scenario's word for one step of time (`labels.timeUnitNoun`, or an artifact's `trajectory.timeUnit.singular`).
 * @returns "Year 2043", or undefined where the run recorded none or the time is the turn's own number.
 */
export function turnTime(turn: number, time: number | undefined, unit: string | undefined): string | undefined {
  return time === undefined || time === turn ? undefined : timeInUnit(time, unit);
}
