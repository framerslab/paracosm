// @ts-check
/**
 * .github/scripts/release-notes.mjs posts one short summary of a release that is live to the product's staff Discord
 * channel, tagging nobody. .github/workflows/release-notes.yml runs it after a release and says which product it is.
 *
 * The same file serves every product: what differs comes from the environment. It posts only what the live site says it
 * runs: LIVE_URL is read until it names a commit, and that commit is the end of the range. The range starts at the last
 * announced commit, held in refs/release-notes/last-announced, or at BASE_SHA; the first run ever posts the live commit
 * as the starting point and no list. The ref moves forward once the message is posted. The pull requests merged in the range are summarized by OpenAI's gpt-6-luna through AgentOS's generateText;
 * when that call fails, the message lists their titles.
 *
 *   PRODUCT            the product's name, as "Hype Blog"
 *   ABOUT              one sentence on what it is, for the summary
 *   SITES              the links of the footer: "hype.blog=https://hype.blog, ..."
 *   LIVE_URL           a page or health address of the live site that holds its commit
 *   EXPECT_SHA         the commit just released; waited for up to LIVE_WAIT_MINUTES (default 25). Empty: whatever is live
 *   SITE_NAMES_NO_COMMIT  "true" for a site that names none: EXPECT_SHA, from the deploy that succeeded, is what is live
 *   CHANGE_WAIT_MINUTES  with no EXPECT_SHA: how long to wait for the site to name another commit than the last announced
 *   BASE_SHA           the commit after which the range starts; empty: the last announced commit
 *   DRY_RUN            anything but "false": write the message to the run's summary and post nothing
 *   DISCORD_WEBHOOK_URL            the channel's webhook (a secret; never logged; unset: nothing is posted)
 *   RELEASE_NOTES_OPENAI_API_KEY   the summary call (unset: the titles are listed)
 *   REPO, GH_TOKEN, GITHUB_STEP_SUMMARY, GITHUB_SERVER_URL   from GitHub Actions
 */
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const MODEL = 'gpt-6-luna';
/** The summary's length, in characters, before the footer line. */
export const SUMMARY_MAX = 1500;
/** The most bullets a summary keeps. */
export const BULLETS_MAX = 8;
/** Discord's limits for one embed: https://discord.com/developers/docs/resources/message#embed-object-embed-limits */
export const DESCRIPTION_MAX = 4096;
export const EMBED_TOTAL_MAX = 6000;
/** How many pull request titles the message lists when the summary call fails. */
export const FALLBACK_TITLES = 20;
/** The git ref that holds the last announced commit. */
export const STATE_REF = 'release-notes/last-announced';
/** The branch production deploys from: a head that is not on it posts nothing. */
export const RELEASE_BRANCH = 'master';
/** The summary's headings, in the order the message shows them. */
export const HEADINGS = ['New for visitors and members', 'Fixes', 'Under the hood'];
/** The heading the message lists the pull request titles under when the summary call fails. */
export const FALLBACK_HEADING = 'Pull requests in this release';

const GITHUB_API = 'https://api.github.com';
const COMPARE_PAGE_SIZE = 250;
const MAX_COMPARE_PAGES = 40;
const PRE_POST_BUDGET_MS = 20 * 60 * 1000;
const PULL_FETCH_CONCURRENCY = 6;
const WHAT_CHANGED_MAX = 280;
const MODEL_INPUT_MAX = 60000;
const TITLE_LINE_MAX = 150;
const EMBED_COLOR = 0x2e7d32;
/** Where a bullet goes when it is not clearly for the people using the sites. */
const UNDER_THE_HOOD = HEADINGS[HEADINGS.length - 1];
const HEADING_NAMES = HEADINGS.map((h) => h.toLowerCase());

const MERGE_SUBJECT = /^Merge pull request #(\d+) from /;
const SQUASH_SUBJECT = /\(#(\d+)\)\s*$/;
const SHA = /^[0-9a-f]{7,40}$/;
const BULLET_LINE = /^\s*[-*•]\s+\S/;
/** Words with which a bullet says that only staff can use it or that it is switched off. */
const STAFF_ONLY = new RegExp(
  [
    'staff[- ]only',
    'only (for )?staff',
    'for staff only',
    'admins?[- ]only',
    'only (for )?admins?',
    '(staff|admins?)( members)? can\\b',
    '(staff|admin) (view|page|panel|tool|screen)s?\\b',
    'switched off',
    'off by default',
    'behind (a|an|the) ([\\w-]+ )?(setting|flag|switch|toggle)',
    'feature[- ]flag',
  ].map((words) => `\\b${words}`).join('|'),
  'i',
);

/**
 * What the model is told.
 * @param {string} product
 * @param {string} about
 * @returns {string}
 */
export function instructions(product, about) {
  return [
    `You write the release notes the ${product} staff read in their chat after each release. ${about}`,
    'Below are the pull requests of one release: each title, its labels, and the first lines of its description, then any commits pushed without a pull request.',
    `Write 3 to 8 bullets in all, fewer when little changed, grouped under these headings in this order, leaving out a heading that has no bullet: ${HEADINGS.join(', ')}.`,
    `Format: each heading alone on its line in bold, as **${HEADINGS[0]}**, and each bullet on its own line starting with "- ".`,
    `${HEADINGS[0]}: what a visitor or a member can now see or do. Fixes: what was broken for them and now works. Under the hood: everything else, such as staff tools, background jobs, tests, builds and servers.`,
    'Work that only staff can use, or that ships switched off behind a setting, goes under Under the hood, and its bullet says so. When a pull request does not make clear that visitors or members can use its change today, put it under Under the hood.',
    'Write in plain words for staff who are not engineers, with no pull request numbers, links, file names or code identifiers.',
    'Combine related pull requests into one bullet, and lead with the biggest changes. Never invent a figure. Never name a person or quote anything a user wrote.',
  ].join('\n');
}

/**
 * The footer's links, from "hype.blog=https://hype.blog, ...".
 * @param {string} sites
 * @returns {string}
 */
export function siteLinks(sites) {
  const links = String(sites ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const at = s.indexOf('=');
    const [label, url] = [s.slice(0, at).trim(), s.slice(at + 1).trim()];
    if (at < 1 || !/^https:\/\/[^\s()<>]+$/.test(url) || /[[\]()]/.test(label)) throw new Error(`release-notes: SITES holds "${s}", which is not label=https address`);
    return `[${label}](${url})`;
  });
  if (!links.length) throw new Error('release-notes: SITES is not set');
  return links.join(' · ');
}

