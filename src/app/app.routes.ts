import { Routes } from '@angular/router';
import { HomeComponent } from './pages/home/home.component';

export const routes: Routes = [
  { path: '', component: HomeComponent, title: 'LLD Studio – Practice Low Level Design with UML class diagrams' },
  {
    path: 'app',
    loadComponent: () => import('./pages/editor/editor.component').then((m) => m.EditorComponent),
    title: 'Editor – LLD Studio',
  },
  { path: '**', redirectTo: '' },
];
