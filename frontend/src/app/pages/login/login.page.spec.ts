import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Subject, throwError } from 'rxjs';
import { LoginPage } from './login.page';
import { AuthService } from '../../services/auth.service';

describe('Login seguro', () => {
  const login = vi.fn();
  beforeEach(() => {
    login.mockReset();
    TestBed.configureTestingModule({ imports: [LoginPage], providers: [
      { provide: AuthService, useValue: { login, rotaInicial: () => '/dashboard' } },
      { provide: Router, useValue: { navigateByUrl: vi.fn() } },
    ] });
  });
  it('começa vazio e não oferece credenciais demonstrativas', async () => {
    const f = TestBed.createComponent(LoginPage); await f.whenStable();
    expect(f.componentInstance.form.getRawValue()).toEqual({ email: '', senha: '' });
    expect(f.nativeElement.querySelector('.demo-accounts')).toBeNull();
  });
  it('anuncia validação e não envia formulário inválido', async () => {
    const f = TestBed.createComponent(LoginPage); f.componentInstance.entrar(); await f.whenStable();
    expect(login).not.toHaveBeenCalled(); expect(f.nativeElement.querySelector('[role="alert"]').textContent).toContain('Informe');
  });
  it('bloqueia envio repetido enquanto aguarda resposta', () => {
    login.mockReturnValue(new Subject());
    const page = TestBed.createComponent(LoginPage).componentInstance;
    page.form.setValue({ email: 'cliente@example.test', senha: 'senha-ficticia' }); page.entrar(); page.entrar();
    expect(login).toHaveBeenCalledTimes(1); expect(page.carregando()).toBe(true);
  });
  it('falha de rede libera tentativa e oferece mensagem', () => {
    login.mockReturnValue(throwError(() => ({ status: 0 })));
    const page = TestBed.createComponent(LoginPage).componentInstance;
    page.form.setValue({ email: 'cliente@example.test', senha: 'senha-ficticia' }); page.entrar();
    expect(page.carregando()).toBe(false); expect(page.erro()).toBe('Não foi possível entrar.');
  });
});
