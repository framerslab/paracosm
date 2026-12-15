/**
 * The link to the scenario file reference (docs/SCENARIO_FILE.md), shown in
 * Studio's creator.
 *
 * @module paracosm/dashboard/studio/creator/ReferenceLink
 */
import * as React from 'react';
import { SCENARIO_REFERENCE } from './scenarioReference.js';
import { useOnline } from '../../quickstart/first-screen/useOnline.js';

/**
 * The link to the scenario file reference, opened in a new tab. Offline it
 * is the link's words alone, marked as not available, with a line saying
 * it opens when the browser is back online.
 */
export function ReferenceLink({ className, noteClassName, menuItem = false, onFollow }: {
  /** The class of the link, or of its offline words. */
  className?: string;
  /** The class of the line said offline, that it opens when the browser is back online. */
  noteClassName?: string;
  /** True inside a menu: the link takes the menuitem role, online and offline. */
  menuItem?: boolean;
  /** Called when the link is followed, as a menu closes after a choice. */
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
