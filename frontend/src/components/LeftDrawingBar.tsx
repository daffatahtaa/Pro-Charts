import React, { useEffect, useRef, useState } from 'react';
import { GroupArrow, Eye, EyeOff, Heart, Lock, Magnet, PenTool, Ruler, Star, ToolIcon, Trash2, Unlock, ZoomIn } from './icons';
import { useChartStore } from '../store/useChartStore';
import type { CrosshairMode } from '../types/chart';

const CURSORS: Array<[CrosshairMode, string, string]> = [
  ['cross', 'Cross', 'Crosshair lines and price and time labels'],
  ['dot', 'Dot', 'Price and time labels only'],
  ['arrow', 'Arrow', 'The plain pointer, no crosshair'],
];
import { TOOL_GROUPS } from '../utils/drawingTools';

// Flyout 7: Icons / Emojis / Stickers Picker Data
const LS_RECENT_ICONS_KEY = 'tv_recent_icons_v1';
const DEFAULT_RECENT_ICONS = ['⭕', '⬆', '☺'];

const ICON_CATEGORIES: Array<{ id: string; title: string; tabIcon: string; glyphs: string[] }> = [
  {
    id: 'gestures',
    title: 'GESTURES & SMILEYS',
    tabIcon: '☺',
    glyphs: ['👍', '👎', '🫱', '🫲', '☞', '☜', '👤', '☝', '👇', '☺', '😐', '☹', '🧍'],
  },
  {
    id: 'symbols',
    title: 'SYMBOLS & FLAGS',
    tabIcon: '⚑',
    glyphs: [
      '⚑', '🏁', '🚩', '♥', '★', '☆', '☑', '✔', '✖', '⏻', '📶', '🔁', '⟳', '◉', '📍',
      '✅', '➕', '➖', '❎', '❓', 'ℹ', '⌖', '⊗', '⊘', '✚', '━', '✳', '❗', '⚠', '👁',
      '💬', '❤', '☀', '💭', '◌', '●', '➤', '⭕', '?', '!', '◎', '🐱', '🐧', '🍎',
    ],
  },
  {
    id: 'nature',
    title: 'NATURE',
    tabIcon: '☾',
    glyphs: ['🍃', '⚙', '☾', '🪲', '⚡', '🔥', '💧', '❄', '🌟'],
  },
  {
    id: 'currency',
    title: 'CURRENCY',
    tabIcon: '₩',
    glyphs: ['€', '£', '$', '₹', '¥', '₽', '₩', '₺', '₿', 'Ξ', '🪙'],
  },
];

const EMOJI_GLYPHS = [
  '🚀', '📈', '📉', '💰', '💎', '🐂', '🐻', '🎯', '🔥', '⚡', '✅', '❌', '⚠', '💡', '🔔', '🏆',
  '👀', '🧠', '💪', '🙏', '😎', '😱', '🤯', '🤑', '🐳', '🦈', '🦅', '⏳', '⏰', '📌', '🎉', '🛑',
];

const STICKER_GLYPHS = [
  'BUY', 'SELL', 'TP', 'SL', 'BOS', 'CHoCH', 'FVG', 'OB', 'LIQ', 'EQH', 'EQL', 'POI',
];

function loadRecentIcons(): string[] {
  try {
    const raw = localStorage.getItem(LS_RECENT_ICONS_KEY);
    if (!raw) return DEFAULT_RECENT_ICONS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_RECENT_ICONS;
  } catch {
    return DEFAULT_RECENT_ICONS;
  }
}

