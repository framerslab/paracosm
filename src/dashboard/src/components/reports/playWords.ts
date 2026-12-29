import { TURN_STEP_MS } from '../../hooks/useRunPlayhead';

/** How long the whole run plays, as the key that plays it says: "Play the run, 36 seconds". */
export function playWords(turns: number, speed: number): string {
  const seconds = Math.round(turns * TURN_STEP_MS / speed / 1000);
  const minutes = Math.round(seconds / 60);
  return `Play the run, ${seconds <= 90 ? `${seconds} ${seconds === 1 ? 'second' : 'seconds'}` : `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`}`;
}