/**
 * The commit a live page names: "commit":"<sha>" in JSON, or data-release="<sha>" in HTML.
 * @param {string} text
 * @returns {string}
 */
export function liveCommit(text) {
  const found = /(?:"commit"\s*:\s*"|data-release=")([0-9a-f]{40})"/.exec(String(text ?? ''));
  return found ? found[1] : '';
}

/**
 * @typedef {{ sha: string, parents?: Array<{ sha: string }>, commit?: { message?: string } }} RangeCommit
 * @typedef {{ number: number, title: string, labels: string[], whatChanged: string, mergedAt: string }} PullSummary
 * @typedef {{ title: string, description: string, color: number, timestamp?: string }} Embed
 * @typedef {{ embeds: Embed[], allowed_mentions: { parse: string[] } }} WebhookPayload
 * @typedef {{ announced: boolean, reason: string, payload?: WebhookPayload, base?: string, head?: string }} Outcome
 *   reason: posted, dry-run, no-webhook, first-run, already-announced, not-on-master or nothing-new
 * @typedef {{ apiKey: string, system: string, prompt: string }} SummaryRequest
 */

/**
 * True when both are commit ids of at least 7 characters and one starts with
 * the other.
 * @param {string | null | undefined} a
 * @param {string | null | undefined} b
 * @returns {boolean}
 */
export function sameCommit(a, b) {
  const x = String(a ?? '').trim().toLowerCase();
  const y = String(b ?? '').trim().toLowerCase();
  if (x.length < 7 || y.length < 7) return false;
  return x.startsWith(y) || y.startsWith(x);
}

/** @param {string | undefined} message @returns {string} */
function subjectOf(message) {
  return String(message ?? '').split('\n', 1)[0].trim();
}

/** @param {string} text @param {number} max @returns {string} */
function clip(text, max) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * The pull requests a range holds and the commits pushed without one.
 * Merge subjects with multiple parents are candidates anywhere in the range,
 * including on a merged group branch. Squash subjects are candidates on
 * head's first-parent line. GitHub later confirms each candidate's SHA.
 * A merge with no pull request on that line brings its branch's own commits.
 * @param {RangeCommit[]} commits the compare API's commits for base...head
 * @param {string} head the head commit's full id
 * @returns {{ pullNumbers: number[], pullCandidates: Map<number, { subject: string, sha: string }[]>, direct: string[] }}
 */
