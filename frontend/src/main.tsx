import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { applyTheme, readTheme, settleTheme } from './services/theme';
import { loadUserState, startUserStateSync, syncWhenBackendIsUp } from './services/userState';

applyTheme(readTheme()); // first paint; the saved state may still change the theme

// Stored UI state must be in localStorage before the store and editors read it, so the app's
// modules are imported only afterwards.
async function start() {
  const synced = await loadUserState().catch(() => false);
  settleTheme();
  const [{ default: App }, { registerCustomOverlays }, pine, { useChartStore }, { api }] = await Promise.all([
    import('./App'),
    import('./overlays'),
    import('./services/pineEngine'),
    import('./store/useChartStore'),
    import('./services/api'),
  ]);

  pine.registerPineContextProvider(() => {
    const st = useChartStore.getState();
    return { symbolInfo: st.symbolInfo, timezone: st.timezone };
  });
  // request.security() reads other symbols and timeframes from the same candle service the chart uses
  pine.registerPineDataProvider(async (symbol, timeframe, limit) => {
    const res = await api.getCandles(symbol, timeframe, limit);
    return res.candles.map((c) => ({ time: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }));
  });
  registerCustomOverlays();

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
  if (synced) {
    startUserStateSync();
  } else {
    // The backend was not ready when the page opened: keep trying, then show what it has saved.
    void syncWhenBackendIsUp().then(({ ok, applied }) => {
      if (!ok) return;
      if (applied) window.location.reload();
      else startUserStateSync();
    });
  }
}

void start();
