import { useLayoutEffect, useMemo, useRef } from 'react';
import { siteFootInnerHtml } from '../../../../server/site-footer-links.js';
import { hasConsentBar } from './useConsentControl';
import styles from './PageFoot.module.scss';

/**
 * The foot at the end of every tab: the one short foot of every page of the
 * site, written from the same source as the server's pages
 * (src/server/site-footer-links.ts) and styled by the same sheet
 * (assets/site-header.css, "the foot"), so its links are the same list in
 * the same order here as on the landing page and the docs.
 *
 * Where the server gave the page its consent bar, the foot's last item takes
 * the page's own Analytics choices control (index.html's #pcc-reopen, which
 * the consent script shows) while the foot is mounted, and gives it back to
 * its place in the page when it leaves.
 */
export function PageFoot() {
  const foot = useRef<HTMLElement | null>(null);
  const consentBar = hasConsentBar();
  // One string for the life of the page, so React leaves the markup, and the control moved into it, in place.
  const markup = useMemo(() => ({ __html: siteFootInnerHtml({ choices: consentBar ? 'slot' : 'none' }) }), [consentBar]);

  useLayoutEffect(() => {
    const slot = foot.current?.querySelector('[data-foot-choices]');
    const control = document.getElementById('pcc-reopen');
    const home = control?.parentElement;
    if (!slot || !control || !home) return undefined;
    slot.appendChild(control);
    return () => { home.appendChild(control); };
  }, [markup]);

  return (
    <footer
      ref={foot}
      className={`ft ${styles.foot}`}
      role="contentinfo"
      data-testid="page-foot"
      dangerouslySetInnerHTML={markup}
    />
  );
}
