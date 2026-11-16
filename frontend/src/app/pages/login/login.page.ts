import { Component, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router'; // [ALTERADO] Adicionado RouterLink
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink], // [ALTERADO] Registrado RouterLink nos imports do componente
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly form;

  constructor(
    fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    this.form = fb.nonNullable.group({
      email: ['', [Validators.required, Validators.email]],
      senha: ['', Validators.required],
    });
  }

  entrar(): void {
    if (this.carregando()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.erro.set('Informe e-mail e senha válidos.');
      return;
    }
    this.carregando.set(true);
    this.erro.set('');
    this.auth
      .login(this.form.controls.email.value, this.form.controls.senha.value)
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: () => this.router.navigateByUrl(this.auth.rotaInicial()),
        error: (e) => this.erro.set(e?.error?.mensagem || 'Não foi possível entrar.'),
      });
  }
}