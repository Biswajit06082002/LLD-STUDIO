import { Component, DestroyRef, computed, inject, signal } from '@angular/core';

@Component({
  selector: 'app-timer',
  template: `
    <div class="timer" [class.running]="running()" [class.over]="over()" [class.warn]="warn()">
      <button class="main" (click)="toggle()" [title]="running() ? 'Pause' : 'Start'">
        <span class="ico">{{ running() ? '❚❚' : '▶' }}</span>
        <span class="time">{{ display() }}</span>
      </button>
      <button class="drop" (click)="menu.set(!menu())" title="Timer options">▾</button>
      @if (menu()) {
        <div class="menu" (click)="menu.set(false)">
          <div class="menu-title">Mode</div>
          <button (click)="setMode(0)" [class.active]="limit() === 0">Stopwatch</button>
          @for (m of presets; track m) {
            <button (click)="setMode(m)" [class.active]="limit() === m * 60">{{ m }} min countdown</button>
          }
          <hr />
          <button (click)="reset()">Reset</button>
        </div>
        <div class="backdrop" (click)="menu.set(false)"></div>
      }
    </div>
  `,
  styles: `
    :host { position: relative; }
    .timer { display: flex; border: 1px solid #334155; border-radius: 8px; overflow: visible; position: relative; }
    button { background: none; border: none; color: #cbd5e1; cursor: pointer; font: inherit; }
    .main { display: flex; align-items: center; gap: 8px; padding: 5px 10px; font-family: 'JetBrains Mono', Consolas, monospace; font-size: 13px; }
    .ico { font-size: 9px; width: 10px; }
    .drop { border-left: 1px solid #334155; padding: 0 7px; font-size: 10px; }
    .main:hover, .drop:hover { background: #1e293b; }
    .running .main { color: #a5b4fc; }
    .warn .main { color: #fbbf24; }
    .over .main { color: #f87171; animation: blink 1s steps(2) infinite; }
    @keyframes blink { 50% { opacity: .45; } }
    .menu {
      position: absolute; top: calc(100% + 6px); right: 0; z-index: 51; background: #fff; border-radius: 9px;
      box-shadow: 0 10px 30px rgba(0,0,0,.2); padding: 6px; min-width: 170px; color: #1e293b;
      button { display: block; width: 100%; text-align: left; color: #334155; padding: 7px 10px; border-radius: 6px; font-size: 12.5px;
        &:hover { background: #f1f5f9; } &.active { color: #4f46e5; font-weight: 600; } }
      hr { border: none; border-top: 1px solid #f1f5f9; margin: 4px 0; }
    }
    .menu-title { font-size: 10.5px; text-transform: uppercase; letter-spacing: .06em; color: #94a3b8; padding: 4px 10px; font-weight: 700; }
    .backdrop { position: fixed; inset: 0; z-index: 50; }
    @media (max-width: 768px) {
      .main { padding: 5px 7px; gap: 5px; font-size: 12px; min-height: 34px; }
      .drop { padding: 0 6px; }
      .menu { position: fixed; top: 58px; right: 8px; left: auto; }
      .menu button { padding: 11px 12px; font-size: 14px; }
    }
  `,
})
export class TimerComponent {
  protected readonly presets = [15, 30, 45, 60];
  protected readonly menu = signal(false);
  protected readonly elapsed = signal(0); // ms
  protected readonly running = signal(false);
  /** Countdown limit in seconds, 0 = stopwatch. */
  protected readonly limit = signal(0);
  private startedAt = 0;
  private base = 0;
  private handle: ReturnType<typeof setInterval> | undefined;

  protected readonly over = computed(() => this.limit() > 0 && this.elapsed() >= this.limit() * 1000);
  protected readonly warn = computed(
    () => this.limit() > 0 && !this.over() && this.limit() * 1000 - this.elapsed() < 5 * 60 * 1000,
  );
  protected readonly display = computed(() => {
    let ms = this.limit() ? this.limit() * 1000 - this.elapsed() : this.elapsed();
    const neg = ms < 0;
    ms = Math.abs(ms);
    const s = Math.floor(ms / 1000);
    const h = Math.floor(s / 3600);
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${neg ? '-' : ''}${h ? h + ':' : ''}${mm}:${ss}`;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => clearInterval(this.handle));
  }

  protected toggle() {
    if (this.running()) {
      this.base = this.elapsed();
      clearInterval(this.handle);
      this.running.set(false);
    } else {
      this.startedAt = Date.now();
      this.running.set(true);
      this.handle = setInterval(() => this.elapsed.set(this.base + Date.now() - this.startedAt), 250);
    }
  }

  protected setMode(minutes: number) {
    this.limit.set(minutes * 60);
    this.reset();
  }

  protected reset() {
    clearInterval(this.handle);
    this.running.set(false);
    this.base = 0;
    this.elapsed.set(0);
  }
}
