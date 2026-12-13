import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { CloudSyncService } from './services/cloud-sync.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
})
export class App {
  // Created once at startup so designs sync on every page while signed in.
  private readonly sync = inject(CloudSyncService);
}
