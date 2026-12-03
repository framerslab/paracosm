/** The saved-run links Run shows in the start band or on the latest run card. */
export function runReplayLink(page) {
  return page.getByRole('link', {
    name: /^(?:Watch our team’s run|Watch your last run again|Replay last run:)/,
  }).first();
}
