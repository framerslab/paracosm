// Live check for #632: on a finished run, Fork at a turn lists the run's leaders and Fork is on.
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
const H = 'https://paracosm.agentos.sh';
const KIND = process.env.KIND; // whatif | mars
const OUT = 'out'; mkdirSync(OUT, { recursive: true });
const result = { kind: KIND, steps: [] };
const log = (m) => { console.log(`[632] ${m}`); result.steps.push(m); };
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, colorScheme: 'dark' });
const shot = (n) => page.screenshot({ path: `${OUT}/${KIND}-${n}.png` }).catch(() => {});
const visible = (l, t = 1500) => l.first().waitFor({ state: 'visible', timeout: t }).then(() => true, () => false);
async function consent() {
  for (const name of ['Reject all', 'Decline']) {
    const k = page.getByRole('button', { name, exact: true });
    if (await visible(k, 1500)) await k.first().click().catch(() => {});
  }
}
async function openTab(label) {
  const nav = page.getByRole('navigation', { name: 'Sections', exact: true });
  await nav.waitFor({ state: 'visible', timeout: 20000 });
  const link = nav.getByRole('link', { name: label, exact: true });
  if (await visible(link, 1500)) { await link.first().click(); return; }
  await nav.getByRole('button', { name: /^more$/i }).first().click();
  await page.getByRole('menu', { name: 'Sections', exact: true }).getByRole('menuitem', { name: new RegExp(`^${label}\\b`, 'i') }).first().click();
}
try {
  if (KIND === 'whatif') {
    await page.goto(`${H}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await consent();
    const field = page.getByRole('textbox', { name: 'Your what-if' });
    await field.first().fill('What if a mid-sized river town floods for three days? The mayor must choose between evacuating the low streets at once or holding the levee with volunteers, while the water board keeps drinking water safe.');
    await page.getByRole('button', { name: 'Run this what-if', exact: true }).first().click();
    log('pressed Run this what-if');
  } else {
    await page.goto(`${H}/sim/scenario/mars-genesis?start=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await consent();
    log('opened Mars Genesis with start=1');
  }
  const line = page.getByRole('slider', { name: 'Run line', exact: true });
  const failed = page.locator('[data-testid="one-press-status"][data-stage="failed"]');
  const how = await Promise.race([
    line.first().waitFor({ state: 'visible', timeout: 240000 }).then(() => 'run', () => 'timeout'),
    failed.first().waitFor({ state: 'visible', timeout: 240000 }).then(() => 'failed', () => 'timeout'),
  ]);
  log(`run start: ${how}`); await shot('started');
  if (how !== 'run') throw new Error(`no run: ${how}; ${await failed.first().innerText().catch(() => '')}`);
  const done = page.getByRole('status', { name: /^Simulation status: (Complete|Interrupted)\b/ });
  await done.first().waitFor({ state: 'visible', timeout: 900000 });
  log(`finished: ${await done.first().getAttribute('aria-label')}`);
  result.url = page.url();
  const leaderNames = await page.getByRole('img', { name: /'s colony at turn \d+:/i }).evaluateAll(els => [...new Set(els.map(e => (e.getAttribute('aria-label') || '').split("'s colony")[0]))]);
  result.colonyLeaders = leaderNames; log(`colony leaders: ${JSON.stringify(leaderNames)}`);
  await openTab('Reports');
  await page.getByRole('navigation', { name: 'Report sections', exact: true }).first().waitFor({ state: 'visible', timeout: 30000 });
  const fork = page.getByRole('button', { name: /^Fork at / }).and(page.locator(':enabled'));
  if (!(await visible(fork, 15000))) throw new Error('no enabled Fork control');
  result.forkButton = await fork.first().innerText();
  await fork.first().scrollIntoViewIfNeeded(); await fork.first().click();
  const dialog = page.getByRole('dialog', { name: /^Fork at / });
  await dialog.waitFor({ state: 'visible', timeout: 10000 });
  const leader = dialog.getByRole('combobox', { name: 'Override leader', exact: true });
  result.options = await leader.locator('option').allInnerTexts();
  log(`options: ${JSON.stringify(result.options)}`);
  result.forkOn = [];
  const forkKey = dialog.getByRole('button', { name: 'Fork', exact: true });
  result.forkOnAtOpen = await forkKey.isEnabled();
  const opened = Date.now();
  while (!(await forkKey.isEnabled()) && Date.now() - opened < 10000) await page.waitForTimeout(100);
  result.forkOnAfterMs = Date.now() - opened;
  for (let i = 0; i < result.options.length; i++) {
    await leader.selectOption({ index: i });
    result.forkOn.push(await forkKey.isEnabled());
  }
  result.costLine = await dialog.getByText(/Estimated cost/).first().innerText().catch(() => null);
  log(`Fork on per option: ${JSON.stringify(result.forkOn)}`);
  await leader.selectOption({ index: 0 });
  await shot('fork-dialog');
  result.ok = true;
} catch (e) {
  result.error = String(e?.message || e); log(`ERROR ${result.error}`); await shot('error');
} finally {
  writeFileSync(`${OUT}/${KIND}.json`, JSON.stringify(result, null, 2));
  await browser.close();
}