export function collectRange(commits, head) {
  /** @type {Map<string, RangeCommit>} */
  const bySha = new Map(commits.map((c) => [c.sha, c]));
  /** @type {Set<string>} */
  const firstParent = new Set();
  let cur = head;
  while (bySha.has(cur) && !firstParent.has(cur)) {
    firstParent.add(cur);
    cur = bySha.get(cur)?.parents?.[0]?.sha ?? '';
  }
  /** @type {Map<number, { subject: string, sha: string }[]>} */
  const pullCandidates = new Map();
  /** @type {string[]} */
  const direct = [];
  /** @type {RangeCommit[]} */
  const otherMerges = [];
  for (const c of commits) {
    const subject = subjectOf(c.commit?.message);
    const merge = MERGE_SUBJECT.exec(subject);
    const multipleParents = (c.parents?.length ?? 0) >= 2;
    const onFirstParent = firstParent.has(c.sha);
    // On head's line, a squash and a pull request's merge commit given its own title both end in (#n).
    const candidate = merge
      ? (multipleParents ? merge : null)
      : (onFirstParent ? SQUASH_SUBJECT.exec(subject) : null);
    if (candidate) {
      const number = Number(candidate[1]);
      const candidates = pullCandidates.get(number) ?? [];
      candidates.push({ subject, sha: c.sha });
      pullCandidates.set(number, candidates);
    } else if (merge || (onFirstParent && !multipleParents)) {
      direct.push(subject);
    } else if (onFirstParent) {
      otherMerges.push(c);
    }
  }
  // A merge with no pull request ("Merge branch 'booking'") brings its branch's own commits. On that branch a commit
  // whose subject names a pull request is a candidate like any other, and a commit that a pull request's merge brings
  // belongs to that pull request, so it is not named again.
  /** @param {string[]} from @returns {Set<string>} every commit of the range these reach off head's line */
  const reach = (from) => {
    /** @type {Set<string>} */
    const found = new Set();
    const stack = [...from];
    while (stack.length) {
      const sha = stack.pop() ?? '';
      const k = bySha.get(sha);
      if (!k || firstParent.has(sha) || found.has(sha)) continue;
      found.add(sha);
      stack.push(...(k.parents ?? []).map((q) => q.sha));
    }
    return found;
  };
  /** @param {RangeCommit} c @returns {string[]} */
  const sides = (c) => (c.parents ?? []).slice(1).map((q) => q.sha);
  const side = reach(otherMerges.flatMap(sides));
  const candidateShas = () => new Set([...pullCandidates.values()].flat().map(({ sha }) => sha));
  const coveredBy = (/** @type {Set<string>} */ shas) => reach(commits.filter((c) => shas.has(c.sha)).flatMap(sides));
  let covered = coveredBy(candidateShas());
  /** @type {Set<string>} */
  const found = new Set();
  for (const c of commits) {
    if (!side.has(c.sha) || covered.has(c.sha)) continue;
    const subject = subjectOf(c.commit?.message);
    const candidate = MERGE_SUBJECT.test(subject) ? null : SQUASH_SUBJECT.exec(subject);
    if (!candidate) continue;
    const number = Number(candidate[1]);
    const candidates = pullCandidates.get(number) ?? [];
    candidates.push({ subject, sha: c.sha });
    pullCandidates.set(number, candidates);
    found.add(c.sha);
  }
  covered = coveredBy(candidateShas());
  // One found inside another candidate's branch is that one's commit: named by it, or by its subject if unconfirmed.
  for (const [number, candidates] of pullCandidates) {
    const kept = candidates.filter(({ sha }) => !(found.has(sha) && covered.has(sha)));
    if (kept.length) pullCandidates.set(number, kept);
    else pullCandidates.delete(number);
  }
  const named = candidateShas();
  for (const c of commits) {
    if (!side.has(c.sha) || covered.has(c.sha) || named.has(c.sha) || (c.parents?.length ?? 0) >= 2) continue;
    const subject = subjectOf(c.commit?.message);
    if (!MERGE_SUBJECT.test(subject)) direct.push(subject); // the loop above named it already
  }
  return { pullNumbers: [...pullCandidates.keys()], pullCandidates, direct };
}

/**
 * The text without its HTML comments, one line or many (a template's instructions), which are no description. A comment
 * left open runs to the end, as in HTML.
 * @param {string} text
 * @returns {string}
 */
function withoutComments(text) {
  let out = '';
  let at = 0;
  for (;;) {
    const open = text.indexOf('<!--', at);
    if (open < 0) return out + text.slice(at);
    out += text.slice(at, open);
    const close = text.indexOf('-->', open + 4);
    if (close < 0) return out;
    at = close + 3;
  }
}

/**
 * The first lines of a pull request body's "What changed" section, or of the body when it has none, on one line.
 * @param {string | null | undefined} body
 * @returns {string}
 */
