import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { FidelidadeService, UnidadeFidelidade, erroFidelidade } from '../../services/fidelidade.service';
import { MinhaFidelidadeComponent } from './minha-fidelidade.component';
import { GestaoFidelidadeComponent } from './gestao-fidelidade.component';

@Component({
  selector: 'app-fidelidade', imports: [RouterLink, MinhaFidelidadeComponent, GestaoFidelidadeComponent], styleUrl: './fidelidade.scss',
  template: `
    <main class="pagina">
      <header><div><span class="eyebrow">BARBER CLUB</span><h1>{{cliente ? 'Minha Fidelidade' : 'Programa de Fidelidade'}}</h1>
      <p>{{cliente ? 'Acompanhe seus pontos e benefícios por unidade.' : 'Configure benefícios e confirme os resgates da sua unidade.'}}</p></div>
      @if(cliente) {<a routerLink="/cliente">Voltar ao início</a>}</header>
      @if(erro()) {<p class="erro" role="alert">{{erro()}} <button (click)="carregarUnidades()">Tentar novamente</button></p>}
      @if(carregando()) {<p role="status">Carregando unidades…</p>}
      @if(unidades().length) {
        <label class="seletor" for="unidade-fidelidade">Barbearia
          <select id="unidade-fidelidade" #select [value]="selecionada()" [disabled]="ocupado()" (change)="selecionada.set(select.value)">
            @for(u of unidades(); track u._id) {<option [value]="u._id">{{u.nome}}{{u.ativo ? '' : ' (inativa)'}}</option>}
          </select>
        </label>
        @if(maisUnidades()) {<button type="button" [disabled]="carregando() || ocupado()" (click)="carregarUnidades(true)">Carregar mais unidades</button>}
        @for(id of [selecionada()]; track id) {
          @if(cliente) {<app-minha-fidelidade [unidade]="id" />}
          @else {<app-gestao-fidelidade [unidade]="id" (ocupado)="ocupado.set($event)" />}
        }
      } @else if(!carregando() && !erro()) {<p>Nenhuma unidade disponível.</p>}
    </main>`
})
export class FidelidadePage implements OnInit {
  private readonly api = inject(FidelidadeService);
  private readonly destroyRef = inject(DestroyRef);
  readonly cliente = inject(AuthService).temPerfil('cliente');
  readonly unidades = signal<UnidadeFidelidade[]>([]);
  readonly selecionada = signal('');
  readonly carregando = signal(false);
  readonly ocupado = signal(false);
  readonly erro = signal('');
  readonly maisUnidades = signal(false);
  private pagina = 0;
  ngOnInit(): void { this.carregarUnidades(); }
  carregarUnidades(mais = false): void {
    if(this.carregando()) return;
    this.carregando.set(true); this.erro.set('');
    this.api.unidades(mais ? this.pagina + 1 : 1).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({
      next: r => {
        this.unidades.set(mais ? [...this.unidades(), ...r.itens] : r.itens); this.pagina = r.pagina; this.maisUnidades.set(r.temProxima);
        if(!this.selecionada() || !this.unidades().some(u => u._id === this.selecionada())) this.selecionada.set(this.unidades()[0]?._id ?? '');
      }, error: (erro: unknown) => this.erro.set(erroFidelidade(erro))
    });
  }
}
