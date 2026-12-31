import { migrateLegacyKeyOverrides } from './hooks/useLastLaunchConfig';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { onePressWatchHref } from './components/quickstart/first-screen/onePress';
import { keptTwinReloadHref, pageNavigationType } from './components/digital-twin/keptTwin';
import { getDashboardTabFromHref, movedRunSettingsHref, savedRunPlayHref } from './tab-routing';
import { openingTabReady } from './tabCode';
import { keepScrollbarWidth } from './theme/scrollbarWidth';
import './theme/tokens.css';

migrateLegacyKeyOverrides();
// The width a classic scrollbar takes from a panel, which the page frame gives back (theme/scrollbarWidth.ts).
keepScrollbarWidth();

// A reload of the tab whose finished digital twin stood on the page opens the
// twin again by its saved run's address (components/digital-twin/keptTwin.ts).
// It comes first: the lines below then read the address of a saved run.
const keptTwin = keptTwinReloadHref(window.location.href, pageNavigationType());
if (keptTwin) window.history.replaceState(window.history.state, '', keptTwin);
// A run key's press (`start=1`) opens on Watch, where its run starts: the Run
// tab, mounted out of view, starts it (components/quickstart/first-screen/onePress.ts).
const onePressWatch = onePressWatchHref(window.location.href);
if (onePressWatch) window.history.replaceState(window.history.state, '', onePressWatch);
// A saved run opened on Watch with no turn in its address plays from turn 1
// (`watchPlay=1`, hooks/useRunPlayhead.ts); a link that names a turn holds it.
const savedRunPlay = savedRunPlayHref(window.location.href);
if (savedRunPlay) window.history.replaceState(window.history.state, '', savedRunPlay);
// An old address of the run's figures in Settings opens them on Run, where they are set.
const runSettings = movedRunSettingsHref(window.location.href);
if (runSettings) window.history.replaceState(window.history.state, '', runSettings);

// The page stands with its header and the opening tab's frame, as the server
// sent it, until that tab's code is in: the first drawing then holds the tab.
void openingTabReady(getDashboardTabFromHref(window.location.href)).then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
