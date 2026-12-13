import { Component, inject, signal } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { SeoService } from './services/seo.service';
import { SwUpdate } from '@angular/service-worker';
import { filter } from 'rxjs';
import { CloudSyncService } from './services/cloud-sync.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    @if (updateReady()) {
      <div class="update" role="status">
        <span>A new version of LLD Studio is ready.</span>
        <button (click)="reload()">Reload</button>
        <button class="later" (click)="updateReady.set(false)" aria-label="Later">✕</button>
      </div>
    }
  `,
  styles: `
    .update {
      position: fixed; left: 50%; transform: translateX(-50%);
      bottom: calc(18px + env(safe-area-inset-bottom)); z-index: 100;
      display: flex; align-items: center; gap: 10px; padding: 10px 12px 10px 16px;
      background: #0f172a; color: #e2e8f0; border: 1px solid #334155; border-radius: 12px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35); font-size: 13.5px; max-width: calc(100vw - 24px);
    }
    button { font: inherit; cursor: pointer; border: none; border-radius: 8px; padding: 6px 12px;
      background: #4f46e5; color: #fff; font-weight: 600; }
    .later { background: none; color: #94a3b8; padding: 6px; }
  `,
})
export class App {
  // Created once at startup so designs sync on every page while signed in.
  private readonly sync = inject(CloudSyncService);
  protected readonly updateReady = signal(false);

  constructor() {
    inject(SeoService).init(inject(Router));
    const sw = inject(SwUpdate);
    if (sw.isEnabled) {
      sw.versionUpdates
        .pipe(filter((e) => e.type === 'VERSION_READY'))
        .subscribe(() => this.updateReady.set(true));
      // Installed apps can stay open for days: check every 30 minutes too.
      setInterval(() => void sw.checkForUpdate().catch(() => undefined), 30 * 60 * 1000);
    }
  }

  protected reload() {
    // Designs are already in localStorage (and synced), so a reload loses nothing.
    document.location.reload();
  }
}
