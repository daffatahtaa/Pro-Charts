// What went wrong (or why nothing shows) for each script on the chart, read by the legend and the
// indicator list. Keyed by the saved script name, the same name the store uses for the indicator.

import type { PineRuntimeDiagnostic } from './pineTypes';

const diagnostics = new Map<string, PineRuntimeDiagnostic>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach((fn) => { try { fn(); } catch { /* a broken listener must not stop the others */ } });

const sameList = (a?: string[], b?: string[]) => (a?.length ?? 0) === (b?.length ?? 0) && (a ?? []).every((s, i) => s === b![i]);

export function setPineRuntimeDiagnostic(name: string, diag: PineRuntimeDiagnostic): void {
  const old = diagnostics.get(name);
  diagnostics.set(name, diag);
  // a recalculation on every tick must not re-render the legend while the message is unchanged
  if (!old || old.level !== diag.level || old.message !== diag.message || old.line !== diag.line || !sameList(old.warnings, diag.warnings) || !sameList(old.explain, diag.explain)) notify();
}

export function clearPineRuntimeDiagnostic(name: string): void {
  if (diagnostics.delete(name)) notify();
}

export function getPineRuntimeDiagnostic(name: string): PineRuntimeDiagnostic | null {
  return diagnostics.get(name) ?? null;
}

export function getAllPineRuntimeDiagnostics(): Record<string, PineRuntimeDiagnostic> {
  return Object.fromEntries(diagnostics);
}

export function subscribePineDiagnostics(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
