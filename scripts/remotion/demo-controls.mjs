/** The saved-run links Run shows in the start band or on the latest run card, and the one Watch offers when a press's run cannot start. */
export function runReplayLink(page) {
  return page.getByRole('link', {
    name: /^(?:Watch our team’s run|Watch your last run again|Replay last run:|Watch a saved run instead)/,
  }).first();
}

/** Opens the team's saved replay when linked, otherwise the replay offered on Run. */
export async function openDemoReplay(page, href) {
  if (href) {
    await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  } else {
    const here = new URL(page.url());
    if (here.searchParams.get('tab') === 'reports' && !(await runReplayLink(page).isVisible())) {
      await page.goto(new URL('/sim', here).href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    }
    await runReplayLink(page).click({ timeout: 4_000 });
  }
  await page.getByRole('slider', { name: 'Run line', exact: true }).waitFor({ state: 'visible', timeout: 60_000 });
}

/** Waits for live completion until the cap so the recorder can move on to Watch. */
export async function waitForRunCompletion(page, capMs) {
  if (capMs <= 0) return;
  const done = page.getByRole('status', { name: /^Simulation status: (Complete|Interrupted)\b/ });
  try {
    await done.first().waitFor({ state: 'visible', timeout: capMs });
  } catch (error) {
    if (error.name !== 'TimeoutError') throw error;
  }
}
