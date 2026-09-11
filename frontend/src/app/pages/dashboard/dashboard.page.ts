import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { Agendamento } from '../../models/agendamento.model';
import { AgendamentoService } from '../../services/agendamento.service';
import { BarbeiroService } from '../../services/barbeiro.service';
import { ClienteService } from '../../services/cliente.service';
import { ServicoService } from '../../services/servico.service';

@Component({ selector: 'app-dashboard-page', imports: [CurrencyPipe, DatePipe, RouterLink], templateUrl: './dashboard.page.html', styleUrl: './dashboard.page.scss' })
export class DashboardPage implements OnInit {
  readonly agendamentos = signal<Agendamento[]>([]);
  readonly clientes = signal(0); readonly barbeiros = signal(0); readonly servicos = signal(0);
  readonly carregando = signal(true); readonly erro = signal('');
  readonly hoje = computed(() => { const chave = new Date().toDateString(); return this.agendamentos().filter(x => new Date(x.dataHora).toDateString() === chave && x.status !== 'cancelado'); });
  readonly proximos = computed(() => this.agendamentos().filter(x => new Date(x.dataHora).getTime() >= Date.now() && x.status !== 'cancelado').slice(0, 5));
  readonly faturamento = computed(() => this.agendamentos().filter(x => x.status === 'concluido').reduce((s, x) => s + x.servico.preco, 0));
  constructor(private agenda: AgendamentoService, private clienteApi: ClienteService, private barbeiroApi: BarbeiroService, private servicoApi: ServicoService) {}
  ngOnInit(): void { forkJoin({ agenda:this.agenda.listar(), clientes:this.clienteApi.listar(), barbeiros:this.barbeiroApi.listar(), servicos:this.servicoApi.listar() }).pipe(finalize(()=>this.carregando.set(false))).subscribe({next:r=>{this.agendamentos.set(r.agenda);this.clientes.set(r.clientes.filter(x=>x.ativo).length);this.barbeiros.set(r.barbeiros.filter(x=>x.ativo).length);this.servicos.set(r.servicos.filter(x=>x.ativo).length);},error:()=>this.erro.set('Não foi possível carregar os indicadores.')}); }
}
