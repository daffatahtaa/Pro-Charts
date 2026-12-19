import React, { useRef, useState } from 'react';
import { GripVertical, ToolIcon } from './icons';
import { useChartStore } from '../store/useChartStore';

/** The names of the tools; their icons come from components/icons. */
const TOOL_LABELS: Record<string, string> = {
  segment: 'Trendline (Alt+T)',
  rayLine: 'Ray',
  infoLine: 'Info line',
  straightLine: 'Extended line',
  trendAngle: 'Trend angle',
  horizontalStraightLine: 'Horizontal line (Alt+H)',
  horizontalRayLine: 'Horizontal ray (Alt+J)',
  verticalStraightLine: 'Vertical line (Alt+V)',
  crossLine: 'Crossline (Alt+C)',
  priceLine: 'Price Line',
  parallelStraightLine: 'Parallel channel',
  regressionTrend: 'Regression trend',
  flatTopBottom: 'Flat top/bottom',
  disjointChannel: 'Disjoint channel',
  pitchfork: 'Pitchfork',
  schiffPitchfork: 'Schiff pitchfork',
  modifiedSchiffPitchfork: 'Modified Schiff pitchfork',
  insidePitchfork: 'Inside pitchfork',
  fibonacciLine: 'Fib retracement (Alt+F)',
  fibExtension: 'Trend-based fib extension',
  fibChannel: 'Fib channel',
  fibTimeZone: 'Fib time zone',
  fibSpeedResistanceFan: 'Fib speed resistance fan',
  trendBasedFibTime: 'Trend-based fib time',
  fibCircles: 'Fib circles',
  fibSpiral: 'Fib spiral',
  fibSpeedResistanceArcs: 'Fib speed resistance arcs',
  fibWedge: 'Fib wedge',
  pitchfan: 'Pitchfan',
  gannBox: 'Gann box',
  gannSquareFixed: 'Gann square fixed',
  gannSquare: 'Gann square',
  gannFan: 'Gann fan',
  xabcdPattern: 'XABCD pattern',
  cypherPattern: 'Cypher pattern',
  headAndShoulders: 'Head and shoulders',
  abcdPattern: 'ABCD pattern',
  trianglePattern: 'Triangle pattern',
  threeDrivesPattern: 'Three drives pattern',
  elliottImpulse: 'Elliott impulse wave (12345)',
  elliottCorrection: 'Elliott correction wave (ABC)',
  elliottTriangle: 'Elliott triangle wave (ABCDE)',
  elliottDoubleCombo: 'Elliott double combo wave (WXY)',
  elliottTripleCombo: 'Elliott triple combo wave (WXYXZ)',
  cyclicLines: 'Cyclic lines',
  timeCycles: 'Time cycles',
  sineLine: 'Sine line',
  brushTool: 'Brush',
  highlighterTool: 'Highlighter',
  arrowMarker: 'Arrow marker',
  arrowLine: 'Arrow',
  arrowMarkUp: 'Arrow mark up',
  arrowMarkDown: 'Arrow mark down',
  rectBox: 'Rectangle (Alt+Shift+R)',
  rotatedRectangle: 'Rotated rectangle',
  pathTool: 'Path',
  circleShape: 'Circle',
  ellipseShape: 'Ellipse',
  polylineShape: 'Polyline',
  triangleShape: 'Triangle',
  arcShape: 'Arc',
  curveShape: 'Curve',
  doubleCurveShape: 'Double curve',
  iconStamp: 'Icon / Emoji',
  riskRewardLong: 'Long position',
  riskRewardShort: 'Short position',
  forecastLine: 'Position forecast',
  barsPattern: 'Bars pattern',
  ghostFeed: 'Ghost feed',
  sectorTool: 'Sector',
  anchoredVwap: 'Anchored VWAP',
  fixedRangeVolumeProfile: 'Fixed range volume profile',
  anchoredVolumeProfile: 'Anchored volume profile',
  priceRange: 'Price range',
  dateRange: 'Date range',
  rulerMeasure: 'Date and price range',
  textNote: 'Text',
  anchoredNote: 'Note',
  priceNote: 'Price note',
  pinMarker: 'Pin',
  chartTable: 'Table',
  simpleAnnotation: 'Callout',
  commentBubble: 'Comment',
  simpleTag: 'Price label',
  signpostMarker: 'Signpost',
  flagMarker: 'Flag mark',
  chartImage: 'Image',
  socialPostTag: 'Post',
  tradingIdeaTag: 'Idea',
};

