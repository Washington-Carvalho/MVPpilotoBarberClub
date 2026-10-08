import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom, isObservable, of } from 'rxjs';
import { AuthService } from './auth.service';
import { PortalService } from './portal.service';
import { profissionalGuard } from './auth.guard';

describe('Acesso pessoal do gestor-profissional', () => {
  const auth = { autenticado: vi.fn(), temPerfil: vi.fn(), rotaInicial: vi.fn() };
  const portal = { verificarVinculo: vi.fn() };
  beforeEach(() => {
    vi.resetAllMocks(); auth.autenticado.mockReturnValue(true); auth.temPerfil.mockImplementation((...perfis: string[]) => perfis.includes('admin')); auth.rotaInicial.mockReturnValue('/dashboard');
    portal.verificarVinculo.mockReturnValue(of({ profissional: { _id: 'p' } }));
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: AuthService, useValue: auth }, { provide: PortalService, useValue: portal }] });
  });
  async function avaliar() {
    const retorno = TestBed.runInInjectionContext(() => profissionalGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    return isObservable(retorno) ? firstValueFrom(retorno) : retorno;
  }
  it('gestor com vínculo explícito pode entrar em Minha Agenda', async () => { expect(await avaliar()).toBe(true); expect(portal.verificarVinculo).toHaveBeenCalledOnce(); });
  it('gestor sem vínculo continua no painel administrativo', async () => {
    portal.verificarVinculo.mockReturnValue(of(null)); const destino = await avaliar();
    expect(TestBed.inject(Router).serializeUrl(destino as UrlTree)).toBe('/dashboard');
  });
  it('cliente não consulta sequer o vínculo profissional', async () => {
    auth.temPerfil.mockReturnValue(false); auth.rotaInicial.mockReturnValue('/cliente'); const destino = await avaliar();
    expect(TestBed.inject(Router).serializeUrl(destino as UrlTree)).toBe('/cliente'); expect(portal.verificarVinculo).not.toHaveBeenCalled();
  });
  it('sessão ausente direciona para login', async () => {
    auth.autenticado.mockReturnValue(false); const destino = await avaliar();
    expect(TestBed.inject(Router).serializeUrl(destino as UrlTree)).toBe('/login'); expect(portal.verificarVinculo).not.toHaveBeenCalled();
  });
});
