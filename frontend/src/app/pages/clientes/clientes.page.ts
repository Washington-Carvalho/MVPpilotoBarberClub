import { DialogoAcessivelDirective } from '../../components/dialogo-acessivel.directive';
import { RotuloApresentacaoPipe } from '../../shared/rotulo-apresentacao.pipe';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { finalize } from 'rxjs';
import { Cliente, ClientePayload } from '../../models/cliente.model';
import { ClienteService } from '../../services/cliente.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { AgendamentoService } from '../../services/agendamento.service';
import { Agendamento } from '../../models/agendamento.model';

@Component({
  selector: 'app-clientes-page',
  imports: [DialogoAcessivelDirective, RotuloApresentacaoPipe, ReactiveFormsModule, RouterLink, RouterLinkActive, DatePipe, CurrencyPipe],
  templateUrl: './clientes.page.html',
  styleUrl: '../../shared/admin-page.scss',
})
export class ClientesPage implements OnInit {
  readonly itens = signal<Cliente[]>([]);
  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly aberto = signal(false);
  readonly editandoId = signal<string | null>(null);
  readonly mensagem = signal('');
  readonly erro = signal('');
  readonly historicoCliente=signal<Cliente|null>(null);readonly agendamentos=signal<Agendamento[]>([]);readonly historico=computed(()=>this.agendamentos().filter(x=>x.cliente._id===this.historicoCliente()?._id).sort((a,b)=>new Date(b.dataHora).getTime()-new Date(a.dataHora).getTime()));readonly totalCliente=computed(()=>this.historico().filter(x=>x.status==='concluido').reduce((s,x)=>s+x.servico.preco,0));
  readonly busca = signal('');
  readonly filtroStatus = signal('todos');
  readonly pagina = signal(1);
  readonly porPagina = 6;
  readonly filtrados = computed(() => {
    const q = this.busca().toLocaleLowerCase('pt-BR').trim();
    return this.itens().filter(
      (x) =>
        (!q || `${x.nome} ${x.telefone} ${x.email}`.toLocaleLowerCase('pt-BR').includes(q)) &&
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
    private readonly api: ClienteService,
    private readonly confirmacao: ConfirmacaoService,
    private readonly agendaApi: AgendamentoService,
  ) {
    this.form = this.fb.nonNullable.group({
      nome: ['', [Validators.required, Validators.maxLength(100)]],
      telefone: ['', [Validators.required, Validators.maxLength(20)]],
      email: ['', [Validators.email, Validators.maxLength(150)]],
      observacoes: ['', Validators.maxLength(500)],
      ativo: [true],
    });
  }
  ngOnInit(): void {
    this.carregar();
    this.agendaApi.listar().subscribe(x=>this.agendamentos.set(x));
  }
  carregar(): void {
    this.carregando.set(true);
    this.api
      .listar()
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: (x) => this.itens.set(x),
        error: () => this.erro.set('Não foi possível carregar os clientes.'),
      });
  }
  novo(): void {
    this.editandoId.set(null);
    this.form.reset({ nome: '', telefone: '', email: '', observacoes: '', ativo: true });
    this.aberto.set(true);
    this.limpar();
  }
  editar(x: Cliente): void {
    this.editandoId.set(x._id);
    this.form.setValue({
      nome: x.nome,
      telefone: x.telefone,
      email: x.email,
      observacoes: x.observacoes,
      ativo: x.ativo,
    });
    this.aberto.set(true);
    this.limpar();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  cancelar(): void {
    this.aberto.set(false);
    this.editandoId.set(null);
  }
  salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    const dados: ClientePayload = {
      nome: v.nome.trim(),
      telefone: v.telefone.trim(),
      email: v.email.trim(),
      observacoes: v.observacoes.trim(),
      ativo: v.ativo,
    };
    const id = this.editandoId();
    this.salvando.set(true);
    (id ? this.api.atualizar(id, dados) : this.api.criar(dados))
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: () => {
          this.mensagem.set(id ? 'Cliente atualizado.' : 'Cliente cadastrado.');
          this.aberto.set(false);
          this.carregar();
        },
        error: (e) => this.erro.set(this.extrair(e)),
      });
  }
  async excluir(x: Cliente): Promise<void> {
    if (!await this.confirmacao.pedir(`O cliente “${x.nome}” será removido permanentemente.`)) return;
    this.api.excluir(x._id).subscribe({
      next: () => {
        this.itens.update((a) => a.filter((i) => i._id !== x._id));
        this.mensagem.set('Cliente excluído.');
      },
      error: (e) => this.erro.set(this.extrair(e)),
    });
  }
  invalido(c: keyof typeof this.form.controls): boolean {
    const x = this.form.controls[c];
    return x.invalid && (x.touched || x.dirty);
  }
  filtrarBusca(v: string): void {
    this.busca.set(v);
    this.pagina.set(1);
  }
  filtrarStatus(v: string): void {
    this.filtroStatus.set(v);
    this.pagina.set(1);
  }
  mudarPagina(d: number): void {
    this.pagina.set(Math.min(this.totalPaginas(), Math.max(1, this.pagina() + d)));
  }
  mascararTelefone(valor:string):void{const n=valor.replace(/\D/g,'').slice(0,11);const f=n.length>10?n.replace(/^(\d{2})(\d{5})(\d{0,4}).*/, '($1) $2-$3'):n.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, '($1) $2-$3');this.form.controls.telefone.setValue(f);}
  private limpar(): void {
    this.mensagem.set('');
    this.erro.set('');
  }
  private extrair(e: any): string {
    return (
      e?.error?.erros?.join(' ') || e?.error?.mensagem || 'Não foi possível concluir a operação.'
    );
  }
}
