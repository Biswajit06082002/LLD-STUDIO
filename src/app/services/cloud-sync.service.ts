import { Injectable, PLATFORM_ID, effect, inject, signal, untracked } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Diagram } from '../models/diagram.model';
import { AuthService } from './auth.service';
import { DiagramStore } from './diagram-store.service';

export type SyncState = 'off' | 'syncing' | 'synced' | 'offline' | 'error';

interface RemoteDesign {
  id: string;
  updatedAt: number;
  deleted: boolean;
  diagram: Diagram | null;
}

/** id -> updatedAt of the version both this device and the server have. */
type Known = Record<string, number>;

const PUSH_DELAY_MS = 1200;
const knownKey = (userId: string) => `lld-studio:sync:${userId}`;

/**
 * Keeps the signed-in user's designs in MongoDB.
 *
 * Local-first: the store (localStorage) stays the source of truth for the UI and
 * works offline. When signed in this service
 *  - pulls the account's designs and merges them (newest `updatedAt` wins),
 *  - uploads local designs the account doesn't have yet (first sign-in included),
 *  - pushes edits shortly after they happen, and deletes as tombstones,
 *  - re-syncs when the device comes back online or the tab becomes visible.
 * Untouched copies of the built-in example are never uploaded.
 */
@Injectable({ providedIn: 'root' })
export class CloudSyncService {
  private readonly store = inject(DiagramStore);
  private readonly auth = inject(AuthService);

  readonly state = signal<SyncState>('off');
  readonly lastSyncedAt = signal<number | null>(null);

  private userId: string | null = null;
  private known: Known = {};
  private timer?: ReturnType<typeof setTimeout>;
  private running = false;
  private again = false;

  constructor() {
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return; // prerendering: no sync

    effect(() => {
      const user = this.auth.user();
      untracked(() => (user ? this.start(user.id) : this.stop()));
    });

    // Any local change: push soon.
    effect(() => {
      this.store.diagrams();
      untracked(() => this.schedule());
    });

    window.addEventListener('online', () => this.userId && void this.syncNow());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && this.userId) void this.syncNow();
    });
  }

  private start(userId: string) {
    if (this.userId === userId) return;
    this.userId = userId;
    try {
      this.known = JSON.parse(localStorage.getItem(knownKey(userId)) ?? '{}') as Known;
    } catch {
      this.known = {};
    }
    void this.syncNow();
  }

  private stop() {
    this.userId = null;
    this.known = {};
    clearTimeout(this.timer);
    this.state.set('off');
  }

  private schedule() {
    if (!this.userId) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.run(false), PUSH_DELAY_MS);
  }

  /** Pull + merge + push. */
  syncNow(): Promise<void> {
    return this.run(true);
  }

  private async run(pull: boolean): Promise<void> {
    if (!this.userId) return;
    if (this.running) {
      this.again = true;
      return;
    }
    this.running = true;
    this.state.set('syncing');
    const userId = this.userId;
    try {
      if (pull) await this.pull();
      await this.push();
      if (this.userId !== userId) return; // signed out meanwhile
      this.state.set('synced');
      this.lastSyncedAt.set(Date.now());
    } catch (e) {
      if (this.userId !== userId) return;
      if (e instanceof AuthLost) {
        void this.auth.refresh();
        this.state.set('off');
      } else {
        this.state.set(navigator.onLine === false || e instanceof TypeError ? 'offline' : 'error');
      }
    } finally {
      this.saveKnown();
      this.running = false;
      if (this.again) {
        this.again = false;
        this.schedule();
      }
    }
  }

  private async pull() {
    const res = await this.call('/api/designs');
    const { designs } = (await res.json()) as { designs: RemoteDesign[] };
    const local = new Map(this.store.diagrams().map((d) => [d.id, d]));
    const upserts: Diagram[] = [];
    const removes: string[] = [];

    for (const s of designs) {
      const l = local.get(s.id);
      if (s.deleted || !s.diagram) {
        // Deleted elsewhere: drop ours unless we edited it after that delete.
        if (l && l.updatedAt <= s.updatedAt) removes.push(s.id);
        if (!l || l.updatedAt <= s.updatedAt) delete this.known[s.id];
        continue;
      }
      if (!l) {
        const deletedHere = this.known[s.id] !== undefined && this.known[s.id] >= s.updatedAt;
        if (!deletedHere) {
          upserts.push(s.diagram);
          this.known[s.id] = s.updatedAt;
        }
        continue;
      }
      if (s.updatedAt > l.updatedAt) {
        upserts.push(s.diagram);
        this.known[s.id] = s.updatedAt;
      } else if (s.updatedAt === l.updatedAt) {
        this.known[s.id] = s.updatedAt;
      }
      // else: ours is newer, push() uploads it.
    }
    this.store.applyRemote(upserts, removes);
  }

  private async push() {
    const diagrams = this.store.diagrams();
    const present = new Set(diagrams.map((d) => d.id));

    for (const d of diagrams) {
      if (d.example) continue;
      if (this.known[d.id] === d.updatedAt) continue;
      const res = await this.call(`/api/designs/${encodeURIComponent(d.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ diagram: d }),
        okStatuses: [409],
      });
      const body = await res.json();
      if (res.status === 409 && body.design?.diagram) {
        // Someone (another device) saved a newer version: take it.
        this.store.applyRemote([body.design.diagram], []);
        this.known[d.id] = body.design.updatedAt;
      } else {
        this.known[d.id] = body.design.updatedAt;
      }
    }

    for (const id of Object.keys(this.known)) {
      if (present.has(id)) continue;
      await this.call(`/api/designs/${encodeURIComponent(id)}?at=${Date.now()}`, { method: 'DELETE' });
      delete this.known[id];
    }
  }

  private async call(url: string, opts: RequestInit & { okStatuses?: number[] } = {}): Promise<Response> {
    const { okStatuses = [], ...init } = opts;
    const res = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    });
    if (res.status === 401) throw new AuthLost();
    if (!res.ok && !okStatuses.includes(res.status)) throw new Error(`Sync failed (${res.status})`);
    return res;
  }

  private saveKnown() {
    if (!this.userId) return;
    try {
      localStorage.setItem(knownKey(this.userId), JSON.stringify(this.known));
    } catch {
      /* storage full */
    }
  }
}

class AuthLost extends Error {}
