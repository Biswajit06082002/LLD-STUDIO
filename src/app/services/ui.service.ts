import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { DiagramStore } from './diagram-store.service';

export type SheetState = 'closed' | 'peek' | 'full';

/** UI-only state: responsive breakpoints, mobile bottom sheet, tap-to-connect mode. */
@Injectable({ providedIn: 'root' })
export class UiService {
  private readonly store = inject(DiagramStore);

  readonly isMobile = signal(false);
  /** Touch-first device (finger instead of mouse). */
  readonly isTouch = signal(false);

  /** Mobile bottom sheet that hosts the inspector. */
  readonly sheet = signal<SheetState>('closed');

  /** When set, the next tap on a class creates a relation from this class. */
  readonly connectFrom = signal<string | null>(null);

  constructor() {
    if (typeof window !== 'undefined' && window.matchMedia) {
      const mq = window.matchMedia('(max-width: 768px)');
      const coarse = window.matchMedia('(pointer: coarse)');
      this.isMobile.set(mq.matches);
      this.isTouch.set(coarse.matches);
      mq.addEventListener('change', (e) => this.isMobile.set(e.matches));
      coarse.addEventListener('change', (e) => this.isTouch.set(e.matches));
    }

    // Close the sheet when the selection disappears (deleted, undone, tapped empty canvas),
    // unless it is showing the design notes.
    let prevSel = this.store.selection();
    effect(() => {
      const sel = this.store.selection();
      if (prevSel && !sel && this.sheet() !== 'closed') this.sheet.set('closed');
      prevSel = sel;
    });

    // Entering a name (new class / rename) on mobile needs the full sheet.
    effect(() => {
      if (this.store.focusNameTick() && untracked(this.isMobile)) this.sheet.set('full');
    });
  }

  openSheet(state: SheetState = 'peek') {
    this.sheet.set(state);
  }

  closeSheet() {
    this.sheet.set('closed');
  }

  toggleSheetSize() {
    this.sheet.update((s) => (s === 'full' ? 'peek' : 'full'));
  }

  startConnect(nodeId: string) {
    this.connectFrom.set(nodeId);
    if (this.isMobile()) this.closeSheet();
  }

  cancelConnect() {
    this.connectFrom.set(null);
  }
}
