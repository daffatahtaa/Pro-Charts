import React, { useState } from 'react';
import { Edit3, Trash2, X } from './icons';
import { Dialog } from './ui/Dialog';
import { Tabs, type TabItem } from './ui/Tabs';
import { useChartStore } from '../store/useChartStore';
import { cleanName, sameName, type Named } from '../utils/namedItems';

type Kind = 'layouts' | 'templates';

const TABS: Array<TabItem<Kind>> = [
  { id: 'layouts', label: 'Layouts' },
  { id: 'templates', label: 'Templates' },
];

const iconButton =
  'p-1.5 rounded text-muted hover:bg-line hover:text-fg cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent';

interface NamedListProps<T extends Named> {
  items: T[];
  detail: (item: T) => string;
  actionLabel: string;
  onAction: (item: T) => void;
  onRename: (id: string, name: string) => void;
  onDelete: (id: string) => void;
  empty: string;
}

function NamedList<T extends Named>({ items, detail, actionLabel, onAction, onRename, onDelete, empty }: NamedListProps<T>) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  if (items.length === 0) return <div className="py-12 text-center text-[12px] text-muted">{empty}</div>;

  return (
    <ul className="divide-y divide-line/40">
      {items.map((item) => (
        <li key={item.id} className="px-4 py-2.5 flex items-center gap-2">
          <div className="min-w-0 flex-1">
            {editing === item.id ? (
              <input
                autoFocus
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onRename(item.id, draft);
                    setEditing(null);
                  } else if (e.key === 'Escape') {
                    e.preventDefault(); // cancel the rename, keep the dialog
                    setEditing(null);
                  }
                }}
                onBlur={() => setEditing(null)}
                aria-label={`New name for ${item.name}`}
                className="w-full px-2 py-1 rounded bg-panel border border-accent text-[13px] text-strong outline-none"
              />
            ) : (
              <div className="text-[13px] font-medium text-fg truncate">{item.name}</div>
            )}
            <div className="text-[11px] text-muted truncate">{detail(item)}</div>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditing(item.id);
              setDraft(item.name);
            }}
            title="Rename"
            aria-label={`Rename ${item.name}`}
            className={iconButton}
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onDelete(item.id)}
            title="Delete"
            aria-label={`Delete ${item.name}`}
            className={`${iconButton} hover:text-down`}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onAction(item)}
            className="px-3 py-1 rounded bg-accent hover:bg-accent-hover text-white text-[11.5px] font-medium transition-colors cursor-pointer"
          >
            {actionLabel}
          </button>
        </li>
      ))}
    </ul>
  );
}

const when = (ts?: number) => (ts ? new Date(ts).toLocaleDateString() : 'saved earlier');
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

const LayoutsDialog: React.FC<{ kind: Kind }> = ({ kind }) => {
  const s = useChartStore();
  const [name, setName] = useState('');
  const close = () => s.setLayoutsModal(null);
  const items = kind === 'layouts' ? s.savedLayouts : s.chartTemplates;
  const replaces = items.some((x) => sameName(x.name, name));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cleanName(name)) return;
    if (kind === 'layouts') s.saveLayout(name);
    else s.saveChartTemplate(name);
    setName('');
  };

  return (
    <Dialog onClose={close} label="Layouts and templates" className="mt-16 mb-auto">
      <div className="w-[580px] max-w-[calc(100vw-2rem)] h-[520px] max-h-[calc(100vh-6rem)] bg-surface border border-line rounded-lg shadow-tv overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-line flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <h2 className="text-[15px] font-semibold text-fg">Layouts &amp; templates</h2>
            <Tabs
              label="Saved sets"
              orientation="horizontal"
              value={kind}
              onChange={(id) => s.setLayoutsModal(id)}
              items={TABS}
              className="flex items-center bg-panel rounded p-0.5 border border-line"
              tabClassName={(active) =>
                `px-3 py-1 rounded text-[12px] font-medium transition-colors cursor-pointer outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                  active ? 'bg-accent text-white' : 'text-muted hover:text-fg'
                }`
              }
            />
          </div>
          <button type="button" onClick={close} aria-label="Close" className={iconButton}>
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={submit} className="px-4 py-3 border-b border-line bg-panel/60 space-y-1.5">
          <div className="flex items-center gap-2">
            <input
              data-autofocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label={kind === 'layouts' ? 'Layout name' : 'Template name'}
              placeholder={kind === 'layouts' ? 'Name this layout (symbol, timeframe, panes, indicators)' : 'Name this template (look and indicators)'}
              className="flex-1 px-2.5 py-1.5 rounded bg-surface border border-line focus:border-accent text-[13px] text-fg placeholder-muted outline-none"
            />
            <button
              type="submit"
              disabled={!cleanName(name)}
              className="px-3 py-1.5 rounded bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-white text-[12px] font-medium transition-colors cursor-pointer"
            >
              {replaces ? 'Replace' : 'Save'}
            </button>
          </div>
          {replaces && <p className="text-[11px] text-warn">A saved item with this name exists; saving replaces it.</p>}
        </form>

        <div className="flex-1 overflow-y-auto">
          {kind === 'layouts' ? (
            <NamedList
              items={s.savedLayouts}
              detail={(l) => `${l.layout.symbol} · ${l.layout.timeframe} · ${count(l.layout.activeIndicators.length, 'indicator')} · ${when(l.savedAt)}`}
              actionLabel="Load"
              onAction={(l) => {
                s.loadLayout(l.id);
                close();
              }}
              onRename={s.renameLayout}
              onDelete={s.deleteLayout}
              empty="No layouts yet. Set the chart up the way you like it and save it here."
            />
          ) : (
            <NamedList
              items={s.chartTemplates}
              detail={(t) => `${t.chartType.replace(/_/g, ' ')} · ${count(t.indicators?.length ?? 0, 'indicator')} · ${when(t.savedAt)}`}
              actionLabel="Apply"
              onAction={(t) => {
                s.applyChartTemplate(t.id);
                close();
              }}
              onRename={s.renameChartTemplate}
              onDelete={s.deleteChartTemplate}
              empty="No templates yet. A template keeps the chart's look and indicators."
            />
          )}
        </div>
      </div>
    </Dialog>
  );
};

export const LayoutsModal: React.FC = () => {
  const kind = useChartStore((s) => s.layoutsModal);
  return kind ? <LayoutsDialog kind={kind} /> : null;
};
