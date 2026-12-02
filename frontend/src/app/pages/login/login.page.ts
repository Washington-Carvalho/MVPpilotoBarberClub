import { Component, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';

function emailOuTelefoneValidator(control: AbstractControl): ValidationErrors | null {
  const valor = String(control.value || '').trim();
  if (!valor) return null;

  if (valor.includes('@')) {
    const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
    return emailValido ? null : { emailOuTelefoneInvalido: true };
  }

  const digitos = valor.replace(/\D/g, '');
  return digitos.length >= 10 && digitos.length <= 13 ? null : { emailOuTelefoneInvalido: true };
}

@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly mostrarSenha = signal(false);
  readonly form;

  constructor(
    fb: FormBuilder,
    private auth: AuthService,
    private router: Router,
  ) {
    this.form = fb.nonNullable.group({
      identificador: ['', [Validators.required, emailOuTelefoneValidator]],
      senha: ['', Validators.required],
    });
  }

  alternarSenha(): void {
    this.mostrarSenha.update((v) => !v);
  }

  entrar(): void {
    if (this.carregando()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.erro.set('Informe um e-mail ou telefone válido e sua senha.');
      return;
    }
    this.carregando.set(true);
    this.erro.set('');
    this.auth
      .login(this.form.controls.identificador.value.trim(), this.form.controls.senha.value)
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: () => this.router.navigateByUrl(this.auth.rotaInicial()),
        error: (e) => this.erro.set(e?.error?.mensagem || 'Não foi possível entrar.'),
      });
  }
}