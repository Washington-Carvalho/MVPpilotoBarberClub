import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';

interface BarbeariaOpcao {
  _id: string;
  nome: string;
  cidade?: string;
}

@Component({
  selector: 'app-cadastro-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './cadastro.page.html',
  styleUrl: '../login/login.page.scss',
})
export class CadastroPage implements OnInit {
  private http = inject(HttpClient);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly mostrarSenha = signal(false);
  readonly barbearias = signal<BarbeariaOpcao[]>([]);
  readonly form;

  constructor(
    fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    this.form = fb.nonNullable.group({
      perfil: ['cliente' as 'cliente' | 'barbeiro'],
      barbearia: [''],
      nome: ['', [Validators.required, Validators.minLength(2)]],
      email: ['', [Validators.required, Validators.email]],
      telefone: ['', [Validators.required, Validators.minLength(8)]],
      senha: ['', [Validators.required, Validators.minLength(3)]],
    });
  }

  ngOnInit(): void {
    this.http.get<BarbeariaOpcao[]>('http://localhost:3000/api/auth/barbearias').subscribe({
      next: (lista) => {
        this.barbearias.set(lista || []);
        if (lista?.length) {
          this.form.controls.barbearia.setValue(lista[0]._id);
        }
      },
      error: () => this.barbearias.set([]),
    });
  }

  selecionarPerfil(perfil: 'cliente' | 'barbeiro'): void {
    this.form.controls.perfil.setValue(perfil);
    this.erro.set('');
  }

  alternarSenha(): void {
    this.mostrarSenha.update((v) => !v);
  }

  cadastrar(): void {
    if (this.carregando()) return;

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.erro.set('Preencha todos os campos corretamente.');
      return;
    }

    this.carregando.set(true);
    this.erro.set('');

    this.auth
      .registrar(this.form.getRawValue())
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: (resposta) => {
          if (resposta.pendente) this.erro.set(resposta.mensagem || 'Aguarde a ativação pelo gestor.');
          else this.router.navigateByUrl(this.auth.rotaInicial());
        },
        error: (e) => this.erro.set(e?.error?.mensagem || 'Não foi possível concluir o cadastro.'),
      });
  }
}