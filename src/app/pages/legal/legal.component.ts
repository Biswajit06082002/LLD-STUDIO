import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SiteNavComponent } from '../../components/site/site-nav.component';
import { SiteFooterComponent } from '../../components/site/site-footer.component';
import { CONTACT_EMAIL, SITE_URL } from '../../site';

/** Privacy policy and terms of service (route data `page` picks which). */
@Component({
  selector: 'app-legal',
  imports: [RouterLink, SiteNavComponent, SiteFooterComponent],
  templateUrl: './legal.component.html',
  styleUrl: './legal.component.scss',
})
export class LegalComponent {
  readonly page = input<'privacy' | 'terms'>('privacy');
  protected readonly email = CONTACT_EMAIL;
  protected readonly site = SITE_URL;
  protected readonly updated = '13 December 2026';
}
