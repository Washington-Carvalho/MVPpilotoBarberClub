import { DatePipe } from '@angular/common';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { forkJoin, finalize } from 'rxjs';
import { Agendamento, AgendamentoPayload, StatusAgendamento } from '../../models/agendamento.model';
import { Barbeiro } from '../../models/barbeiro.model';
import { Cliente } from '../../models/cliente.model';
import { Servico } from '../../models/servico.model';
import { AgendamentoService } from '../../services/agendamento.service';
import { BarbeiroService } from '../../services/barbeiro.service';
import { ClienteService } from '../../services/cliente.service';
import { ServicoService } from '../../services/servico.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';

@Component({
  selector: 'app-agendamentos-page',
  imports: [ReactiveFormsModule, RouterLink, RouterLinkActive, DatePipe],
  templateUrl: './agendamentos.page.html',
  styleUrl: '../servicos/servicos.page.scss',
})
export class AgendamentosPage implements OnInit {
  readonly itens = signal<Agendamento[]>([]);
  readonly clientes = signal<Cliente[]>([]);
  readonly barbeiros = signal<Barbeiro[]>([]);
  readonly servicos = signal<Servico[]>([]);
  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly aberto = signal(false);
  readonly editandoId = signal<string | null>(null);
  readonly mensagem = signal('');
  readonly erro = signal('');
  readonly busca=signal(''); readonly filtroStatus=signal('todos'); readonly filtroBarbeiro=signal('todos'); readonly pagina=signal(1); readonly porPagina=6;
  readonly filtrados=computed(()=>{const q=this.busca().toLocaleLowerCase('pt-BR').trim();return this.itens().filter(x=>(!q||`${x.cliente.nome} ${x.barbeiro.nome} ${x.servico.nome}`.toLocaleLowerCase('pt-BR').includes(q))&&(this.filtroStatus()==='todos'||x.status===this.filtroStatus())&&(this.filtroBarbeiro()==='todos'||x.barbeiro._id===this.filtroBarbeiro()));});
  readonly totalPaginas=computed(()=>Math.max(1,Math.ceil(this.filtrados().length/this.porPagina))); readonly paginados=computed(()=>this.filtrados().slice((this.pagina()-1)*this.porPagina,this.pagina()*this.porPagina));
  readonly status = [
    ['agendado', 'Agendado'],
    ['confirmado', 'Confirmado'],
    ['concluido', 'Concluído'],
    ['cancelado', 'Cancelado'],
  ] as const;
  readonly form;
  constructor(
    private readonly fb: FormBuilder,
    private readonly api: AgendamentoService,
    private readonly clienteApi: ClienteService,
    private readonly barbeiroApi: BarbeiroService,
    private readonly servicoApi: ServicoService,
    private readonly confirmacao: ConfirmacaoService,
  ) {
    this.form = this.fb.nonNullable.group({
      cliente: ['', Validators.required],
      barbeiro: ['', Validators.required],
      servico: ['', Validators.required],
      dataHora: ['', Validators.required],
      status: ['agendado' as StatusAgendamento, Validators.required],
      observacoes: ['', Validators.maxLength(500)],
    });
  }
  ngOnInit(): void {
    this.carregar();
  }
  carregar(): void {
    this.carregando.set(true);
    forkJoin({
      itens: this.api.listar(),
      clientes: this.clienteApi.listar(),
      barbeiros: this.barbeiroApi.listar(),
      servicos: this.servicoApi.listar(),
    })
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: (r) => {
          this.itens.set(r.itens);
          this.clientes.set(r.clientes.filter((x) => x.ativo));
          this.barbeiros.set(r.barbeiros.filter((x) => x.ativo));
          this.servicos.set(r.servicos.filter((x) => x.ativo));
        },
        error: () =>
          this.erro.set('Não foi possível carregar a agenda e os cadastros relacionados.'),
      });
  }
  novo(): void {
    this.editandoId.set(null);
    this.form.reset({
      cliente: '',
      barbeiro: '',
      servico: '',
      dataHora: '',
      status: 'agendado',
      observacoes: '',
    });
    this.aberto.set(true);
    this.limpar();
  }
  editar(x: Agendamento): void {
    this.editandoId.set(x._id);
    this.form.setValue({
      cliente: x.cliente._id,
      barbeiro: x.barbeiro._id,
      servico: x.servico._id,
      dataHora: this.paraInput(x.dataHora),
      status: x.status,
      observacoes: x.observacoes,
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
    const d: AgendamentoPayload = {
      cliente: v.cliente,
      barbeiro: v.barbeiro,
      servico: v.servico,
      dataHora: new Date(v.dataHora).toISOString(),
      status: v.status,
      observacoes: v.observacoes.trim(),
    };
    const id = this.editandoId();
    this.salvando.set(true);
    (id ? this.api.atualizar(id, d) : this.api.criar(d))
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: () => {
          this.mensagem.set(id ? 'Agendamento atualizado.' : 'Agendamento criado.');
          this.aberto.set(false);
          this.carregar();
        },
        error: (e) => this.erro.set(this.extrair(e)),
      });
  }
  async excluir(x: Agendamento): Promise<void> {
    if (!await this.confirmacao.pedir(`O agendamento de “${x.cliente.nome}” será removido permanentemente.`)) return;
    this.api.excluir(x._id).subscribe({
      next: () => {
        this.itens.update((a) => a.filter((i) => i._id !== x._id));
        this.mensagem.set('Agendamento excluído.');
      },
      error: (e) => this.erro.set(this.extrair(e)),
    });
  }
  rotuloStatus(s: StatusAgendamento): string {
    return this.status.find((x) => x[0] === s)?.[1] ?? s;
  }
  invalido(c: keyof typeof this.form.controls): boolean {
    const x = this.form.controls[c];
    return x.invalid && (x.touched || x.dirty);
  }
  aplicarFiltro(tipo:'busca'|'status'|'barbeiro',v:string):void{if(tipo==='busca')this.busca.set(v);else if(tipo==='status')this.filtroStatus.set(v);else this.filtroBarbeiro.set(v);this.pagina.set(1);}
  mudarPagina(d:number):void{this.pagina.set(Math.min(this.totalPaginas(),Math.max(1,this.pagina()+d)));}
  private paraInput(data: string): string {
    const d = new Date(data);
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  }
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
