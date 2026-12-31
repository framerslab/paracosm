import { createElement, useEffect, useState, type ComponentType, type ReactNode } from 'react';
import { BrokenLinkMark } from '../quickstart/first-screen/marks';
import { useOnline } from '../quickstart/first-screen/useOnline';
import { LoadProblem, PlaceholderFrame, useHeldFor, useLoadingPhase, useRetry } from '../shared/Loading';
import { opensAnotherPage, watchOpens, WatchPlaceholder, type WatchOpens } from '../sim/WatchPlaceholder';
import { ReportsPlaceholder } from '../reports/ReportsPlaceholder';
import { VizPlaceholder } from '../viz/VizPlaceholder';
import { useFeedArrivals } from '../../hooks/feedArrivals';
import { savedSessions } from '../../hooks/useSessions';
import { watchPlaceFromHref } from '../../tab-routing';
import { entryScriptUrl, reloadIfTabFileGone } from './tabReload';
import { TAB_LOADING, TAB_OFFLINE, TAB_FAILED, TAB_RUN_FAILED, TAB_STALLED, TAB_SCENARIO_RETRYING, TRY_AGAIN, TRYING } from './frameWords';
import styles from './lazyTab.module.scss';

/** How long a feed may stay failed before the tab says so: a feed that
 *  recovers by itself within this time shows no failure. */
export const FEED_FAILURE_HOLD_MS = 2_000;

/** A failed module fetch can stay in the browser's module map for this page. */
function failedModuleUrl(error: unknown): URL | undefined {
  if (!(error instanceof TypeError)) return;
  const match = error.message.match(/^(?:Failed to fetch dynamically imported module|error loading dynamically imported module): (https?:\/\/\S+)$/i);
  if (!match) return;
  const url = new URL(match[1]);
  if (url.origin === window.location.origin) return url;
}

/**
 * The stylesheet links that answered with an error. A link with no sheet may
 * also still be loading, and a link that is taken out of the page while it
 * loads never answers: whoever waits on it (this file or the bundler's
 * preload helper) would wait for good. So only a link seen failing is put
 * back. A capture listener on the document hears the error events of every
 * link, as they do not bubble.
 */
const failedStylesheets = new WeakSet<HTMLLinkElement>();
if (typeof document !== 'undefined') {
  document.addEventListener('error', event => {
    const link = event.target;
    if (link instanceof HTMLLinkElement && link.rel === 'stylesheet') failedStylesheets.add(link);
  }, true);
}

/**
 * Puts back every stylesheet of this site that failed to load, and waits for
 * those another tab is putting back. A retry from a new module URL skips the
 * bundler's preload helper, which would otherwise ask for the tab's
 * stylesheets, so the tab would show unstyled.
 */
function reloadFailedStylesheets(): Promise<unknown> {
  const failed = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'))
    .filter(link => failedStylesheets.has(link) && new URL(link.href, window.location.href).origin === window.location.origin);
  return Promise.all([...stylesheetsReloading.values(), ...failed.map(reloadStylesheet)]);
}

/**
 * The stylesheets being put back, by address, shared by every tab: a tab
 * that retries while another tab's stylesheet is still on its way waits for
 * that request. Replacing its link instead could leave the first tab's
 * request without an answer for good.
 */
const stylesheetsReloading = new Map<string, Promise<void>>();

function reloadStylesheet(link: HTMLLinkElement): Promise<void> {
  const href = link.href;
  const reloading = stylesheetsReloading.get(href);
  if (reloading) return reloading;
  const request = new Promise<void>((resolve, reject) => {
    const fresh = document.createElement('link');
    fresh.rel = 'stylesheet';
    fresh.href = href;
    fresh.addEventListener('load', () => resolve(), { once: true });
    fresh.addEventListener('error', () => reject(new Error('Unable to load the stylesheet ' + href)), { once: true });
    link.replaceWith(fresh);
  }).finally(() => { stylesheetsReloading.delete(href); });
  stylesheetsReloading.set(href, request);
  return request;
}

/** A tab with its code in a file of its own: the component, and `load`, which asks for the file ahead of the tab's opening. */
export type LazyTabComponent<P> = ComponentType<P> & {
  /**
   * Settles once the file is in or has failed. A failure here is left for the
   * tab's opening, which asks for the file again and says what went wrong.
   */
  load(): Promise<void>;
};

/**
 * A tab whose module loads the first time the tab opens, or ahead of it
 * (`load`), then stays loaded for the page. `load` imports the module,
 * `name` is the component it exports and `placeholder` draws what the tab
 * shows while the module loads, from the props the tab is given. Offline the
 * tab says it loads once the page is back online; after a failure it offers
 * Try again, which fetches a failed module again from a new module URL and
 * puts back any stylesheet that failed with it. A failure whose file the
 * server answers is gone (a page open across releases, older than the files
 * a release keeps) reloads the page once instead, on the same tab, so the
 * page asks for the current release's files (./tabReload.ts).
 */
