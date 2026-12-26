import { Dialog } from './ui/Dialog';
import { Highlight } from './ui/Highlight';
import { Tabs, type TabItem } from './ui/Tabs';
import { useListNav } from './ui/useListNav';
import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Plus,
  Trash2,
  Search,
  Code2,
  Play,
  Edit3,
  AlertCircle,
  AlertTriangle,
  Star,
} from './icons';
import { useChartStore } from '../store/useChartStore';
import {
  INDICATOR_VIEWS,
  builtInsFor,
  newIndicator,
  parseParams,
  scriptsFor,
  type IndicatorTemplate,
  type IndicatorView,
} from '../utils/indicatorCatalog';
import {
  compileAndRegisterPineScript,
  deleteSavedPineIndicator,
  getAllPineRuntimeDiagnostics,
  getSavedPineIndicators,
  PINE_STARTER_TEMPLATES,
  PineParamValue,
  PineRuntimeDiagnostic,
  PineVersion,
  SavedPineIndicator,
  subscribePineDiagnostics,
  validatePineScript,
} from '../services/pineEngine';

function getVersionBadgeClass(v?: PineVersion): string {
  if (v === 6) return 'bg-up/20 text-green-500 border border-up/30';
  if (v === 4) return 'bg-muted/20 text-soft border border-muted/30';
  return 'bg-warn/15 text-warn border border-warn/30';
}

type Row = { kind: 'script'; item: SavedPineIndicator } | { kind: 'builtin'; tpl: IndicatorTemplate };

const TOP_TABS: Array<TabItem<'catalog' | 'pine'>> = [
  { id: 'catalog', label: 'Catalog' },
  { id: 'pine', label: 'Pine editor', icon: <Code2 className="w-3.5 h-3.5" /> },
];

const rowClass = (active: boolean) =>
  `px-3 py-2.5 flex items-center gap-2 transition-colors ${active ? 'bg-accent/15' : 'hover:bg-line/50'}`;

const paneBadge = (isMain: boolean) => (
  <span className={`text-[10px] px-1.5 py-0.5 rounded shrink-0 ${isMain ? 'bg-accent/15 text-accent' : 'bg-up/15 text-up'}`}>
    {isMain ? 'Main Pane' : 'Sub-Pane'}
  </span>
);

