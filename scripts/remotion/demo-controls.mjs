/** The saved-run links Run shows in the start band or on the latest run card. */
export function runReplayLink(page) {
  return page.getByRole('link', {
    name: /^(?:Watch our team’s run|Watch your last run again|Replay last run:)/,
  }).first();
}

/** Opens the team's saved replay when linked, otherwise the replay offered on Run. */
export async function openDemoReplay(page, href) {
  if (href) {
    await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  } else {
    await runReplayLink(page).click({ timeout: 4_000 });
  }
  await page.getByRole('slider', { name: 'Run line', exact: true }).waitFor({ state: 'visible', timeout: 60_000 });
}
