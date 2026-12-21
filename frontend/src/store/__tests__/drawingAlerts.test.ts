import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PriceAlertItem } from '../../types/chart';
import { fakeStorage } from './fakeStorage';

const api = vi.hoisted(() => ({
  saveAlert: vi.fn(async (a: unknown) => a),
  deleteAlert: vi.fn(async () => ({ deleted: true })),
}));
vi.mock('../../services/api', () => ({ api }));

const alert = (id: string, condition: PriceAlertItem['condition'] = 'CROSSING_UP'): PriceAlertItem => ({
  id,
  symbol: 'EURUSD',
  price: 1.1,
  condition,
  note: '',
  active: true,
  triggered: false,
});
const level = (drawingId: string, value: number) => ({
  drawingId,
  kind: 'horizontal' as const,
  label: 'Horizontal line',
  p1: { timestamp: 0, value },
});
const channel = (drawingId: string) => ({
  drawingId,
  kind: 'channel' as const,
  label: 'Parallel channel',
  p1: { timestamp: 0, value: 1 },
  p2: { timestamp: 10, value: 1 },
  other: { p1: { timestamp: 0, value: 2 }, p2: { timestamp: 10, value: 2 } },
});

async function freshStore() {
  const { useChartStore } = await import('../useChartStore');
  useChartStore.setState({
    alerts: [alert('a1'), alert('a2', 'ENTERING_CHANNEL'), alert('plain')],
    alertLines: { a1: level('d1', 1.25), a2: channel('d2') },
  });
  return useChartStore;
}

describe('deleting drawings that carry alerts', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('localStorage', fakeStorage());
    api.saveAlert.mockClear();
    api.deleteAlert.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('deletes at once, without asking, when nothing follows the drawings', async () => {
    const store = await freshStore();
    const go = vi.fn();
    store.getState().afterDrawingAlerts(['somewhere-else'], go);
    expect(go).toHaveBeenCalledTimes(1);
    expect(store.getState().confirmRequest).toBeNull();
  });

  it('asks first, with the alert going too as the main answer, and takes the alert along', async () => {
    const store = await freshStore();
    const go = vi.fn();
    store.getState().afterDrawingAlerts(['d1'], go);
    expect(go).not.toHaveBeenCalled();
    expect(store.getState().confirmRequest).toMatchObject({ confirmLabel: 'Delete both', alt: 'Keep alert' });
    store.getState().answerConfirm('ok');
    await vi.waitFor(() => expect(store.getState().alerts.map((a) => a.id)).toEqual(['a2', 'plain']));
    expect(go).toHaveBeenCalledTimes(1);
    expect(api.deleteAlert).toHaveBeenCalledWith('a1');
    expect(store.getState().alertLines.a1).toBeUndefined();
  });

  it('keeps the drawing and the alert on Cancel', async () => {
    const store = await freshStore();
    const go = vi.fn();
    store.getState().afterDrawingAlerts(['d1'], go);
    store.getState().answerConfirm('cancel');
    await Promise.resolve();
    await Promise.resolve();
    expect(go).not.toHaveBeenCalled();
    expect(store.getState().alerts).toHaveLength(3);
    expect(api.deleteAlert).not.toHaveBeenCalled();
  });

  it('can keep a line alert as a plain price alert at the line\'s price', async () => {
    const store = await freshStore();
    const go = vi.fn();
    store.getState().afterDrawingAlerts(['d1'], go);
    store.getState().answerConfirm('alt');
    await vi.waitFor(() => expect(store.getState().alertLines.a1).toBeUndefined());
    expect(go).toHaveBeenCalledTimes(1);
    expect(store.getState().alerts.find((a) => a.id === 'a1')).toMatchObject({ price: 1.25, condition: 'CROSSING_UP', active: true });
    expect(api.deleteAlert).not.toHaveBeenCalled();
    expect(api.saveAlert).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', price: 1.25 }));
  });

  it('never keeps a channel alert: it goes with its channel even on "keep"', async () => {
    const store = await freshStore();
    await store.getState().settleDrawingAlerts(['d2'], true);
    expect(store.getState().alerts.map((a) => a.id)).toEqual(['a1', 'plain']);
    expect(store.getState().alertLines.a2).toBeUndefined();
  });

  it('leaves plain price alerts alone', async () => {
    const store = await freshStore();
    await store.getState().settleDrawingAlerts(['d1', 'd2'], false);
    expect(store.getState().alerts.map((a) => a.id)).toEqual(['plain']);
  });

  it('still answers true or false for a plain confirmation', async () => {
    const store = await freshStore();
    const yes = store.getState().askConfirm({ title: 't', message: 'm', confirmLabel: 'Go', tone: 'neutral' });
    store.getState().answerConfirm('ok');
    expect(await yes).toBe(true);
    const no = store.getState().askConfirm({ title: 't', message: 'm', confirmLabel: 'Go', tone: 'neutral' });
    store.getState().answerConfirm('cancel');
    expect(await no).toBe(false);
  });
});
