import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { DashboardService, IndicadoresDashboard, PeriodoDashboard } from '../../services/dashboard.service';
@Component({ selector: 'app-dashboard-page', imports: [DatePipe, RouterLink], templateUrl: './dashboard.page.html', styleUrl: './dashboard.page.scss' })
export class DashboardPage implements OnInit, OnDestroy {
  private readonly api = inject(DashboardService);
  private consulta?: Subscription;
  readonly dados = signal<IndicadoresDashboard | null>(null);
  readonly carregando = signal(false);
  readonly erro = signal('');
  readonly unidade = signal('todas');
  readonly periodo = signal<PeriodoDashboard>('mes');
  readonly status = [{ chave: 'agendado', nome: 'Agendado' }, { chave: 'confirmado', nome: 'Confirmado' }, { chave: 'em_atendimento', nome: 'Em atendimento' }, { chave: 'concluido', nome: 'Concluído' }, { chave: 'cancelado', nome: 'Cancelado' }] as const;
  readonly maximo = computed(() => Math.max(1, ...(this.dados()?.concluidosPorDia.map(x => x.total) ?? [])));
  readonly vazio = computed(() => { const d = this.dados(); return !!d && !d.agendamentos.total && !d.clientesAtendidos && !d.recompensasResgatadas && !d.assinaturas.ativas && !d.assinaturas.pendentes; });
  ngOnInit(): void { this.carregar(); }
  ngOnDestroy(): void { this.consulta?.unsubscribe(); }
  filtrar(unidade: string, periodo: string): void {
    if (!['hoje', '7dias', '30dias', 'mes'].includes(periodo)) return;
    this.unidade.set(unidade); this.periodo.set(periodo as PeriodoDashboard); this.carregar();
  }
  carregar(): void {
    this.consulta?.unsubscribe(); this.carregando.set(true); this.erro.set('');
    this.consulta = this.api.consultar(this.unidade(), this.periodo()).subscribe({
      next: dados => { this.dados.set(dados); this.carregando.set(false); },
      error: () => { this.erro.set('Não foi possível carregar os indicadores. Tente atualizar novamente.'); this.carregando.set(false); }
    });
  }
}
