/**
 * The Run tab's line for a scenario link (GET /sim/scenario/:id) opened in
 * a browser that keeps no cookie. The link's answer makes the scenario the
 * visitor's pick by a cookie and names it in the address as `pick=`; a
 * browser that keeps no cookie loads the server's default instead. Finding
 * `pick=` and a scenario on screen that is another, the tab says which
 * scenario the link opens and which one Run shows, so the default is never
 * taken for the linked scenario. The address loses `pick=` once it is read.
 *
 * @module paracosm/dashboard/quickstart/first-screen/LinkedScenarioNote
 */
import { useEffect, useState } from 'react';
import { useScenarioContext, useScenarioReady } from '../../../App';
import { WarningGlyph } from './marks';
import { linkedScenarioLine } from './words';
import styles from './LinkedScenarioNote.module.scss';

/** The address parameter the scenario link's answer names its scenario in. */
export const PICK_PARAM = 'pick';

/** The line, shown while the scenario on screen is not the one the link named. */
export function LinkedScenarioNote() {
  const scenario = useScenarioContext();
  const ready = useScenarioReady();
  const [pick] = useState<string | null>(() => {
    try {
      return new URL(window.location.href).searchParams.get(PICK_PARAM);
    } catch {
      return null;
    }
  });
  const [linked, setLinked] = useState<string | null>(null);

  useEffect(() => {
    if (!pick || !ready) return undefined;
    const url = new URL(window.location.href);
    if (url.searchParams.has(PICK_PARAM)) {
      url.searchParams.delete(PICK_PARAM);
      window.history.replaceState(window.history.state, '', url.toString());
    }
    if (scenario.id === pick) {
      setLinked(null);
      return undefined;
    }
    // The linked scenario's name: any visitor who names its id reads it. An
    // id the server answers no scenario for (one deleted since, or never
    // there) is no link that opens anywhere, and a read that failed says
    // nothing of it, so the line stands only for a scenario the server holds.
    let current = true;
    void fetch(`/scenario?${new URLSearchParams({ id: pick })}`, { cache: 'no-store' })
      .then(res => (res.ok ? res.json() : null))
      .then((body: { labels?: { name?: unknown } } | null) => {
        if (!current) return;
        if (!body) {
          setLinked(null);
          return;
        }
        const name = body.labels?.name;
        setLinked(typeof name === 'string' && name.trim() ? name.trim() : pick);
      })
      .catch(() => {
        if (current) setLinked(null);
      });
    return () => {
      current = false;
    };
  }, [pick, ready, scenario.id]);

  if (!linked) return null;
  return (
    <p className={styles.note} role="status" data-testid="linked-scenario-note">
      <WarningGlyph className={styles.glyph} />
      <span data-text="body">{linkedScenarioLine(linked, scenario.labels.name)}</span>
    </p>
  );
}
