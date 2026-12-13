import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-site-footer',
  imports: [RouterLink],
  template: `
    <span>© {{ year }} LLD Studio · Made for people preparing for system design interviews.</span>
    <nav aria-label="Legal">
      <a routerLink="/privacy">Privacy</a>
      <a routerLink="/terms">Terms</a>
      <a routerLink="/app">Editor</a>
    </nav>
  `,
  styles: `
    :host {
      display: flex; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      padding: 22px 28px calc(22px + env(safe-area-inset-bottom));
      border-top: 1px solid #1e293b; color: #64748b; font-size: 13px;
    }
    nav { display: flex; gap: 16px; }
    a { color: #94a3b8; text-decoration: none; &:hover { color: #e2e8f0; } }
    @media (max-width: 640px) { :host { padding-left: 18px; padding-right: 18px; } }
  `,
})
export class SiteFooterComponent {
  protected readonly year = new Date().getFullYear();
}
