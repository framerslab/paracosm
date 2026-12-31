import { useStands } from './Loading';
import styles from './WordShape.module.scss';

/**
 * A bar in the place of words the page waits for, drawn line by line over
 * the words most likely to come, so their box has the size it will keep.
 * The words themselves are no part of the page: they are drawn by the
 * stylesheet, unseen, and nothing can read, find or copy them, so a wait
 * states nothing that may turn out otherwise.
 */
export function WordShape({ words, className }: { words: string; className?: string }) {
  return <span {...useStands<HTMLSpanElement>()} className={[styles.words, className].filter(Boolean).join(' ')}
    data-words={words} data-shape="" data-placeholder="" aria-hidden="true" />;
}
