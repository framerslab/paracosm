/**
 * Docs home head: TypeDoc titles its home pages "paracosm - v<version>" and
 * describes them as "Documentation for paracosm", and has no option for
 * either. After `typedoc`, this rewrites the <title> and the description of
 * the two home pages (docs/api/index.html, the README page, and
 * docs/api/modules.html, where /docs redirects) to say what Paracosm is.
 * It stops with an error when a page lacks the tag it rewrites, so a TypeDoc
 * upgrade that changes the head fails the docs build instead of shipping the
 * old words.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The `<title>` that replaces TypeDoc's "paracosm - v<version>" on the docs home pages. */
export const DOCS_HOME_TITLE = 'Paracosm API reference: digital twin and what-if simulation SDK';
/** The description meta tag that replaces TypeDoc's "Documentation for paracosm" on the docs home pages. */
export const DOCS_HOME_DESCRIPTION =
  'TypeScript reference for Paracosm, the open-source digital twin API: DigitalTwin, WorldModel, fork, replay and the RunArtifact schema.';
/** The TypeDoc home pages under docs/api that get the title and description: the README page and the module index /docs redirects to. */
export const DOCS_HOME_PAGES = ['index.html', 'modules.html'];

const TITLE = /<title>[^<]*<\/title>/;
const DESCRIPTION = /<meta name="description" content="[^"]*"\s*\/?>/;

/** The page's head with the docs home's title and description in place of TypeDoc's. */
export function rewriteDocsHomeHead(html, page = 'page') {
  if (!TITLE.test(html)) throw new Error(`${page}: no <title> to rewrite`);
  if (!DESCRIPTION.test(html)) throw new Error(`${page}: no description meta tag to rewrite`);
  return html
    .replace(TITLE, `<title>${DOCS_HOME_TITLE}</title>`)
    .replace(DESCRIPTION, `<meta name="description" content="${DOCS_HOME_DESCRIPTION}"/>`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  for (const page of DOCS_HOME_PAGES) {
    const file = join(root, 'docs', 'api', page);
    writeFileSync(file, rewriteDocsHomeHead(readFileSync(file, 'utf8'), `docs/api/${page}`));
  }
}
