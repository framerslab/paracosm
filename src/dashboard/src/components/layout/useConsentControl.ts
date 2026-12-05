/** Whether the server supplied the consent bar for this page. */
export function hasConsentBar(): boolean {
  return typeof document !== 'undefined' && document.getElementById('paracosm-consent-config') !== null;
}
