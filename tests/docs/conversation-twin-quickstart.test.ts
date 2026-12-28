/**
 * The conversation twin guide (docs/CONVERSATION_TWIN.md) holds what it says:
 * its quick start runs offline as printed and gives the lines printed under
 * it, the cookbook's record is that run's, its tables credit every item as
 * the item banks do, and its links name headings that are there.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import { ConversationRecordSchema, instruments } from '../../src/runtime/conversation-twin/index.js';
import type { ConversationRecord, Item } from '../../src/runtime/conversation-twin/index.js';

const DOCS = resolve(import.meta.dirname, '..', '..', 'docs');
const SUBPATH = pathToFileURL(resolve(import.meta.dirname, '../../src/runtime/conversation-twin/index.ts')).href;
const guide = readFileSync(join(DOCS, 'CONVERSATION_TWIN.md'), 'utf-8');
const cookbook = readFileSync(join(DOCS, 'COOKBOOK.md'), 'utf-8');

/** The part of a page from a heading to the next one of its level. */
function section(page: string, heading: string): string {
  const from = page.indexOf(`\n${heading}\n`);
  assert.notEqual(from, -1, `the page has the heading "${heading}"`);
  const level = heading.slice(0, heading.indexOf(' ') + 1);
  const to = page.indexOf(`\n${level}`, from + heading.length);
  return page.slice(from, to === -1 ? undefined : to);
}

/** The code of a part's fenced blocks in one language. */
function blocks(part: string, language: string): string[] {
  return [...part.matchAll(new RegExp(`^\`\`\`${language}\\n([\\s\\S]*?)^\`\`\`$`, 'gm'))].map(([, code]) => code);
}

/** Every value of an excerpt stands in the whole. An object may leave keys out; a list may not leave entries out. */
function assertExcerpt(excerpt: unknown, whole: unknown, at: string): void {
  if (excerpt === null || typeof excerpt !== 'object') {
    assert.equal(whole, excerpt, at);
    return;
  }
  assert.ok(whole !== null && typeof whole === 'object', `${at} is in the record`);
  if (Array.isArray(excerpt)) assert.equal((whole as unknown[]).length, excerpt.length, `${at}: entries`);
  for (const [key, value] of Object.entries(excerpt)) {
    assertExcerpt(value, (whole as Record<string, unknown>)[key], `${at}.${key}`);
  }
}

describe("the guide's quick start", () => {
  const [code] = blocks(section(guide, '## Quick start'), 'typescript');
  const folder = mkdtempSync(join(tmpdir(), 'paracosm-quickstart-'));
  const printed: string[] = [];
  let record: ConversationRecord;

  before(async () => {
    // The file a reader saves, with the package read from src/ and the record handed to this test.
    assert.ok(code.includes("from 'paracosm/conversation-twin'"));
    const file = join(folder, 'dalia.mts');
    writeFileSync(file, `${code.replace("'paracosm/conversation-twin'", JSON.stringify(SUBPATH))}\nexport { record };\n`);
    const log = mock.method(console, 'log', (line: string) => { printed.push(line); });
    // An example that reached for the network would fail here and not in a reader's hands.
    const network = mock.method(globalThis, 'fetch', () => { throw new Error('the quick start runs offline'); });
    try {
      ({ record } = (await import(pathToFileURL(file).href)) as { record: ConversationRecord });
    } finally {
      log.mock.restore();
      network.mock.restore();
    }
  });
  after(() => rmSync(folder, { recursive: true, force: true }));

  it('prints the lines the guide prints under it', () => {
    const [output] = blocks(section(guide, '## Quick start'), 'text');
    assert.deepEqual(printed, output.trimEnd().split('\n'));
  });

  it('returns a complete record, with the patience rule as the guide walks through it', () => {
    ConversationRecordSchema.parse(record);
    assert.equal(record.status, 'complete');
    const strikesAfter = record.sessions[1].turns.reduce<number[]>((counts, turn) => {
      if (turn.speaker === 'twin') counts.push((counts.at(-1) ?? 0) + ((turn.state?.frustration ?? 0) >= 2 ? 1 : 0));
      return counts;
    }, []);
    assert.deepEqual(strikesAfter, [0, 1, 2, 3, 4]);
    assert.deepEqual(record.sessions[1].anchorsNotReached, [5]);
  });

  it("is the run whose record the cookbook's section 8 prints", () => {
    const part = section(cookbook, '## 8. `runConversation`');
    const [input] = blocks(part, 'ts');
    const plan = input.slice(input.indexOf('const plan'), input.indexOf('\n};\n') + 4);
    assert.ok(code.includes(plan), "the cookbook's plan is the guide's");
    const [second, rest] = blocks(part, 'json').map((text) => JSON.parse(text) as unknown);
    assertExcerpt(second, record.sessions[1], 'sessions[1]');
    assertExcerpt(rest, record, 'record');
    assert.equal(record.calls.length, 16, 'the cookbook counts 16 calls');
  });
});

