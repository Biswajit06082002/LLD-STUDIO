import { ClassNode, Member, Visibility, uid } from '../models/diagram.model';

const MEMBER_RE =
  /^\s*([+\-#~])?\s*((?:(?:static|abstract)\s+)*)([A-Za-z_$][\w$]*)\s*(?:\(([^)]*)\))?\s*(?::\s*(.*?))?\s*$/;

/**
 * Parses UML-ish member text:
 *   "- name: String"            -> attribute
 *   "+ static getInstance(): X" -> static method
 *   "# abstract area(): double" -> abstract method
 */
export function parseMember(text: string, defaultVis: Visibility = '+'): (Member & { isMethod: boolean }) | null {
  const t = text.trim();
  if (!t) return null;
  const m = MEMBER_RE.exec(t);
  if (!m) {
    return { id: uid('m_'), visibility: defaultVis, name: t, type: '', isMethod: t.includes('(') };
  }
  const [, vis, mods, name, params, type] = m;
  const isMethod = params !== undefined;
  return {
    id: uid('m_'),
    visibility: (vis as Visibility) ?? defaultVis,
    name,
    type: (type ?? '').trim(),
    params: isMethod ? (params ?? '').trim() : undefined,
    isStatic: /\bstatic\b/.test(mods ?? ''),
    isAbstract: /\babstract\b/.test(mods ?? ''),
    isMethod,
  };
}

/** Text used inside the editor inputs (round-trips through parseMember). */
export function formatMemberEdit(m: Member, isMethod: boolean): string {
  const mods = `${m.isStatic ? 'static ' : ''}${m.isAbstract ? 'abstract ' : ''}`;
  const sig = isMethod ? `${m.name}(${m.params ?? ''})` : m.name;
  return `${m.visibility} ${mods}${sig}${m.type ? ': ' + m.type : ''}`;
}

/** Text shown on the canvas (modifiers are shown via underline / italics). */
export function formatMemberDisplay(m: Member, isMethod: boolean): string {
  const sig = isMethod ? `${m.name}(${m.params ?? ''})` : m.name;
  return `${m.visibility} ${sig}${m.type ? ': ' + m.type : ''}`;
}

// ---------- Layout ----------

export const HEADER_H = 34;
export const STEREO_H = 14;
export const LINE_H = 19;
export const SECTION_PAD = 7;
export const EMPTY_SECTION_H = 14;
export const MIN_W = 170;

let measureCtx: CanvasRenderingContext2D | null = null;
const widthCache = new Map<string, number>();

export const FONT_FAMILY = "Inter, 'Segoe UI', system-ui, -apple-system, sans-serif";

export function textWidth(text: string, font: string): number {
  const key = font + '|' + text;
  const hit = widthCache.get(key);
  if (hit !== undefined) return hit;
  if (!measureCtx && typeof document !== 'undefined') {
    measureCtx = document.createElement('canvas').getContext('2d');
  }
  let w = text.length * 7;
  if (measureCtx) {
    measureCtx.font = font;
    w = measureCtx.measureText(text).width;
  }
  if (widthCache.size > 5000) widthCache.clear();
  widthCache.set(key, w);
  return w;
}

export interface NodeLayout {
  w: number;
  h: number;
  headerH: number;
  /** y offset of first section (attributes or enum values) */
  sec1Y: number;
  sec1H: number;
  sec2Y: number;
  sec2H: number;
  sec1Lines: { text: string; isStatic: boolean; isAbstract: boolean }[];
  sec2Lines: { text: string; isStatic: boolean; isAbstract: boolean }[];
}

export function stereotype(n: ClassNode): string | null {
  if (n.kind === 'interface') return '«interface»';
  if (n.kind === 'enum') return '«enumeration»';
  if (n.kind === 'abstract') return '«abstract»';
  return null;
}

export function layoutNode(n: ClassNode): NodeLayout {
  const headerH = HEADER_H + (stereotype(n) ? STEREO_H : 0);
  const sec1Lines =
    n.kind === 'enum'
      ? n.values.map((v) => ({ text: v, isStatic: false, isAbstract: false }))
      : n.attributes.map((a) => ({ text: formatMemberDisplay(a, false), isStatic: !!a.isStatic, isAbstract: false }));
  const sec2Lines = n.methods.map((m) => ({
    text: formatMemberDisplay(m, true),
    isStatic: !!m.isStatic,
    isAbstract: !!m.isAbstract || n.kind === 'interface',
  }));
  const sec1H = sec1Lines.length ? sec1Lines.length * LINE_H + SECTION_PAD * 2 : EMPTY_SECTION_H;
  const sec2H = sec2Lines.length ? sec2Lines.length * LINE_H + SECTION_PAD * 2 : EMPTY_SECTION_H;

  let w = textWidth(n.name || ' ', `700 14px ${FONT_FAMILY}`) + 40;
  for (const l of [...sec1Lines, ...sec2Lines]) {
    w = Math.max(w, textWidth(l.text, `${l.isAbstract ? 'italic ' : ''}12.5px ${FONT_FAMILY}`) + 28);
  }
  w = Math.ceil(Math.max(MIN_W, w));
  return {
    w,
    h: headerH + sec1H + sec2H,
    headerH,
    sec1Y: headerH,
    sec1H,
    sec2Y: headerH + sec1H,
    sec2H,
    sec1Lines,
    sec2Lines,
  };
}

// ---------- Geometry ----------

export interface Pt {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Point where the ray from rect center towards `to` leaves the rect. */
export function clipToRect(r: Rect, from: Pt, to: Pt): Pt {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return from;
  const hw = r.w / 2;
  const hh = r.h / 2;
  const cx = r.x + hw;
  const cy = r.y + hh;
  // parametric line from `from`, find exit from rect
  const ts: number[] = [];
  if (dx !== 0) {
    ts.push((cx - hw - from.x) / dx, (cx + hw - from.x) / dx);
  }
  if (dy !== 0) {
    ts.push((cy - hh - from.y) / dy, (cy + hh - from.y) / dy);
  }
  let best = Infinity;
  for (const t of ts) {
    if (t <= 0) continue;
    const px = from.x + dx * t;
    const py = from.y + dy * t;
    if (px >= cx - hw - 0.5 && px <= cx + hw + 0.5 && py >= cy - hh - 0.5 && py <= cy + hh + 0.5) {
      best = Math.min(best, t);
    }
  }
  if (!isFinite(best)) return from;
  return { x: from.x + dx * best, y: from.y + dy * best };
}

export function rectContains(r: Rect, p: Pt, pad = 0): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.w + pad && p.y >= r.y - pad && p.y <= r.y + r.h + pad;
}

export function toCamel(name: string): string {
  return name ? name.charAt(0).toLowerCase() + name.slice(1) : name;
}
