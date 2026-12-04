import { useCallback, useEffect, useRef, type KeyboardEvent } from 'react';

/**
 * A disclosure whose panel opens over the report: Escape, a press outside
 * it and its Close key each close it. Escape and Close return focus to its
 * key; a press outside leaves focus where the press put it.
 */
export function useReportDisclosure() {
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const close = useCallback(() => {
    if (!disclosure.current?.open) return;
    disclosure.current.open = false;
    trigger.current?.focus();
  }, []);
  useEffect(() => {
    const onPress = (event: PointerEvent) => {
      const node = disclosure.current;
      if (node?.open && event.target instanceof Node && !node.contains(event.target)) node.open = false;
    };
    document.addEventListener('pointerdown', onPress);
    return () => document.removeEventListener('pointerdown', onPress);
  }, []);
  const onKeyDown = (event: KeyboardEvent<HTMLDetailsElement>) => {
    if (event.key !== 'Escape' || !disclosure.current?.open) return;
    close();
    event.stopPropagation();
  };
  // One menu of a row stands open at a time, whatever opened it: a press,
  // Enter or Space.
  const onToggle = () => {
    const node = disclosure.current;
    if (!node?.open) return;
    for (const other of node.parentElement?.querySelectorAll<HTMLDetailsElement>(':scope > details[open]') ?? []) {
      if (other !== node) other.open = false;
    }
  };
  return { disclosure, trigger, close, onKeyDown, onToggle };
}
