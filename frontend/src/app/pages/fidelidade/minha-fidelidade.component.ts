import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { FidelidadeService, MinhaFidelidade, MovimentoFidelidade, erroFidelidade } from '../../services/fidelidade.service';
import { ExtratoFidelidadeComponent } from './extrato-fidelidade.component';

@Component({
  selector: 'app-minha-fidelidade', imports: [ExtratoFidelidadeComponent], styleUrl: './fidelidade.scss',
  template: `
    <button type="button" (click)="carregar()" [disabled]="carregando()">Atualizar fidelidade</button>
    @if(carregando()) {<p role="status">Carregando sua fidelidade…</p>}
    @if(erro()) {<p class="erro" role="alert">{{erro()}}</p>}
    @if(dados(); as d) {
      <section class="cartao destaque" aria-label="Saldo e recompensas">
        <span>FIDELIDADE · {{d.unidade.nome}}</span><h2>{{d.programa.nome}}</h2>
        <strong class="saldo">{{d.saldo}} pontos</strong>
        <p>Meta: {{d.programa.pontosParaRecompensa}} pontos por recompensa</p>
        <progress [value]="progresso()" [max]="d.programa.pontosParaRecompensa" aria-label="Progresso para recompensa"></progress>
        @if(d.programa.ativo && d.unidade.ativo) {
          <p><strong>{{recompensas()}} recompensa(s) disponível(is)</strong></p>
          <p>Faltam {{faltam()}} pontos para sua próxima recompensa.</p>
          <p>{{d.programa.beneficio}}</p>
          <small>{{d.programa.pontosPorAtendimento}} ponto(s) por atendimento concluído. Peça à equipe para confirmar o uso do benefício.</small>
        } @else {<p role="status">Programa indisponível para novos resgates. Seu saldo e histórico estão preservados.</p>}
      </section>
      <section class="cartao"><h2>Histórico de movimentações</h2>
        @if(!itens().length) {<p>Nenhuma movimentação de fidelidade nesta unidade.</p>}
        <app-extrato-fidelidade [itens]="itens()" />
        @if(d.extrato.temProxima) {<button type="button" [disabled]="carregando()" (click)="carregar(true)">Carregar mais</button>}
      </section>
    }
  `
})
export class MinhaFidelidadeComponent implements OnInit {
  readonly unidade = input.required<string>();
  private readonly api = inject(FidelidadeService);
  private readonly destroyRef = inject(DestroyRef);
  readonly dados = signal<MinhaFidelidade | null>(null);
  readonly itens = signal<MovimentoFidelidade[]>([]);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly recompensas = computed(() => { const d = this.dados(); return d?.programa.ativo && d.unidade.ativo ? Math.floor(d.saldo / d.programa.pontosParaRecompensa) : 0; });
  readonly progresso = computed(() => Math.min(this.dados()?.saldo ?? 0, this.dados()?.programa.pontosParaRecompensa ?? 10));
  readonly faltam = computed(() => { const d = this.dados(); return d ? d.programa.pontosParaRecompensa - d.saldo % d.programa.pontosParaRecompensa : 0; });
  ngOnInit(): void { this.carregar(); }
  carregar(mais = false): void {
    if (this.carregando() || (mais && !this.dados()?.extrato.temProxima)) return;
    this.carregando.set(true); this.erro.set('');
    const pagina = mais ? (this.dados()?.extrato.pagina ?? 0) + 1 : 1;
    this.api.minha(this.unidade(), pagina).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({
      next: d => {
        this.dados.set(d);
        const anteriores = mais ? this.itens() : [];
        this.itens.set([...new Map([...anteriores, ...d.extrato.itens].map(i => [i._id, i])).values()]);
      }, error: (erro: unknown) => this.erro.set(erroFidelidade(erro))
    });
  }
}
