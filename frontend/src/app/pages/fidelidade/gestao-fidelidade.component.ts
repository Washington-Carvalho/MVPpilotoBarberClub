import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize, forkJoin } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { ConfiguracaoFidelidade, FidelidadeService, MovimentoFidelidade, PaginaFidelidade, ParticipanteFidelidade, erroFidelidade } from '../../services/fidelidade.service';
import { ExtratoFidelidadeComponent } from './extrato-fidelidade.component';

@Component({ selector: 'app-gestao-fidelidade', imports: [ReactiveFormsModule, ExtratoFidelidadeComponent], templateUrl: './gestao-fidelidade.component.html', styleUrl: './fidelidade.scss' })
export class GestaoFidelidadeComponent implements OnInit {
  readonly unidade = input.required<string>();
  readonly ocupado = output<boolean>();
  private readonly api = inject(FidelidadeService);
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly confirmacao = inject(ConfirmacaoService);
  readonly gestor = inject(AuthService).temPerfil('admin');
  readonly dados = signal<ConfiguracaoFidelidade | null>(null);
  readonly participantes = signal<PaginaFidelidade<ParticipanteFidelidade>>({ itens: [], pagina: 1, temProxima: false });
  readonly movimentos = signal<PaginaFidelidade<MovimentoFidelidade>>({ itens: [], pagina: 1, temProxima: false });
  readonly carregando = signal(false);
  readonly salvando = signal(false);
  readonly erro = signal('');
  readonly sucesso = signal('');
  private ajustePendente: { assinatura: string; referencia: string } | null = null;
  readonly form = this.fb.nonNullable.group({
    versao: [0], ativo: [false], assinaturaGeraPontos: [false], nome: ['', [Validators.required, Validators.maxLength(100)]],
    pontosPorAtendimento: [1, [Validators.required, Validators.min(1), Validators.max(1000), Validators.pattern(/^\d+$/)]],
    pontosParaRecompensa: [10, [Validators.required, Validators.min(1), Validators.max(1000000), Validators.pattern(/^\d+$/)]],
    beneficio: ['', [Validators.required, Validators.maxLength(500)]]
  });
  readonly ajuste = this.fb.nonNullable.group({ cliente: ['', Validators.required], pontos: [0, [Validators.required, Validators.min(-1000000), Validators.max(1000000), Validators.pattern(/^-?\d+$/)]], descricao: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]] });
  ngOnInit(): void { this.carregar(); }
  carregar(paginaClientes = 1, paginaMovimentos = 1): void {
    if(this.carregando() || this.salvando()) return;
    this.carregando.set(true); this.erro.set('');
    forkJoin({ dados: this.api.programa(this.unidade()), participantes: this.api.participantes(this.unidade(), paginaClientes), movimentos: this.api.movimentos(this.unidade(), paginaMovimentos) })
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({
        next: r => { this.dados.set(r.dados); this.participantes.set(r.participantes); this.movimentos.set(r.movimentos); this.form.reset(r.dados.programa); },
        error: (erro: unknown) => this.erro.set(erroFidelidade(erro))
      });
  }
  recompensas(cliente: ParticipanteFidelidade): number {
    const d = this.dados(); return d?.programa.ativo && d.unidade.ativo ? Math.floor(cliente.saldo / d.programa.pontosParaRecompensa) : 0;
  }
  salvar(): void {
    if(!this.gestor || this.salvando() || this.carregando()) return;
    this.form.markAllAsTouched();
    if(this.form.invalid) { this.erro.set('Revise nome, benefício e quantidades inteiras de pontos.'); return; }
    this.executar(this.api.salvar(this.unidade(), this.form.getRawValue()), () => 'Programa atualizado. O histórico anterior foi preservado.');
  }
  async resgatar(cliente: ParticipanteFidelidade): Promise<void> {
    if(this.salvando() || this.carregando() || !this.recompensas(cliente)) return;
    const cfg = this.dados()!.programa;
    this.marcarOcupado(true);
    const confirmou = await this.confirmacao.pedir(`Confirmar o uso de “${cfg.beneficio}” por ${cliente.nome}? Serão descontados ${cfg.pontosParaRecompensa} pontos.`, 'Confirmar resgate', 'Confirmar uso');
    if(this.destroyRef.destroyed) return;
    this.marcarOcupado(false);
    if(confirmou) this.executar(this.api.resgatar(this.unidade(), cliente, cfg.versao), () => 'Benefício resgatado.');
  }
  async ajustar(): Promise<void> {
    if(!this.gestor || this.salvando() || this.carregando()) return;
    this.ajuste.markAllAsTouched();
    const dados = this.ajuste.getRawValue();
    if(this.ajuste.invalid || !dados.pontos) { this.erro.set('Selecione o cliente e informe pontos não nulos e uma justificativa.'); return; }
    this.marcarOcupado(true);
    const confirmou = await this.confirmacao.pedir(`Registrar ajuste de ${dados.pontos} pontos? Justificativa: ${dados.descricao}`, 'Confirmar ajuste', 'Registrar ajuste');
    if(this.destroyRef.destroyed) return;
    this.marcarOcupado(false); if(!confirmou) return;
    const assinatura = JSON.stringify(dados);
    if(this.ajustePendente?.assinatura !== assinatura) this.ajustePendente = { assinatura, referencia: crypto.randomUUID() };
    this.executar(this.api.ajustar(this.unidade(), { ...dados, referencia: this.ajustePendente.referencia }), () => {
      this.ajustePendente = null; this.ajuste.reset(); return 'Ajuste registrado.';
    });
  }
  recuperar(): void {
    if(!this.gestor || this.salvando() || this.carregando()) return;
    this.executar(this.api.recuperar(this.unidade()), r => `${r.processados} pendência(s) processada(s); ${r.restantes} restante(s).${r.falhas ? ' Algumas falharam e foram preservadas para nova tentativa.' : ''}`);
  }
  private marcarOcupado(valor: boolean): void { this.salvando.set(valor); this.ocupado.emit(valor); }
  private executar<T>(operacao: Observable<T>, mensagem: (resultado: T) => string): void {
    this.marcarOcupado(true); this.erro.set(''); this.sucesso.set('');
    operacao.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.marcarOcupado(false))).subscribe({
      next: r => { this.marcarOcupado(false); this.sucesso.set(mensagem(r)); this.carregar(); },
      error: (erro: unknown) => this.erro.set(erroFidelidade(erro))
    });
  }
}
