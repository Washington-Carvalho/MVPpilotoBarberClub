import { CurrencyPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { Agendamento } from '../../models/agendamento.model';
import { DataUnidadePipe } from '../../pipes/data-unidade.pipe';
import { PortalService } from '../../services/portal.service';

@Component({
  selector: 'app-historico-cliente', imports: [CurrencyPipe, DataUnidadePipe],
  template: `
    <section aria-label="Histórico de atendimentos">
      <p>Mais recentes primeiro. O status indica se o atendimento foi realizado ou cancelado.</p>
      @if (carregando()) {<p role="status">Carregando histórico…</p>}
      @else if (erro()) {<div role="alert"><p>{{erro()}}</p><button type="button" (click)="carregar(pagina())">Tentar novamente</button></div>}
      @else {
        @if (!itens().length) {<p role="status">Nenhum agendamento no histórico.</p>}
        @for (item of itens(); track item._id) {
          <article>
            <time>{{item.dataHora | dataUnidade:(item.timezone || item.barbearia?.timezone)}}</time>
            <h3>{{item.servico?.nome || 'Serviço não disponível'}}</h3>
            <p>{{item.barbearia?.nome || 'Unidade não registrada'}}</p>
            <p>{{item.barbeiro?.nome || 'Profissional não disponível'}}</p>
            <p>{{item.duracaoMinutos ?? item.servico?.duracao ?? '—'}} min · {{(item.precoRegistrado ?? item.servico?.preco) | currency:'BRL'}}</p>
            <strong>{{rotulos[item.status]}}</strong>
            <button type="button" (click)="agendarNovamente.emit(item)">Agendar novamente</button>
          </article>
        }
      }
      <nav aria-label="Paginação do histórico">
        <button type="button" [disabled]="pagina() === 1 || carregando()" (click)="carregar(pagina()-1)">Anterior</button>
        <span aria-live="polite">Página {{pagina()}}</span>
        <button type="button" [disabled]="!temProxima() || carregando() || !!erro()" (click)="carregar(pagina()+1)">Próxima</button>
      </nav>
    </section>`,
  styles: `:host{display:block}section{background:#fff;border:1px solid #dedbd4;padding:24px}article{border:1px solid #e2ded6;padding:18px;margin:16px 0;overflow-wrap:anywhere}h3{margin:10px 0}p{line-height:1.5}time{font-size:.85rem;color:#735222}strong{display:block;margin-bottom:12px}button{padding:10px 16px;min-height:44px;border:1px solid #cfcac1;background:white;color:#735222;cursor:pointer}button:disabled{opacity:.5;cursor:default}nav{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}@media(max-width:650px){section{padding:16px}}`
})
export class HistoricoClienteComponent implements OnInit {
  private readonly api = inject(PortalService);
  private readonly destroyRef = inject(DestroyRef);
  readonly agendarNovamente = output<Agendamento>();
  readonly itens = signal<Agendamento[]>([]);
  readonly pagina = signal(1);
  readonly temProxima = signal(false);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly rotulos = { agendado: 'Agendado', confirmado: 'Confirmado', concluido: 'Concluído', cancelado: 'Cancelado' };
  ngOnInit(): void { this.carregar(1); }
  carregar(pagina: number): void {
    if (this.carregando()) return;
    this.carregando.set(true); this.erro.set(''); this.pagina.set(pagina);
    this.api.historico(pagina).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({
      next: r => { this.itens.set(r.itens); this.temProxima.set(r.temProxima); },
      error: (e: unknown) => { this.itens.set([]); this.erro.set(e instanceof HttpErrorResponse && typeof e.error?.mensagem === 'string' ? e.error.mensagem : 'Não foi possível carregar seu histórico.'); }
    });
  }
}
