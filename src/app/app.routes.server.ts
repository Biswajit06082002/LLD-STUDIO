import { RenderMode, ServerRoute } from '@angular/ssr';

/**
 * Public pages are prerendered to static HTML at build time (fast, crawlable,
 * rich link previews). The editor is a pure client-side app.
 */
export const serverRoutes: ServerRoute[] = [
  { path: '', renderMode: RenderMode.Prerender },
  { path: 'privacy', renderMode: RenderMode.Prerender },
  { path: 'terms', renderMode: RenderMode.Prerender },
  { path: '**', renderMode: RenderMode.Client },
];
