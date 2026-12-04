/**
 * Studio tab — drag-drop a RunArtifact JSON, render via the existing
 * static-mode adapters, and expose Promote-to-Library + Compare-against-
 * Library actions.
 *
 * @module paracosm/dashboard/studio/StudioTab
 */
import * as React from 'react';
import styles from './StudioTab.module.scss';
import { FileDropArea } from '../files/FileDropArea.js';
import tabStyles from '../quickstart/RunSectionTabs.module.scss';
import { StudioArtifactView } from './StudioArtifactView.js';
import { StudioBundleView } from './StudioBundleView.js';
import { useStudioPromote, type PromoteResult } from './useStudioPromote.js';
import { CompareModal } from '../compare/CompareModal.js';
import { BranchesTab } from '../branches/BranchesTab.js';
import { setSubTabUrlParam } from '../../tab-routing.js';
import { parseStudioValue, type StudioInput } from './parseStudioInput.js';
import type { RunArtifact } from '../../../../engine/schema/index.js';

type StudioSubTab = 'author' | 'branches';

const STUDIO_SUB_TABS = [
  { id: 'author' as const, label: 'Author' },
  { id: 'branches' as const, label: 'Branches' },
];

const FILE_KINDS = [
  { name: 'Saved run', destination: 'Opens on Watch' },
  { name: 'Bundle of runs', destination: 'Opens in Studio' },
];

interface LoadedState {
  input: Extract<StudioInput, { kind: 'single' | 'bundle' }>;
  filename: string;
  promote: PromoteResult | null;
}

/** The Studio tab's entry point and dashboard file picker. */
export interface StudioTabProps {
  beginFile: (opener?: HTMLButtonElement) => () => boolean;
  openRun: (file: File) => Promise<string | void>;
  runLive: boolean;
  openingRun: boolean;
  /** Sub-tab to land on when the tab mounts. Used by tab-routing
   *  redirects: `?tab=branches` lands on `studio?subTab=branches`
   *  for backward compat with deep links from before the merge. */
  initialSubTab?: StudioSubTab;
}

