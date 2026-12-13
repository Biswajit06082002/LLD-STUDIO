import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DiagramStore } from '../../services/diagram-store.service';
import { AuthService } from '../../services/auth.service';
import { CloudSyncService } from '../../services/cloud-sync.service';
import { AccountComponent } from '../../components/header/account.component';

interface Feature {
  icon: string;
  title: string;
  text: string;
}

@Component({
  selector: 'app-home',
  imports: [RouterLink, AccountComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  private readonly store = inject(DiagramStore);
  protected readonly auth = inject(AuthService);
  protected readonly sync = inject(CloudSyncService);
  protected readonly year = new Date().getFullYear();

  /** The visitor's designs on this device (and, when signed in, synced ones), newest first. */
  protected readonly designs = computed(() =>
    [...this.store.diagrams()].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 8),
  );

  protected readonly features: Feature[] = [
    {
      icon: '▦',
      title: 'Real UML class diagrams',
      text: 'Classes, abstract classes, interfaces and enums with typed fields and methods, plus all six relationships: association, inheritance, implementation, dependency, aggregation and composition.',
    },
    {
      icon: '‹›',
      title: 'Code from your diagram',
      text: 'See your design as Java, Python or TypeScript skeletons as you draw, so you can check that the classes really fit together.',
    },
    {
      icon: '◷',
      title: 'Interview timer',
      text: 'Practise against the clock with a 30, 45 or 60 minute timer, like a real LLD interview round.',
    },
    {
      icon: '◧',
      title: 'Works on your phone',
      text: 'Pinch to zoom, tap to connect, edit in a bottom sheet. Install it like an app and keep practising offline on the train.',
    },
    {
      icon: '☁',
      title: 'Saved to your account',
      text: 'Sign in with Google and your designs are stored in the cloud, so they follow you from laptop to phone.',
    },
    {
      icon: '⇩',
      title: 'Export and share',
      text: 'Download a crisp PNG or SVG for your notes, or save a JSON file you can import again later.',
    },
  ];

  protected readonly problems = [
    'Parking Lot',
    'Elevator System',
    'Library Management',
    'Home Automation',
    'Splitwise',
    'Snake and Ladder',
    'Chess',
    'Vending Machine',
    'Hotel Booking',
    'Movie Ticket Booking',
    'Rate Limiter',
    'Logger Framework',
  ];

  protected ago(ts: number): string {
    const s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    const d = Math.floor(s / 86400);
    return d === 1 ? 'yesterday' : d + ' days ago';
  }
}
