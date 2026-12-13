import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ActivatedRouteSnapshot, NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { SeoData } from '../app.routes';
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from '../site';

const OG_IMAGE = `${SITE_URL}/og-image.png`;

/**
 * Per-route <title>, description, canonical URL, robots, Open Graph and Twitter tags.
 * Runs during prerendering too, so the static HTML already carries the right tags.
 */
@Injectable({ providedIn: 'root' })
export class SeoService {
  private readonly title = inject(Title);
  private readonly meta = inject(Meta);
  private readonly doc = inject(DOCUMENT);

  init(router: Router) {
    router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      let snap: ActivatedRouteSnapshot | null = router.routerState.snapshot.root;
      let seo: SeoData | undefined;
      while (snap) {
        seo = (snap.data['seo'] as SeoData | undefined) ?? seo;
        snap = snap.firstChild;
      }
      const path = router.url.split(/[?#]/)[0];
      this.apply(seo ?? { title: SITE_NAME, description: SITE_DESCRIPTION }, path === '/' ? '/' : path);
    });
  }

  private apply(seo: SeoData, path: string) {
    const url = SITE_URL + path;
    this.title.setTitle(seo.title);
    this.tag('name', 'description', seo.description);
    this.tag('name', 'robots', seo.noindex ? 'noindex, nofollow' : 'index, follow');

    this.tag('property', 'og:type', 'website');
    this.tag('property', 'og:site_name', SITE_NAME);
    this.tag('property', 'og:title', seo.title);
    this.tag('property', 'og:description', seo.description);
    this.tag('property', 'og:url', url);
    this.tag('property', 'og:image', OG_IMAGE);
    this.tag('property', 'og:image:width', '1200');
    this.tag('property', 'og:image:height', '630');
    this.tag('property', 'og:image:alt', 'LLD Studio: a UML class diagram being designed');

    this.tag('name', 'twitter:card', 'summary_large_image');
    this.tag('name', 'twitter:title', seo.title);
    this.tag('name', 'twitter:description', seo.description);
    this.tag('name', 'twitter:image', OG_IMAGE);

    let link = this.doc.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.doc.createElement('link');
      link.rel = 'canonical';
      this.doc.head.appendChild(link);
    }
    link.href = url;
  }

  private tag(attr: 'name' | 'property', key: string, content: string) {
    this.meta.updateTag({ [attr]: key, content }, `${attr}="${key}"`);
  }
}
