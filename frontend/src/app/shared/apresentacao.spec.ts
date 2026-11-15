import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { BarbeirosPage } from '../pages/barbeiros/barbeiros.page';
import { AgendamentosPage } from '../pages/agendamentos/agendamentos.page';
import { BarbeiroService } from '../services/barbeiro.service';
import { AgendamentoService } from '../services/agendamento.service';
import { ClienteService } from '../services/cliente.service';
import { ServicoService } from '../services/servico.service';
import { PortalService } from '../services/portal.service';
import { RotuloApresentacaoPipe } from './rotulo-apresentacao.pipe';

describe('Apresentação acessível', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [
    provideRouter([]),
    { provide: BarbeiroService, useValue: { listar: () => of([]), listarBarbearias: () => of([]) } },
    { provide: AgendamentoService, useValue: { listar: () => of([]) } },
    { provide: ClienteService, useValue: { listar: () => of([]) } },
    { provide: ServicoService, useValue: { listar: () => of([]) } },
    { provide: PortalService, useValue: {} },
  ] }));
  it('associa todos os campos do formulário de barbeiro e identifica o fechamento', () => {
    const f = TestBed.createComponent(BarbeirosPage); f.detectChanges(); f.componentInstance.novo(); f.detectChanges();
    const root: HTMLElement = f.nativeElement;
    for (const control of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('form input, form select, form textarea')) {
      expect(control.labels?.length).toBeGreaterThan(0);
    }
    expect(root.querySelector('.close')?.getAttribute('aria-label')).toBe('Fechar formulário');
    expect(root.querySelector('[formControlName=nome]')?.getAttribute('aria-required')).toBe('true');
    f.destroy();
  });
  it('associa os campos de agendamento sem alterar os validadores existentes', () => {
    const f = TestBed.createComponent(AgendamentosPage); f.detectChanges(); f.componentInstance.novo(); f.detectChanges();
    const root: HTMLElement = f.nativeElement;
    for (const control of root.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('form input, form select, form textarea')) {
      expect(control.labels?.length).toBeGreaterThan(0);
    }
    expect(f.componentInstance.form.invalid).toBe(true);
    f.destroy();
  });
  it('traduz status e método mantendo valores desconhecidos legíveis', () => {
    const pipe = new RotuloApresentacaoPipe();
    expect(pipe.transform('em_atendimento')).toBe('Em atendimento');
    expect(pipe.transform('cartao_presencial')).toBe('Cartão na barbearia');
    expect(pipe.transform('estado futuro')).toBe('estado futuro');
    expect(pipe.transform(null)).toBe('Não informado');
  });
});
