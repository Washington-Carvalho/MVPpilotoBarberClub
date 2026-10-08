import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, Subscription } from 'rxjs';
import { StatusAgendamento } from '../../models/agendamento.model';
import { AtendimentoProfissional, rotulosAtendimento } from '../../models/agenda-profissional.model';
import { AreaBarbeiro, PortalService } from '../../services/portal.service';
import { DataUnidadePipe } from '../../pipes/data-unidade.pipe';
import { ConfirmacaoService } from '../../services/confirmacao.service';

@Component({ selector: 'app-barbeiro-portal', imports: [DataUnidadePipe], templateUrl: './barbeiro-portal.page.html', styleUrl: './barbeiro-portal.page.scss' })
export class BarbeiroPortalPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private requisicao?: Subscription;
  readonly dados = signal<AreaBarbeiro | null>(null);
  readonly carregando = signal(false);
  readonly operando = signal<string | null>(null);
  readonly erro = signal('');
  readonly sucesso = signal('');
  readonly data = signal('');
  readonly pagina = signal(1);
  readonly agora = signal(Date.now());
  readonly rotulos = rotulosAtendimento;
  readonly lista = computed(() => this.dados()?.agendamentos ?? []);
  constructor(private readonly api: PortalService, private readonly confirmacao: ConfirmacaoService) {
    const relogio = setInterval(() => this.agora.set(Date.now()), 30000);
    this.destroyRef.onDestroy(() => { clearInterval(relogio); this.requisicao?.unsubscribe(); });
  }
  ngOnInit(): void { this.carregar(); }
  carregar(): void {
    this.requisicao?.unsubscribe(); this.carregando.set(true); this.erro.set(''); this.agora.set(Date.now());
    this.requisicao = this.api.barbeiro(this.data(), this.pagina()).pipe(finalize(() => this.carregando.set(false))).subscribe({
      next: d => { this.dados.set(d); this.data.set(d.data); this.pagina.set(d.pagina); },
      error: (e: unknown) => { this.dados.set(null); this.erro.set(this.mensagem(e, 'Não foi possível carregar sua agenda. Tente atualizar.')); }
    });
  }
  mudarData(data: string): void {
    if (this.operando()) return;
    if (data && (!/^\d{4}-\d{2}-\d{2}$/.test(data) || !Number.isFinite(Date.parse(`${data}T12:00:00Z`)))) return;
    this.data.set(data); this.pagina.set(1); this.sucesso.set(''); this.carregar();
  }
  deslocarData(dias: number): void {
    if (!this.data()) return;
    this.mudarData(new Date(Date.parse(`${this.data()}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10));
  }
  mudarPagina(pagina: number): void {
    if (this.carregando() || this.operando() || pagina < 1) return;
    this.pagina.set(pagina); this.carregar();
  }
  abrirData(item: AtendimentoProfissional): void {
    const timezone = this.dados()?.unidade.timezone;
    if (!timezone) return;
    const partes = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(item.dataHora));
    const valor = (tipo: string) => partes.find(p => p.type === tipo)?.value;
    this.mudarData(`${valor('year')}-${valor('month')}-${valor('day')}`);
  }
  podeIniciar(item: AtendimentoProfissional): boolean {
    return ['agendado', 'confirmado'].includes(item.status) && Date.parse(item.dataHora) <= this.agora();
  }
  async alterar(item: AtendimentoProfissional, status: StatusAgendamento): Promise<void> {
    if (this.operando() || this.carregando()) return;
    if (status === 'em_atendimento' && !this.podeIniciar(item)) return;
    if (status === 'concluido' && item.status !== 'em_atendimento') return;
    if (status === 'cancelado' && !['agendado', 'confirmado'].includes(item.status)) return;
    this.operando.set(item._id); this.erro.set(''); this.sucesso.set('');
    if (status === 'cancelado' && !await this.confirmacao.pedir('Cancelar este atendimento? O histórico será preservado.', 'Cancelar atendimento', 'Sim, cancelar')) { this.operando.set(null); return; }
    this.api.alterarStatus(item._id, status).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.operando.set(null))).subscribe({
      next: () => { this.sucesso.set(status === 'em_atendimento' ? 'Atendimento iniciado.' : status === 'cancelado' ? 'Atendimento cancelado.' : 'Atendimento concluído.'); this.carregar(); },
      error: (e: unknown) => this.erro.set(this.mensagem(e, 'Não foi possível confirmar a alteração. Atualize a agenda antes de tentar novamente.'))
    });
  }
  private mensagem(e: unknown, fallback: string): string {
    if (e instanceof HttpErrorResponse) {
      const corpo: unknown = e.error;
      if (corpo && typeof corpo === 'object' && 'mensagem' in corpo && typeof corpo.mensagem === 'string') return corpo.mensagem;
    }
    return fallback;
  }
}
