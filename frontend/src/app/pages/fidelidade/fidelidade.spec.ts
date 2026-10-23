import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting, HttpTestingController } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ConfirmacaoService } from '../../services/confirmacao.service';
import { FidelidadeService, MinhaFidelidade, ProgramaFidelidade, erroFidelidade } from '../../services/fidelidade.service';
import { MinhaFidelidadeComponent } from './minha-fidelidade.component';
import { GestaoFidelidadeComponent } from './gestao-fidelidade.component';
import { FidelidadePage } from './fidelidade.page';

const programa: ProgramaFidelidade = { versao: 1, ativo: true, assinaturaGeraPontos: false, nome: 'Clube Centro', pontosPorAtendimento: 1, pontosParaRecompensa: 10, beneficio: 'Corte de cortesia' };
const unidade = { _id: 'u', nome: 'Centro', ativo: true };
const movimento = { _id: 'm', tipo: 'credito' as const, pontos: 7, data: '2026-10-16T12:00:00Z', descricao: 'Atendimentos concluídos', programaVersao: 1 };
const dados: MinhaFidelidade = { unidade, programa, saldo: 7, versaoSaldo: '1', extrato: { itens: [movimento], pagina: 1, temProxima: false } };
const participante = { _id: 'c', nome: 'João', saldo: 10, versaoSaldo: '10' };

describe('Minha Fidelidade', () => {
  const api = { minha: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks(); api.minha.mockReturnValue(of(dados));
    await TestBed.configureTestingModule({ imports: [MinhaFidelidadeComponent], providers: [{ provide: FidelidadeService, useValue: api }] }).compileComponents();
  });
  function abrir() { const f = TestBed.createComponent(MinhaFidelidadeComponent); f.componentRef.setInput('unidade', 'u'); f.detectChanges(); return f; }
  it('consulta por unidade sem enviar cliente e mostra pontos, progresso e extrato', () => {
    const f = abrir(); expect(api.minha).toHaveBeenCalledExactlyOnceWith('u', 1);
    expect(f.nativeElement.textContent).toContain('7 pontos'); expect(f.nativeElement.textContent).toContain('Faltam 3 pontos');
    expect(f.nativeElement.querySelector('progress').value).toBe(7); expect(f.nativeElement.querySelector('progress').max).toBe(10);
    expect(f.nativeElement.textContent).toContain('Crédito'); expect(f.nativeElement.textContent).toContain('Atendimentos concluídos');
  });
  it('mostra recompensas disponíveis sem permitir resgate pelo cliente', () => {
    api.minha.mockReturnValue(of({ ...dados, saldo: 21 })); const f = abrir();
    expect(f.nativeElement.textContent).toContain('2 recompensa(s) disponível(is)'); expect(f.nativeElement.textContent).toContain('Peça à equipe');
    expect(f.nativeElement.textContent).not.toContain('Confirmar resgate');
  });
  it('preserva saldo e extrato quando programa está inativo', () => {
    api.minha.mockReturnValue(of({ ...dados, programa: { ...programa, ativo: false } })); const f = abrir();
    expect(f.nativeElement.textContent).toContain('Programa indisponível'); expect(f.nativeElement.textContent).toContain('7 pontos');
    expect(f.componentInstance.recompensas()).toBe(0);
  });
  it('mostra histórico vazio somente após resposta', () => {
    api.minha.mockReturnValue(of({ ...dados, extrato: { itens: [], pagina: 1, temProxima: false } }));
    expect(abrir().nativeElement.textContent).toContain('Nenhuma movimentação');
  });
  it('loading impede duplicação de requisições e não mostra vazio', () => {
    const pendente = new Subject<MinhaFidelidade>(); api.minha.mockReturnValue(pendente); const f = abrir(); f.componentInstance.carregar();
    expect(api.minha).toHaveBeenCalledTimes(1); expect(f.nativeElement.textContent).toContain('Carregando sua fidelidade');
    expect(f.nativeElement.textContent).not.toContain('Nenhuma movimentação'); f.destroy(); expect(pendente.observed).toBe(false);
  });
  it('carrega páginas adicionais, deduplica e reconhece o fim', () => {
    api.minha.mockReturnValueOnce(of({ ...dados, extrato: { ...dados.extrato, temProxima: true } })).mockReturnValue(of({ ...dados, extrato: { itens: [movimento, { ...movimento, _id: 'r', tipo: 'resgate', pontos: -10 }], pagina: 2, temProxima: false } }));
    const f = abrir(); f.componentInstance.carregar(true); f.detectChanges();
    expect(api.minha).toHaveBeenLastCalledWith('u', 2); expect(f.componentInstance.itens().length).toBe(2);
    expect(f.nativeElement.textContent).toContain('Resgate'); expect(f.nativeElement.textContent).not.toContain('Carregar mais');
    f.componentInstance.carregar(true); expect(api.minha).toHaveBeenCalledTimes(2);
  });
  it('erro no carregar mais conserva extrato e permite repetir a mesma página', () => {
    api.minha.mockReturnValueOnce(of({ ...dados, extrato: { ...dados.extrato, temProxima: true } })).mockReturnValue(throwError(() => new Error('Rede')));
    const f = abrir(); f.componentInstance.carregar(true); f.detectChanges();
    expect(f.componentInstance.itens()).toEqual([movimento]); expect(f.nativeElement.textContent).toContain('Tente novamente');
    f.componentInstance.carregar(true); expect(api.minha).toHaveBeenLastCalledWith('u', 2);
  });
});

