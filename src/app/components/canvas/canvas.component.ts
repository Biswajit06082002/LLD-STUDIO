import {
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
  viewChild,
  afterNextRender,
} from '@angular/core';
import { DiagramStore } from '../../services/diagram-store.service';
import { ExportService } from '../../services/export.service';
import { UiService } from '../../services/ui.service';
import { ClassKind, ClassNode, KIND_COLORS, Relation, Viewport } from '../../models/diagram.model';
import { FONT_FAMILY, LINE_H, Pt, SECTION_PAD, rectContains, stereotype } from '../../utils/uml';
import { computeEdges, nodeRect } from '../../utils/edges';

type Drag =
  | { mode: 'pan'; sx: number; sy: number; vx: number; vy: number; moved: boolean }
  | { mode: 'node'; id: string; offX: number; offY: number; sx: number; sy: number; moved: boolean }
  | { mode: 'connect'; sourceId: string; sx: number; sy: number };

@Component({
  selector: 'app-canvas',
  templateUrl: './canvas.component.html',
  styleUrl: './canvas.component.scss',
  host: { class: 'canvas-host' },
})
export class CanvasComponent {
  protected readonly store = inject(DiagramStore);
  protected readonly ui = inject(UiService);
  private readonly svgRef = viewChild.required<ElementRef<SVGSVGElement>>('svg');

  protected readonly FONT = FONT_FAMILY;
  protected readonly LINE_H = LINE_H;
  protected readonly PAD = SECTION_PAD;
  protected readonly stereotype = stereotype;

  protected readonly diagram = this.store.diagram;
  protected readonly layouts = this.store.layouts;
  protected readonly vp = computed(() => this.diagram().viewport);
  protected readonly edges = computed(() =>
    computeEdges(this.diagram().nodes, this.diagram().relations, this.layouts()),
  );

  protected readonly connectPreview = signal<{ from: Pt; to: Pt; targetId: string | null } | null>(null);
  protected readonly hoverNodeId = signal<string | null>(null);
  protected readonly panning = signal(false);
  private drag: Drag | null = null;

  // ---- touch state ----
  /** Active pointers in screen coordinates (for pinch-zoom). */
  private pointers = new Map<number, Pt>();
  private pinch: { d0: number; mid0: Pt; v0: Viewport } | null = null;
  private lastTap: { t: number; x: number; y: number; nodeId: string | null } | null = null;
  private lastPointerType = 'mouse';

  constructor() {
    const destroyRef = inject(DestroyRef);
    const exporter = inject(ExportService);
    afterNextRender(() => {
      const el = this.svgRef().nativeElement;
      exporter.svg = el;
      let first = true;
      const ro = new ResizeObserver(() => {
        const r = el.getBoundingClientRect();
        if (!r.width) return; // hidden (Code tab)
        this.store.canvasSize.set({ w: r.width, h: r.height });
        if (first) {
          first = false;
          this.store.fitView();
        }
      });
      ro.observe(el);
      // Wheel must be non-passive so we can prevent page scroll.
      const onWheel = (e: WheelEvent) => this.onWheel(e);
      el.addEventListener('wheel', onWheel, { passive: false });
      // Track every pointer in the capture phase (before node handlers stop propagation)
      // so two fingers anywhere on the canvas start a pinch.
      const onDownCapture = (e: PointerEvent) => {
        this.lastPointerType = e.pointerType;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (this.pointers.size === 2) this.startPinch();
      };
      const onUpCapture = (e: PointerEvent) => {
        this.pointers.delete(e.pointerId);
        if (this.pinch && this.pointers.size < 2) {
          this.pinch = null;
          this.drag = null; // ignore the remaining finger until it is lifted
        }
      };
      el.addEventListener('pointerdown', onDownCapture, true);
      el.addEventListener('pointerup', onUpCapture, true);
      el.addEventListener('pointercancel', onUpCapture, true);
      destroyRef.onDestroy(() => {
        ro.disconnect();
        el.removeEventListener('wheel', onWheel);
        el.removeEventListener('pointerdown', onDownCapture, true);
        el.removeEventListener('pointerup', onUpCapture, true);
        el.removeEventListener('pointercancel', onUpCapture, true);
      });
    });
  }

  // ---------- helpers ----------

  protected headerColor(n: ClassNode): string {
    return n.color || KIND_COLORS[n.kind];
  }

  protected headerPath(w: number, h: number): string {
    return `M0,7 a7,7 0 0 1 7,-7 h${w - 14} a7,7 0 0 1 7,7 v${h - 7} h${-w} z`;
  }

  protected isSelected(kind: 'node' | 'relation', id: string): boolean {
    const s = this.store.selection();
    return !!s && s.kind === kind && s.id === id;
  }

