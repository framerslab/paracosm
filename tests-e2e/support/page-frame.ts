/**
 * The page frame (issue #582): every page's content starts where the
 * header's home key starts and ends where its last key ends, the frame
 * tokens --page-max and --page-gutter of assets/site-header.css.
 *
 * `frameOf` reads, in the page, the edges of what the first screen draws
 * below the header: words, pictures, fields, edges and filled boxes. A box
 * that draws nothing (a wrapper) does not count, so a framed wrapper whose
 * words stand inset still reads as inset. A band across the whole window
 * (a bar's ground and its rule) does not count either, though what it holds
 * does, and a box that fills a scrolling area as wide as the window, up to
 * its scrollbar's gutter, is such a band. What a band draws itself, its own
 * words or a picture or field as wide as the window, is content: it is
 * measured inside the band's padding. An element's own words count where
 * they are drawn as well as its box, so words that overflow the box into
 * the gutter read as outside. A box that runs past the window's
 * edges is no band. What a scrolling row clips is measured as clipped. A box
 * that scrolls is measured to its scrollbar, which may stand in the gutter
 * beside the frame where the desktop draws classic scrollbars. The
 * header, the site's foot, the consent bar and anything fixed to the window
 * are left out.
 */
import type { Page } from '@playwright/test';

/** What the first screen draws, against the header's edges. */
export interface FrameEdges {
  /** The header's home key's left edge and its last key's right edge. */
  header: { left: number; right: number };
  /** The left-most and right-most edges of what the first screen draws below the header. */
  content: { left: number; right: number };
  /** What stands at the content's left and right edges. */
  first: string;
  last: string;
  /** What is drawn outside the header's edges, by a pixel or more: "tag.class left..right at y". */
  outside: string[];
}

/**
 * Runs in the page. Written without type annotations: it is sent to the
 * browser as its source.
 */