describe('Gestão da fidelidade', () => {
  const api = { programa: vi.fn(), participantes: vi.fn(), movimentos: vi.fn(), salvar: vi.fn(), resgatar: vi.fn(), recuperar: vi.fn(), ajustar: vi.fn() };
  const confirmacao = { pedir: vi.fn() };
  const auth = { temPerfil: vi.fn() };
  beforeEach(async () => {
    vi.resetAllMocks(); auth.temPerfil.mockReturnValue(true); confirmacao.pedir.mockResolvedValue(true);
    api.programa.mockReturnValue(of({ unidade, programa, pendentes: 2 }));
    api.participantes.mockReturnValue(of({ itens: [participante], pagina: 1, temProxima: false }));
    api.movimentos.mockReturnValue(of(dados.extrato)); api.salvar.mockReturnValue(of({ ...programa, versao: 2 }));
    api.resgatar.mockReturnValue(of({ mensagem: 'Benefício resgatado.' })); api.ajustar.mockReturnValue(of({ mensagem: 'Ajuste registrado.' }));
    api.recuperar.mockReturnValue(of({ processados: 1, falhas: 1, restantes: 1 }));
    await TestBed.configureTestingModule({ imports: [GestaoFidelidadeComponent], providers: [{ provide: FidelidadeService, useValue: api }, { provide: ConfirmacaoService, useValue: confirmacao }, { provide: AuthService, useValue: auth }] }).compileComponents();
  });
  function abrir() { const f = TestBed.createComponent(GestaoFidelidadeComponent); f.componentRef.setInput('unidade', 'u'); f.detectChanges(); return f; }
  it('carrega regras, participantes e movimentações limitadas', () => {
    const f = abrir(); expect(f.nativeElement.textContent).toContain('Configuração do programa'); expect(f.nativeElement.textContent).toContain('João');
    expect(api.participantes).toHaveBeenCalledWith('u', 1); expect(api.movimentos).toHaveBeenCalledWith('u', 1);
  });
  it('salva configuração versionada e atualiza a consulta', () => {
    const f = abrir(); f.componentInstance.form.patchValue({ pontosPorAtendimento: 2 }); f.componentInstance.salvar();
    expect(api.salvar).toHaveBeenCalledWith('u', { ...programa, pontosPorAtendimento: 2 }); expect(api.programa).toHaveBeenCalledTimes(2);
    expect(f.componentInstance.sucesso()).toContain('histórico anterior foi preservado');
  });
  it('não envia quantidades fracionárias ou inválidas', () => {
    const f = abrir(); f.componentInstance.form.patchValue({ pontosPorAtendimento: 1.5 }); f.componentInstance.salvar();
    expect(api.salvar).not.toHaveBeenCalled(); expect(f.componentInstance.erro()).toContain('inteiras');
  });
  it('resgate exige confirmação e envia versão sem aceitar pontuação arbitrária', async () => {
    const f = abrir(); await f.componentInstance.resgatar(participante);
    expect(confirmacao.pedir).toHaveBeenCalledWith(expect.stringContaining('10 pontos'), 'Confirmar resgate', 'Confirmar uso');
    expect(api.resgatar).toHaveBeenCalledExactlyOnceWith('u', participante, 1); expect(api.participantes).toHaveBeenCalledTimes(2);
  });
  it('cancelar confirmação não registra resgate', async () => {
    confirmacao.pedir.mockResolvedValue(false); const f = abrir(); await f.componentInstance.resgatar(participante);
    expect(api.resgatar).not.toHaveBeenCalled(); expect(f.componentInstance.salvando()).toBe(false);
  });
  it('impede resgate sem recompensa e cliques duplicados durante operação', async () => {
    const f = abrir(); await f.componentInstance.resgatar({ ...participante, saldo: 0 }); expect(confirmacao.pedir).not.toHaveBeenCalled();
    api.resgatar.mockReturnValue(new Subject()); await f.componentInstance.resgatar(participante); await f.componentInstance.resgatar(participante);
    expect(api.resgatar).toHaveBeenCalledTimes(1); expect(f.componentInstance.salvando()).toBe(true);
  });
  it('mostra conflito amigável sem alegar sucesso', async () => {
    api.resgatar.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 409, error: { mensagem: 'O saldo ou benefício mudou. Atualize antes de resgatar.' } })));
    const f = abrir(); await f.componentInstance.resgatar(participante); f.detectChanges();
    expect(f.nativeElement.textContent).toContain('O saldo ou benefício mudou'); expect(f.componentInstance.sucesso()).toBe('');
  });
  it('profissional não vê nem executa configuração, ajustes ou recuperação', () => {
    auth.temPerfil.mockReturnValue(false); const f = abrir(); f.componentInstance.salvar(); f.componentInstance.recuperar();
    expect(f.nativeElement.textContent).not.toContain('Configuração do programa'); expect(f.nativeElement.textContent).not.toContain('Ajuste autorizado');
    expect(api.salvar).not.toHaveBeenCalled(); expect(api.recuperar).not.toHaveBeenCalled();
  });
  it('recuperação informa pendências preservadas e atualiza dados', () => {
    const f = abrir(); f.componentInstance.recuperar(); expect(api.recuperar).toHaveBeenCalledWith('u');
    expect(f.componentInstance.sucesso()).toContain('preservadas para nova tentativa');
  });
  it('ajuste repetido após falha usa a mesma referência', async () => {
    api.ajustar.mockReturnValue(throwError(() => new Error('Resposta perdida'))); const f = abrir();
    f.componentInstance.ajuste.setValue({ cliente: 'c', pontos: 1, descricao: 'Correção justificada' });
    await f.componentInstance.ajustar(); await f.componentInstance.ajustar();
    expect(api.ajustar.mock.calls[0]).toEqual(api.ajustar.mock.calls[1]);
  });
  it('erro e loading não inventam participantes', () => {
    api.programa.mockReturnValue(new Subject()); const f = abrir(); expect(f.nativeElement.textContent).toContain('Carregando programa');
    expect(f.nativeElement.textContent).not.toContain('Nenhum participante');
  });
});

