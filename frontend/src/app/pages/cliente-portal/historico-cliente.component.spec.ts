import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { HistoricoClienteComponent } from './historico-cliente.component';
import { HistoricoCliente, PortalService } from '../../services/portal.service';
import { Agendamento } from '../../models/agendamento.model';

const legado: Agendamento = { _id: 'antigo', cliente: { _id: 'c', nome: 'Cliente', telefone: '' }, barbeiro: { _id: 'b', nome: 'Carlos' }, servico: { _id: 's', nome: 'Corte', duracao: 30, preco: 40 }, dataHora: '2020-01-01T13:00:00Z', status: 'concluido', observacoes: '', createdAt: '', updatedAt: '', barbearia: null };
describe('Histórico do cliente', () => {
  const api = { historico: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks(); api.historico.mockReturnValue(of({ itens: [], pagina: 1, limite: 20, temProxima: false }));
    await TestBed.configureTestingModule({ imports: [HistoricoClienteComponent], providers: [{ provide: PortalService, useValue: api }] }).compileComponents();
  });
  function abrir() { const fixture = TestBed.createComponent(HistoricoClienteComponent); fixture.detectChanges(); return fixture; }
  it('carrega primeira página e mostra vazio sem oferecer próxima página', () => {
    const f = abrir(); expect(api.historico).toHaveBeenCalledExactlyOnceWith(1);
    expect(f.nativeElement.textContent).toContain('Nenhum agendamento no histórico.');
    expect(f.componentInstance.temProxima()).toBe(false);
  });
  it('registro antigo mantém dados e informa unidade/fuso não registrados', () => {
    api.historico.mockReturnValue(of({ itens: [legado], pagina: 1, limite: 20, temProxima: false }));
    const f = abrir(); const texto = f.nativeElement.textContent;
    for (const valor of ['Unidade não registrada', 'fuso não registrado', 'Carlos', 'Corte', '30 min', 'Concluído']) expect(texto).toContain(valor);
    const emitir = vi.spyOn(f.componentInstance.agendarNovamente, 'emit');
    f.nativeElement.querySelector('article button').click(); expect(emitir).toHaveBeenCalledWith(legado);
  });
  it('próxima página solicita registros adicionais e desabilita fim da lista', () => {
    api.historico.mockReturnValueOnce(of({ itens: [legado], pagina: 1, limite: 20, temProxima: true })).mockReturnValueOnce(of({ itens: [{ ...legado, _id: 'segundo' }], pagina: 2, limite: 20, temProxima: false }));
    const f = abrir(); f.nativeElement.querySelector('nav button:last-child').click(); f.detectChanges();
    expect(api.historico).toHaveBeenLastCalledWith(2); expect(f.componentInstance.itens()[0]._id).toBe('segundo');
    expect(f.nativeElement.querySelector('nav button:last-child').disabled).toBe(true);
    expect(f.nativeElement.textContent).toContain('Página 2');
  });
  it('loading impede requisições duplicadas', () => {
    const r = new Subject<HistoricoCliente>(); api.historico.mockReturnValue(r);
    const f = abrir(); f.componentInstance.carregar(1); f.componentInstance.carregar(2);
    expect(api.historico).toHaveBeenCalledTimes(1); expect(f.nativeElement.textContent).toContain('Carregando histórico');
    r.next({ itens: [], pagina: 1, limite: 20, temProxima: false }); r.complete(); f.detectChanges();
    expect(f.componentInstance.carregando()).toBe(false);
  });
  it('erro permite repetir consulta sem mostrar vazio enganoso', () => {
    api.historico.mockReturnValueOnce(throwError(() => new Error('Rede'))).mockReturnValueOnce(of({ itens: [legado], pagina: 1, limite: 20, temProxima: false }));
    const f = abrir(); expect(f.nativeElement.textContent).toContain('Não foi possível carregar seu histórico.');
    expect(f.nativeElement.textContent).not.toContain('Nenhum agendamento no histórico.');
    f.nativeElement.querySelector('[role="alert"] button').click(); f.detectChanges();
    expect(f.componentInstance.itens()).toEqual([legado]);
  });
});
