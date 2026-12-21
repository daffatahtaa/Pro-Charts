/**
 * Which axis of a chart a point is on: the price axis down the right side, the time axis along the
 * bottom. The corner where they meet is neither. Sizes and the point are in the same pixels, and the
 * point is measured from the chart's top left corner.
 */
export function axisAt(
  x: number,
  y: number,
  size: { width: number; height: number },
  axis: { yAxisWidth: number; xAxisHeight: number }
): 'price' | 'time' | null {
  if (x < 0 || y < 0 || x > size.width || y > size.height) return null;
  const onPrice = x >= size.width - axis.yAxisWidth;
  const onTime = y >= size.height - axis.xAxisHeight;
  if (onPrice === onTime) return null;
  return onPrice ? 'price' : 'time';
}
