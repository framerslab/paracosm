import { migrateLegacyKeyOverrides } from './hooks/useLastLaunchConfig';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { onePressWatchHref } from './components/quickstart/first-screen/onePress';
import './theme/tokens.css';

migrateLegacyKeyOverrides();

// A run key's press (`start=1`) opens on Watch, where its run starts: the Run
// tab, mounted out of view, starts it (components/quickstart/first-screen/onePress.ts).
const onePressWatch = onePressWatchHref(window.location.href);
if (onePressWatch) window.history.replaceState(window.history.state, '', onePressWatch);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
