import { Injectable, inject } from '@angular/core';
import { DiagramStore } from './diagram-store.service';
import { Diagram } from '../models/diagram.model';

@Injectable({ providedIn: 'root' })
export class ExportService {
  private readonly store = inject(DiagramStore);
  /** Set by the canvas component once rendered. */
  svg: SVGSVGElement | null = null;

  private fileBase(): string {
    return (this.store.diagram().name || 'design').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'design';
  }

  download(filename: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  exportJson() {
    const d = this.store.diagram();
    const blob = new Blob([JSON.stringify({ format: 'lld-studio', version: 1, diagram: d }, null, 2)], {
      type: 'application/json',
    });
    this.download(this.fileBase() + '.lld.json', blob);
  }

  async importJson(file: File): Promise<string | null> {
    try {
      const data = JSON.parse(await file.text());
      const d: Diagram = data?.diagram ?? data;
      if (!d || !Array.isArray(d.nodes)) return 'This file does not look like an LLD Studio design.';
      this.store.addDiagram({ ...d, name: d.name || file.name.replace(/\.(lld\.)?json$/i, '') });
      setTimeout(() => this.store.fitView(), 50);
      return null;
    } catch {
      return 'Could not read the file (invalid JSON).';
    }
  }

  /** Build a standalone SVG string of the whole diagram (not just the visible area). */
  private async buildSvg(): Promise<{ markup: string; w: number; h: number } | null> {
    const svg = this.svg;
    const d = this.store.diagram();
    if (!svg || !d.nodes.length) return null;

    // Clear selection so the export shows the neutral style, then wait for re-render.
    const sel = this.store.selection();
    this.store.selection.set(null);
    await new Promise((r) => setTimeout(r, 80));

    const world = svg.querySelector('g.world') as SVGGElement;
    const bbox = world.getBBox();
    const pad = 30;
    const x = bbox.x - pad;
    const y = bbox.y - pad;
    const w = Math.ceil(bbox.width + pad * 2);
    const h = Math.ceil(bbox.height + pad * 2);

    const clone = world.cloneNode(true) as SVGGElement;
    clone.removeAttribute('transform');
    clone.querySelectorAll('.ui-only').forEach((el) => el.remove());
    // strip Angular comment nodes / attributes noise
    const walker = document.createTreeWalker(clone, NodeFilter.SHOW_COMMENT);
    const comments: Node[] = [];
    while (walker.nextNode()) comments.push(walker.currentNode);
    comments.forEach((c) => c.parentNode?.removeChild(c));

    const defs = svg.querySelector('defs')!.cloneNode(true) as SVGDefsElement;
    defs.querySelector('pattern')?.remove();

    const ns = 'http://www.w3.org/2000/svg';
    const out = document.createElementNS(ns, 'svg');
    out.setAttribute('xmlns', ns);
    out.setAttribute('width', String(w));
    out.setAttribute('height', String(h));
    out.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('x', String(x));
    bg.setAttribute('y', String(y));
    bg.setAttribute('width', String(w));
    bg.setAttribute('height', String(h));
    bg.setAttribute('fill', '#ffffff');
    out.append(defs, bg, clone);

    this.store.selection.set(sel);
    return { markup: new XMLSerializer().serializeToString(out), w, h };
  }

  async exportSvg() {
    const r = await this.buildSvg();
    if (!r) return;
    this.download(this.fileBase() + '.svg', new Blob([r.markup], { type: 'image/svg+xml' }));
  }

  async exportPng(scale = 2) {
    const r = await this.buildSvg();
    if (!r) return;
    const img = new Image();
    const url = URL.createObjectURL(new Blob([r.markup], { type: 'image/svg+xml;charset=utf-8' }));
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Failed to render SVG'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = r.w * scale;
    canvas.height = r.h * scale;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, r.w, r.h);
    URL.revokeObjectURL(url);
    canvas.toBlob((blob) => blob && this.download(this.fileBase() + '.png', blob), 'image/png');
  }
}