export function lazyTab<P extends object, Name extends string>(
  load: () => Promise<Record<Name, ComponentType<P>>>,
  name: Name,
  placeholder: (props: P) => ReactNode,
): LazyTabComponent<P> {
  type TabModule = Record<Name, ComponentType<P>>;
  let loaded: TabModule | undefined;
  let failedUrl: URL | undefined;
  let pending: Promise<TabModule> | undefined;
  let retries = 0;
  /** Whether the module was asked for before, so a stylesheet may have failed with it. */
  let attempted = false;

  /** One request at a time: whoever asks while one is on its way waits for that one. */
  function requestTab(): Promise<TabModule> {
    if (!pending) {
      let importTab: () => Promise<TabModule> = load;
      if (failedUrl) {
        // The fragment gives the browser a new module URL while keeping
        // the request for the same file on the dashboard server.
        failedUrl.hash = 'tab-retry-' + ++retries;
        const href = failedUrl.href;
        importTab = () => import(/* @vite-ignore */ href) as Promise<TabModule>;
      }
      // A first try asks for the stylesheets itself; a retry puts back those that failed.
      const request = attempted ? reloadFailedStylesheets().then(importTab) : importTab();
      attempted = true;
      pending = request.then(
        module => (loaded = module),
        (error: unknown) => {
          failedUrl = failedModuleUrl(error) ?? failedUrl;
          throw error;
        },
      ).finally(() => { pending = undefined; });
    }
    return pending;
  }

  /** The request of a tab that is open: a file the server says is gone reloads the page. */
  async function loadTab(): Promise<TabModule> {
    try {
      return await requestTab();
    } catch (error) {
      // The page is going away: the tab keeps its loading view until it does.
      if (await reloadIfTabFileGone(failedUrl ?? entryScriptUrl())) return new Promise<never>(() => {});
      throw error;
    }
  }

  function LazyTab(props: P) {
    const online = useOnline();
    const [module, setModule] = useState(loaded);
    const [attempt, setAttempt] = useState(0);
    const [failed, setFailed] = useState(false);
    const [retrying, setRetrying] = useState(false);

    useEffect(() => {
      if (!online || module) return;
      let active = true;
      setFailed(false);
      void loadTab().then(
        result => { if (active) setModule(result); },
        () => {
          if (!active) return;
          setFailed(true);
          setRetrying(false);
        },
      );
      return () => { active = false; };
    }, [attempt, module, online]);

    if (module) {
      return createElement<P>(module[name], props);
    }

    if (!online || failed || retrying) {
      return (
        <div className={styles.state}>
          <LoadProblem
            mark={<BrokenLinkMark className={styles.mark} />}
            message={online ? TAB_FAILED : TAB_OFFLINE}
            retryLabel={TRY_AGAIN}
            retryingLabel={TRYING}
            retrying={retrying}
            onRetry={online ? () => {
              setRetrying(true);
              setAttempt(value => value + 1);
            } : undefined}
          />
        </div>
      );
    }

    return <TabLoading tab={name} placeholder={placeholder(props)} forCode />;
  }
  LazyTab.displayName = 'Lazy' + name;
  LazyTab.load = async () => {
    if (loaded) return;
    await requestTab().catch(() => { /* The tab's opening asks again. */ });
  };
  return LazyTab;
}

/** The page of a run that Watch waits for, by the address and, for a saved run, by its row in the saved-run list. */
function watchPage(): WatchOpens {
  const replay = new URLSearchParams(window.location.search).get('replay');
  const row = replay === null ? undefined : savedSessions.getSnapshot().sessions.find(({ id }) => id === replay);
  return opensAnotherPage(row) ? 'other' : watchOpens(window.location.href);
}

/**
 * A tab's loading view, said to a screen reader as a loading tab. A tab
 * shows it while its module loads. Watch and Reports show it too until the
 * page has read what run its source holds, so neither draws a run's page or
 * its empty state before the page knows which it is.
 *
 * It follows the dashboard's loading rule (components/shared/Loading.tsx):
 * the tab's placeholder from the first frame, with the words it knows and
 * blocks in the boxes of the rest. A feed that has failed for
 * {@link FEED_FAILURE_HOLD_MS}, or a load still waiting after the stall
 * time, shows a status line and Retry instead. `tab` names the tab's
 * component; `placeholder` is what it shows meanwhile (for a tab that shows a
 * run, the run's page as blocks when unset); `forCode` says it waits for the
 * tab's module and not for the run; `onRetry` asks for the tab's content again
 * (a page reload when unset).
 */
export function TabLoading({ tab, placeholder, forCode = false, scenarioRetrying, failed = false, onRetry }: {
  tab: string;
  placeholder?: ReactNode;
  forCode?: boolean;
  scenarioRetrying?: boolean;
  /** The tab's source has failed and is being retried. */
  failed?: boolean;
  onRetry?: () => void;
}) {
  const [restart, retry] = useRetry(onRetry ?? (() => window.location.reload()));
  // A saved run that is still coming in has not stalled, however long it is; a file of code on its way beside it may well have.
  const arrivals = useFeedArrivals();
  // The two are counted apart, so the run's wait does not begin with the time its tab's code took.
  const phase = useLoadingPhase(true, { key: `${forCode ? 'tab' : 'run'}:${tab}`, restart: `${restart}:${forCode ? 0 : arrivals}` });
  const failedFor = useHeldFor(failed, FEED_FAILURE_HOLD_MS);
  const problem = scenarioRetrying ? TAB_SCENARIO_RETRYING : failedFor ? TAB_RUN_FAILED : phase === 'stalled' ? TAB_STALLED : null;
  if (problem) {
    return (
      <div className={styles.state} data-testid="tab-loading" data-tab={tab} data-loading-phase="problem" role="status">
        <LoadProblem live={false} message={problem} onRetry={scenarioRetrying ? undefined : retry} />
      </div>
    );
  }
  return (
    <div className={styles.host} data-testid="tab-loading" data-tab={tab} data-loading-phase={phase} role="status">
      <span className="sr-only">{TAB_LOADING}</span>
      <PlaceholderFrame phase={phase} className={styles.host} inert>
        {placeholder ?? (tab === 'ReportView' ? <ReportsPlaceholder /> : tab === 'SwarmViz' ? <VizPlaceholder />
          : <WatchPlaceholder opens={watchPage()} place={watchPlaceFromHref(window.location.href)} />)}
      </PlaceholderFrame>
    </div>
  );
}
