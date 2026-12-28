/**
 * Sections put together as one block of text that never exceeds its cap.
 *
 * @module paracosm/engine/persona-block/fit
 */

import type { PersonaBlockLine, PersonaBlockSection } from './read-subject.js';

const LEFT_OUT = '- Left out for length: ';

/** What goes around the sections, and how the block is brought under its cap. */
export interface BlockFrame {
  /** The block's first line. Its last is "END OF " and this. */
  fence: string;
  /** The line under the fence. */
  note: string;
  /** The line before the last. */
  closing?: string;
  /** Lines by field, the first to be dropped first. A line of a field not listed does not print. */
  dropOrder: readonly string[];
  /** The most characters the block may hold. */
  cap: number;
}

/** The block with the lines of the fields in `include`, and a line naming `leftOut` when it holds any. */
function assemble(
  sections: readonly PersonaBlockSection[],
  frame: BlockFrame,
  include: ReadonlySet<string>,
  leftOut: readonly PersonaBlockLine[],
): string {
  const out: string[] = [frame.fence, frame.note];
  for (const section of sections) {
    out.push(section.heading, ...section.fixed);
    for (const line of section.lines) if (include.has(line.field)) out.push(line.text);
  }
  if (leftOut.length > 0) out.push(`${LEFT_OUT}${leftOut.map((line) => line.words).join(', ')}.`);
  if (frame.closing) out.push(frame.closing);
  out.push(`END OF ${frame.fence}`);
  return out.join('\n');
}

/**
 * The block, whole when it fits the cap. Otherwise the fields take the room
 * from the last of the drop order to the first: each prints whole when it
 * fits in what is left and is named in one left-out line when it does not.
 * So a field is never left out to make room for one that comes before it in
 * the drop order.
 *
 * @throws RangeError when the lines that always print exceed the cap alone.
 */
export function fitBlock(sections: readonly PersonaBlockSection[], frame: BlockFrame): string {
  const listed = new Set(frame.dropOrder);
  const whole = assemble(sections, frame, listed, []);
  if (whole.length <= frame.cap) return whole;

  const byField = new Map<string, PersonaBlockLine>();
  for (const section of sections) for (const line of section.lines) byField.set(line.field, line);
  const keepOrder = new Set([...frame.dropOrder].reverse());
  const present: PersonaBlockLine[] = [];
  for (const field of keepOrder) {
    const line = byField.get(field);
    if (line) present.push(line);
  }
  // Room for the droppable lines once the lines that always print and a
  // left-out line naming every droppable line present are counted.
  let room = frame.cap - assemble(sections, frame, new Set(), present).length;
  const include = new Set<string>();
  for (const line of present) {
    const cost = line.text.length + 1;
    if (cost <= room) {
      include.add(line.field);
      room -= cost;
    }
  }
  const block = assemble(sections, frame, include, present.filter((line) => !include.has(line.field)));
  if (!(block.length <= frame.cap)) {
    throw new RangeError(
      `persona block: the lines that always print take ${block.length} characters, over the cap of ${frame.cap}`,
    );
  }
  return block;
}
