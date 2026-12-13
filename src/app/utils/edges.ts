import { ClassNode, Relation, RelationType } from '../models/diagram.model';
import { NodeLayout, Pt, Rect, clipToRect } from './uml';

export type MarkerKind = 'arrow' | 'triangle' | 'diamond' | 'diamond-filled';

export interface EdgeGeom {
  id: string;
  rel: Relation;
  d: string;
  dashed: boolean;
  marker: MarkerKind;
  srcLabel: Pt | null;
  tgtLabel: Pt | null;
  midLabel: Pt;
}

export const RELATION_STYLE: Record<RelationType, { dashed: boolean; marker: MarkerKind; atSource: boolean }> = {
  association: { dashed: false, marker: 'arrow', atSource: false },
  dependency: { dashed: true, marker: 'arrow', atSource: false },
  inheritance: { dashed: false, marker: 'triangle', atSource: false },
  implementation: { dashed: true, marker: 'triangle', atSource: false },
  aggregation: { dashed: false, marker: 'diamond', atSource: true },
  composition: { dashed: false, marker: 'diamond-filled', atSource: true },
};

export function nodeRect(n: ClassNode, l: NodeLayout): Rect {
  return { x: n.x, y: n.y, w: l.w, h: l.h };
}

export function computeEdges(nodes: ClassNode[], relations: Relation[], layouts: Map<string, NodeLayout>): EdgeGeom[] {
  const rects = new Map<string, Rect>();
  for (const n of nodes) {
    const l = layouts.get(n.id);
    if (l) rects.set(n.id, nodeRect(n, l));
  }

  // Count parallel edges between same pair so they can be fanned out.
  const groups = new Map<string, Relation[]>();
  for (const r of relations) {
    const key = [r.sourceId, r.targetId].sort().join('|');
    const g = groups.get(key) ?? [];
    g.push(r);
    groups.set(key, g);
  }

  const out: EdgeGeom[] = [];
  for (const r of relations) {
    const s = rects.get(r.sourceId);
    const t = rects.get(r.targetId);
    if (!s || !t) continue;
    const style = RELATION_STYLE[r.type];

    if (r.sourceId === r.targetId) {
      const idx = groups.get(r.sourceId + '|' + r.sourceId)!.indexOf(r);
      const k = idx * 14;
      const a = { x: s.x + s.w, y: s.y + 22 + k };
      const b = { x: s.x + s.w - 34 - k, y: s.y };
      const ca = { x: a.x + 50 + k, y: a.y };
      const cb = { x: b.x, y: b.y - 50 - k };
      const d = style.atSource
        ? `M${b.x},${b.y} C${cb.x},${cb.y} ${ca.x},${ca.y} ${a.x},${a.y}`
        : `M${a.x},${a.y} C${ca.x},${ca.y} ${cb.x},${cb.y} ${b.x},${b.y}`;
      out.push({
        id: r.id,
        rel: r,
        d,
        dashed: style.dashed,
        marker: style.marker,
        srcLabel: { x: a.x + 14, y: a.y + 14 },
        tgtLabel: { x: b.x - 14, y: b.y - 8 },
        midLabel: { x: s.x + s.w + 30 + k, y: s.y - 30 - k },
      });
      continue;
    }

    const group = groups.get([r.sourceId, r.targetId].sort().join('|'))!;
    const idx = group.indexOf(r);
    const spread = (idx - (group.length - 1) / 2) * 22;

    const c1 = { x: s.x + s.w / 2, y: s.y + s.h / 2 };
    const c2 = { x: t.x + t.w / 2, y: t.y + t.h / 2 };
    const len = Math.hypot(c2.x - c1.x, c2.y - c1.y) || 1;
    // Use a canonical direction for the normal so fanned edges don't cross.
    const canonical = r.sourceId < r.targetId ? 1 : -1;
    const nx = (-(c2.y - c1.y) / len) * canonical;
    const ny = ((c2.x - c1.x) / len) * canonical;
    const o1 = { x: c1.x + nx * spread, y: c1.y + ny * spread };
    const o2 = { x: c2.x + nx * spread, y: c2.y + ny * spread };
    const p1 = clipToRect(s, o1, o2);
    const p2 = clipToRect(t, o2, o1);

    const ux = (p2.x - p1.x) / (Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1);
    const uy = (p2.y - p1.y) / (Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1);
    // label normal (always pointing "up-ish" for readability)
    let lx = -uy;
    let ly = ux;
    if (ly > 0) {
      lx = -lx;
      ly = -ly;
    }

    const [from, to] = style.atSource ? [p2, p1] : [p1, p2];
    out.push({
      id: r.id,
      rel: r,
      d: `M${from.x},${from.y} L${to.x},${to.y}`,
      dashed: style.dashed,
      marker: style.marker,
      srcLabel: { x: p1.x + ux * 26 + lx * 11, y: p1.y + uy * 26 + ly * 11 + 4 },
      tgtLabel: { x: p2.x - ux * 26 + lx * 11, y: p2.y - uy * 26 + ly * 11 + 4 },
      midLabel: { x: (p1.x + p2.x) / 2 + lx * 10, y: (p1.y + p2.y) / 2 + ly * 10 + 4 },
    });
  }
  return out;
}
