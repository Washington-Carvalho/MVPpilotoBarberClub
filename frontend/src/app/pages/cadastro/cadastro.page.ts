import { Component, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-cadastro-page',
  // Importa ReactiveFormsModule para os formulários reativos e RouterLink para o link de voltar ao login
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './cadastro.page.html',
  // Reaproveita exatamente o mesmo CSS da tela de login para manter a identidade visual
  styleUrl: '../login/login.page.scss',
})
export class CadastroPage {
  // Signals reativos para controlar o estado de carregamento do botão e mensagens de erro
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly form;

  constructor(
    fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    // Define os campos obrigatórios do formulário e suas regras de validação
    this.form = fb.nonNullable.group({
      nome: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      telefone: ['', [Validators.required, Validators.minLength(8)]],
      senha: ['', [Validators.required, Validators.minLength(3)]],
    });
  }

  // Método disparado ao submeter o formulário (ngSubmit)
  cadastrar(): void {
    // Evita cliques duplicados enquanto a requisição está em andamento
    if (this.carregando()) return;

    // Se algum campo estiver inválido, marca todos como tocados e exibe aviso na tela
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.erro.set('Preencha todos os campos corretamente.');
      return;
    }

    this.carregando.set(true);
    this.erro.set('');

    // Chama o método registrar() do AuthService enviando os dados digitados
    this.auth
      .registrar(this.form.getRawValue())
      // Garante que o estado 'carregando' volte a false quando a requisição terminar (com sucesso ou erro)
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        // Se der certo, o cliente já está logado e é redirecionado direto para /cliente
        next: () => this.router.navigateByUrl(this.auth.rotaInicial()),
        // Se o e-mail já existir (409) ou ocorrer outro erro, mostra a mensagem vinda do backend
        error: (e) => this.erro.set(e?.error?.mensagem || 'Não foi possível concluir o cadastro.'),
      });
  }
}