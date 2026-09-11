import { Component, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';
@Component({
  selector: 'app-login-page',
  imports: [ReactiveFormsModule],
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
      email: ['admin@barberclub.com', [Validators.required, Validators.email]],
      senha: ['admin123', Validators.required],
    });
  }
  entrar(): void {
    if (this.form.invalid) return;
    this.carregando.set(true);
    this.erro.set('');
    this.auth
      .login(this.form.controls.email.value, this.form.controls.senha.value)
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: () => this.router.navigateByUrl('/dashboard'),
        error: (e) => this.erro.set(e?.error?.mensagem || 'Não foi possível entrar.'),
      });
  }
}
