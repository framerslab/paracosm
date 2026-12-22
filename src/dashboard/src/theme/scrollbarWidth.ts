/**
 * The width a scrollbar takes from a panel that scrolls, set on the root as
 * --scrollbar-w: the page frame's right inset under a scrollbar,
 * --page-inset-end (assets/site-header.css), gives it back, so a panel's
 * content ends where the header's row does on a desktop that draws classic
 * scrollbars. Overlay scrollbars take no width, so it is 0px on a phone and
 * on a desktop that draws them.
 *
 * --scrollbar-gutter, which the panels that scroll take as their
 * scrollbar-gutter, is stable where a scrollbar takes width and auto where
 * none does: a browser that hides its scrollbars may keep a stable gutter
 * as wide as a classic scrollbar all the same.
 *
 * The probe scrolls as every panel does: thin, as tokens.css draws every
 * scrollbar. A browser that keeps no stable gutter (scrollbar-gutter) gets
 * 0px, so a panel there keeps the frame's inset whether its scrollbar shows
 * or not. The probe stays on the page, out of sight, and the width is
 * measured again whenever the probe's inner width changes: a page zoom
 * changes a scrollbar's width in CSS pixels, and a desktop can switch
 * between overlay and classic scrollbars while the page is open (a mouse
 * plugged in, or the system's setting changed).
 */
const PROBE_STYLE = 'position:fixed;top:0;left:-200px;width:100px;height:100px;overflow-y:scroll;scrollbar-width:thin;visibility:hidden;pointer-events:none';

/** The width the probe's scrollbar takes, or 0 where the browser keeps no stable gutter. */
function probeWidth(probe: HTMLElement): number {
  const view = probe.ownerDocument.defaultView;
  if (!view?.CSS?.supports('scrollbar-gutter', 'stable')) return 0;
  return Math.max(0, probe.offsetWidth - probe.clientWidth);
}

/**
 * Sets --scrollbar-w and --scrollbar-gutter on the root now and whenever a
 * scrollbar's width changes; returns what stops it.
 */
export function keepScrollbarWidth(view: Window = window): () => void {
  const doc = view.document;
  const root = doc.documentElement;
  const probe = doc.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = PROBE_STYLE;
  doc.body.appendChild(probe);
  const set = () => {
    const measured = probeWidth(probe);
    const width = `${measured}px`;
    const gutter = measured > 0 ? 'stable' : 'auto';
    if (root.style.getPropertyValue('--scrollbar-w') !== width) root.style.setProperty('--scrollbar-w', width);
    if (root.style.getPropertyValue('--scrollbar-gutter') !== gutter) root.style.setProperty('--scrollbar-gutter', gutter);
  };
  set();
  // The probe's inner width changes with its scrollbar's: a zoom, or a switch between overlay and classic scrollbars.
  const observer = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(set) : null;
  observer?.observe(probe);
  view.addEventListener('resize', set);
  return () => {
    observer?.disconnect();
    view.removeEventListener('resize', set);
    probe.remove();
  };
}
