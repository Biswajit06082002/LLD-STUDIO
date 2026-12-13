import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountComponent } from '../header/account.component';

/** Top bar of the public pages (home, privacy, terms). */
@Component({
  selector: 'app-site-nav',
  imports: [RouterLink, AccountComponent],
  template: `
    <a class="brand" routerLink="/" aria-label="LLD Studio home">
      <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true">
        <rect x="2" y="3" width="9" height="8" rx="2" fill="#818cf8" />
        <rect x="13" y="13" width="9" height="8" rx="2" fill="#34d399" />
        <path d="M6.5 11v5.5H13" fill="none" stroke="#cbd5e1" stroke-width="1.6" />
      </svg>
      <span>LLD <b>Studio</b></span>
    </a>
    <nav class="links" aria-label="Main">
      <a routerLink="/" fragment="features">Features</a>
      <a routerLink="/" fragment="problems">Practice problems</a>
    </nav>
    <div class="right">
      <app-account />
      <a class="open" routerLink="/app">Open editor</a>
    </div>
  `,
  styles: `
    :host {
      position: sticky; top: 0; z-index: 30; display: flex; align-items: center; gap: 24px;
      padding: calc(12px + env(safe-area-inset-top)) 28px 12px;
      background: rgba(11, 17, 32, 0.82); backdrop-filter: blur(10px);
      border-bottom: 1px solid rgba(148, 163, 184, 0.12); color: #e2e8f0;
    }
    a { color: inherit; text-decoration: none; }
    .brand { display: flex; align-items: center; gap: 9px; font-size: 17px; white-space: nowrap; b { color: #a5b4fc; } }
    .links { display: flex; gap: 20px; a { color: #94a3b8; font-size: 14px; &:hover { color: #e2e8f0; } } }
    .right { margin-left: auto; display: flex; align-items: center; gap: 10px; }
    .open {
      background: #4f46e5; color: #fff; font-weight: 600; font-size: 13.5px; padding: 8px 14px;
      border-radius: 8px; white-space: nowrap; &:hover { background: #4338ca; }
    }
    @media (max-width: 640px) {
      :host { padding-left: 16px; padding-right: 16px; gap: 12px; }
      .links { display: none; }
    }
    @media (max-width: 340px) { .brand span { display: none; } }
  `,
})
export class SiteNavComponent {}
