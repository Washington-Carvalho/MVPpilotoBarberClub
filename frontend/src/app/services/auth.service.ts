import { HttpClient } from '@angular/common/http';
import { Injectable, computed, signal } from '@angular/core';
import { Router } from '@angular/router';
import { tap } from 'rxjs';

// Tipos de perfis suportados pelo sistema
export type Perfil = 'admin' | 'recepcao' | 'barbeiro' | 'cliente';

// Interface que define a estrutura dos dados do usuário logado
export interface Usuario {
  nome: string;
  email: string;
  perfil: Perfil;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Chave usada para armazenar o token e os dados do usuário no sessionStorage do navegador
  private readonly chave = 'barberclub.session';

  // Signal reativo que guarda o estado atual do usuário (inicia lendo o sessionStorage, se houver)
  readonly usuario = signal<Usuario | null>(this.ler()?.usuario ?? null);

  // Signal computado que retorna true se existir um usuário logado, ou false caso contrário
  readonly autenticado = computed(() => !!this.usuario());

  constructor(
    private http: HttpClient,
    private router: Router,
  ) { }

  // Envia e-mail e senha para a API de login e salva a sessão retornada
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

  // [NOVO] Envia os dados de cadastro de um novo cliente para o backend (POST /api/auth/registrar)
  registrar(dados: { nome: string; email: string; telefone: string; senha: string }) {
    return this.http
      .post<{ token?: string; usuario?: Usuario; pendente?: boolean; mensagem?: string }>('http://localhost:3000/api/auth/registrar', dados)
      .pipe(
        // O operador 'tap' intercepta a resposta de sucesso sem alterá-la
        tap((sessao) => {
          if (!sessao.token || !sessao.usuario) return;
          // Grava o token e os dados do cliente recém-criado no sessionStorage
          sessionStorage.setItem(this.chave, JSON.stringify(sessao));
          // Atualiza o signal 'usuario' para que toda a aplicação reconheça que ele já está logado
          this.usuario.set(sessao.usuario);
        }),
      );
  }

  // Recupera apenas o token JWT/HMAC da sessão atual (usado pelo AuthInterceptor nas requisições)
  token(): string {
    return this.ler()?.token ?? '';
  }

  // Encerra a sessão limpando o navegador, resetando o signal e redirecionando para o login
  sair(): void {
    sessionStorage.removeItem(this.chave);
    this.usuario.set(null);
    this.router.navigateByUrl('/login');
  }

  // Verifica se o usuário atual possui algum dos perfis exigidos para acessar uma rota/ação
  temPerfil(...perfis: Perfil[]): boolean {
    return !!this.usuario() && perfis.includes(this.usuario()!.perfil);
  }

  // Define a rota inicial de redirecionamento de acordo com o cargo/perfil do usuário
  rotaInicial(): string {
    if (this.temPerfil('cliente')) return '/cliente';
    if (this.temPerfil('barbeiro')) return '/profissional';
    if (this.temPerfil('recepcao')) return '/agendamentos';
    return '/dashboard';
  }

  // Lê e converte de volta para objeto os dados salvos no sessionStorage
  private ler(): { token: string; usuario: Usuario } | null {
    try {
      return JSON.parse(sessionStorage.getItem(this.chave) || 'null');
    } catch {
      return null;
    }
  }
}