import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, Perfil } from './auth.service';
import { PortalService } from './portal.service';
import { map } from 'rxjs';
export const authGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService),
    router = inject(Router);
  if (!auth.autenticado()) return router.createUrlTree(['/login']);
  const perfis = route.data['perfis'] as Perfil[] | undefined;
  return !perfis || auth.temPerfil(...perfis)
    ? true
    : router.createUrlTree([auth.rotaInicial()]);
};
export const profissionalGuard: CanActivateFn = () => {
  const auth = inject(AuthService), router = inject(Router);
  if (!auth.autenticado()) return router.createUrlTree(['/login']);
  if (!auth.temPerfil('admin', 'barbeiro')) return router.createUrlTree([auth.rotaInicial()]);
  return inject(PortalService).verificarVinculo().pipe(map(v => v ? true : router.createUrlTree([auth.temPerfil('admin') ? '/dashboard' : '/login'])));
};
