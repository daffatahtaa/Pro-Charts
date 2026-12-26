// Web Worker host: scripts run here so a heavy or endless script cannot freeze the page.

import { ForgetRequest, forgetSession, RunReply, RunRequest, serve } from './protocol';

interface WorkerScope {
  onmessage: ((ev: { data: RunRequest | ForgetRequest }) => void) | null;
  postMessage(message: RunReply, transfer?: ArrayBuffer[]): void;
}
const scope = self as unknown as WorkerScope;

scope.onmessage = (ev) => {
  if ('forget' in ev.data) {
    forgetSession(ev.data.forget);
    return;
  }
  const reply = serve(ev.data);
  const transfer: ArrayBuffer[] = [];
  if (reply.ok) {
    const r = reply.result;
    for (const p of r.plots) transfer.push(p.values.buffer as ArrayBuffer);
    for (const s of r.shapes) transfer.push(s.values.buffer as ArrayBuffer, s.flags.buffer as ArrayBuffer);
    for (const c of r.candles) transfer.push(c.open.buffer as ArrayBuffer, c.high.buffer as ArrayBuffer, c.low.buffer as ArrayBuffer, c.close.buffer as ArrayBuffer);
  }
  scope.postMessage(reply, transfer);
};
