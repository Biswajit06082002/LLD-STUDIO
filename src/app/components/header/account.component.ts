import { Component, ElementRef, effect, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { UiService } from '../../services/ui.service';
import { CloudSyncService } from '../../services/cloud-sync.service';

/** Header account button: "Sign in" when signed out, avatar + menu when signed in. */
@Component({
  selector: 'app-account',
  imports: [RouterLink],
  // Depends on sign-in state and screen size, which only the browser knows: render it client-side.
  host: { ngSkipHydration: 'true' },
  template: `
    @let u = auth.user();
    <button
      class="acct-btn"
      [class.signed-in]="!!u"
      (click)="open.set(!open())"
      [attr.aria-label]="u ? 'Account: ' + u.name : 'Sign in'"
      [attr.aria-expanded]="open()"
    >
      @if (u) {
        @if (u.picture && !imgFailed()) {
          <img [src]="u.picture" alt="" referrerpolicy="no-referrer" (error)="imgFailed.set(true)" />
        } @else {
          <span class="initial">{{ (u.name || u.email).charAt(0).toUpperCase() }}</span>
        }
      } @else {
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="5.5" r="2.8" fill="none" stroke="currentColor" stroke-width="1.4" />
          <path d="M2.5 14c.6-2.8 2.8-4.2 5.5-4.2s4.9 1.4 5.5 4.2" fill="none" stroke="currentColor" stroke-width="1.4" />
        </svg>
        @if (!ui.isMobile()) {
          <span>Sign in</span>
        }
      }
    </button>

    @if (open()) {
      <div class="backdrop" (click)="open.set(false)"></div>
      <div class="panel" role="dialog" aria-label="Account">
        @if (u) {
          <div class="who">
            <div class="name">{{ u.name || 'Signed in' }}</div>
            <div class="email">{{ u.email }}</div>
          </div>
          <p class="note">
            @switch (sync.state()) {
              @case ('synced') { ☁ Your designs are saved to your account and sync across your devices. }
              @case ('syncing') { ☁ Syncing your designs… }
              @case ('offline') { You're offline. Changes are saved on this device and will sync when you're back online. }
              @case ('error') { Couldn't reach the server. Changes are safe on this device; we'll retry. }
              @default { Your designs will sync to your account. }
            }
          </p>
          <button class="signout" [disabled]="auth.busy()" (click)="signOut()">Sign out</button>
          <button class="delete" [disabled]="auth.busy()" (click)="deleteAccount()">Delete account and cloud data</button>
          @if (auth.error(); as e) {
            <p class="warn">{{ e }}</p>
          }
        } @else {
          <div class="title">Sign in to LLD Studio</div>
          <p class="note">
            Optional. Everything works without an account; sign in to save your designs to your account
            and open them on any device.
          </p>
          @switch (auth.status()) {
            @case ('unavailable') {
              <p class="warn">You're offline or the server can't be reached. Your work is still saved on this device.</p>
              <button class="retry" (click)="auth.refresh()">Try again</button>
            }
            @default {
              <div class="gbtn" #gbtn></div>
              @if (auth.busy()) {
                <p class="note">Signing in…</p>
              }
            }
          }
          @if (auth.error(); as e) {
            <p class="warn">{{ e }}</p>
          }
          <a class="legal" routerLink="/privacy" (click)="open.set(false)">Privacy policy · Terms</a>
        }
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: flex; }
    button { font: inherit; cursor: pointer; }
    .acct-btn {
      display: flex; align-items: center; gap: 7px; height: 34px; padding: 0 12px;
      border: 1px solid #334155; background: none; color: #e2e8f0; border-radius: 8px;
      &:hover { border-color: #475569; background: #111827; }
      &.signed-in { padding: 0; width: 34px; justify-content: center; border-radius: 50%; overflow: hidden; }
      img { width: 100%; height: 100%; object-fit: cover; }
      .initial { font-weight: 700; color: #a5b4fc; }
    }
    .backdrop { position: fixed; inset: 0; z-index: 50; }
    .panel {
      position: absolute; top: calc(100% + 8px); right: 0; z-index: 60; width: 300px;
      background: #fff; color: #1e293b; border-radius: 12px; padding: 16px;
      box-shadow: 0 14px 40px rgba(0, 0, 0, 0.25);
    }
    .title, .name { font-weight: 700; font-size: 14px; }
    .email { color: #64748b; font-size: 12.5px; margin-top: 2px; word-break: break-all; }
    .note { color: #64748b; font-size: 12.5px; line-height: 1.45; margin: 10px 0 12px; }
    .warn { color: #b45309; background: #fffbeb; border-radius: 8px; padding: 8px 10px; font-size: 12.5px; margin: 8px 0; }
    .gbtn { min-height: 44px; display: flex; justify-content: center; }
    .delete {
      width: 100%; margin-top: 8px; padding: 6px; background: none; border: none; color: #b91c1c;
      font-size: 12.5px; &:hover { text-decoration: underline; }
    }
    .legal { display: block; margin-top: 10px; text-align: center; font-size: 12px; color: #64748b; }
    .signout, .retry {
      width: 100%; padding: 9px; border-radius: 8px; border: 1px solid #e2e8f0; background: #f8fafc; color: #0f172a;
      font-weight: 600;
      &:hover { background: #f1f5f9; }
    }
    @media (max-width: 768px) {
      .panel { position: fixed; top: calc(58px + env(safe-area-inset-top)); left: 8px; right: 8px; width: auto; }
      .acct-btn { padding: 0; width: 34px; justify-content: center; }
    }
  `,
})
export class AccountComponent {
  protected readonly auth = inject(AuthService);
  protected readonly ui = inject(UiService);
  protected readonly sync = inject(CloudSyncService);
  protected readonly open = signal(false);
  protected readonly imgFailed = signal(false);
  private readonly gbtn = viewChild<ElementRef<HTMLElement>>('gbtn');

  constructor() {
    // Render Google's button whenever its slot appears (panel opened while signed out).
    effect(() => {
      const el = this.gbtn()?.nativeElement;
      if (el) void this.auth.renderButton(el, Math.min(268, el.clientWidth || 268));
    });
    // New user signed in: retry their avatar image.
    effect(() => {
      if (this.auth.user()) this.imgFailed.set(false);
    });
  }

  protected async deleteAccount() {
    const ok = confirm(
      'Delete your LLD Studio account?\n\nThis permanently removes your account and every design saved to it in the cloud. ' +
        'Designs on this device are kept. This cannot be undone.',
    );
    if (ok && (await this.auth.deleteAccount())) this.open.set(false);
  }

  protected async signOut() {
    await this.auth.signOut();
    this.open.set(false);
  }
}
