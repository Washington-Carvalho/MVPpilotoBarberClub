import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService, Perfil } from './auth.service';
export const authGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService),
    router = inject(Router);
  if (!auth.autenticado()) return router.createUrlTree(['/login']);
  const perfis = route.data['perfis'] as Perfil[] | undefined;
  return !perfis || auth.temPerfil(...perfis)
    ? true
    : router.createUrlTree([auth.rotaInicial()]);
};