export const LeftDrawingBar: React.FC = () => {
  const {
    activeTool,
    setActiveTool,
    activeIconGlyph,
    setActiveIconGlyph,
    keepDrawingMode,
    toggleKeepDrawingMode,
    magnetMode,
    ctrlMagnetPressed,
    cycleMagnetMode,
    drawingsLocked,
    toggleDrawingsLocked,
    drawingsVisible,
    toggleDrawingsVisible,
    favoriteTools,
    toggleFavoriteTool,
    floatingFavVisible,
    toggleFloatingFavVisible,
    bridge,
    chartSettings,
    updateChartSettings,
  } = useChartStore();

  const asideRef = useRef<HTMLElement>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const [iconTab, setIconTab] = useState<'emojis' | 'stickers' | 'icons'>('icons');
  const [recentIcons, setRecentIcons] = useState<string[]>(() => loadRecentIcons());
  const [groupDefaults, setGroupDefaults] = useState<Record<string, string>>({
    lines: 'segment',
    fib: 'fibonacciLine',
    patterns: 'xabcdPattern',
    forecast: 'riskRewardLong',
    brushes: 'brushTool',
    text: 'textNote',
  });

  useEffect(() => {
    if (!openGroup) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (asideRef.current && !asideRef.current.contains(e.target as Node)) {
        setOpenGroup(null);
      }
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpenGroup(null);
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openGroup]);

  const handleSelectTool = (groupId: string, toolId: string) => {
    setGroupDefaults((prev) => ({ ...prev, [groupId]: toolId }));
    setActiveTool(toolId);
    setOpenGroup(null);
  };

  const handleSelectGlyph = (glyph: string) => {
    setActiveIconGlyph(glyph);
    setRecentIcons((prev) => {
      const next = [glyph, ...prev.filter((g) => g !== glyph)].slice(0, 9);
      try {
        localStorage.setItem(LS_RECENT_ICONS_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
    setActiveTool('iconStamp');
    setOpenGroup(null);
  };

  const effectiveMagnet = ctrlMagnetPressed ? 'strong_magnet' : magnetMode;
  const magnetActive = effectiveMagnet !== 'normal';

  return (
    <aside
      ref={asideRef}
      className="w-[52px] bg-panel rounded-md flex flex-col items-center py-1.5 gap-0.5 shrink-0 z-[35] relative"
    >
      {/* 1. Cursor / Crosshair */}
      <div className="relative">
        <div className="flex items-center">
          <button
            onClick={() => {
              setActiveTool(null);
              setOpenGroup(null);
            }}
            title="Crosshair / Pointer (Esc)"
            className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
              activeTool === null
                ? 'text-accent bg-accent/15'
                : 'text-fg hover:bg-line'
            }`}
          >
            <ToolIcon id="cursorCross" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setOpenGroup((cur) => (cur === 'cursor' ? null : 'cursor'));
            }}
            title="Cursor type"
            aria-label="Cursor type"
            className="absolute -right-1 top-1/2 -translate-y-1/2 w-3 h-5 flex items-center justify-center text-muted hover:text-fg opacity-60 hover:opacity-100 cursor-pointer"
          >
            <GroupArrow className="w-3.5 h-3.5" />
          </button>
        </div>
        {openGroup === 'cursor' && (
          <div
            role="menu"
            aria-label="Cursor type"
            className="absolute left-[44px] top-0 w-[210px] bg-surface/95 backdrop-blur-md border border-line rounded-md shadow-tv py-1.5 z-50"
          >
            {CURSORS.map(([mode, label, hint]) => (
              <button
                key={mode}
                role="menuitemradio"
                aria-checked={chartSettings.crosshairMode === mode}
                title={hint}
                onClick={() => {
                  updateChartSettings({ crosshairMode: mode });
                  setOpenGroup(null);
                }}
                className={`w-full px-3.5 py-1.5 flex items-center gap-2 text-left text-[12.5px] hover:bg-line cursor-pointer ${
                  chartSettings.crosshairMode === mode ? 'text-accent font-medium' : 'text-fg'
                }`}
              >
                <span className="w-3 shrink-0">{chartSettings.crosshairMode === mode ? '✓' : ''}</span>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 2-7. Categorized Drawing Tool Groups (Flyouts 1..6) */}
      {TOOL_GROUPS.map((group) => {
        const allTools = group.sections.flatMap((s) => s.tools);
        const defaultToolId = groupDefaults[group.id] || allTools[0]?.id;
        const defaultToolObj = allTools.find((t) => t.id === defaultToolId) || allTools[0];
        const isGroupActive = allTools.some((t) => t.id === activeTool);

        return (
          <div key={group.id} className="relative">
            <div className="flex items-center">
              <button
                onClick={() => {
                  setActiveTool(defaultToolId);
                  setOpenGroup(null);
                }}
                title={`${defaultToolObj?.label || group.label}${defaultToolObj?.shortcut ? ` (${defaultToolObj.shortcut})` : ''}`}
                className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors relative cursor-pointer ${
                  isGroupActive
                    ? 'text-accent bg-accent/15'
                    : 'text-fg hover:bg-line'
                }`}
              >
                <ToolIcon id={defaultToolObj?.id ?? defaultToolId} />
              </button>

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenGroup((cur) => (cur === group.id ? null : group.id));
                }}
                title={`All ${group.label}`}
                className="absolute -right-1 top-1/2 -translate-y-1/2 w-3 h-5 flex items-center justify-center text-muted hover:text-fg opacity-60 hover:opacity-100 cursor-pointer"
              >
                <GroupArrow className="w-3.5 h-3.5" />
              </button>
            </div>

            {openGroup === group.id && (
              <div className="absolute left-[44px] top-0 w-[274px] max-h-[82vh] overflow-y-auto bg-surface/95 backdrop-blur-md border border-line rounded-md shadow-tv py-1.5 z-50 select-none">
                {group.sections.map((section, secIdx) => (
                  <div key={section.title}>
                    {secIdx > 0 && <div className="my-1.5 border-t border-line" />}
                    <div className="px-3.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      {section.title}
                    </div>
                    {section.tools.map((t) => {
                      const isFav = favoriteTools.includes(t.id);
                      const isCurrent = activeTool === t.id;
                      return (
                        <div
                          key={t.id}
                          onClick={() => handleSelectTool(group.id, t.id)}
                          className={`group w-full px-3 py-1.5 flex items-center gap-2.5 cursor-pointer hover:bg-line ${
                            isCurrent
                              ? 'text-accent font-medium bg-accent/10'
                              : 'text-fg'
                          }`}
                        >
                          <ToolIcon id={t.id} className="text-current" />
                          <span className="flex-1 text-[12.5px] truncate">{t.label}</span>
                          {t.shortcut && (
                            <span className="text-[11px] text-muted font-mono-num mr-1">
                              {t.shortcut}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavoriteTool(t.id);
                            }}
                            title={isFav ? 'Remove from Favorites' : 'Add to Favorites'}
                            className={`p-0.5 rounded transition-opacity cursor-pointer ${
                              isFav
                                ? 'text-warn opacity-100'
                                : 'text-muted opacity-0 group-hover:opacity-100 hover:text-warn'
                            }`}
                          >
                            <Star size={16} className={isFav ? 'fill-warn' : ''} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {/* 8. Group 7: Icons / Emojis / Stickers Picker (Heart Icon) */}
      <div className="relative">
        <div className="flex items-center">
          <button
            onClick={() => setOpenGroup((cur) => (cur === 'icons' ? null : 'icons'))}
            title={`Icons / Emojis / Stickers (${activeIconGlyph})`}
            className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
              activeTool === 'iconStamp' || openGroup === 'icons'
                ? 'text-accent bg-accent/15'
                : 'text-fg hover:bg-line'
            }`}
          >
            <Heart size={28} />
          </button>
        </div>

        {openGroup === 'icons' && (
          <div className="absolute left-[44px] top-0 w-[280px] bg-surface/95 backdrop-blur-md border border-line rounded-md shadow-tv z-50 select-none overflow-hidden flex flex-col">
            {/* Top Category Jump Row */}
            {iconTab === 'icons' && (
              <div className="px-2.5 py-1.5 border-b border-line flex items-center justify-between text-[12px] text-muted">
                <span className="text-[11px] font-semibold text-fg">Icons</span>
                <div className="flex items-center gap-2">
                  {ICON_CATEGORIES.map((cat) => (
                    <span key={cat.id} title={cat.title} className="hover:text-strong cursor-default">
                      {cat.tabIcon}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Scrollable Grid Body */}
            <div className="max-h-[300px] overflow-y-auto p-2.5 space-y-3">
              {iconTab === 'icons' && (
                <>
                  <div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-wider text-muted mb-1">
                      RECENTLY USED
                    </div>
                    <div className="grid grid-cols-9 gap-0.5">
                      {recentIcons.map((g, idx) => (
                        <button
                          key={`rec_${idx}_${g}`}
                          onClick={() => handleSelectGlyph(g)}
                          className={`w-[26px] h-[26px] rounded flex items-center justify-center text-[14px] hover:bg-line cursor-pointer ${
                            activeIconGlyph === g ? 'bg-accent/25 ring-1 ring-accent' : ''
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>
                  {ICON_CATEGORIES.map((cat) => (
                    <div key={cat.id}>
                      <div className="text-[9.5px] font-semibold uppercase tracking-wider text-muted mb-1">
                        {cat.title}
                      </div>
                      <div className="grid grid-cols-9 gap-0.5">
                        {cat.glyphs.map((g, idx) => (
                          <button
                            key={`${cat.id}_${idx}`}
                            onClick={() => handleSelectGlyph(g)}
                            className={`w-[26px] h-[26px] rounded flex items-center justify-center text-[14px] hover:bg-line cursor-pointer ${
                              activeIconGlyph === g ? 'bg-accent/25 ring-1 ring-accent' : ''
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </>
              )}

              {iconTab === 'emojis' && (
                <div>
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    TRADING EMOJIS
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {EMOJI_GLYPHS.map((g, idx) => (
                      <button
                        key={`em_${idx}`}
                        onClick={() => handleSelectGlyph(g)}
                        className="w-[28px] h-[28px] rounded flex items-center justify-center text-[15px] hover:bg-line cursor-pointer"
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {iconTab === 'stickers' && (
                <div>
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-muted mb-1.5">
                    SMC / ICT STICKERS
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {STICKER_GLYPHS.map((s) => (
                      <button
                        key={s}
                        onClick={() => handleSelectGlyph(s)}
                        className="px-2 py-1.5 rounded bg-panel hover:bg-accent/25 border border-line text-[11.5px] font-bold text-fg cursor-pointer"
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Tab Switcher: Emojis | Stickers | Icons */}
            <div className="grid grid-cols-3 border-t border-line bg-panel/70 text-[11px]">
              {(['emojis', 'stickers', 'icons'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setIconTab(t)}
                  className={`py-1.5 capitalize font-medium cursor-pointer transition-colors ${
                    iconTab === t
                      ? 'text-accent border-t-2 border-accent bg-surface'
                      : 'text-muted hover:text-fg'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="w-6 h-[1px] bg-line my-0.5" />

      {/* 9. Quick Date Range */}
      <button
        onClick={() => {
          setActiveTool('dateRange');
          setOpenGroup(null);
        }}
        title="Date Range"
        className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
          activeTool === 'dateRange'
            ? 'text-accent bg-accent/15'
            : 'text-fg hover:bg-line'
        }`}
      >
        <ToolIcon id="dateRange" />
      </button>

      {/* 10. Measure / Ruler */}
      <button
        onClick={() => {
          setActiveTool('rulerMeasure');
          setOpenGroup(null);
        }}
        title="Measure / Ruler (Date & Price Range)"
        className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
          activeTool === 'rulerMeasure'
            ? 'text-accent bg-accent/15'
            : 'text-fg hover:bg-line'
        }`}
      >
        <Ruler size={28} />
      </button>

      {/* 11. Zoom In */}
      <button
        onClick={() => {
          setOpenGroup(null);
          bridge.zoomInChart?.();
        }}
        title="Zoom In"
        className="w-[40px] h-[36px] rounded flex items-center justify-center text-fg hover:bg-line transition-colors cursor-pointer"
      >
        <ZoomIn size={28} />
      </button>

      <div className="w-6 h-[1px] bg-line my-0.5" />

      {/* 12. Magnet Mode */}
      <button
        onClick={cycleMagnetMode}
        title={
          effectiveMagnet === 'strong_magnet'
            ? 'Strong Magnet ON (Snaps to OHLC — Hold Ctrl anytime)'
            : effectiveMagnet === 'weak_magnet'
            ? 'Weak Magnet ON'
            : 'Magnet Mode OFF (Hold Ctrl for temporary magnet)'
        }
        className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors relative cursor-pointer ${
          magnetActive
            ? 'text-accent bg-accent/15'
            : 'text-muted hover:bg-line hover:text-fg'
        }`}
      >
        <Magnet size={28} />
        {effectiveMagnet === 'strong_magnet' && (
          <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-accent" />
        )}
      </button>

      {/* 13. Stay in Drawing Mode */}
      <button
        onClick={toggleKeepDrawingMode}
        title={keepDrawingMode ? 'Stay in Drawing Mode: ON' : 'Stay in Drawing Mode: OFF'}
        className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
          keepDrawingMode
            ? 'text-accent bg-accent/15'
            : 'text-muted hover:bg-line hover:text-fg'
        }`}
      >
        <PenTool size={28} />
      </button>

      {/* 14. Lock All Drawings */}
      <button
        onClick={toggleDrawingsLocked}
        title={drawingsLocked ? 'Unlock All Drawings' : 'Lock All Drawings'}
        className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
          drawingsLocked
            ? 'text-warn bg-warn/15'
            : 'text-muted hover:bg-line hover:text-fg'
        }`}
      >
        {drawingsLocked ? <Lock size={28} /> : <Unlock size={28} />}
      </button>

      {/* 15. Hide All Drawings */}
      <button
        onClick={toggleDrawingsVisible}
        title={drawingsVisible ? 'Hide All Drawings' : 'Show All Drawings'}
        className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
          !drawingsVisible
            ? 'text-down bg-down/15'
            : 'text-muted hover:bg-line hover:text-fg'
        }`}
      >
        {drawingsVisible ? <Eye size={28} /> : <EyeOff size={28} />}
      </button>

      <div className="w-6 h-[1px] bg-line my-0.5" />

      {/* 16. Remove All Drawings */}
      <button
        onClick={async () => {
          const st = useChartStore.getState();
          const count = st.drawingsList.length;
          if (count === 0) {
            // Nothing saved to confirm, but a measure on the chart still goes
            bridge.clearAllOverlays?.();
            return;
          }
          const ok = await st.askConfirm({
            title: 'Remove all drawings',
            message: `Remove ${count} drawing${count === 1 ? '' : 's'} from ${st.symbol}?`,
            confirmLabel: 'Remove all',
            tone: 'sell',
          });
          if (ok) bridge.clearAllOverlays?.();
        }}
        title="Remove All Drawings"
        className="w-[40px] h-[36px] rounded flex items-center justify-center text-muted hover:bg-down/15 hover:text-down transition-colors cursor-pointer"
      >
        <Trash2 size={28} />
      </button>

      {/* 17. Bottom-Pinned Toggle Floating Favorites Toolbar */}
      <div className="mt-auto pt-1">
        <button
          onClick={toggleFloatingFavVisible}
          title={floatingFavVisible ? 'Hide Favorites Toolbar' : 'Show Favorites Toolbar'}
          className={`w-[40px] h-[36px] rounded flex items-center justify-center transition-colors cursor-pointer ${
            floatingFavVisible
              ? 'text-warn bg-warn/15'
              : 'text-muted hover:bg-line hover:text-fg'
          }`}
        >
          <Star size={28} className={floatingFavVisible ? 'fill-warn' : ''} />
        </button>
      </div>
    </aside>
  );
};
