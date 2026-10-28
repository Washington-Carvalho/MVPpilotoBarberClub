import { Component, signal } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, of, switchMap } from 'rxjs';
import { PortalService } from './services/portal.service';
import { ConfirmacaoService } from './services/confirmacao.service';
import { AuthService } from './services/auth.service';
import { DialogoAcessivelDirective } from './components/dialogo-acessivel.directive';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DialogoAcessivelDirective],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App {
  readonly menuAberto = signal(false);

  constructor(router: Router, readonly confirmacao: ConfirmacaoService, readonly auth: AuthService, readonly portal: PortalService) {
    router.events.pipe(filter((event) => event instanceof NavigationEnd)).subscribe(() => {
      this.menuAberto.set(false);
    });
    router.events.pipe(filter(event => event instanceof NavigationEnd), switchMap(() => auth.temPerfil('admin', 'barbeiro') ? portal.verificarVinculo() : of(null))).subscribe(v => portal.vinculoProfissional.set(v));
  }

  alternarMenu(): void {
    this.menuAberto.update((aberto) => !aberto);
  }
}
