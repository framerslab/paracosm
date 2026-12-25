import * as React from 'react';
import { useCallback, useId, useState } from 'react';
import { recipeLanguages, renderTsRecipe, renderCurlRecipe, type RecipeInput, type RecipeLanguage } from './view-as-code.js';
import styles from './ViewAsCodePanel.module.scss';

// `import * as React` keeps the SSR test runner happy. The dashboard's
// tsconfig sets `jsx: 'react-jsx'` so React is not directly referenced
// in compiled JSX, but `node --import tsx` falls through a different
// JSX transform path during the unit-test run that still expects
// `React` to be in scope (matches SimLayoutToggle and other tested
// components in this tree). Without this line, `node --test` errors
// with "ReferenceError: React is not defined" on render.
void React;

type Tab = RecipeLanguage;

/** Each tab's name, as its key and the Copy and Download keys say it. */
const LANGUAGE: Record<Tab, string> = { ts: 'TypeScript', curl: 'curl' };

interface ViewAsCodePanelProps extends RecipeInput {
  /** Mirrors the Quickstart input row's disabled flag. The toggle and
   *  copy stay clickable when disabled (the run that just kicked off
   *  is a perfectly good thing to copy a recipe of) but the toggle
   *  picks up a dimmed hover treatment for visual parity. */
  disabled?: boolean;
  /** Test seam: when set, the panel mounts already expanded. Production
   *  callers should leave this undefined so the panel starts collapsed. */
  initiallyExpanded?: boolean;
  /** Test seam: pre-select a tab. */
  initialTab?: Tab;
}

/**
 * Collapsible panel that renders the Quickstart form state as a
 * TypeScript or curl recipe. Mounted in the scenario detail drawer. It
 * shows a tab for each language the recipe is true in: a scenario that runs
 * on its server alone has the curl tab and no TypeScript tab.
 */
export function ViewAsCodePanel(props: ViewAsCodePanelProps) {
  const { disabled, initiallyExpanded = false, initialTab = 'ts', ...recipeState } = props;
  const [expanded, setExpanded] = useState<boolean>(initiallyExpanded);
  const [chosen, setTab] = useState<Tab>(initialTab);
  const [copyState, setCopyState] = useState<'idle' | 'ok' | 'fail'>('idle');

  const languages = recipeLanguages(recipeState);
  // A tab the recipe has no language for is never the one shown.
  const tab: Tab = languages.includes(chosen) ? chosen : languages[0];
  const activeCode = expanded ? (tab === 'ts' ? renderTsRecipe(recipeState) : renderCurlRecipe(recipeState)) : '';
  const language = LANGUAGE[tab];
  const prefix = useId();

  const handleDownload = () => {
    const file = new Blob([activeCode], { type: 'text/plain' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = tab === 'ts' ? 'scenario.ts' : 'scenario.sh';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
      setCopyState('ok');
    } catch {
      setCopyState('fail');
    }
    window.setTimeout(() => setCopyState('idle'), 1500);
  }, [activeCode]);

  const panelId = prefix + '-recipe';
  const tabId = (each: Tab) => `${prefix}-${each}`;

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={expanded}
        aria-controls={panelId}
        disabled={disabled}
        onClick={() => setExpanded(v => !v)}
      >
        {expanded ? 'Hide code' : 'View as code'}
      </button>

      {expanded && (
        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={tabId(tab)}
          className={styles.panel}
        >
          <div className={styles.tabRow} role="tablist" aria-label="Recipe language">
            {languages.map(each => (
              <button
                key={each}
                type="button"
                id={tabId(each)}
                role="tab"
                aria-pressed={tab === each}
                aria-selected={tab === each}
                aria-controls={panelId}
                className={styles.tabPill}
                onClick={() => setTab(each)}
              >
                {LANGUAGE[each]}
              </button>
            ))}
          </div>
          <div className={styles.tabRow}>
            <button type="button" className={styles.copyBtn} onClick={handleDownload} aria-label={`Download ${language} recipe`}>Download</button>
            <button
              type="button"
              className={styles.copyBtn}
              onClick={handleCopy}
              aria-label={`Copy ${language} recipe`}
            >
              {copyState === 'ok' ? 'Copied ✓' : copyState === 'fail' ? 'Press ⌘C' : 'Copy'}
            </button>
          </div>
          <pre data-ai-generated={recipeState.compiledScenario ? "true" : undefined} className={styles.code}><code>{activeCode}</code></pre>
        </div>
      )}
    </div>
  );
}
