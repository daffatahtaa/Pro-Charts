import React from 'react';
import { SpecIcon, type IconProps } from './Icon';
import { GLYPHS } from './glyphs';
import { TOOL_ICONS } from './tools';

export type IconComponent = React.FC<IconProps>;

const I = Object.fromEntries(
  Object.entries(GLYPHS).map(([name, spec]) => [name, (props: IconProps) => <SpecIcon spec={spec} {...props} />]),
) as Record<keyof typeof GLYPHS, IconComponent>;

/** The icon of a drawing tool, 28px like the toolbar buttons. */
export const ToolIcon: React.FC<IconProps & { id: string }> = ({ id, ...props }) => (
  <SpecIcon spec={TOOL_ICONS[id] ?? TOOL_ICONS.segment} size={28} {...props} />
);

export const {
  X, Plus, Minus, Check, Search, ChevronDown, ChevronUp, ChevronRight, ChevronLeft,
  ChevronsDown, ChevronsUp, ChevronsRight, GroupArrow, RotateCcw, RefreshCw, Trash2, Eye,
  EyeOff, Calendar, Settings, Bell, BellPlus, AlarmClockPlus, BarChart3, Clock, AlertTriangle,
  AlertCircle, Info, CheckCircle2, Lock, Unlock, Layers, Newspaper, BookOpen, Copy, Folder,
  FolderPlus, FolderMinus, ExternalLink, TrendingUp, Star, Volume2, VolumeX, Camera, Minimize,
  Maximize, UserCheck, Sparkles, Loader2, Crosshair, Download, BookmarkPlus, Zap, Sliders,
  SlidersHorizontal, Pencil, MoreHorizontal, Edit3, GripVertical, GripHorizontal, Ruler, Code2, Play, Pause,
  StepForward, StepBack, Rewind, Flag, List, Database, KeyRound, Server, Shield, ShieldCheck,
  Laptop, Trophy, History, Scissors, Pin, Tag, Palette, Square, ArrowUpRight, ArrowDownRight,
  MoveUpRight, Type, SeparatorVertical, GitCommitHorizontal, ArrowUpDown, Magnet, PenTool,
  Heart, ZoomIn, Dices, FlaskConical, Link2, Moon, Sun, Waves, PanelRight, Wifi, WifiOff,
  CandlestickChart, LineChart, Monitor, LayoutGrid, Undo2, Redo2, Save, FileText,
} = I;