/** Opens saved Watch runs and shows Studio's artifact viewer and Branches. */
export function StudioTab({ initialSubTab = 'author', beginFile, openRun, runLive, openingRun }: StudioTabProps): JSX.Element {
  const [subTab, setSubTab] = React.useState<StudioSubTab>(initialSubTab);
  // Persist the sub-tab choice in the URL so a page refresh or shared
  // link lands the user back on the same Branches / Author panel.
  // 'author' is the default; omit the param for that case so the URL
  // stays clean, only push '?sub=branches' for the non-default.
  const handleSubTabChange = React.useCallback((next: StudioSubTab) => {
    setSubTab(next);
    setSubTabUrlParam(next === 'author' ? null : next);
  }, []);
  const [loaded, setLoaded] = React.useState<LoadedState | null>(null);
  const [compareOpen, setCompareOpen] = React.useState(false);
  const promote = useStudioPromote();

  const loadedBar = React.useRef<HTMLElement>(null);
  const loadedInput = loaded?.input;
  React.useLayoutEffect(() => {
    if (loadedInput) loadedBar.current?.focus({ preventScroll: true });
  }, [loadedInput]);

  function openFile(value: unknown, file: File) {
    const input = parseStudioValue(value, file.size);
    if (input.kind !== 'error') {
      setLoaded({ input, filename: file.name, promote: null });
      return;
    }
    if (input.bundleLimit) return input.message;
    // Scenario definitions also have an events array. Saved runs contain
    // recorded frames with a type, rather than entries in an event catalog.
    if (
      value && typeof value === 'object' && 'events' in value && Array.isArray(value.events) &&
      value.events.some((event: unknown) =>
        event !== null && typeof event === 'object' && 'type' in event && typeof event.type === 'string'
      )
    ) {
      return openRun(file);
    }
    return 'This JSON is not a run or a bundle of runs.';
  }

  const onPromoteSingle = React.useCallback(async () => {
    if (!loaded || loaded.input.kind !== 'single') return;
    const result = await promote.promoteSingle(loaded.input.artifact);
    // Functional updater so a state change between the await and the
    // resolve (e.g. user dropped a different file) merges into the
    // latest state instead of overwriting it with the stale `loaded`.
    if (result) setLoaded((prev) => (prev ? { ...prev, promote: result } : prev));
  }, [loaded, promote]);

  const onPromoteBundle = React.useCallback(async () => {
    if (!loaded || loaded.input.kind !== 'bundle') return;
    const result = await promote.promoteBundle(loaded.input.artifacts);
    if (result) setLoaded((prev) => (prev ? { ...prev, promote: result } : prev));
  }, [loaded, promote]);

  const onCompare = React.useCallback(() => setCompareOpen(true), []);

  const reset = React.useCallback(() => {
    setLoaded(null);
    setCompareOpen(false);
  }, []);

  const extraArtifacts: RunArtifact[] | undefined = (() => {
    if (!loaded) return undefined;
    if (loaded.input.kind === 'single') return [loaded.input.artifact];
    return loaded.input.artifacts;
  })();

  // bundleId for CompareModal: prefer the freshly-Promoted bundleId
  // (so the bundle's full Library context loads). Otherwise null —
  // CompareModal renders the extras-only path.
  const compareBundleId: string | null = (() => {
    if (loaded?.promote?.kind === 'bundle') return loaded.promote.bundleId;
    return null;
  })();

  return (
    <div className={styles.tab}>
      <div className={tabStyles.row}>
        <div className={tabStyles.tabs}>
          <div role="tablist" aria-label="Studio sub-navigation" className={tabStyles.list}>
            {STUDIO_SUB_TABS.map(({ id, label }, index) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`studio-tab-${id}`}
                aria-selected={subTab === id}
                aria-controls={`studio-panel-${id}`}
                data-chosen={subTab === id}
                className={`${tabStyles.tab} ${styles.tabKey}`}
                tabIndex={subTab === id ? 0 : -1}
                onClick={() => handleSubTabChange(id)}
                onKeyDown={(event) => {
                  const next = event.key === 'Home' ? 0 : event.key === 'End' ? 1
                    : event.key === 'ArrowLeft' || event.key === 'ArrowRight' ? 1 - index : undefined;
                  if (next === undefined) return;
                  event.preventDefault();
                  const nextId = STUDIO_SUB_TABS[next].id;
                  handleSubTabChange(nextId);
                  document.getElementById(`studio-tab-${nextId}`)?.focus();
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div id="studio-panel-branches" role="tabpanel" aria-labelledby="studio-tab-branches" hidden={subTab !== 'branches'}>
        {subTab === 'branches' && <BranchesTab />}
      </div>
      <div id="studio-panel-author" role="tabpanel" aria-labelledby="studio-tab-author" hidden={subTab !== 'author'}>
        {subTab === 'author' && !loaded && (
          <FileDropArea
            instruction="Drop a saved run or a bundle of runs. Bundles can be up to 10 MB."
            fileKinds={FILE_KINDS}
            onPick={beginFile}
            onOpen={openFile}
            message={openingRun ? 'Opening the run on Watch…' : undefined}
            note={runLive ? 'A run opens once the run on screen ends.' : undefined}
          />
        )}
        {subTab === 'author' && loaded && (
          <>
            <section className={styles.loadedBar} tabIndex={-1} ref={loadedBar} aria-label="Loaded file">
              <span role="status" className="sr-only">
                {loaded.input.kind === 'bundle' ? `Opening the bundle of ${loaded.input.artifacts.length} runs in Studio…` : 'Run opened in Studio.'}
              </span>
              <span>
                <strong>{loaded.filename}</strong>
                {' · '}
                {loaded.input.kind === 'single' ? 'single artifact' : `bundle of ${loaded.input.artifacts.length}`}
                {loaded.promote && (loaded.promote.kind === 'single'
                  ? loaded.promote.alreadyExisted
                    ? ' · already in Library'
                    : ' · added to Library'
                  : ` · added to Library (${loaded.promote.runIds.length} runs)`)}
              </span>
              <button type="button" className={styles.bundleDrillBack} onClick={reset}>
                Drop another
              </button>
            </section>
            {promote.error && (
              <div className={styles.errorBanner} role="alert">{promote.error}</div>
            )}
            {loaded.input.kind === 'single' && (
              <StudioArtifactView
                artifact={loaded.input.artifact}
                onPromote={onPromoteSingle}
                onCompare={onCompare}
                promoteBusy={promote.busy}
                alreadyExisted={loaded.promote?.kind === 'single' && loaded.promote.alreadyExisted}
              />
            )}
            {loaded.input.kind === 'bundle' && (
              <StudioBundleView
                artifacts={loaded.input.artifacts}
                bundleId={loaded.input.bundleId}
                onPromote={onPromoteBundle}
                onCompare={onCompare}
                promoteBusy={promote.busy}
                alreadyExisted={loaded.promote?.kind === 'bundle' && loaded.promote.alreadyExisted.every(Boolean)}
              />
            )}
          </>
        )}
      </div>
      <CompareModal
        bundleId={compareBundleId}
        extraArtifacts={extraArtifacts}
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
      />
    </div>
  );
}
