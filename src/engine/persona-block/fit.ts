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

/** A block under its cap. */
export interface FittedBlock {
  block: string;
  /** The fields whose lines had no room, the last to be dropped first. */
  leftOut: string[];
}

/** The lines of one field. They print together or not at all. */
interface FieldLines {
  field: string;
  /** What the left-out line calls the field. */
  words: string;
  /** Characters the lines take, a line break each. */
  cost: number;
}

/** The droppable lines by field, the last to be dropped first. */
function linesByField(sections: readonly PersonaBlockSection[], dropOrder: readonly string[]): FieldLines[] {
  const byField = new Map<string, PersonaBlockLine[]>();
  for (const section of sections) {
    for (const line of section.lines) byField.set(line.field, [...(byField.get(line.field) ?? []), line]);
  }
  return [...new Set([...dropOrder].reverse())].flatMap((field) => {
    const lines = byField.get(field);
    if (!lines) return [];
    return [{
      field,
      words: [...new Set(lines.map((line) => line.words))].join(', '),
      cost: lines.reduce((sum, line) => sum + line.text.length + 1, 0),
    }];
  });
}

/** The block with the lines of the fields in `include`, and a line naming `leftOut` when it holds any. */
function assemble(
  sections: readonly PersonaBlockSection[],
  frame: BlockFrame,
  include: ReadonlySet<string>,
  leftOut: readonly FieldLines[],
): string {
  const out: string[] = [frame.fence, frame.note];
  for (const section of sections) {
    out.push(section.heading, ...section.fixed);
    for (const line of section.lines) if (include.has(line.field)) out.push(line.text);
  }
  if (leftOut.length > 0) out.push(`${LEFT_OUT}${leftOut.map(({ words }) => words).join(', ')}.`);
  if (frame.closing) out.push(frame.closing);
  out.push(`END OF ${frame.fence}`);
  return out.join('\n');
}

/**
 * The block, whole when it fits the cap. Otherwise the fields take the room
 * from the last of the drop order to the first: each prints whole when it
 * fits in what is left and is named in one left-out line when it does not.
 * So a field is never left out to make room for one that comes before it in
 * the drop order. Lines that share a field count as one.
 *
 * @throws RangeError when the lines that always print exceed the cap alone.
 */
export function fitBlock(sections: readonly PersonaBlockSection[], frame: BlockFrame): FittedBlock {
  const listed = new Set(frame.dropOrder);
  const whole = assemble(sections, frame, listed, []);
  if (whole.length <= frame.cap) return { block: whole, leftOut: [] };

  const present = linesByField(sections, frame.dropOrder);
  // Room for the droppable lines once the lines that always print and a
  // left-out line naming every droppable line present are counted.
  let room = frame.cap - assemble(sections, frame, new Set(), present).length;
  const include = new Set<string>();
  for (const { field, cost } of present) {
    if (cost <= room) {
      include.add(field);
      room -= cost;
    }
  }
  const leftOut = present.filter(({ field }) => !include.has(field));
  const block = assemble(sections, frame, include, leftOut);
  if (!(block.length <= frame.cap)) {
    throw new RangeError(
      `persona block: the lines that always print take ${block.length} characters, over the cap of ${frame.cap}`,
    );
  }
  return { block, leftOut: leftOut.map(({ field }) => field) };
}
