#!/usr/bin/env node
/**
 * Sitemap check: every /docs URL in src/dashboard/public/sitemap.xml names a
 * file the TypeDoc build wrote to docs/api, the sitemap lists every module
 * page and every guide that build wrote to docs/api/modules and
 * docs/api/documents, and every URL carries a
 * <lastmod> date that is not in the future. Run after `npm run docs`.
 *
 * Why this check exists: TypeDoc names a module page after the entry point's
 * `@module` tag (`paracosm/compiler` becomes modules/paracosm_compiler.html),
 * so renaming a tag or adding an entry point in typedoc.json changes the page
 * names. A guide's page is named after the `title` in its front matter. The sitemap is written by hand and once listed ten module pages that
 * no longer existed. The server answers /docs and /docs/ with a redirect to
 * /docs/modules.html, so neither belongs in a sitemap.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const SITEMAP = join(ROOT, 'src', 'dashboard', 'public', 'sitemap.xml');
const DOCS_DIR = join(ROOT, 'docs', 'api');
const ORIGIN = 'https://paracosm.agentos.sh';

if (!existsSync(DOCS_DIR)) {
  console.error('docs/api does not exist. Run `npm run docs` before this check.');
  process.exit(1);
}

const xml = readFileSync(SITEMAP, 'utf8');
const locs = [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/g)].map((m) => m[1]);
const problems = [];

// The sitemap is written by hand, so nothing else keeps its dates: each URL
// carries a W3C date (YYYY-MM-DD, optionally with a time) no later than today.
const today = new Date().toISOString().slice(0, 10);
for (const [, entry] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
  const loc = entry.match(/<loc>\s*([^<]+?)\s*<\/loc>/)?.[1] ?? 'a <url> without a <loc>';
  const lastmod = entry.match(/<lastmod>\s*([^<]+?)\s*<\/lastmod>/)?.[1];
  if (!lastmod) {
    problems.push(`${loc}: no <lastmod>`);
  } else if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2}))?$/.test(lastmod)) {
    problems.push(`${loc}: <lastmod> ${lastmod} is not a W3C date`);
  } else if (lastmod.slice(0, 10) > today) {
    problems.push(`${loc}: <lastmod> ${lastmod} is in the future`);
  }
}
const listedPages = new Set();

for (const loc of locs) {
  if (!loc.startsWith(`${ORIGIN}/`)) {
    problems.push(`${loc}: not a URL on ${ORIGIN}`);
    continue;
  }
  const urlPath = loc.slice(ORIGIN.length);
  if (urlPath !== '/docs' && !urlPath.startsWith('/docs/')) continue;
  if (urlPath === '/docs' || urlPath === '/docs/') {
    problems.push(`${loc}: the server redirects this to /docs/modules.html; list that page instead`);
    continue;
  }
  const rel = urlPath.slice('/docs/'.length);
  const file = join(DOCS_DIR, rel);
  if (!existsSync(file) || !statSync(file).isFile()) {
    problems.push(`${loc}: docs/api/${rel} was not built`);
  }
  listedPages.add(rel);
}

/** The pages the build wrote to one folder of docs/api. */
const builtPages = (folder) => {
  const dir = join(DOCS_DIR, folder);
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith('.html')).map((name) => `${folder}/${name}`) : [];
};
const builtModulePages = builtPages('modules');
const builtGuides = builtPages('documents');
for (const page of [...builtModulePages, ...builtGuides]) {
  if (!listedPages.has(page)) {
    problems.push(`docs/api/${page} was built but ${ORIGIN}/docs/${page} is not in the sitemap`);
  }
}

if (problems.length > 0) {
  console.error('Sitemap check failed:');
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}

console.log(`Sitemap check passed (${locs.length} URLs, ${builtModulePages.length} module pages, ${builtGuides.length} guides).`);
