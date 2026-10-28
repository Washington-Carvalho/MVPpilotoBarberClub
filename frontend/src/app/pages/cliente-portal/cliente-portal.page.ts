import { CurrencyPipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription, distinctUntilChanged, finalize, map } from 'rxjs';
import { Agendamento } from '../../models/agendamento.model';
import { BarbeariaPublica } from '../../models/catalogo.model';
import { enderecoVazio } from '../../models/endereco.model';
import { AuthService } from '../../services/auth.service';
import { AbaCliente, AreaCliente, PortalService, ProfissionalCatalogo } from '../../services/portal.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { coordenadasValidas, enderecoBarbearia, pesquisarBarbearias, resumoExpediente } from '../../utils/localizacao';
import { DataUnidadePipe } from '../../pipes/data-unidade.pipe';
import { HistoricoClienteComponent } from './historico-cliente.component';
import { CoberturaPlano, erroPlanos } from '../../services/assinaturas.service';

@Component({ selector: 'app-cliente-portal', imports: [RouterLink, CurrencyPipe, DataUnidadePipe, DecimalPipe, ReactiveFormsModule, HistoricoClienteComponent], templateUrl: './cliente-portal.page.html', styleUrl: './cliente-portal.page.scss' })
export class ClientePortalPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private requisicao?: Subscription;
  private requisicaoProfissionais?: Subscription;
  private requisicaoHorarios?: Subscription;
  private requisicaoRemarcacao?: Subscription;
  private requisicaoCobertura?: Subscription;
  readonly cobertura = signal<CoberturaPlano | null>(null);
  readonly usarAssinatura = signal(false);
  readonly carregandoCobertura = signal(false);
  readonly erroCobertura = signal('');
  private remarcacaoPendente = '';
  readonly remarcando = signal<Agendamento | null>(null);
  readonly carregandoRemarcacao = signal(false);
  readonly erroRemarcacao = signal('');
  readonly paginaAgenda = signal(1);
  private unidadeDaUrl = '';
  readonly unidadeAtual = signal('');
  readonly unidadeSelecionada = computed(() => this.unidades().find(u => u._id === this.unidadeAtual()));
  readonly profissionais = signal<ProfissionalCatalogo[]>([]);
  readonly carregandoProfissionais = signal(false);
  readonly erroProfissionais = signal('');
  readonly erroUnidade = signal('');
  readonly carregandoHorarios = signal(false);
  readonly consultouHorarios = signal(false);
  readonly erroHorarios = signal('');
  readonly dados = signal<AreaCliente | null>(null);
  readonly aba = signal<AbaCliente>('inicio');
  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly salvandoPerfil = signal(false);
  readonly erro = signal('');
  readonly sucesso = signal('');
  readonly horarios = signal<string[]>([]);
  readonly passo = signal(1);
  readonly unidades = signal<BarbeariaPublica[]>([]);
  readonly carregandoCatalogo = signal(false);
  readonly erroCatalogo = signal('');
  readonly busca = signal('');
  readonly copiando = signal<string | null>(null);
  private catalogoCarregado = false;
  readonly resultados = computed(() => pesquisarBarbearias(this.unidades(), this.busca(), this.dados()?.cliente.endereco));
  readonly temLocalizacao = computed(() => !!this.dados()?.cliente.endereco?.cidade?.trim() || coordenadasValidas(this.dados()?.cliente.endereco));
  readonly formatarEndereco = enderecoBarbearia;
  readonly expediente = resumoExpediente;
  readonly form;
  readonly perfilForm;
  readonly proximos = computed(() => [...(this.dados()?.agendamentos ?? [])].filter(x => new Date(x.dataHora) > new Date() && ['agendado', 'confirmado'].includes(x.status)).sort((a, b) => Date.parse(a.dataHora) - Date.parse(b.dataHora)));

  constructor(fb: FormBuilder, private api: PortalService, private confirmacao: ConfirmacaoService, readonly auth: AuthService, private router: Router, private route: ActivatedRoute) {
    this.form = fb.nonNullable.group({
      barbearia: ['', Validators.required],
      servico: [{ value: '', disabled: true }, Validators.required],
      barbeiro: [{ value: '', disabled: true }, Validators.required],
      data: [{ value: '', disabled: true }, Validators.required],
      dataHora: [{ value: '', disabled: true }, Validators.required],
      observacoes: ['', Validators.maxLength(500)]
    });
    this.perfilForm = fb.nonNullable.group({
      nome: ['', [Validators.required, Validators.maxLength(100)]], telefone: ['', [Validators.required, Validators.maxLength(20)]],
      endereco: fb.nonNullable.group({
        cep: ['', Validators.pattern(/^(\d{5}-?\d{3})?$/)], logradouro: ['', Validators.maxLength(200)], numero: ['', Validators.maxLength(20)],
        complemento: ['', Validators.maxLength(100)], bairro: ['', Validators.maxLength(100)], cidade: ['', Validators.maxLength(100)],
        estado: ['', Validators.pattern(/^([a-zA-Z]{2})?$/)],
        latitude: fb.control<number | null>(null, [Validators.min(-90), Validators.max(90)]),
        longitude: fb.control<number | null>(null, [Validators.min(-180), Validators.max(180)])
      })
    });
    this.destroyRef.onDestroy(() => { this.requisicao?.unsubscribe(); this.requisicaoProfissionais?.unsubscribe(); this.requisicaoHorarios?.unsubscribe(); this.requisicaoRemarcacao?.unsubscribe(); });
    this.form.controls.barbearia.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(id => {
      this.aplicarUnidade(id);
      void this.router.navigate([], { relativeTo: this.route, queryParams: { aba: 'agendar', barbearia: id || null }, queryParamsHandling: 'merge' });
    });
    this.form.controls.servico.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.patchValue({ barbeiro: '', data: '' }, { emitEvent: false });
      this.invalidarHorarios(); this.atualizarControles();
    });
    this.form.controls.barbeiro.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.form.controls.data.setValue('', { emitEvent: false });
      this.invalidarHorarios(); this.atualizarControles();
    });
    this.form.controls.data.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.buscarHorarios());
    this.form.controls.dataHora.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => { this.limparCobertura(); this.atualizarControles(); });
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(
      map(params => {
        const valor = params.get('aba');
        const aba = (['inicio', 'agenda', 'agendar', 'perfil', 'historico'].includes(valor ?? '') ? valor : 'inicio') as AbaCliente;
        return { aba, unidade: aba === 'agendar' ? (params.get('barbearia') ?? '').toLowerCase() : '', remarcar: aba === 'agendar' ? params.get('remarcar') ?? '' : '' };
      }),
      distinctUntilChanged((a, b) => a.aba === b.aba && a.unidade === b.unidade && a.remarcar === b.remarcar), takeUntilDestroyed(this.destroyRef)
    ).subscribe(({ aba, unidade, remarcar }) => {
      const mudouAba = aba !== this.aba() || !this.dados();
      this.aba.set(aba);
      this.unidadeDaUrl = unidade;
      if (mudouAba) this.paginaAgenda.set(1);
      if (remarcar && this.remarcando()?._id !== remarcar && this.remarcacaoPendente !== remarcar) this.carregarRemarcacao(remarcar);
      if (!remarcar) { this.requisicaoRemarcacao?.unsubscribe(); this.remarcacaoPendente = ''; this.remarcando.set(null); this.erroRemarcacao.set(''); }
      if (mudouAba) this.carregar();
      if ((aba === 'inicio' || aba === 'agendar') && !this.catalogoCarregado) this.carregarCatalogo();
      if (aba === 'agendar' && this.catalogoCarregado) this.aplicarUnidade(unidade);
      if (aba !== 'agendar') { this.requisicaoProfissionais?.unsubscribe(); this.invalidarHorarios(); this.unidadeAtual.set(''); this.profissionais.set([]); }
    });
  }

  navegar(aba: AbaCliente): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { aba, barbearia: aba === 'agendar' ? this.unidadeAtual() || null : null, remarcar: aba === 'agendar' ? this.remarcando()?._id ?? null : null }, queryParamsHandling: 'merge' });
  }
  carregar(): void {
    this.requisicao?.unsubscribe();
    this.carregando.set(true);
    this.erro.set('');
    const consulta = this.paginaAgenda() > 1 ? this.api.cliente(this.aba(), this.paginaAgenda()) : this.api.cliente(this.aba());
    this.requisicao = consulta.pipe(finalize(() => this.carregando.set(false))).subscribe({
      next: d => {
        this.dados.set(d);
        if (this.aba() === 'agendar' && !d.servicos.some(servico => servico._id === this.form.controls.servico.value)) this.form.controls.servico.setValue('', { emitEvent: false });
        this.atualizarControles();
        this.perfilForm.reset({ nome: d.cliente.nome, telefone: d.cliente.telefone, endereco: { ...enderecoVazio(), ...d.cliente.endereco } });
      },
      error: (e: unknown) => { this.dados.set(null); this.erro.set(this.mensagemErro(e, 'Não foi possível carregar sua área.')); }
    });
  }

  carregarCatalogo(): void {
    if (this.carregandoCatalogo()) return;
    this.carregandoCatalogo.set(true);
    this.erroCatalogo.set('');
    this.api.catalogo().pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregandoCatalogo.set(false))).subscribe({
      next: resultado => {
        this.unidades.set(resultado.barbearias); this.catalogoCarregado = true;
        if (this.aba() === 'agendar') this.aplicarUnidade(this.unidadeDaUrl);
      },
      error: (e: unknown) => this.erroCatalogo.set(this.mensagemErro(e, 'Não foi possível carregar as barbearias.'))
    });
  }

  async copiarEndereco(unidade: BarbeariaPublica): Promise<void> {
    this.erro.set(''); this.sucesso.set(''); this.copiando.set(unidade._id);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard indisponível');
      await navigator.clipboard.writeText(enderecoBarbearia(unidade));
      this.sucesso.set('Endereço copiado.');
    } catch { this.erro.set('Não foi possível copiar. Selecione o endereço exibido e copie manualmente.'); }
    finally { this.copiando.set(null); }
  }

  agendarNaUnidade(unidade: BarbeariaPublica): void {
    this.abrirAgendamento(undefined, unidade._id);
  }

  abrirAgendamento(a?: Agendamento, unidade = a?.barbearia?._id ?? '', remarcacao = false): void {
    this.erro.set(''); this.sucesso.set(''); this.erroRemarcacao.set('');
    this.remarcando.set(remarcacao && a ? a : null);
    this.form.reset({ barbearia: '', servico: a?.servico?._id ?? '', barbeiro: '', data: '', dataHora: '', observacoes: remarcacao ? a?.observacoes ?? '' : '' }, { emitEvent: false });
    this.unidadeAtual.set(''); this.invalidarHorarios(); this.atualizarControles();
    void this.router.navigate([], { relativeTo: this.route, queryParams: { aba: 'agendar', barbearia: unidade || null, remarcar: this.remarcando()?._id ?? null }, queryParamsHandling: 'merge' });
  }

  iniciarRemarcacao(a: Agendamento): void { this.abrirAgendamento(a, a.barbearia?._id ?? '', true); }
  cancelarRemarcacao(): void {
    if (this.salvando()) return;
    this.requisicaoRemarcacao?.unsubscribe(); this.remarcacaoPendente = '';
    this.remarcando.set(null); this.erroRemarcacao.set(''); this.invalidarHorarios();
    this.form.reset({}, { emitEvent: false }); this.navegar('agenda');
  }
  mudarPaginaAgenda(pagina: number): void { this.paginaAgenda.set(pagina); this.carregar(); }
  private carregarRemarcacao(id: string): void {
    this.requisicaoRemarcacao?.unsubscribe(); this.remarcando.set(null); this.erroRemarcacao.set('');
    this.invalidarHorarios(); this.form.patchValue({ barbeiro: '', data: '' }, { emitEvent: false });
    if (!/^[a-f0-9]{24}$/i.test(id)) { this.erroRemarcacao.set('Agendamento inválido. Retorne à Agenda.'); return; }
    this.carregandoRemarcacao.set(true);
    this.remarcacaoPendente = id;
    this.requisicaoRemarcacao = this.api.agendamento(id).pipe(finalize(() => { this.carregandoRemarcacao.set(false); this.remarcacaoPendente = ''; })).subscribe({
      next: a => {
        this.remarcando.set(a);
        this.form.patchValue({ servico: a.servico?._id ?? '', observacoes: a.observacoes ?? '' }, { emitEvent: false });
        this.atualizarControles();
      },
      error: (e: unknown) => this.erroRemarcacao.set(this.mensagemErro(e, 'Não foi possível carregar o agendamento. Retorne à Agenda.'))
    });
  }

  aplicarUnidade(id: string): void {
    const unidade = /^[a-f0-9]{24}$/i.test(id) ? this.unidades().find(u => u._id === id.toLowerCase()) : undefined;
    if (id && !unidade) {
      this.erroUnidade.set('Barbearia não encontrada ou indisponível. Selecione outra unidade.');
      void this.router.navigate([], { relativeTo: this.route, queryParams: { barbearia: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    const novoId = unidade?._id ?? '';
    if (novoId && novoId === this.unidadeAtual()) return;
    this.requisicaoProfissionais?.unsubscribe();
    this.unidadeAtual.set(novoId);
    this.form.patchValue({ barbearia: novoId, barbeiro: '', data: '' }, { emitEvent: false });
    this.profissionais.set([]); this.erroProfissionais.set('');
    this.invalidarHorarios();
    if (unidade) this.erroUnidade.set('');
    this.atualizarControles();
    if (unidade) this.carregarProfissionais();
  }

  carregarProfissionais(): void {
    const unidade = this.unidadeAtual();
    if (!unidade) return;
    this.requisicaoProfissionais?.unsubscribe();
    this.profissionais.set([]);
    this.form.patchValue({ barbeiro: '', data: '' }, { emitEvent: false });
    this.invalidarHorarios(); this.erroProfissionais.set(''); this.carregandoProfissionais.set(true); this.atualizarControles();
    this.requisicaoProfissionais = this.api.profissionais(unidade).pipe(finalize(() => this.carregandoProfissionais.set(false))).subscribe({
      next: profissionais => { this.profissionais.set(profissionais); this.atualizarControles(); },
      error: (e: unknown) => { this.erroProfissionais.set(this.mensagemErro(e, 'Não foi possível carregar os profissionais.')); this.atualizarControles(); }
    });
  }

  private invalidarHorarios(): void {
    this.limparCobertura();
    this.requisicaoHorarios?.unsubscribe();
    this.horarios.set([]); this.form.controls.dataHora.setValue('', { emitEvent: false });
    this.consultouHorarios.set(false); this.erroHorarios.set(''); this.carregandoHorarios.set(false);
  }

  atualizarControles(): void {
    const unidade = !!this.unidadeSelecionada();
    const servico = unidade && !!this.servicoSelecionado();
    const barbeiro = servico && !!this.barbeiroSelecionado();
    const controles = this.form.controls;
    for (const [controle, habilitado] of [
      [controles.servico, unidade], [controles.barbeiro, servico && this.profissionais().length > 0],
      [controles.data, barbeiro], [controles.dataHora, barbeiro && this.horarios().length > 0]
    ] as const) {
      if (habilitado) controle.enable({ emitEvent: false }); else controle.disable({ emitEvent: false });
    }
    this.passo.set(!unidade ? 1 : !servico ? 2 : !barbeiro ? 3 : !controles.data.value ? 4 : !controles.dataHora.value ? 5 : 6);
  }

  buscarHorarios(): void {
    this.invalidarHorarios(); this.atualizarControles();
    const { barbearia, barbeiro, servico, data } = this.form.getRawValue();
    if (this.carregandoRemarcacao() || this.erroRemarcacao() || !this.unidadeSelecionada() || !this.barbeiroSelecionado() || !servico || !data) return;
    this.carregandoHorarios.set(true);
    const id = this.remarcando()?._id;
    const consulta = id ? this.api.horarios(barbearia, barbeiro, servico, data, id) : this.api.horarios(barbearia, barbeiro, servico, data);
    this.requisicaoHorarios = consulta.pipe(finalize(() => this.carregandoHorarios.set(false))).subscribe({
      next: x => { this.horarios.set(x); this.consultouHorarios.set(true); this.atualizarControles(); },
      error: (e: unknown) => this.erroHorarios.set(this.mensagemErro(e, 'Não foi possível consultar os horários.'))
    });
  }

  podeConfirmar(): boolean {
    return this.form.valid && !!this.unidadeSelecionada() && !!this.servicoSelecionado() && !!this.barbeiroSelecionado()
      && !!this.form.controls.data.value && this.horarios().includes(this.form.controls.dataHora.value)
      && !this.carregandoCobertura() && !this.carregandoHorarios() && !this.carregandoProfissionais() && !this.carregandoRemarcacao() && !this.erroRemarcacao() && !this.salvando();
  }

  private limparCobertura(): void {
    this.requisicaoCobertura?.unsubscribe(); this.cobertura.set(null); this.usarAssinatura.set(false); this.erroCobertura.set(''); this.carregandoCobertura.set(false);
  }
  consultarCobertura(): void {
    if(this.carregandoCobertura() || !this.form.controls.dataHora.value) return;
    const v = this.form.getRawValue(); this.carregandoCobertura.set(true); this.erroCobertura.set('');
    this.requisicaoCobertura = this.api.cobertura(v.barbearia, v.servico, v.dataHora).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.carregandoCobertura.set(false))).subscribe({ next: r => this.cobertura.set(r), error: e => this.erroCobertura.set(erroPlanos(e)) });
  }

  confirmar(): void {
    if (!this.podeConfirmar()) return;
    this.salvando.set(true);
    this.erro.set(''); this.sucesso.set('');
    const v = this.form.getRawValue();
    const assinatura = this.usarAssinatura() ? this.cobertura()?.cobertura?.assinatura : undefined;
    const payload = { barbearia: v.barbearia, barbeiro: v.barbeiro, servico: v.servico, dataHora: v.dataHora, observacoes: v.observacoes, ...(assinatura ? { assinatura } : {}) };
    const atual = this.remarcando();
    const consulta = atual ? this.api.remarcar(atual._id, { ...payload, versao: atual.updatedAt }) : this.api.agendar(payload);
    consulta.pipe(finalize(() => this.salvando.set(false))).subscribe({
      next: () => { this.sucesso.set(atual ? 'Remarcação concluída.' : 'Agendamento confirmado.'); this.navegar('agenda'); },
      error: (e: unknown) => {
        this.erro.set(this.mensagemErro(e, atual ? 'Não foi possível confirmar a remarcação. Recarregue a Agenda antes de tentar novamente.' : 'Não foi possível agendar.'));
        if (e instanceof HttpErrorResponse && [409, 422].includes(e.status)) this.buscarHorarios();
      }
    });
  }
  async cancelar(x: Agendamento): Promise<void> {
    if (!await this.confirmacao.pedir(`Cancelar o atendimento de ${x.servico?.nome || 'serviço não disponível'}? O histórico permanecerá registrado.`, 'Cancelar agendamento', 'Confirmar cancelamento')) return;
    this.api.cancelar(x._id).subscribe({ next: () => { this.sucesso.set('Agendamento cancelado.'); this.carregar(); }, error: (e: unknown) => this.erro.set(this.mensagemErro(e, 'Não foi possível cancelar.')) });
  }
  favoritar(): void {
    this.api.favorito().subscribe({ next: r => this.dados.update(d => d ? { ...d, cliente: { ...d.cliente, favorita: r.favorita } } : d), error: (e: unknown) => this.erro.set(this.mensagemErro(e, 'Não foi possível salvar sua preferência.')) });
  }
  salvarPerfil(): void {
    if (this.salvandoPerfil()) return;
    this.erro.set(''); this.sucesso.set(''); this.perfilForm.markAllAsTouched();
    if (this.perfilForm.invalid) { this.erro.set('Revise o nome, telefone e os formatos dos campos de endereço.'); return; }
    const valor = this.perfilForm.getRawValue();
    if ((valor.endereco.latitude === null) !== (valor.endereco.longitude === null)) { this.erro.set('Informe as duas coordenadas ou deixe ambas vazias.'); return; }
    this.salvandoPerfil.set(true);
    this.api.atualizarPerfil(valor).pipe(finalize(() => this.salvandoPerfil.set(false))).subscribe({
      next: cliente => {
        this.dados.update(d => d ? { ...d, cliente } : d);
        this.perfilForm.reset({ nome: cliente.nome, telefone: cliente.telefone, endereco: { ...enderecoVazio(), ...cliente.endereco } });
        this.sucesso.set('Perfil atualizado.');
      }, error: (e: unknown) => this.erro.set(this.mensagemErro(e, 'Não foi possível atualizar.'))
    });
  }
  servicoSelecionado() { return this.dados()?.servicos.find(x => x._id === this.form.controls.servico.value); }
  barbeiroSelecionado() { return this.profissionais().find(x => x._id === this.form.controls.barbeiro.value && x.barbearia === this.unidadeAtual()); }
  private mensagemErro(e: unknown, fallback: string): string {
    if (e instanceof HttpErrorResponse) {
      const corpo: unknown = e.error;
      if (corpo && typeof corpo === 'object') {
        if ('erros' in corpo && Array.isArray(corpo.erros) && corpo.erros.every(x => typeof x === 'string')) return corpo.erros.join(' ');
        if ('mensagem' in corpo && typeof corpo.mensagem === 'string') return corpo.mensagem;
      }
    }
    return fallback;
  }
}
