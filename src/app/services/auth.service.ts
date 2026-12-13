import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  picture: string;
}

/**
 * - loading: checking the session
 * - signed-out / signed-in: the API answered
 * - unavailable: offline, or the API isn't reachable (the app keeps working locally)
 */
export type AuthStatus = 'loading' | 'signed-out' | 'signed-in' | 'unavailable';

/** Minimal typing for the parts of Google Identity Services we use. */
interface GoogleId {
  initialize(opts: {
    client_id: string;
    callback: (r: { credential: string }) => void;
    auto_select?: boolean;
    use_fedcm_for_button?: boolean;
  }): void;
  renderButton(el: HTMLElement, opts: Record<string, unknown>): void;
  disableAutoSelect(): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

const GIS_SRC = 'https://accounts.google.com/gsi/client';

/**
 * Optional Google sign-in. The app is local-first: everything works signed out
 * and offline; signing in only adds an account (and, next, cloud sync).
 * The session lives in an httpOnly cookie set by the API on the same origin.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<AuthUser | null>(null);
  readonly status = signal<AuthStatus>('loading');
  readonly error = signal<string | null>(null);
  readonly busy = signal(false);

  private gis?: Promise<GoogleId>;
  private initializedFor?: string;

  constructor() {
    // Nothing to check while prerendering pages at build time.
    if (isPlatformBrowser(inject(PLATFORM_ID))) void this.refresh();
  }

  /** Ask the API who we are. */
  async refresh(): Promise<void> {
    try {
      const res = await fetch('/api/auth/me', { headers: { Accept: 'application/json' } });
      if (res.ok) {
        this.user.set((await res.json()).user);
        this.status.set('signed-in');
      } else if (res.status === 401) {
        this.user.set(null);
        this.status.set('signed-out');
      } else {
        this.status.set('unavailable');
      }
    } catch {
      this.status.set('unavailable');
    }
  }

  /** Render Google's "Sign in with Google" button into `el`. */
  async renderButton(el: HTMLElement, width: number): Promise<void> {
    this.error.set(null);
    try {
      const clientId = await this.clientId();
      const google = await this.loadGis();
      if (this.initializedFor !== clientId) {
        google.initialize({
          client_id: clientId,
          callback: (r) => void this.signInWithCredential(r.credential),
          use_fedcm_for_button: true,
        });
        this.initializedFor = clientId;
      }
      el.replaceChildren();
      google.renderButton(el, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        logo_alignment: 'left',
        width: Math.round(width),
      });
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Google sign-in could not load');
    }
  }

  async signOut(): Promise<void> {
    this.busy.set(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      /* offline: the cookie stays until next time, but we forget locally */
    }
    window.google?.accounts.id.disableAutoSelect();
    this.user.set(null);
    this.status.set('signed-out');
    this.busy.set(false);
  }

  /** Permanently delete the account and its cloud designs. Designs on this device stay. */
  async deleteAccount(): Promise<boolean> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const id = this.user()?.id;
      const res = await fetch('/api/auth/me', { method: 'DELETE' });
      if (!res.ok && res.status !== 401) throw new Error(`Could not delete account (${res.status})`);
      if (id) localStorage.removeItem(`lld-studio:sync:${id}`);
      window.google?.accounts.id.disableAutoSelect();
      this.user.set(null);
      this.status.set('signed-out');
      return true;
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not delete account');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  private async signInWithCredential(credential: string): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      const res = await fetch('/api/auth/google', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credential }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || `Sign-in failed (${res.status})`);
      this.user.set(body.user);
      this.status.set('signed-in');
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Sign-in failed');
    } finally {
      this.busy.set(false);
    }
  }

  private clientIdCache?: string;
  private async clientId(): Promise<string> {
    if (this.clientIdCache) return this.clientIdCache;
    const res = await fetch('/api/auth/config');
    if (!res.ok) throw new Error('Sign-in service is unavailable');
    const { googleClientId } = await res.json();
    if (!googleClientId) throw new Error('Google sign-in is not configured yet');
    return (this.clientIdCache = googleClientId);
  }

  private loadGis(): Promise<GoogleId> {
    if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
    this.gis ??= new Promise<GoogleId>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GIS_SRC;
      s.async = true;
      s.onload = () =>
        window.google?.accounts?.id
          ? resolve(window.google.accounts.id)
          : reject(new Error('Google sign-in could not load'));
      s.onerror = () => {
        this.gis = undefined; // allow retry
        reject(new Error('Google sign-in could not load (offline?)'));
      };
      document.head.appendChild(s);
    });
    return this.gis;
  }
}
