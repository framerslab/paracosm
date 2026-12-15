import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), 'utf8');
}

test('mobile contracts: RunTable draws each run as three lines in the list, the layout of a phone and of the list beside an open run', () => {
  const component = read('./components/library/RunTable.tsx');
  const styles = read('./components/library/RunTable.module.scss');
  const tab = read('./components/library/LibraryTab.tsx');
  const tabStyles = read('./components/library/LibraryTab.module.scss');

  assert.ok(component.includes('className={styles.wrapper}') || component.includes('[styles.wrapper'), 'RunTable has its wrapper');
  assert.match(tabStyles, /container:\s*library\s*\/\s*inline-size/, 'the tab is the size container the list follows');
  assert.match(styles, /@container library \(max-width:\s*599px\)/, 'RunTable has the phone width, under 600 px of the tab');
  assert.match(styles, /\.table\[data-layout='list'\]/, 'the list draws its runs as rows of lines');
  assert.match(styles, /grid-template-areas:/, 'a run lays its words out as three lines');
  assert.match(styles, /min-height:\s*96px/, 'a run of the list is 96 px tall at least');
  assert.match(tab, /view === 'table' && !beside && !phone \? 'table' : 'list'/, 'a phone and the list beside an open run take the list layout');
});

test('mobile contracts: viz drawers become phone-safe panels', () => {
  const gridSettings = read('./components/viz/grid/GridSettingsDrawer.module.scss');
  const roster = read('./components/viz/grid/RosterDrawer.module.scss');

  assert.match(gridSettings, /@media\s*\(max-width:\s*600px\)/, 'settings drawer has phone breakpoint');
  assert.match(gridSettings, /bottom:\s*0/, 'settings drawer docks to bottom on phones');
  assert.match(gridSettings, /max-height:\s*min\(70dvh,\s*520px\)/, 'settings drawer uses dynamic viewport height');

  assert.match(roster, /@media\s*\(max-width:\s*600px\)/, 'roster drawer has phone breakpoint');
  assert.match(roster, /bottom:\s*0/, 'roster drawer docks to bottom on phones');
  assert.match(roster, /max-height:\s*min\(72dvh,\s*560px\)/, 'roster drawer uses dynamic viewport height');
});

test('mobile contracts: app shell uses dynamic viewport units for phone browser chrome', () => {
  const app = read('./App.module.scss');
  const tokens = read('./theme/tokens.css');

  assert.match(app, /height:\s*100dvh/, 'app shell height tracks the dynamic viewport');
  assert.match(app, /min-height:\s*100dvh/, 'error fallback uses dynamic viewport height');
  assert.match(tokens, /min-height:\s*100dvh/, 'body has dynamic viewport min-height');
  assert.match(tokens, /translateY\(100dvh\)/, 'scanline animation uses dynamic viewport height');
});

test('mobile contracts: topbar logo references served assets', () => {
  const topbar = read('./components/layout/TopBar.tsx');

  assert.ok(!topbar.includes('/brand/icons/'), 'TopBar must not reference missing /brand/icons assets');
  // The mark is drawn in the header's own markup, the one header every page renders.
  assert.ok(topbar.includes('siteHeaderHtml'), 'TopBar renders the one header of every page');
});

test('mobile contracts: quickstart loaded scenario panel cannot exceed phone width', () => {
  const briefCompiler = read('./components/quickstart/BriefCompiler.module.scss');
  const loadedCta = read('./components/quickstart/LoadedScenarioCTA.module.scss');

  assert.match(briefCompiler, /inline-size:\s*100%/, 'brief field fits its column');
  assert.match(briefCompiler, /min-inline-size:\s*0/, 'brief column can shrink on phones');
  assert.match(loadedCta, /min-width:\s*0/, 'loaded CTA can shrink inside the seed panel');
  assert.match(loadedCta, /overflow-wrap:\s*anywhere/, 'loaded CTA text can wrap on phones');
  assert.match(loadedCta, /\.runButtonCompact/, 'loaded CTA has a short phone label');
  assert.match(loadedCta, /\.runButtonFull/, 'loaded CTA keeps the full desktop label');
  assert.match(loadedCta, /@media\s*\(max-width:\s*480px\)/, 'loaded CTA has a phone-specific density breakpoint');
});
