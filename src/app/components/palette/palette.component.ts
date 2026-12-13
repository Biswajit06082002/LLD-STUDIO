import { Component, inject, signal } from '@angular/core';
import { DiagramStore } from '../../services/diagram-store.service';
import { UiService } from '../../services/ui.service';
import { ClassKind, KIND_COLORS, KIND_LABELS, RELATION_TYPES, RelationType } from '../../models/diagram.model';

@Component({
  selector: 'app-palette',
  template: `
    <div class="add-row">
      <button class="add-btn" (click)="add('class')" title="Add class (N)">
        <span class="plus">+</span> Class
      </button>
      <button class="more-btn" [class.open]="moreOpen()" (click)="moreOpen.set(!moreOpen())" [title]="moreOpen() ? 'Collapse toolbox' : 'Expand toolbox'">{{ moreOpen() ? '▴' : '▾' }}</button>
    </div>

    @if (moreOpen()) {
    <div class="cards">
    <div class="card">
      <div class="card-title">Shapes <span>drag or click</span></div>
      @for (k of kinds; track k) {
        <button
          class="shape"
          draggable="true"
          (dragstart)="onDragStart($event, k)"
          (click)="add(k)"
          [title]="'Add ' + KIND_LABELS[k]"
        >
          <span class="shape-ico" [style.background]="KIND_COLORS[k]">{{ icons[k] }}</span>
          {{ KIND_LABELS[k] }}
        </button>
      }
    </div>

    <div class="card">
      <div class="card-title">Connector style</div>
      @for (t of RELATION_TYPES; track t.type; let i = $index) {
        <button
          class="conn"
          [class.active]="store.connectorType() === t.type"
          (click)="pickConnector(t.type)"
          [title]="t.hint + '  (key ' + (i + 1) + ')'"
        >
          <svg width="34" height="14" viewBox="0 0 34 14">
            <line x1="1" y1="7" [attr.x2]="lineEnd(t.type)" y2="7" stroke="currentColor" stroke-width="1.5"
              [attr.stroke-dasharray]="t.type === 'implementation' || t.type === 'dependency' ? '4 3' : null" />
            @switch (t.type) {
              @case ('association') { <path d="M25,2 L33,7 L25,12" fill="none" stroke="currentColor" stroke-width="1.5" /> }
              @case ('dependency') { <path d="M25,2 L33,7 L25,12" fill="none" stroke="currentColor" stroke-width="1.5" /> }
              @case ('inheritance') { <path d="M23,1.5 L33,7 L23,12.5 Z" fill="#fff" stroke="currentColor" stroke-width="1.5" /> }
              @case ('implementation') { <path d="M23,1.5 L33,7 L23,12.5 Z" fill="#fff" stroke="currentColor" stroke-width="1.5" /> }
              @case ('aggregation') { <path d="M1,7 L7,2.5 L13,7 L7,11.5 Z" fill="#fff" stroke="currentColor" stroke-width="1.5" /> }
              @case ('composition') { <path d="M1,7 L7,2.5 L13,7 L7,11.5 Z" fill="currentColor" stroke="currentColor" stroke-width="1.5" /> }
            }
          </svg>
          <span class="conn-label">{{ t.label }}</span>
          <kbd>{{ i + 1 }}</kbd>
        </button>
      }
      <div class="conn-hint">{{ currentHint() }}</div>
    </div>

    <label class="snap">
      <input type="checkbox" [checked]="store.snapToGrid()" (change)="store.snapToGrid.set(!store.snapToGrid())" />
      Snap to grid
    </label>
    </div>
    }
  `,
  styles: `
    :host {
      position: absolute;
      top: 14px;
      left: 14px;
      z-index: 5;
      width: 208px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      font-size: 12.5px;
      user-select: none;
    }
    .add-row { display: flex; gap: 4px; }
    .add-btn {
      flex: 1;
      display: flex; align-items: center; gap: 8px;
      background: #4f46e5; color: #fff; border: none;
      border-radius: 9px; padding: 9px 14px; font: inherit; font-weight: 600; font-size: 13.5px;
      cursor: pointer; box-shadow: 0 4px 12px rgba(79, 70, 229, .3);
      &:hover { background: #4338ca; }
      .plus { font-size: 17px; line-height: 1; }
    }
    .more-btn {
      width: 36px; border: none; border-radius: 9px; background: #4f46e5; color: #fff; cursor: pointer;
      box-shadow: 0 4px 12px rgba(79, 70, 229, .3);
      &:hover, &.open { background: #4338ca; }
    }
    .card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 11px; padding: 8px;
      box-shadow: 0 6px 18px rgba(15, 23, 42, .06);
    }
    .card-title {
      font-size: 10.5px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: #94a3b8;
      padding: 4px 8px 8px; border-bottom: 1px solid #f1f5f9; margin-bottom: 6px;
      display: flex; justify-content: space-between;
      span { text-transform: none; letter-spacing: 0; font-weight: 500; }
    }
    .shape, .conn {
      width: 100%; display: flex; align-items: center; gap: 10px;
      border: 1px solid transparent; background: none; border-radius: 7px; padding: 6px 8px;
      font: inherit; color: #475569; cursor: pointer; text-align: left;
      &:hover { background: #f8fafc; }
    }
    .shape { cursor: grab; }
    .shape-ico {
      width: 22px; height: 18px; border-radius: 4px; border: 1px solid rgba(0,0,0,.12);
      font-size: 10px; font-weight: 700; display: grid; place-items: center; color: #475569;
    }
    .conn {
      color: #64748b;
      svg { flex-shrink: 0; }
      .conn-label { flex: 1; }
      kbd {
        font-family: inherit; font-size: 10px; color: #94a3b8; border: 1px solid #e2e8f0;
        border-radius: 4px; padding: 0 4px;
      }
      &.active { background: #eef2ff; border-color: #c7d2fe; color: #4338ca; font-weight: 600; }
    }
    .conn-hint {
      margin: 6px 4px 2px; padding: 6px 8px; font-size: 11px; color: #64748b; background: #f8fafc; border-radius: 6px;
    }
    .cards { display: flex; flex-direction: column; gap: 10px; }
    @media (max-width: 768px) {
      :host { top: auto; bottom: 12px; left: 12px; width: 220px; flex-direction: column-reverse; }
      .add-btn { padding: 11px 16px; }
      .more-btn { width: 44px; }
      .cards { max-height: calc(100dvh - 200px); overflow-y: auto; flex-direction: column-reverse; }
      .shape, .conn { padding: 9px 8px; }
      .conn kbd { display: none; }
      .card-title span { display: none; }
    }
    .snap {
      display: flex; align-items: center; gap: 6px; color: #64748b; font-size: 11.5px; padding-left: 4px; cursor: pointer;
    }
  `,
})
export class PaletteComponent {
  protected readonly store = inject(DiagramStore);
  protected readonly KIND_LABELS = KIND_LABELS;
  protected readonly KIND_COLORS = KIND_COLORS;
  protected readonly RELATION_TYPES = RELATION_TYPES;
  protected readonly kinds: ClassKind[] = ['class', 'abstract', 'interface', 'enum'];
  protected readonly icons: Record<ClassKind, string> = { class: 'C', abstract: 'A', interface: 'I', enum: 'E' };
  protected readonly ui = inject(UiService);
  /** On phones the toolbox starts collapsed so the canvas is usable. */
  protected readonly moreOpen = signal(!(typeof window !== 'undefined' && window.innerWidth <= 768));

  protected add(kind: ClassKind) {
    this.store.addNodeAtCenter(kind);
    if (this.ui.isMobile()) this.moreOpen.set(false);
  }

  protected pickConnector(t: RelationType) {
    this.store.connectorType.set(t);
    const r = this.store.selectedRelation();
    if (r) this.store.patchRelation(r.id, { type: t });
    if (this.ui.isMobile()) this.moreOpen.set(false);
  }

  protected currentHint() {
    return RELATION_TYPES.find((t) => t.type === this.store.connectorType())?.hint ?? '';
  }

  protected lineEnd(t: RelationType) {
    return t === 'inheritance' || t === 'implementation' ? 23 : 32;
  }

  protected onDragStart(e: DragEvent, kind: ClassKind) {
    e.dataTransfer?.setData('application/x-lld-kind', kind);
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'copy';
  }
}
