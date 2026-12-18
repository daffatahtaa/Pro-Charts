import { Candle, getTimeframeSeconds } from '../types/chart';

export interface OverlayPointLike {
  timestamp?: number;
  dataIndex?: number;
  value?: number;
}

/**
 * Enrich overlay points with a canonical `timestamp` when missing (e.g. points placed
 * in future empty space beyond the last candle or before the first candle).
 * Uses the active chart's candle boundaries and timeframe interval so points survive
 * timeframe switches without relying on raw bar indices.
 */
export function enrichPointsWithTimestamps(
  points: OverlayPointLike[] | undefined | null,
  candles: Pick<Candle, 'timestamp'>[],
  timeframe: string
): OverlayPointLike[] {
  if (!Array.isArray(points)) return [];
  const tfMs = getTimeframeSeconds(timeframe) * 1000;
  const count = candles.length;

  return points.map((p) => {
    const out: OverlayPointLike = {
      ...(typeof p.timestamp === 'number' && Number.isFinite(p.timestamp)
        ? { timestamp: p.timestamp }
        : {}),
      ...(typeof p.dataIndex === 'number' && Number.isFinite(p.dataIndex)
        ? { dataIndex: p.dataIndex }
        : {}),
      ...(typeof p.value === 'number' && Number.isFinite(p.value) ? { value: p.value } : {}),
    };

    if (out.timestamp === undefined && typeof out.dataIndex === 'number' && count > 0) {
      const lastIdx = count - 1;
      if (out.dataIndex > lastIdx && tfMs > 0) {
        out.timestamp = Math.round(candles[lastIdx].timestamp + (out.dataIndex - lastIdx) * tfMs);
      } else if (out.dataIndex < 0 && tfMs > 0) {
        out.timestamp = Math.round(candles[0].timestamp + out.dataIndex * tfMs);
      } else {
        const clamped = Math.max(0, Math.min(lastIdx, Math.round(out.dataIndex)));
        const barTs = candles[clamped]?.timestamp;
        if (typeof barTs === 'number' && Number.isFinite(barTs)) {
          out.timestamp = barTs;
        }
      }
    }

    return out;
  });
}

/**
 * Resolve stored drawing points for a specific chart's loaded candles and timeframe.
 * - Within [firstTs, lastTs]: strips stale `dataIndex` and passes `{ timestamp, value }`
 *   so KLineCharts aligns to the matching bar on this timeframe.
 * - Future space (`timestamp > lastTs`) or past space (`timestamp < firstTs`): computes
 *   integer bar offset on the target timeframe and omits `timestamp` so KLineCharts does
 *   not clamp via `binarySearchNearest` or bind a stale `dataIndex` to an unrelated candle.
 */
export function resolvePointsForChart(
  points: OverlayPointLike[] | undefined | null,
  candles: Pick<Candle, 'timestamp'>[],
  timeframe: string
): OverlayPointLike[] {
  if (!Array.isArray(points)) return [];
  const tfMs = getTimeframeSeconds(timeframe) * 1000;
  const count = candles.length;

  return points.map((p) => {
    const hasTs = typeof p.timestamp === 'number' && Number.isFinite(p.timestamp);
    const hasIdx = typeof p.dataIndex === 'number' && Number.isFinite(p.dataIndex);
    const valPart =
      typeof p.value === 'number' && Number.isFinite(p.value) ? { value: p.value } : {};

    if (hasTs && count > 0 && tfMs > 0) {
      const ts = p.timestamp as number;
      const firstTs = candles[0].timestamp;
      const lastIdx = count - 1;
      const lastTs = candles[lastIdx].timestamp;

      if (ts > lastTs) {
        const extraBars = Math.round((ts - lastTs) / tfMs);
        return { dataIndex: lastIdx + extraBars, ...valPart };
      }
      if (ts < firstTs) {
        const pastBars = Math.round((ts - firstTs) / tfMs);
        return { dataIndex: pastBars, ...valPart };
      }
      return { timestamp: ts, ...valPart };
    }

    if (hasTs) {
      return { timestamp: p.timestamp, ...valPart };
    }
    if (hasIdx) {
      return { dataIndex: p.dataIndex, ...valPart };
    }
    return { ...valPart };
  });
}

/**
 * Compare stored drawing points against live KLineCharts overlay points after resolving
 * the stored points onto the active chart's timeframe so plain clicks on future-space
 * drawings do not trigger false move detections.
 */
export function haveOverlayPointsChanged(
  prevPoints: OverlayPointLike[] | undefined | null,
  curPoints: OverlayPointLike[] | undefined | null,
  candles: Pick<Candle, 'timestamp'>[],
  timeframe: string
): boolean {
  const cur = Array.isArray(curPoints) ? curPoints : [];
  if (!Array.isArray(prevPoints)) return true;
  if (prevPoints.length !== cur.length) return true;

  const resolvedPrev = resolvePointsForChart(prevPoints, candles, timeframe);
  return cur.some((pt, i) => {
    const expected = resolvedPrev[i];
    if (!expected) return true;
    const valDiff = Math.abs((expected.value ?? 0) - (pt.value ?? 0));
    if (valDiff > 1e-10) return true;
    if (expected.timestamp !== undefined) {
      return expected.timestamp !== pt.timestamp;
    }
    return expected.dataIndex !== pt.dataIndex;
  });
}
