/** Names the run view's fixture server and its spec share (run-view-server.ts). Importing this file starts nothing. */

/** The label each stored run is saved under, which GET /sessions answers as its scenario name. */
export const RUN_LABELS = {
  example: 'Mars Genesis',
  rejected: 'Mars Genesis · a rejected tool',
  leaders24: 'Mars Genesis · 24 leaders',
  leaders300: 'Mars Genesis · 300 leaders',
  single: 'Mars Genesis · one leader',
} as const;

/** The tool the judge turns down in the second run, and the reason its record holds. */
export const REJECTED_TOOL = 'perchlorate_response_priority';
export const REJECTED_REASON = 'The tool fails correctness: it returns a priority above 100 when the water reserve reads zero, which its own output schema does not allow.';