export function whatChanged(body) {
  const lines = withoutComments(String(body ?? '').replace(/\r\n?/g, '\n')).split('\n');
  const named = lines.findIndex((l) => /^#{1,6}\s*What (?:changed|changes|ships)\s*:?\s*$/i.test(l.trim()));
  // Without such a section, the description's own first lines.
  const start = named;
  /** @type {string[]} */
  const kept = [];
  for (let i = start + 1; i < lines.length && kept.length < 3; i++) {
    const line = lines[i].trim();
    if (/^#{1,6}\s/.test(line)) {
      if (named < 0 && kept.length === 0) continue;
      break;
    }
    if (!line || line.startsWith('<!--')) continue;
    kept.push(line.replace(/^[-*]\s+/, ''));
  }
  return clip(kept.join(' '), WHAT_CHANGED_MAX);
}

/**
 * The model's input: one line per pull request, then the direct commits.
 * @param {PullSummary[]} pulls
 * @param {string[]} direct
 * @returns {string}
 */
export function modelInput(pulls, direct) {
  /** @type {string[]} */
  const lines = [];
  let size = 0;
  for (const p of pulls) {
    const labels = p.labels.length ? ` [${p.labels.join(', ')}]` : '';
    const detail = p.whatChanged && size < MODEL_INPUT_MAX ? `: ${p.whatChanged}` : '';
    const line = `- ${clip(p.title, TITLE_LINE_MAX)}${labels}${detail}`;
    size += line.length + 1;
    lines.push(line);
  }
  if (direct.length) {
    lines.push('', 'Commits pushed without a pull request:');
    for (const subject of direct) lines.push(`- ${clip(subject, TITLE_LINE_MAX)}`);
  }
  return lines.join('\n');
}

/** @param {string} text @returns {string} */
function stripLinks(text) {
  return String(text ?? '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<?https?:\/\/[^\s>)]+>?/g, '');
}

/**
 * The model's answer kept to SUMMARY_MAX characters and BULLETS_MAX bullets on
 * whole lines, with every link and web address taken out; empty when it holds
 * no bullet.
 * @param {string} text
 * @returns {string}
 */
export function cleanSummary(text) {
  const unlinked = stripLinks(text);
  // Runs of spaces close up, except the indent that nests a bullet under the one above it.
  const lines = unlinked.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(/(?<=\S)[ \t]+/g, ' ').trimEnd());
  /** @type {string[]} */
  const kept = [];
  let size = 0;
  let bullets = 0;
  for (const line of lines) {
    if (!line.trim()) {
      if (kept.length && kept[kept.length - 1] !== '') {
        kept.push('');
        size += 1;
      }
      continue;
    }
    if (size + line.length + 1 > SUMMARY_MAX) break;
    if (BULLET_LINE.test(line) && ++bullets > BULLETS_MAX) break;
    kept.push(line);
    size += line.length + 1;
  }
  while (kept.length && (kept[kept.length - 1] === '' || /^\*\*[^*]+\*\*:?$/.test(kept[kept.length - 1].trim()))) {
    kept.pop();
  }
  const out = kept.join('\n');
  return /^\s*[-*•]\s+\S/m.test(out) ? out : '';
}

/**
 * What a line of the summary would name as a heading, lower-cased: the line
 * without its list marker, Markdown heading mark, bold marks and closing
 * colon, taken off in that order.
 * @param {string} line
 * @param {boolean} bullet
 * @returns {string}
 */
function headingName(line, bullet) {
  const text = bullet ? line.trim().replace(/^[-*•]\s+/, '') : line.trim();
  return text
    .replace(/^#{1,6}\s+/, '')
    .replace(/^(\*\*|__)/, '')
    .replace(/(\*\*|__)?\s*:?\s*(\*\*|__)?$/, '')
    .trim()
    .toLowerCase();
}

/**
 * The summary's bullets under its three headings, in the order of HEADINGS,
 * each heading in bold and a heading with no bullet left out.
 *
 * A heading is a line that is not a bullet (**Name**, **Name:**, **Name**:,
 * a Markdown heading, "Name:"), or a bullet that names one of the three
 * ("- **Under the hood**"). A bullet goes under the heading above it. A bullet
 * above every heading, under a heading that names none of the three, or after
 * loose text goes under Under the hood, and so does every bullet after a
 * heading written inside another bullet's indent: only a bullet clearly under
 * the first two headings is shown as a change for visitors and members. An indented bullet stays with the bullet above it; one with no
 * bullet above it in its group starts a bullet of its own. A bullet
 * under the first two headings that says it is staff-only or
 * switched off (behind a setting or a flag, or off by default) moves, with
 * its indented bullets, to Under the hood. A bullet written all in bold stays
 * a bullet. Empty when the summary holds no bullet.
 * @param {string} summary cleanSummary's answer
 * @returns {string}
 */
export function orderSummary(summary) {
  /** @type {Map<string, string[]>} */
  const groups = new Map(HEADINGS.map((h) => [h, []]));
  /** @type {{ heading: string, lines: string[] }[]} */
  const items = [];
  /** @type {{ heading: string, lines: string[] } | undefined} */
  let item;
  let heading = UNDER_THE_HOOD;
  for (const line of String(summary ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    if (!line.trim()) continue;
    const bullet = BULLET_LINE.test(line);
    const indented = /^\s/.test(line);
    const name = headingName(line, bullet);
    if (bullet && !HEADING_NAMES.includes(name)) {
      if (indented && item) {
        item.lines.push(line);
      } else {
        item = { heading, lines: [line.trimStart()] };
        items.push(item);
      }
      continue;
    }
    const named = HEADINGS.find((h) => h.toLowerCase() === name);
    heading = named && !indented ? named : UNDER_THE_HOOD;
    item = undefined;
  }
  for (const it of items) {
    const staffOnly = it.heading !== UNDER_THE_HOOD && STAFF_ONLY.test(it.lines.join(' '));
    groups.get(staffOnly ? UNDER_THE_HOOD : it.heading)?.push(...it.lines);
  }
  return HEADINGS.flatMap((h) => {
    const bullets = groups.get(h) ?? [];
    return bullets.length ? [[`**${h}**`, ...bullets].join('\n')] : [];
  }).join('\n\n');
}

/**
 * The message body when the summary call fails: the first FALLBACK_TITLES
 * titles, then how many more.
 * @param {PullSummary[]} pulls
 * @param {string[]} direct
 * @returns {string}
 */
export function fallbackSummary(pulls, direct) {
  const items = [...pulls.map((p) => `${p.title} (#${p.number})`), ...direct];
  if (!items.length) return 'No pull requests are listed for this range.';
  const shown = items.slice(0, FALLBACK_TITLES).map((t) => `- ${clip(stripLinks(t), TITLE_LINE_MAX)}`);
  const more = items.length - shown.length;
  return [`**${FALLBACK_HEADING}**`, ...shown, ...(more > 0 ? [`and ${more} more`] : [])].join('\n');
}

/**
 * Whole lines of text within max characters; a first line longer than max is cut.
 * @param {string} text
 * @param {number} max
 * @returns {string}
 */
function fitLines(text, max) {
  if (text.length <= max) return text;
  /** @type {string[]} */
  const kept = [];
  let size = 0;
  for (const line of text.split('\n')) {
    if (size + line.length + 1 > max) break;
    kept.push(line);
    size += line.length + 1;
  }
  return kept.length ? kept.join('\n') : clip(text, max);
}

/**
 * The webhook's body: one embed within Discord's limits, no mentions. Its
 * description is the summary, then a footer line: the pull request count (and
 * the direct commits, when there are any), the compare link and the sites.
 * @param {{ summary: string, product: string, links: string, repo: string, base: string, head: string, pullCount: number, directCount: number,
 *   serverUrl?: string, time?: string }} m
 * @returns {WebhookPayload}
 */
export function buildMessage(m) {
  const server = m.serverUrl || 'https://github.com';
  const head7 = m.head.slice(0, 7);
  const base7 = m.base.slice(0, 7);
  const compareUrl = `${server}/${m.repo}/compare/${m.base}...${m.head}`;
  const counts =
    `${m.pullCount} pull request${m.pullCount === 1 ? '' : 's'}` +
    (m.directCount ? ` and ${m.directCount} direct commit${m.directCount === 1 ? '' : 's'}` : '');
  const footer = [m.links, counts, `[compare ${base7}…${head7}](${compareUrl})`].join(' · ');
  const title = `${m.product} release live · ${head7}`;
  const room = Math.min(DESCRIPTION_MAX, EMBED_TOTAL_MAX - title.length) - footer.length - 2;
  const summary = fitLines(m.summary.trim(), Math.max(0, room));
  /** @type {Embed} */
  const embed = {
    title,
    description: summary ? `${summary}\n\n${footer}` : footer,
    color: EMBED_COLOR,
    ...(m.time ? { timestamp: m.time } : {}),
  };
  return { embeds: [embed], allowed_mentions: { parse: [] } };
}

/**
 * Posts one webhook body and waits for Discord to store it: a 20-second
 * deadline, and one more try after a 429.
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl
 * @param {(ms: number) => Promise<void>} sleep
 * @param {string} webhookUrl
 * @param {WebhookPayload} payload
 * @returns {Promise<void>}
 */
async function postToWebhook(fetchImpl, sleep, webhookUrl, payload) {
  const target = `${webhookUrl}${webhookUrl.includes('?') ? '&' : '?'}wait=true`;
  /** @returns {Promise<any>} */
  const post = async () => {
    try {
      return await fetchImpl(target, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      // The webhook's address carries its token: no error of the call is passed on.
      throw new Error('release-notes: the Discord webhook could not be reached');
    }
  };
  let res = await post();
  if (res.status === 429) {
    const body = await res.json().catch(() => null);
    await sleep(Math.min(Number(body?.retry_after ?? 2) * 1000, 30000));
    res = await post();
  }
  if (!res.ok) throw new Error(`release-notes: the Discord webhook answered HTTP ${res.status}`);
}

/**
 * The summary call: AgentOS's generateText with OpenAI's gpt-6-luna at low
 * reasoning effort. The workflow installs @framers/agentos beside the script.
 * @param {SummaryRequest} req
 * @param {() => Promise<{ generateText: (options: any) => Promise<any> }>} [load] loads AgentOS's generateText
 * @returns {Promise<string>}
 */
export async function generateWithAgentOS(req, load = () => import('@framers/agentos/api/generateText')) {
  const { generateText } = await load();
  const result = await generateText({
    provider: 'openai',
    model: MODEL,
    system: req.system,
    prompt: req.prompt,
    maxTokens: 2000,
    effort: 'low',
    apiKey: req.apiKey,
    abortSignal: AbortSignal.timeout(90_000),
  });
  const text = String(result?.text ?? '').trim();
  if (!text) throw new Error('the model answered with no text');
  return text;
}

/** @param {Record<string, string | undefined>} env */
function readEnv(env) {
  /** @param {string} name */
  const value = (name) => String(env[name] ?? '').trim();
  /** @param {string} name */
  const required = (name) => {
    const v = value(name);
    if (!v) throw new Error(`release-notes: ${name} is not set`);
    return v;
  };
  /** @param {string} name */
  const sha = (name) => {
    const v = value(name).toLowerCase();
    if (v && !SHA.test(v)) throw new Error(`release-notes: ${name} is not a commit id`);
    return v;
  };
  const ctx = {
    repo: required('REPO'),
    token: required('GH_TOKEN'),
    // Only an explicit "false" posts.
    dryRun: value('DRY_RUN') !== 'false',
    product: required('PRODUCT'),
    about: value('ABOUT'),
    links: siteLinks(value('SITES')),
    liveUrl: required('LIVE_URL'),
    expect: sha('EXPECT_SHA'),
    // A site that names no commit: the deploy that succeeded says what is live, and the site must answer.
    unnamed: value('SITE_NAMES_NO_COMMIT') === 'true',
    liveWaitMs: Math.max(0, Number(value('LIVE_WAIT_MINUTES') || 25)) * 60_000,
    changeWaitMs: Math.max(0, Number(value('CHANGE_WAIT_MINUTES') || 0)) * 60_000,
    inputBase: sha('BASE_SHA'),
    webhookUrl: value('DISCORD_WEBHOOK_URL'),
    openaiKey: value('RELEASE_NOTES_OPENAI_API_KEY'),
    stepSummary: value('GITHUB_STEP_SUMMARY'),
    serverUrl: value('GITHUB_SERVER_URL') || 'https://github.com',
  };
  if (ctx.unnamed && ctx.expect.length !== 40) throw new Error('release-notes: a site that names no commit needs the deployed commit in EXPECT_SHA');
  return ctx;
}

/**
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl
 * @param {string} token
 * @param {(ms: number) => Promise<void>} sleep
 */
function github(fetchImpl, token, sleep) {
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'release-notes',
  };
  /** @param {string} apiPath @returns {Promise<{ status: number, body: any }>} */
  async function get(apiPath) {
    let last = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetchImpl(`${GITHUB_API}${apiPath}`, { method: 'GET', headers, signal: AbortSignal.timeout(20_000) });
        if (res.status < 500 && res.status !== 429) return { status: res.status, body: res.ok ? await res.json() : null };
        last = `HTTP ${res.status}`;
      } catch (err) {
        last = err instanceof Error ? err.message : String(err);
      }
      if (attempt < 3) await sleep(attempt * 3000);
    }
    throw new Error(`release-notes: GET ${apiPath} failed (${last})`);
  }
  /** @param {string} apiPath @returns {Promise<any>} */
  async function getJson(apiPath) {
    const r = await get(apiPath);
    if (r.status !== 200) throw new Error(`release-notes: GET ${apiPath} answered HTTP ${r.status}`);
    return r.body;
  }
  /**
   * One write, retried on a server error, rate limit or dropped connection.
   * @param {string} method @param {string} apiPath @param {any} body
   * @param {number[]} acceptedStatuses
   */
  async function send(method, apiPath, body, acceptedStatuses) {
    let last = '';
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const res = await fetchImpl(`${GITHUB_API}${apiPath}`, {
          method,
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(20_000),
        });
        if (acceptedStatuses.includes(res.status)) return;
        last = `HTTP ${res.status}`;
        if (res.status < 500 && res.status !== 429) break;
      } catch (err) {
        last = err instanceof Error ? err.message : String(err);
      }
      if (attempt < 3) await sleep(attempt * 3000);
    }
    throw new Error(`release-notes: ${method} ${apiPath} failed (${last})`);
  }
  return { get, getJson, send };
}

