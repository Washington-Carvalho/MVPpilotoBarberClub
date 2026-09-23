import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, distinctUntilChanged, finalize, map } from 'rxjs';
import { Agendamento } from '../../models/agendamento.model';
import { BarbeariaPublica } from '../../models/catalogo.model';
import { enderecoVazio } from '../../models/endereco.model';
import { AuthService } from '../../services/auth.service';
import { AbaCliente, AreaCliente, PortalService } from '../../services/portal.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { coordenadasValidas, enderecoBarbearia, pesquisarBarbearias, resumoExpediente } from '../../utils/localizacao';

@Component({ selector: 'app-cliente-portal', imports: [CurrencyPipe, DatePipe, DecimalPipe, ReactiveFormsModule], templateUrl: './cliente-portal.page.html', styleUrl: './cliente-portal.page.scss' })
export class ClientePortalPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private requisicao?: Subscription;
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
  readonly historico = computed(() => this.dados()?.agendamentos.filter(x => new Date(x.dataHora) <= new Date() || ['concluido', 'cancelado'].includes(x.status)) ?? []);

  constructor(fb: FormBuilder, private api: PortalService, private confirmacao: ConfirmacaoService, readonly auth: AuthService, private router: Router, private route: ActivatedRoute) {
    this.form = fb.nonNullable.group({ servico: ['', Validators.required], barbeiro: ['', Validators.required], data: ['', Validators.required], dataHora: ['', Validators.required], observacoes: ['', Validators.maxLength(500)] });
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
    this.destroyRef.onDestroy(() => this.requisicao?.unsubscribe());
  }

  ngOnInit(): void {
    this.route.queryParamMap.pipe(
      map(params => { const valor = params.get('aba'); return (['inicio', 'agenda', 'agendar', 'perfil'].includes(valor ?? '') ? valor : 'inicio') as AbaCliente; }),
      distinctUntilChanged(), takeUntilDestroyed(this.destroyRef)
    ).subscribe(aba => {
      this.aba.set(aba);
      this.carregar();
      if (aba === 'inicio' && !this.catalogoCarregado) this.carregarCatalogo();
    });
  }

  navegar(aba: AbaCliente): void {
    void this.router.navigate([], { relativeTo: this.route, queryParams: { aba }, queryParamsHandling: 'merge' });
  }

  carregar(): void {
    this.requisicao?.unsubscribe();
    this.carregando.set(true);
    this.erro.set('');
    this.requisicao = this.api.cliente(this.aba()).pipe(finalize(() => this.carregando.set(false))).subscribe({
      next: d => {
        this.dados.set(d);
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
      next: resultado => { this.unidades.set(resultado.barbearias); this.catalogoCarregado = true; },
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

  abrirAgendamento(a?: Agendamento): void {
    this.form.reset({ servico: a?.servico._id ?? '', barbeiro: a?.barbeiro._id ?? '', data: '', dataHora: '', observacoes: '' });
    this.horarios.set([]); this.passo.set(1); this.navegar('agendar');
  }
  buscarHorarios(): void {
    const { barbeiro, servico, data } = this.form.getRawValue();
    if (!barbeiro || !servico || !data) return;
    this.api.horarios(barbeiro, servico, data).subscribe({ next: x => { this.horarios.set(x); this.form.controls.dataHora.setValue(''); this.passo.set(4); }, error: (e: unknown) => this.erro.set(this.mensagemErro(e, 'Não foi possível consultar os horários.')) });
  }
  confirmar(): void {
    if (this.form.invalid || this.salvando()) return;
    this.salvando.set(true);
    const v = this.form.getRawValue();
    this.api.agendar({ barbeiro: v.barbeiro, servico: v.servico, dataHora: v.dataHora, observacoes: v.observacoes }).pipe(finalize(() => this.salvando.set(false))).subscribe({
      next: () => { this.sucesso.set('Agendamento confirmado.'); this.navegar('agenda'); },
      error: (e: unknown) => this.erro.set(this.mensagemErro(e, 'Não foi possível agendar.'))
    });
  }
  async cancelar(x: Agendamento): Promise<void> {
    if (!await this.confirmacao.pedir(`Cancelar o atendimento de ${x.servico.nome}?`, 'Cancelar agendamento')) return;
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
  barbeiroSelecionado() { return this.dados()?.barbeiros.find(x => x._id === this.form.controls.barbeiro.value); }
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
