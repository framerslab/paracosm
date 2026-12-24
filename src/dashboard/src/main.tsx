import { migrateLegacyKeyOverrides } from './hooks/useLastLaunchConfig';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { onePressWatchHref } from './components/quickstart/first-screen/onePress';
import { movedRunSettingsHref, savedRunPlayHref } from './tab-routing';
import { keepScrollbarWidth } from './theme/scrollbarWidth';
import './theme/tokens.css';

migrateLegacyKeyOverrides();
// The width a classic scrollbar takes from a panel, which the page frame gives back (theme/scrollbarWidth.ts).
keepScrollbarWidth();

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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
