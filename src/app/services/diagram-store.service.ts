import { Injectable, PLATFORM_ID, computed, effect, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import {
  ClassKind,
  ClassNode,
  Diagram,
  Member,
  Relation,
  RelationType,
  Selection,
  Viewport,
  emptyDiagram,
  uid,
} from '../models/diagram.model';
import { NodeLayout, layoutNode } from '../utils/uml';
import { sampleDiagram } from './sample';

const STORAGE_KEY = 'lld-studio:v1';
const HISTORY_LIMIT = 200;

interface PersistedState {
  diagrams: Diagram[];
  activeId: string;
}

@Injectable({ providedIn: 'root' })
export class DiagramStore {
  private readonly _diagrams = signal<Diagram[]>([]);
  private readonly _activeId = signal<string>('');

  readonly diagrams = this._diagrams.asReadonly();
  readonly activeId = this._activeId.asReadonly();
  readonly diagram = computed<Diagram>(
    () => this._diagrams().find((d) => d.id === this._activeId()) ?? this._diagrams()[0],
  );

  readonly selection = signal<Selection>(null);
  readonly connectorType = signal<RelationType>('association');
  readonly snapToGrid = signal(true);
  /** Size of the canvas element in screen px (set by the canvas). */
  readonly canvasSize = signal({ w: 1000, h: 700 });
  /** Incremented to ask the inspector to focus & select the class name field. */
  readonly focusNameTick = signal(0);
  private addCounter = 0;

  /** Cached layout per node; only nodes whose object identity changed are re-measured. */
  private layoutCache = new WeakMap<ClassNode, NodeLayout>();
  readonly layouts = computed(() => {
    const map = new Map<string, NodeLayout>();
    for (const n of this.diagram().nodes) {
      let l = this.layoutCache.get(n);
      if (!l) {
        l = layoutNode(n);
        this.layoutCache.set(n, l);
      }
      map.set(n.id, l);
    }
    return map;
  });

  readonly selectedNode = computed(() => {
    const s = this.selection();
    return s?.kind === 'node' ? (this.diagram().nodes.find((n) => n.id === s.id) ?? null) : null;
  });
  readonly selectedRelation = computed(() => {
    const s = this.selection();
    return s?.kind === 'relation' ? (this.diagram().relations.find((r) => r.id === s.id) ?? null) : null;
  });

  // ---------- history ----------
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private lastCoalesce: { key: string; at: number } | null = null;
  readonly historyVersion = signal(0);
  readonly canUndo = computed(() => (this.historyVersion(), this.undoStack.length > 0));
  readonly canRedo = computed(() => (this.historyVersion(), this.redoStack.length > 0));

  constructor() {
    this.load();
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return; // prerendering: nothing to persist
    let timer: ReturnType<typeof setTimeout> | undefined;
    effect(() => {
      const state: PersistedState = { diagrams: this._diagrams(), activeId: this._activeId() };
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch {
          /* storage full / unavailable */
        }
      }, 250);
    });
  }

  private load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as PersistedState;
        if (Array.isArray(s.diagrams) && s.diagrams.length) {
          this._diagrams.set(s.diagrams.map((d) => this.normalize(d)));
          this._activeId.set(s.diagrams.some((d) => d.id === s.activeId) ? s.activeId : s.diagrams[0].id);
          return;
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
    const sample = sampleDiagram();
    this._diagrams.set([sample]);
    this._activeId.set(sample.id);
  }

  private normalize(d: Partial<Diagram>): Diagram {
    const base = emptyDiagram(d.name ?? 'Untitled');
    return {
      ...base,
      ...d,
      id: d.id ?? base.id,
      nodes: (d.nodes ?? []).map((n) => ({
        ...n,
        attributes: n.attributes ?? [],
        methods: n.methods ?? [],
        values: n.values ?? [],
      })),
      relations: d.relations ?? [],
      viewport: d.viewport ?? base.viewport,
    } as Diagram;
  }

  // ---------- core mutation ----------

  /**
   * Apply a mutation to the active diagram.
   * @param record   push an undo checkpoint
   * @param coalesce key to merge rapid successive edits (e.g. typing) into one undo step
   */
  update(fn: (d: Diagram) => void, opts: { record?: boolean; coalesce?: string } = {}) {
    const record = opts.record ?? true;
    const current = this.diagram();
    if (record) {
      const now = Date.now();
      const merge =
        opts.coalesce && this.lastCoalesce?.key === opts.coalesce && now - this.lastCoalesce.at < 1500;
      if (!merge) this.checkpoint();
      this.lastCoalesce = opts.coalesce ? { key: opts.coalesce, at: now } : null;
    }
    const next: Diagram = {
      ...current,
      nodes: current.nodes.slice(),
      relations: current.relations.slice(),
      viewport: { ...current.viewport },
    };
    fn(next);
    next.updatedAt = Date.now();
    if (record) delete next.example; // a real edit makes the example the user's own design
    this._diagrams.update((all) => all.map((d) => (d.id === next.id ? next : d)));
  }

  /** Store the current diagram as an undo point (used before drags). */
  checkpoint() {
    this.undoStack.push(JSON.stringify(this.diagram()));
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
    this.historyVersion.update((v) => v + 1);
  }

  undo() {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(JSON.stringify(this.diagram()));
    this.replaceActive(JSON.parse(prev));
  }

  redo() {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(JSON.stringify(this.diagram()));
    this.replaceActive(JSON.parse(next));
  }

  private replaceActive(d: Diagram) {
    const keepViewport = this.diagram().viewport;
    d.viewport = keepViewport;
    d.updatedAt = Date.now(); // undo is a new change as far as sync is concerned
    delete d.example;
    this._diagrams.update((all) => all.map((x) => (x.id === d.id ? d : x)));
    this.lastCoalesce = null;
    const s = this.selection();
    if (s && !(s.kind === 'node' ? d.nodes : d.relations).some((x) => x.id === s.id)) this.selection.set(null);
    this.historyVersion.update((v) => v + 1);
  }

  private resetHistory() {
    this.undoStack = [];
    this.redoStack = [];
    this.lastCoalesce = null;
    this.historyVersion.update((v) => v + 1);
  }

  // ---------- diagrams (workspaces) ----------

  switchTo(id: string) {
    if (id === this._activeId()) return;
    this._activeId.set(id);
    this.selection.set(null);
    this.resetHistory();
  }

  createDiagram(name = 'Untitled Design') {
    const d = emptyDiagram(name);
    this._diagrams.update((all) => [...all, d]);
    this.switchTo(d.id);
  }

  addDiagram(d: Diagram) {
    const nd = this.normalize({ ...d, id: uid('d_') });
    this._diagrams.update((all) => [...all, nd]);
    this.switchTo(nd.id);
  }

  renameDiagram(name: string) {
    this.update(
      (d) => {
        d.name = name;
        delete d.example;
      },
      { record: false },
    );
  }

  /**
   * Apply changes that came from the server (cloud sync). Does not touch undo
   * history unless the open design itself was replaced.
   */
  applyRemote(upserts: Diagram[], removeIds: string[]) {
    if (!upserts.length && !removeIds.length) return;
    const remove = new Set(removeIds);
    const incoming = new Map(upserts.map((d) => [d.id, this.normalize(d)]));
    const activeChanged = incoming.has(this._activeId()) || remove.has(this._activeId());

    const next = this._diagrams()
      .filter((d) => !remove.has(d.id))
      .map((d) => {
        const r = incoming.get(d.id);
        if (r) incoming.delete(d.id);
        return r ?? d;
      });
    next.push(...incoming.values());
    if (!next.length) next.push(emptyDiagram('Untitled Design'));
    this._diagrams.set(next);

    if (!next.some((d) => d.id === this._activeId())) this._activeId.set(next[0].id);
    if (activeChanged) {
      this.selection.set(null);
      this.resetHistory();
    }
  }

  deleteDiagram(id: string) {
    const rest = this._diagrams().filter((d) => d.id !== id);
    if (!rest.length) rest.push(emptyDiagram('Untitled Design'));
    this._diagrams.set(rest);
    if (this._activeId() === id || !rest.some((d) => d.id === this._activeId())) {
      this._activeId.set(rest[0].id);
      this.selection.set(null);
      this.resetHistory();
    }
  }

  duplicateDiagram() {
    const copy = JSON.parse(JSON.stringify(this.diagram())) as Diagram;
    copy.name = copy.name + ' (copy)';
    delete copy.example;
    this.addDiagram(copy);
  }

  setViewport(v: Viewport) {
    this.update((d) => (d.viewport = v), { record: false });
  }

  setNotes(notes: string) {
    this.update((d) => (d.notes = notes), { coalesce: 'notes' });
  }

  clearDiagram() {
    this.update((d) => {
      d.nodes = [];
      d.relations = [];
    });
    this.selection.set(null);
  }

  // ---------- nodes ----------

  addNode(kind: ClassKind, x: number, y: number, name?: string): ClassNode {
    const base = { class: 'NewClass', abstract: 'AbstractClass', interface: 'NewInterface', enum: 'NewEnum' }[kind];
    const taken = new Set(this.diagram().nodes.map((n) => n.name));
    let finalName = name ?? base;
    for (let i = 2; taken.has(finalName); i++) finalName = `${name ?? base}${i}`;
    const n: ClassNode = {
      id: uid('n_'),
      name: finalName,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      attributes: [],
      methods: [],
      values: kind === 'enum' ? ['VALUE_A', 'VALUE_B'] : [],
    };
    this.update((d) => d.nodes.push(n));
    this.selection.set({ kind: 'node', id: n.id });
    return n;
  }

  /** Add a node in the middle of the visible canvas area. */
  addNodeAtCenter(kind: ClassKind): ClassNode {
    const { x, y, zoom } = this.diagram().viewport;
    const { w, h } = this.canvasSize();
    const off = (this.addCounter++ % 6) * 26;
    const n = this.addNode(kind, (w / 2 - x) / zoom - 85 + off, (h / 2 - y) / zoom - 50 + off);
    this.focusNameTick.update((v) => v + 1);
    return n;
  }

  /** Zoom / pan so that every node is visible. */
  fitView() {
    const d = this.diagram();
    const layouts = this.layouts();
    const { w, h } = this.canvasSize();
    if (!d.nodes.length) {
      this.setViewport({ x: 0, y: 0, zoom: 1 });
      return;
    }
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const n of d.nodes) {
      const l = layouts.get(n.id)!;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + l.w);
      maxY = Math.max(maxY, n.y + l.h);
    }
    const pad = 50;
    // Leave room for the floating toolbox on the left when the canvas is wide enough.
    const left = w > 600 ? 230 : 0;
    const availW = w - left;
    const fit = Math.min((availW - pad * 2) / (maxX - minX), (h - pad * 2) / (maxY - minY));
    // On phones, don't shrink below a readable size: show the top-left part instead.
    const minZoom = w < 600 ? 0.5 : 0.2;
    const zoom = Math.min(1.25, Math.max(minZoom, fit));
    if (fit < minZoom) {
      this.setViewport({ zoom, x: 16 - minX * zoom, y: 24 - minY * zoom });
      return;
    }
    this.setViewport({
      zoom,
      x: left + (availW - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: (h - (maxY - minY) * zoom) / 2 - minY * zoom,
    });
  }

  zoomBy(factor: number) {
    const v = this.diagram().viewport;
    const { w, h } = this.canvasSize();
    const zoom = Math.min(3, Math.max(0.2, v.zoom * factor));
    const cx = w / 2;
    const cy = h / 2;
    this.setViewport({ zoom, x: cx - (cx - v.x) * (zoom / v.zoom), y: cy - (cy - v.y) * (zoom / v.zoom) });
  }

  patchNode(id: string, patch: Partial<ClassNode>, opts: { record?: boolean; coalesce?: string } = {}) {
    this.update((d) => {
      d.nodes = d.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
    }, opts);
  }

  moveNodes(moves: { id: string; x: number; y: number }[]) {
    const byId = new Map(moves.map((m) => [m.id, m]));
    this.update(
      (d) => {
        d.nodes = d.nodes.map((n) => {
          const m = byId.get(n.id);
          return m ? { ...n, x: m.x, y: m.y } : n;
        });
      },
      { record: false },
    );
  }

  deleteNode(id: string) {
    this.update((d) => {
      d.nodes = d.nodes.filter((n) => n.id !== id);
      d.relations = d.relations.filter((r) => r.sourceId !== id && r.targetId !== id);
    });
    this.selection.set(null);
  }

  duplicateNode(id: string) {
    const src = this.diagram().nodes.find((n) => n.id === id);
    if (!src) return;
    const copy: ClassNode = JSON.parse(JSON.stringify(src));
    copy.id = uid('n_');
    copy.x += 30;
    copy.y += 30;
    copy.attributes.forEach((a) => (a.id = uid('m_')));
    copy.methods.forEach((m) => (m.id = uid('m_')));
    const taken = new Set(this.diagram().nodes.map((n) => n.name));
    let name = src.name + 'Copy';
    for (let i = 2; taken.has(name); i++) name = `${src.name}Copy${i}`;
    copy.name = name;
    this.update((d) => d.nodes.push(copy));
    this.selection.set({ kind: 'node', id: copy.id });
  }

  setMembers(id: string, section: 'attributes' | 'methods', list: Member[], coalesce?: string) {
    this.patchNode(id, { [section]: list }, { coalesce });
  }

  // ---------- relations ----------

  addRelation(sourceId: string, targetId: string, type: RelationType = this.connectorType()): Relation {
    const r: Relation = { id: uid('r_'), type, sourceId, targetId, sourceMult: '', targetMult: '', label: '' };
    this.update((d) => d.relations.push(r));
    this.selection.set({ kind: 'relation', id: r.id });
    return r;
  }

  patchRelation(id: string, patch: Partial<Relation>, opts: { record?: boolean; coalesce?: string } = {}) {
    this.update((d) => {
      d.relations = d.relations.map((r) => (r.id === id ? { ...r, ...patch } : r));
    }, opts);
  }

  reverseRelation(id: string) {
    const r = this.diagram().relations.find((x) => x.id === id);
    if (!r) return;
    this.patchRelation(id, {
      sourceId: r.targetId,
      targetId: r.sourceId,
      sourceMult: r.targetMult,
      targetMult: r.sourceMult,
    });
  }

  deleteRelation(id: string) {
    this.update((d) => (d.relations = d.relations.filter((r) => r.id !== id)));
    this.selection.set(null);
  }

  deleteSelection() {
    const s = this.selection();
    if (!s) return;
    if (s.kind === 'node') this.deleteNode(s.id);
    else this.deleteRelation(s.id);
  }

  nodeName(id: string): string {
    return this.diagram().nodes.find((n) => n.id === id)?.name ?? '?';
  }
}
