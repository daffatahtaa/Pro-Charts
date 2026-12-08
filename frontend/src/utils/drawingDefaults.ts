const LS_TOOL_DEFAULTS_KEY = 'tv_drawing_tool_defaults_v1';

export interface ToolDefaultConfig {
  styles?: Record<string, any>;
  extendData?: Record<string, any>;
}

const INSTANCE_ONLY_EXT_KEYS = new Set(['groupId', 'groupName', 'customTitle', 'label']);

function sanitizeExtendDataForDefault(ext?: Record<string, any> | null): Record<string, any> | undefined {
  if (!ext || typeof ext !== 'object') return undefined;
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(ext)) {
    if (!INSTANCE_ONLY_EXT_KEYS.has(k) && v !== undefined) {
      out[k] = v;
    }
  }
  return Object.keys(out).length > 0 ? JSON.parse(JSON.stringify(out)) : undefined;
}

function loadAllToolDefaults(): Record<string, ToolDefaultConfig> {
  try {
    const raw = localStorage.getItem(LS_TOOL_DEFAULTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAllToolDefaults(all: Record<string, ToolDefaultConfig>) {
  try {
    localStorage.setItem(LS_TOOL_DEFAULTS_KEY, JSON.stringify(all));
  } catch {}
}

export function getToolDefaultConfig(toolName: string): ToolDefaultConfig | null {
  if (!toolName) return null;
  const all = loadAllToolDefaults();
  const entry = all[toolName];
  if (!entry) return null;
  return JSON.parse(JSON.stringify(entry));
}

export function saveToolDefaultConfig(
  toolName: string,
  styles?: Record<string, any> | null,
  extendData?: Record<string, any> | null
): void {
  if (!toolName) return;
  const all = loadAllToolDefaults();
  const cleanExt = sanitizeExtendDataForDefault(extendData);
  const cleanStyles =
    styles && typeof styles === 'object' ? JSON.parse(JSON.stringify(styles)) : undefined;
  all[toolName] = {
    ...(cleanStyles && Object.keys(cleanStyles).length > 0 ? { styles: cleanStyles } : {}),
    ...(cleanExt ? { extendData: cleanExt } : {}),
  };
  writeAllToolDefaults(all);
}

export function resetToolDefaultConfig(toolName: string): void {
  if (!toolName) return;
  const all = loadAllToolDefaults();
  if (toolName in all) {
    delete all[toolName];
    writeAllToolDefaults(all);
  }
}

/**
 * Saved-default overrides for creating a new in-progress overlay.
 * iconStamp excluded: its glyph is content, persisted separately as recent icons.
 */
export function buildSavedToolDefault(toolName: string): {
  styles?: Record<string, any>;
  extendData?: Record<string, any>;
} {
  if (!toolName || toolName === 'iconStamp') return {};
  const saved = getToolDefaultConfig(toolName);
  return {
    ...(saved?.styles ? { styles: saved.styles } : {}),
    ...(saved?.extendData ? { extendData: saved.extendData } : {}),
  };
}

/** Persist the last-used config of a user-drawn overlay as the tool default (#28, #38). */
export function persistLastUsedToolConfig(
  toolName: string,
  styles?: Record<string, any> | null,
  extendData?: Record<string, any> | null
): void {
  if (!toolName || toolName === 'iconStamp') return;
  saveToolDefaultConfig(toolName, styles, extendData);
}

export function getFactoryToolDefaults(toolName: string): {
  styles: Record<string, any>;
  extendData: Record<string, any>;
} {
  const defaultColor = toolName === 'riskRewardShort' ? '#f23645' : '#2962ff';
  return {
    styles: {
      line: {
        color: defaultColor,
        size: 1.5,
        style: 'solid',
        dashedValue: [4, 4],
      },
      polygon: {
        color: `${defaultColor}2e`,
        borderColor: defaultColor,
        borderSize: 1.5,
      },
      rect: {
        color: `${defaultColor}2e`,
        borderColor: defaultColor,
        borderSize: 1.5,
      },
    },
    extendData: {
      opacity: 1,
    },
  };
}
