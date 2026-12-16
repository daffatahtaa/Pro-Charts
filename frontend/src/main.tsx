import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { loadUserState, startUserStateSync } from './services/userState';

// Stored UI state must be in localStorage before the store and editors read it, so the app's
// modules are imported only afterwards.
async function start() {
  const synced = await loadUserState().catch(() => false);
  const [{ default: App }, { registerCustomOverlays }, pine, { useChartStore }] = await Promise.all([
    import('./App'),
    import('./overlays'),
    import('./services/pineEngine'),
    import('./store/useChartStore'),
  ]);

  pine.registerPineContextProvider(() => {
    const st = useChartStore.getState();
    return { symbolInfo: st.symbolInfo, timezone: st.timezone };
  });
  registerCustomOverlays();
  pine.initSavedPineIndicators();

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
  if (synced) startUserStateSync();
}

void start();
