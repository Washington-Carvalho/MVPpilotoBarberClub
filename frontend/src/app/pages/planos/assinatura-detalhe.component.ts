import { RotuloApresentacaoPipe } from '../../shared/rotulo-apresentacao.pipe';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize, forkJoin } from 'rxjs';
import { AssinaturasService, ConsumoPlano, DetalheAssinatura, EventoPlano, PaginaPlanos, PeriodoPlano, erroPlanos } from '../../services/assinaturas.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';

@Component({ selector: 'app-assinatura-detalhe', imports: [RotuloApresentacaoPipe, CurrencyPipe, DatePipe, ReactiveFormsModule], templateUrl: './assinatura-detalhe.component.html', styleUrl: './planos.scss' })
export class AssinaturaDetalheComponent implements OnInit {
  readonly unidade = input.required<string>(); readonly id = input.required<string>(); readonly gestor = input(false); readonly ocupado = output<boolean>(); readonly alterada = output<void>();
  private readonly api = inject(AssinaturasService); private readonly destroyRef = inject(DestroyRef); private readonly fb = inject(FormBuilder); private readonly confirmacao = inject(ConfirmacaoService);
  readonly dados = signal<DetalheAssinatura | null>(null); readonly periodos = signal<PaginaPlanos<PeriodoPlano>>({ itens: [], pagina: 1, temProxima: false }); readonly consumos = signal<PaginaPlanos<ConsumoPlano>>({ itens: [], pagina: 1, temProxima: false }); readonly eventos = signal<PaginaPlanos<EventoPlano>>({ itens: [], pagina: 1, temProxima: false });
  readonly carregando = signal(false); readonly salvando = signal(false); readonly erro = signal(''); readonly sucesso = signal('');
  private tentativa: { chave: string; referencia: string; dataPagamento: string } | null = null;
  readonly pagamento = this.fb.nonNullable.group({ valor: [0, [Validators.required, Validators.min(.01)]], metodo: ['pix_presencial', Validators.required] });
  readonly justificativa = this.fb.nonNullable.control('', [Validators.required, Validators.minLength(5), Validators.maxLength(500)]);
  ngOnInit(): void { this.carregar(); }
  carregar(pp = 1, pc = 1, pe = 1): void {
    if(this.carregando() || this.salvando()) return;
    this.carregando.set(true); this.erro.set('');
    forkJoin({ detalhe: this.api.detalhe(this.unidade(), this.id()), periodos: this.api.periodos(this.unidade(), this.id(), pp), consumos: this.api.consumos(this.unidade(), this.id(), pc), eventos: this.api.eventos(this.unidade(), this.id(), pe) }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({ next: r => { this.dados.set(r.detalhe); this.periodos.set(r.periodos); this.consumos.set(r.consumos); this.eventos.set(r.eventos); this.pagamento.controls.valor.setValue(r.detalhe.assinatura.precoCentavos / 100); }, error: e => this.erro.set(erroPlanos(e)) });
  }
  private escrever<T>(pedido: Observable<T>, mensagem: string): void {
    if(this.salvando() || this.carregando()) return;
    this.salvando.set(true); this.ocupado.emit(true); this.erro.set('');
    pedido.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.salvando.set(false); this.ocupado.emit(false); })).subscribe({ next: () => { this.tentativa = null; this.salvando.set(false); this.sucesso.set(mensagem); this.carregar(); this.alterada.emit(); }, error: e => this.erro.set(erroPlanos(e)) });
  }
  private referencia(chave: string) {
    if(this.tentativa?.chave !== chave) this.tentativa = { chave, referencia: crypto.randomUUID(), dataPagamento: new Date().toISOString() };
    return this.tentativa;
  }
  async pagar(): Promise<void> {
    const d = this.dados(); if(!d || !this.gestor() || this.pagamento.invalid || this.salvando()) return;
    if(!await this.confirmacao.pedir('Confirmar o recebimento presencial integral e liberar este período? Esta ação registra um pagamento manual.', 'Confirmar pagamento', 'Registrar pagamento')) return;
    const v = this.pagamento.getRawValue(), dados = { valorCentavos: Math.round(v.valor * 100), metodo: v.metodo, inicio: d.proximoInicio, revisao: d.assinatura.revisao };
    const r = this.referencia(JSON.stringify(dados));
    this.escrever(this.api.pagar(this.unidade(), this.id(), { ...dados, referencia: r.referencia, dataPagamento: r.dataPagamento }), 'Pagamento confirmado e período liberado.');
  }
  async alterar(acao: string): Promise<void> {
    const d = this.dados(); if(!d || !this.gestor() || this.salvando()) return;
    if(this.justificativa.invalid) { this.erro.set('Informe uma justificativa de 5 a 500 caracteres.'); return; }
    if(!await this.confirmacao.pedir(`Confirmar ação: ${acao}?`, 'Alterar assinatura', 'Confirmar alteração')) return;
    const dados = { acao, justificativa: this.justificativa.value, revisao: d.assinatura.revisao };
    this.escrever(this.api.alterar(this.unidade(), this.id(), { ...dados, referencia: this.referencia(JSON.stringify(dados)).referencia }), 'Assinatura atualizada.');
  }
  async cancelar(): Promise<void> {
    if(this.salvando() || !await this.confirmacao.pedir('Enviar pedido de cancelamento à barbearia?', 'Solicitar cancelamento', 'Enviar pedido')) return;
    this.escrever(this.api.cancelar(this.unidade(), this.id()), 'Cancelamento solicitado. Aguarde a confirmação da barbearia.');
  }
}