describe('Acesso à Fidelidade', () => {
  it('cliente seleciona unidade e carrega mais unidades sem buscar tudo', async () => {
    const api = { unidades: vi.fn().mockReturnValueOnce(of({ itens: [unidade], pagina: 1, temProxima: true })).mockReturnValue(of({ itens: [{ ...unidade, _id: 'b', nome: 'Bairro' }], pagina: 2, temProxima: false })), minha: vi.fn().mockReturnValue(of(dados)) };
    await TestBed.configureTestingModule({ imports: [FidelidadePage], providers: [provideRouter([]), { provide: FidelidadeService, useValue: api }, { provide: AuthService, useValue: { temPerfil: () => true } }] }).compileComponents();
    const f = TestBed.createComponent(FidelidadePage); f.detectChanges(); expect(f.nativeElement.textContent).toContain('Minha Fidelidade');
    f.componentInstance.carregarUnidades(true); expect(api.unidades).toHaveBeenLastCalledWith(2); expect(f.componentInstance.unidades().length).toBe(2);
    f.componentInstance.selecionada.set('b'); f.detectChanges(); expect(api.minha).toHaveBeenLastCalledWith('b', 1);
  });
  it('service nunca envia identidade do cliente na consulta e resgate não envia pontos', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const api = TestBed.inject(FidelidadeService), http = TestBed.inject(HttpTestingController);
    api.minha('u', 2).subscribe(); const consulta = http.expectOne('http://localhost:3000/api/fidelidade/u/minha?pagina=2'); expect(consulta.request.body).toBeNull(); consulta.flush(dados);
    api.resgatar('u', participante, 1).subscribe(); const escrita = http.expectOne('http://localhost:3000/api/fidelidade/u/resgates');
    expect(escrita.request.body).toEqual({ cliente: 'c', versaoSaldo: '10', programaVersao: 1 }); escrita.flush({ mensagem: 'OK' }); http.verify();
  });
  it('erros internos não exibem stack trace ou detalhes do banco', () => {
    expect(erroFidelidade(new HttpErrorResponse({ status: 500, error: { mensagem: 'MongoServerError stack' } }))).not.toContain('Mongo');
  });
});
