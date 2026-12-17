import { MT5Status } from '../types/chart';

/** Label for the data-source badge. Only a connected terminal is ever called live. */
export function feedLabel(status: Pick<MT5Status, 'connected' | 'mode'> | null): string {
  if (status?.connected) return 'MT5 LIVE';
  return status?.mode === 'sim' ? 'SIMULATED' : 'MT5 OFFLINE';
}
