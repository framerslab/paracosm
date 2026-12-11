/**
 * The blog's one script (served at /brand/blog.js on the blog's pages,
 * src/server/blog/blog.ts): each table in a post sorts by a press on one of
 * its column headers, ascending on the first press and descending on the
 * next, with the header's aria-sort saying which. A column of figures sorts
 * by number and any other by its words. Without the script a table reads in
 * the order it was written. A header with no words takes no sort key.
 *
 * Plain JavaScript with no import, so the page loads it with no build step.
 */

const words = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** A cell's value to sort by: its number when the cell is one figure ($, %, + and commas aside), and its words. */
function valueOf(cell) {
  const text = (cell ? cell.textContent || '' : '').trim();
  const figure = text.replace(/[$,%\s]/g, '').replace(/^\+/, '');
  return { text, number: /^-?\d+(\.\d+)?$/.test(figure) ? Number(figure) : NaN };
}

function compare(a, b) {
  if (!Number.isNaN(a.number) && !Number.isNaN(b.number)) return a.number - b.number;
  return words.compare(a.text, b.text);
}

/** Gives a table's headers their sort keys. A table with one row or none has nothing to sort. */
function makeSortable(table) {
  const head = table.tHead && table.tHead.rows[0];
  const body = table.tBodies[0];
  if (!head || !body || body.rows.length < 2) return;
  const headers = Array.from(head.cells);
  headers.forEach((th, column) => {
    if (!th.textContent || !th.textContent.trim()) return;
    const key = document.createElement('button');
    key.type = 'button';
    key.className = 'bl-sort';
    while (th.firstChild) key.append(th.firstChild);
    th.append(key);
    th.setAttribute('aria-sort', 'none');
    key.addEventListener('click', () => {
      const ascending = th.getAttribute('aria-sort') !== 'ascending';
      for (const other of headers) if (other.hasAttribute('aria-sort')) other.setAttribute('aria-sort', 'none');
      th.setAttribute('aria-sort', ascending ? 'ascending' : 'descending');
      const rows = Array.from(body.rows);
      rows.sort((x, y) => {
        const order = compare(valueOf(x.cells[column]), valueOf(y.cells[column]));
        return ascending ? order : -order;
      });
      body.append(...rows);
    });
  });
}

for (const table of document.querySelectorAll('.bl-text .bl-table table')) makeSortable(table);
