import { api } from './api';
import { playAlertSound } from './sound';
import { marketWs } from './ws';
import { subscribeScriptAlertSources } from './pine/scriptAlerts';
import { useScriptAlerts } from '../store/scriptAlerts';
import { useChartStore } from '../store/useChartStore';
import { levelHit } from '../utils/alerts';

const POLL_MS = 2000;
/** A symbol the live stream has not ticked for this long is read by polling instead. */
const STALE_MS = 3000;

/**
 * Checks every price alert against the market, whichever symbol is open on the chart, and settles the
 * alerts on scripts when they report.
 * Symbols on the live stream are checked on each tick; the others are polled every few seconds.
 * Returns the function that stops it.
 */
export function startAlertWatcher(): () => void {
  const lastBid = new Map<string, number>();
  const lastStreamAt = new Map<string, number>();

  const feed = (symbol: string, bid: number) => {
    const prev = lastBid.get(symbol);
    lastBid.set(symbol, bid);
    const st = useChartStore.getState();
    if (prev === undefined || st.replay.isActive) return;
    for (const alert of st.alerts) {
      if (!alert.active || alert.triggered || alert.symbol !== symbol) continue;
      // An alert on a drawing watches the line's (or the channel's) price now; the line may slope
      const level = levelHit(alert, st.alertLines[alert.id], Date.now(), prev, bid);
      if (level === null) continue;
      const shown = Number(level.toFixed(st.watchlistTicks[symbol]?.digits ?? 5));
      const { alertSoundEnabled, alertVolume, alertToastEnabled } = st.chartSettings;
      if (alertSoundEnabled && alert.sound_enabled !== false) playAlertSound(alertVolume);
      st.markAlertTriggered(alert.id, shown);
      if (alertToastEnabled) {
        st.showToast('info', `🔔 ALERT ${alert.symbol} @ ${shown}${alert.note ? ` — ${alert.note}` : ''}`);
      }
    }
  };

  const offTick = marketWs.onTick((tick) => {
    if (typeof tick.bid !== 'number') return;
    lastStreamAt.set(tick.symbol, Date.now());
    feed(tick.symbol, tick.bid);
  });

  // alerts on what scripts raise are settled each time a script reports
  const offScripts = subscribeScriptAlertSources(() => useScriptAlerts.getState().settle());

  let polling = false;
  const timer = window.setInterval(async () => {
    if (polling) return;
    const now = Date.now();
    const watched = new Set<string>();
    for (const a of useChartStore.getState().alerts) {
      if (a.active && !a.triggered && now - (lastStreamAt.get(a.symbol) ?? 0) > STALE_MS) {
        watched.add(a.symbol);
      }
    }
    if (watched.size === 0) return;
    polling = true;
    try {
      // ponytail: one request for up to 30 symbols (the endpoint's cap); more alert symbols wait for a later round
      const ticks = await api.getTicks([...watched].slice(0, 30));
      for (const t of ticks) if (t.bid > 0) feed(t.symbol, t.bid);
    } catch {
      // the next round tries again
    } finally {
      polling = false;
    }
  }, POLL_MS);

  return () => {
    offTick();
    offScripts();
    window.clearInterval(timer);
  };
}