describe("the guide's tables of items", () => {
  const rows = guide.split('\n').filter((line) => line.startsWith('| `'));

  /** The one row that credits an item, by its id in the first column. */
  function rowOf(id: string): string {
    const found = rows.filter((row) => row.split(' | ')[0].includes(`\`${id}\``));
    assert.equal(found.length, 1, `one row credits ${id}`);
    return found[0];
  }

  /** What a row must say of an item. The two that share a question ask it once. */
  function assertCredited(item: Pick<Item, 'id' | 'source' | 'label' | 'adapted' | 'licence'>, row: string): void {
    assert.ok(row.includes(` | ${item.label} | `), `${item.id}: ${item.label}`);
    assert.ok(row.endsWith(` | ${item.licence} |`), `${item.id}: ${item.licence}`);
    assert.ok(row.includes(` | ${item.adapted === false ? 'Nothing.' : item.adapted} | `), `${item.id}: what was changed`);
    if (item.licence !== 'own wording') assert.ok(row.includes(`](${item.source.url})`), `${item.id}: a link to ${item.source.url}`);
  }

  it('hold every item of both questionnaires with its text, source, label, change and licence', () => {
    const { sessionQuestionnaireV1: session, endQuestionnaireV1: end } = instruments;
    for (const item of [...session.before, ...session.items, ...end.items]) {
      const row = rowOf(item.id);
      assert.ok(row.includes(item.text), `${item.id}: ${item.text}`);
      assertCredited(item, row);
    }
  });

  it('hold every inventory with its count and what its items share', () => {
    for (const [name, bank] of Object.entries({
      ipipHexaco240: instruments.ipipHexaco240, miniIpip20: instruments.miniIpip20, traitObserverV1: instruments.traitObserverV1,
    })) {
      const row = rowOf(`instruments.${name}`);
      assert.ok(row.includes(` | ${bank.items.length}, `), `${name}: ${bank.items.length} items`);
      for (const item of bank.items) assertCredited(item, row);
    }
  });
});

describe("the guide's words and links", () => {
  it('claims no forecast about people', () => {
    assert.doesNotMatch(guide, /predict/i);
    assert.doesNotMatch(guide, /(?:accuracy|parity)[^.|\n]*\d/i);
  });

  it('links headings that are there, from the guide and from the pages that link it', () => {
    const anchors = new Set([...guide.matchAll(/^#{1,3} (.+)$/gm)].map(([, title]) =>
      title.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-')));
    const linked = [...guide.matchAll(/\]\(#([^)]+)\)/g)].map(([, anchor]) => anchor);
    assert.ok(linked.length > 0);
    for (const page of ['COOKBOOK.md', 'FAQ.md', 'positioning/world-model-mapping.md']) {
      const from = [...readFileSync(join(DOCS, page), 'utf-8').matchAll(/\]\((?:\.\.\/)?CONVERSATION_TWIN\.md(?:#([^)]+))?\)/g)];
      assert.ok(from.length > 0, `${page} links the guide`);
      linked.push(...from.flatMap(([, anchor]) => (anchor === undefined ? [] : [anchor])));
    }
    for (const anchor of linked) assert.ok(anchors.has(anchor), `the guide has a heading for #${anchor}`);
    for (const [, path] of guide.matchAll(/https:\/\/github\.com\/framerslab\/paracosm\/blob\/master\/([^)#]+)/g)) {
      assert.ok(existsSync(resolve(DOCS, '..', path)), `${path} is in the repository`);
    }
  });
});
