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
 * or not. The width is measured again when the window resizes, as a page
 * zoom changes a scrollbar's width in CSS pixels.
 */
export function scrollbarWidth(doc: Document = document): number {
  const view = doc.defaultView;
  if (!view?.CSS?.supports('scrollbar-gutter', 'stable')) return 0;
  const probe = doc.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;top:0;left:0;width:100px;height:100px;overflow-y:scroll;scrollbar-width:thin;visibility:hidden;pointer-events:none';
  doc.body.appendChild(probe);
  const width = probe.offsetWidth - probe.clientWidth;
  probe.remove();
  return Math.max(0, width);
}

/** Sets --scrollbar-w and --scrollbar-gutter on the root now and whenever the window resizes; returns what stops it. */
export function keepScrollbarWidth(view: Window = window): () => void {
  const root = view.document.documentElement;
  const set = () => {
    const measured = scrollbarWidth(view.document);
    const width = `${measured}px`;
    const gutter = measured > 0 ? 'stable' : 'auto';
    if (root.style.getPropertyValue('--scrollbar-w') !== width) root.style.setProperty('--scrollbar-w', width);
    if (root.style.getPropertyValue('--scrollbar-gutter') !== gutter) root.style.setProperty('--scrollbar-gutter', gutter);
  };
  set();
  view.addEventListener('resize', set);
  return () => view.removeEventListener('resize', set);
}
