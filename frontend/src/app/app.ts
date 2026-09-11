import { Component, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ConfirmacaoService } from './services/confirmacao.service';
import { AuthService } from './services/auth.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  readonly menuAberto = signal(false);

  constructor(router: Router, readonly confirmacao: ConfirmacaoService, readonly auth: AuthService) {
    router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
      this.menuAberto.set(false);
    });
  }

  alternarMenu(): void {
    this.menuAberto.update((aberto) => !aberto);
  }
}
