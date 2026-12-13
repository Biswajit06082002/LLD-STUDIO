import { Component, inject, input, effect, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { HeaderComponent, AppTab } from '../../components/header/header.component';
import { CanvasComponent } from '../../components/canvas/canvas.component';
import { PaletteComponent } from '../../components/palette/palette.component';
import { InspectorComponent } from '../../components/inspector/inspector.component';
import { CodeViewComponent } from '../../components/code-view/code-view.component';
import { DiagramStore } from '../../services/diagram-store.service';
import { ClassKind, RELATION_TYPES } from '../../models/diagram.model';
import { sampleDiagram } from '../../services/sample';

const EXAMPLE_NAME = 'Parking Lot (example)';

@Component({
  selector: 'app-editor',
  imports: [HeaderComponent, CanvasComponent, PaletteComponent, InspectorComponent, CodeViewComponent],
  template: `
    <app-header [(tab)]="tab" />
    <main>
      <!-- canvas stays mounted so view state and export keep working while on the Code tab -->
      <div class="workspace" [hidden]="tab() !== 'diagram'">
        <div class="stage">
          <app-palette />
          <app-canvas />
        </div>
        <app-inspector />
      </div>
      @if (tab() === 'code') {
        <app-code-view />
      }
    </main>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100vh; height: 100dvh; overflow: hidden; }
    main { flex: 1; display: flex; min-height: 0; }
    .workspace { flex: 1; display: flex; min-width: 0; }
    .workspace[hidden] { display: none; }
    .stage { position: relative; flex: 1; display: flex; min-width: 0; }
  `,
  host: {
    '(document:keydown)': 'onKey($event)',
  },
})
export class EditorComponent {
  private readonly store = inject(DiagramStore);
  private readonly router = inject(Router);
  protected readonly tab = signal<AppTab>('diagram');

  /**
   * `/app?d=<designId>` opens that design, `/app?new=<name>` starts a fresh one
   * (`new=1` for "Untitled Design"), `/app?example=1` opens the Parking Lot example.
   */
  readonly d = input<string>();
  readonly new = input<string>();
  readonly example = input<string>();

  constructor() {
    effect(() => {
      const id = this.d();
      const fresh = this.new();
      const example = this.example();
      untracked(() => {
        if (fresh) {
          this.store.createDiagram(fresh === '1' ? 'Untitled Design' : fresh.slice(0, 80));
        } else if (example) {
          const ex = this.store.diagrams().find((x) => x.name === EXAMPLE_NAME);
          if (ex) this.store.switchTo(ex.id);
          else this.store.addDiagram(sampleDiagram());
        } else if (id && this.store.diagrams().some((x) => x.id === id)) {
          this.store.switchTo(id);
        }
        // Drop the query so a reload doesn't create yet another design.
        if (fresh || id || example) void this.router.navigate([], { queryParams: {}, replaceUrl: true });
      });
    });
  }

  protected onKey(e: KeyboardEvent) {
    const target = e.target as HTMLElement;
    const typing =
      target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();

    if (mod && key === 'z' && !typing) {
      e.preventDefault();
      e.shiftKey ? this.store.redo() : this.store.undo();
      return;
    }
    if (mod && key === 'y' && !typing) {
      e.preventDefault();
      this.store.redo();
      return;
    }
    if (typing || this.tab() !== 'diagram') {
      if (e.key === 'Escape') target.blur();
      return;
    }
    if (mod && key === 'd') {
      e.preventDefault();
      const s = this.store.selection();
      if (s?.kind === 'node') this.store.duplicateNode(s.id);
      return;
    }
    if (mod) return;

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.store.deleteSelection();
    } else if (e.key === 'Escape') {
      this.store.selection.set(null);
    } else if (key === 'f') {
      this.store.fitView();
    } else if (key === 'enter') {
      if (this.store.selection()?.kind === 'node') this.store.focusNameTick.update((v) => v + 1);
    } else if ('niae'.includes(key) && key.length === 1) {
      const kind: ClassKind = ({ n: 'class', i: 'interface', a: 'abstract', e: 'enum' } as const)[
        key as 'n' | 'i' | 'a' | 'e'
      ];
      this.store.addNodeAtCenter(kind);
      e.preventDefault();
    } else if (/^[1-6]$/.test(e.key)) {
      const t = RELATION_TYPES[Number(e.key) - 1].type;
      this.store.connectorType.set(t);
      const r = this.store.selectedRelation();
      if (r) this.store.patchRelation(r.id, { type: t });
    } else if (e.key.startsWith('Arrow')) {
      const n = this.store.selectedNode();
      if (!n) return;
      e.preventDefault();
      const step = e.shiftKey ? 50 : 10;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
      this.store.patchNode(n.id, { x: n.x + dx, y: n.y + dy }, { coalesce: 'nudge' + n.id });
    }
  }
}
