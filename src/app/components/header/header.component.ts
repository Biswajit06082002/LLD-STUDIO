import { Component, inject, model, signal } from '@angular/core';
import { DiagramStore } from '../../services/diagram-store.service';
import { ExportService } from '../../services/export.service';
import { UiService } from '../../services/ui.service';
import { TimerComponent } from './timer.component';
import { AccountComponent } from './account.component';
import { RouterLink } from '@angular/router';

export type AppTab = 'diagram' | 'code';

@Component({
  selector: 'app-header',
  imports: [TimerComponent, AccountComponent, RouterLink],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
})
export class HeaderComponent {
  protected readonly store = inject(DiagramStore);
  protected readonly exporter = inject(ExportService);
  protected readonly ui = inject(UiService);
  readonly tab = model<AppTab>('diagram');

  protected readonly menu = signal<'designs' | 'export' | null>(null);
  protected readonly toast = signal<string | null>(null);

  protected toggleMenu(m: 'designs' | 'export') {
    this.menu.set(this.menu() === m ? null : m);
  }

  protected newDesign() {
    const name = prompt('Name of the new design (e.g. "Home Automation")', 'Untitled Design');
    if (name === null) return;
    this.store.createDiagram(name.trim() || 'Untitled Design');
    this.menu.set(null);
    this.tab.set('diagram');
  }

  /** Mobile: show the design panel (name, notes) in the bottom sheet. */
  protected openNotes() {
    this.menu.set(null);
    this.tab.set('diagram');
    this.store.selection.set(null);
    this.ui.openSheet('full');
  }

  protected open(id: string) {
    this.store.switchTo(id);
    this.menu.set(null);
  }

  protected rename() {
    const name = prompt('Rename design', this.store.diagram().name);
    if (name?.trim()) this.store.renameDiagram(name.trim());
  }

  protected remove(id: string, ev: Event) {
    ev.stopPropagation();
    const d = this.store.diagrams().find((x) => x.id === id);
    if (d && confirm(`Delete "${d.name}"? This cannot be undone.`)) this.store.deleteDiagram(id);
  }

  protected clear() {
    if (confirm('Remove all classes and relationships from this design?')) this.store.clearDiagram();
    this.menu.set(null);
  }

  protected async onImport(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    this.menu.set(null);
    if (!file) return;
    const err = await this.exporter.importJson(file);
    this.flash(err ?? `Imported "${file.name}"`);
  }

  protected async run(kind: 'png' | 'svg' | 'json', msg: string) {
    this.menu.set(null);
    if (!this.store.diagram().nodes.length && kind !== 'json') {
      this.flash('Nothing to export yet');
      return;
    }
    if (kind === 'png') await this.exporter.exportPng();
    else if (kind === 'svg') await this.exporter.exportSvg();
    else this.exporter.exportJson();
    this.flash(msg);
  }

  private flash(msg: string) {
    this.toast.set(msg);
    setTimeout(() => this.toast.set(null), 2200);
  }

  protected ago(ts: number): string {
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }
}
