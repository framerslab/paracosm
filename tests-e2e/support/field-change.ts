import type { Locator, Page } from '@playwright/test';

/**
 * How much of a colony's field changes between two moments of a playing turn,
 * read from pictures of it as a visitor sees it: its tiles, its people and
 * anything else drawn on it, whether a canvas or the page draws them.
 *
 * A point counts as changed when its grey level moves by more than
 * GREY_MOVED of 255 (about 8%), so a field that is still reads as still
 * whatever its edges anti-alias to. A field has changed when more than
 * FIELD_CHANGED of its points have: about one tile of a 1,440 px field.
 */
export const GREY_MOVED = 20;
export const FIELD_CHANGED = 0.005;

/** A part of the page as grey levels, every fourth pixel each way, read from a picture of it taken as it stands. */
export async function greysOf(page: Page, part: Locator): Promise<number[]> {
  const picture = (await part.screenshot({ animations: 'allow', scale: 'css' })).toString('base64');
  return page.evaluate(async png => {
    const image = new Image();
    image.src = `data:image/png;base64,${png}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const greys: number[] = [];
    for (let y = 0; y < canvas.height; y += 4) {
      for (let x = 0; x < canvas.width; x += 4) {
        const at = 4 * (y * canvas.width + x);
        greys.push(Math.round(0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]));
      }
    }
    return greys;
  }, picture);
}

/** The share of points whose grey level moved by more than GREY_MOVED between two readings of one part. */
export function changedShare(before: readonly number[], after: readonly number[]): number {
  let moved = 0;
  for (let at = 0; at < before.length; at += 1) if (Math.abs(before[at] - (after[at] ?? before[at])) > GREY_MOVED) moved += 1;
  return moved / Math.max(1, before.length);
}

/** Waits until `ms` after `start` on the page's own clock (performance.now). */
export function intoTurn(page: Page, start: number, ms: number): Promise<unknown> {
  return page.waitForFunction(([from, wait]) => performance.now() >= from + wait, [start, ms] as const, { polling: 'raf' });
}