export const IndicatorsModal: React.FC = () => {
  const {
    indicatorsModalOpen,
    setIndicatorsModalOpen,
    activeIndicators,
    addIndicator,
    removeIndicator,
    showToast,
    favoriteIndicators,
    toggleFavoriteIndicator,
  } = useChartStore();

  const [tab, setTab] = useState<'catalog' | 'pine'>('catalog');
  const requestedTab = useChartStore((s) => s.indicatorsModalTab);
  const indicatorsOpen = useChartStore((s) => s.indicatorsModalOpen);
  React.useEffect(() => {
    if (indicatorsOpen) setTab(requestedTab);
  }, [indicatorsOpen, requestedTab]);
  const [query, setQuery] = useState('');
  const [view, setView] = useState<IndicatorView>('all');
  const [paramDrafts, setParamDrafts] = useState<Record<string, string>>({});
  const [savedPine, setSavedPine] = useState<SavedPineIndicator[]>(() => getSavedPineIndicators());

  // Pine Editor state
  const [editingPineId, setEditingPineId] = useState<string | undefined>(undefined);
  const [pineCode, setPineCode] = useState<string>(PINE_STARTER_TEMPLATES[0].code);
  const [compileError, setCompileError] = useState<string | null>(null);
  const [showWarningsList, setShowWarningsList] = useState(false);
  const [runtimeDiagnostics, setRuntimeDiagnostics] = useState<Record<string, PineRuntimeDiagnostic>>(
    () => getAllPineRuntimeDiagnostics()
  );

  useEffect(() => {
    return subscribePineDiagnostics(() => {
      setRuntimeDiagnostics(getAllPineRuntimeDiagnostics());
    });
  }, []);

  const livePreview = useMemo(() => {
    const res = validatePineScript(pineCode);
    if (res.ok && res.parsed) {
      return { ok: true as const, parsed: res.parsed, warnings: res.warnings };
    }
    return {
      ok: false as const,
      parsed: res.parsed,
      phase: res.phase,
      error: res.error || 'Syntax error',
      warnings: res.warnings,
    };
  }, [pineCode]);

  const rows = useMemo<Row[]>(
    () => [
      ...scriptsFor(savedPine, view, favoriteIndicators, query).map((item): Row => ({ kind: 'script', item })),
      ...builtInsFor(view, favoriteIndicators, query).map((tpl): Row => ({ kind: 'builtin', tpl })),
    ],
    [savedPine, view, favoriteIndicators, query]
  );
  const counts = useMemo(
    () =>
      Object.fromEntries(
        INDICATOR_VIEWS.map((v) => [
          v.id,
          builtInsFor(v.id, favoriteIndicators, '').length + scriptsFor(savedPine, v.id, favoriteIndicators, '').length,
        ])
      ) as Record<IndicatorView, number>,
    [savedPine, favoriteIndicators]
  );
  const nav = useListNav(rows.length, (i) => rows[i] && addRow(rows[i]));

  if (!indicatorsModalOpen) return null;

  const handleAddBuiltIn = (tpl: IndicatorTemplate) =>
    addIndicator(newIndicator(tpl, parseParams(paramDrafts[tpl.name], tpl.defaultParams)));

  const handleAddSavedPine = (item: SavedPineIndicator) => {
    const raw = paramDrafts[item.id];
    let params: PineParamValue[] = item.inputs.map((i) => i.defaultVal);
    if (raw && raw.trim()) {
      const parts = raw.split(',').map((p) => p.trim());
      params = item.inputs.map((inp, idx) => {
        const token = parts[idx];
        if (token === undefined || token === '') return inp.defaultVal;
        if (inp.type === 'bool') return token.toLowerCase() === 'true' || token === '1';
        if (inp.type === 'string' || inp.type === 'source' || inp.type === 'color') return token;
        const n = Number(token);
        return Number.isFinite(n) ? n : inp.defaultVal;
      });
    }

    addIndicator({
      id: `${item.name}_${Date.now()}`,
      name: item.name,
      paneId: item.isMain ? 'candle_pane' : '',
      isMain: item.isMain,
      calcParams: params,
      visible: true,
    });
  };

  const addRow = (row: Row) => (row.kind === 'script' ? handleAddSavedPine(row.item) : handleAddBuiltIn(row.tpl));

  const enterAdds = (row: Row) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addRow(row);
    }
  };

  const starButton = (name: string) => {
    const on = favoriteIndicators.includes(name);
    return (
      <button
        type="button"
        onClick={() => toggleFavoriteIndicator(name)}
        aria-pressed={on}
        aria-label={on ? 'Remove from favorites' : 'Add to favorites'}
        title={on ? 'Remove from favorites' : 'Add to favorites'}
        className={`p-1 rounded shrink-0 cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent ${on ? 'text-warn' : 'text-muted hover:text-fg'}`}
      >
        <Star className={`w-4 h-4 ${on ? 'fill-warn' : ''}`} />
      </button>
    );
  };

  const addButton = (onClick: () => void) => (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1 px-2.5 py-1 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium transition-colors cursor-pointer"
    >
      <Plus className="w-3.5 h-3.5" />
      Add
    </button>
  );

  const scriptRow = (item: SavedPineIndicator, active: boolean, i: number) => {
    const draft = paramDrafts[item.id] ?? item.inputs.map((inp) => inp.defaultVal).join(', ');
    const row: Row = { kind: 'script', item };
    return (
      <div
        data-active={active}
        onMouseMove={() => !active && nav.setIndex(i)}
        onDoubleClick={() => addRow(row)}
        className={rowClass(active)}
      >
        {starButton(item.name)}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13px] font-medium text-fg">
              <Highlight text={item.title} query={query} />
            </span>
            <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono-num ${getVersionBadgeClass(item.version || 5)}`}>
              Pine v{item.version || 5}
            </span>
            {paneBadge(item.isMain)}
          </div>
          <p className="text-[11px] text-muted mt-0.5">
            {item.plots.length} plot(s) · {item.inputs.length} input(s)
          </p>
          {runtimeDiagnostics[item.name] && (
            <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-down bg-down/10 border border-down/30 rounded px-1.5 py-0.5 max-w-full">
              <AlertCircle className="w-3 h-3 shrink-0" />
              <span className="truncate" title={runtimeDiagnostics[item.name].message}>
                Runtime: {runtimeDiagnostics[item.name].message}
              </span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {item.inputs.length > 0 && (
            <input
              value={draft}
              onChange={(e) => setParamDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))}
              onKeyDown={enterAdds(row)}
              title="Inputs (comma-separated)"
              aria-label={`${item.title} inputs`}
              className="w-28 px-2 py-1 rounded bg-panel border border-line text-[11px] font-mono-num text-fg outline-none focus:border-accent"
            />
          )}
          <button
            type="button"
            onClick={() => handleEditPine(item)}
            title="Edit Pine Code"
            aria-label={`Edit ${item.title}`}
            className="p-1.5 rounded bg-line hover:bg-line-strong text-fg cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleDeletePine(item)}
            title="Delete Script"
            aria-label={`Delete ${item.title}`}
            className="p-1.5 rounded bg-line hover:bg-down/20 text-muted hover:text-down cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          {addButton(() => addRow(row))}
        </div>
      </div>
    );
  };

  const builtInRow = (tpl: IndicatorTemplate, active: boolean, i: number) => {
    const draft = paramDrafts[tpl.name] ?? tpl.defaultParams.join(', ');
    const row: Row = { kind: 'builtin', tpl };
    return (
      <div
        data-active={active}
        onMouseMove={() => !active && nav.setIndex(i)}
        onDoubleClick={() => addRow(row)}
        className={rowClass(active)}
      >
        {starButton(tpl.name)}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium text-fg truncate">
              <Highlight text={tpl.label} query={query} />
            </span>
            {paneBadge(tpl.isMain)}
          </div>
          <p className="text-[11px] text-muted mt-0.5 truncate">{tpl.description}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <input
            value={draft}
            onChange={(e) => setParamDrafts((prev) => ({ ...prev, [tpl.name]: e.target.value }))}
            onKeyDown={enterAdds(row)}
            title="Parameters (comma-separated)"
            aria-label={`${tpl.name} parameters`}
            className="w-28 px-2 py-1 rounded bg-panel border border-line text-[11px] font-mono-num text-fg outline-none focus:border-accent"
          />
          {addButton(() => addRow(row))}
        </div>
      </div>
    );
  };

  const emptyText = query.trim()
    ? `Nothing matches “${query.trim()}”.`
    : view === 'favorites'
      ? 'No favorites yet. Star an indicator and it shows up here.'
      : view === 'scripts'
        ? 'No saved scripts yet. Write one in the Pine editor.'
        : 'Nothing here.';
  let lastSection = '';

  const handleCompileAndAdd = () => {
    setCompileError(null);
    try {
      const compiled = compileAndRegisterPineScript(pineCode, editingPineId);
      setSavedPine(getSavedPineIndicators());
      setEditingPineId(compiled.id);

      // Remove existing mounted instance of same custom indicator if re-compiling
      activeIndicators
        .filter((a) => a.name === compiled.name)
        .forEach((a) => removeIndicator(a.id));

      const rev = Date.now();
      addIndicator({
        id: `${compiled.name}_${rev}_${Math.random().toString(36).slice(2, 6)}`,
        name: compiled.name,
        paneId: compiled.isMain ? 'candle_pane' : '',
        isMain: compiled.isMain,
        calcParams: compiled.inputs.map((i) => i.defaultVal),
        visible: true,
        revision: rev,
      });

      showToast('success', `Compiled & added "${compiled.title}" to chart`);
      setTab('catalog');
    } catch (err: any) {
      setCompileError(err?.message || 'Failed to compile Pine Script');
    }
  };

  const handleDeletePine = (item: SavedPineIndicator) => {
    activeIndicators
      .filter((a) => a.name === item.name)
      .forEach((a) => removeIndicator(a.id));
    deleteSavedPineIndicator(item.id);
    setSavedPine(getSavedPineIndicators());
    if (editingPineId === item.id) setEditingPineId(undefined);
  };

  const handleEditPine = (item: SavedPineIndicator) => {
    setEditingPineId(item.id);
    setPineCode(item.code);
    setCompileError(null);
    setTab('pine');
  };

  const resolveDisplayName = (indName: string) => {
    const found = savedPine.find((p) => p.name === indName);
    return found ? found.shortTitle || found.title : indName;
  };

  return (
    <Dialog onClose={() => setIndicatorsModalOpen(false)} label="Indicators" className="mt-12 mb-auto">
      <div
        className="w-[780px] max-w-[calc(100vw-2rem)] h-[640px] max-h-[calc(100vh-6rem)] bg-surface border border-line rounded-lg shadow-tv overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Tabs */}
        <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="text-[15px] font-semibold text-fg">Indicators</h2>
            <Tabs
              label="Indicators"
              orientation="horizontal"
              value={tab}
              onChange={(id) => {
                setCompileError(null);
                setTab(id);
              }}
              items={TOP_TABS}
              className="flex items-center bg-panel rounded p-0.5 border border-line"
              tabClassName={(active) =>
                `px-3 py-1 rounded text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                  active ? 'bg-accent text-white' : 'text-muted hover:text-fg'
                }`
              }
            />
          </div>
          <button
            type="button"
            onClick={() => setIndicatorsModalOpen(false)}
            aria-label="Close"
            className="p-1 rounded text-muted hover:bg-line hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Active Indicators Bar */}
        {activeIndicators.length > 0 && (
          <div className="px-4 py-2 border-b border-line bg-panel/40">
            <div className="text-[10.5px] uppercase tracking-wider text-muted mb-1.5">
              Active on Chart
            </div>
            <div className="flex flex-wrap gap-1.5">
              {activeIndicators.map((ind) => (
                <div
                  key={ind.id}
                  className="flex items-center gap-1.5 px-2 py-1 rounded bg-accent/15 border border-accent/30 text-[11.5px] text-fg"
                >
                  <span>
                    {resolveDisplayName(ind.name)}
                    {ind.calcParams.length > 0 ? ` (${ind.calcParams.join(',')})` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeIndicator(ind.id)}
                    aria-label={`Remove ${resolveDisplayName(ind.name)}`}
                    className="text-muted hover:text-down cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'catalog' ? (
          <div className="flex flex-1 min-h-0">
            <Tabs
              label="Indicator groups"
              value={view}
              onChange={setView}
              items={INDICATOR_VIEWS.map((v) => ({
                id: v.id,
                label: v.label,
                badge: <span className="text-[10.5px] text-muted font-mono-num">{counts[v.id]}</span>,
              }))}
              className="w-[168px] shrink-0 border-r border-line p-2 flex flex-col gap-0.5 overflow-y-auto bg-panel/40"
            />
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="px-4 py-2.5 border-b border-line flex items-center gap-2 bg-panel/60">
                <Search className="w-4 h-4 text-muted" />
                <input
                  data-autofocus
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (e.target.value && view !== 'all') setView('all'); // typing searches everything
                    nav.setIndex(0);
                  }}
                  onKeyDown={nav.onKeyDown}
                  aria-label="Search indicators"
                  placeholder="Search indicators and saved scripts (EMA, RSI, Keltner)..."
                  className="flex-1 bg-transparent text-fg placeholder-muted outline-none text-[13px]"
                />
              </div>

              <div ref={nav.listRef} className="flex-1 overflow-y-auto divide-y divide-line/40">
                {rows.length === 0 && <div className="py-12 text-center text-[12px] text-muted">{emptyText}</div>}
                {rows.map((row, i) => {
                  const section = row.kind === 'script' ? 'My custom Pine scripts' : 'Built-in';
                  const heading = (view === 'all' || view === 'favorites') && section !== lastSection;
                  lastSection = section;
                  return (
                    <React.Fragment key={row.kind === 'script' ? `s-${row.item.id}` : `b-${row.tpl.name}`}>
                      {heading && (
                        <div className="px-4 py-1.5 bg-panel/50 text-[10px] font-semibold uppercase tracking-wider text-muted">
                          {section}
                        </div>
                      )}
                      {row.kind === 'script' ? scriptRow(row.item, i === nav.index, i) : builtInRow(row.tpl, i === nav.index, i)}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Pine Script Editor Tab */
          <div className="flex-1 flex flex-col overflow-hidden">
            {/* Starter Templates Strip */}
            <div className="px-4 py-2 border-b border-line bg-panel/60 flex items-center gap-1.5 overflow-x-auto">
              <span className="text-[10.5px] uppercase tracking-wider text-muted mr-1 shrink-0">
                Templates:
              </span>
              {PINE_STARTER_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => {
                    setEditingPineId(undefined);
                    setPineCode(tpl.code);
                    setCompileError(null);
                  }}
                  title={tpl.description}
                  className="px-2 py-1 rounded bg-surface hover:bg-line border border-line text-[11px] text-fg shrink-0 cursor-pointer transition-colors"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            {/* Live Metadata Detection Bar */}
            <div className="px-4 py-2 border-b border-line bg-panel/30 flex items-center justify-between gap-2 text-[11.5px]">
              {livePreview.ok ? (
                <div className="flex items-center gap-2 flex-wrap min-w-0">
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-mono-num font-semibold ${getVersionBadgeClass(
                      livePreview.parsed.version
                    )}`}
                  >
                    v{livePreview.parsed.version}
                  </span>
                  <span className="font-semibold text-strong">{livePreview.parsed.title}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded ${
                      livePreview.parsed.isMain
                        ? 'bg-accent/15 text-accent'
                        : 'bg-up/15 text-up'
                    }`}
                  >
                    {livePreview.parsed.isMain ? 'Main Overlay' : 'Sub-Pane'}
                  </span>
                  <span className="text-muted">
                    Inputs: {livePreview.parsed.inputs.length} · Plots:{' '}
                    {livePreview.parsed.plots.length}
                    {livePreview.parsed.fills.length > 0
                      ? ` · Fills: ${livePreview.parsed.fills.length}`
                      : ''}
                    {livePreview.parsed.shapes.length > 0
                      ? ` · Shapes: ${livePreview.parsed.shapes.length}`
                      : ''}
                    {livePreview.parsed.plotCandles?.length > 0
                      ? ` · Candles: ${livePreview.parsed.plotCandles.length}`
                      : ''}
                    {livePreview.parsed.hlines.length > 0
                      ? ` · Hlines: ${livePreview.parsed.hlines.length}`
                      : ''}
                  </span>
                  {livePreview.parsed.warnings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowWarningsList((v) => !v)}
                      title={livePreview.parsed.warnings.join('\n')}
                      className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded bg-warn/15 text-warn border border-warn/30 cursor-pointer hover:bg-warn/25"
                    >
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      {livePreview.parsed.warnings.length} notice
                      {livePreview.parsed.warnings.length > 1 ? 's' : ''}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-down min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate" title={livePreview.error}>
                    {livePreview.phase === 'runtime' ? 'Runtime error: ' : 'Syntax error: '}
                    {livePreview.error}
                  </span>
                </div>
              )}
              {editingPineId && (
                <button
                  onClick={() => setEditingPineId(undefined)}
                  className="text-[11px] text-muted hover:text-strong underline cursor-pointer shrink-0"
                >
                  Save as New
                </button>
              )}
            </div>

            {showWarningsList && livePreview.warnings.length > 0 && (
              <div className="px-4 py-1.5 border-b border-line bg-warn/10 text-warn text-[11px] space-y-0.5 max-h-24 overflow-y-auto">
                {livePreview.warnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5">
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Code Editor Textarea */}
            <div className="flex-1 p-3 bg-panel overflow-hidden flex flex-col">
              <textarea
                value={pineCode}
                onChange={(e) => {
                  setPineCode(e.target.value);
                  setCompileError(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const el = e.currentTarget;
                    const start = el.selectionStart;
                    const end = el.selectionEnd;
                    const next = `${pineCode.slice(0, start)}    ${pineCode.slice(end)}`;
                    setPineCode(next);
                    requestAnimationFrame(() => {
                      el.selectionStart = el.selectionEnd = start + 4;
                    });
                  }
                }}
                spellCheck={false}
                placeholder="//@version=6&#10;indicator(&quot;My Indicator&quot;, overlay=true)&#10;..."
                className="flex-1 w-full min-h-[240px] bg-canvas border border-line rounded p-3 text-[12.5px] leading-relaxed font-mono-num text-slate-200 outline-none focus:border-accent resize-none"
              />
              {compileError && (
                <div className="mt-2 px-3 py-2 rounded bg-down/15 border border-down/40 text-down text-[12px] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{compileError}</span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="px-4 py-2.5 border-t border-line bg-surface flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted">
                Pine v1 to v6: type/method/enum, map/matrix/array, plot, plotshape, plotchar, plotarrow,
                plotcandle, hline, fill, bgcolor, barcolor, dynamic ta.*
              </span>
              <button
                onClick={handleCompileAndAdd}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-up hover:bg-up-hover text-white text-[12px] font-semibold transition-colors cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                Compile &amp; Add to Chart
              </button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
};
