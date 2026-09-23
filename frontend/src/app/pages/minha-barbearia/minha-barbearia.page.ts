import { Component, OnInit, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { Barbearia } from '../../models/barbearia.model';
import { BarbeariaService } from '../../services/barbearia.service';

@Component({
  selector: 'app-minha-barbearia',
  imports: [ReactiveFormsModule],
  templateUrl: './minha-barbearia.page.html',
  styleUrls: ['../servicos/servicos.page.scss', './minha-barbearia.page.scss']
})
export class MinhaBarbeariaPage implements OnInit {
  private readonly api = inject(BarbeariaService);
  private readonly fb = inject(FormBuilder);
  readonly unidades = signal<Barbearia[]>([]);
  readonly selecionada = signal<Barbearia | null>(null);
  readonly carregando = signal(false);
  readonly salvando = signal(false);
  readonly erro = signal('');
  readonly sucesso = signal('');
  readonly dias = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  readonly form = this.fb.nonNullable.group({
    nome: ['', [Validators.required, Validators.maxLength(120)]],
    descricao: ['', Validators.maxLength(500)],
    telefone: ['', Validators.maxLength(20)],
    endereco: ['', [Validators.required, Validators.maxLength(200)]],
    numero: ['', Validators.maxLength(20)],
    complemento: ['', Validators.maxLength(100)],
    bairro: ['', [Validators.required, Validators.maxLength(100)]],
    cidade: ['', [Validators.required, Validators.maxLength(100)]],
    estado: ['', Validators.pattern(/^([A-Za-z]{2})?$/)],
    cep: ['', Validators.pattern(/^(\d{5}-?\d{3})?$/)],
    latitude: this.fb.control<number | null>(null, [Validators.min(-90), Validators.max(90)]),
    longitude: this.fb.control<number | null>(null, [Validators.min(-180), Validators.max(180)]),
    horarioAbertura: ['09:00', Validators.required],
    horarioFechamento: ['18:00', Validators.required],
    diasFuncionamento: [[1, 2, 3, 4, 5, 6]],
    expedienteObservacoes: ['', Validators.maxLength(500)],
    timezone: ['America/Sao_Paulo', Validators.required],
    ativo: [true]
  });

  ngOnInit(): void { this.carregar(); }

  carregar(): void {
    this.carregando.set(true);
    this.erro.set('');
    this.api.listarMinhas().pipe(finalize(() => this.carregando.set(false))).subscribe({
      next: unidades => {
        this.unidades.set(unidades);
        const atual = unidades.find(u => u._id === this.selecionada()?._id) ?? unidades[0];
        this.selecionada.set(null);
        if (atual) this.selecionar(atual._id);
      },
      error: (erro: unknown) => this.erro.set(this.mensagemErro(erro))
    });
  }

  selecionar(id: string): void {
    const unidade = this.unidades().find(u => u._id === id);
    if (!unidade) return;
    this.selecionada.set(unidade);
    this.form.reset({ ...unidade, latitude: unidade.latitude ?? null, longitude: unidade.longitude ?? null });
    this.erro.set('');
    this.sucesso.set('');
  }

  alternarDia(dia: number): void {
    const controle = this.form.controls.diasFuncionamento;
    controle.setValue(controle.value.includes(dia)
      ? controle.value.filter(d => d !== dia) : [...controle.value, dia].sort());
    controle.markAsDirty();
  }

  salvar(): void {
    if (this.salvando()) return;
    this.erro.set('');
    this.sucesso.set('');
    this.form.markAllAsTouched();
    if (this.form.invalid) { this.erro.set('Revise os campos obrigatórios e os formatos informados.'); return; }
    const unidade = this.selecionada();
    if (!unidade) return;
    const dados = this.form.getRawValue();
    if (!dados.diasFuncionamento.length || dados.horarioAbertura >= dados.horarioFechamento) {
      this.erro.set('Selecione ao menos um dia e um fechamento posterior à abertura.'); return;
    }
    if ((dados.latitude === null) !== (dados.longitude === null)) {
      this.erro.set('Informe as duas coordenadas ou deixe ambas vazias.'); return;
    }
    this.salvando.set(true);
    this.api.atualizar(unidade._id, dados).pipe(finalize(() => this.salvando.set(false))).subscribe({
      next: atualizada => {
        this.unidades.update(lista => lista.map(u => u._id === atualizada._id ? atualizada : u));
        this.selecionar(atualizada._id);
        this.sucesso.set('Barbearia atualizada.');
      },
      error: (erro: unknown) => this.erro.set(this.mensagemErro(erro))
    });
  }

  private mensagemErro(erro: unknown): string {
    if (erro instanceof HttpErrorResponse) {
      const corpo: unknown = erro.error;
      if (corpo && typeof corpo === 'object') {
        if ('erros' in corpo && Array.isArray(corpo.erros) && corpo.erros.every(e => typeof e === 'string')) return corpo.erros.join(' ');
        if ('mensagem' in corpo && typeof corpo.mensagem === 'string') return corpo.mensagem;
      }
    }
    return 'Não foi possível acessar a barbearia. Tente novamente.';
  }
}
