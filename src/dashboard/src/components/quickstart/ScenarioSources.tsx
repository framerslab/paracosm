import type { CompileStatus } from './compile-poll';
import styles from './BriefCompiler.module.scss';

function safeLink(link: string): string | undefined {
  try {
    const url = new URL(link);
    if ((url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password) return url.href;
  } catch {
    // An invalid source is omitted.
  }
}

export function ScenarioSources({ status }: { status: CompileStatus }) {
  const searches = (status.searches ?? []).map(search => ({
    sequence: search.sequence,
    text: search.status === 'failed' ? `Search unavailable: ${search.provider ?? 'provider'}`
      : search.query && search.status === 'generating' ? `Searching: ${search.query}` : null,
  }));
  const sources = (status.sources ?? []).flatMap(source => {
    const href = safeLink(source.link);
    return href ? [{
      sequence: source.sequence,
      text: <a href={href} target="_blank" rel="noreferrer">{source.title} · {source.domain}</a>,
    }] : [];
  });
  const log = [...searches, ...sources].filter(item => item.text !== null).sort((a, b) => a.sequence - b.sequence);
  if (!log.length) return null;
  return <ul className={styles.log} aria-label="Search and sources">
    {log.map(item => <li key={item.sequence}>{item.text}</li>)}
  </ul>;
}
