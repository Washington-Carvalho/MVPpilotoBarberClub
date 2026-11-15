import { CurrencyPipe } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Servico, ServicoPayload } from '../../models/servico.model';
import { ServicoService } from '../../services/servico.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';

@Component({
  selector: 'app-servicos-page',
  imports: [ReactiveFormsModule, CurrencyPipe, RouterLink, RouterLinkActive],
  templateUrl: './servicos.page.html',
  styleUrl: '../../shared/admin-page.scss',
})
export class ServicosPage implements OnInit {
  readonly servicos = signal<Servico[]>([]);
  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly formularioAberto = signal(false);
  readonly editandoId = signal<string | null>(null);
  readonly mensagem = signal('');
  readonly erro = signal('');
  readonly busca = signal('');
  readonly filtroStatus = signal('todos');
  readonly pagina = signal(1);
  readonly porPagina = 6;
  readonly filtrados = computed(() => {
    const q = this.busca().toLocaleLowerCase('pt-BR').trim();
    return this.servicos().filter(
      (x) =>
        (!q || `${x.nome} ${x.descricao ?? ''}`.toLocaleLowerCase('pt-BR').includes(q)) &&
        (this.filtroStatus() === 'todos' || x.ativo === (this.filtroStatus() === 'ativos')),
    );
  });
  readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.filtrados().length / this.porPagina)),
  );
  readonly paginados = computed(() =>
    this.filtrados().slice((this.pagina() - 1) * this.porPagina, this.pagina() * this.porPagina),
  );
  readonly form;

  constructor(
    private readonly fb: FormBuilder,
    private readonly api: ServicoService,
    private readonly confirmacao: ConfirmacaoService,
  ) {
    this.form = this.fb.nonNullable.group({
      nome: ['', [Validators.required, Validators.maxLength(100)]],
      descricao: ['', Validators.maxLength(500)],
      preco: [0, [Validators.required, Validators.min(0.01)]],
      duracao: [30, [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)]],
      ativo: [true],
    });
  }

  ngOnInit(): void {
    this.carregar();
  }

  carregar(): void {
    this.carregando.set(true);
    this.erro.set('');
    this.api
      .listar()
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: (dados) => this.servicos.set(dados),
        error: () =>
          this.erro.set(
            'Não foi possível carregar os serviços. Verifique se a API está disponível.',
          ),
      });
  }

  novo(): void {
    this.editandoId.set(null);
    this.form.reset({ nome: '', descricao: '', preco: 0, duracao: 30, ativo: true });
    this.formularioAberto.set(true);
    this.limparMensagens();
  }

  editar(servico: Servico): void {
    this.editandoId.set(servico._id);
    this.form.setValue({
      nome: servico.nome,
      descricao: servico.descricao ?? '',
      preco: servico.preco,
      duracao: servico.duracao,
      ativo: servico.ativo,
    });
    this.formularioAberto.set(true);
    this.limparMensagens();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  cancelar(): void {
    this.formularioAberto.set(false);
    this.editandoId.set(null);
  }

  salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const valor = this.form.getRawValue();
    const dados: ServicoPayload = {
      nome: valor.nome.trim(),
      descricao: valor.descricao.trim(),
      preco: Number(valor.preco),
      duracao: Number(valor.duracao),
      ativo: valor.ativo,
    };
    const id = this.editandoId();
    const requisicao = id ? this.api.atualizar(id, dados) : this.api.criar(dados);
    this.salvando.set(true);
    this.limparMensagens();
    requisicao.pipe(finalize(() => this.salvando.set(false))).subscribe({
      next: () => {
        this.mensagem.set(
          id ? 'Serviço atualizado com sucesso.' : 'Serviço cadastrado com sucesso.',
        );
        this.formularioAberto.set(false);
        this.editandoId.set(null);
        this.carregar();
      },
      error: (resposta) => this.erro.set(this.extrairErro(resposta)),
    });
  }

  async excluir(servico: Servico): Promise<void> {
    if (!await this.confirmacao.pedir(`O serviço “${servico.nome}” será removido permanentemente.`)) return;
    this.limparMensagens();
    this.api.excluir(servico._id).subscribe({
      next: () => {
        this.servicos.update((itens) => itens.filter((item) => item._id !== servico._id));
        this.mensagem.set('Serviço excluído com sucesso.');
      },
      error: (resposta) => this.erro.set(this.extrairErro(resposta)),
    });
  }

  campoInvalido(campo: keyof typeof this.form.controls): boolean {
    const controle = this.form.controls[campo];
    return controle.invalid && (controle.touched || controle.dirty);
  }
  filtrarBusca(valor: string): void {
    this.busca.set(valor);
    this.pagina.set(1);
  }
  filtrarStatus(valor: string): void {
    this.filtroStatus.set(valor);
    this.pagina.set(1);
  }
  mudarPagina(delta: number): void {
    this.pagina.set(Math.min(this.totalPaginas(), Math.max(1, this.pagina() + delta)));
  }

  private limparMensagens(): void {
    this.mensagem.set('');
    this.erro.set('');
  }
  private extrairErro(resposta: any): string {
    return (
      resposta?.error?.erros?.join(' ') ||
      resposta?.error?.mensagem ||
      'Não foi possível concluir a operação.'
    );
  }
}
