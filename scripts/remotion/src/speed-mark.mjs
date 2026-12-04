/** Formats an accelerated playback rate for the caption badge and checker. */
export function speedMark(speed) {
  if (speed <= 1) return null;
  const rounded = Number(speed.toFixed(1));
  if (rounded > 1) return String(rounded);
  const precise = Number(speed.toFixed(2));
  return precise > 1 ? String(precise) : '>1';
}
