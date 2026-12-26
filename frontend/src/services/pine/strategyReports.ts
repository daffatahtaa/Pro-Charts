// Latest report of each strategy script on the chart, keyed by the saved script's name (like diagnostics.ts).
// PineInstance (renderer.ts) writes them after every run; the Strategy Tester panel reads them.
import type { StrategyReport } from './strategyTypes';

const reports = new Map<string, StrategyReport>();
const listeners = new Set<() => void>();
let snapshot: Record<string, StrategyReport> = {};

const publish = () => {
  snapshot = Object.fromEntries(reports);
  listeners.forEach((fn) => fn());
};

/** `null` removes the report (the script was removed from the chart, or is not a strategy any more) */
export function setStrategyReport(name: string, report: StrategyReport | null): void {
  if (report === null) {
    if (!reports.delete(name)) return;
  } else {
    reports.set(name, report);
  }
  publish();
}

export const getStrategyReport = (name: string): StrategyReport | undefined => reports.get(name);

/** the same object until something changes, so it can feed useSyncExternalStore */
export const getStrategyReports = (): Record<string, StrategyReport> => snapshot;

export function subscribeStrategyReports(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
