import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { finalize } from 'rxjs';
import { Agendamento } from '../../models/agendamento.model';
import { AgendamentoService } from '../../services/agendamento.service';
@Component({
  selector: 'app-relatorios-page',
  imports: [CurrencyPipe],
  templateUrl: './relatorios.page.html',
  styleUrl: './relatorios.page.scss',
})
export class RelatoriosPage implements OnInit {
  readonly itens = signal<Agendamento[]>([]);
  readonly carregando = signal(true);
  readonly periodo = signal('todos');
  readonly concluidos = computed(() =>
    this.itens().filter((x) => x.status === 'concluido' && this.noPeriodo(x)),
  );
  readonly faturamento = computed(() => this.concluidos().reduce((s, x) => s + x.servico.preco, 0));
  readonly ticketMedio = computed(() =>
    this.concluidos().length ? this.faturamento() / this.concluidos().length : 0,
  );
  readonly servicos = computed(() => this.agrupar((x) => x.servico.nome));
  readonly equipe = computed(() => this.agrupar((x) => x.barbeiro.nome));
  constructor(private api: AgendamentoService) {}
  ngOnInit(): void {
    this.api
      .listar()
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe((x) => this.itens.set(x));
  }
  private noPeriodo(x: Agendamento): boolean {
    if (this.periodo() === 'todos') return true;
    const dias = Number(this.periodo());
    return new Date(x.dataHora).getTime() >= Date.now() - dias * 86400000;
  }
  private agrupar(chave: (x: Agendamento) => string) {
    const mapa = new Map<string, { nome: string; total: number; valor: number }>();
    for (const x of this.concluidos()) {
      const nome = chave(x),
        atual = mapa.get(nome) ?? { nome, total: 0, valor: 0 };
      atual.total++;
      atual.valor += x.servico.preco;
      mapa.set(nome, atual);
    }
    return [...mapa.values()].sort((a, b) => b.valor - a.valor);
  }
}
