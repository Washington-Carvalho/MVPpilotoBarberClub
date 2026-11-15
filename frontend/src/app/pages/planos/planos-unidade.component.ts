import { RotuloApresentacaoPipe } from '../../shared/rotulo-apresentacao.pipe';
import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Observable, finalize, forkJoin } from 'rxjs';
import { AssinaturasService, AssinaturaCliente, PaginaPlanos, PlanoServico, ServicoDoPlano, PendenciaPlano, erroPlanos } from '../../services/assinaturas.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { AssinaturaDetalheComponent } from './assinatura-detalhe.component';

@Component({ selector: 'app-planos-unidade', imports: [RotuloApresentacaoPipe, CurrencyPipe, ReactiveFormsModule, AssinaturaDetalheComponent], templateUrl: './planos-unidade.component.html', styleUrl: './planos.scss' })
export class PlanosUnidadeComponent implements OnInit {
  readonly unidade = input.required<string>(); readonly gestor = input(false); readonly ocupado = output<boolean>();
  private readonly api = inject(AssinaturasService); private readonly destroyRef = inject(DestroyRef); private readonly confirmacao = inject(ConfirmacaoService); private readonly fb = inject(FormBuilder);
  readonly planos = signal<PaginaPlanos<PlanoServico>>({ itens: [], pagina: 1, temProxima: false });
  readonly assinaturas = signal<PaginaPlanos<AssinaturaCliente>>({ itens: [], pagina: 1, temProxima: false });
  readonly servicos = signal<ServicoDoPlano[]>([]); readonly paginaServicos = signal(0); readonly maisServicos = signal(false);
  readonly carregandoServicos = signal(false);
  readonly pendencias = signal<PaginaPlanos<PendenciaPlano>>({ itens: [], pagina: 1, temProxima: false });
  readonly carregando = signal(false); readonly salvando = signal(false); readonly erro = signal(''); readonly sucesso = signal(''); readonly selecionada = signal(''); readonly editando = signal(''); readonly detalheOcupado = signal(false);
  private referencias = new Map<string, string>();
  readonly form = this.fb.nonNullable.group({ nome: ['', [Validators.required, Validators.maxLength(100)]], descricao: ['', Validators.maxLength(500)], preco: [0, [Validators.required, Validators.min(.01)]], ativo: [true], versao: [0] });
  readonly beneficios = signal<{ servico: string; quantidade: number; nome: string }[]>([]);
  ngOnInit(): void { this.carregar(); if(this.gestor()) { this.carregarServicos(); this.carregarPendencias(); } }
  carregar(paginaPlanos = 1, paginaAssinaturas = 1): void {
    if(this.carregando() || this.salvando()) return;
    this.carregando.set(true); this.erro.set('');
    forkJoin({ planos: this.api.planos(this.unidade(), paginaPlanos), assinaturas: this.api.assinaturas(this.unidade(), paginaAssinaturas) }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregando.set(false))).subscribe({ next: r => { this.planos.set(r.planos); this.assinaturas.set(r.assinaturas); }, error: e => this.erro.set(erroPlanos(e)) });
  }
  carregarServicos(): void {
    if(this.carregandoServicos()) return;
    this.carregandoServicos.set(true);
    this.api.servicos(this.unidade(), this.paginaServicos() + 1).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregandoServicos.set(false))).subscribe({ next: r => { this.servicos.update(s => [...s, ...r.itens.filter(i => !s.some(a => a._id === i._id))]); this.paginaServicos.set(r.pagina); this.maisServicos.set(r.temProxima); }, error: e => this.erro.set(erroPlanos(e)) });
  }
  carregarPendencias(pagina = 1): void {
    this.api.pendencias(this.unidade(), pagina).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({ next: r => this.pendencias.set(r), error: e => this.erro.set(erroPlanos(e)) });
  }
  escrever<T>(pedido: Observable<T>, mensagem: string, depois?: () => void): void {
    if(this.salvando() || this.detalheOcupado()) return;
    this.salvando.set(true); this.ocupado.emit(true); this.erro.set(''); this.sucesso.set('');
    pedido.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.salvando.set(false); this.ocupado.emit(false); })).subscribe({ next: () => { this.salvando.set(false); this.sucesso.set(mensagem); depois?.(); this.carregar(); }, error: e => this.erro.set(erroPlanos(e)) });
  }
  async solicitar(p: PlanoServico): Promise<void> {
    if(this.salvando() || !await this.confirmacao.pedir(`Solicitar ${p.nome}? A assinatura depende da confirmação do pagamento pela barbearia.`, 'Solicitar assinatura', 'Enviar solicitação')) return;
    const chave = `${p.plano}:${p.versao}`;
    if(!this.referencias.has(chave)) this.referencias.set(chave, crypto.randomUUID());
    this.escrever(this.api.solicitar(this.unidade(), p, this.referencias.get(chave)!), 'Solicitação registrada. Aguarde a confirmação da barbearia.');
  }
  editar(p?: PlanoServico): void {
    this.editando.set(p?.plano ?? ''); this.form.reset({ nome: p?.nome ?? '', descricao: p?.descricao ?? '', preco: (p?.precoCentavos ?? 0) / 100, ativo: p?.ativo ?? true, versao: p?.versao ?? 0 });
    this.beneficios.set(p?.beneficios.map(b => ({ ...b })) ?? []);
  }
  adicionar(servico: string, quantidade: string): void {
    const s = this.servicos().find(s => s._id === servico && s.vinculado), n = Number(quantidade);
    if(!s || !Number.isInteger(n) || n < 1 || n > 100 || this.beneficios().some(b => b.servico === servico)) { this.erro.set('Selecione um serviço vinculado e quantidade de 1 a 100, sem repetir.'); return; }
    this.beneficios.update(b => [...b, { servico, nome: s.nome, quantidade: n }]);
  }
  remover(servico: string): void { this.beneficios.update(b => b.filter(i => i.servico !== servico)); }
  vincular(s: ServicoDoPlano): void { this.escrever(this.api.vincular(this.unidade(), s._id), 'Serviço vinculado à unidade.', () => this.servicos.update(lista => lista.map(i => i._id === s._id ? { ...i, vinculado: true } : i))); }
  salvar(): void {
    if(this.form.invalid || !this.beneficios().length) { this.erro.set('Preencha nome, preço e pelo menos um benefício.'); return; }
    const v = this.form.getRawValue();
    this.escrever(this.api.salvar(this.unidade(), { nome: v.nome, descricao: v.descricao, precoCentavos: Math.round(v.preco * 100), ativo: v.ativo, versao: v.versao, beneficios: this.beneficios().map(({ servico, quantidade }) => ({ servico, quantidade })) }, this.editando()), 'Nova versão do plano salva. Contratos anteriores foram preservados.', () => this.editar());
  }
  recuperar(): void { this.escrever(this.api.recuperar(this.unidade()), 'Recuperação executada. Consulte as pendências restantes.', () => this.carregarPendencias()); }
  async resolver(p: PendenciaPlano, justificativa: string): Promise<void> {
    if(justificativa.trim().length < 5) { this.erro.set('Informe justificativa de pelo menos 5 caracteres.'); return; }
    if(!await this.confirmacao.pedir('Tratar este atendimento como avulso, sem consumir o plano? Não será realizada cobrança; a fidelidade seguirá a regra de atendimentos avulsos.', 'Resolver divergência', 'Confirmar como avulso')) return;
    this.escrever(this.api.resolver(this.unidade(), p._id, justificativa), 'Divergência resolvida como avulso, sem cobrança automática.', () => this.carregarPendencias());
  }
  nomeCliente(a: AssinaturaCliente): string { return typeof a.cliente === 'object' ? a.cliente.nome : ''; }
}
