/**
 * The blog's Markdown: front matter and the subset of Markdown its posts
 * are written in (src/server/blog/posts/), turned into the markup the
 * blog's pages hold (src/server/blog/blog.ts).
 *
 * Posts are files of this repository, so the subset is what they use and
 * no more: headings, paragraphs, lists, block quotes, fenced code, pipe
 * tables, pictures, rules, links, inline code, bold and italic. Every
 * character of a post's text is escaped, and raw HTML in a post prints as
 * text. A link's address is kept only when it is a web address, a path on
 * the site or an anchor; any other address prints as plain words.
 *
 * Front matter is the `---` block at the top of a file: one `key: value`
 * a line, a value in double quotes when it holds a colon, and a list as
 * `key:` followed by `  - item` lines or as `[a, b]` on the key's line.
 */

/** A post's front matter: each key's text, or its list of texts. */
export type FrontMatter = Record<string, string | string[]>;

/** A heading of a post's body: its level, the id it links by and its words. */
export interface Heading {
  level: 2 | 3 | 4;
  id: string;
  text: string;
}

/** A post's body as markup, with what the pages around it need from it. */
export interface Rendered {
  /** The body's markup. */
  html: string;
  /** Every h2, h3 and h4, in order, for the table of contents. */
  headings: Heading[];
  /** How many words the body holds, code included. */
  words: number;
  /** The first paragraph's words, with no markup. */
  firstParagraph: string;
}

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Text made safe to write into markup, as an element's words or an attribute's value. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

function unquote(value: string): string {
  const v = value.trim();
  if (v.length >= 2 && ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))) {
    return v.slice(1, -1).replace(/\\"/g, '"');
  }
  return v;
}

/**
 * The front matter of a file and the body after it. A file that does not
 * open with `---` has no front matter: its whole text is the body.
 */
export function splitFrontMatter(source: string): { data: FrontMatter; body: string } {
  const text = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!text.startsWith('---\n')) return { data: {}, body: text };
  const end = text.indexOf('\n---', 4);
  if (end === -1) return { data: {}, body: text };
  const block = text.slice(4, end);
  const afterFence = text.indexOf('\n', end + 4);
  const body = afterFence === -1 ? '' : text.slice(afterFence + 1);
  const data: FrontMatter = {};
  let listKey: string | null = null;
  for (const line of block.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    const item = line.match(/^\s+-\s+(.*)$/);
    if (item && listKey) {
      (data[listKey] as string[]).push(unquote(item[1]));
      continue;
    }
    const pair = line.match(/^([A-Za-z][A-Za-z0-9_-]*):\s*(.*)$/);
    if (!pair) continue;
    const [, key, raw] = pair;
    const value = raw.trim();
    if (value === '') {
      data[key] = [];
      listKey = key;
    } else if (value.startsWith('[') && value.endsWith(']')) {
      data[key] = value.slice(1, -1).split(',').map((part) => unquote(part)).filter((part) => part !== '');
      listKey = null;
    } else {
      data[key] = unquote(value);
      listKey = null;
    }
  }
  return { data, body };
}

/** An id for a heading: its letters and digits in lower case, each run of anything else one dash. */
export function slugOf(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'section';
}

