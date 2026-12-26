// Text for numbers and times: str.tostring, str.format and str.format_time.
// Number patterns use # (digit if there is one), 0 (digit always), a comma for groups and % for percent.
// Time patterns use the usual letters: y M d H h m s S a E Z, with 'quoted text' left as it is.

import { isNa } from './values';

const MAX_DECIMALS = 10;

/** keep `decimals` digits after the point, drop zeros beyond `minDecimals` */
function fixed(x: number, decimals: number, minDecimals: number): string {
  let s = x.toFixed(Math.min(100, decimals));
  if (s.includes('.')) {
    let end = s.length;
    const keep = s.indexOf('.') + 1 + minDecimals;
    while (end > keep && s[end - 1] === '0') end--;
    if (end > 0 && s[end - 1] === '.') end--;
    s = s.slice(0, end);
  }
  return s;
}

const group = (digits: string): string => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function pattern(value: number, fmt: string): string | undefined {
  const m = /^([#0,]*)(?:\.([#0]*))?(%?)$/.exec(fmt.replace(/\s/g, ''));
  if (!m || (m[1] === '' && m[2] === undefined)) return undefined;
  const [, intPart, decPart = '', pct] = m;
  const required = (decPart.match(/0/g) ?? []).length;
  const x = Math.abs(pct ? value * 100 : value);
  let s = fixed(x, decPart.length, required);
  let [whole, frac] = s.split('.');
  const minInt = (intPart.match(/0/g) ?? []).length;
  whole = whole.padStart(minInt, '0');
  if (intPart.includes(',')) whole = group(whole);
  s = frac !== undefined && frac !== '' ? `${whole}.${frac}` : whole;
  // a value that rounds to nothing does not keep its sign
  const negative = value < 0 && /[1-9]/.test(s);
  return `${negative ? '-' : ''}${s}${pct}`;
}

const decimalsOfTick = (mintick: number): number => {
  if (!(mintick > 0)) return 2;
  let d = 0;
  let t = mintick;
  while (d < 12 && Math.abs(t - Math.round(t)) > 1e-9 * Math.max(1, t)) { t *= 10; d++; }
  return d;
};

export function formatNumber(value: number, format?: string, mintick = 0.01): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'NaN';
  const fmt = format ?? '';
  switch (fmt) {
    case 'mintick': case 'price': return value.toFixed(decimalsOfTick(mintick));
    case 'percent': return `${fixed(value * 100, 2, 0)}%`;
    case 'volume': {
      const a = Math.abs(value);
      const [div, unit] = a >= 1e9 ? [1e9, 'B'] : a >= 1e6 ? [1e6, 'M'] : a >= 1e3 ? [1e3, 'K'] : [1, ''];
      return `${fixed(value / div, unit ? 3 : MAX_DECIMALS, 0)}${unit}`;
    }
    case '': case 'inherit': break;
    default: {
      const shaped = pattern(value, fmt);
      if (shaped !== undefined) return shaped;
    }
  }
  return fixed(value, MAX_DECIMALS, 0);
}

/** what str.tostring gives for a value of any kind */
export function valueToString(v: unknown, format?: string, mintick = 0.01): string {
  if (v === undefined || v === null || isNa(v)) return 'NaN';
  if (typeof v === 'number') return formatNumber(v, format, mintick);
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (Array.isArray(v)) return `[${v.map((x) => valueToString(x, format, mintick)).join(',')}]`;
  return String(v);
}

// ------------------------------------------------------------------ time

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** minutes east of UTC for a zone given as UTC, GMT+3, UTC-05:30 or an IANA name; unknown names count as UTC */
export function zoneOffsetMinutes(ts: number, zone: string): number {
  const z = zone.trim();
  if (z === '' || /^(utc|gmt|z)$/i.test(z)) return 0;
  const fixedZone = /^(?:utc|gmt)?([+-])(\d{1,2})(?::?(\d{2}))?$/i.exec(z);
  if (fixedZone) return (fixedZone[1] === '-' ? -1 : 1) * (Number(fixedZone[2]) * 60 + Number(fixedZone[3] ?? 0));
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    }).formatToParts(ts);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return Math.round((asUtc - Math.floor(ts / 1000) * 1000) / 60000);
  } catch {
    return 0;
  }
}

