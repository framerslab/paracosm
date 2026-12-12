/**
 * The link to the scenario file reference, in a new tab. Offline it is
 * words alone, and says when it comes back.
 */
import * as React from 'react';
import { SCENARIO_REFERENCE } from './scenarioReference.js';
import { useOnline } from '../../quickstart/first-screen/useOnline.js';

export function ReferenceLink({ className, noteClassName, menuItem = false, onFollow }: {
  className?: string;
  /** The class of the offline words. */
  noteClassName?: string;
  /** True inside a menu. */
  menuItem?: boolean;
  onFollow?: () => void;
}): JSX.Element {
  const online = useOnline();
  if (!online) {
    return (
      <span className={className} role={menuItem ? 'menuitem' : undefined} aria-disabled="true">
        Scenario file reference <span className={noteClassName}>Opens when you are back online.</span>
      </span>
    );
  }
  return (
    <a
      role={menuItem ? 'menuitem' : undefined}
      className={className}
      href={SCENARIO_REFERENCE}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Scenario file reference, opens in a new tab"
      onClick={onFollow}
    >
      Scenario file reference
    </a>
  );
}
