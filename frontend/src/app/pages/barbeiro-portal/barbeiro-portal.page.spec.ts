import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { AgendaProfissional, AtendimentoProfissional } from '../../models/agenda-profissional.model';
import { PortalService } from '../../services/portal.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { BarbeiroPortalPage } from './barbeiro-portal.page';

const item: AtendimentoProfissional = { _id: 'a', cliente: { _id: 'c', nome: 'João', telefone: '00000000000' }, servico: { _id: 's', nome: 'Corte', duracao: 30 }, barbearia: null, dataHora: '2020-01-01T13:00:00Z', timezone: 'America/Sao_Paulo', duracaoMinutos: 30, status: 'agendado' };
const agenda: AgendaProfissional = { profissional: { _id: 'p', nome: 'Carlos' }, unidade: { _id: 'u', nome: 'Centro', timezone: 'America/Sao_Paulo' }, hoje: '2020-01-01', data: '2020-01-01', pagina: 1, limite: 20, temProxima: false, agendamentos: [item], proximo: null, emAtendimento: null };
describe('Minha Agenda profissional', () => {
  const api = { barbeiro: vi.fn(), alterarStatus: vi.fn() };
  const confirmacao = { pedir: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks(); api.barbeiro.mockReturnValue(of(agenda)); api.alterarStatus.mockReturnValue(of({ _id: 'a', status: 'em_atendimento' })); confirmacao.pedir.mockResolvedValue(true);
    await TestBed.configureTestingModule({ imports: [BarbeiroPortalPage], providers: [{ provide: PortalService, useValue: api }, { provide: ConfirmacaoService, useValue: confirmacao }] }).compileComponents();
  });
  function abrir() { const f = TestBed.createComponent(BarbeiroPortalPage); f.detectChanges(); return f; }
  it('consulta hoje sem enviar identidade e mostra legado sem inventar unidade', () => {
    const f = abrir(); expect(api.barbeiro).toHaveBeenCalledExactlyOnceWith('', 1);
    for (const texto of ['Agenda de hoje', 'João', 'Corte', '30 min', 'Unidade não registrada', 'Agendado']) expect(f.nativeElement.textContent).toContain(texto);
  });
  it('navega por data civil e reinicia paginação', () => {
    const f = abrir(); f.componentInstance.pagina.set(3); f.nativeElement.querySelector('[aria-label="Próximo dia"]').click();
    expect(api.barbeiro).toHaveBeenLastCalledWith('2020-01-02', 1);
    f.componentInstance.mudarData('2019-12-31'); expect(api.barbeiro).toHaveBeenLastCalledWith('2019-12-31', 1);
    f.componentInstance.mudarData(''); expect(api.barbeiro).toHaveBeenLastCalledWith('', 1);
  });
  it('apresenta loading e cancela consulta anterior na mudança de data', () => {
    const pendente = new Subject<AgendaProfissional>(); api.barbeiro.mockReturnValue(pendente);
    const f = abrir(); expect(f.nativeElement.textContent).toContain('Carregando sua agenda');
    expect(pendente.observed).toBe(true); api.barbeiro.mockReturnValue(of({ ...agenda, data: '2020-01-02' }));
    f.componentInstance.mudarData('2020-01-02'); expect(pendente.observed).toBe(false); expect(f.componentInstance.carregando()).toBe(false);
  });
  it('mostra vazio e permite consultar próxima página quando existente', () => {
    api.barbeiro.mockReturnValue(of({ ...agenda, agendamentos: [], temProxima: true })); const f = abrir();
    expect(f.nativeElement.textContent).toContain('Nenhum atendimento para esta data.');
    f.nativeElement.querySelector('.pagination button:last-child').click(); expect(api.barbeiro).toHaveBeenLastCalledWith('2020-01-01', 2);
  });
  it('erro de consulta não mostra vazio e permite atualizar', () => {
    api.barbeiro.mockReturnValueOnce(throwError(() => new Error('Rede'))); const f = abrir();
    expect(f.nativeElement.textContent).toContain('Não foi possível carregar sua agenda');
    expect(f.nativeElement.textContent).not.toContain('Nenhum atendimento para esta data');
    f.nativeElement.querySelector('header button').click(); expect(f.componentInstance.lista()).toEqual([item]);
  });
  it('próximo atendimento abre a data no fuso da unidade', () => {
    const proximo = { ...item, dataHora: '2020-01-02T01:00:00Z' }; api.barbeiro.mockReturnValue(of({ ...agenda, proximo })); const f = abrir();
    expect(f.nativeElement.querySelector('.metrics').textContent).toContain('João');
    f.nativeElement.querySelector('.metrics button').click(); expect(api.barbeiro).toHaveBeenLastCalledWith('2020-01-01', 1);
  });
  it('inicia e atualiza a fonte de dados; conclusão só aparece depois de iniciado', async () => {
    const f = abrir(); expect(f.nativeElement.textContent).not.toContain('Concluir atendimento');
    api.barbeiro.mockReturnValue(of({ ...agenda, agendamentos: [{ ...item, status: 'em_atendimento' }] }));
    await f.componentInstance.alterar(item, 'em_atendimento'); f.detectChanges();
    expect(api.alterarStatus).toHaveBeenCalledExactlyOnceWith('a', 'em_atendimento'); expect(api.barbeiro).toHaveBeenCalledTimes(2);
    expect(f.nativeElement.textContent).toContain('Atendimento iniciado.'); expect(f.nativeElement.textContent).toContain('Concluir atendimento');
  });
  it('conclui atendimento iniciado e impede conclusão duplicada na interface', async () => {
    const iniciado = { ...item, status: 'em_atendimento' as const }; api.barbeiro.mockReturnValueOnce(of({ ...agenda, agendamentos: [iniciado] })).mockReturnValue(of({ ...agenda, agendamentos: [{ ...item, status: 'concluido' }] }));
    const f = abrir(); await f.componentInstance.alterar(iniciado, 'concluido'); f.detectChanges();
    expect(api.alterarStatus).toHaveBeenCalledWith('a', 'concluido'); expect(f.nativeElement.textContent).toContain('Atendimento concluído.');
    await f.componentInstance.alterar({ ...item, status: 'concluido' }, 'concluido'); expect(api.alterarStatus).toHaveBeenCalledTimes(1);
  });
  it('não inicia atendimento futuro nem opera duas vezes enquanto aguarda resposta', async () => {
    const f = abrir(); await f.componentInstance.alterar({ ...item, dataHora: '2099-01-01T10:00:00Z' }, 'em_atendimento'); expect(api.alterarStatus).not.toHaveBeenCalled();
    const pendente = new Subject<{ _id: string; status: string }>(); api.alterarStatus.mockReturnValue(pendente);
    await f.componentInstance.alterar(item, 'em_atendimento'); await f.componentInstance.alterar(item, 'em_atendimento');
    expect(api.alterarStatus).toHaveBeenCalledTimes(1); expect(f.componentInstance.operando()).toBe('a'); pendente.complete(); expect(f.componentInstance.operando()).toBeNull();
  });
  it('apresenta conflito retornado pelo backend e mantém lista até nova consulta', async () => {
    api.alterarStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { mensagem: 'Existe outro atendimento em andamento.' } })));
    const f = abrir(); await f.componentInstance.alterar(item, 'em_atendimento'); f.detectChanges();
    expect(f.nativeElement.querySelector('[role="alert"]').textContent).toContain('Existe outro atendimento em andamento.');
    expect(f.componentInstance.lista()).toEqual([item]); expect(f.componentInstance.operando()).toBeNull();
  });
  it('falha de conclusão mantém atendimento iniciado e permite atualizar sem mostrar erro técnico', async () => {
    const iniciado = { ...item, status: 'em_atendimento' as const };
    api.barbeiro.mockReturnValue(of({ ...agenda, agendamentos: [iniciado] }));
    api.alterarStatus.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, error: { stack: 'MongoServerError: detalhes internos' } })));
    const f = abrir(); await f.componentInstance.alterar(iniciado, 'concluido'); f.detectChanges();
    expect(f.nativeElement.textContent).toContain('Não foi possível confirmar a alteração.');
    expect(f.nativeElement.textContent).not.toContain('MongoServerError');
    expect(f.componentInstance.lista()[0].status).toBe('em_atendimento');
    expect(f.componentInstance.operando()).toBeNull();
    expect(f.nativeElement.querySelector('header button').disabled).toBe(false);
  });
  it('cancelamento depende de confirmação e remarcação é identificada sem nova agenda', async () => {
    api.barbeiro.mockReturnValue(of({ ...agenda, agendamentos: [{ ...item, remarcadoEm: '2019-12-30T12:00:00Z' }] })); const f = abrir();
    expect(f.nativeElement.textContent).toContain('Remarcado'); confirmacao.pedir.mockResolvedValueOnce(false);
    await f.componentInstance.alterar(item, 'cancelado'); expect(api.alterarStatus).not.toHaveBeenCalled();
    await f.componentInstance.alterar(item, 'cancelado'); expect(api.alterarStatus).toHaveBeenCalledExactlyOnceWith('a', 'cancelado');
  });
});