/**
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
async function mapLimit(items, limit, fn) {
  /** @type {R[]} */
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/**
 * The commit the live site names. With an expected commit, reads again until the site serves it or the wait is over.
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl
 * @param {(ms: number) => Promise<void>} sleep
 * @param {() => number} now
 * @param {{ liveUrl: string, expect: string, not?: string, liveWaitMs: number }} ctx
 * @returns {Promise<string>}
 */
async function waitForLive(fetchImpl, sleep, now, ctx) {
  const until = now() + ctx.liveWaitMs;
  let seen = '';
  for (;;) {
    try {
      const url = `${ctx.liveUrl}${ctx.liveUrl.includes('?') ? '&' : '?'}release-check=${now()}`;
      const res = await fetchImpl(url, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) seen = liveCommit(await res.text()) || seen;
    } catch {
      // Read again below.
    }
    if (seen && (!ctx.expect || sameCommit(seen, ctx.expect)) && !(ctx.not && sameCommit(seen, ctx.not))) return seen;
    if (now() >= until) return seen;
    await sleep(20_000);
  }
}

/**
 * For a site that names no commit: the deployed commit, once the site answers.
 * @param {(url: string, init?: any) => Promise<any>} fetchImpl
 * @param {(ms: number) => Promise<void>} sleep
 * @param {() => number} now
 * @param {{ liveUrl: string, expect: string, liveWaitMs: number }} ctx
 * @returns {Promise<string>}
 */