export function formatTime(ts: number, format = "yyyy-MM-dd'T'HH:mm:ssZ", zone = 'UTC'): string {
  if (typeof ts !== 'number' || !Number.isFinite(ts)) return '';
  const offset = zoneOffsetMinutes(ts, zone);
  const d = new Date(ts + offset * 60000);
  const two = (n: number, width = 2) => String(n).padStart(width, '0');
  const y = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const hour = d.getUTCHours();
  const yearStart = Date.UTC(y, 0, 1);
  const dayOfYear = Math.floor((Date.UTC(y, month, d.getUTCDate()) - yearStart) / 86400000) + 1;
  const sign = offset < 0 ? '-' : '+';
  const off = Math.abs(offset);
  const letters: Record<string, (n: number) => string> = {
    y: (n) => (n === 2 ? two(y % 100) : two(y, n)),
    M: (n) => (n >= 4 ? MONTHS[month] : n === 3 ? MONTHS[month].slice(0, 3) : two(month + 1, n)),
    d: (n) => two(d.getUTCDate(), n),
    D: (n) => two(dayOfYear, n),
    E: (n) => (n >= 4 ? DAYS[d.getUTCDay()] : DAYS[d.getUTCDay()].slice(0, 3)),
    a: () => (hour < 12 ? 'AM' : 'PM'),
    H: (n) => two(hour, n),
    h: (n) => two(hour % 12 === 0 ? 12 : hour % 12, n),
    m: (n) => two(d.getUTCMinutes(), n),
    s: (n) => two(d.getUTCSeconds(), n),
    S: (n) => two(d.getUTCMilliseconds(), n),
    Z: () => `${sign}${two(Math.floor(off / 60))}${two(off % 60)}`,
    z: () => (offset === 0 ? 'UTC' : `GMT${sign}${two(Math.floor(off / 60))}:${two(off % 60)}`),
  };
  let out = '';
  for (let i = 0; i < format.length; ) {
    const ch = format[i];
    if (ch === "'") {
      if (format[i + 1] === "'") { out += "'"; i += 2; continue; }
      const end = format.indexOf("'", i + 1);
      out += format.slice(i + 1, end < 0 ? format.length : end);
      i = end < 0 ? format.length : end + 1;
      continue;
    }
    const fn = letters[ch];
    if (!fn) { out += ch; i++; continue; }
    let n = 1;
    while (format[i + n] === ch) n++;
    out += fn(n);
    i += n;
  }
  return out;
}

// ------------------------------------------------------------------ str.format

/** {0}, {1,number,#.##}, {2,number,percent}, {3,date,yyyy-MM-dd}; 'quoted' text and '' are literal */
export function pineFormat(fmt: string, args: unknown[], mintick = 0.01, zone = 'UTC'): string {
  const text = String(fmt ?? '');
  let out = '';
  for (let i = 0; i < text.length; ) {
    const ch = text[i];
    if (ch === "'") {
      if (text[i + 1] === "'") { out += "'"; i += 2; continue; }
      const end = text.indexOf("'", i + 1);
      out += text.slice(i + 1, end < 0 ? text.length : end);
      i = end < 0 ? text.length : end + 1;
      continue;
    }
    if (ch !== '{') { out += ch; i++; continue; }
    const close = text.indexOf('}', i);
    const m = close < 0 ? null : /^(\d+)(?:,\s*(number|date|time)(?:,\s*(.*))?)?$/.exec(text.slice(i + 1, close));
    if (!m || Number(m[1]) >= args.length) { out += ch; i++; continue; }
    const arg = args[Number(m[1])];
    const kind = m[2];
    const style = m[3]?.trim();
    if (kind === 'number' && typeof arg === 'number') {
      out += style === 'integer' ? formatNumber(Math.round(arg), undefined, mintick) : formatNumber(arg, style, mintick);
    } else if ((kind === 'date' || kind === 'time') && typeof arg === 'number') {
      out += formatTime(arg, style || (kind === 'date' ? 'yyyy-MM-dd' : 'HH:mm:ss'), zone);
    } else out += valueToString(arg, undefined, mintick);
    i = close + 1;
  }
  return out;
}
