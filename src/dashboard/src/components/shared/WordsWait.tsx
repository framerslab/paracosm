/**
 * A quiet bar in the place of words that are on their way.
 *
 * It is as long as the words `like` would be, in the type of the element it
 * stands in, and it wraps where they would, so a line or a paragraph has its
 * height before its words come and nothing moves as they land. `like` is a
 * sentence of the length that is to come: it is drawn over by the bar, and it
 * is no text of the page, so nobody reads or hears it.
 *
 * It asks nothing of the page it is drawn on, so the build can write it into
 * the page's HTML.
 *
 * @module paracosm/dashboard/components/shared/WordsWait
 */
import styles from './WordsWait.module.scss';

export function WordsWait({ like, className }: { like: string; className?: string }) {
  return <span className={[styles.words, className].filter(Boolean).join(' ')} data-words={like} data-placeholder="" aria-hidden="true" />;
}