/** Whether a link's address is one a post may hold: a web address, a path on the site, an anchor or an email address. */
function safeHref(href: string): boolean {
  return /^(https?:\/\/|\/(?!\/)|#|mailto:)/i.test(href);
}

/** Whether an address leaves the site, so its link opens in a new tab as the site's other pages' links to other sites do. */
function leavesSite(href: string, origin: string): boolean {
  return /^https?:\/\//i.test(href) && !href.startsWith(origin + '/') && href !== origin;
}

interface InlineOptions { origin: string }

/**
 * The inline markup of one line or paragraph of text: code spans first (their
 * words are kept as written), then, in the rest, pictures, links, bold and
 * italic. Underscores never mark italic, so a snake_case name prints whole.
 */
export function renderInline(text: string, options: InlineOptions): string {
  const parts = text.split(/(`+[^`]*?`+)/g);
  return parts.map((part, index) => {
    if (index % 2 === 1) {
      const code = part.replace(/^`+|`+$/g, '');
      return `<code>${escapeHtml(code)}</code>`;
    }
    let html = escapeHtml(part);
    // Pictures inside a line: ![words](address).
    html = html.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, alt: string, src: string) => {
      const address = src.replace(/&amp;/g, '&');
      if (!safeHref(address)) return alt;
      return `<img src="${escapeHtml(address)}" alt="${alt}" loading="lazy" decoding="async">`;
    });
    // Links: [words](address).
    html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (whole, words: string, href: string) => {
      const address = href.replace(/&amp;/g, '&');
      if (!safeHref(address)) return words;
      const away = leavesSite(address, options.origin) ? ' target="_blank" rel="noopener"' : '';
      return `<a href="${escapeHtml(address)}"${away}>${words}</a>`;
    });
    html = html.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<em>$2</em>');
    return html;
  }).join('');
}

/** The words of a piece of inline Markdown, with no markup: for a heading's id, an excerpt or a count. */
export function plainText(text: string): string {
  return text
    .replace(/`+([^`]*?)`+/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+?)\*\*/g, '$1')
    .replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function countWords(text: string): number {
  return (text.match(/[A-Za-z0-9][A-Za-z0-9'’.,$%-]*/g) ?? []).length;
}

/** The cells of one row of a pipe table. */
function cells(line: string): string[] {
  let row = line.trim();
  if (row.startsWith('|')) row = row.slice(1);
  if (row.endsWith('|') && !row.endsWith('\\|')) row = row.slice(0, -1);
  const out: string[] = [];
  let cell = '';
  let inCode = false;
  for (let i = 0; i < row.length; i++) {
    const c = row[i];
    if (c === '`') inCode = !inCode;
    if (c === '\\' && row[i + 1] === '|') { cell += '|'; i++; continue; }
    if (c === '|' && !inCode) { out.push(cell.trim()); cell = ''; continue; }
    cell += c;
  }
  out.push(cell.trim());
  return out;
}

const TABLE_RULE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const FENCE = /^```\s*([A-Za-z0-9_+-]*)\s*$/;
const HEADING = /^(#{1,4})\s+(.*?)\s*#*\s*$/;
const BULLET = /^[-*]\s+(.*)$/;
const NUMBERED = /^(\d+)[.)]\s+(.*)$/;
const RULE = /^(?:-{3,}|\*{3,})\s*$/;
const FIGURE = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/;

/** Options of a whole body's rendering. */
export interface RenderOptions {
  /** The site's address: a link to it opens in the same tab. */
  origin: string;
  /**
   * Ids a heading may not take, and every id the body has given so far: the
   * page's own ids around the post, and the headings already written,
   * including those inside a quotation. A body rendered on its own starts
   * from RESERVED_IDS.
   */
  usedIds?: Set<string>;
}

/** The ids the post page gives its own parts, which no heading of a post may take. */
export const RESERVED_IDS: readonly string[] = Object.freeze(['main-content', 'sp-title', 'bl-toc-title', 'bl-more-title', 'bl-jump-page']);

/**
 * A post's body as markup. A `#` heading is written as an h2, so the page's
 * title stays its one h1. A paragraph that is one picture with a title,
 * `![alt](address "caption")`, is a figure with that caption. A table sits
 * in a box of its own that scrolls sideways when the table is wider than the
 * column. Each heading gets an id from its words, made unique by a number.
 */
export function renderMarkdown(body: string, options: RenderOptions): Rendered {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  const headings: Heading[] = [];
  const used = options.usedIds ?? new Set<string>(RESERVED_IDS);
  let words = 0;
  let firstParagraph = '';
  const inline = (text: string) => renderInline(text, options);
  // A heading's id is its words' slug, or the slug with the first number
  // from 2 up that no heading and no part of the page has taken.
  const idFor = (text: string): string => {
    const base = slugOf(text);
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    return id;
  };

  let i = 0;
  const blank = (line: string | undefined) => line === undefined || line.trim() === '';
  const startsBlock = (line: string) => FENCE.test(line) || HEADING.test(line) || BULLET.test(line) || NUMBERED.test(line)
    || line.startsWith('>') || RULE.test(line.trim());

  while (i < lines.length) {
    const line = lines[i];
    if (blank(line)) { i++; continue; }

    const fence = line.match(FENCE);
    if (fence) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) code.push(lines[i++]);
      i++;
      const language = fence[1] ? ` data-language="${escapeHtml(fence[1])}"` : '';
      words += countWords(code.join(' '));
      out.push(`<div class="bl-code" data-text="other"><pre tabindex="0"${language}><code>${escapeHtml(code.join('\n'))}</code></pre></div>`);
      continue;
    }

    const heading = line.match(HEADING);
    if (heading) {
      const level = Math.max(2, heading[1].length) as 2 | 3 | 4;
      const text = plainText(heading[2]);
      const id = idFor(text);
      headings.push({ level, id, text });
      words += countWords(text);
      out.push(`<h${level} id="${id}" class="bl-h${level}" data-text="heading">${inline(heading[2])}</h${level}>`);
      i++;
      continue;
    }

    if (RULE.test(line.trim())) {
      out.push('<hr class="bl-rule">');
      i++;
      continue;
    }

    if (line.startsWith('>')) {
      const quoted: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) quoted.push(lines[i++].replace(/^>\s?/, ''));
      const inner = renderMarkdown(quoted.join('\n'), { ...options, usedIds: used });
      words += inner.words;
      out.push(`<blockquote class="bl-quote">${inner.html}</blockquote>`);
      continue;
    }

    if (line.includes('|') && TABLE_RULE.test(lines[i + 1] ?? '')) {
      const head = cells(line);
      const align = cells(lines[i + 1]).map((rule) => (rule.startsWith(':') && rule.endsWith(':') ? 'center' : rule.endsWith(':') ? 'right' : null));
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && !blank(lines[i]) && lines[i].includes('|')) rows.push(cells(lines[i++]));
      const style = (column: number) => (align[column] ? ` style="text-align:${align[column]}"` : '');
      const th = head.map((cell, column) => `<th scope="col"${style(column)}>${inline(cell)}</th>`).join('');
      const body = rows.map((row) => `<tr>${head.map((_, column) => `<td${style(column)}>${inline(row[column] ?? '')}</td>`).join('')}</tr>`).join('\n');
      words += countWords([...head, ...rows.flat()].map(plainText).join(' '));
      out.push(`<div class="bl-table" data-text="other" tabindex="0" role="region" aria-label="${escapeHtml(plainText(head.join(', ')))}"><table>\n<thead><tr>${th}</tr></thead>\n<tbody>\n${body}\n</tbody>\n</table></div>`);
      continue;
    }

    const bullet = line.match(BULLET);
    const numbered = line.match(NUMBERED);
    if (bullet || numbered) {
      const ordered = !!numbered;
      const items: string[] = [];
      const pattern = ordered ? NUMBERED : BULLET;
      const start = numbered ? Number(numbered[1]) : 1;
      while (i < lines.length) {
        const m = lines[i].match(pattern);
        if (m) {
          items.push(ordered ? m[2] : m[1]);
          i++;
        } else if (!blank(lines[i]) && /^\s{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += ' ' + lines[i].trim();
          i++;
        } else if (blank(lines[i]) && (lines[i + 1]?.match(pattern))) {
          i++;
        } else {
          break;
        }
      }
      words += countWords(items.map(plainText).join(' '));
      const tag = ordered ? 'ol' : 'ul';
      const startAttr = ordered && start !== 1 ? ` start="${start}"` : '';
      out.push(`<${tag} class="bl-list"${startAttr}>${items.map((item) => `<li data-text="body">${inline(item)}</li>`).join('')}</${tag}>`);
      continue;
    }

    // A paragraph: lines up to a blank line or the start of another block.
    const para: string[] = [line.trim()];
    i++;
    while (i < lines.length && !blank(lines[i]) && !startsBlock(lines[i]) && !(lines[i].includes('|') && TABLE_RULE.test(lines[i + 1] ?? ''))) {
      para.push(lines[i++].trim());
    }
    const text = para.join(' ');
    const figure = text.match(FIGURE);
    if (figure) {
      const [, alt, src, caption] = figure;
      if (safeHref(src)) {
        const captionHtml = caption ? `<figcaption data-text="other">${inline(caption)}</figcaption>` : '';
        words += countWords(caption ?? '');
        out.push(`<figure class="bl-figure"><img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">${captionHtml}</figure>`);
        continue;
      }
    }
    if (!firstParagraph) firstParagraph = plainText(text);
    words += countWords(plainText(text));
    out.push(`<p data-text="body">${inline(text)}</p>`);
  }

  return { html: out.join('\n'), headings, words, firstParagraph };
}
