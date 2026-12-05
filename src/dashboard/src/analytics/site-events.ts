import { sendEvent } from './send.js';

const config = document.getElementById('paracosm-consent-config');
const { missingKind } = JSON.parse(config?.textContent ?? '{}') as { missingKind?: unknown };

if (missingKind === 'page' || missingKind === 'docs') {
  const kind = missingKind;
  const consent = window as Window & { paracosmConsent?: { allows?: (purpose: 'count') => unknown } };
  const send = () => {
    if (consent.paracosmConsent?.allows?.('count') !== true) return;
    window.removeEventListener('paracosm:consent-applied', send);
    sendEvent('page_404', { kind });
  };
  window.addEventListener('paracosm:consent-applied', send);
  send();
}