// The page-frame measure starts here.
function measureFrame(options) {
  // `scope`: measure only inside this element; `exclude`: leave out these elements and what they hold.
  const scope = options && options.scope ? document.querySelector(options.scope) : document.body;
  const exclude = options && options.exclude ? options.exclude : null;
  if (!scope) throw new Error('No element matches ' + options.scope + '.');
  const round = (value) => Math.round(value * 10) / 10;
  const home = document.querySelector('.sh-bar .sh-home');
  const row = document.querySelector('.sh-bar .sh-row');
  const bar = document.querySelector('.sh-bar');
  if (!home || !row || !bar) throw new Error('The page has no site header.');
  const keys = Array.from(row.querySelectorAll('a, button')).filter((key) => {
    const box = key.getBoundingClientRect();
    return box.width > 2 && box.height > 2 && getComputedStyle(key).visibility !== 'hidden';
  });
  const headerLeft = home.getBoundingClientRect().left;
  const headerRight = Math.max(...keys.map((key) => key.getBoundingClientRect().right));
  const top = bar.getBoundingClientRect().bottom;
  const bottom = window.innerHeight;
  const width = document.documentElement.clientWidth;
  const ground = getComputedStyle(document.body).backgroundColor;
  const transparent = (colour) => colour === 'transparent' || /rgba\(.*,\s*0\)$/.test(colour);
  const name = (el) => {
    const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + classes.map((c) => '.' + c).join('');
  };
  const REPLACED = new Set(['IMG', 'svg', 'CANVAS', 'VIDEO', 'INPUT', 'SELECT', 'TEXTAREA', 'IFRAME', 'PROGRESS', 'METER']);
  // Words, a picture or a field the element draws itself, as against its ground, edges and shadow.
  const ownContent = (el) => {
    if (REPLACED.has(el.tagName)) return el.tagName !== 'INPUT' || el.type !== 'hidden';
    for (const child of el.childNodes) if (child.nodeType === 3 && child.textContent.trim()) return true;
    return false;
  };
  // Where the element's own words are drawn: a word may overflow its box. An element that
  // clips what overflows it shows only the part inside it.
  const ownWordsReach = (el, style, outer) => {
    let reach = null;
    if (REPLACED.has(el.tagName)) return reach;
    const clipsOwn = style.overflowX !== 'visible';
    for (const child of el.childNodes) {
      if (child.nodeType !== 3 || !child.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(child);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width < 0.5 || rect.height < 0.5) continue;
        const left = clipsOwn ? Math.max(rect.left, outer.left) : rect.left;
        const right = clipsOwn ? Math.min(rect.right, outer.right) : rect.right;
        if (right - left < 0.5) continue;
        reach = reach ? { left: Math.min(reach.left, left), right: Math.max(reach.right, right) } : { left, right };
      }
    }
    return reach;
  };
  const draws = (el, style) => {
    if (ownContent(el)) return true;
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      if (parseFloat(style['border' + side + 'Width']) > 0 && style['border' + side + 'Style'] !== 'none'
        && style['border' + side + 'Style'] !== 'hidden' && !transparent(style['border' + side + 'Color'])) return true;
    }
    if (!transparent(style.backgroundColor) && style.backgroundColor !== ground) return true;
    if (style.backgroundImage !== 'none') return true;
    return style.boxShadow !== 'none';
  };
  // Each element's clip: its parent's, cut by the parent's box when the parent clips what overflows it.
  const clips = new Map();
  const clipOf = (el) => {
    const parent = el.parentElement;
    if (!parent || parent === document.documentElement) return { left: -Infinity, right: Infinity, top: -Infinity, bottom: Infinity };
    const known = clips.get(parent);
    if (known) return known;
    const above = clipOf(parent);
    const style = getComputedStyle(parent);
    let clip = above;
    if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
      const box = parent.getBoundingClientRect();
      clip = { left: Math.max(above.left, box.left), right: Math.min(above.right, box.right), top: Math.max(above.top, box.top), bottom: Math.min(above.bottom, box.bottom) };
    }
    clips.set(parent, clip);
    return clip;
  };
  // The inner box of the nearest ancestor that scrolls, with its scrollbar's gutter left out.
  const scrollAreaOf = (el) => {
    for (let parent = el.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      if (/(auto|scroll)/.test(style.overflowX) || /(auto|scroll)/.test(style.overflowY)) {
        const box = parent.getBoundingClientRect();
        return { left: box.left + parent.clientLeft, right: box.left + parent.clientLeft + parent.clientWidth };
      }
    }
    return null;
  };
  let left = Infinity;
  let right = -Infinity;
  let first = '';
  let last = '';
  const outside = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      const el = node;
      if (el.matches('.sh-bar, .sh-skip, footer.ft, script, style, template, noscript, dialog:not([open])')) return NodeFilter.FILTER_REJECT;
      if (exclude && el.matches(exclude)) return NodeFilter.FILTER_REJECT;
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.position === 'fixed' || style.opacity === '0') return NodeFilter.FILTER_REJECT;
      if (el.closest('svg') && el.tagName !== 'svg') return NodeFilter.FILTER_REJECT;
      if (el.tagName === 'svg' && el.parentElement?.closest('svg')) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node;
    const style = getComputedStyle(el);
    if (style.visibility === 'hidden' || !draws(el, style)) continue;
    const outer = el.getBoundingClientRect();
    // A band exactly across the window: its ground and its rules are the band's, not the page's
    // content. So is a box that fills a scrolling area as wide as the window, a scrollbar's gutter
    // stopping it short of the right edge. What the band draws itself, its own words or a
    // picture or field that wide, is content, measured inside the band's padding. A box that
    // runs past the window's edges is no band: it is drawn outside the frame.
    const area = Math.abs(outer.left) <= 0.5 ? scrollAreaOf(el) : null;
    const band = (Math.abs(outer.left) <= 0.5 && Math.abs(outer.right - width) <= 0.5)
      || (area !== null && Math.abs(area.left) <= 0.5 && width - area.right <= 20 && Math.abs(outer.right - area.right) <= 0.5);
    if (band && !ownContent(el)) continue;
    const box = band
      ? {
        left: outer.left + el.clientLeft + parseFloat(style.paddingLeft),
        right: outer.left + el.clientLeft + (el.clientWidth || outer.width) - parseFloat(style.paddingRight),
        top: outer.top,
        bottom: outer.bottom,
      }
      : { left: outer.left, right: outer.right, top: outer.top, bottom: outer.bottom };
    // A box that scrolls is measured to its scrollbar: on a desktop that draws classic
    // scrollbars, a panel's scrollbar may stand in the gutter beside the frame.
    if (!band && /(auto|scroll)/.test(style.overflowY) && el.clientWidth > 0) {
      const scrollbar = outer.width - el.clientLeft - el.clientWidth - parseFloat(style.borderRightWidth);
      if (scrollbar > 0.5 && scrollbar < 40) box.right = Math.min(box.right, outer.right - scrollbar);
    }
    const words = ownWordsReach(el, style, outer);
    if (words) {
      box.left = Math.min(box.left, words.left);
      box.right = Math.max(box.right, words.right);
    }
    const clip = clipOf(el);
    const shown = { left: Math.max(box.left, clip.left), right: Math.min(box.right, clip.right), top: Math.max(box.top, clip.top), bottom: Math.min(box.bottom, clip.bottom) };
    if (shown.right - shown.left <= 2 || shown.bottom - shown.top <= 2) continue;
    if (shown.bottom <= top + 1 || shown.top >= bottom) continue;
    if (shown.left < left) { left = shown.left; first = name(el); }
    if (shown.right > right) { right = shown.right; last = name(el); }
    if (shown.left < headerLeft - 1 || shown.right > headerRight + 1) {
      outside.push(name(el) + ' ' + Math.round(shown.left) + '..' + Math.round(shown.right) + ' at y ' + Math.round(shown.top));
    }
  }
  return {
    header: { left: round(headerLeft), right: round(headerRight) },
    content: { left: round(left), right: round(right) },
    first,
    last,
    outside: outside.slice(0, 20),
  };
}
// The page-frame measure ends here.

/** Where `frameOf` measures: inside `scope` only, leaving out what matches `exclude`. */
export interface FrameScope {
  scope?: string;
  exclude?: string;
}

/** The edges of what the page's first screen draws, against the header's. */
export async function frameOf(page: Page, options: FrameScope = {}): Promise<FrameEdges> {
  return page.evaluate(measureFrame as (options: FrameScope) => FrameEdges, options);
}

/** One line a failure prints: the page, its edges and what stands outside the frame. */
export function frameWords(label: string, edges: FrameEdges): string {
  return `${label}: header ${edges.header.left}..${edges.header.right}, content ${edges.content.left} (${edges.first})..${edges.content.right} (${edges.last})`
    + (edges.outside.length ? `; outside the frame: ${edges.outside.join('; ')}` : '');
}
