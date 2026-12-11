/**
 * The digital twin API page's clip (feature 3 of
 * docs/design/digital-twin-page-2026-12-08/FEATURES.md): the docs' worked
 * example, Dana Okafor and a three-step setup, run in the live demo's Digital
 * twin tab. scripts/remotion/record-twin-clip.mjs records it on a
 * maintainer's machine, and its files are kept in assets/demo/ and served under /demo/: the silent
 * clip with its captions burned in, in H.264 and in VP9, its poster, and the
 * same captions as a WebVTT track. The npm package ships the poster and the
 * track; a server installed from it sends the clip's addresses to the hosted
 * copy.
 *
 * @module paracosm/server/digital-twin-clip
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** The clip's files in assets/demo/. */
export const TWIN_CLIP_FILES = Object.freeze({
  video: 'digital-twin-first-week.mp4',
  webm: 'digital-twin-first-week.webm',
  poster: 'digital-twin-first-week-poster.jpg',
  captions: 'digital-twin-first-week.vtt',
});

/** The clip as the page draws it. */
export interface TwinClip {
  /** The poster's address: the result of the run the clip shows. */
  poster: string;
  /**
   * The clip's and its track's addresses, or null when the build holds the
   * poster alone: the page then shows the poster as a plain picture with its
   * caption and no player.
   */
  video: { src: string; webm: string; captions: string } | null;
  /** The clip's caption lines, in order, as its track gives them. */
  lines: string[];
}

/**
 * The text of each cue of a WebVTT file, in order, its lines joined by a
 * space. The header, cue ids, timings and notes are left out.
 */
export function captionLines(vtt: string): string[] {
  const blocks = vtt.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  const lines: string[] = [];
  for (const block of blocks) {
    const rows = block.split('\n').map((row) => row.trim()).filter(Boolean);
    const timing = rows.findIndex((row) => row.includes('-->'));
    if (timing === -1) continue;
    const text = cueText(rows.slice(timing + 1).join(' '));
    if (text) lines.push(text);
  }
  return lines;
}

/**
 * A cue's words with its WebVTT tags (`<v Name>`, `<i>`, `<c.x>`, timestamps)
 * taken out. Tags are removed until none is left, so a tag hidden inside
 * another cannot rebuild one, and any angle bracket that remains goes too.
 */
function cueText(cue: string): string {
  let text = cue;
  for (let before = ''; before !== text; ) {
    before = text;
    text = text.replace(/<[^<>]*>/g, '');
  }
  return text.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * The clip the build holds in `demoDir` (assets/demo/), or null when it holds
 * no poster. A poster with no track is the empty state.
 */
export function readTwinClip(demoDir: string): TwinClip | null {
  const has = (file: string) => existsSync(join(demoDir, file));
  if (!has(TWIN_CLIP_FILES.poster)) return null;
  const poster = `/demo/${TWIN_CLIP_FILES.poster}`;
  if (!has(TWIN_CLIP_FILES.captions)) return { poster, video: null, lines: [] };
  const lines = captionLines(readFileSync(join(demoDir, TWIN_CLIP_FILES.captions), 'utf-8'));
  return {
    poster,
    video: { src: `/demo/${TWIN_CLIP_FILES.video}`, webm: `/demo/${TWIN_CLIP_FILES.webm}`, captions: `/demo/${TWIN_CLIP_FILES.captions}` },
    lines,
  };
}