export const FloatingFavoritesBar: React.FC = () => {
  const {
    favoriteTools,
    floatingFavVisible,
    floatingFavPos,
    setFloatingFavPos,
    reorderFavoriteTools,
    activeTool,
    setActiveTool,
  } = useChartStore();

  const barDragRef = useRef<{ mx: number; my: number; x: number; y: number } | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [draggingToolId, setDraggingToolId] = useState<string | null>(null);

  if (!floatingFavVisible || favoriteTools.length === 0) return null;

  // Drag entire toolbar via left Grip handle
  const handleBarMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    barDragRef.current = {
      mx: e.clientX,
      my: e.clientY,
      x: floatingFavPos.x,
      y: floatingFavPos.y,
    };

    const onMove = (ev: MouseEvent) => {
      if (!barDragRef.current) return;
      const nx = Math.max(
        48,
        Math.min(window.innerWidth - 200, barDragRef.current.x + (ev.clientX - barDragRef.current.mx))
      );
      const ny = Math.max(
        42,
        Math.min(window.innerHeight - 60, barDragRef.current.y + (ev.clientY - barDragRef.current.my))
      );
      setFloatingFavPos({ x: nx, y: ny });
    };

    const onUp = () => {
      barDragRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Seamless Live-Swap Pointer Drag-to-Reorder for individual tool icons
  const handleItemMouseDown = (e: React.MouseEvent, toolId: string) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    let moved = false;

    const onMove = (ev: MouseEvent) => {
      if (!moved && Math.abs(ev.clientX - startX) >= 5) {
        moved = true;
        setDraggingToolId(toolId);
      }
      if (!moved) return;

      const curList = useChartStore.getState().favoriteTools;
      const curIdx = curList.indexOf(toolId);
      if (curIdx === -1) return;

      for (let i = 0; i < curList.length; i++) {
        if (i === curIdx) continue;
        const btn = itemRefs.current[i];
        if (!btn) continue;
        const rect = btn.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        if ((i > curIdx && ev.clientX > centerX) || (i < curIdx && ev.clientX < centerX)) {
          reorderFavoriteTools(curIdx, i);
          break;
        }
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setDraggingToolId(null);
      if (!moved) {
        const curActive = useChartStore.getState().activeTool;
        setActiveTool(curActive === toolId ? null : toolId);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      style={{ left: `${floatingFavPos.x}px`, top: `${floatingFavPos.y}px` }}
      className="fixed z-30 flex items-center gap-0.5 px-1 py-1 rounded bg-surface/95 border border-line shadow-tv backdrop-blur-sm select-none"
    >
      <div
        onMouseDown={handleBarMouseDown}
        title="Drag Favorites Toolbar"
        className="px-0.5 py-1 cursor-grab active:cursor-grabbing text-muted hover:text-fg"
      >
        <GripVertical size={20} />
      </div>

      {favoriteTools.map((toolId, idx) => {
        const label = TOOL_LABELS[toolId] ?? toolId;
        const isActive = activeTool === toolId;
        const isDragging = draggingToolId === toolId;
        return (
          <button
            key={toolId}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            onMouseDown={(e) => handleItemMouseDown(e, toolId)}
            title={`${label} (Click to use · Drag left/right to reorder)`}
            className={`w-8 h-8 rounded flex items-center justify-center transition-transform duration-150 ease-out ${
              isDragging
                ? 'scale-110 bg-accent/30 ring-1 ring-accent z-10 shadow-lg cursor-grabbing text-white'
                : isActive
                ? 'bg-accent/20 text-accent'
                : 'text-fg hover:bg-line'
            }`}
          >
            <ToolIcon id={toolId} size={24} />
          </button>
        );
      })}
    </div>
  );
};
