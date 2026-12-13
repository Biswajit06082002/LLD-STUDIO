import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home/home.component';
import { SITE_DESCRIPTION } from './site';

/** `data.seo` drives the <title>, description, canonical and social tags (see SeoService). */
export interface SeoData {
  title: string;
  description: string;
  noindex?: boolean;
}

export const routes: Routes = [
  {
    path: '',
    component: HomeComponent,
    data: {
      seo: {
        title: 'LLD Studio – Practice Low Level Design with UML class diagrams',
        description: SITE_DESCRIPTION,
      } satisfies SeoData,
    },
  },
  {
    path: 'app',
    loadComponent: () => import('./pages/editor/editor.component').then((m) => m.EditorComponent),
    data: {
      seo: {
        title: 'UML Class Diagram Editor – LLD Studio',
        description:
          'Draw UML class diagrams in your browser: classes, interfaces, enums and all six relationships, with Java, Python and TypeScript code generation.',
      } satisfies SeoData,
    },
  },
  {
    path: 'privacy',
    loadComponent: () => import('./pages/legal/legal.component').then((m) => m.LegalComponent),
    data: {
      page: 'privacy',
      seo: {
        title: 'Privacy policy – LLD Studio',
        description: 'What data LLD Studio stores, why, and how to delete it.',
      } satisfies SeoData,
    },
  },
  {
    path: 'terms',
    loadComponent: () => import('./pages/legal/legal.component').then((m) => m.LegalComponent),
    data: {
      page: 'terms',
      seo: {
        title: 'Terms of service – LLD Studio',
        description: 'The terms for using LLD Studio.',
      } satisfies SeoData,
    },
  },
  { path: '**', redirectTo: '' },
];
