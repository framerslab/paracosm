import { useState } from 'react';
import type { RunProvenance } from '../../../../engine/schema/index.js';
import { downloadBlob } from '../../download';
import { exportProvenance, makeReportHtml, makeReportPdf, type Passage } from '../../exports/run-report';
import { useReportDisclosure } from './useReportDisclosure';
import styles from './ReportView.module.scss';

/** The report of the run on screen as a file: a page, a PDF, or the run's own record. */
export function ReportDownloads({ title, onSave, provenance, verdict, passages }: {
  title: string;
  onSave: () => void;
  provenance?: RunProvenance | null;
  verdict?: Record<string, unknown> | null;
  /** The whole report in words, every turn included, in the page's order (exports/report-passages.ts). */
  passages: () => Passage[];
}) {
  const [status, setStatus] = useState('');
  const [making, setMaking] = useState(false);
  const { disclosure, trigger, close, onKeyDown, onToggle } = useReportDisclosure();
  const download = async (format: 'html' | 'pdf') => {
    if (making) return;
    setMaking(true);
    setStatus(format === 'pdf' ? 'Making the PDF…' : 'Making the HTML…');
    try {
      const document = { title, passages: passages(), provenance: exportProvenance(provenance, verdict) };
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
      <summary ref={trigger} role="button">Download <span aria-hidden="true">▾</span></summary>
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
