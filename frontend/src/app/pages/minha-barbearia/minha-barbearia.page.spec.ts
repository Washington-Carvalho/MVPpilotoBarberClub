import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { MinhaBarbeariaPage } from './minha-barbearia.page';
import { BarbeariaService } from '../../services/barbearia.service';
import { Barbearia } from '../../models/barbearia.model';

const unidade: Barbearia = {
  _id: 'unidade', nome: 'Centro', endereco: 'Rua A, 10', bairro: 'Centro', cidade: 'São Paulo',
  descricao: '', telefone: '', numero: '', complemento: '', estado: '', cep: '',
  latitude: null, longitude: null, horarioAbertura: '09:00', horarioFechamento: '18:00',
  diasFuncionamento: [1, 2, 3, 4, 5, 6], expedienteObservacoes: '', timezone: 'America/Sao_Paulo',
  ativo: true, quantidadeBarbeiros: 2
};

describe('Minha Barbearia', () => {
  const api = { listarMinhas: vi.fn(), atualizar: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks();
    api.listarMinhas.mockReturnValue(of([unidade]));
    api.atualizar.mockReturnValue(of(unidade));
    await TestBed.configureTestingModule({
      imports: [MinhaBarbeariaPage], providers: [{ provide: BarbeariaService, useValue: api }]
    }).compileComponents();
  });

  function abrir() {
    const fixture = TestBed.createComponent(MinhaBarbeariaPage);
    fixture.detectChanges();
    return fixture;
  }

  it('renderiza unidade antiga sem exigir coordenadas e envia somente campos editáveis', () => {
    const fixture = abrir();
    expect(fixture.nativeElement.textContent).toContain('2 profissional(is) ativo(s)');
    fixture.componentInstance.salvar();
    expect(api.atualizar).toHaveBeenCalledWith('unidade', expect.objectContaining({ endereco: 'Rua A, 10', latitude: null }));
    const payload = api.atualizar.mock.calls[0][1];
    expect(payload._id).toBeUndefined();
    expect(payload.quantidadeBarbeiros).toBeUndefined();
    expect(fixture.componentInstance.sucesso()).toBe('Barbearia atualizada.');
  });

  it('mostra estado vazio quando a sessão não administra unidades', () => {
    api.listarMinhas.mockReturnValue(of([]));
    const fixture = abrir();
    expect(fixture.nativeElement.textContent).toContain('Nenhuma barbearia vinculada');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('bloqueia expediente inválido e coordenadas incompletas', () => {
    const page = abrir().componentInstance;
    page.form.patchValue({ horarioFechamento: '08:00' });
    page.salvar();
    expect(api.atualizar).not.toHaveBeenCalled();
    page.form.patchValue({ horarioFechamento: '18:00', latitude: -23 });
    page.salvar();
    expect(api.atualizar).not.toHaveBeenCalled();
    expect(page.erro()).toContain('duas coordenadas');
  });

  it('mantém dados preenchidos quando a API rejeita a alteração', () => {
    api.atualizar.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { mensagem: 'Recarregue os dados.' } })));
    const page = abrir().componentInstance;
    page.form.patchValue({ nome: 'Novo nome' });
    page.salvar();
    expect(page.erro()).toBe('Recarregue os dados.');
    expect(page.form.controls.nome.value).toBe('Novo nome');
    expect(page.salvando()).toBe(false);
  });
});
