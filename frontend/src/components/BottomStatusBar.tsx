import React, { useEffect, useRef, useState } from 'react';
import { Clock, Check, History, Calendar, Newspaper, Lock } from './icons';
import { useChartStore } from '../store/useChartStore';
import { DEFAULT_PANE_SCALE, getTimeframeSeconds, TIMEZONE_OPTIONS } from '../types/chart';
import { shortcutHint } from '../utils/shortcuts';

const RANGES = [
  { label: '1D', seconds: 86400 },
  { label: '5D', seconds: 86400 * 5 },
  { label: '1M', seconds: 86400 * 30 },
  { label: 'All', seconds: 0 },
];

export const BottomStatusBar: React.FC = () => {
  const {
    timeframe,
    candles,
    paneScale,
    setPaneScale,
    compareByPane,
    activePaneId,
    goToOpen: jumpOpen,
    setGoToOpen: setJumpOpen,
    autoScale,
    timezone,
    setTimezone,
    chartSettings,
    updateChartSettings,
    setChartSettingsModalOpen,
    chartNewsEvents,
    replay,
    bridge,
  } = useChartStore();

  const [clock, setClock] = useState('');
  const [tzOpen, setTzOpen] = useState(false);
  const scale = paneScale[activePaneId] ?? DEFAULT_PANE_SCALE;
  const lockUnavailable = scale.mode === 'percent' || scale.mode === 'indexed' || (compareByPane[activePaneId] ?? []).length > 0;
  const [jumpDate, setJumpDate] = useState('2024-01-01');
  const tzRef = useRef<HTMLDivElement>(null);
  const jumpRef = useRef<HTMLDivElement>(null);

  const selectedTz =
    TIMEZONE_OPTIONS.find((t) => t.id === timezone) || TIMEZONE_OPTIONS[1];

  useEffect(() => {
    const tick = () => {
      try {
        const formatted = new Intl.DateTimeFormat('en-GB', {
          timeZone: selectedTz.id,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }).format(new Date());
        setClock(`${formatted} (${selectedTz.shortLabel})`);
      } catch {
        setClock(new Date().toISOString().slice(11, 19) + ' (UTC)');
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [selectedTz]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (tzRef.current && !tzRef.current.contains(e.target as Node)) {
        setTzOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleRangeClick = (seconds: number) => {
    if (seconds === 0) {
      bridge.setVisibleRangeBars?.(Math.min(candles.length || 300, 400));
      return;
    }
    const tfSec = getTimeframeSeconds(timeframe);
    const bars = Math.max(20, Math.round(seconds / tfSec));
    bridge.setVisibleRangeBars?.(bars);
  };

  return (
    <footer className="h-[28px] bg-panel px-3 flex items-center justify-between text-[11px] shrink-0 z-20">
      {/* Left: Quick Date Ranges + Deep History Loader */}
      <div className="flex items-center gap-1">
        {RANGES.map((r) => (
          <button
            key={r.label}
            onClick={() => handleRangeClick(r.seconds)}
            className="px-2 h-[22px] rounded text-fg hover:bg-line transition-colors"
          >
            {r.label}
          </button>
        ))}

        <div className="w-[1px] h-3.5 bg-line mx-1" />

        <button
          onClick={() => bridge.loadMoreDeepHistory?.(5000)}
          title="Load 5,000 deeper historical bars from MT5"
          className="flex items-center gap-1 px-2 h-[22px] rounded text-muted hover:text-fg hover:bg-line transition-colors"
        >
          <History className="w-3 h-3" />
          <span className="hidden sm:inline">+5k History</span>
        </button>

        <div className="relative" ref={jumpRef}>
          <button
            onClick={() => setJumpOpen(!jumpOpen)}
            title="Jump to Historical Date"
            className="flex items-center gap-1 px-2 h-[22px] rounded text-muted hover:text-fg hover:bg-line transition-colors"
          >
            <Calendar className="w-3 h-3" />
            <span className="hidden md:inline">Go to</span>
          </button>
          {jumpOpen && (
            <div className="absolute left-0 bottom-[30px] p-2.5 w-56 bg-surface border border-line rounded shadow-tv z-50 space-y-2">
              <div className="text-[10.5px] uppercase tracking-wider text-muted">
                Jump to Date (MT5 Deep History)
              </div>
              <input
                type="date"
                value={jumpDate}
                onChange={(e) => setJumpDate(e.target.value)}
                className="w-full px-2 py-1 rounded bg-panel border border-line text-[12px] text-strong outline-none"
              />
              <button
                onClick={() => {
                  bridge.jumpToDate?.(jumpDate);
                  setJumpOpen(false);
                }}
                className="w-full py-1 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium"
              >
                Load &amp; Jump
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right: News Quick Toggle + Timezone Picker + Scale Toggles */}
      <div className="flex items-center gap-2">
        {(() => {
          const newsEnabled = chartSettings.showChartNews !== false;
          const nowRef = replay.isActive && replay.replayTimeMs > 0 ? replay.replayTimeMs : Date.now();
          const upcoming = chartNewsEvents.find((e) => e.event_time_ms >= nowRef);
          const minsAway = upcoming ? Math.max(1, Math.round((upcoming.event_time_ms - nowRef) / 60000)) : null;
          const cdText =
            minsAway !== null
              ? minsAway >= 1440
                ? `${Math.floor(minsAway / 1440)}d`
                : minsAway >= 60
                ? `${Math.floor(minsAway / 60)}h ${minsAway % 60}m`
                : `${minsAway}m`
              : '';
          return (
            <button
              onClick={() => updateChartSettings({ showChartNews: !newsEnabled })}
              onContextMenu={(e) => {
                e.preventDefault();
                setChartSettingsModalOpen(true);
              }}
              title="Toggle Economic Events on Chart (Right-click for News Settings)"
              className={`flex items-center gap-1 px-2 h-[22px] rounded transition-colors cursor-pointer ${
                newsEnabled
                  ? 'text-fg bg-accent/12 hover:bg-accent/20'
                  : 'text-muted hover:text-fg hover:bg-line'
              }`}
            >
              <Newspaper className="w-3 h-3 text-accent" />
              {newsEnabled && upcoming ? (
                <span className="flex items-center gap-1 text-[10.5px]">
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      upcoming.impact === 'high'
                        ? 'bg-down'
                        : upcoming.impact === 'medium'
                        ? 'bg-warn'
                        : 'bg-yellow-500'
                    }`}
                  />
                  <span className="font-semibold">{upcoming.country}</span>
                  <span className="hidden xl:inline truncate max-w-[90px] text-soft">
                    {upcoming.title}
                  </span>
                  <span className="font-mono-num text-warn">{cdText}</span>
                </span>
              ) : (
                <span className="text-[10.5px]">Events</span>
              )}
            </button>
          );
        })()}

        <div className="w-[1px] h-3.5 bg-line" />

        <div className="relative" ref={tzRef}>
          <button
            onClick={() => setTzOpen((v) => !v)}
            title="Select Chart & Clock Timezone"
            className="flex items-center gap-1.5 px-2 h-[22px] rounded font-mono-num text-fg hover:bg-line transition-colors"
          >
            <Clock className="w-3 h-3 text-muted" />
            <span>{clock}</span>
          </button>

          {tzOpen && (
            <div className="absolute right-0 bottom-[30px] w-64 bg-surface border border-line rounded shadow-tv py-1 z-50 max-h-72 overflow-y-auto">
              <div className="px-3 py-1 text-[10px] uppercase tracking-wider text-muted border-b border-line">
                Timezone (X-Axis & Clock)
              </div>
              {TIMEZONE_OPTIONS.map((opt) => {
                const active = opt.id === selectedTz.id;
                return (
                  <button
                    key={opt.id}
                    onClick={() => {
                      setTimezone(opt.id);
                      setTzOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-[11.5px] flex items-center justify-between hover:bg-line ${
                      active ? 'text-accent bg-accent/10 font-medium' : 'text-fg'
                    }`}
                  >
                    <span>{opt.label}</span>
                    {active && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="w-[1px] h-3.5 bg-line" />

        {Math.abs((chartSettings.uiScale || 1) - 1) > 0.01 && (
          <button
            onClick={() => setChartSettingsModalOpen(true)}
            title="Active UI Scale (click to adjust in Chart Settings)"
            className="px-1.5 h-[22px] rounded font-mono-num text-[10.5px] text-accent bg-accent/15 hover:bg-accent/25 transition-colors"
          >
            {Math.round((chartSettings.uiScale || 1) * 100)}%
          </button>
        )}

        <button
          onClick={() => setPaneScale(activePaneId, { mode: scale.mode === 'percent' ? 'normal' : 'percent' })}
          title={`Percent scale${shortcutHint('scale.percent')}`}
          aria-pressed={scale.mode === 'percent'}
          className={`px-1.5 h-[22px] rounded font-medium transition-colors ${
            scale.mode === 'percent' ? 'text-accent bg-accent/15' : 'text-muted hover:text-fg'
          }`}
        >
          %
        </button>

        <button
          onClick={() => setPaneScale(activePaneId, { mode: scale.mode === 'indexed' ? 'normal' : 'indexed' })}
          title="Indexed to 100 scale: the first bar in view is 100"
          aria-pressed={scale.mode === 'indexed'}
          className={`px-1.5 h-[22px] rounded font-medium transition-colors ${
            scale.mode === 'indexed' ? 'text-accent bg-accent/15' : 'text-muted hover:text-fg'
          }`}
        >
          100
        </button>

        <button
          onClick={() => setPaneScale(activePaneId, { mode: scale.mode === 'log' ? 'normal' : 'log' })}
          title={`Logarithmic scale${shortcutHint('scale.log')}`}
          aria-pressed={scale.mode === 'log'}
          className={`px-1.5 h-[22px] rounded font-medium transition-colors ${
            scale.mode === 'log' ? 'text-accent bg-accent/15' : 'text-muted hover:text-fg'
          }`}
        >
          log
        </button>

        <button
          onClick={() => {
            bridge.setYAxisAutoScale?.(!autoScale);
          }}
          title="Auto Fits Data to Screen (Turn off for Free Move)"
          className={`px-1.5 h-[22px] rounded font-medium transition-colors cursor-pointer ${
            autoScale ? 'text-accent bg-accent/15' : 'text-muted hover:text-fg'
          }`}
        >
          auto
        </button>

        <button
          onClick={() => {
            // Locking holds the range as it is now: the price axis stops fitting the data
            if (!scale.lock && autoScale) bridge.setYAxisAutoScale?.(false);
            setPaneScale(activePaneId, { lock: !scale.lock });
          }}
          disabled={lockUnavailable}
          title={
            lockUnavailable
              ? 'Lock price to bar ratio (not on a percent or indexed scale, or with compared symbols)'
              : 'Lock price to bar ratio: zooming the time axis zooms the price axis with it'
          }
          aria-label="Lock price to bar ratio"
          aria-pressed={Boolean(scale.lock)}
          className={`px-1.5 h-[22px] rounded flex items-center transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
            scale.lock && !lockUnavailable ? 'text-accent bg-accent/15' : 'text-muted hover:text-fg'
          }`}
        >
          <Lock className="w-3 h-3" />
        </button>
      </div>
    </footer>
  );
};
