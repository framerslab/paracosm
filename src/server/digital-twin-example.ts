/**
 * The worked example of a digital twin run, as the docs write it: the
 * request body and the 200 response of `POST /api/quickstart/simulate-intervention`
 * (docs/HTTP_API.md) and the TypeScript example that runs both arms
 * (README.md, "Digital twins: subjects and interventions"). The digital twin
 * API page (src/server/site-pages.ts) shows these strings in its code panes,
 * and scripts/check-doc-examples.ts type-checks the TypeScript example
 * against the package. tests/cli/server-app-digital-twin-page.test.ts holds
 * each one equal, character for character, to the block the docs carry, so
 * a change to the example is made here and in the docs together.
 *
 * The subject is Dana Okafor (`persona-dana`) and the intervention
 * "Three-step setup": a person and a product change, not a patient.
 */

/**
 * The turns a digital twin run takes when its request names none
 * (src/server/routes/quickstart.ts): the Digital twin tab's run, and the
 * figure the digital twin API page says beside its run key. A run on the
 * host's keys on the hosted demo takes the smaller of this and the demo's
 * turn cap.
 */
export const TWIN_RUN_TURNS = 2;

/** The request body of `POST /api/quickstart/simulate-intervention`, as docs/HTTP_API.md gives it. */
export const TWIN_REQUEST = `{
  "subject": {
    "id": "persona-dana",
    "name": "Dana Okafor",
    "profile": { "age": 31, "job": "shift nurse", "device": "phone" },
    "signals": [{ "label": "sessions a week", "value": 4 }],
    "markers": [{ "id": "new-to-tool", "value": true }]
  },
  "intervention": {
    "id": "three-step-setup",
    "name": "Three-step setup",
    "description": "First use asks three questions in place of twelve and offers a worked example.",
    "duration": { "value": 7, "unit": "days" },
    "adherenceProfile": { "expected": 0.9, "risks": ["skips the worked example"] }
  },
  "options": { "maxTurns": 2, "seed": 11, "costPreset": "economy" }
}`;

/** The route's 200 response, as docs/HTTP_API.md gives it. */
export const TWIN_RESPONSE = `{ "artifact": { "metadata": { "mode": "turn-loop" } }, "durationMs": 48211, "runKey": "a1b2c3d4", "visitorId": "..." }`;

/** The TypeScript example that runs the arm with the intervention and the control arm, as README.md gives it. */
export const TWIN_TYPESCRIPT = `import { DigitalTwin } from 'paracosm/digital-twin';
import { SubjectConfigSchema, InterventionConfigSchema } from 'paracosm/schema';

const twin = await DigitalTwin.fromJson(scenarioJson);

const subject = SubjectConfigSchema.parse({
  id: 'persona-dana',
  name: 'Dana Okafor',
  profile: { age: 31, job: 'shift nurse', device: 'phone', sessionMinutes: 10 },
  personality: {
    openness: 0.72, conscientiousness: 0.4, extraversion: 0.3,
    agreeableness: 0.66, emotionality: 0.58, honestyHumility: 0.61,
  },
  conditions: ['uses the product in short breaks', 'new to tools of this kind'],
});

const intervention = InterventionConfigSchema.parse({
  id: 'three-step-setup',
  name: 'Three-step setup',
  description: 'First use asks three questions in place of twelve and offers a worked example.',
  category: 'product change',
  mechanism: 'A shorter first session lets a new person reach a first result before a break ends.',
  targetBehaviors: ['finishes setup', 'returns the next day'],
  duration: { value: 7, unit: 'days' },
  adherenceProfile: { expected: 0.9, risks: ['skips the worked example'] },
});

const treated = await twin.intervene({ subject, intervention, actor, maxTurns: 4, seed: 11 });
// The control arm: the same subject, actor and seed, with no intervention.
const baseline = await twin.simulate({ subject, actor, maxTurns: 4, seed: 11 });`;

const TS_KEYWORDS = new Set(['import', 'from', 'const', 'await', 'new', 'return', 'async', 'export', 'let', 'true', 'false', 'null']);

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/**
 * The code as the site's code pane draws it: escaped for HTML, with its
 * comments, keywords, strings and numbers in the pane's tones
 * (assets/landing.css, `.lp-code-body`). The text a visitor selects or
 * copies is the code itself.
 */
export function highlightCode(code: string, language: 'json' | 'typescript'): string {
  const token = /(\/\/[^\n]*)|('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)/g;
  let html = '';
  let at = 0;
  for (const match of code.matchAll(token)) {
    const index = match.index ?? at;
    html += esc(code.slice(at, index));
    const [whole, comment, string, number, word] = match;
    if (comment !== undefined) html += `<span class="cm">${esc(comment)}</span>`;
    else if (string !== undefined) html += `<span class="str">${esc(string)}</span>`;
    else if (number !== undefined) html += `<span class="num">${esc(number)}</span>`;
    else if (word !== undefined && (language === 'typescript' ? TS_KEYWORDS.has(word) : word === 'true' || word === 'false' || word === 'null')) html += `<span class="kw">${esc(word)}</span>`;
    else html += esc(whole);
    at = index + whole.length;
  }
  return html + esc(code.slice(at));
}
