import { HttpClient } from '@angular/common/http';
import { Injectable, computed, signal } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';
export type Perfil = 'admin' | 'recepcao' | 'barbeiro';
export interface Usuario {
  nome: string;
  email: string;
  perfil: Perfil;
}
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly chave = 'barberclub.session';
  readonly usuario = signal<Usuario | null>(this.ler()?.usuario ?? null);
  readonly autenticado = computed(() => !!this.usuario());
  constructor(
    private http: HttpClient,
    private router: Router,
  ) {}
  login(email: string, senha: string) {
    return this.http
      .post<{ token: string; usuario: Usuario }>('http://localhost:3000/api/auth/login', {
        email,
        senha,
      })
      .pipe(
        tap((sessao) => {
          sessionStorage.setItem(this.chave, JSON.stringify(sessao));
          this.usuario.set(sessao.usuario);
        }),
      );
  }
  token(): string {
    return this.ler()?.token ?? '';
  }
  sair(): void {
    sessionStorage.removeItem(this.chave);
    this.usuario.set(null);
    this.router.navigateByUrl('/login');
  }
  temPerfil(...perfis: Perfil[]): boolean {
    return !!this.usuario() && perfis.includes(this.usuario()!.perfil);
  }
  private ler(): { token: string; usuario: Usuario } | null {
    try {
      return JSON.parse(sessionStorage.getItem(this.chave) || 'null');
    } catch {
      return null;
    }
  }
}
