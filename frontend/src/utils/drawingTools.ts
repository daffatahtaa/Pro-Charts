import { shortcutLabel } from './shortcuts';
export interface ToolOption {
  id: string;
  label: string;
  shortcut?: string;
}

export interface ToolSection {
  title: string;
  tools: ToolOption[];
}

export interface ToolGroup {
  id: string;
  label: string;
  sections: ToolSection[];
}

/** The drawing tools of the left toolbar by group; the icon of each is in components/icons, keyed by the tool id. */
export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'lines',
    label: 'Trend Line Tools',
    sections: [
      {
        title: 'LINES',
        tools: [
          { id: 'segment', label: 'Trendline', shortcut: shortcutLabel('tool.trendline') },
          { id: 'rayLine', label: 'Ray' },
          { id: 'infoLine', label: 'Info line' },
          { id: 'straightLine', label: 'Extended line' },
          { id: 'trendAngle', label: 'Trend angle' },
          { id: 'horizontalStraightLine', label: 'Horizontal line', shortcut: shortcutLabel('tool.horizontal') },
          { id: 'horizontalRayLine', label: 'Horizontal ray', shortcut: shortcutLabel('tool.horizontalRay') },
          { id: 'verticalStraightLine', label: 'Vertical line', shortcut: shortcutLabel('tool.vertical') },
          { id: 'crossLine', label: 'Crossline', shortcut: shortcutLabel('tool.cross') },
        ],
      },
      {
        title: 'CHANNELS',
        tools: [
          { id: 'parallelStraightLine', label: 'Parallel channel' },
          { id: 'regressionTrend', label: 'Regression trend' },
          { id: 'flatTopBottom', label: 'Flat top/bottom' },
          { id: 'disjointChannel', label: 'Disjoint channel' },
        ],
      },
      {
        title: 'PITCHFORKS',
        tools: [
          { id: 'pitchfork', label: 'Pitchfork' },
          { id: 'schiffPitchfork', label: 'Schiff pitchfork' },
          { id: 'modifiedSchiffPitchfork', label: 'Modified Schiff pitchfork' },
          { id: 'insidePitchfork', label: 'Inside pitchfork' },
        ],
      },
    ],
  },
  {
    id: 'fib',
    label: 'Gann and Fibonacci Tools',
    sections: [
      {
        title: 'FIBONACCI',
        tools: [
          { id: 'fibonacciLine', label: 'Fib retracement', shortcut: shortcutLabel('tool.fib') },
          { id: 'fibExtension', label: 'Trend-based fib extension' },
          { id: 'fibChannel', label: 'Fib channel' },
          { id: 'fibTimeZone', label: 'Fib time zone' },
          { id: 'fibSpeedResistanceFan', label: 'Fib speed resistance fan' },
          { id: 'trendBasedFibTime', label: 'Trend-based fib time' },
          { id: 'fibCircles', label: 'Fib circles' },
          { id: 'fibSpiral', label: 'Fib spiral' },
          { id: 'fibSpeedResistanceArcs', label: 'Fib speed resistance arcs' },
          { id: 'fibWedge', label: 'Fib wedge' },
          { id: 'pitchfan', label: 'Pitchfan' },
        ],
      },
      {
        title: 'GANN',
        tools: [
          { id: 'gannBox', label: 'Gann box' },
          { id: 'gannSquareFixed', label: 'Gann square fixed' },
          { id: 'gannSquare', label: 'Gann square' },
          { id: 'gannFan', label: 'Gann fan' },
        ],
      },
    ],
  },
  {
    id: 'patterns',
    label: 'Patterns & Elliott Waves',
    sections: [
      {
        title: 'CHART PATTERNS',
        tools: [
          { id: 'xabcdPattern', label: 'XABCD pattern' },
          { id: 'cypherPattern', label: 'Cypher pattern' },
          { id: 'headAndShoulders', label: 'Head and shoulders' },
          { id: 'abcdPattern', label: 'ABCD pattern' },
          { id: 'trianglePattern', label: 'Triangle pattern' },
          { id: 'threeDrivesPattern', label: 'Three drives pattern' },
        ],
      },
      {
        title: 'ELLIOTT WAVES',
        tools: [
          { id: 'elliottImpulse', label: 'Elliott impulse wave (12345)' },
          { id: 'elliottCorrection', label: 'Elliott correction wave (ABC)' },
          { id: 'elliottTriangle', label: 'Elliott triangle wave (ABCDE)' },
          { id: 'elliottDoubleCombo', label: 'Elliott double combo wave (WXY)' },
          { id: 'elliottTripleCombo', label: 'Elliott triple combo wave (WXYXZ)' },
        ],
      },
      {
        title: 'CYCLES',
        tools: [
          { id: 'cyclicLines', label: 'Cyclic lines' },
          { id: 'timeCycles', label: 'Time cycles' },
          { id: 'sineLine', label: 'Sine line' },
        ],
      },
    ],
  },
  {
    id: 'forecast',
    label: 'Forecasting & Measurement',
    sections: [
      {
        title: 'FORECASTING',
        tools: [
          { id: 'riskRewardLong', label: 'Long position' },
          { id: 'riskRewardShort', label: 'Short position' },
          { id: 'forecastLine', label: 'Position forecast' },
          { id: 'barsPattern', label: 'Bars pattern' },
          { id: 'ghostFeed', label: 'Ghost feed' },
          { id: 'sectorTool', label: 'Sector' },
        ],
      },
      {
        title: 'VOLUME-BASED',
        tools: [
          { id: 'anchoredVwap', label: 'Anchored VWAP' },
          { id: 'fixedRangeVolumeProfile', label: 'Fixed range volume profile' },
          { id: 'anchoredVolumeProfile', label: 'Anchored volume profile' },
        ],
      },
      {
        title: 'MEASURERS',
        tools: [
          { id: 'priceRange', label: 'Price range' },
          { id: 'dateRange', label: 'Date range' },
          { id: 'rulerMeasure', label: 'Date and price range' },
        ],
      },
    ],
  },
  {
    id: 'brushes',
    label: 'Brushes, Arrows & Shapes',
    sections: [
      {
        title: 'BRUSHES',
        tools: [
          { id: 'brushTool', label: 'Brush' },
          { id: 'highlighterTool', label: 'Highlighter' },
        ],
      },
      {
        title: 'ARROWS',
        tools: [
          { id: 'arrowMarker', label: 'Arrow marker' },
          { id: 'arrowLine', label: 'Arrow' },
          { id: 'arrowMarkUp', label: 'Arrow mark up' },
          { id: 'arrowMarkDown', label: 'Arrow mark down' },
        ],
      },
      {
        title: 'SHAPES',
        tools: [
          { id: 'rectBox', label: 'Rectangle', shortcut: shortcutLabel('tool.rect') },
          { id: 'rotatedRectangle', label: 'Rotated rectangle' },
          { id: 'pathTool', label: 'Path' },
          { id: 'circleShape', label: 'Circle' },
          { id: 'ellipseShape', label: 'Ellipse' },
          { id: 'polylineShape', label: 'Polyline' },
          { id: 'triangleShape', label: 'Triangle' },
          { id: 'arcShape', label: 'Arc' },
          { id: 'curveShape', label: 'Curve' },
          { id: 'doubleCurveShape', label: 'Double curve' },
        ],
      },
    ],
  },
  {
    id: 'text',
    label: 'Text, Notes & Content',
    sections: [
      {
        title: 'TEXT AND NOTES',
        tools: [
          { id: 'textNote', label: 'Text' },
          { id: 'anchoredNote', label: 'Note' },
          { id: 'priceNote', label: 'Price note' },
          { id: 'pinMarker', label: 'Pin' },
          { id: 'chartTable', label: 'Table' },
          { id: 'simpleAnnotation', label: 'Callout' },
          { id: 'commentBubble', label: 'Comment' },
          { id: 'simpleTag', label: 'Price label' },
          { id: 'signpostMarker', label: 'Signpost' },
          { id: 'flagMarker', label: 'Flag mark' },
        ],
      },
      {
        title: 'CONTENT',
        tools: [
          { id: 'chartImage', label: 'Image' },
          { id: 'socialPostTag', label: 'Post' },
          { id: 'tradingIdeaTag', label: 'Idea' },
        ],
      },
    ],
  },
];
