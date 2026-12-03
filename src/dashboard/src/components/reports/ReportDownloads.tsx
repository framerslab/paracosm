import { useRef, useState, type RefObject } from 'react';
import type { RunProvenance } from '../../../../engine/schema/index.js';
import { downloadBlob } from '../../download';
import { exportProvenance, makeReportHtml, makeReportPdf, type Passage } from '../../exports/run-report';
import styles from './ReportView.module.scss';

function passagesOf(root: HTMLElement): Passage[] {
  const passages: Passage[] = [];
  for (const section of root.querySelectorAll<HTMLElement>('#summary, #turns [id^="turn-"], #leaders, #report-details')) {
    const heading = section.querySelector('h2, h3')?.textContent?.trim() || (section.id.startsWith('turn-')
      ? `Turn ${section.id.slice(5)}` : section.id);
    const view = section.cloneNode(true) as HTMLElement;
    for (const control of view.querySelectorAll('button, select, input, nav, svg, canvas, label')) control.remove();
    // A detached recording may contain closed folds. Read their text too.
    const lines = Array.from(view.querySelectorAll<HTMLElement>('p, th, td, dt, dd, summary, div, span'))
      .flatMap(element => {
        const text = Array.from(element.childNodes)
          .filter(node => node.nodeType === Node.TEXT_NODE)
          .map(node => node.textContent?.trim()).filter(Boolean).join(' ');
        return text ? [{ heading: '', text, authored: Boolean(element.closest('[data-ai-generated="true"]')) }] : [];
      });
    if (lines.length > 0) passages.push({ heading, text: '', authored: false }, ...lines);
  }
  return passages;
}

/** Download formats for the recording currently on the Reports page. */
export function ReportDownloads({ report, title, onSave, provenance, verdict }: {
  report: RefObject<HTMLDivElement | null>;
  title: string;
  onSave: () => void;
  provenance?: RunProvenance | null;
  verdict?: Record<string, unknown> | null;
}) {
  const [status, setStatus] = useState('');
  const [making, setMaking] = useState(false);
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const download = async (format: 'html' | 'pdf') => {
    if (!report.current || making) return;
    setMaking(true);
    setStatus(format === 'pdf' ? 'Making the PDF…' : 'Making the HTML…');
    try {
      const document = { title, passages: passagesOf(report.current), provenance: exportProvenance(provenance, verdict) };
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
    <details ref={disclosure} className={styles.downloads} onKeyDown={event => {
      if (event.key !== 'Escape' || !disclosure.current?.open) return;
      disclosure.current.open = false;
      trigger.current?.focus();
      event.stopPropagation();
    }}>
      <summary ref={trigger} role="button">Download the report</summary>
      <div className={styles.downloadItems}>
        <button type="button" disabled={making} onClick={() => void download('html')}>HTML, the whole run</button>
        <button type="button" disabled={making} onClick={() => void download('pdf')}>PDF, for printing</button>
        <button type="button" onClick={onSave}>JSON, the run’s record</button>
        {status && <p role="status">{status}</p>}
      </div>
    </details>
  );
}
