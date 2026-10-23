import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { AssinaturasService, erroPlanos } from '../../services/assinaturas.service';
import { UnidadeFidelidade } from '../../services/fidelidade.service';
import { PlanosUnidadeComponent } from './planos-unidade.component';

@Component({ selector: 'app-planos', imports: [RouterLink, PlanosUnidadeComponent], styleUrl: './planos.scss', template: `
  <main class="pagina"><header><span class="eyebrow">BARBER CLUB</span><h1>{{gestor ? 'Planos e assinaturas' : 'Meus Planos'}}</h1><p>Benefícios por unidade. Pagamento e confirmação diretamente na barbearia.</p><a routerLink="/cliente" [hidden]="gestor">Voltar ao início</a></header>
  @if(erro()) {<p role="alert" class="erro">{{erro()}} <button (click)="carregar()">Tentar novamente</button></p>}
  @if(carregando()) {<p role="status">Carregando unidades…</p>}
  @if(unidades().length) {<label>Barbearia<select #u [value]="unidade()" [disabled]="ocupado()" (change)="unidade.set(u.value)">@for(item of unidades(); track item._id) {<option [value]="item._id">{{item.nome}}{{item.ativo ? '' : ' (inativa)'}}</option>}</select></label>
    @if(mais()) {<button [disabled]="carregando() || ocupado()" (click)="carregar(true)">Carregar mais unidades</button>}
    @for(id of [unidade()]; track id) {<app-planos-unidade [unidade]="id" [gestor]="gestor" (ocupado)="ocupado.set($event)" />}
  } @else if(!carregando() && !erro()) {<p>Nenhuma unidade disponível.</p>}</main>` })
export class PlanosPage implements OnInit {
  private readonly api = inject(AssinaturasService);
  private readonly destroyRef = inject(DestroyRef);
  readonly gestor = inject(AuthService).temPerfil('admin');
  readonly unidades = signal<UnidadeFidelidade[]>([]);
  readonly unidade = signal(''); readonly carregando = signal(false); readonly ocupado = signal(false); readonly erro = signal(''); readonly mais = signal(false);
  private pagina = 0;
  ngOnInit(): void { this.carregar(); }
  carregar(mais = false): void {
    if(this.carregando() || this.ocupado()) return;
    this.carregando.set(true); this.erro.set('');
    this.api.unidades(mais ? this.pagina + 1 : 1).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({ next: r => { this.unidades.set(mais ? [...this.unidades(), ...r.itens] : r.itens); this.pagina = r.pagina; this.mais.set(r.temProxima); if(!this.unidade()) this.unidade.set(r.itens[0]?._id ?? ''); }, error: e => this.erro.set(erroPlanos(e)) });
  }
}
