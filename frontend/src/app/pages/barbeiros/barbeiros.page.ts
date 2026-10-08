import { Component, OnInit, computed, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { finalize } from 'rxjs';
import { Barbeiro, BarbeiroPayload, BarbeariaResumo } from '../../models/barbeiro.model';
import { BarbeiroService } from '../../services/barbeiro.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { PortalService } from '../../services/portal.service';
@Component({
  selector: 'app-barbeiros-page',
  imports: [ReactiveFormsModule, RouterLink, RouterLinkActive],
  templateUrl: './barbeiros.page.html',
  styleUrl: '../servicos/servicos.page.scss',
})
export class BarbeirosPage implements OnInit {
  readonly itens = signal<Barbeiro[]>([]);
  readonly barbearias = signal<BarbeariaResumo[]>([]);
  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly aberto = signal(false);
  readonly editandoId = signal<string | null>(null);
  readonly mensagem = signal('');
  readonly erro = signal('');
  readonly form;
  readonly busca = signal('');
  readonly filtroStatus = signal('todos');
  readonly pagina = signal(1);
  readonly porPagina = 6;
  readonly filtrados = computed(() => {
    const q = this.busca().toLocaleLowerCase('pt-BR').trim();
    return this.itens().filter(
      (x) =>
        (!q ||
          `${x.nome} ${x.telefone} ${x.especialidades} ${x.barbearia?.nome}`.toLocaleLowerCase('pt-BR').includes(q)) &&
        (this.filtroStatus() === 'todos' || x.ativo === (this.filtroStatus() === 'ativos')),
    );
  });
  readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.filtrados().length / this.porPagina)),
  );
  readonly paginados = computed(() =>
    this.filtrados().slice((this.pagina() - 1) * this.porPagina, this.pagina() * this.porPagina),
  );
  constructor(
    private readonly fb: FormBuilder,
    private readonly api: BarbeiroService,
    private readonly confirmacao: ConfirmacaoService,
    private readonly portal: PortalService,
  ) {
    this.form = this.fb.nonNullable.group({
      nome: ['', [Validators.required, Validators.maxLength(100)]],
      telefone: ['', Validators.maxLength(20)],
      especialidades: ['', Validators.maxLength(300)],
      barbearia: ['', Validators.required],
      ativo: [true],
    });
  }
  ngOnInit(): void {
    this.carregar();
    this.api.listarBarbearias().subscribe({next:x=>this.barbearias.set(x),error:()=>this.erro.set('Não foi possível carregar as barbearias.')});
  }
  carregar(): void {
    this.carregando.set(true);
    this.api
      .listar()
      .pipe(finalize(() => this.carregando.set(false)))
      .subscribe({
        next: (x) => this.itens.set(x),
        error: () => this.erro.set('Não foi possível carregar os barbeiros.'),
      });
  }
  novo(): void {
    this.editandoId.set(null);
    this.form.reset({ nome: '', telefone: '', especialidades: '', barbearia: '', ativo: true });
    this.aberto.set(true);
    this.limpar();
  }
  editar(x: Barbeiro): void {
    this.editandoId.set(x._id);
    this.form.setValue({
      nome: x.nome,
      telefone: x.telefone,
      especialidades: x.especialidades,
      barbearia: x.barbearia._id,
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
    const d: BarbeiroPayload = {
      nome: v.nome.trim(),
      telefone: v.telefone.trim(),
      especialidades: v.especialidades.trim(),
      barbearia: v.barbearia,
      ativo: v.ativo,
    };
    const id = this.editandoId();
    this.salvando.set(true);
    (id ? this.api.atualizar(id, d) : this.api.criar(d))
      .pipe(finalize(() => this.salvando.set(false)))
      .subscribe({
        next: () => {
          this.mensagem.set(id ? 'Barbeiro atualizado.' : 'Barbeiro cadastrado.');
          this.aberto.set(false);
          this.carregar();
        },
        error: (e) => this.erro.set(this.extrair(e)),
      });
  }
  async excluir(x: Barbeiro): Promise<void> {
    if (!await this.confirmacao.pedir(`O barbeiro “${x.nome}” será removido permanentemente.`)) return;
    this.api.excluir(x._id).subscribe({
      next: () => {
        this.itens.update((a) => a.filter((i) => i._id !== x._id));
        this.mensagem.set('Barbeiro excluído.');
      },
      error: (e) => this.erro.set(this.extrair(e)),
    });
  }
  async vincularMinhaIdentidade(x: Barbeiro): Promise<void> {
    if (this.salvando()) return;
    this.salvando.set(true);
    if (!await this.confirmacao.pedir(`O cadastro de “${x.nome}” representa você? Sua identidade de gestor será vinculada a este profissional para usar Minha Agenda.`, 'Vincular minha identidade', 'Sim, vincular')) { this.salvando.set(false); return; }
    this.api.vincularGestor(x._id).pipe(finalize(() => this.salvando.set(false))).subscribe({
      next: r => { this.mensagem.set(r.mensagem); this.carregar(); this.portal.verificarVinculo().subscribe(); },
      error: e => this.erro.set(this.extrair(e))
    });
  }
  invalido(c: keyof typeof this.form.controls): boolean {
    const x = this.form.controls[c];
    return x.invalid && (x.touched || x.dirty);
  }
  filtrarBusca(v: string): void { this.busca.set(v); this.pagina.set(1); }
  filtrarStatus(v: string): void { this.filtroStatus.set(v); this.pagina.set(1); }
  mudarPagina(d: number): void { this.pagina.set(Math.min(this.totalPaginas(), Math.max(1, this.pagina() + d))); }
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
