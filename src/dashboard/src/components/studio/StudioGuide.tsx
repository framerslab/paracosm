/**
 * Onboarding guide rendered above the Studio drop zone. Explains how to
 * save a run and open it in Studio. Links to Settings and shows a
 * RunArtifact example.
 *
 * @module paracosm/dashboard/studio/StudioGuide
 */
import * as React from 'react';
import styles from './StudioTab.module.scss';

const EXAMPLE_ARTIFACT = `{
  "schemaVersion": "1.0.0",
  "artifactId": "01J2A8R0K9P3F7HXC4ZDM3WQYV",
  "scenario": {
    "id": "frontier-ai-lab",
    "name": "Frontier AI Lab",
    "departments": 4
  },
  "setup": {
    "turns": 20,
    "seed": 42,
    "startTime": "2025-04-30T09:00:00Z",
    "timePerTurn": 86400,
    "population": 18
  },
  "actor": {
    "kind": "openai",
    "model": "gpt-4o-mini"
  },
  "events": [
    {
      "turn": 1,
      "kind": "actor.action",
      "actorId": "alice",
      "summary": "Reviews Q1 budget; flags compute overrun",
      "ts": "2025-04-30T09:00:00Z"
    },
    {
      "turn": 1,
      "kind": "actor.message",
      "actorId": "bob",
      "to": ["alice"],
      "text": "Confirming the H100 cluster spend. We are 18% over plan."
    }
  ],
  "results": {
    "kpis": { "morale": 0.74, "throughput": 0.61 },
    "completed": true
  },
  "verdict": {
    "kind": "judge.verdict",
    "label": "plausible",
    "score": 0.82,
    "rationale": "Roles consistent with departmental authority; arithmetic checks out."
  }
}`;

export function StudioGuide({ onOpenSettings }: { onOpenSettings: () => void }): JSX.Element {
  function openSettings(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpenSettings();
  }

  return (
    <section className={styles.guide} aria-label="How to author a RunArtifact JSON">
      <div className={styles.guideHead}>
        <h3 className={styles.guideTitle}>How to get a RunArtifact JSON</h3>
        <p className={styles.guideSub}>
          Studio opens run files so you can inspect them. With a <code>RunArtifact</code>, you can also promote a run to the Library, branch it, or compare it with another.
        </p>
      </div>

      <ol className={styles.guideSteps}>
        <li>
          <strong>Choose a scenario on Run.</strong> Use the Scenario picker or select Write your own.
        </li>
        <li>
          <strong>Press Start.</strong> The run plays on Watch.
        </li>
        <li>
          <strong>Save the run file.</strong> Open the run actions menu and select Save to download the JSON file.
        </li>
        <li>
          <strong>Open the file in Studio.</strong> Select Open a run file and pick the JSON you downloaded.
        </li>
      </ol>

      <div className={styles.guideCtaRow}>
        <a
          href="?tab=settings"
          onClick={openSettings}
          className={`${styles.guideCtaSecondary} ${styles.settingsKey}`}
        >
          Open Settings
        </a>
        <a
          href="https://github.com/framerslab/paracosm/blob/master/docs/COOKBOOK.md"
          target="_blank"
          rel="noopener noreferrer"
          className={styles.guideCtaSecondary}
        >
          Read the cookbook
        </a>
        <a
          href="https://github.com/framerslab/paracosm/tree/master/scenarios"
          target="_blank"
          rel="noopener noreferrer"
          className={styles.guideCtaSecondary}
        >
          Browse example scenarios
        </a>
      </div>

      <details className={styles.guideExample}>
        <summary>Show an example RunArtifact</summary>
        <pre className={styles.guideExampleCode}>
          <code>{EXAMPLE_ARTIFACT}</code>
        </pre>
        <p className={styles.guideExampleNote}>
          Real artifacts include the full event log, the per-turn snapshot of every actor, KPIs, and the judge verdict. The shape matches the <code>RunArtifact</code> Zod schema in <code>schema/index.ts</code>; bundles are a JSON array of artifacts.
        </p>
      </details>
    </section>
  );
}
