import { useState, type RefObject } from 'react';
import type { RunProvenance } from '../../../../engine/schema/index.js';
import { downloadBlob } from '../../download';
import { exportProvenance, makeReportHtml, makeReportPdf, type Passage } from '../../exports/run-report';
import { useReportDisclosure } from './useReportDisclosure';
import styles from './ReportView.module.scss';

/**
 * Lines read from the run's data for the parts the page draws a window or a
 * page of at a time, or keeps in a closed fold: every forged tool, every
 * cited source and every leader's figures at the end.
 */
export interface ReportData {
  tools: string[];
  sources: string[];
  figures: string[];
}

/** The report's head and sections, in the order the page shows them. */
const SECTIONS = '[data-report-head], #summary, #turns, #leaders, #toolbox, #references, #report-details';
/**
 * What a reader presses, never reads, dropped from the file with the parts
 * the data lines stand for and the head's title, which the file's own title
 * holds.
 */
const LEFT_OUT = 'button, select, input, textarea, nav, svg, canvas, label, [aria-hidden="true"], [role="menu"], [data-report-data], [data-report-skip]';
const AI = '[data-ai-generated="true"]';
const BLOCKS = new Set([
  'ARTICLE', 'BLOCKQUOTE', 'DD', 'DETAILS', 'DIV', 'DL', 'DT', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'H1', 'H2', 'H3',
  'H4', 'H5', 'H6', 'HEADER', 'LI', 'OL', 'P', 'PRE', 'SECTION', 'SUMMARY', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH',
  'THEAD', 'TR', 'UL',
]);

const clean = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** An element's words, a space at each element's edge so names and figures never run together. */
function wordsOf(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  return Array.from(node.childNodes, child => (child.nodeType === Node.TEXT_NODE ? wordsOf(child) : ` ${wordsOf(child)} `)).join('');
}

const marked = (element: Element): boolean => Boolean(element.closest(AI) ?? element.querySelector(AI));

/** Each block of words as one line, headings as headings, a table row as one line of its cells. */
function linesOf(element: Element, out: Passage[]): void {
  if (element.matches('h1, h2, h3, h4, h5, h6, [data-report-heading]')) {
    const heading = clean(wordsOf(element));
    if (heading) out.push({ heading, text: '', authored: false });
    return;
  }
  if (element.tagName === 'TR') {
    const text = Array.from(element.children, cell => clean(wordsOf(cell))).filter(Boolean).join(' · ');
    if (text) out.push({ heading: '', text, authored: marked(element) });
    return;
  }
  const blocks = Array.from(element.children).some(child => BLOCKS.has(child.tagName) || child.matches('[data-report-heading]'));
  if (!blocks) {
    const text = clean(wordsOf(element));
    if (text) out.push({ heading: '', text, authored: marked(element) });
    return;
  }
  // Words beside blocks, such as a label before a list, read as a line of their own.
  let words = '';
  let authored = false;
  const flush = () => {
    const text = clean(words);
    if (text) out.push({ heading: '', text, authored: authored || Boolean(element.closest(AI)) });
    words = '';
    authored = false;
  };
  for (const child of Array.from(element.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      words += child.textContent ?? '';
    } else if (child instanceof Element && (BLOCKS.has(child.tagName) || child.matches('[data-report-heading]'))) {
      flush();
      linesOf(child, out);
    } else if (child instanceof Element) {
      words += ` ${wordsOf(child)} `;
      authored = authored || marked(child);
    }
  }
  flush();
}

/**
 * The report as the page shows it, in its order: every section's headings,
 * names, labels, figures and citation numbers, with each passage's
 * authorship. Closed folds are read too. The data lines stand in for the
 * windowed tool list, the sources and the paged end table, whole.
 */
export function passagesOf(root: HTMLElement, data: ReportData): Passage[] {
  const passages: Passage[] = [];
  const lines = (heading: string, texts: string[]) => {
    if (texts.length === 0) return;
    if (heading) passages.push({ heading, text: '', authored: false });
    for (const text of texts) passages.push({ heading: '', text, authored: false });
  };
  for (const section of root.querySelectorAll<HTMLElement>(SECTIONS)) {
    const view = section.cloneNode(true) as HTMLElement;
    for (const part of view.querySelectorAll(LEFT_OUT)) part.remove();
    linesOf(view, passages);
    if (section.id === 'leaders') lines('At the end', data.figures);
    if (section.id === 'toolbox') lines('', data.tools);
    if (section.id === 'references') lines('', data.sources);
  }
  return passages;
}

/** Download formats for the recording currently on the Reports page. */
export function ReportDownloads({ report, title, onSave, provenance, verdict, data }: {
  report: RefObject<HTMLDivElement | null>;
  title: string;
  onSave: () => void;
  provenance?: RunProvenance | null;
  verdict?: Record<string, unknown> | null;
  data: () => ReportData;
}) {
  const [status, setStatus] = useState('');
  const [making, setMaking] = useState(false);
  const { disclosure, trigger, close, onKeyDown, onToggle } = useReportDisclosure();
  const download = async (format: 'html' | 'pdf') => {
    if (!report.current || making) return;
    setMaking(true);
    setStatus(format === 'pdf' ? 'Making the PDF…' : 'Making the HTML…');
    try {
      const document = { title, passages: passagesOf(report.current, data()), provenance: exportProvenance(provenance, verdict) };
      const body = format === 'pdf' ? await makeReportPdf(document) : makeReportHtml(document);
      const blob = new Blob([body], { type: format === 'pdf' ? 'application/pdf' : 'text/html;charset=utf-8' });
      downloadBlob(blob, `paracosm-report.${format}`);
      setStatus(`Downloaded ${format.toUpperCase()}, ${new Intl.NumberFormat().format(blob.size)} bytes.`);
    } catch {
      setStatus(`Could not make the ${format.toUpperCase()}. Try again.`);
    } finally {
      setMaking(false);
    }
  };
  return (
    <details ref={disclosure} className={styles.downloads} onKeyDown={onKeyDown} onToggle={onToggle}>
      <summary ref={trigger} role="button">Download the report</summary>
      <div className={styles.popPanel}>
        <div className={styles.popHead}>
          <span>Download the report</span>
          <button type="button" onClick={close}>Close</button>
        </div>
        <button type="button" disabled={making} onClick={() => void download('html')}>HTML, the whole run</button>
        <button type="button" disabled={making} onClick={() => void download('pdf')}>PDF, for printing</button>
        <button type="button" onClick={onSave}>JSON, the run’s record</button>
        {status && <p role="status">{status}</p>}
      </div>
    </details>
  );
}