  protected markerId(marker: string, rel: Relation): string {
    return `url(#m-${marker}${this.isSelected('relation', rel.id) ? '-sel' : ''})`;
  }

  private toWorld(e: { clientX: number; clientY: number }): Pt {
    const r = this.svgRef().nativeElement.getBoundingClientRect();
    const v = this.vp();
    return { x: (e.clientX - r.left - v.x) / v.zoom, y: (e.clientY - r.top - v.y) / v.zoom };
  }

  private nodeAt(p: Pt): ClassNode | null {
    const nodes = this.diagram().nodes;
    for (let i = nodes.length - 1; i >= 0; i--) {
      const l = this.layouts().get(nodes[i].id);
      if (l && rectContains(nodeRect(nodes[i], l), p, 4)) return nodes[i];
    }
    return null;
  }

  private snap(v: number): number {
    return this.store.snapToGrid() ? Math.round(v / 10) * 10 : Math.round(v);
  }

  /**
   * Capture the pointer only once a drag really starts, so that plain clicks /
   * double-clicks still reach the element under the cursor.
   */
  private capture(e: PointerEvent) {
    try {
      this.svgRef().nativeElement.setPointerCapture(e.pointerId);
    } catch {
      /* pointer already released */
    }
  }

  private startPinch() {
    const [a, b] = [...this.pointers.values()];
    const r = this.svgRef().nativeElement.getBoundingClientRect();
    this.pinch = {
      d0: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)),
      mid0: { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top },
      v0: { ...this.vp() },
    };
    this.drag = null;
    this.connectPreview.set(null);
    this.panning.set(false);
  }

  private updatePinch() {
    const p = this.pinch!;
    const [a, b] = [...this.pointers.values()];
    const r = this.svgRef().nativeElement.getBoundingClientRect();
    const mid = { x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
    const zoom = Math.min(3, Math.max(0.2, (p.v0.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / p.d0));
    const wx = (p.mid0.x - p.v0.x) / p.v0.zoom;
    const wy = (p.mid0.y - p.v0.y) / p.v0.zoom;
    this.store.setViewport({ zoom, x: mid.x - wx * zoom, y: mid.y - wy * zoom });
  }

  /** Returns true when this tap completes a double-tap at the same spot / node. */
  private isDoubleTap(e: PointerEvent, nodeId: string | null): boolean {
    if (e.pointerType === 'mouse') return false; // mice get real dblclick events
    const now = Date.now();
    const prev = this.lastTap;
    const hit =
      !!prev && now - prev.t < 350 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 30 && prev.nodeId === nodeId;
    this.lastTap = hit ? null : { t: now, x: e.clientX, y: e.clientY, nodeId };
    return hit;
  }

  // ---------- events ----------

  protected onBgDown(e: PointerEvent) {
    if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
    const v = this.vp();
    this.drag = { mode: 'pan', sx: e.clientX, sy: e.clientY, vx: v.x, vy: v.y, moved: false };
  }

  protected onNodeDown(e: PointerEvent, n: ClassNode) {
    if (e.button !== 0) return; // right-drag on a node still pans
    e.stopPropagation();
    this.store.selection.set({ kind: 'node', id: n.id });
    // bring to front
    const nodes = this.diagram().nodes;
    if (nodes[nodes.length - 1].id !== n.id) {
      this.store.update(
        (d) => {
          d.nodes = [...d.nodes.filter((x) => x.id !== n.id), n];
        },
        { record: false },
      );
    }
    const p = this.toWorld(e);
    this.drag = { mode: 'node', id: n.id, offX: p.x - n.x, offY: p.y - n.y, sx: e.clientX, sy: e.clientY, moved: false };
  }

  protected onHandleDown(e: PointerEvent, n: ClassNode) {
    if (e.button !== 0) return;
    e.stopPropagation();
    this.drag = { mode: 'connect', sourceId: n.id, sx: e.clientX, sy: e.clientY };
    const l = this.layouts().get(n.id)!;
    const from = { x: n.x + l.w / 2, y: n.y + l.h / 2 };
    this.connectPreview.set({ from, to: this.toWorld(e), targetId: null });
    this.svgRef().nativeElement.setPointerCapture(e.pointerId);
  }

  protected onEdgeDown(e: PointerEvent, r: Relation) {
    if (e.button !== 0) return;
    e.stopPropagation();
    this.store.selection.set({ kind: 'relation', id: r.id });
    if (this.ui.isMobile()) this.ui.openSheet('peek');
  }

  protected onMove(e: PointerEvent) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.pinch) {
      if (this.pointers.size >= 2) this.updatePinch();
      return;
    }
    const d = this.drag;
    if (!d) return;
    if (d.mode === 'pan') {
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (!d.moved && Math.hypot(dx, dy) < 3) return;
      d.moved = true;
      this.capture(e);
      this.panning.set(true);
      this.store.setViewport({ ...this.vp(), x: d.vx + dx, y: d.vy + dy });
    } else if (d.mode === 'node') {
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 3) return;
        d.moved = true;
        this.capture(e);
        this.store.checkpoint();
      }
      const p = this.toWorld(e);
      this.store.moveNodes([{ id: d.id, x: this.snap(p.x - d.offX), y: this.snap(p.y - d.offY) }]);
    } else if (d.mode === 'connect') {
      const p = this.toWorld(e);
      const target = this.nodeAt(p);
      const prev = this.connectPreview();
      if (prev) this.connectPreview.set({ from: prev.from, to: p, targetId: target?.id ?? null });
    }
  }

  protected onUp(e: PointerEvent) {
    const d = this.drag;
    this.drag = null;
    this.panning.set(false);
    if (!d) return;
    if (d.mode === 'pan' && !d.moved && e.button === 0) {
      // tap / click on empty canvas
      if (this.ui.connectFrom()) {
        this.ui.cancelConnect();
        return;
      }
      if (this.isDoubleTap(e, null)) {
        this.createAt(e);
        return;
      }
      this.store.selection.set(null);
    } else if (d.mode === 'node' && !d.moved) {
      // tap / click on a class
      const from = this.ui.connectFrom();
      if (from) {
        this.store.addRelation(from, d.id);
        this.ui.cancelConnect();
        if (this.ui.isMobile()) this.ui.openSheet('peek');
        return;
      }
      if (this.isDoubleTap(e, d.id)) {
        this.store.focusNameTick.update((v) => v + 1);
        return;
      }
      if (this.ui.isMobile()) this.ui.openSheet('peek');
    } else if (d.mode === 'connect') {
      this.connectPreview.set(null);
      const p = this.toWorld(e);
      const target = this.nodeAt(p);
      if (target) {
        this.store.addRelation(d.sourceId, target.id);
      } else if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) > 40) {
        // Dropped on empty canvas: create a new class there and connect to it.
        const kind: ClassKind =
          this.store.connectorType() === 'implementation' ? 'interface' : 'class';
        const n = this.store.addNode(kind, this.snap(p.x - 85), this.snap(p.y - 24));
        this.store.addRelation(d.sourceId, n.id);
        this.store.selection.set({ kind: 'node', id: n.id });
        this.store.focusNameTick.update((v) => v + 1);
      }
    }
  }

  private createAt(e: { clientX: number; clientY: number }) {
    const p = this.toWorld(e);
    this.store.addNode('class', this.snap(p.x - 85), this.snap(p.y - 30));
    this.store.focusNameTick.update((v) => v + 1);
  }

  protected onBgDblClick(e: MouseEvent) {
    if (this.lastPointerType !== 'mouse') return; // touch double-taps are handled in onUp
    this.createAt(e);
  }

  protected onNodeDblClick(e: MouseEvent, n: ClassNode) {
    e.stopPropagation();
    if (this.lastPointerType !== 'mouse') return;
    this.store.selection.set({ kind: 'node', id: n.id });
    this.store.focusNameTick.update((v) => v + 1);
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    const v = this.vp();
    const r = this.svgRef().nativeElement.getBoundingClientRect();
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) * 1.5) {
      // horizontal trackpad scroll => pan
      this.store.setViewport({ ...v, x: v.x - e.deltaX });
      return;
    }
    const mx = e.clientX - r.left;
    const my = e.clientY - r.top;
    const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    const zoom = Math.min(3, Math.max(0.2, v.zoom * factor));
    this.store.setViewport({
      zoom,
      x: mx - (mx - v.x) * (zoom / v.zoom),
      y: my - (my - v.y) * (zoom / v.zoom),
    });
  }

  protected onDragOver(e: DragEvent) {
    if (e.dataTransfer?.types.includes('application/x-lld-kind')) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
    }
  }

  protected onDrop(e: DragEvent) {
    const kind = e.dataTransfer?.getData('application/x-lld-kind') as ClassKind;
    if (!kind) return;
    e.preventDefault();
    const p = this.toWorld(e);
    this.store.addNode(kind, this.snap(p.x - 85), this.snap(p.y - 20));
    this.store.focusNameTick.update((v) => v + 1);
  }

  /** Used by the export service. */
  get svgElement(): SVGSVGElement {
    return this.svgRef().nativeElement;
  }
}