async function answeredAfterDeploy(fetchImpl, sleep, now, ctx) {
  const until = now() + ctx.liveWaitMs;
  for (;;) {
    try {
      const res = await fetchImpl(ctx.liveUrl, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(20_000) });
      if (res.ok) return ctx.expect;
    } catch {
      // Asked again below.
    }
    if (now() >= until) throw new Error('release-notes: the site does not answer after the deploy; nothing is posted');
    await sleep(20_000);
  }
}

/** @param {string} file @param {string[]} lines */
function appendLines(file, lines) {
  if (file) appendFileSync(file, `${lines.join('\n')}\n`);
}

/**
 * @param {{
 *   env?: Record<string, string | undefined>,
 *   fetchImpl?: (url: string, init?: any) => Promise<any>,
 *   write?: (line: string) => void,
 *   sleep?: (ms: number) => Promise<void>,
 *   now?: () => number,
 *   generate?: (req: SummaryRequest) => Promise<string>,
 * }} [options]
 * @returns {Promise<Outcome>}
 */
export async function main(options = {}) {
  const env = options.env ?? process.env;
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const write = options.write ?? ((line) => process.stdout.write(`${line}\n`));
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? (() => Date.now());
  let started = now();
  const checkTime = () => {
    if (now() - started > PRE_POST_BUDGET_MS) throw new Error('release-notes: out of time');
  };
  const generate = options.generate ?? ((req) => generateWithAgentOS(req));
  const ctx = readEnv(env);
  const gh = github(fetchImpl, ctx.token, sleep);
  /** @param {string} reason @returns {Outcome} */
  const skip = (reason) => ({ announced: false, reason });

  // The off switch: with the channel's webhook secret removed, a release is
  // not announced, nothing is read and the run stays green.
  if (!ctx.dryRun && !ctx.webhookUrl) {
    write('release-notes: DISCORD_WEBHOOK_URL is not set, so nothing is announced.');
    appendLines(ctx.stepSummary, [
      'Not announced: the Actions secret DISCORD_RELEASES_WEBHOOK_URL is not set.',
    ]);
    return skip('no-webhook');
  }

  /** @param {string} ref @returns {Promise<string>} */
  const resolve = async (ref) => {
    if (ref.length === 40) return ref;
    const body = await gh.getJson(`/repos/${ctx.repo}/commits/${ref}`);
    if (typeof body?.sha !== 'string') throw new Error(`release-notes: ${ref} names no commit`);
    return body.sha;
  };
  const live = ctx.unnamed ? await answeredAfterDeploy(fetchImpl, sleep, now, ctx) : await waitForLive(fetchImpl, sleep, now, ctx);
  if (ctx.expect && !sameCommit(live, ctx.expect)) {
    // The release ran, and the site does not serve it: nothing may be said to be live.
    throw new Error(`release-notes: the live site names ${live.slice(0, 7) || 'no commit'}, not the released ${ctx.expect.slice(0, 7)}; nothing is posted`);
  }
  if (!live) throw new Error('release-notes: the live site names no commit; nothing is posted');
  let headFull = live;
  // The wait for the site is not part of the time to prepare the post.
  started = now();

  // Production deploys master. A head off it would move the record off the
  // line every later release is compared against.
  /** @param {string} commit @returns {Promise<boolean>} */
  const isOnBranch = async (commit) => {
    const found = await gh.get(`/repos/${ctx.repo}/compare/${commit}...${RELEASE_BRANCH}?per_page=1`);
    const branchStatus = String(found.body?.status ?? '');
    if (found.status === 200 && ['ahead', 'identical'].includes(branchStatus)) return true;
    write(`::warning::${commit} is not on ${RELEASE_BRANCH} (${branchStatus || `HTTP ${found.status}`}); nothing is announced.`);
    appendLines(ctx.stepSummary, [`Not announced: ${commit} is not on ${RELEASE_BRANCH}.`]);
    return false;
  };
  if (!(await isOnBranch(headFull))) return skip('not-on-master');

  // Read the record even with an explicit base when a post can claim the range.
  let recorded = '';
  if (!ctx.dryRun || !ctx.inputBase) {
    const stored = await gh.get(`/repos/${ctx.repo}/git/ref/${STATE_REF}`);
    if (stored.status === 200 && typeof stored.body?.object?.sha === 'string') {
      recorded = stored.body.object.sha.toLowerCase();
    } else if (stored.status !== 404) {
      throw new Error(`release-notes: reading refs/${STATE_REF} answered HTTP ${stored.status}`);
    }
  }
  if (recorded && !ctx.expect && ctx.changeWaitMs && sameCommit(recorded, headFull)) {
    // A release just ended, and the site still names the one announced before it: give the new one time to be served.
    const next = await waitForLive(fetchImpl, sleep, now, { liveUrl: ctx.liveUrl, expect: '', not: recorded, liveWaitMs: ctx.changeWaitMs });
    if (next && !sameCommit(next, headFull)) {
      headFull = next;
      if (!(await isOnBranch(headFull))) return skip('not-on-master');
    }
    started = now();
  }
  const base = ctx.inputBase || recorded;
  if (!base) {
    // The first run: what is live now is the starting point, and the next release is the first one announced.
    if (!ctx.dryRun) await gh.send('POST', `/repos/${ctx.repo}/git/refs`, { ref: `refs/${STATE_REF}`, sha: headFull }, [201]);
    write(`No release was announced before. ${headFull.slice(0, 7)}, live now, is the starting point${ctx.dryRun ? ' a real run would record' : ''}.`);
    return skip('first-run');
  }
  if (sameCommit(base, headFull)) {
    write(`${headFull.slice(0, 7)} was announced already; nothing is posted.`);
    return skip('already-announced');
  }
  const baseFull = await resolve(base);
  if (sameCommit(baseFull, headFull)) {
    write(`${headFull.slice(0, 7)} was announced already; nothing is posted.`);
    return skip('already-announced');
  }

  write(`Range ${baseFull.slice(0, 7)}...${headFull.slice(0, 7)}, from ${ctx.inputBase ? 'the base input' : 'the last announced commit'}.`);

  // The commits and pull requests in the range.
  /** @type {RangeCommit[]} */
  const commits = [];
  let status = '';
  let total = 0;
  for (let page = 1; page <= MAX_COMPARE_PAGES; page++) {
    checkTime();
    const body = await gh.getJson(`/repos/${ctx.repo}/compare/${baseFull}...${headFull}?per_page=${COMPARE_PAGE_SIZE}&page=${page}`);
    const list = Array.isArray(body?.commits) ? body.commits : [];
    if (page === 1) {
      status = String(body?.status ?? '');
      total = Number(body?.total_commits ?? 0);
    }
    commits.push(...list);
    if (list.length === 0 || commits.length >= total) break;
  }
  if (commits.length < total) {
    const recordCommand = recorded
      ? `gh api -X PATCH repos/${ctx.repo}/git/refs/${STATE_REF} -f sha=${headFull}`
      : `gh api -X POST repos/${ctx.repo}/git/refs -f ref=refs/${STATE_REF} -f sha=${headFull}`;
    // A part of the range would be left out of this message and of every later one.
    throw new Error(
      `release-notes: ${baseFull.slice(0, 7)}...${headFull.slice(0, 7)} holds ${total} commits and ${commits.length} were read, too many for one message. Tell staff by hand, then record the live commit: ${recordCommand}`,
    );
  }
  if (!commits.length) {
    write(`Nothing new: ${headFull.slice(0, 7)} is ${status || 'not ahead of'} ${baseFull.slice(0, 7)}.`);
    return skip('nothing-new');
  }
  const { pullNumbers, pullCandidates, direct } = collectRange(commits, headFull);
  const fetched = await mapLimit(pullNumbers, PULL_FETCH_CONCURRENCY, async (n) => {
    checkTime();
    const r = await gh.get(`/repos/${ctx.repo}/pulls/${n}`);
    if (r.status === 404) return null;
    if (r.status !== 200) throw new Error(`release-notes: pull request #${n} answered HTTP ${r.status}`);
    if (!r.body?.merged_at) return null;
    const mergeSha = r.body.merge_commit_sha;
    if (!pullCandidates.get(n)?.some(({ sha }) => sha === mergeSha)) return null;
    /** @type {PullSummary} */
    const pull = {
      number: n,
      title: String(r.body.title ?? ''),
      labels: Array.isArray(r.body.labels) ? r.body.labels.map((/** @type {any} */ l) => String(l?.name ?? '')).filter(Boolean) : [],
      whatChanged: whatChanged(r.body.body),
      mergedAt: String(r.body.merged_at),
    };
    return { pull, mergeSha };
  });
  /** @type {PullSummary[]} */
  const pulls = [];
  const directAll = [...direct];
  fetched.forEach((match, i) => {
    if (match) pulls.push(match.pull);
    for (const candidate of pullCandidates.get(pullNumbers[i]) ?? []) {
      if (candidate.sha !== match?.mergeSha) directAll.push(candidate.subject);
    }
  });
  pulls.sort((a, b) => a.mergedAt.localeCompare(b.mergedAt));
  write(`${pulls.length} pull requests and ${directAll.length} direct commits in ${commits.length} commits.`);

  // The summary under its three headings, or the titles when the call fails.
  let summary = '';
  let why = 'RELEASE_NOTES_OPENAI_API_KEY is not set';
  if (ctx.openaiKey) {
    checkTime();
    try {
      const answer = await generate({ apiKey: ctx.openaiKey, system: instructions(ctx.product, ctx.about), prompt: modelInput(pulls, directAll) });
      summary = orderSummary(cleanSummary(answer));
      why = summary ? '' : `the answer held no bullet within ${SUMMARY_MAX} characters`;
    } catch (err) {
      why = err instanceof Error ? err.message : String(err);
    }
  }
  if (!summary) {
    write(`::warning::The summary call failed (${why}); the message lists the pull request titles.`);
    summary = fallbackSummary(pulls, directAll);
  }
  const payload = buildMessage({
    summary,
    product: ctx.product,
    links: ctx.links,
    repo: ctx.repo,
    base: baseFull,
    head: headFull,
    pullCount: pulls.length,
    directCount: directAll.length,
    serverUrl: ctx.serverUrl,
    time: new Date(now()).toISOString(),
  });
  const embed = payload.embeds[0];

  if (ctx.dryRun) {
    appendLines(ctx.stepSummary, [
      `## Dry run: the message for ${ctx.product}`,
      '',
      `**${embed.title}**`,
      '',
      embed.description,
      '',
    ]);
    write(`Dry run: nothing was posted. The message, also in the run summary:\n${embed.title}\n${embed.description}`);
    return { announced: false, reason: 'dry-run', payload, base: baseFull, head: headFull };
  }

  const moves = !recorded || (baseFull === recorded && status === 'ahead');
  const refPath = `/repos/${ctx.repo}/git/refs`;
  checkTime();
  // Posted first, recorded after: a run cut between the two announces the range once more, and never loses it. Runs go
  // one at a time (the workflow's concurrency group), so no other run reads the record meanwhile.
  await postToWebhook(fetchImpl, sleep, ctx.webhookUrl, payload);
  if (moves) {
    try {
      if (recorded) await gh.send('PATCH', `${refPath}/${STATE_REF}`, { sha: headFull, force: false }, [200]);
      else await gh.send('POST', refPath, { ref: `refs/${STATE_REF}`, sha: headFull }, [201]);
    } catch (err) {
      const command = recorded
        ? `gh api -X PATCH repos/${ctx.repo}/git/refs/${STATE_REF} -f sha=${headFull}`
        : `gh api -X POST repos/${ctx.repo}/git/refs -f ref=refs/${STATE_REF} -f sha=${headFull}`;
      throw new Error(`${err instanceof Error ? err.message : String(err)}. The release was announced and not recorded, so the next run would announce it again. Run: ${command}`);
    }
  }

  const posted = [`Posted **${embed.title}** (${pulls.length} pull requests).`];
  if (!moves) {
    const reason = baseFull !== recorded ? 'the range starts at a different base' : 'the head is not ahead of the record';
    const note = `The last announced commit remains ${recorded} because ${reason}.`;
    write(note);
    posted.push(note);
  }
  appendLines(ctx.stepSummary, posted);
  write(`Posted the release notes for ${headFull.slice(0, 7)}.`);
  return { announced: true, reason: 'posted', payload, base: baseFull, head: headFull };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(
    (outcome) => {
      process.stdout.write(`Outcome: ${outcome.reason}.\n`);
      process.exitCode = 0;
    },
    (err) => {
      process.stderr.write(`::error::${err instanceof Error ? err.message : String(err)}\n`);
      process.exitCode = 1;
    },
  );
}
